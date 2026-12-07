import {
  initWASocket,
  initFakeWASocket,
  initMetaWASocket,
  getWbot,
  generateFakeWhatsappNumber,
  claimSessionStart,
  releaseSessionStart
} from "../../libs/wbot";
import { buildMetaProvider, isMetaProvider } from "../Channels/MetaSocketAdapter";
import Whatsapp from "../../models/Whatsapp";
import { wbotMessageListener } from "./wbotMessageListener";
import { getIO } from "../../libs/socket";
import wbotMonitor from "./wbotMonitor";
import { logger } from "../../utils/logger";
import * as Sentry from "@sentry/node";
import serializeWhatsappForSocket from "../../helpers/SerializeWhatsappForSocket";

export const StartWhatsAppSession = async (
  whatsapp: Whatsapp,
  companyId: number
): Promise<void> => {
  // Baileys: no máximo um socket por conexão. A reserva precisa acontecer
  // antes do primeiro await, senão dois cliques próximos passam juntos.
  const isBaileys = !isMetaProvider(whatsapp.provider) && whatsapp.provider !== "fake";
  if (isBaileys && !claimSessionStart(whatsapp.id)) {
    logger.warn(
      `Início da sessão ${whatsapp.name} ignorado: já existe uma sessão iniciando ou conectada para esta conexão`
    );
    return;
  }

  try {
    await whatsapp.update({ status: "OPENING" });
  } catch (err) {
    if (isBaileys) releaseSessionStart(whatsapp.id);
    throw err;
  }

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsappSession`, {
    action: "update",
    session: serializeWhatsappForSocket(whatsapp)
  });

  if (isMetaProvider(whatsapp.provider)) {
    // Cloud API oficial: nada de Baileys/QR Code. A sessão é só a ponte para
    // o wbotMessageListener; o status vem de uma consulta real à Graph API
    // (antes a conexão nascia "CONNECTED" sem validar token nem número).
    const { session, isNew } = initMetaWASocket(whatsapp);
    if (isNew) {
      wbotMessageListener(session, companyId);
    }

    let status = "DISCONNECTED";
    let number = whatsapp.number;
    const provider = buildMetaProvider(whatsapp);
    try {
      const info = await provider.getPhoneInfo();
      status = "CONNECTED";
      if (info.displayPhoneNumber) {
        number = info.displayPhoneNumber.replace(/\D/g, "");
      }
    } catch (err: any) {
      logger.error(
        `Meta Cloud: falha ao validar conexão ${whatsapp.id} (${whatsapp.name}): ${err?.message || err}`
      );
    }

    // Sem a inscrição do app na WABA a Meta não entrega webhooks (mensagens
    // recebidas/status). Falha aqui não derruba a conexão: envio continua
    // funcionando, só fica registrado no log para diagnóstico.
    if (status === "CONNECTED" && whatsapp.wabaId) {
      try {
        const { success, apps } = await provider.subscribeApp();
        logger.info(
          `Meta Cloud: conexão ${whatsapp.id} inscrita na WABA ${whatsapp.wabaId} (success=${success}; apps=${apps.join(", ")})`
        );
      } catch (err: any) {
        logger.error(
          `Meta Cloud: falha ao inscrever o app na WABA ${whatsapp.wabaId} (conexão ${whatsapp.id}): ${err?.message || err}`
        );
      }
    }

    await whatsapp.update({ status, qrcode: "", number });
    io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsappSession`, {
      action: "update",
      session: serializeWhatsappForSocket(whatsapp)
    });
    return;
  }

  if (whatsapp.provider === "fake") {
    // Conexão simulada: nunca abre socket Baileys real, então não há QR code.
    // wbotMessageListener ainda é conectado, porque é ele quem persiste as
    // mensagens "ecoadas" pelo stub (ver initFakeWASocket) — tanto a resposta
    // do atendente quanto a simulação de mensagem recebida. wbotMonitor fica
    // de fora: não existe conexão real para monitorar saúde/reconexão.
    //
    // Só conecta o listener se a sessão for NOVA: initFakeWASocket devolve a
    // mesma sessão (mesmo EventEmitter) se já existir uma para este
    // whatsappId, e se StartWhatsAppSession for chamado de novo pra uma
    // conexão já ativa (ex.: um "reiniciar conexões"), anexar o listener
    // outra vez faria cada mensagem ser processada e persistida duas vezes.
    let wbot;
    let isNewSession = false;
    try {
      wbot = getWbot(whatsapp.id);
    } catch {
      wbot = initFakeWASocket(whatsapp);
      isNewSession = true;
    }
    if (isNewSession) {
      wbotMessageListener(wbot, companyId);
    }
    await whatsapp.update({
      status: "CONNECTED",
      qrcode: "",
      number:
        whatsapp.number && whatsapp.number !== "-"
          ? whatsapp.number
          : generateFakeWhatsappNumber(whatsapp.id)
    });
    io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsappSession`, {
      action: "update",
      session: serializeWhatsappForSocket(whatsapp)
    });
    return;
  }

  try {
    const wbot = await initWASocket(whatsapp);

    wbotMessageListener(wbot, companyId);
    await wbotMonitor(wbot, whatsapp, companyId);
  } catch (err) {
    Sentry.captureException(err);
    logger.error(err);
  }
};

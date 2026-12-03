import { Request, Response } from "express";
import crypto from "crypto";
import { Op } from "sequelize";
import User from "../models/User";
import Setting from "../models/Setting";
import { getIO } from "../libs/socket";
import { logger } from "../utils/logger";
import ResolvePabxCallerService from "../services/PabxServices/ResolvePabxCallerService";

const ALLOWED_EVENTS = new Set(["ringing", "answered", "hangup"]);

interface PabxCallEvent {
  event: "ringing" | "answered" | "hangup";
  ramal: string; // ex.: "8059" — pode vir sem o prefixo de tenant do PABX
  callerNumber: string;
  callId: string;
}

/**
 * Recebe eventos de chamada do PABX (Frente B: AMI/ARI/webhook nativo) e
 * repassa em tempo real para o painel do atendente responsável pelo ramal
 * via Socket.IO. Não depende do softphone embutido — funciona mesmo com o
 * áudio rodando no PortSIP ou em um aparelho físico.
 *
 * Cada empresa-cliente tem seu próprio PABX (SaaS), então não existe um
 * único segredo global: o token na URL (`/webhooks/pabx/:webhookToken/...`)
 * é gerado por empresa (PabxConfigController.generateWebhookToken) e
 * guardado como Setting — é ele quem resolve o tenant, já que o payload do
 * PABX não carrega companyId nem qualquer credencial de sessão do Whaticket.
 */
export const handle = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { webhookToken } = req.params;

  if (!/^[a-f\d]{48}$/i.test(webhookToken || "")) {
    return res.status(404).json({ error: "ERR_NOT_FOUND" });
  }

  const tokenHash = `sha256:${crypto
    .createHash("sha256")
    .update(webhookToken)
    .digest("hex")}`;

  const tokenSetting = await Setting.findOne({
    // Aceita temporariamente o formato antigo em texto puro para não quebrar
    // URLs já emitidas antes desta correção.
    where: {
      key: "pabxWebhookToken",
      value: { [Op.in]: [tokenHash, webhookToken] }
    }
  });

  if (!tokenSetting) {
    // 404 genérico: não confirma nem nega a existência do token para quem
    // estiver tentando adivinhar URLs de webhook de outras empresas.
    return res.status(404).json({ error: "ERR_NOT_FOUND" });
  }

  const { companyId } = tokenSetting;
  const { event, ramal, callerNumber, callId } = req.body as PabxCallEvent;

  if (!event || !ramal) {
    return res.status(400).json({ error: "ERR_MISSING_EVENT_OR_RAMAL" });
  }

  if (
    !ALLOWED_EVENTS.has(event) ||
    typeof ramal !== "string" ||
    ramal.length > 80 ||
    (callerNumber &&
      (typeof callerNumber !== "string" || callerNumber.length > 80)) ||
    (callId && (typeof callId !== "string" || callId.length > 160))
  ) {
    return res.status(400).json({ error: "ERR_INVALID_PABX_EVENT" });
  }

  // O PABX pode enviar "8059" enquanto o login completo é "132_8059".
  // Comparação por substring era ambígua (8059 também casaria 18059),
  // portanto aceitamos apenas igualdade exata ou o sufixo após "_".
  const companyUsers = await User.findAll({
    where: { companyId, sipExtension: { [Op.ne]: null } },
    attributes: ["id", "sipExtension"]
  });
  const normalizedExtension = ramal.trim();
  const user = companyUsers.find(candidate => {
    const configured = candidate.sipExtension || "";
    return (
      configured === normalizedExtension ||
      configured.split("_").pop() === normalizedExtension
    );
  });

  if (!user) {
    logger.info(
      `[PabxWebhook] company=${companyId}: nenhum usuário com ramal ${ramal}`
    );
    return res.status(200).json({ ok: true, matched: false });
  }

  const { contact, ticket } = (callerNumber
    ? await ResolvePabxCallerService({ companyId, callerNumber })
    : { contact: null, ticket: null });

  const payload = {
    event,
    callId,
    callerNumber,
    ramal,
    contact: contact
      ? { id: contact.id, name: contact.name, number: contact.number }
      : null,
    ticket: ticket
      ? { id: ticket.id, uuid: ticket.uuid, status: ticket.status }
      : null
  };

  const io = getIO();
  io.to(`user-${user.id}`).emit("pabxCall", payload);

  logger.debug(
    `[PabxWebhook] company=${companyId} ${event} ramal=${ramal} user=${
      user.id
    } contactMatched=${!!contact}`
  );

  return res.status(200).json({ ok: true, matched: true });
};

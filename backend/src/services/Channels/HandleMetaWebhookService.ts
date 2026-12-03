import { Op } from "sequelize";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import { logger } from "../../utils/logger";
import { getWbot, initMetaWASocket } from "../../libs/wbot";
import { wbotMessageListener } from "../WbotServices/wbotMessageListener";
import { metaEchoToWAMessage, metaMessageToWAMessage, metaStatusToUpdate } from "./MetaSocketAdapter";
import { brazilAlternateNumber } from "./brazilNumber";
import { importCoexistenceHistory, syncCoexistenceContacts } from "./MetaCoexistenceSyncService";

const META_PROVIDERS = ["meta_cloud", "meta"];

// Campos de webhook tratados. Os três últimos só existem em coexistência
// (número no app WhatsApp Business + Cloud API).
const HANDLED_FIELDS = ["messages", "smb_message_echoes", "history", "smb_app_state_sync"];

/**
 * Sessão da conexão Meta. Normalmente já existe (StartAllWhatsAppsSessions no
 * boot), mas um evento pode chegar antes disso ou depois de um restart da
 * sessão; nesse caso registra a ponte e conecta o listener na hora.
 */
const getMetaSession = (whatsapp: Whatsapp): any => {
  try {
    return getWbot(whatsapp.id);
  } catch {
    const { session, isNew } = initMetaWASocket(whatsapp);
    if (isNew) {
      wbotMessageListener(session, whatsapp.companyId);
    }
    return session;
  }
};

export { brazilAlternateNumber };

/**
 * O `wa_id` que a Meta manda para vários celulares brasileiros vem sem o 9º
 * dígito, enquanto o contato cadastrado no painel (ou vindo do Baileys) tem
 * 13 dígitos. Sem isso cada mensagem recebida criaria um contato/ticket
 * duplicado. Só troca quando já existe contato com o número alternativo; o
 * envio funciona com qualquer das formas (a Graph API resolve o wa_id).
 */
const resolveSenderNumbers = async (
  froms: string[],
  companyId: number
): Promise<Map<string, string>> => {
  const mapping = new Map<string, string>();
  const alternates = new Map<string, string>();
  froms.forEach(from => {
    const alt = brazilAlternateNumber(from);
    if (alt) alternates.set(alt, from);
  });
  if (alternates.size === 0) return mapping;

  const [exactMatches, altMatches] = await Promise.all([
    Contact.findAll({
      where: { companyId, number: { [Op.in]: [...alternates.values()] } },
      attributes: ["number"]
    }),
    Contact.findAll({
      where: { companyId, number: { [Op.in]: [...alternates.keys()] } },
      attributes: ["number"]
    })
  ]);
  const exact = new Set(exactMatches.map(c => c.number));
  altMatches.forEach(contact => {
    const from = alternates.get(contact.number);
    if (from && !exact.has(from)) mapping.set(from, contact.number);
  });
  return mapping;
};

export interface MetaWebhookResult {
  messages: number;
  statuses: number;
  unknownPhoneNumberIds: string[];
}

/**
 * Processa o payload do webhook `whatsapp_business_account`. A Meta pode
 * agrupar vários `entry` e vários `changes` no mesmo POST, por isso tudo é
 * percorrido (a versão anterior lia só entry[0].changes[0]).
 *
 * Só despacha para o `ev` da sessão; persistência, ticket, filas, chatbot e
 * deduplicação ficam com o wbotMessageListener, igual ao Baileys.
 */
const HandleMetaWebhookService = async (body: any): Promise<MetaWebhookResult> => {
  const result: MetaWebhookResult = { messages: 0, statuses: 0, unknownPhoneNumberIds: [] };
  const entries: any[] = Array.isArray(body?.entry) ? body.entry : [];

  for (const entry of entries) {
    const changes: any[] = Array.isArray(entry?.changes) ? entry.changes : [];

    for (const change of changes) {
      const value = change?.value;
      const phoneNumberId: string | undefined = value?.metadata?.phone_number_id;
      const field: string = change?.field;
      if (!HANDLED_FIELDS.includes(field) || !value || !phoneNumberId) continue;

      // eslint-disable-next-line no-await-in-loop
      const whatsapp = await Whatsapp.findOne({
        where: { phoneNumberId, provider: { [Op.in]: META_PROVIDERS } }
      });

      if (!whatsapp) {
        logger.warn(`Meta webhook: nenhuma conexão com phone_number_id ${phoneNumberId}`);
        result.unknownPhoneNumberIds.push(phoneNumberId);
        continue;
      }

      if (field === "smb_app_state_sync") {
        // eslint-disable-next-line no-await-in-loop
        await syncCoexistenceContacts(whatsapp, value);
        continue;
      }

      if (field === "history") {
        // eslint-disable-next-line no-await-in-loop
        const imported = await importCoexistenceHistory(whatsapp, value);
        result.messages += imported.messages;
        continue;
      }

      const session = getMetaSession(whatsapp);

      if (field === "smb_message_echoes") {
        // Enviadas pelo app WhatsApp Business no celular: entram no ticket
        // como mensagens da empresa (fromMe), igual ao celular no Baileys.
        const echoes: any[] = Array.isArray(value.message_echoes) ? value.message_echoes : [];
        // eslint-disable-next-line no-await-in-loop
        const recipients = await resolveSenderNumbers(
          [...new Set(echoes.map(e => String(e?.to || "").replace(/\D/g, "")).filter(Boolean))],
          whatsapp.companyId
        );
        const waEchoes = echoes
          .map(echo => {
            const waMessage = metaEchoToWAMessage(echo, whatsapp.id);
            if (!waMessage) {
              logger.warn(`Meta webhook: eco ${echo?.id} sem número do destinatário (só BSUID); ignorado`);
              return null;
            }
            const to = waMessage.key.remoteJid.split("@")[0];
            const mapped = recipients.get(to);
            if (mapped) waMessage.key.remoteJid = `${mapped}@s.whatsapp.net`;
            return waMessage;
          })
          .filter(Boolean);
        if (waEchoes.length > 0) {
          session.ev.emit("messages.upsert", { messages: waEchoes, type: "notify" });
          result.messages += waEchoes.length;
        }
        continue;
      }

      const messages: any[] = Array.isArray(value.messages) ? value.messages : [];
      if (messages.length > 0) {
        // eslint-disable-next-line no-await-in-loop
        const senders = await resolveSenderNumbers(
          [...new Set(messages.map(m => String(m.from || "")))],
          whatsapp.companyId
        );
        const waMessages = messages.map(m => {
          const waMessage = metaMessageToWAMessage(m, value.contacts, whatsapp.id);
          const mapped = senders.get(String(m.from));
          if (mapped) waMessage.key.remoteJid = `${mapped}@s.whatsapp.net`;
          return waMessage;
        });
        session.ev.emit("messages.upsert", { messages: waMessages, type: "notify" });
        result.messages += waMessages.length;
      }

      const statuses: any[] = Array.isArray(value.statuses) ? value.statuses : [];
      const updates = statuses
        .map(status => {
          if (status?.status === "failed") {
            const error = status.errors?.[0];
            logger.error(
              `Meta: mensagem ${status.id} para ${status.recipient_id} falhou` +
                (error ? ` (${error.code}: ${error.title || error.message})` : "")
            );
          }
          return metaStatusToUpdate(status);
        })
        .filter(Boolean);

      if (updates.length > 0) {
        session.ev.emit("messages.update", updates);
        result.statuses += updates.length;
      }
    }
  }

  return result;
};

export default HandleMetaWebhookService;

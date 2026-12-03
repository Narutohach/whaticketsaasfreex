import { Op } from "sequelize";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import { brazilAlternateNumber } from "./brazilNumber";

/**
 * Coexistência (número usado no app WhatsApp Business e na Cloud API ao mesmo
 * tempo): importa os contatos (`smb_app_state_sync`) e o histórico de
 * conversas (`history`, até 180 dias, em fases e blocos) que a Meta envia
 * depois do Embedded Signup.
 *
 * O histórico é gravado direto no banco, em tickets FECHADOS, de propósito:
 * passar pelo wbotMessageListener abriria um ticket por conversa antiga e
 * dispararia saudação, chatbot, filas e notificações para mensagens de meses
 * atrás. Mídia do histórico entra como texto descritivo (sem download).
 */

const cleanNumber = (value: unknown): string => String(value || "").replace(/\D/g, "");

/** Acha o contato pelo número (com ou sem o 9º dígito BR) ou cria. */
export const findOrCreateCoexistenceContact = async (
  companyId: number,
  whatsappId: number,
  rawNumber: string,
  name?: string
): Promise<Contact | null> => {
  const number = cleanNumber(rawNumber);
  if (!number) return null;

  const candidates = [number];
  const alternate = brazilAlternateNumber(number);
  if (alternate) candidates.push(alternate);

  const existing = await Contact.findOne({
    where: { companyId, number: { [Op.in]: candidates } },
    order: [["id", "ASC"]]
  });

  const cleanName = (name || "").trim();
  if (existing) {
    // Só melhora o nome quando o atual é o próprio número (nunca sobrescreve
    // um nome que o atendente cadastrou).
    if (cleanName && cleanNumber(existing.name) === cleanNumber(existing.number)) {
      await existing.update({ name: cleanName });
    }
    return existing;
  }

  return Contact.create({
    name: cleanName || number,
    number,
    isGroup: false,
    companyId,
    whatsappId
  } as Contact);
};

/** Webhook `smb_app_state_sync`: contatos da agenda do app WhatsApp Business. */
export const syncCoexistenceContacts = async (whatsapp: Whatsapp, value: any): Promise<number> => {
  const items: any[] = Array.isArray(value?.state_sync) ? value.state_sync : [];
  let count = 0;
  for (const item of items) {
    if (item?.type !== "contact" || item?.action === "remove") continue;
    const contact = item.contact || {};
    const number = cleanNumber(contact.phone_number);
    if (!number) continue;
    // eslint-disable-next-line no-await-in-loop
    const saved = await findOrCreateCoexistenceContact(
      whatsapp.companyId,
      whatsapp.id,
      number,
      contact.full_name || contact.first_name
    );
    if (saved) count += 1;
  }
  if (count > 0) {
    logger.info(`Meta coexistência: ${count} contato(s) sincronizado(s) na conexão ${whatsapp.id}`);
  }
  return count;
};

const MEDIA_LABELS: Record<string, string> = {
  image: "📷 Imagem",
  video: "🎥 Vídeo",
  audio: "🎤 Áudio",
  document: "📄 Documento",
  sticker: "Figurinha",
  media_placeholder: "📎 Mídia"
};

/** Texto que representa a mensagem do histórico no ticket. */
export const historyMessageBody = (msg: any): string => {
  const type = String(msg?.type || "");
  if (type === "text") return String(msg.text?.body || "");
  if (MEDIA_LABELS[type]) {
    const media = msg[type] || {};
    const caption = media.caption || media.filename;
    return `${MEDIA_LABELS[type]} (histórico)${caption ? `: ${caption}` : ""}`;
  }
  if (type === "location") {
    const loc = msg.location || {};
    return `📍 Localização${loc.name ? `: ${loc.name}` : ""}`;
  }
  if (type === "contacts") return "👤 Contato compartilhado";
  if (type === "reaction") return "";
  return `[Mensagem do tipo "${type}" no histórico]`;
};

const statusToAck = (status: unknown): number => {
  switch (status) {
    case "read":
    case "played":
      return 4;
    case "delivered":
      return 3;
    case "sent":
      return 2;
    case "error":
      return -1;
    default:
      return 1;
  }
};

/** Webhook `history`: conversas anteriores ao onboarding. */
export const importCoexistenceHistory = async (
  whatsapp: Whatsapp,
  value: any
): Promise<{ threads: number; messages: number }> => {
  const result = { threads: 0, messages: 0 };
  const chunks: any[] = Array.isArray(value?.history) ? value.history : [];

  for (const chunk of chunks) {
    const errors: any[] = Array.isArray(chunk?.errors) ? chunk.errors : [];
    if (errors.length > 0) {
      const error = errors[0];
      logger.warn(
        `Meta coexistência: histórico não importado na conexão ${whatsapp.id} ` +
          `(${error?.code}: ${error?.title || error?.message || "erro"})` +
          (error?.code === 2593109 ? " — o cliente desativou o compartilhamento de histórico no app" : "")
      );
      continue;
    }

    const threads: any[] = Array.isArray(chunk?.threads) ? chunk.threads : [];
    for (const thread of threads) {
      const userNumber = cleanNumber(thread?.id || thread?.context?.wa_id);
      const messages: any[] = Array.isArray(thread?.messages) ? thread.messages : [];
      if (!userNumber || messages.length === 0) continue;

      // eslint-disable-next-line no-await-in-loop
      const contact = await findOrCreateCoexistenceContact(
        whatsapp.companyId,
        whatsapp.id,
        userNumber,
        thread?.context?.username
      );
      if (!contact) continue;

      // Usa o ticket mais recente da conversa nesta conexão; sem nenhum, cria
      // um FECHADO só para guardar o histórico.
      // eslint-disable-next-line no-await-in-loop
      let ticket = await Ticket.findOne({
        where: { contactId: contact.id, whatsappId: whatsapp.id, companyId: whatsapp.companyId },
        order: [["updatedAt", "DESC"]]
      });

      const ordered = [...messages].sort((a, b) => Number(a?.timestamp || 0) - Number(b?.timestamp || 0));
      const last = ordered[ordered.length - 1];

      if (!ticket) {
        // eslint-disable-next-line no-await-in-loop
        ticket = await Ticket.create({
          contactId: contact.id,
          whatsappId: whatsapp.id,
          companyId: whatsapp.companyId,
          status: "closed",
          isGroup: false,
          unreadMessages: 0,
          lastMessage: historyMessageBody(last).slice(0, 255)
        } as Ticket);
      }

      const rows = ordered
        .map(msg => {
          const body = historyMessageBody(msg);
          if (!msg?.id || !body) return null;
          // Mensagem da empresa: tem `to` (eco) ou vem do número da empresa.
          const fromMe = Boolean(msg.to) || cleanNumber(msg.from) !== userNumber;
          const createdAt = new Date(Number(msg.timestamp || 0) * 1000 || Date.now());
          return {
            id: String(msg.id),
            remoteJid: `${userNumber}@s.whatsapp.net`,
            body,
            fromMe,
            read: true,
            ack: fromMe ? statusToAck(msg.history_context?.status) : 0,
            mediaType: "conversation",
            ticketId: ticket!.id,
            contactId: fromMe ? null : contact.id,
            companyId: whatsapp.companyId,
            createdAt,
            updatedAt: createdAt
          };
        })
        .filter(Boolean) as any[];

      if (rows.length === 0) continue;
      // eslint-disable-next-line no-await-in-loop
      await Message.bulkCreate(rows, { ignoreDuplicates: true });
      result.threads += 1;
      result.messages += rows.length;
    }
  }

  if (result.messages > 0) {
    logger.info(
      `Meta coexistência: histórico importado na conexão ${whatsapp.id} — ` +
        `${result.messages} mensagem(ns) em ${result.threads} conversa(s)`
    );
  }
  return result;
};

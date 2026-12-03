import { downloadMediaMessage, WAMessage } from "@whiskeysockets/baileys";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import { logger } from "../../utils/logger";
import { runSerialByKey } from "../../helpers/SerialByKey";
import {
  ensureImportTicket,
  ImportRow,
  insertImportedMessages,
  mediaTypeFromMime,
  saveImportedMedia,
  touchTicketLastMessage
} from "./ImportHelpers";

/**
 * Importação automática: o histórico que o celular manda ao ler o QR Code
 * (evento `messaging-history.set` do Baileys). Antes só os contatos eram
 * aproveitados e as mensagens, descartadas.
 *
 * Nada aqui passa pelo handleMessage: importar não é receber (sem boas-vindas,
 * bot, avaliação, não lidas ou reabrir atendimento).
 */

const CONTENT_TYPES = new Set([
  "conversation",
  "extendedTextMessage",
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "documentWithCaptionMessage",
  "stickerMessage",
  "contactMessage",
  "locationMessage"
]);
const MEDIA_TYPES = new Set([
  "imageMessage",
  "videoMessage",
  "audioMessage",
  "documentMessage",
  "documentWithCaptionMessage",
  "stickerMessage"
]);

// Versões locais (puras) de getContentType/jidNormalizedUser/getBodyMessage:
// independem do Baileys (testáveis) e não geram alerta de "tipo novo" para os
// muitos tipos internos que vêm no histórico.
const IGNORED_KEYS = new Set(["messageContextInfo", "senderKeyDistributionMessage"]);
export const contentTypeOf = (message: any): string | undefined =>
  message ? Object.keys(message).find(k => !IGNORED_KEYS.has(k) && message[k]) : undefined;

export const normalizeJid = (jid?: string | null): string => {
  if (!jid || !jid.includes("@")) return jid || "";
  const [user, server] = jid.split("@");
  return `${user.split(":")[0]}@${server === "c.us" ? "s.whatsapp.net" : server}`;
};

export const historyBody = (m: any, type: string): string => {
  const msg = m.message || {};
  switch (type) {
    case "conversation":
      return msg.conversation || "";
    case "extendedTextMessage":
      return msg.extendedTextMessage?.text || "";
    case "imageMessage":
      return msg.imageMessage?.caption || "";
    case "videoMessage":
      return msg.videoMessage?.caption || "";
    case "audioMessage":
      return "Áudio";
    case "stickerMessage":
      return "sticker";
    case "documentMessage":
      return msg.documentMessage?.title || msg.documentMessage?.fileName || "";
    case "documentWithCaptionMessage": {
      const doc = msg.documentWithCaptionMessage?.message?.documentMessage;
      return doc?.caption || doc?.fileName || "";
    }
    case "contactMessage":
      return msg.contactMessage?.vcard || "";
    case "locationMessage": {
      const loc = msg.locationMessage;
      return loc ? `📍 https://maps.google.com/maps?q=${loc.degreesLatitude}%2C${loc.degreesLongitude}` : "";
    }
    default:
      return "";
  }
};

const digits = (jid?: string | null) => (jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");

const tsToDate = (ts: unknown): Date => {
  const n =
    typeof ts === "number"
      ? ts
      : typeof ts === "object" && ts !== null
        ? Number((ts as any).toNumber?.() ?? (ts as any).low)
        : Number(ts);
  return new Date((Number.isFinite(n) && n > 0 ? n : Date.now() / 1000) * 1000);
};

const skipChat = (jid: string) =>
  !jid ||
  jid === "status@broadcast" ||
  jid.endsWith("@broadcast") ||
  jid.endsWith("@newsletter");

interface HistoryInput {
  wbot: any;
  whatsappId: number;
  companyId: number;
  messages?: WAMessage[];
  chats?: Array<{ id: string; name?: string | null; pnJid?: string | null; lidJid?: string | null }>;
  contacts?: Array<{ id: string; name?: string; notify?: string; verifiedName?: string }>;
}

// Download das mídias fora do caminho principal, 2 por vez.
const mediaQueue: Array<() => Promise<void>> = [];
let mediaRunning = 0;
const pumpMedia = () => {
  while (mediaRunning < 2 && mediaQueue.length) {
    const job = mediaQueue.shift()!;
    mediaRunning += 1;
    job()
      .catch(() => undefined)
      .finally(() => {
        mediaRunning -= 1;
        pumpMedia();
      });
  }
};

const queueMediaDownload = (wbot: any, msg: WAMessage, row: ImportRow) => {
  mediaQueue.push(async () => {
    const Message = (await import("../../models/Message")).default;
    try {
      const buffer = (await downloadMediaMessage(
        msg,
        "buffer",
        {},
        { logger: undefined as any, reuploadRequest: wbot.updateMediaMessage }
      )) as Buffer;
      const content: any =
        msg.message?.imageMessage ||
        msg.message?.videoMessage ||
        msg.message?.audioMessage ||
        msg.message?.stickerMessage ||
        msg.message?.documentMessage ||
        msg.message?.documentWithCaptionMessage?.message?.documentMessage;
      const mimetype: string = content?.mimetype || "application/octet-stream";
      const ext = mimetype.split("/")[1]?.split(";")[0] || "bin";
      const name = content?.fileName || `${row.id}.${ext}`;
      const filename = await saveImportedMedia(row.companyId, name, buffer);
      await Message.update(
        { mediaUrl: filename, mediaType: mediaTypeFromMime(mimetype) },
        { where: { id: row.id } }
      );
    } catch {
      // Mídia antiga some dos servidores do WhatsApp: fica o aviso no texto.
      await Message.update(
        { body: row.body ? `${row.body}\n📎 Mídia antiga indisponível` : "📎 Mídia antiga indisponível" },
        { where: { id: row.id } }
      );
    }
  });
  pumpMedia();
};

const importHistoryBatch = async ({
  wbot,
  whatsappId,
  companyId,
  messages = [],
  chats = [],
  contacts = []
}: HistoryInput): Promise<number> => {
  if (!messages.length) return 0;

  const whatsapp = await Whatsapp.findByPk(whatsappId, { include: ["queues"] });
  if (!whatsapp) return 0;

  const nameByJid = new Map<string, string>();
  contacts.forEach(c => {
    const name = c.name || c.notify || c.verifiedName;
    if (c.id && name) nameByJid.set(normalizeJid(c.id), name);
  });
  const pnByLid = new Map<string, string>();
  chats.forEach(ch => {
    if (ch.name) nameByJid.set(ch.id, ch.name);
    if (ch.id?.endsWith("@lid") && ch.pnJid) pnByLid.set(ch.id, ch.pnJid);
    if (ch.lidJid && ch.id?.endsWith("@s.whatsapp.net")) pnByLid.set(ch.lidJid, ch.id);
  });

  const byChat = new Map<string, WAMessage[]>();
  messages.forEach(m => {
    const jid = m.key?.remoteJid ? normalizeJid(m.key.remoteJid) : "";
    if (skipChat(jid) || !m.message) return;
    const type = contentTypeOf(m.message);
    if (!type || !CONTENT_TYPES.has(type)) return;
    if (!byChat.has(jid)) byChat.set(jid, []);
    byChat.get(jid)!.push(m);
  });

  const participantCache = new Map<string, Contact>();
  let total = 0;

  for (const [jid, chatMsgs] of byChat) {
    // Mesma fila por conversa do listener: não cruza com mensagem nova.
    total += await runSerialByKey(`${whatsappId}:${jid}`, async () => {
      const isGroup = jid.endsWith("@g.us");
      const isLid = jid.endsWith("@lid");
      const phoneJid =
        isLid
          ? pnByLid.get(jid) ||
            (chatMsgs.find(m => (m.key as any).senderPn)?.key as any)?.senderPn ||
            null
          : null;
      const pushName = chatMsgs.find(m => !m.key.fromMe && m.pushName)?.pushName;
      const number = isGroup ? digits(jid) : digits(phoneJid || jid);
      const name =
        nameByJid.get(jid) || (phoneJid && nameByJid.get(phoneJid)) || (!isGroup && pushName) || number;

      const contact = await CreateOrUpdateContactService({
        name,
        number,
        isGroup,
        isLid,
        lid: isLid ? digits(jid) : null,
        companyId,
        whatsappId,
        profilePicUrl: `${process.env.FRONTEND_URL}/nopicture.png`
      } as any);

      const { ticket } = await ensureImportTicket(contact, whatsapp, companyId);

      const rows: ImportRow[] = [];
      const mediaMsgs = new Map<string, WAMessage>();
      for (const m of chatMsgs) {
        const type = contentTypeOf(m.message)!;
        let contactId: number | null = m.key.fromMe ? null : contact.id;
        if (isGroup && !m.key.fromMe && m.key.participant) {
          const pJid = normalizeJid(m.key.participant);
          let pContact = participantCache.get(pJid);
          if (!pContact) {
            const pIsLid = pJid.endsWith("@lid");
            const pPhone = (m.key as any).participantPn;
            pContact = await CreateOrUpdateContactService({
              name: nameByJid.get(pJid) || m.pushName || digits(pPhone || pJid),
              number: digits(pPhone || pJid),
              isGroup: false,
              isLid: pIsLid && !pPhone,
              lid: pIsLid ? digits(pJid) : null,
              companyId,
              whatsappId,
              profilePicUrl: `${process.env.FRONTEND_URL}/nopicture.png`
            } as any);
            participantCache.set(pJid, pContact);
          }
          contactId = pContact.id;
        }

        const body = historyBody(m, type);

        const row: ImportRow = {
          id: m.key.id!,
          ticketId: ticket.id,
          companyId,
          contactId,
          body,
          fromMe: !!m.key.fromMe,
          mediaType: type,
          createdAt: tsToDate(m.messageTimestamp),
          remoteJid: m.key.remoteJid,
          participant: m.key.participant || null,
          dataJson: JSON.stringify(m),
          ack: m.key.fromMe ? 3 : 0,
          queueId: ticket.queueId
        };
        rows.push(row);
        if (MEDIA_TYPES.has(type)) mediaMsgs.set(row.id, m);
      }

      const inserted = await insertImportedMessages(rows);
      await touchTicketLastMessage(ticket, inserted);
      inserted.forEach(row => {
        const m = mediaMsgs.get(row.id);
        if (m) queueMediaDownload(wbot, m, row);
      });
      return inserted.length;
    });
  }

  return total;
};

/** Ponto de entrada do evento; processa um lote por vez por conexão. */
const ImportWhatsAppHistoryService = (input: HistoryInput): Promise<number> =>
  runSerialByKey(`history:${input.whatsappId}`, async () => {
    try {
      const count = await importHistoryBatch(input);
      if (count) {
        logger.info(`Histórico importado na conexão ${input.whatsappId}: ${count} mensagens`);
      }
      return count;
    } catch (err: any) {
      logger.error(`Falha ao importar histórico da conexão ${input.whatsappId}: ${err?.message}`);
      return 0;
    }
  });

export default ImportWhatsAppHistoryService;

import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import Queue from "../../models/Queue";
import Contact from "../../models/Contact";
import { pickGroupQueueId } from "../../helpers/GroupQueue";
import { resolveInsideFolder, sanitizeUploadFileName } from "../../helpers/UploadSecurity";

/**
 * Peças comuns às duas importações de conversas antigas:
 * - automática: histórico que o celular envia ao ler o QR Code;
 * - manual: arquivo de "Exportar conversa" do WhatsApp.
 *
 * Regra de ouro: importar NÃO é receber. Nada aqui dispara boas-vindas, bot,
 * avaliação, contador de não lidas ou reabre atendimento.
 */

const MEDIA_ROOT = path.resolve(__dirname, "..", "..", "..", "public");

export const saveImportedMedia = async (
  companyId: number,
  originalName: string,
  data: Buffer
): Promise<string> => {
  const folder = resolveInsideFolder(MEDIA_ROOT, `company${companyId}`);
  await fs.promises.mkdir(folder, { recursive: true });
  const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${sanitizeUploadFileName(originalName)}`;
  await fs.promises.writeFile(resolveInsideFolder(folder, filename), data);
  return filename;
};

/**
 * Atendimento onde as mensagens importadas entram: o que já existe para o
 * contato nesta conexão (há um único por contato+conexão) ou um novo,
 * FECHADO, na fila da conexão — para não aparecer como conversa nova.
 */
export const ensureImportTicket = async (
  contact: Contact,
  whatsapp: Whatsapp,
  companyId: number
): Promise<{ ticket: Ticket; created: boolean }> => {
  const where = { contactId: contact.id, companyId, whatsappId: whatsapp.id };
  const existing = await Ticket.findOne({ where });
  if (existing) return { ticket: existing, created: false };

  const queues =
    whatsapp.queues ||
    (
      await Whatsapp.findByPk(whatsapp.id, {
        include: [{ model: Queue, as: "queues", attributes: ["id", "orderQueue"] }]
      })
    )?.queues ||
    [];

  try {
    const ticket = await Ticket.create({
      contactId: contact.id,
      companyId,
      whatsappId: whatsapp.id,
      status: "closed",
      isGroup: contact.isGroup,
      unreadMessages: 0,
      queueId: queues?.length ? pickGroupQueueId(queues) : null
    } as Ticket);
    return { ticket, created: true };
  } catch (err) {
    // Corrida com uma mensagem nova criando o atendimento ao mesmo tempo.
    const raced = await Ticket.findOne({ where });
    if (raced) return { ticket: raced, created: false };
    throw err;
  }
};

export interface ImportRow {
  id: string;
  ticketId: number;
  companyId: number;
  contactId?: number | null;
  body: string;
  fromMe: boolean;
  mediaType: string;
  mediaUrl?: string | null;
  createdAt: Date;
  remoteJid?: string | null;
  participant?: string | null;
  dataJson?: string | null;
  ack?: number;
  queueId?: number | null;
}

/** Grava em lote, sem duplicar o que já existe. Devolve as que entraram. */
export const insertImportedMessages = async (rows: ImportRow[]): Promise<ImportRow[]> => {
  if (!rows.length) return [];
  const existing = await Message.findAll({
    where: { id: { [Op.in]: rows.map(r => r.id) } },
    attributes: ["id"]
  });
  const known = new Set(existing.map(m => m.id));
  const fresh = rows.filter((r, i) => !known.has(r.id) && rows.findIndex(o => o.id === r.id) === i);
  if (!fresh.length) return [];

  await Message.bulkCreate(
    fresh.map(r => ({
      ...r,
      read: true,
      ack: r.ack ?? (r.fromMe ? 3 : 0),
      updatedAt: r.createdAt
    })) as any[],
    { ignoreDuplicates: true }
  );
  return fresh;
};

/** Última mensagem na lista de atendimentos, só se a importada for a mais nova. */
export const touchTicketLastMessage = async (ticket: Ticket, rows: ImportRow[]): Promise<void> => {
  if (!rows.length) return;
  const newest = rows.reduce((a, b) => (a.createdAt > b.createdAt ? a : b));
  const latest = await Message.findOne({
    where: { ticketId: ticket.id },
    order: [["createdAt", "DESC"]],
    attributes: ["id"]
  });
  if (latest?.id === newest.id) {
    await ticket.update({ lastMessage: newest.body || "📎 Mídia" });
  }
};

export const mediaTypeFromMime = (mime?: string | null): string => {
  const top = (mime || "").split("/")[0];
  return ["image", "video", "audio"].includes(top) ? top : "application";
};

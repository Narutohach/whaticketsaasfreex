import fs from "fs";
import path from "path";
import crypto from "crypto";
import yauzl from "yauzl";
import mime from "mime-types";
import AppError from "../../errors/AppError";
import Ticket from "../../models/Ticket";
import { parseExportedChat, ParsedExport } from "./ParseExportedChat";
import {
  ImportRow,
  insertImportedMessages,
  mediaTypeFromMime,
  saveImportedMedia,
  touchTicketLastMessage
} from "./ImportHelpers";

/**
 * Importação manual: arquivo de "Exportar conversa" do WhatsApp (.txt, ou
 * .zip com o .txt e as mídias) para dentro de um atendimento.
 */

const MAX_ENTRY_BYTES = 60 * 1024 * 1024;

interface ExportFile {
  text: string;
  readAttachment: (name: string) => Promise<Buffer | null>;
  close: () => void;
}

const openZip = (filePath: string): Promise<ExportFile> =>
  new Promise((resolve, reject) => {
    yauzl.open(filePath, { lazyEntries: true, autoClose: false }, (err, zip) => {
      if (err || !zip) return reject(new AppError("ERR_IMPORT_INVALID_ZIP", 400));
      const entries = new Map<string, yauzl.Entry>();
      zip.on("entry", (entry: yauzl.Entry) => {
        if (!/\/$/.test(entry.fileName)) entries.set(path.basename(entry.fileName), entry);
        zip.readEntry();
      });
      zip.on("error", () => reject(new AppError("ERR_IMPORT_INVALID_ZIP", 400)));
      zip.on("end", async () => {
        const readEntry = (entry: yauzl.Entry): Promise<Buffer> =>
          new Promise((res, rej) => {
            if (entry.uncompressedSize > MAX_ENTRY_BYTES) return rej(new Error("too big"));
            zip.openReadStream(entry, (e, stream) => {
              if (e || !stream) return rej(e);
              const chunks: Buffer[] = [];
              stream.on("data", c => chunks.push(c));
              stream.on("end", () => res(Buffer.concat(chunks)));
              stream.on("error", rej);
            });
          });

        const txtEntry =
          entries.get("_chat.txt") ||
          Array.from(entries.values()).find(e => /\.txt$/i.test(e.fileName));
        if (!txtEntry) {
          zip.close();
          return reject(new AppError("ERR_IMPORT_NO_CHAT_TXT", 400));
        }
        try {
          const text = (await readEntry(txtEntry)).toString("utf8");
          resolve({
            text,
            readAttachment: async name => {
              const entry = entries.get(path.basename(name));
              if (!entry) return null;
              try {
                return await readEntry(entry);
              } catch {
                return null;
              }
            },
            close: () => zip.close()
          });
        } catch {
          zip.close();
          reject(new AppError("ERR_IMPORT_INVALID_ZIP", 400));
        }
      });
      zip.readEntry();
    });
  });

const openExport = async (filePath: string, originalName: string): Promise<ExportFile> => {
  if (/\.zip$/i.test(originalName)) return openZip(filePath);
  if (/\.txt$/i.test(originalName)) {
    const text = await fs.promises.readFile(filePath, "utf8");
    return { text, readAttachment: async () => null, close: () => undefined };
  }
  throw new AppError("ERR_IMPORT_INVALID_FILE", 400);
};

export const previewExportedChat = async (
  filePath: string,
  originalName: string
): Promise<{ total: number; authors: ParsedExport["authors"]; from?: Date; to?: Date }> => {
  const file = await openExport(filePath, originalName);
  try {
    const { messages, authors } = parseExportedChat(file.text);
    if (!messages.length) throw new AppError("ERR_IMPORT_EMPTY", 400);
    return {
      total: messages.length,
      authors,
      from: messages[0].date,
      to: messages[messages.length - 1].date
    };
  } finally {
    file.close();
  }
};

interface ImportRequest {
  ticket: Ticket;
  filePath: string;
  originalName: string;
  /** Nome que aparece no arquivo para o lado da empresa (vira "enviada"). */
  ownerAuthor: string;
}

export const importExportedChat = async ({
  ticket,
  filePath,
  originalName,
  ownerAuthor
}: ImportRequest): Promise<{ imported: number; total: number; media: number }> => {
  const file = await openExport(filePath, originalName);
  try {
    const { messages } = parseExportedChat(file.text);
    if (!messages.length) throw new AppError("ERR_IMPORT_EMPTY", 400);

    const rows: ImportRow[] = [];
    let media = 0;

    for (let i = 0; i < messages.length; i += 1) {
      const m = messages[i];
      const fromMe = m.author === ownerAuthor;
      // Id estável: importar o mesmo arquivo de novo não duplica.
      const id = `IMPORT-${crypto
        .createHash("sha1")
        .update(`${ticket.id}|${i}|${m.date.getTime()}|${m.author}|${m.text}|${m.attachment || ""}`)
        .digest("hex")
        .slice(0, 28)}`;

      let body = m.text;
      // Grupo: o remetente não é o contato do atendimento — mostra o nome.
      if (ticket.isGroup && !fromMe) body = `*${m.author}:*\n${body}`.trim();

      let mediaUrl: string | null = null;
      let mediaType = "conversation";
      if (m.attachment) {
        const data = await file.readAttachment(m.attachment);
        if (data) {
          mediaUrl = await saveImportedMedia(ticket.companyId, m.attachment, data);
          mediaType = mediaTypeFromMime(mime.lookup(m.attachment) || null);
          if (!body) body = m.attachment;
          media += 1;
        } else {
          body = `${body}\n📎 ${m.attachment} (não veio no arquivo exportado)`.trim();
        }
      } else if (m.mediaOmitted) {
        body = "📎 Mídia não incluída na exportação";
      }

      rows.push({
        id,
        ticketId: ticket.id,
        companyId: ticket.companyId,
        contactId: fromMe ? null : ticket.contactId,
        body,
        fromMe,
        mediaType,
        mediaUrl,
        createdAt: m.date,
        queueId: ticket.queueId
      });
    }

    const inserted = await insertImportedMessages(rows);
    await touchTicketLastMessage(ticket, inserted);

    // Sem evento por mensagem: a tela recarrega a conversa ao terminar.
    return { imported: inserted.length, total: messages.length, media };
  } finally {
    file.close();
  }
};

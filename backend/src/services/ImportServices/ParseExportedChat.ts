/**
 * Lê o texto de "Exportar conversa" do WhatsApp (Android e iPhone, pt-BR/en).
 *
 * Android:  16/11/2026 16:27 - Daniel Hach: Boa tarde
 *           16/11/2026, 4:27 PM - Daniel Hach: Boa tarde
 *           IMG-20261116-WA0001.jpg (arquivo anexado)
 * iPhone:   [16/11/2026, 16:27:05] Daniel Hach: Boa tarde
 *           ‎<anexado: 00000012-PHOTO-2026-11-16-16-27-05.jpg>
 * Linhas sem "Nome: " (avisos de criptografia, "fulano adicionou…") são do
 * sistema e ficam de fora. Linhas que não começam com data continuam a
 * mensagem anterior (texto com quebra de linha).
 */

export interface ExportedMessage {
  date: Date;
  author: string;
  text: string;
  attachment?: string;
  mediaOmitted?: boolean;
}

export interface ParsedExport {
  messages: ExportedMessage[];
  authors: Array<{ name: string; count: number }>;
}

const INVISIBLE = /[‎‏‪-‮⁦-⁩﻿]/g;

const LINE =
  /^\[?(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:[-–]\s*)?(.*)$/;

const ATTACHED_ANDROID = /^(.+?\.[A-Za-z0-9]{2,5})\s+\((?:arquivo anexado|file attached|archivo adjunto)\)\s*$/i;
const ATTACHED_IOS = /^<(?:anexado|attached|adjunto):\s*(.+?)>\s*$/i;
const OMITTED = /^<(?:m[íi]dia oculta|media omitted|multimedia omitido|arquivo de m[íi]dia oculto)>\s*$/i;

const toDate = (d: string, m: string, y: string, h: string, min: string, s?: string, ampm?: string): Date => {
  let year = Number(y);
  if (year < 100) year += 2000;
  let hour = Number(h);
  const pm = ampm && /p/i.test(ampm);
  const am = ampm && /a/i.test(ampm);
  if (pm && hour < 12) hour += 12;
  if (am && hour === 12) hour = 0;
  return new Date(year, Number(m) - 1, Number(d), hour, Number(min), s ? Number(s) : 0);
};

const classify = (raw: string): Pick<ExportedMessage, "text" | "attachment" | "mediaOmitted"> => {
  const text = raw.trim();
  const ios = text.match(ATTACHED_IOS);
  if (ios) return { text: "", attachment: ios[1].trim() };
  // Android: "arquivo.jpg (arquivo anexado)" pode vir seguido da legenda.
  const [first, ...rest] = text.split("\n");
  const android = first.trim().match(ATTACHED_ANDROID);
  if (android) return { text: rest.join("\n").trim(), attachment: android[1].trim() };
  if (OMITTED.test(text)) return { text: "", mediaOmitted: true };
  return { text };
};

export const parseExportedChat = (content: string): ParsedExport => {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const raw: Array<{ date: Date; author: string; body: string }> = [];
  let current: { date: Date; author: string; body: string } | null = null;

  lines.forEach(original => {
    const line = original.replace(INVISIBLE, "");
    const match = line.match(LINE);
    if (match) {
      const [, d, m, y, h, min, s, ampm, rest] = match;
      const sep = rest.indexOf(": ");
      if (sep <= 0) {
        current = null; // mensagem de sistema
        return;
      }
      current = {
        date: toDate(d, m, y, h, min, s, ampm),
        author: rest.slice(0, sep).trim(),
        body: rest.slice(sep + 2)
      };
      raw.push(current);
    } else if (current) {
      current.body += `\n${line}`;
    }
  });

  const messages = raw
    .filter(r => !Number.isNaN(r.date.getTime()))
    .map(r => ({ date: r.date, author: r.author, ...classify(r.body) }))
    .filter(m => m.text || m.attachment || m.mediaOmitted);

  const counts = new Map<string, number>();
  messages.forEach(m => counts.set(m.author, (counts.get(m.author) || 0) + 1));
  const authors = Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return { messages, authors };
};

export default parseExportedChat;

/**
 * Ponte entre a Cloud API oficial da Meta e o pipeline existente, que foi
 * escrito em cima do formato de mensagens do Baileys (wbotMessageListener:
 * contato, ticket, filas, chatbot, Typebot, IA, Flow Builder, persistência).
 *
 * Em vez de duplicar esse pipeline, uma conexão `meta_cloud` ganha um
 * "socket" com a mesma superfície que o pipeline usa (mesma ideia do
 * provider `fake`, ver initFakeWASocket em libs/wbot.ts):
 *
 *  - entrada: o webhook converte cada mensagem da Meta em um WAMessage e
 *    emite `messages.upsert` no `ev` do socket;
 *  - saída: `sendMessage(jid, content)` traduz o conteúdo Baileys para a
 *    Cloud API e, igual ao Baileys real, "ecoa" a mensagem enviada em
 *    `messages.upsert` — é esse eco que grava a Message no banco;
 *  - status: `statuses` do webhook viram `messages.update` (ack).
 */
import { EventEmitter } from "events";
import fs from "fs";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import { decrypt } from "../../helpers/crypto";
import { logger } from "../../utils/logger";
import {
  InteractiveOption,
  MetaCloudApiChannelProvider,
  MetaMediaType,
  toMetaMediaType
} from "./MetaCloudApiChannelProvider";
import { resolveApiVersion } from "./MetaCloudApiChannelProvider";
import { fetchMediaBuffer, resolveSafeLocalMediaPath } from "../../helpers/SafeOutbound";

export const isMetaProvider = (provider?: string | null): boolean =>
  provider === "meta_cloud" || provider === "meta";

export const buildMetaProvider = (whatsapp: Whatsapp): MetaCloudApiChannelProvider => {
  const accessToken = whatsapp.token ? decrypt(whatsapp.token) : "";
  if (!whatsapp.phoneNumberId || !accessToken) {
    throw new AppError("ERR_META_CLOUD_CREDENTIALS_MISSING");
  }
  return new MetaCloudApiChannelProvider({
    phoneNumberId: whatsapp.phoneNumberId,
    wabaId: whatsapp.wabaId,
    accessToken,
    apiVersion: resolveApiVersion(whatsapp.apiVersion)
  });
};

const jidToNumber = (jid: string): string => String(jid).split("@")[0].replace(/\D/g, "");

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

// ---------------------------------------------------------------------------
// Mídia
// ---------------------------------------------------------------------------

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "application/pdf": "pdf"
};

const baseMime = (mimetype: string): string => mimetype.split(";")[0].trim().toLowerCase();

const EXTRA_MIME_BY_EXT: Record<string, string> = {
  jpeg: "image/jpeg",
  opus: "audio/ogg",
  txt: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
};

/** Mimetype pela extensão do nome do arquivo ou da URL (sem query string). */
const mimeFromName = (name?: string): string | undefined => {
  if (!name) return undefined;
  const ext = name.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
  if (!ext) return undefined;
  if (EXTRA_MIME_BY_EXT[ext]) return EXTRA_MIME_BY_EXT[ext];
  return Object.keys(MIME_EXTENSIONS).find(mime => MIME_EXTENSIONS[mime] === ext);
};

const sniffImageMime = (buffer: Buffer): string => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return "image/jpeg";
  if (buffer.length >= 4 && buffer.toString("hex", 0, 4) === "89504e47") return "image/png";
  if (buffer.length >= 12 && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buffer.length >= 3 && buffer.toString("ascii", 0, 3) === "GIF") return "image/gif";
  return "image/jpeg";
};

const loadMediaSource = async (source: any): Promise<Buffer> => {
  if (Buffer.isBuffer(source)) return source;
  if (source instanceof Uint8Array) return Buffer.from(source);
  const url: string | undefined = source?.url?.toString();
  if (!url) throw new AppError("ERR_META_MEDIA_SOURCE_INVALID");
  // URL de mídia pode vir de nó do Flow Builder ou do Typebot (controlados
  // pelo cliente do SaaS): bloqueia hosts internos (SSRF) e só lê arquivo
  // local dentro de public/ (antes, "/app/.env" era lido e enviado).
  if (/^https?:\/\//i.test(url)) {
    return (await fetchMediaBuffer(url)).buffer;
  }
  return fs.promises.readFile(await resolveSafeLocalMediaPath(url));
};

/**
 * `__localBuffer` é não-enumerável de propósito: JSON.stringify (usado para
 * gravar dataJson) ignora a propriedade, então o arquivo não vai parar no
 * banco, mas o downloadMedia do listener ainda consegue usá-lo sem baixar
 * de novo da Meta o que acabou de ser enviado.
 */
const attachLocalBuffer = (mediaMessage: Record<string, any>, buffer: Buffer) => {
  Object.defineProperty(mediaMessage, "__localBuffer", {
    value: buffer,
    enumerable: false
  });
  return mediaMessage;
};

/**
 * Chamado pelo downloadMedia do wbotMessageListener para mensagens de
 * conexões Meta (`__metaMediaId`). Devolve null quando a mídia não é da Meta.
 */
export const downloadMetaMedia = async (
  mediaMessage: any
): Promise<{ buffer: Buffer; mimetype: string } | null> => {
  if (!mediaMessage) return null;
  if (mediaMessage.__localBuffer) {
    return { buffer: mediaMessage.__localBuffer, mimetype: mediaMessage.mimetype };
  }
  if (!mediaMessage.__metaMediaId || !mediaMessage.__metaWhatsappId) return null;

  const whatsapp = await Whatsapp.findByPk(mediaMessage.__metaWhatsappId);
  if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  return buildMetaProvider(whatsapp).downloadMedia(mediaMessage.__metaMediaId);
};

// ---------------------------------------------------------------------------
// Entrada: mensagem da Meta -> WAMessage
// ---------------------------------------------------------------------------

const mediaKeyByType: Record<string, string> = {
  image: "imageMessage",
  video: "videoMessage",
  audio: "audioMessage",
  document: "documentMessage",
  sticker: "stickerMessage"
};

const buildVcard = (contact: any): string => {
  const name = contact?.name?.formatted_name || contact?.name?.first_name || "Contato";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:;${name};;;`, `FN:${name}`];
  (contact?.phones || []).forEach((phone: any) => {
    const waid = phone.wa_id ? `;waid=${phone.wa_id}` : "";
    lines.push(`TEL;type=CELL${waid}:${phone.phone || phone.wa_id || ""}`);
  });
  lines.push("END:VCARD");
  return lines.join("\n");
};

export const metaMessageToWAMessage = (
  metaMsg: any,
  contacts: any[] | undefined,
  whatsappId: number
): any => {
  const from = String(metaMsg.from || "");
  const profile = (contacts || []).find(c => c.wa_id === from)?.profile;
  const quotedId: string | undefined = metaMsg.context?.id;
  const contextInfo = quotedId ? { stanzaId: quotedId } : undefined;
  const { type } = metaMsg;

  let message: Record<string, any>;

  if (type === "text") {
    const text = metaMsg.text?.body || "";
    message = contextInfo
      ? { extendedTextMessage: { text, contextInfo } }
      : { conversation: text };
  } else if (mediaKeyByType[type]) {
    const media = metaMsg[type] || {};
    const content: Record<string, any> = {
      mimetype: media.mime_type,
      __metaMediaId: media.id,
      __metaWhatsappId: whatsappId,
      ...(contextInfo ? { contextInfo } : {})
    };
    if (media.caption) content.caption = media.caption;
    if (type === "audio") content.ptt = !!media.voice;
    if (type === "document") {
      content.fileName = media.filename;
      content.title = media.caption || media.filename;
    }
    message = { [mediaKeyByType[type]]: content };
  } else if (type === "location") {
    const loc = metaMsg.location || {};
    message = {
      locationMessage: {
        degreesLatitude: loc.latitude,
        degreesLongitude: loc.longitude,
        name: loc.name,
        address: loc.address
      }
    };
  } else if (type === "contacts") {
    const contact = metaMsg.contacts?.[0];
    message = {
      contactMessage: {
        displayName: contact?.name?.formatted_name || "Contato",
        vcard: buildVcard(contact)
      }
    };
  } else if (type === "interactive" && metaMsg.interactive?.type === "button_reply") {
    const reply = metaMsg.interactive.button_reply || {};
    message = {
      buttonsResponseMessage: {
        selectedButtonId: reply.id,
        selectedDisplayText: reply.title,
        ...(contextInfo ? { contextInfo } : {})
      }
    };
  } else if (type === "interactive" && metaMsg.interactive?.type === "list_reply") {
    const reply = metaMsg.interactive.list_reply || {};
    message = {
      listResponseMessage: {
        title: reply.title,
        singleSelectReply: { selectedRowId: reply.id },
        ...(contextInfo ? { contextInfo } : {})
      }
    };
  } else if (type === "button") {
    // Resposta a botão de quick reply de template.
    message = {
      templateButtonReplyMessage: {
        selectedId: metaMsg.button?.payload || metaMsg.button?.text,
        selectedDisplayText: metaMsg.button?.text,
        ...(contextInfo ? { contextInfo } : {})
      }
    };
  } else if (type === "reaction") {
    message = {
      reactionMessage: {
        key: { id: metaMsg.reaction?.message_id, remoteJid: `${from}@s.whatsapp.net` },
        text: metaMsg.reaction?.emoji || ""
      }
    };
  } else {
    message = { conversation: `[Mensagem do tipo "${type}" não suportada]` };
  }

  return {
    key: {
      remoteJid: `${from}@s.whatsapp.net`,
      fromMe: false,
      id: metaMsg.id
    },
    message,
    pushName: profile?.name || from,
    messageTimestamp: Number(metaMsg.timestamp) || nowSeconds()
  };
};

/**
 * Falha de entrega. Fora da faixa do WAMessageStatus do Baileys (0..5) de
 * propósito: o 0 (ERROR) é o valor padrão da coluna ack, o mesmo de uma
 * mensagem recém-criada, e no front aparecia como relógio "enviando".
 */
export const MESSAGE_ACK_FAILED = -1;

/**
 * Coexistência: mensagem que a empresa enviou pelo app WhatsApp Business no
 * celular (webhook `smb_message_echoes`, ou mensagem da empresa no `history`).
 * Vira uma mensagem `fromMe` da conversa com o cliente (`to`), igual a uma
 * mensagem enviada pelo celular no Baileys. Sem `to` (só BSUID) não há como
 * achar o contato: devolve null.
 */
export const metaEchoToWAMessage = (echo: any, whatsappId: number): any | null => {
  const to = String(echo?.to || "").replace(/\D/g, "");
  if (!to || !echo?.id) return null;
  const waMessage = metaMessageToWAMessage({ ...echo, from: to }, [], whatsappId);
  waMessage.key.fromMe = true;
  waMessage.key.remoteJid = `${to}@s.whatsapp.net`;
  delete waMessage.pushName;
  return waMessage;
};

// Valores de WAMessageStatus do Baileys (proto.WebMessageInfo.Status).
const META_STATUS_TO_ACK: Record<string, number> = {
  failed: MESSAGE_ACK_FAILED,
  sent: 2,
  delivered: 3,
  read: 4
};

// Códigos de erro da Cloud API mais comuns, em linguagem de atendente.
const META_ERROR_HINTS: Record<number, string> = {
  130472: "o número do cliente faz parte de um experimento da Meta e não recebe mensagens comerciais",
  130497: "a conta não tem permissão para enviar mensagens para este país (número de teste ou conta restrita)",
  131026: "o destinatário não pode receber esta mensagem (sem WhatsApp, versão antiga ou não aceitou os termos)",
  131030: "o número não está na lista de destinatários permitidos do número de teste",
  131047: "a janela de 24h expirou; envie um template aprovado",
  131049: "a Meta limitou o envio para manter a qualidade (o cliente recebeu muitas mensagens comerciais)",
  131050: "o cliente optou por não receber mensagens de marketing",
  131051: "tipo de mensagem não suportado",
  131053: "falha ao enviar a mídia"
};

export const describeMetaDeliveryError = (status: any): string => {
  const error = status?.errors?.[0];
  if (!error) return "A Meta não entregou a mensagem (motivo não informado).";
  const code = Number(error.code);
  const hint = META_ERROR_HINTS[code];
  const original = error.error_data?.details || error.title || error.message || "";
  const text = hint ? `Não entregue: ${hint}.` : `Não entregue: ${original || "erro da Meta"}.`;
  return `${text} (código ${code || "?"}${hint && original ? ` — ${original}` : ""})`.slice(0, 500);
};

export const metaStatusToUpdate = (status: any): any | null => {
  const ack = META_STATUS_TO_ACK[status?.status];
  if (ack === undefined || !status?.id) return null;
  const update: Record<string, any> = { status: ack };
  if (ack === MESSAGE_ACK_FAILED) {
    update.deliveryError = describeMetaDeliveryError(status);
  }
  return {
    key: {
      id: status.id,
      remoteJid: `${status.recipient_id}@s.whatsapp.net`,
      fromMe: true
    },
    update
  };
};

// ---------------------------------------------------------------------------
// Saída: conteúdo Baileys -> Cloud API (+ eco no formato Baileys)
// ---------------------------------------------------------------------------

interface SendResult {
  id: string;
  message: Record<string, any>;
}

const quotedIdFrom = (options: any): string | undefined => options?.quoted?.key?.id || undefined;

const sendMediaContent = async (
  provider: MetaCloudApiChannelProvider,
  to: string,
  content: any,
  quotedMsgId: string | undefined
): Promise<SendResult> => {
  let kind: MetaMediaType;
  let source: any;
  if (content.image) {
    kind = "image";
    source = content.image;
  } else if (content.video) {
    kind = "video";
    source = content.video;
  } else if (content.audio) {
    kind = "audio";
    source = content.audio;
  } else if (content.sticker) {
    kind = "sticker";
    source = content.sticker;
  } else {
    kind = "document";
    source = content.document;
  }

  const buffer = await loadMediaSource(source);

  let mimetype = content.mimetype ? baseMime(content.mimetype) : "";
  if (!mimetype && kind !== "image") {
    mimetype = mimeFromName(content.fileName) || mimeFromName(source?.url) || "";
  }
  if (!mimetype) {
    if (kind === "image") mimetype = sniffImageMime(buffer);
    else if (kind === "video") mimetype = "video/mp4";
    else if (kind === "audio") mimetype = "audio/ogg";
    else if (kind === "sticker") mimetype = "image/webp";
    else mimetype = "application/octet-stream";
  }
  // Imagem que na verdade é webp vira sticker na Meta; o inverso não.
  if (kind === "image" && toMetaMediaType(mimetype) === "sticker") kind = "sticker";

  const ext = MIME_EXTENSIONS[mimetype] || mimetype.split("/")[1] || "bin";
  const filename = content.fileName || `${Date.now()}.${ext}`;

  const mediaId = await provider.uploadMedia(buffer, mimetype, filename);
  const sent = await provider.sendMediaById({
    to,
    mediaId,
    type: kind,
    caption: content.caption,
    filename: kind === "document" ? filename : undefined,
    quotedMsgId
  });

  const echo: Record<string, any> = {
    mimetype,
    __metaMediaId: mediaId,
    ...(content.caption ? { caption: content.caption } : {})
  };
  if (kind === "audio") echo.ptt = !!content.ptt;
  if (kind === "document") {
    echo.fileName = filename;
    echo.title = content.caption || filename;
  }
  attachLocalBuffer(echo, buffer);

  return { id: sent.id, message: { [mediaKeyByType[kind]]: echo } };
};

export const sendBaileysContentViaMeta = async (
  provider: MetaCloudApiChannelProvider,
  jid: string,
  content: any,
  options?: any
): Promise<SendResult> => {
  const to = jidToNumber(jid);
  const quotedMsgId = quotedIdFrom(options);

  if (content?.delete || content?.edit) {
    throw new AppError("ERR_META_ACTION_NOT_SUPPORTED");
  }

  // Conteúdo próprio da Cloud API (não existe no Baileys), montado por
  // SendMetaTemplateService. `previewText` é o que fica no histórico.
  if (content?.__metaTemplate) {
    const tpl = content.__metaTemplate;
    const sent = await provider.sendTemplate({
      to,
      templateName: tpl.name,
      language: tpl.language,
      components: tpl.components
    });
    return { id: sent.id, message: { conversation: tpl.previewText || `[Template: ${tpl.name}]` } };
  }

  if (content?.react) {
    const targetId = content.react.key?.id;
    const sent = await provider.sendReaction(to, targetId, content.react.text || "");
    return {
      id: sent.id,
      message: { reactionMessage: { key: content.react.key, text: content.react.text || "" } }
    };
  }

  if (content?.image || content?.video || content?.audio || content?.document || content?.sticker) {
    return sendMediaContent(provider, to, content, quotedMsgId);
  }

  const text: string = content?.text ?? content?.caption ?? "";

  let options_: InteractiveOption[] = [];
  if (Array.isArray(content?.buttons)) {
    options_ = content.buttons.map((b: any) => ({
      id: String(b.buttonId),
      title: String(b.buttonText?.displayText || b.buttonId)
    }));
  } else if (Array.isArray(content?.sections)) {
    options_ = content.sections.flatMap((s: any) =>
      (s.rows || []).map((r: any) => ({ id: String(r.rowId), title: String(r.title || r.rowId) }))
    );
  }

  if (options_.length > 0) {
    const sent = await provider.sendInteractive({
      to,
      body: text,
      options: options_,
      buttonText: content.buttonText,
      quotedMsgId,
      // Único emissor de botões hoje é o node "choice" do Flow Builder, cujo
      // texto já vem com a lista numerada (ver SendWhatsAppMessage).
      bodyHasListing: true
    });
    return { id: sent.id, message: { conversation: text } };
  }

  if (!text) {
    throw new AppError("ERR_META_CONTENT_NOT_SUPPORTED");
  }

  const sent = await provider.sendText({ to, body: text, quotedMsgId });
  return {
    id: sent.id,
    message: quotedMsgId
      ? { extendedTextMessage: { text, contextInfo: { stanzaId: quotedMsgId } } }
      : { conversation: text }
  };
};

/**
 * Cria o socket da conexão Meta. Credenciais são relidas do banco a cada
 * envio para refletir troca de token sem reiniciar a sessão.
 */
export const createMetaSocket = (whatsapp: Whatsapp): any => {
  const ev = new EventEmitter();
  const whatsappId = whatsapp.id;

  const loadProvider = async (): Promise<MetaCloudApiChannelProvider> => {
    const fresh = await Whatsapp.findByPk(whatsappId);
    if (!fresh) throw new AppError("ERR_NO_WAPP_FOUND", 404);
    return buildMetaProvider(fresh);
  };

  const ownNumber = (whatsapp.number || whatsapp.phoneNumberId || String(whatsappId)).replace(/\D/g, "");

  return {
    id: whatsappId,
    type: "meta",
    ev,
    user: { id: `${ownNumber}@s.whatsapp.net`, name: whatsapp.name },
    sendMessage: async (jid: string, content: any, options?: any) => {
      const provider = await loadProvider();
      const result = await sendBaileysContentViaMeta(provider, jid, content, options);

      const sentMessage = {
        key: { remoteJid: `${jidToNumber(jid)}@s.whatsapp.net`, fromMe: true, id: result.id },
        message: result.message,
        messageTimestamp: nowSeconds(),
        status: 2
      };

      // Mesmo racional do socket fake: aguardar os listeners garante que a
      // mensagem já está gravada quando sendMessage resolve, preservando a
      // ordem no histórico em sequências do Flow Builder/chatbot.
      const listeners = ev.listeners("messages.upsert") as Array<
        (arg: { messages: unknown[]; type: string }) => unknown
      >;
      try {
        await Promise.all(
          listeners.map(listener => listener({ messages: [sentMessage], type: "notify" }))
        );
      } catch (err) {
        // A mensagem já saiu pela Meta; falha ao gravar não pode virar
        // "erro de envio" para quem chamou (geraria reenvio duplicado).
        logger.error(`Meta: falha ao persistir eco da mensagem ${result.id}: ${err}`);
      }
      return sentMessage;
    },
    readMessages: async () => {},
    chatModify: async () => {},
    presenceSubscribe: async () => {},
    sendPresenceUpdate: async () => {},
    profilePictureUrl: async () => {
      throw new Error("ERR_META_NO_PROFILE_PIC");
    },
    groupMetadata: async () => {
      throw new Error("ERR_META_NO_GROUPS");
    },
    // A Cloud API não tem consulta de existência de número; a validação real
    // acontece no envio (erro 131026 para número sem WhatsApp).
    onWhatsApp: async (...jids: string[]) =>
      jids.map(j => ({ exists: true, jid: `${jidToNumber(j)}@s.whatsapp.net` })),
    logout: async () => {},
    end: () => {},
    ws: { close: () => {} }
  };
};

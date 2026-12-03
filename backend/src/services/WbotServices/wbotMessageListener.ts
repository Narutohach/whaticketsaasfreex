import { pickGroupQueueId } from "../../helpers/GroupQueue";
import { sanitizeUploadFileName, resolveInsideFolder } from "../../helpers/UploadSecurity";
import { parseRating } from "../../helpers/RatingScale";
import { contactJid, jidDigits } from "../../helpers/ContactJid";
import { queueRoom } from "../../helpers/QueueRoom";
import * as Sentry from "@sentry/node";
import axios from "axios";
import { writeFile } from "fs";
import { head, isNil } from "lodash";
import path, { join } from "path";
import { promisify } from "util";

import { map_msg } from "../../utils/global";

import {
  downloadMediaMessage,
  extractMessageContent,
  getContentType,
  jidNormalizedUser,
  MessageUpsertType,
  proto,
  WAMessage,
  WAMessageStubType,
  WAMessageUpdate,
  delay,
  WASocket,
} from "@whiskeysockets/baileys";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { Mutex } from "async-mutex";

import {
  AudioConfig,
  SpeechConfig,
  SpeechSynthesizer
} from "microsoft-cognitiveservices-speech-sdk";
import moment from "moment";
import { ExecuteAIService } from "../AI/ExecuteAIService";
import { AIProviderFactory } from "../AI/AIProviderFactory";
import Prompt from "../../models/Prompt";
import ResolveAIPrompt from "../../helpers/ResolveAIPrompt";
import {
  recordInboundMessageReceived,
  markInboundMessageProcessed,
  markInboundMessageFailed
} from "../../helpers/InboundMessageDurability";
import { Op } from "sequelize";
import { debounce } from "../../helpers/Debounce";
import formatBody from "../../helpers/Mustache";
import { sendBotMessage } from "../../helpers/SendBotMessage";
import ffmpeg from "fluent-ffmpeg";
import { cacheLayer } from "../../libs/cache";
import { getIO } from "../../libs/socket";
import { Store } from "../../libs/store";
import MarkDeleteWhatsAppMessage from "./MarkDeleteWhatsAppMessage";
import Campaign from "../../models/Campaign";
import * as MessageUtils from "./wbotGetMessageFromType";
import CampaignShipping from "../../models/CampaignShipping";
import Queue from "../../models/Queue";
import QueueIntegrations from "../../models/QueueIntegrations";
import QueueOption from "../../models/QueueOption";
import Setting from "../../models/Setting";
import TicketTraking from "../../models/TicketTraking";
import User from "../../models/User";
import UserRating from "../../models/UserRating";
import { campaignQueue, parseToMilliseconds, randomValue } from "../../queues";
import { logger } from "../../utils/logger";
import Whatsapp from "../../models/Whatsapp";
import {
  getConnectionHealth,
  recordDecryptFailure,
  recordInboundActivity,
  refreshConnectionHealth
} from "../../helpers/ConnectionHealth";
import emitWhatsappHealth from "../../helpers/EmitWhatsappHealth";
import { runSerialByKey } from "../../helpers/SerialByKey";
import VerifyCurrentSchedule from "../CompanyService/VerifyCurrentSchedule";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import CreateMessageService from "../MessageServices/CreateMessageService";
import ShowQueueIntegrationService from "../QueueIntegrationServices/ShowQueueIntegrationService";
import FindOrCreateATicketTrakingService from "../TicketServices/FindOrCreateATicketTrakingService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import typebotListener from "../TypebotServices/typebotListener";
import { handleFlowContinuation, startFlowFromQueue } from "../FlowServices/FlowEngineService";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import { provider } from "./providers";
import { SimpleObjectCache } from "../../helpers/simpleObjectCache";
import SendWhatsAppMessage from "./SendWhatsAppMessage";
import { getMessageOptions } from "./SendWhatsAppMedia";
import { downloadMetaMedia, MESSAGE_ACK_FAILED } from "../Channels/MetaSocketAdapter";
import { fetchMediaBuffer, safeFetch } from "../../helpers/SafeOutbound";

import ffmpegPath from 'ffmpeg-static';
ffmpeg.setFfmpegPath(ffmpegPath);

const request = require("request");

const fs = require('fs')

type Session = WASocket & {
  id?: number;
  store?: Store;
};

interface ImessageUpsert {
  messages: proto.IWebMessageInfo[];
  type: MessageUpsertType;
}

interface IMe {
  name: string;
  id: string;
  isLid?: boolean;
  // Dígitos do LID quando a conversa veio por LID.
  lid?: string;
}

interface IMessage {
  messages: WAMessage[];
  isLatest: boolean;
}

const MESSAGE_CACHE_TTL = 300;

export const isNumeric = (value: string) => /^-?\d+$/.test(value);

const writeFileAsync = promisify(writeFile);

const wbotMutex = new Mutex();

const groupContactCache = new SimpleObjectCache(1000 * 30, logger);

const multVecardGet = function (param: any) {
  let output = " "

  let name = param.split("\n")[2].replace(";;;", "\n").replace('N:', "").replace(";", "").replace(";", " ").replace(";;", " ").replace("\n", "")
  let inicio = param.split("\n")[4].indexOf('=')
  let fim = param.split("\n")[4].indexOf(':')
  let contact = param.split("\n")[4].substring(inicio + 1, fim).replace(";", "")
  let contactSemWhats = param.split("\n")[4].replace("item1.TEL:", "")

  if (contact != "item1.TEL") {
    output = output + name + ": 📞" + contact + "" + "\n"
  } else
    output = output + name + ": 📞" + contactSemWhats + "" + "\n"
  return output
}

const contactsArrayMessageGet = (msg: any,) => {
  let contactsArray = msg.message?.contactsArrayMessage?.contacts
  let vcardMulti = contactsArray.map(function (item, indice) {
    return item.vcard;
  });

  let bodymessage = ``
  vcardMulti.forEach(function (vcard, indice) {
    bodymessage += vcard + "\n\n" + ""
  })

  let contacts = bodymessage.split("BEGIN:")

  contacts.shift()
  let finalContacts = ""
  for (let contact of contacts) {
    finalContacts = finalContacts + multVecardGet(contact)
  }

  return finalContacts
}

export const getTypeMessage = (msg: proto.IWebMessageInfo): string => {
  return getContentType(msg.message);
};

export function validaCpfCnpj(val) {
  if (val.length == 11) {
    var cpf = val.trim();

    cpf = cpf.replace(/\./g, '');
    cpf = cpf.replace('-', '');
    cpf = cpf.split('');

    var v1 = 0;
    var v2 = 0;
    var aux = false;

    for (var i = 1; cpf.length > i; i++) {
      if (cpf[i - 1] != cpf[i]) {
        aux = true;
      }
    }

    if (aux == false) {
      return false;
    }

    for (var i = 0, p = 10; (cpf.length - 2) > i; i++, p--) {
      v1 += cpf[i] * p;
    }

    v1 = ((v1 * 10) % 11);

    if (v1 == 10) {
      v1 = 0;
    }

    if (v1 != cpf[9]) {
      return false;
    }

    for (var i = 0, p = 11; (cpf.length - 1) > i; i++, p--) {
      v2 += cpf[i] * p;
    }

    v2 = ((v2 * 10) % 11);

    if (v2 == 10) {
      v2 = 0;
    }

    if (v2 != cpf[10]) {
      return false;
    } else {
      return true;
    }
  } else if (val.length == 14) {
    var cnpj = val.trim();

    cnpj = cnpj.replace(/\./g, '');
    cnpj = cnpj.replace('-', '');
    cnpj = cnpj.replace('/', '');
    cnpj = cnpj.split('');

    var v1 = 0;
    var v2 = 0;
    var aux = false;

    for (var i = 1; cnpj.length > i; i++) {
      if (cnpj[i - 1] != cnpj[i]) {
        aux = true;
      }
    }

    if (aux == false) {
      return false;
    }

    for (var i = 0, p1 = 5, p2 = 13; (cnpj.length - 2) > i; i++, p1--, p2--) {
      if (p1 >= 2) {
        v1 += cnpj[i] * p1;
      } else {
        v1 += cnpj[i] * p2;
      }
    }

    v1 = (v1 % 11);

    if (v1 < 2) {
      v1 = 0;
    } else {
      v1 = (11 - v1);
    }

    if (v1 != cnpj[12]) {
      return false;
    }

    for (var i = 0, p1 = 6, p2 = 14; (cnpj.length - 1) > i; i++, p1--, p2--) {
      if (p1 >= 2) {
        v2 += cnpj[i] * p1;
      } else {
        v2 += cnpj[i] * p2;
      }
    }

    v2 = (v2 % 11);

    if (v2 < 2) {
      v2 = 0;
    } else {
      v2 = (11 - v2);
    }

    if (v2 != cnpj[13]) {
      return false;
    } else {
      return true;
    }
  } else {
    return false;
  }
}

function timeout(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function sleep(time) {
  await timeout(time);
}
export const sendMessageImage = async (
  wbot: Session,
  contact,
  ticket: Ticket,
  url: string,
  caption: string
) => {

  let sentMessage
  try {
    sentMessage = await wbot.sendMessage(
      contactJid(contact, ticket.isGroup),
      {
        image: url ? { url } : fs.readFileSync(`public/temp/${caption}-${makeid(10)}`),
        fileName: caption,
        caption: caption,
        mimetype: 'image/jpeg'
      }
    );
  } catch (error) {
    sentMessage = await wbot.sendMessage(
      contactJid(contact, ticket.isGroup),
      {
        text: formatBody('Não consegui enviar o PDF, tente novamente!', contact)
      }
    );
  }
  verifyMessage(sentMessage, ticket, contact);
};

export const sendMessageLink = async (
  wbot: Session,
  contact: Contact,
  ticket: Ticket,
  url: string,
  caption: string
) => {

  let sentMessage
  try {
    sentMessage = await wbot.sendMessage(
      contactJid(contact, ticket.isGroup), {
      document: url ? { url } : fs.readFileSync(`public/temp/${caption}-${makeid(10)}`),
      fileName: caption,
      caption: caption,
      mimetype: 'application/pdf'
    }
    );
  } catch (error) {
    sentMessage = await wbot.sendMessage(
      contactJid(contact, ticket.isGroup), {
      text: formatBody('Não consegui enviar o PDF, tente novamente!', contact)
    }
    );
  }
  verifyMessage(sentMessage, ticket, contact);
};

export function makeid(length) {
  var result = '';
  var characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  var charactersLength = characters.length;
  for (var i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
}


const getBodyButton = (msg: proto.IWebMessageInfo): string => {
  if (msg.key.fromMe && msg?.message?.viewOnceMessage?.message?.buttonsMessage?.contentText) {
    let bodyMessage = `*${msg?.message?.viewOnceMessage?.message?.buttonsMessage?.contentText}*`;

    for (const buton of msg.message?.viewOnceMessage?.message?.buttonsMessage?.buttons) {
      bodyMessage += `\n\n${buton.buttonText?.displayText}`;
    }
    return bodyMessage;
  }

  if (msg.key.fromMe && msg?.message?.viewOnceMessage?.message?.listMessage) {
    let bodyMessage = `*${msg?.message?.viewOnceMessage?.message?.listMessage?.description}*`;
    for (const buton of msg.message?.viewOnceMessage?.message?.listMessage?.sections) {
      for (const rows of buton.rows) {
        bodyMessage += `\n\n${rows.title}`;
      }
    }

    return bodyMessage;
  }
};

const msgLocation = (image, latitude, longitude) => {
  if (image) {
    var b64 = Buffer.from(image).toString("base64");

    let data = `data:image/png;base64, ${b64} | https://maps.google.com/maps?q=${latitude}%2C${longitude}&z=17&hl=pt-BR|${latitude}, ${longitude} `;
    return data;
  }
};

export const getBodyMessage = (msg: proto.IWebMessageInfo): string | null => {

  try {
    let type = getTypeMessage(msg);

    const types = {
      conversation: msg?.message?.conversation,
      editedMessage: msg?.message?.editedMessage?.message?.protocolMessage?.editedMessage?.conversation,
      imageMessage: msg.message?.imageMessage?.caption,
      videoMessage: msg.message?.videoMessage?.caption,
      extendedTextMessage: msg.message?.extendedTextMessage?.text,
      buttonsResponseMessage: msg.message?.buttonsResponseMessage?.selectedButtonId,
      templateButtonReplyMessage: msg.message?.templateButtonReplyMessage?.selectedId,
      messageContextInfo: msg.message?.buttonsResponseMessage?.selectedButtonId || msg.message?.listResponseMessage?.title,
      buttonsMessage: getBodyButton(msg) || msg.message?.listResponseMessage?.singleSelectReply?.selectedRowId,
      viewOnceMessage: getBodyButton(msg) || msg.message?.listResponseMessage?.singleSelectReply?.selectedRowId,
      stickerMessage: "sticker",
      reactionMessage: MessageUtils.getReactionMessage(msg) || "reaction",
      contactMessage: msg.message?.contactMessage?.vcard,
      contactsArrayMessage: (msg.message?.contactsArrayMessage?.contacts) && contactsArrayMessageGet(msg),
      //locationMessage: `Latitude: ${msg.message.locationMessage?.degreesLatitude} - Longitude: ${msg.message.locationMessage?.degreesLongitude}`,
      locationMessage: msgLocation(
        msg.message?.locationMessage?.jpegThumbnail,
        msg.message?.locationMessage?.degreesLatitude,
        msg.message?.locationMessage?.degreesLongitude
      ),
      liveLocationMessage: `Latitude: ${msg.message?.liveLocationMessage?.degreesLatitude} - Longitude: ${msg.message?.liveLocationMessage?.degreesLongitude}`,
      documentMessage: msg.message?.documentMessage?.title,
      documentWithCaptionMessage: msg.message?.documentWithCaptionMessage?.message?.documentMessage?.caption,
      audioMessage: "Áudio",
      listMessage: getBodyButton(msg) || msg.message?.listResponseMessage?.title,
      listResponseMessage: msg.message?.listResponseMessage?.singleSelectReply?.selectedRowId,
    };

    const objKey = Object.keys(types).find(key => key === type);

    if (!objKey) {
      logger.warn(`#### Nao achou o type 152: ${type}
${JSON.stringify(msg)}`);
      Sentry.setExtra("Mensagem", { BodyMsg: msg.message, msg, type });
      Sentry.captureException(
        new Error("Novo Tipo de Mensagem em getTypeMessage")
      );
    }
    return types[type];
  } catch (error) {
    Sentry.setExtra("Error getTypeMessage", { msg, BodyMsg: msg.message });
    Sentry.captureException(error);
    console.log(error);
  }
};


export const getQuotedMessage = (msg: proto.IWebMessageInfo): any => {
  const body =
    msg.message.imageMessage.contextInfo ||
    msg.message.videoMessage.contextInfo ||
    msg.message?.documentMessage ||
    msg.message.extendedTextMessage.contextInfo ||
    msg.message.buttonsResponseMessage.contextInfo ||
    msg.message.listResponseMessage.contextInfo ||
    msg.message.templateButtonReplyMessage.contextInfo ||
    msg.message.buttonsResponseMessage?.contextInfo ||
    msg?.message?.buttonsResponseMessage?.selectedButtonId ||
    msg.message.listResponseMessage?.singleSelectReply?.selectedRowId ||
    msg?.message?.listResponseMessage?.singleSelectReply.selectedRowId ||
    msg.message.listResponseMessage?.contextInfo;
  msg.message.senderKeyDistributionMessage;

  // testar isso

  return extractMessageContent(body[Object.keys(body).values().next().value]);
};
export const getQuotedMessageId = (msg: proto.IWebMessageInfo) => {
  const body = extractMessageContent(msg.message)[
    Object.keys(msg?.message).values().next().value
    ];
  let reaction = msg?.message?.reactionMessage
    ? msg?.message?.reactionMessage?.key?.id
    : "";

  return reaction ? reaction : body?.contextInfo?.stanzaId;
};

const getMeSocket = (wbot: Session): IMe => {
  return {
    id: jidNormalizedUser((wbot as WASocket).user.id),
    name: (wbot as WASocket).user.name
  }
};

const getSenderMessage = (
  msg: proto.IWebMessageInfo,
  wbot: Session
): string => {
  const me = getMeSocket(wbot);
  if (msg.key.fromMe) return me.id;

  const senderId = msg.participant || msg.key.participant || msg.key.remoteJid || undefined;

  return senderId && jidNormalizedUser(senderId);
};

const getContactMessage = async (msg: proto.IWebMessageInfo, wbot: Session) => {
  const isGroup = msg.key.remoteJid.includes("g.us");
  // WhatsApp may address this chat by a privacy LID instead of the real phone
  // number JID. The Signal session Baileys negotiated for this chat is tied to
  // whichever identity it received (@lid or @s.whatsapp.net), so replies must
  // keep using that SAME identity type or the message silently never reaches
  // the device (accepted by the server, single check, never delivered).
  const isLid = msg.key.remoteJid.includes("@lid");
  const rawNumber = msg.key.remoteJid.replace(/\D/g, "");
  // Por LID, o telefone real vem em key.senderPn (Baileys 6.7+). Sem isso o
  // LID virava o "número" do contato — e mensagens montadas a partir dele
  // (agendamentos, etc.) iam para um endereço que não existe.
  const senderPn = (msg.key as { senderPn?: string }).senderPn;
  const phoneJid =
    isLid && senderPn && senderPn.includes("@s.whatsapp.net") ? senderPn : null;
  if (isGroup) {
    // Participante de grupo também pode vir por LID; o telefone vem em
    // key.participantPn. Sem isso o LID virava o "número" do participante
    // (ex.: +254854903644314 na tela de Contatos).
    const senderJid = getSenderMessage(msg, wbot);
    const participantIsLid = !!senderJid && senderJid.includes("@lid");
    const participantPn = (msg.key as { participantPn?: string }).participantPn;
    const participantPhone =
      participantIsLid && participantPn && participantPn.includes("@s.whatsapp.net")
        ? participantPn
        : null;
    return {
      id: participantPhone || senderJid,
      name: msg.pushName,
      // Com o telefone conhecido, o privado continua pelo telefone; só sem
      // ele o contato fica alcançável apenas por <lid>@lid.
      isLid: participantIsLid && !participantPhone,
      lid: participantIsLid ? jidDigits(senderJid) : undefined
    };
  }

  return isGroup
    ? {
      id: getSenderMessage(msg, wbot),
      name: msg.pushName,
      isLid: false
    }
    : {
      id: phoneJid || msg.key.remoteJid,
      name: msg.key.fromMe ? (phoneJid ? jidDigits(phoneJid) : rawNumber) : msg.pushName,
      isLid,
      lid: isLid ? rawNumber : undefined
    };
};

const downloadMedia = async (msg: proto.IWebMessageInfo) => {

  let filename = msg.message?.documentMessage?.fileName || "";

  const mineType: any =
    msg.message?.imageMessage ||
    msg.message?.audioMessage ||
    msg.message?.videoMessage ||
    msg.message?.stickerMessage ||
    msg.message?.documentMessage ||
    msg.message?.documentWithCaptionMessage?.message?.documentMessage ||
    msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage ||
    msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage;

  // Mensagens de mídia de uma conexão fake (Simulador) não passam pelo
  // Baileys de verdade — `__fakeMediaUrl` (ver buildFakeSentMessage em
  // libs/wbot.ts) carrega a URL crua em vez de uma proto criptografada, então
  // `downloadMediaMessage` não tem o que decodificar. Baixamos a URL direto
  // por HTTP nesse caso; conexões reais seguem pelo caminho normal.
  let buffer;
  try {
    // Conexão da Cloud API oficial: a mídia vem só com id (ou com o buffer
    // recém-enviado, no eco de mensagens nossas) — ver MetaSocketAdapter.
    const metaMedia = await downloadMetaMedia(mineType);
    if (metaMedia) {
      buffer = metaMedia.buffer;
      if (metaMedia.mimetype) {
        mineType.mimetype = metaMedia.mimetype;
      }
    } else if (mineType?.__fakeMediaUrl) {
      // URL vem de nó do Flow Builder (controlado pelo cliente): mesmo
      // bloqueio de SSRF do envio real.
      const fetched = await fetchMediaBuffer(String(mineType.__fakeMediaUrl));
      buffer = fetched.buffer;
      if (fetched.mimetype) {
        mineType.mimetype = fetched.mimetype;
      }
    } else {
      buffer = await downloadMediaMessage(
        msg,
        'buffer',
        {}
      )
    }
  } catch (err) {


    console.error('Erro ao baixar mídia:', err);

    // Trate o erro de acordo com as suas necessidades
  }

  // Antes era um "if (!mineType)" solto, sem corpo: ele engolia o bloco
  // abaixo, e o nome só era tratado quando NÃO havia mídia — para mídia de
  // verdade o nome original do remetente ia direto para o disco (arquivos de
  // mesmo nome se sobrescreviam).
  if (!mineType) return null;

  if (!filename) {
    const ext = mineType.mimetype.split("/")[1].split(";")[0];
    filename = `${new Date().getTime()}.${ext}`;
  } else {
    // O nome vem de quem enviou a mensagem (qualquer pessoa de fora): sem
    // limpar, "../../x" gravava fora da pasta da empresa.
    filename = `${new Date().getTime()}_${sanitizeUploadFileName(filename)}`;
  }

  const media = {
    data: buffer,
    mimetype: mineType.mimetype,
    filename
  };

  return media;
}


const verifyContact = async (
  msgContact: IMe,
  wbot: Session,
  companyId: number
): Promise<Contact> => {
  let profilePicUrl: string;
  try {
    // Consulta ao WhatsApp a cada mensagem: sem limite de tempo, uma
    // resposta lenta segurava a mensagem antes de aparecer na conversa.
    profilePicUrl = await Promise.race([
      wbot.profilePictureUrl(msgContact.id),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("profile-pic-timeout")), 4000)
      )
    ]);
  } catch (e) {
    Sentry.captureException(e);
    profilePicUrl = `${process.env.FRONTEND_URL}/nopicture.png`;
  }

  const contactData = {
    name: msgContact?.name || msgContact.id.replace(/\D/g, ""),
    number: msgContact.id.replace(/\D/g, ""),
    profilePicUrl,
    isGroup: msgContact.id.includes("g.us"),
    isLid: !!msgContact.isLid,
    lid: msgContact.lid || null,
    companyId,
    whatsappId: wbot.id
  };



  const contact = CreateOrUpdateContactService(contactData);

  return contact;
};

const verifyQuotedMessage = async (
  msg: proto.IWebMessageInfo
): Promise<Message | null> => {
  if (!msg) return null;
  const quoted = getQuotedMessageId(msg);

  if (!quoted) return null;

  const quotedMsg = await Message.findOne({
    where: { id: quoted },
  });

  if (!quotedMsg) return null;

  return quotedMsg;
};

const sanitizeName = (name: string): string => {
  let sanitized = name.split(" ")[0];
  sanitized = sanitized.replace(/[^a-zA-Z0-9]/g, "");
  return sanitized.substring(0, 60);
};
const convertTextToSpeechAndSaveToFile = (
  text: string,
  filename: string,
  subscriptionKey: string,
  serviceRegion: string,
  voice: string = "pt-BR-FabioNeural",
  audioToFormat: string = "mp3"
): Promise<void> => {
  return new Promise((resolve, reject) => {
    const speechConfig = SpeechConfig.fromSubscription(
      subscriptionKey,
      serviceRegion
    );
    speechConfig.speechSynthesisVoiceName = voice;
    const audioConfig = AudioConfig.fromAudioFileOutput(`${filename}.wav`);
    const synthesizer = new SpeechSynthesizer(speechConfig, audioConfig);
    synthesizer.speakTextAsync(
      text,
      result => {
        if (result) {
          convertWavToAnotherFormat(
            `${filename}.wav`,
            `${filename}.${audioToFormat}`,
            audioToFormat
          )
            .then(output => {
              resolve();
            })
            .catch(error => {
              console.error(error);
              reject(error);
            });
        } else {
          reject(new Error("No result from synthesizer"));
        }
        synthesizer.close();
      },
      error => {
        console.error(`Error: ${error}`);
        synthesizer.close();
        reject(error);
      }
    );
  });
};

const convertWavToAnotherFormat = (
  inputPath: string,
  outputPath: string,
  toFormat: string
) => {
  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(inputPath)
      .toFormat(toFormat)
      .on("end", () => resolve(outputPath))
      .on("error", (err: { message: any }) =>
        reject(new Error(`Error converting file: ${err.message}`))
      )
      .save(outputPath);
  });
};

const deleteFileSync = (path: string): void => {
  try {
    fs.unlinkSync(path);
  } catch (error) {
    console.error("Erro ao deletar o arquivo:", error);
  }
};

const keepOnlySpecifiedChars = (str: string) => {
  return str.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚâêîôûÂÊÎÔÛãõÃÕçÇ!?.,;:\s]/g, "");
};
const handleOpenAi = async (
  msg: proto.IWebMessageInfo,
  wbot: Session,
  ticket: Ticket,
  contact: Contact,
  mediaSent: Message | undefined
): Promise<void> => {
  const bodyMessage = getBodyMessage(msg);

  if (!bodyMessage) return;


  const prompt = await ResolveAIPrompt(wbot.id, ticket);

  if (!prompt) return;

  if (msg.messageStubType) return;

  const publicFolder: string = path.resolve(
    __dirname,
    "..",
    "..",
    "..",
    "public"
  );

  const isText = !!(msg.message?.conversation || msg.message?.extendedTextMessage?.text);
  const isAudio = !!msg.message?.audioMessage;
  if (!isText && !isAudio) return;

  let incomingText = bodyMessage || "";
  if (isAudio) {
    // Antes a IA recebia o texto fixo "[Mensagem de Áudio]" — nunca o que o
    // cliente falou. Agora o áudio salvo (verifyMediaMessage) é transcrito
    // pelo próprio provider do prompt (Whisper na OpenAI, inline no Gemini).
    incomingText = await transcribeIncomingAudio(prompt, ticket, mediaSent, publicFolder);
  }

  const aiResult = await ExecuteAIService({
    prompt,
    ticket,
    contact,
    incomingText
  });

  const response = aiResult.replyText;

  if (aiResult.action === "transfer_queue" && aiResult.queueId) {
    await transferQueue(aiResult.queueId, ticket, contact);
  } else if (aiResult.action === "close_ticket") {
    // UpdateTicketService (e não ticket.update direto) para emitir os eventos
    // de Socket.IO: antes o ticket fechava no banco mas continuava aberto na
    // tela dos atendentes até recarregarem a página.
    await UpdateTicketService({
      ticketData: { status: "closed" },
      ticketId: ticket.id,
      companyId: ticket.companyId
    });
  }

  if (!response) return;

  if (prompt.voice === "texto") {
    const sentMessage = await sendBotMessage(wbot, msg.key.remoteJid!, {
      text: response
    });
    await verifyMessage(sentMessage!, ticket, contact);
  } else {
    const fileNameWithOutExtension = `${ticket.id}_${Date.now()}`;
    convertTextToSpeechAndSaveToFile(
      keepOnlySpecifiedChars(response),
      `${publicFolder}/${fileNameWithOutExtension}`,
      prompt.voiceKey,
      prompt.voiceRegion,
      prompt.voice,
      "mp3"
    ).then(async () => {
      try {
        const sendMessage = await wbot.sendMessage(msg.key.remoteJid!, {
          audio: { url: `${publicFolder}/${fileNameWithOutExtension}.mp3` },
          mimetype: "audio/mpeg",
          ptt: true
        });
        await verifyMediaMessage(sendMessage!, ticket, contact);
        deleteFileSync(`${publicFolder}/${fileNameWithOutExtension}.mp3`);
        deleteFileSync(`${publicFolder}/${fileNameWithOutExtension}.wav`);
      } catch (error) {
        console.log(`Erro para responder com audio: ${error}`);
      }
    });
  }
};

const AUDIO_FALLBACK_TEXT = "[Mensagem de Áudio]";

const transcribeIncomingAudio = async (
  prompt: Prompt,
  ticket: Ticket,
  mediaSent: Message | undefined,
  publicFolder: string
): Promise<string> => {
  const fileName = mediaSent?.getDataValue("mediaUrl");
  if (!fileName) return AUDIO_FALLBACK_TEXT;

  const filePath = path.resolve(publicFolder, `company${ticket.companyId}`, fileName);
  if (!fs.existsSync(filePath)) return AUDIO_FALLBACK_TEXT;

  try {
    const provider = AIProviderFactory.create({
      provider: prompt.provider || "openai",
      apiKey: prompt.apiKey,
      model: prompt.model || undefined
    });
    if (!provider.transcribeAudio) return AUDIO_FALLBACK_TEXT;
    // OpenAI: modelo de transcrição próprio (o do prompt é de chat).
    const text =
      provider.name === "openai"
        ? await provider.transcribeAudio(filePath, "whisper-1")
        : await provider.transcribeAudio(filePath);
    if (!text) return AUDIO_FALLBACK_TEXT;
    logger.info(`IA: áudio do ticket ${ticket.id} transcrito (${text.length} caracteres)`);
    return `[Áudio transcrito] ${text}`;
  } catch (err: any) {
    logger.warn(`IA: falha ao transcrever áudio do ticket ${ticket.id}: ${err?.message || err}`);
    return AUDIO_FALLBACK_TEXT;
  }
};


const transferQueue = async (
  queueId: number,
  ticket: Ticket,
  contact: Contact
): Promise<void> => {
  await UpdateTicketService({
    ticketData: { queueId: queueId, useIntegration: false, promptId: null },
    ticketId: ticket.id,
    companyId: ticket.companyId
  });
};


export const verifyMediaMessage = async (
  msg: proto.IWebMessageInfo,
  ticket: Ticket,
  contact: Contact
): Promise<Message> => {
  const io = getIO();
  const quotedMsg = await verifyQuotedMessage(msg);
  const media = await downloadMedia(msg);

  if (!media) {
    throw new Error("ERR_WAPP_DOWNLOAD_MEDIA");
  }

  if (!media.filename) {
    const ext = media.mimetype.split("/")[1].split(";")[0];
    media.filename = `${new Date().getTime()}.${ext}`;
  }

  // Só aponta a mensagem para o arquivo se ele foi gravado de verdade.
  // Antes, uma falha de gravação ia só para o log e a mensagem era salva
  // mesmo assim, com um anexo que não abre.
  let mediaSaved = false;
  try {
    const mediaRoot = path.resolve(__dirname, "..", "..", "..", "public");
    const companyFolder = resolveInsideFolder(mediaRoot, `company${ticket.companyId}`);
    if (!fs.existsSync(companyFolder)) {
      fs.mkdirSync(companyFolder, { recursive: true });
      fs.chmodSync(companyFolder, 0o755);
    }
    // Segunda trava: o caminho final tem que ficar dentro da pasta da empresa.
    const filePath = resolveInsideFolder(companyFolder, media.filename);

    await writeFileAsync(filePath, media.data, "base64");
    mediaSaved = true;

    // Cópia em MP3 do áudio OGG (o player do iPhone não toca OGG). Roda em
    // segundo plano: antes a mensagem só aparecia na conversa depois da
    // conversão terminar (atraso a cada áudio). Falhar aqui não invalida a
    // mídia já gravada.
    if (media.filename.endsWith(".ogg")) {
      void new Promise<void>(resolve => {
        ffmpeg(filePath)
          .toFormat("mp3")
          .save(filePath.replace(/\.ogg$/, ".mp3"))
          .on("end", () => resolve())
          .on("error", err => {
            logger.warn(`Conversão do áudio para MP3 falhou: ${err?.message}`);
            resolve();
          });
      });
    }
  } catch (err) {
    Sentry.captureException(err);
    logger.error(`Não foi possível gravar a mídia recebida (ticket ${ticket.id}): ${err}`);
  }

  const body = getBodyMessage(msg);


  const messageData = {
    id: msg.key.id,
    ticketId: ticket.id,
    contactId: msg.key.fromMe ? undefined : contact.id,
    body: body
      ? formatBody(body, ticket.contact)
      : mediaSaved
        ? media.filename
        : "⚠️ Mídia recebida, mas não foi possível salvar o arquivo.",
    fromMe: msg.key.fromMe,
    read: msg.key.fromMe,
    mediaUrl: mediaSaved ? media.filename : null,
    mediaType: mediaSaved ? media.mimetype.split("/")[0] : "conversation",
    quotedMsgId: quotedMsg?.id,
    ack: msg.status,
    remoteJid: msg.key.remoteJid,
    participant: msg.key.participant,
    dataJson: JSON.stringify(msg),
  };

  await ticket.update({
    lastMessage: body || media.filename,
  });

  const newMessage = await CreateMessageService({
    messageData,
    companyId: ticket.companyId,
  });


  // "nps" = aguardando avaliação. Chegou mensagem que não é a nota (a nota é
  // tratada antes, em handleRating): vira conversa nova em "Aguardando" e a
  // avaliação pendente é dada por encerrada, para um número enviado depois
  // não ser confundido com nota.
  if (!msg.key.fromMe && ticket.status === "nps") {
    await TicketTraking.update(
      { finishedAt: moment().toDate(), rated: false },
      { where: { ticketId: ticket.id, finishedAt: null } }
    );
  }

  if (!msg.key.fromMe && (ticket.status === "closed" || ticket.status === "nps")) {
    await ticket.update({ status: "pending" });
    await ticket.reload({
      include: [
        { model: Queue, as: "queue" },
        { model: User, as: "user" },
        { model: Contact, as: "contact" },
      ],
    });

    io.to(`company-${ticket.companyId}-closed`)
      .to(queueRoom(ticket.companyId, ticket.queueId, "closed"))
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "delete",
        ticket,
        ticketId: ticket.id,
      });

    io.to(`company-${ticket.companyId}-${ticket.status}`)
      .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
      .to(ticket.id.toString())
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "update",
        ticket,
        ticketId: ticket.id,
      });
  }

  return newMessage;
};

function getStatus(msg, msgType) {

  if (msg.status == "PENDING") {

    if (msg.key.fromMe && msgType == "reactionMessage"){
      return 3;
    }

    return 1
  } else if (msg.status == "SERVER_ACK") {
    return 1
  }
  return msg.status;
}


export const verifyMessage = async (
  msg: proto.IWebMessageInfo,
  ticket: Ticket,
  contact: Contact
) => {
  const io = getIO();
  const quotedMsg = await verifyQuotedMessage(msg);
  const body = getBodyMessage(msg);
  const isEdited = getTypeMessage(msg) == 'editedMessage';

  const messageData = {
    id: isEdited ? msg?.message?.editedMessage?.message?.protocolMessage?.key?.id : msg.key.id,
    ticketId: ticket.id,
    contactId: msg.key.fromMe ? undefined : contact.id,
    body,
    fromMe: msg.key.fromMe,
    mediaType: getTypeMessage(msg),
    read: msg.key.fromMe,
    quotedMsgId: quotedMsg?.id,
    ack: msg.status,
    remoteJid: msg.key.remoteJid,
    participant: msg.key.participant,
    dataJson: JSON.stringify(msg),
    isEdited: isEdited,
  };

  await ticket.update({
    lastMessage: body
  });


  await CreateMessageService({ messageData, companyId: ticket.companyId });

  // "nps" = aguardando avaliação. Chegou mensagem que não é a nota (a nota é
  // tratada antes, em handleRating): vira conversa nova em "Aguardando" e a
  // avaliação pendente é dada por encerrada, para um número enviado depois
  // não ser confundido com nota.
  if (!msg.key.fromMe && ticket.status === "nps") {
    await TicketTraking.update(
      { finishedAt: moment().toDate(), rated: false },
      { where: { ticketId: ticket.id, finishedAt: null } }
    );
  }

  if (!msg.key.fromMe && (ticket.status === "closed" || ticket.status === "nps")) {
    await ticket.update({ status: "pending" });
    await ticket.reload({
      include: [
        { model: Queue, as: "queue" },
        { model: User, as: "user" },
        { model: Contact, as: "contact" }
      ]
    });

    io.to(`company-${ticket.companyId}-closed`)
      .to(queueRoom(ticket.companyId, ticket.queueId, "closed"))
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "delete",
        ticket,
        ticketId: ticket.id
      });

    io.to(`company-${ticket.companyId}-${ticket.status}`)
      .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "update",
        ticket,
        ticketId: ticket.id
      });
  }
};

const isValidMsg = (msg: proto.IWebMessageInfo): boolean => {
  if (msg.key.remoteJid === "status@broadcast") return false;
  try {
    const msgType = getTypeMessage(msg);
    if (!msgType) {
      return;
    }

    const ifType =
      msgType === "conversation" ||
      msgType === "extendedTextMessage" ||
      msgType === "editedMessage" ||
      msgType === "audioMessage" ||
      msgType === "videoMessage" ||
      msgType === "imageMessage" ||
      msgType === "documentMessage" ||
      msgType === "documentWithCaptionMessage" ||
      msgType === "stickerMessage" ||
      msgType === "buttonsResponseMessage" ||
      msgType === "buttonsMessage" ||
      msgType === "messageContextInfo" ||
      msgType === "locationMessage" ||
      msgType === "liveLocationMessage" ||
      msgType === "contactMessage" ||
      msgType === "voiceMessage" ||
      msgType === "mediaMessage" ||
      msgType === "contactsArrayMessage" ||
      msgType === "reactionMessage" ||
      msgType === "ephemeralMessage" ||
      msgType === "protocolMessage" ||
      msgType === "listResponseMessage" ||
      msgType === "listMessage" ||
      msgType === "viewOnceMessage";

    if (!ifType) {
      logger.warn(`#### Nao achou o type em isValidMsg: ${msgType}
${JSON.stringify(msg?.message)}`);
      Sentry.setExtra("Mensagem", { BodyMsg: msg.message, msg, msgType });
      Sentry.captureException(new Error("Novo Tipo de Mensagem em isValidMsg"));
    }

    return !!ifType;
  } catch (error) {
    Sentry.setExtra("Error isValidMsg", { msg });
    Sentry.captureException(error);
  }
};


const Push = (msg: proto.IWebMessageInfo) => {
  return msg.pushName;
}
const verifyQueue = async (
  wbot: Session,
  msg: proto.IWebMessageInfo,
  ticket: Ticket,
  contact: Contact,
  mediaSent?: Message | undefined
) => {
  const companyId = ticket.companyId;

  const { queues, greetingMessage, maxUseBotQueues, timeUseBotQueues } = await ShowWhatsAppService(
    wbot.id!,
    ticket.companyId
  )

  if (queues.length === 1) {

    const sendGreetingMessageOneQueues = await Setting.findOne({
      where: {
        key: "sendGreetingMessageOneQueues",
        companyId: ticket.companyId
      }
    });

    if (greetingMessage?.length > 1 && sendGreetingMessageOneQueues?.value === "enabled") {
      const body = formatBody(`${greetingMessage}`, contact);

      await sendBotMessage(
        wbot,
        contactJid(contact, ticket.isGroup),
        {
          text: body
        }
      );
    }

    const firstQueue = head(queues);

    // Com uma fila só não existe menu, então a saudação da própria fila nunca
    // era enviada (ela só saía ao escolher a opção no menu de 2+ filas).
    // Preenchida na fila, ela é enviada na entrada do cliente — independe da
    // opção "Enviar saudação quando houver somente 1 fila", que continua
    // valendo só para a saudação da conexão.
    if (!msg.key.fromMe && firstQueue?.greetingMessage?.trim()) {
      const sentQueueGreeting = await sendBotMessage(
        wbot,
        contactJid(contact, ticket.isGroup),
        {
          text: formatBody(`‎${firstQueue.greetingMessage}`, contact)
        }
      );
      await verifyMessage(sentQueueGreeting, ticket, contact);
    }

    let chatbot = false;

    if (firstQueue?.options) {
      chatbot = firstQueue.options.length > 0;
    }


    //inicia integração dialogflow/n8n
    if (
      !msg.key.fromMe &&
      !ticket.isGroup &&
      !isNil(queues[0]?.integrationId)
    ) {
      const integrations = await ShowQueueIntegrationService(queues[0].integrationId, companyId);

      await handleMessageIntegration(msg, wbot, integrations, ticket)

      await ticket.update({
        useIntegration: true,
        integrationId: integrations.id
      })
      // return;
    }
    //inicia integração openai
    if (
      !msg.key.fromMe &&
      !ticket.isGroup &&
      !isNil(queues[0]?.promptId)
    ) {



      await handleOpenAi(msg, wbot, ticket, contact, mediaSent);


      await ticket.update({
        useIntegration: true,
        promptId: queues[0]?.promptId
      })
      // return;
    }

    //inicia fluxo visual (HactoFlow)
    if (
      !msg.key.fromMe &&
      !ticket.isGroup &&
      !isNil(queues[0]?.flowId)
    ) {
      await startFlowFromQueue(queues[0], ticket, contact, getBodyMessage(msg));
    }

    await UpdateTicketService({
      ticketData: { queueId: firstQueue.id, chatbot, status: "pending" },
      ticketId: ticket.id,
      companyId: ticket.companyId,
    });

    return;
  }

  	const lastMessage = await Message.findOne({
    where: {
      ticketId: ticket.id,
      fromMe: true
    },
    order: [["createdAt", "DESC"]]
  });


    // REGRA PARA DESABILITAR O BOT PARA ALGUM CONTATO
    if (contact.disableBot) {
      return;
    }

	const selectedOption = getBodyMessage(msg);

    const choosenQueue = /\*\[\s*\d+\s*\]\*\s*-\s*.*/g.test(lastMessage?.body)
    ? queues[+selectedOption - 1]
    : undefined;


  const buttonActive = await Setting.findOne({
    where: {
      key: "chatBotType",
      companyId
    }
  });



  /**
   * recebe as mensagens dos usuários e envia as opções de fila
   * tratamento de mensagens para resposta aos usuarios apartir do chatbot/fila.
   */
  const botText = async () => {
    let options = "";

    queues.forEach((queue, index) => {
      options += `*[ ${index + 1} ]* - ${queue.name}\n`;
    });


    const textMessage = {
      text: formatBody(`\u200e${greetingMessage}\n\n${options}`, contact),
    };
    let lastMsg = map_msg.get(contact.number)
    let invalidOption = "Opção inválida, por favor, escolha uma opção válida."


    // console.log('getBodyMessage(msg)', getBodyMessage(msg))
    // map_msg.set(contact.number, lastMsg);
    if (!lastMsg?.msg || getBodyMessage(msg).includes('#') || textMessage.text === 'concluido' || lastMsg.msg !== textMessage.text && !lastMsg.invalid_option) {
      const sendMsg = await sendBotMessage(
        wbot,
        contactJid(contact, ticket.isGroup),
        textMessage
      );
      lastMsg ?? (lastMsg = {});
      lastMsg.msg = textMessage.text;
      lastMsg.invalid_option = false;
      map_msg.set(contact.number, lastMsg);
      await verifyMessage(sendMsg, ticket, ticket.contact);

    } else if (lastMsg.msg !== invalidOption && !lastMsg.invalid_option) {
      textMessage.text = invalidOption
      const sendMsg = await sendBotMessage(
        wbot,
        contactJid(contact, ticket.isGroup),
        textMessage
      );
      lastMsg ?? (lastMsg = {});
      lastMsg.invalid_option = true;
      lastMsg.msg = textMessage.text;
      map_msg.set(contact.number, lastMsg);
      await verifyMessage(sendMsg, ticket, ticket.contact);
    }

  };

  if (choosenQueue) {
    let chatbot = false;
    if (choosenQueue?.options) {
      chatbot = choosenQueue.options.length > 0;
    }

    await UpdateTicketService({
      ticketData: { queueId: choosenQueue.id, chatbot },
      ticketId: ticket.id,
      companyId: ticket.companyId,
    });


/* Tratamento para envio de mensagem quando a fila está fora do expediente */
if (choosenQueue.options.length === 0) {
  const queue = await Queue.findByPk(choosenQueue.id);
  const { schedules }: any = queue;
  const now = moment();
  const weekday = now.format("dddd").toLowerCase();
  let schedule;

  if (Array.isArray(schedules) && schedules.length > 0) {
    schedule = schedules.find((s) => s.weekdayEn === weekday && s.startTimeA !== "" && s.startTimeA !== null && s.endTimeB !== "" && s.endTimeB !== null);
  }

  if (queue.outOfHoursMessage !== null && queue.outOfHoursMessage !== "" && !isNil(schedule)) {
    const startTimeA = moment(schedule.startTimeA, "HH:mm");
    const endTimeA = moment(schedule.endTimeA, "HH:mm");
    const startTimeB = schedule.startTimeB ? moment(schedule.startTimeB, "HH:mm") : null;
    const endTimeB = schedule.endTimeB ? moment(schedule.endTimeB, "HH:mm") : null;

    const isWithinBusinessHours = (now.isBetween(startTimeA, endTimeA, null, '[]') || (startTimeB && endTimeB && now.isBetween(startTimeB, endTimeB, null, '[]')));

    if (!isWithinBusinessHours) {
      // Verifica se o status do ticket é "open" ou "pendent" ou "assigned"
      if (ticket.status === "open" || ticket.status === "pendent" || ticket.status === "assigned") {
        // Envia a mensagem de fora do expediente
        const body = formatBody(`\u200e${queue.outOfHoursMessage}`, ticket.contact);

        // Envia a mensagem
        const sentMessage = await sendBotMessage(
          wbot,
          contactJid(contact, ticket.isGroup), {
          text: body,
        });

        // Verifica a mensagem
        await verifyMessage(sentMessage, ticket, contact);

        // Finaliza o ticket com o status 'closed'
        await UpdateTicketService({
          ticketData: { status: "closed", queueId: null, chatbot },
          ticketId: ticket.id,
          companyId: ticket.companyId,
        });

        // Envia a mensagem de finalização
        const finalizationMessage = "Seu ticket foi finalizado porque estamos *Offline* no momento.";
        await sendBotMessage(
          wbot,
          contactJid(contact, ticket.isGroup), {
          text: finalizationMessage,
        });
      }
    } else if (ticket.status === "assigned") {
      // Prevent looping by checking if the ticket is assigned
      console.log("Ticket is assigned, no need to send out-of-hours message.");
      return; // Skip further processing if assigned
    }
  }





      //inicia integração dialogflow/n8n
      if (
        !msg.key.fromMe &&
        !ticket.isGroup &&
        choosenQueue.integrationId
      ) {
        const integrations = await ShowQueueIntegrationService(choosenQueue.integrationId, companyId);

        await handleMessageIntegration(msg, wbot, integrations, ticket)

        await ticket.update({
          useIntegration: true,
          integrationId: integrations.id
        })
        // return;
      }

      //inicia integração openai
      if (
        !msg.key.fromMe &&
        !ticket.isGroup &&
        !isNil(choosenQueue?.promptId)
      ) {
        await handleOpenAi(msg, wbot, ticket, contact, mediaSent);


        await ticket.update({
          useIntegration: true,
          promptId: choosenQueue?.promptId
        })
        // return;
      }

      //inicia fluxo visual (HactoFlow)
      if (
        !msg.key.fromMe &&
        !ticket.isGroup &&
        !isNil(choosenQueue?.flowId)
      ) {
        await startFlowFromQueue(choosenQueue, ticket, contact, getBodyMessage(msg));
      }

      const body = formatBody(`\u200e${choosenQueue.greetingMessage}`, ticket.contact);
      if (choosenQueue.greetingMessage) {
        const sentMessage = await sendBotMessage(
          wbot,
          contactJid(contact, ticket.isGroup), {
          text: body,
        });
        await verifyMessage(sentMessage, ticket, contact);
      }

      if (choosenQueue.mediaPath !== null && choosenQueue.mediaPath !== "") {
        const filePath = path.resolve("public", `company${companyId}`,choosenQueue.mediaPath);

        const optionsMsg = await getMessageOptions(choosenQueue.mediaName, filePath, null, ticket.companyId.toString());

        let sentMessage = await wbot.sendMessage(contactJid(ticket.contact, ticket.isGroup), { ...optionsMsg });

        await verifyMediaMessage(sentMessage, ticket, contact);
      }
    }

  } else {

    if (maxUseBotQueues && maxUseBotQueues !== 0 && ticket.amountUsedBotQueues >= maxUseBotQueues) {
      // await UpdateTicketService({
      //   ticketData: { queueId: queues[0].id },
      //   ticketId: ticket.id
      // });

      return;
    }

    //Regra para desabilitar o chatbot por x minutos/horas após o primeiro envio
    const ticketTraking = await FindOrCreateATicketTrakingService({ ticketId: ticket.id, companyId });
    let dataLimite = new Date();
    let Agora = new Date();


    if (ticketTraking.chatbotAt !== null) {
      dataLimite.setMinutes(ticketTraking.chatbotAt.getMinutes() + (Number(timeUseBotQueues)));

      if (ticketTraking.chatbotAt !== null && Agora < dataLimite && Number(timeUseBotQueues) !== 0 && ticket.amountUsedBotQueues !== 0) {
        return
      }
    }
    await ticketTraking.update({
      chatbotAt: null
    })

    if (buttonActive.value === "text") {
      return botText();
    }

  }

};


export const verifyRating = (ticketTraking: TicketTraking) => {
  if (
    ticketTraking &&
    ticketTraking.finishedAt === null &&
    ticketTraking.userId !== null &&
    ticketTraking.ratingAt !== null
  ) {
    return true;
  }
  return false;
};

export const handleRating = async (
  rate: number,
  ticket: Ticket,
  ticketTraking: TicketTraking,
  contact: Contact
) => {
  const io = getIO();

  const { complationMessage } = await ShowWhatsAppService(
    ticket.whatsappId,
    ticket.companyId
  );

  let finalRate = rate;

  if (rate < 1) {
    finalRate = 1;
  }
  if (rate > 5) {
    finalRate = 5;
  }

  await UserRating.create({
    ticketId: ticketTraking.ticketId,
    companyId: ticketTraking.companyId,
    userId: ticketTraking.userId,
    rate: finalRate,
  });

  if (complationMessage) {
    const body = formatBody(`\u200e${complationMessage}`, ticket.contact);
    const msg = await SendWhatsAppMessage({ body, ticket });
    await verifyMessage(msg, ticket, contact);
  }

  await ticketTraking.update({
    finishedAt: moment().toDate(),
    rated: true,
  });

  // Manter a fila no ticket ao fechá-lo
  await ticket.update({
    // Remover esses campos, já que queremos manter a fila
    queueOptionId: null,
    userId: null,
    status: "closed",
    // Não removemos queueId, pois a fila deve ser mantida
  });

  io.to(`company-${ticket.companyId}-open`)
    .to(queueRoom(ticket.companyId, ticket.queueId, "open"))
    .emit(`company-${ticket.companyId}-ticket`, {
      action: "delete",
      ticket,
      ticketId: ticket.id,
    });

  io.to(`company-${ticket.companyId}-${ticket.status}`)
    .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
    .to(ticket.id.toString())
    .emit(`company-${ticket.companyId}-ticket`, {
      action: "update",
      ticket,
      ticketId: ticket.id,
    });
};


const handleChartbot = async (ticket: Ticket, msg: WAMessage, wbot: Session, dontReadTheFirstQuestion = false) => {
  const queue = await Queue.findByPk(ticket.queueId, {
    include: [
      {
        model: QueueOption,
        as: "options",
        where: { parentId: null },
      },
    ],
    order: [
      ["options", "option", "ASC"],
    ]
  });



  const messageBody = getBodyMessage(msg);


  if (messageBody == "#") {
    // voltar para o menu inicial
    await ticket.update({ queueOptionId: null, chatbot: false, queueId: null });
    await verifyQueue(wbot, msg, ticket, ticket.contact);
    return;
  }

  // voltar para o menu anterior
  if (!isNil(queue) && !isNil(ticket.queueOptionId) && messageBody == "0") {
    const option = await QueueOption.findByPk(ticket.queueOptionId);
    await ticket.update({ queueOptionId: option?.parentId });

    // escolheu uma opção
  } else if (!isNil(queue) && !isNil(ticket.queueOptionId)) {


    const count = await QueueOption.count({
      where: { parentId: ticket.queueOptionId },
    });
    let option: any = {};
    if (count == 1) {
      option = await QueueOption.findOne({
        where: { parentId: ticket.queueOptionId },
      });
    } else {
      option = await QueueOption.findOne({
        where: {
          option: messageBody || "",
          parentId: ticket.queueOptionId,
        },
      });
    }
    if (option) {
      await ticket.update({ queueOptionId: option?.id });
    }

    // não linha a primeira pergunta
  } else if (!isNil(queue) && isNil(ticket.queueOptionId) && !dontReadTheFirstQuestion) {
    const option = queue?.options.find((o) => o.option == messageBody);
    if (option) {
      await ticket.update({ queueOptionId: option?.id });
    }
  }

  await ticket.reload();

  if (!isNil(queue) && isNil(ticket.queueOptionId)) {


    const queueOptions = await QueueOption.findAll({
      where: { queueId: ticket.queueId, parentId: null },
      order: [
        ["option", "ASC"],
        ["createdAt", "ASC"],
      ],
    });

    const companyId = ticket.companyId;

    const buttonActive = await Setting.findOne({
      where: {
        key: "chatBotType",
        companyId
      }
    });

    // const botList = async () => {
    // const sectionsRows = [];

    // queues.forEach((queue, index) => {
    //   sectionsRows.push({
    //     title: queue.name,
    //     rowId: `${index + 1}`
    //   });
    // });

    // const sections = [
    //   {
    //     rows: sectionsRows
    //   }
    // ];


    //   const listMessage = {
    //     text: formatBody(`\u200e${queue.greetingMessage}`, ticket.contact),
    //     buttonText: "Escolha uma opção",
    //     sections
    //   };

    //   const sendMsg = await wbot.sendMessage(
    //     contactJid(ticket.contact, ticket.isGroup),
    //     listMessage
    //   );

    //   await verifyMessage(sendMsg, ticket, ticket.contact);
    // }

    const botButton = async () => {
      const buttons = [];
      queueOptions.forEach((option, i) => {
        buttons.push({
          buttonId: `${option.option}`,
          buttonText: { displayText: option.title },
          type: 4
        });
      });
      buttons.push({
        buttonId: `#`,
        buttonText: { displayText: "Menu inicial *[ 0 ]* Menu anterior" },
        type: 4
      });

      const buttonMessage = {
        text: formatBody(`\u200e${queue.greetingMessage}`, ticket.contact),
        buttons,
        headerType: 4
      };

      const sendMsg = await sendBotMessage(
        wbot,
        contactJid(ticket.contact, ticket.isGroup),
        buttonMessage
      );

      await verifyMessage(sendMsg, ticket, ticket.contact);
    }

    const botText = async () => {
      let options = "";

      queueOptions.forEach((option, i) => {
        options += `*[ ${option.option} ]* - ${option.title}\n`;
      });
      //options += `\n*[ 0 ]* - Menu anterior`;
      options += `\n*[ # ]* - Menu inicial`;

      const textMessage = {
        text: formatBody(`\u200e${queue.greetingMessage}\n\n${options}`, ticket.contact),
      };

      const sendMsg = await sendBotMessage(
        wbot,
        contactJid(ticket.contact, ticket.isGroup),
        textMessage
      );

      await verifyMessage(sendMsg, ticket, ticket.contact);
    };

    // if (buttonActive.value === "list") {
    //   return botList();
    // };

    if (buttonActive.value === "button" && QueueOption.length <= 4) {
      return botButton();
    }

    if (buttonActive.value === "text") {
      return botText();
    }

    if (buttonActive.value === "button" && QueueOption.length > 4) {
      return botText();
    }
  } else if (!isNil(queue) && !isNil(ticket.queueOptionId)) {
    const currentOption = await QueueOption.findByPk(ticket.queueOptionId);
    const queueOptions = await QueueOption.findAll({
      where: { parentId: ticket.queueOptionId },
      order: [
        ["option", "ASC"],
        ["createdAt", "ASC"],
      ],
    });

	if (queueOptions.length === 0) {
	const textMessage = {
	  text: formatBody(`\u200e${currentOption.message}`, ticket.contact),
	};

	const sendMsg = await sendBotMessage(
	  wbot,
	  contactJid(ticket.contact, ticket.isGroup),
	  textMessage
	);

	await verifyMessage(sendMsg, ticket, ticket.contact);
		        if (currentOption.mediaPath !== null && currentOption.mediaPath !== "")  {

              const filePath = path.resolve("public", "company" + ticket.companyId, currentOption.mediaPath);


              const optionsMsg = await getMessageOptions(currentOption.mediaName, filePath, textMessage.text, ticket.companyId.toString());

          let sentMessage = await wbot.sendMessage(contactJid(ticket.contact, ticket.isGroup), { ...optionsMsg });

          await verifyMediaMessage(sentMessage, ticket, ticket.contact);
        }

	await verifyMessage(sendMsg, ticket, ticket.contact);

	await ticket.update({
	  queueOptionId: null,
	  chatbot: false,
	});
	//console.log("Fim do chatbot. Última opção alcançada.");
	return;
  }

    if (queueOptions.length > -1) {

      const companyId = ticket.companyId;
      const buttonActive = await Setting.findOne({
        where: {
          key: "chatBotType",
          companyId
        }
      });

      const botList = async () => {
        const sectionsRows = [];

        queueOptions.forEach((option, i) => {
          sectionsRows.push({
            title: option.title,
            rowId: `${option.option}`
          });
        });
        sectionsRows.push({
          title: "Menu inicial *[ 0 ]* Menu anterior",
          rowId: `#`
        });
        const sections = [
          {
            rows: sectionsRows
          }
        ];

        const listMessage = {
          text: formatBody(`\u200e${currentOption.message}`, ticket.contact),
          buttonText: "Escolha uma opção",
          sections
        };

        const sendMsg = await sendBotMessage(
          wbot,
          contactJid(ticket.contact, ticket.isGroup),
          listMessage
        );

        await verifyMessage(sendMsg, ticket, ticket.contact);
      }

      const botButton = async () => {
        const buttons = [];
        queueOptions.forEach((option, i) => {
          buttons.push({
            buttonId: `${option.option}`,
            buttonText: { displayText: option.title },
            type: 4
          });
        });
        buttons.push({
          buttonId: `#`,
          buttonText: { displayText: "Menu inicial *[ 0 ]* Menu anterior" },
          type: 4
        });

        const buttonMessage = {
          text: formatBody(`\u200e${currentOption.message}`, ticket.contact),
          buttons,
          headerType: 4
        };

        const sendMsg = await sendBotMessage(
          wbot,
          contactJid(ticket.contact, ticket.isGroup),
          buttonMessage
        );

        await verifyMessage(sendMsg, ticket, ticket.contact);
      }

      const botText = async () => {

        let options = "";

        queueOptions.forEach((option, i) => {
          options += `*[ ${option.option} ]* - ${option.title}\n`;
        });
        options += `\n*[ 0 ]* - Menu anterior`;
        options += `\n*[ # ]* - Menu inicial`;
        const textMessage = {
          text: formatBody(`\u200e${currentOption.message}\n\n${options}`, ticket.contact),
        };

        const sendMsg = await sendBotMessage(
          wbot,
          contactJid(ticket.contact, ticket.isGroup),
          textMessage
        );

        await verifyMessage(sendMsg, ticket, ticket.contact);
		        if (currentOption.mediaPath !== null && currentOption.mediaPath !== "")  {

              const filePath = path.resolve("public", "company" + ticket.companyId, currentOption.mediaPath);


              const optionsMsg = await getMessageOptions(currentOption.mediaName, filePath, textMessage.text, ticket.companyId.toString());

          let sentMessage = await wbot.sendMessage(contactJid(ticket.contact, ticket.isGroup), { ...optionsMsg });

          await verifyMediaMessage(sentMessage, ticket, ticket.contact);
        }
      };

      if (buttonActive.value === "list") {
        return botList();
      };

      if (buttonActive.value === "button" && QueueOption.length <= 4) {
        return botButton();
      }

      if (buttonActive.value === "text") {
        return botText();
      }

      if (buttonActive.value === "button" && QueueOption.length > 4) {
        return botText();
      }
    }
  }
}

export const handleMessageIntegration = async (
  msg: proto.IWebMessageInfo,
  wbot: Session,
  queueIntegration: QueueIntegrations,
  ticket: Ticket
): Promise<void> => {
  const msgType = getTypeMessage(msg);

  if (queueIntegration.type === "n8n" || queueIntegration.type === "webhook") {
    if (queueIntegration?.urlN8N) {
      // URL configurada pelo cliente do SaaS: safeFetch bloqueia hosts internos
      // (libere n8n interno em OUTBOUND_ALLOWED_HOSTS). Antes, o `throw` dentro
      // do callback do `request` virava exceção não tratada e podia derrubar o
      // processo sempre que o webhook falhava. Disparo continua sem aguardar.
      safeFetch(queueIntegration.urlN8N, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(msg)
      })
        .then(response => {
          if (!response.ok) {
            logger.warn(
              `Integração ${queueIntegration.id} (${queueIntegration.type}) respondeu ${response.status}`
            );
          }
        })
        .catch(err => {
          logger.warn(
            `Integração ${queueIntegration.id} (${queueIntegration.type}) falhou: ${err?.message || err}`
          );
        });
    }

  } else if (queueIntegration.type === "typebot") {
    console.log("entrou no typebot")
    // await typebots(ticket, msg, wbot, queueIntegration);
    await typebotListener({ ticket, msg, wbot, typebot: queueIntegration });

  }
}

const handleMessage = async (
  msg: proto.IWebMessageInfo,
  wbot: Session,
  companyId: number
): Promise<void> => {
  let mediaSent: Message | undefined;

  if (!isValidMsg(msg)) return;
  try {
    let msgContact: IMe;
    let groupContact: Contact | undefined;

    const isGroup = msg.key.remoteJid?.endsWith("@g.us");

    const msgIsGroupBlock = await Setting.findOne({
      where: {
        companyId,
        key: "CheckMsgIsGroup"
      }
    });

    const bodyMessage = getBodyMessage(msg);
    const msgType = getTypeMessage(msg);

    const hasMedia =
      msg.message?.audioMessage ||
      msg.message?.imageMessage ||
      msg.message?.videoMessage ||
      msg.message?.documentMessage ||
      msg.message?.documentWithCaptionMessage ||
      msg.message.stickerMessage;
    if (msg.key.fromMe) {
      if (/\u200e/.test(bodyMessage)) return;

      if (
        !hasMedia &&
        msgType !== "conversation" &&
        msgType !== "extendedTextMessage" &&
        msgType !== "vcard"
      )
        return;
    }

    msgContact = await getContactMessage(msg, wbot);

    if (msgIsGroupBlock?.value === "enabled" && isGroup) return;

    if (isGroup) {
      groupContact = await wbotMutex.runExclusive(async () => {
        let result = groupContactCache.get(msg.key.remoteJid);
        if (!result) {
          const groupMetadata = await wbot.groupMetadata(msg.key.remoteJid);
          const msgGroupContact = {
            id: groupMetadata.id,
            name: groupMetadata.subject,
          }
          result = await verifyContact(msgGroupContact, wbot, companyId);
          groupContactCache.set(msg.key.remoteJid, result);
        }
        return result;
      });
    }

    const whatsapp = await ShowWhatsAppService(wbot.id!, companyId);
    const contact = await verifyContact(msgContact, wbot, companyId);

    let unreadMessages = 0;


    if (msg.key.fromMe) {
      await cacheLayer.set(`contacts:${contact.id}:unreads`, "0");
    } else {
      const unreads = await cacheLayer.get(`contacts:${contact.id}:unreads`);
      unreadMessages = +unreads + 1;
      await cacheLayer.set(
        `contacts:${contact.id}:unreads`,
        `${unreadMessages}`
      );
    }

    const lastMessage = await Message.findOne({
      where: {
        contactId: contact.id,
        companyId,
      },
      order: [["createdAt", "DESC"]],
    });


    if (unreadMessages === 0 && whatsapp.complationMessage && formatBody(whatsapp.complationMessage, contact).trim().toLowerCase() === lastMessage?.body.trim().toLowerCase()) {
      return;
    }


    const ticket = await FindOrCreateTicketService(contact, wbot.id!, unreadMessages, companyId, groupContact);

    // Grupo não passa pela escolha de fila (verifyQueue ignora grupos), então
    // o atendimento ficava sem fila — e atendimento sem fila aparece para
    // todo mundo, inclusive quem atende outras conexões. Coloca o grupo na
    // fila da conexão por onde ele chegou.
    // Mesma coisa quando a conversa é iniciada pelo próprio celular da
    // conexão (mensagem nossa, fromMe): a escolha de fila só roda para
    // mensagem do cliente, e o atendimento ficava sem fila — o atendente não
    // conseguia mais abri-lo. Mensagem do cliente continua passando pelo
    // verifyQueue (que também envia a saudação).
    if ((isGroup || msg.key.fromMe) && !ticket.queueId && whatsapp?.queues?.length) {
      await ticket.update({ queueId: pickGroupQueueId(whatsapp.queues) });
    }

    // Fluxo visual (HactoFlow): se este ticket já tem uma sessão de fluxo em
    // andamento (esperando resposta ou entre passos), ela tem prioridade
    // sobre toda a lógica de fila/IA/integração abaixo — o fluxo é quem
    // decide a próxima mensagem até terminar ou transferir o ticket.
    if (!msg.key.fromMe && !isGroup && bodyMessage) {
      const flowHandled = await handleFlowContinuation(ticket, contact, bodyMessage);
      if (flowHandled) {
        return;
      }
    }

    await provider(ticket, msg, companyId, contact, wbot as WASocket);

    //DESABILITADO INTERAÇÕES NOS GRUPOS USANDO O && !isGroup e if (isGroup || contact.disableBot)//

	// voltar para o menu inicial

    // voltar para o menu inicia
    if (bodyMessage == "#" && !isGroup) {
      await ticket.update({
        queueOptionId: null,
        chatbot: false,
        queueId: null,
      });
      await verifyQueue(wbot, msg, ticket, ticket.contact);
      return;
    }


    const ticketTraking = await FindOrCreateATicketTrakingService({
      ticketId: ticket.id,
      companyId,
      whatsappId: whatsapp?.id
    });


    try {
       if (!msg.key.fromMe && !contact.isGroup) {
        /**
         * Tratamento para avaliação do atendente
         */

        // // dev Ricardo: insistir a responder avaliação
        // const rate_ = Number(bodyMessage);

        // if (
        //   (ticket?.lastMessage.includes("_Insatisfeito_") ||
        //     ticket?.lastMessage.includes(
        //       "Por favor avalie nosso atendimento."
        //     )) &&
        //   !isFinite(rate_)
        // ) {
        //   const debouncedSentMessage = debounce(
        //     async () => {
        //       await wbot.sendMessage(
        //         `${ticket.contact.number}@${
        //           ticket.isGroup ? "g.us" : "s.whatsapp.net"
        //         }`,
        //         {
        //           text: "Por favor avalie nosso atendimento."
        //         }
        //       );
        //     },
        //     1000,
        //     ticket.id
        //   );
        //   debouncedSentMessage();
        //   return;
        // }
        // // dev Ricardo

        const rating = parseRating(bodyMessage);
        if (
          ticketTraking !== null &&
          rating !== null &&
          verifyRating(ticketTraking)
        ) {
          await handleRating(
            rating,
            ticket,
            ticketTraking,
            contact
          );
          return;
        }
      }
    } catch (e) {
      Sentry.captureException(e);
      console.log(e);
    }


    // Atualiza o ticket se a ultima mensagem foi enviada por mim, para que possa ser finalizado.
    try {
      await ticket.update({
        fromMe: msg.key.fromMe,
      });
    } catch (e) {
      Sentry.captureException(e);
      console.log(e);
    }

    if (hasMedia) {
      mediaSent = await verifyMediaMessage(msg, ticket, contact);
    } else {
      await verifyMessage(msg, ticket, contact);
    }

    if (isGroup || contact.disableBot) {
      return;
    }

    const currentSchedule = await VerifyCurrentSchedule(companyId);
    const scheduleType = await Setting.findOne({
      where: {
        companyId,
        key: "scheduleType"
      }
    });


    try {
      if (!msg.key.fromMe && scheduleType) {
        /**
         * Tratamento para envio de mensagem quando a empresa está fora do expediente
         */
        if (
          scheduleType.value === "company" &&
          !isNil(currentSchedule) &&
          (!currentSchedule || currentSchedule.inActivity === false)
        ) {
          const body = `\u200e ${whatsapp.outOfHoursMessage}`;

          const debouncedSentMessage = debounce(
            async () => {
              await sendBotMessage(
                wbot,
                contactJid(ticket.contact, ticket.isGroup),
                {
                  text: body
                }
              );
            },
            3000,
            ticket.id
          );
          debouncedSentMessage();
          return;
        }

        if (scheduleType.value === "queue" && ticket.queueId !== null) {

          /**
           * Tratamento para envio de mensagem quando a fila está fora do expediente
           */


          const queue = await Queue.findByPk(ticket.queueId);

          const { schedules }: any = queue;
          const now = moment();
          const weekday = now.format("dddd").toLowerCase();
          let schedule = null;

          if (Array.isArray(schedules) && schedules.length > 0) {
            schedule = schedules.find(
              s =>
                s.weekdayEn === weekday &&
                s.startTimeA !== "" &&
                s.startTimeA !== null &&
                s.endTimeA !== "" &&
                s.endTimeA !== null
            );
          }

          if (
            scheduleType.value === "queue" &&
            queue.outOfHoursMessage !== null &&
            queue.outOfHoursMessage !== "" &&
            !isNil(schedule)
          ) {
            const startTimeA = moment(schedule.startTimeA, "HH:mm");
            const endTimeA = moment(schedule.endTimeA, "HH:mm");
			const startTimeB = moment(schedule.startTimeB, "HH:mm");
            const endTimeB = moment(schedule.endTimeB, "HH:mm");

            if (now.isBefore(startTimeA) || now.isAfter(endTimeA) && (now.isBefore(startTimeB) || now.isAfter(endTimeB))) {
              const body = `${queue.outOfHoursMessage}`;
              const debouncedSentMessage = debounce(
                async () => {
                  await sendBotMessage(
                    wbot,
                    contactJid(ticket.contact, ticket.isGroup),
                    {
                      text: body
                    }
                  );
                },
                3000,
                ticket.id
              );
              debouncedSentMessage();
              return;
            }
          }
        }

      }
    } catch (e) {
      Sentry.captureException(e);
      console.log(e);
    }

    //openai na conexao
    if (
      !ticket.queue &&
      !isGroup &&
      !msg.key.fromMe &&
      !ticket.userId &&
      !isNil(whatsapp.promptId)
    ) {
      await handleOpenAi(msg, wbot, ticket, contact, mediaSent);
    }

    //integraçao na conexao
    if (
      !msg.key.fromMe &&
      !ticket.isGroup &&
      !ticket.queue &&
      !ticket.user &&
      ticket.chatbot &&
      !isNil(whatsapp.integrationId) &&
      !ticket.useIntegration
    ) {

      const integrations = await ShowQueueIntegrationService(whatsapp.integrationId, companyId);

      await handleMessageIntegration(msg, wbot, integrations, ticket)

      return
    }

    //openai na fila
    if (
      !isGroup &&
      !msg.key.fromMe &&
      !ticket.userId &&
      !isNil(ticket.promptId) &&
      ticket.useIntegration &&
      ticket.queueId

    ) {
      await handleOpenAi(msg, wbot, ticket, contact, mediaSent);
    }

    if (
          !msg.key.fromMe &&
          !ticket.isGroup &&
          !ticket.userId &&
          ticket.useIntegration === true &&
          ticket.queueId
        ) {
          const queue = await Queue.findByPk(ticket.queueId);
          const queueIntegration = queue?.integrationId
            ? await ShowQueueIntegrationService(queue.integrationId, companyId)
            : null;

          if (queueIntegration?.type === "typebot") {
            console.log("entrou no typebot integration");
            await handleMessageIntegration(msg, wbot, queueIntegration, ticket);
          } else {
            console.log("Fila sem integração typebot ou integrationId inexistente");
          }
        }

    if (
      !ticket.queue &&
      !ticket.isGroup &&
      !msg.key.fromMe &&
      !ticket.userId &&
      whatsapp.queues.length >= 1 &&
      !ticket.useIntegration
    ) {

      await verifyQueue(wbot, msg, ticket, contact);

      if (ticketTraking.chatbotAt === null) {
        await ticketTraking.update({
          chatbotAt: moment().toDate(),
        })
      }
    }

    const dontReadTheFirstQuestion = ticket.queue === null;

    await ticket.reload();

    try {
      //Fluxo fora do expediente
      if (!msg.key.fromMe && scheduleType && ticket.queueId !== null && ticket.status !== "open") {
        /**
         * Tratamento para envio de mensagem quando a fila está fora do expediente
         */
        const queue = await Queue.findByPk(ticket.queueId);

        const { schedules }: any = queue;
        const now = moment();
        const weekday = now.format("dddd").toLowerCase();
        let schedule = null;

        if (Array.isArray(schedules) && schedules.length > 0) {
          schedule = schedules.find(
            s =>
              s.weekdayEn === weekday &&
              s.startTimeA !== "" &&
              s.startTimeA !== null &&
              s.endTimeA !== "" &&
              s.endTimeA !== null
          );
        }

        if (
          scheduleType.value === "queue" &&
          queue.outOfHoursMessage !== null &&
          queue.outOfHoursMessage !== "" &&
          !isNil(schedule)
        ) {
          const startTimeA = moment(schedule.startTimeA, "HH:mm");
          const endTimeA = moment(schedule.endTimeA, "HH:mm");
          const startTimeB = moment(schedule.startTimeB, "HH:mm");
          const endTimeB = moment(schedule.endTimeB, "HH:mm");

          if (now.isBefore(startTimeA) || now.isAfter(endTimeA) && (now.isBefore(startTimeB) || now.isAfter(endTimeB))) {
            const body = queue.outOfHoursMessage;
            const debouncedSentMessage = debounce(
              async () => {
                await sendBotMessage(
                  wbot,
                  contactJid(ticket.contact, ticket.isGroup),
                  {
                    text: body
                  }
                );
              },
              3000,
              ticket.id
            );
            debouncedSentMessage();
            return;
          }
        }
      }
    } catch (e) {
      Sentry.captureException(e);
      console.log(e);
    }



    if (!whatsapp?.queues?.length && !ticket.userId && !isGroup && !msg.key.fromMe) {

      const lastMessage = await Message.findOne({
        where: {
          ticketId: ticket.id,
          fromMe: true
        },
        order: [["createdAt", "DESC"]]
      });

      if (
        whatsapp.greetingMessage &&
        lastMessage?.body?.includes(
          formatBody(whatsapp.greetingMessage, ticket.contact)
        )
      ) {
        return;
      }

      if (whatsapp.greetingMessage) {

        const debouncedSentMessage = debounce(
          async () => {
            await sendBotMessage(
              wbot,
              contactJid(ticket.contact, ticket.isGroup),
              {
                text: formatBody(whatsapp.greetingMessage, ticket.contact)
              }
            );
          },
          1000,
          ticket.id
        );
        debouncedSentMessage();
        return;
      }

    }


    if (whatsapp.queues.length == 1 && ticket.queue) {
      if (ticket.chatbot && !msg.key.fromMe) {
        await handleChartbot(ticket, msg, wbot);
      }
    }
    if (whatsapp.queues.length > 1 && ticket.queue) {
      if (ticket.chatbot && !msg.key.fromMe) {
        await handleChartbot(ticket, msg, wbot, dontReadTheFirstQuestion);
      }
    }

  } catch (err) {
    console.log(err)
    Sentry.captureException(err);
    logger.error(`Error handling whatsapp message: Err: ${err}`);
  }
};


const handleMsgAck = async (
  msg: WAMessage,
  chat: number | null | undefined
) => {
  await new Promise((r) => setTimeout(r, 500));
  const io = getIO();

  try {
    const messageToUpdate = await Message.findByPk(msg.key.id, {
      include: [
        "contact",
        {
          model: Message,
          as: "quotedMsg",
          include: ["contact"],
        },
      ],
    });

    if (!messageToUpdate) return;

    // Falha de entrega é definitiva: um "sent" atrasado (webhooks chegam fora
    // de ordem) não pode voltar a mensagem para "enviada". Só entregue/lida,
    // que provam a entrega, sobrescrevem.
    if (messageToUpdate.ack === MESSAGE_ACK_FAILED && (chat ?? 0) < 3) return;

    const deliveryError = (msg as any)?.update?.deliveryError;
    await messageToUpdate.update(
      chat === MESSAGE_ACK_FAILED
        ? { ack: chat, deliveryError: deliveryError || "Mensagem não entregue." }
        : { ack: chat, deliveryError: null }
    );
    io.to(messageToUpdate.ticketId.toString()).emit(
      `company-${messageToUpdate.companyId}-appMessage`,
      {
        action: "update",
        message: messageToUpdate,
      }
    );
  } catch (err) {
    Sentry.captureException(err);
    logger.error(`Error handling message ack. Err: ${err}`);
  }
};

const verifyRecentCampaign = async (
  message: proto.IWebMessageInfo,
  companyId: number
) => {
  if (!message.key.fromMe) {
    const number = message.key.remoteJid.replace(/\D/g, "");
    const campaigns = await Campaign.findAll({
      where: { companyId, status: "EM_ANDAMENTO", confirmation: true },
    });
    if (campaigns) {
      const ids = campaigns.map((c) => c.id);
      const campaignShipping = await CampaignShipping.findOne({
        where: { campaignId: { [Op.in]: ids }, number, confirmation: null },
      });

      if (campaignShipping) {
        await campaignShipping.update({
          confirmedAt: moment(),
          confirmation: true,
        });
        await campaignQueue.add(
          "DispatchCampaign",
          {
            campaignShippingId: campaignShipping.id,
            campaignId: campaignShipping.campaignId,
          },
          {
            delay: parseToMilliseconds(randomValue(0, 10)),
          }
        );
      }
    }
  }
};

const verifyCampaignMessageAndCloseTicket = async (
  message: proto.IWebMessageInfo,
  companyId: number
) => {
  const io = getIO();
  const body = getBodyMessage(message);
  const isCampaign = /\u200c/.test(body);
  if (message.key.fromMe && isCampaign) {
    const messageRecord = await Message.findOne({
      where: { id: message.key.id!, companyId },
    });
    const ticket = await Ticket.findByPk(messageRecord.ticketId);
    await ticket.update({ status: "closed" });

    io.to(`company-${ticket.companyId}-open`)
      .to(queueRoom(ticket.companyId, ticket.queueId, "open"))
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "delete",
        ticket,
        ticketId: ticket.id,
      });

    io.to(`company-${ticket.companyId}-${ticket.status}`)
      .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
      .to(ticket.id.toString())
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "update",
        ticket,
        ticketId: ticket.id,
      });
  }
};

/**
 * Alimenta o alerta de saúde da conexão (helpers/ConnectionHealth) com o que
 * chega ANTES do filtro: mensagem de cliente que não descriptografa chega como
 * stub CIPHERTEXT e seria descartada sem deixar rastro.
 */
const noteInboundForHealth = (
  messages: WAMessage[],
  wbot: Session,
  companyId: number
): void => {
  const whatsappId = wbot.id;
  if (!whatsappId) return;
  let sawDecryptFailure = false;
  messages.forEach(msg => {
    const jid = msg.key?.remoteJid || "";
    if (msg.key?.fromMe || !jid || jid === "status@broadcast") return;
    const unreadable = msg.messageStubType === WAMessageStubType.CIPHERTEXT;
    recordInboundActivity(whatsappId, Date.now(), !unreadable);
    if (unreadable) {
      recordDecryptFailure(whatsappId);
      sawDecryptFailure = true;
    }
  });
  // Só reavalia na hora quando pode mudar algo: já está em alerta (e pode ter
  // voltado ao normal) ou houve falha de descriptografia. O resto fica para o
  // cron — evita duas consultas a cada mensagem recebida.
  if (!sawDecryptFailure && getConnectionHealth(whatsappId).status === "ok") return;
  // Estado mudou (ex.: voltou a receber, ou começou a falhar a
  // descriptografia): avisa o painel na hora, sem esperar o cron.
  void (async () => {
    try {
      const whatsapp = await Whatsapp.findByPk(whatsappId);
      if (whatsapp && (await refreshConnectionHealth(whatsapp))) {
        emitWhatsappHealth(whatsapp, companyId);
      }
    } catch (err: any) {
      logger.warn(`Falha ao atualizar saúde da conexão ${whatsappId}: ${err?.message}`);
    }
  })();
};

const filterMessages = (msg: WAMessage): boolean => {
  if (msg.message?.protocolMessage) return false;

  if (
    [
      WAMessageStubType.REVOKE,
      WAMessageStubType.E2E_DEVICE_CHANGED,
      WAMessageStubType.E2E_IDENTITY_CHANGED,
      WAMessageStubType.CIPHERTEXT
    ].includes(msg.messageStubType ?? -1)
  ) {
    return false;
  }

  return true;
};


const wbotMessageListener = async (wbot: Session, companyId: number): Promise<void> => {
  try {
    /**
     * Antes, as mensagens recebidas eram só empurradas para um array em
     * memória e drenadas a cada 100ms por um setInterval recriado a cada
     * chamada desta função (ou seja, a cada reconexão) — sem nunca limpar os
     * anteriores. Duas falhas reais: (1) uma queda do processo entre o
     * recebimento e a drenagem perdia a mensagem, já que o WhatsApp considera
     * entregue assim que o Baileys recebe; (2) reconexões acumulavam
     * intervals e caches indefinidamente.
     *
     * Agora cada mensagem é registrada de forma durável (Postgres, ver
     * helpers/InboundMessageDurability.ts) e processada imediatamente, sem
     * fila artificial nem interval. A checagem de existência em `Message`
     * continua sendo a fonte de verdade contra duplicata — o registro durável
     * é sobre não perder, não sobre deduplicar.
     */
    wbot.ev.on("messages.upsert", async (messageUpsert: ImessageUpsert) => {
      noteInboundForHealth(messageUpsert.messages, wbot, companyId);
      const messages = messageUpsert.messages.filter(filterMessages);

      if (!messages?.length) return;

      await Promise.all(
        messages.map(async message => {
          const messageId = message.key.id!;
          const messageType = getTypeMessage(message);

          // Mensagens da mesma conversa em ordem, uma de cada vez (ver
          // helpers/SerialByKey): evita boas-vindas duplicada quando o cliente
          // manda duas mensagens quase juntas.
          await runSerialByKey(`${wbot.id}:${message.key.remoteJid}`, async () => {
          try {
            await recordInboundMessageReceived(
              message,
              wbot.id!,
              companyId,
              messageType
            );

            const messageExists = await Message.findOne({
              where: { id: messageId, companyId },
              attributes: ["id"]
            });

            if (!messageExists) {
              await Promise.all([
                handleMessage(message, wbot, companyId),
                verifyRecentCampaign(message, companyId),
                verifyCampaignMessageAndCloseTicket(message, companyId)
              ]);
            }

            await markInboundMessageProcessed(messageId);
          } catch (err) {
            logger.error(`Error processing message ${messageId}: ${err}`);
            Sentry.captureException(err);
            await markInboundMessageFailed(messageId, err);
          }
          });
        })
      );
    });

    wbot.ev.on("messages.update", async (messageUpdate: WAMessageUpdate[]) => {
      if (!messageUpdate?.length) return;

      // Processa atualizações em lote
      const updates = messageUpdate.map(async (message: WAMessageUpdate) => {
        try {
          // Marca mensagens como lidas em lote
          if (message.update.status) {
            await (wbot as WASocket)!.readMessages([message.key]);
          }

          // Processa deleção de mensagens
          if (
            message.update.messageStubType === 1 &&
            message.key.remoteJid !== 'status@broadcast'
          ) {
            await MarkDeleteWhatsAppMessage(
              message.key.remoteJid,
              null,
              message.key.id,
              companyId
            );
          }

          await handleMsgAck(message, message.update.status);
        } catch (err) {
          logger.error(`Error processing message update: ${err}`);
          Sentry.captureException(err);
        }
      });

      await Promise.all(updates);
    });

  } catch (error) {
    Sentry.captureException(error);
    logger.error(`Error handling wbot message listener. Err: ${error}`);

    // Tenta reconectar em caso de erro
    setTimeout(() => {
      wbotMessageListener(wbot, companyId)
        .catch(err => logger.error(`Error reconnecting wbot: ${err}`));
    }, 5000);
  }
};


export { handleMessage, wbotMessageListener };

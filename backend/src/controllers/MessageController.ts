import { assertTicketAccess } from "../helpers/TicketAccess";
import { assertWhatsappAllowed } from "../helpers/WhatsappAccess";
import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { resolveInsideFolder } from "../helpers/UploadSecurity";
import fs from "fs";
import uploadConfig from "../config/upload";

import formatBody from "../helpers/Mustache";
import SetTicketMessagesAsRead from "../helpers/SetTicketMessagesAsRead";
import { getIO } from "../libs/socket";
import Ticket from "../models/Ticket";
import Message from "../models/Message";
import Queue from "../models/Queue";
import User from "../models/User";
import Whatsapp from "../models/Whatsapp";
import { lookup } from 'mime-types';
import { isNil } from "lodash";
import QuickMessage from "../models/QuickMessage";
import CreateOrUpdateContactService from "../services/ContactServices/CreateOrUpdateContactService";
import SendWhatsAppReaction from "../services/WbotServices/SendWhatsAppReaction";
import ListMessagesService from "../services/MessageServices/ListMessagesService";
import FindOrCreateTicketService from "../services/TicketServices/FindOrCreateTicketService";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import UpdateTicketService from "../services/TicketServices/UpdateTicketService";
import CheckContactNumber from "../services/WbotServices/CheckNumber";
import DeleteWhatsAppMessage from "../services/WbotServices/DeleteWhatsAppMessage";
import GetProfilePicUrl from "../services/WbotServices/GetProfilePicUrl";
import ShowContactService from "../services/ContactServices/ShowContactService";
import SendWhatsAppMedia from "../services/WbotServices/SendWhatsAppMedia";
//import SendWhatsAppMediaInternal from "../services/WbotServices/SendWhatsAppMediaInternal";
import path from "path";
import SendWhatsAppMessage from "../services/WbotServices/SendWhatsAppMessage";
import EditWhatsAppMessage from "../services/WbotServices/EditWhatsAppMessage";
import ShowMessageService, { GetWhatsAppFromMessage } from "../services/MessageServices/ShowMessageService";
import {
  assertMetaWindowOpen,
  getMetaWindow,
  SendMetaTemplateService
} from "../services/Channels/MetaWindowService";
type IndexQuery = {
  pageNumber: string;
};

type MessageData = {
  body: string;
  fromMe: boolean;
  read: boolean;
  quotedMsg?: Message;
  number?: string;
  closeTicket?: true;
};

/** Acesso ao atendimento da mensagem (mesma regra de assertTicketAccess). */
const assertMessageAccess = async (messageId: string, req: Request): Promise<void> => {
  const { companyId } = req.user;
  const target = await Message.findOne({
    where: { id: messageId, companyId },
    attributes: ["id", "ticketId"]
  });
  if (!target) {
    throw new AppError("ERR_NO_MESSAGE_FOUND", 404);
  }
  await assertTicketAccess(target.ticketId, companyId, req.user.id, req.user.profile);
  await assertSendConnection(target.ticketId, req);
};

/**
 * Quem não é admin só envia (e edita/apaga/reage) pelo número de uma fila
 * sua — mesmo sendo dono do atendimento. Ver helpers/WhatsappAccess.
 */
const assertSendConnection = async (
  ticketId: number | string,
  req: Request
): Promise<void> => {
  if (req.user.profile === "admin") return;
  const { companyId } = req.user;
  const ticket = await Ticket.findOne({
    where: { id: ticketId, companyId },
    attributes: ["id", "whatsappId"]
  });
  await assertWhatsappAllowed(ticket?.whatsappId, {
    id: req.user.id,
    profile: req.user.profile,
    companyId
  });
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { pageNumber } = req.query as IndexQuery;
  const { companyId, profile } = req.user;
  const queues: number[] = [];

  // Só lê (e marca como lido) quem enxerga o atendimento: admin, dono, quem
  // atende a fila dele ou atendimento sem fila. Antes qualquer usuário da
  // empresa lia as mensagens de qualquer atendimento pelo ID — sem fila, todas;
  // com fila, as que chegaram antes do roteamento (queueId nulo).
  await assertTicketAccess(ticketId, companyId, req.user.id, profile);

  if (profile !== "admin") {
    const user = await User.findByPk(req.user.id, {
      include: [{ model: Queue, as: "queues" }]
    });
    user.queues.forEach(queue => {
      queues.push(queue.id);
    });
  }

  const { count, messages, ticket, hasMore } = await ListMessagesService({
    pageNumber,
    ticketId,
    companyId,
    queues
  });

  SetTicketMessagesAsRead(ticket);

  return res.json({ count, messages, ticket, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { body, quotedMsg }: MessageData = req.body;
  const medias = req.files as Express.Multer.File[];
  const { companyId } = req.user;

  const ticket = await ShowTicketService(ticketId, companyId);
  // Mesma regra da tela: só envia quem enxerga o atendimento.
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
  await assertSendConnection(ticketId, req);

  // API oficial: fora da janela de 24h a Meta só entrega template. Barrar
  // aqui dá ao atendente um erro claro em vez de uma mensagem que falha
  // silenciosamente depois (status "failed" 131047).
  await assertMetaWindowOpen(ticket);

  SetTicketMessagesAsRead(ticket);

  if (medias) {
    await Promise.all(
      medias.map(async (media: Express.Multer.File, index) => {
        await SendWhatsAppMedia({ media, ticket, body: Array.isArray(body) ? body[index] : body });
      })
    );
  } else {
    const send = await SendWhatsAppMessage({ body, ticket, quotedMsg });
  }

  return res.send();
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { messageId } = req.params;
  const { companyId } = req.user;

  await assertMessageAccess(messageId, req);

  const message = await DeleteWhatsAppMessage(messageId, companyId);

  const io = getIO();
  io.to(message.ticketId.toString()).emit(`company-${companyId}-appMessage`, {
    action: "update",
    message
  });

  return res.send();
};

export const send = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params as unknown as { whatsappId: number };
  const messageData: MessageData = req.body;
  const medias = req.files as Express.Multer.File[];

  try {
    const whatsapp = await Whatsapp.findByPk(whatsappId);

    if (!whatsapp) {
      throw new Error("Não foi possível realizar a operação");
    }

    if (messageData.number === undefined) {
      throw new Error("O número é obrigatório");
    }

    const numberToTest = messageData.number;
    const body = messageData.body;

    const companyId = whatsapp.companyId;

    // Valida e busca a foto pela própria conexão do envio (ver GetContactCheckWbot).
    const CheckValidNumber = await CheckContactNumber(numberToTest, companyId, whatsapp.id);
    const number = CheckValidNumber.jid.replace(/\D/g, "");
    const profilePicUrl = await GetProfilePicUrl(
      number,
      companyId,
      whatsapp.id
    );
    const contactData = {
      name: `${number}`,
      number,
      profilePicUrl,
      isGroup: false,
      companyId
    };

    const contact = await CreateOrUpdateContactService(contactData);

    const ticket = await FindOrCreateTicketService(contact, whatsapp.id!, 0, companyId);

    if (medias) {
      await Promise.all(
        medias.map(async (media: Express.Multer.File) => {
          await req.app.get("queues").messageQueue.add(
            "SendMessage",
            {
              whatsappId,
              data: {
                number,
                body: body ? formatBody(body, contact) : media.originalname,
                mediaPath: media.path,
                fileName: media.originalname
              }
            },
            { removeOnComplete: true, attempts: 3 }
          );
        })
      );
    } else {
      await SendWhatsAppMessage({ body: formatBody(body, contact), ticket });

      await ticket.update({
        lastMessage: body,
      });

    }

    if (messageData.closeTicket) {
      setTimeout(async () => {
        await UpdateTicketService({
          ticketId: ticket.id,
          ticketData: { status: "closed" },
          companyId
        });
      }, 1000);
    }
    
    SetTicketMessagesAsRead(ticket);

    return res.send({ mensagem: "Mensagem enviada" });
  } catch (err: any) {
    if (Object.keys(err).length === 0) {
      throw new AppError(
        "Não foi possível enviar a mensagem, tente novamente em alguns instantes"
      );
    } else {
      throw new AppError(err.message);
    }
  }
};

export const addReaction = async (req: Request, res: Response): Promise<Response> => {
  try {
    const {messageId} = req.params;
    const {type} = req.body; // O tipo de reação, por exemplo, 'like', 'heart', etc.
    const {companyId, id} = req.user;

    const message = await Message.findOne({
      where: { id: messageId, companyId }
    });

    if (!message) {
      return res.status(404).send({message: "Mensagem não encontrada"});
    }

    const ticket = await Ticket.findOne({
      where: { id: message.ticketId, companyId },
      include: ["contact"]
    });

    if (!ticket) {
      return res.status(404).send({message: "Atendimento não encontrado"});
    }

    await assertTicketAccess(ticket.id, companyId, req.user.id, req.user.profile);
    await assertSendConnection(ticket.id, req);

    // Envia a reação via WhatsApp
    const reactionResult = await SendWhatsAppReaction({
      messageId: messageId,
      ticket: ticket,
      reactionType: type
    });

    // Atualiza a mensagem com a nova reação no banco de dados (opcional, dependendo da necessidade)
    const updatedMessage = await message.update({
      reactions: [...message.reactions, {type: type, userId: Number(id)}]
    });

    const io = getIO();
    io.to(message.ticketId.toString()).emit(`company-${companyId}-appMessage`, {
      action: "update",
      message
    });

    return res.status(200).send({
      message: 'Reação adicionada com sucesso!',
      reactionResult,
      reactions: updatedMessage.reactions
    });
  } catch (error) {
    console.error('Erro ao adicionar reação:', error);
    if (error instanceof AppError) {
      return res.status(400).send({message: error.message});
    }
    return res.status(500).send({message: 'Erro ao adicionar reação', error: error.message});
  }
};


const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  mp4: "video/mp4", "3gp": "video/3gpp", mov: "video/quicktime",
  ogg: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", opus: "audio/ogg",
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", csv: "text/csv", zip: "application/zip"
};

/** Tipo MIME completo pelo nome (o banco guarda só "image", "audio"…). */
const mimeFromFileName = (fileName: string, mediaType?: string): string => {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  return mediaType && mediaType.includes("/") ? mediaType : "application/octet-stream";
};

function obterNomeEExtensaoDoArquivo(url) {
  var urlObj = new URL(url);
  var pathname = urlObj.pathname;
  var filename = pathname.split('/').pop();
  var parts = filename.split('.');

  var nomeDoArquivo = parts[0];
  var extensao = parts[1];

  return `${nomeDoArquivo}.${extensao}`;
}

export const forwardMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {

  const { quotedMsg, signMessage, messageId, contactId } = req.body;
  const { id: userId, companyId } = req.user;
  const requestUser = await User.findByPk(userId);

  if (!messageId || !contactId) {
    return res.status(200).send("MessageId or ContactId not found");
  }
  const message = await ShowMessageService(messageId, companyId);
  const contact = await ShowContactService(contactId, companyId);

  if (!message) {
    return res.status(404).send("Message not found");
  }
  if (!contact) {
    return res.status(404).send("Contact not found");
  }

  const whatsAppConnectionId = await GetWhatsAppFromMessage(message);
  if (!whatsAppConnectionId) {
    return res.status(404).send('Whatsapp from message not found');
  }

  const ticket = await ShowTicketService(message.ticketId, message.companyId);
  await assertTicketAccess(message.ticketId, companyId, req.user.id, req.user.profile);
  // O encaminhamento sai pelo número do atendimento de origem.
  await assertSendConnection(message.ticketId, req);

  const createTicket = await FindOrCreateTicketService(
    contact,
    ticket?.whatsappId,
    0,
    ticket.companyId,
    contact.isGroup ? contact : null,
  );

  let ticketData;

  if (isNil(createTicket?.queueId)) {
    ticketData = {
      status: createTicket.isGroup ? "group" : "open",
      userId: requestUser.id,
      queueId: ticket.queueId
    }
  } else {
    ticketData = {
      status: createTicket.isGroup ? "group" : "open",
      userId: requestUser.id
    }
  }

  await UpdateTicketService({
    ticketData,
    ticketId: createTicket.id,
    companyId: createTicket.companyId
  });

  let body = message.body;
  if (message.mediaType === 'conversation' || message.mediaType === 'extendedTextMessage') {
    await SendWhatsAppMessage({ body, ticket: createTicket, quotedMsg, isForwarded: message.fromMe ? false : true });
  } else {

    // Nome cru do arquivo (o getter mediaUrl devolve o link assinado) e a
    // pasta real de mídia: antes o caminho era montado como
    // <app>/../backend/public, que não existe dentro da imagem Docker — o
    // encaminhamento de anexo nunca achava o arquivo em produção.
    const fileName = path.basename(String(message.getDataValue("mediaUrl") || ""));

    if (body === fileName) {
      body = "";
    }

    const filePath = resolveInsideFolder(
      uploadConfig.directory,
      `company${message.companyId}`,
      fileName
    );
    if (!fs.existsSync(filePath)) {
      throw new AppError("ERR_FORWARD_MEDIA_NOT_FOUND", 404);
    }

    const mediaSrc = {
      fieldname: 'medias',
      originalname: fileName,
      encoding: '7bit',
      mimetype: mimeFromFileName(fileName, message.mediaType),
      filename: fileName,
      path: filePath
    } as Express.Multer.File

    await SendWhatsAppMedia({ media: mediaSrc, ticket: createTicket, body, isForwarded: message.fromMe ? false : true });
  }

  return res.send();
}

export const edit = async (req: Request, res: Response): Promise<Response> => {
  const { messageId } = req.params;
  const { companyId } = req.user;
  const { body }: MessageData = req.body;
  await assertMessageAccess(messageId, req);
  const { ticket , message } = await EditWhatsAppMessage({messageId, body, companyId});

  const io = getIO();
 io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-appMessage`, {
    action:"update",
    message,
    ticket: ticket,
    contact: ticket.contact,
  });

  return res.send();
}
/**
 * Marca como lidas as mensagens de um atendimento que está aberto na tela.
 * Chamado quando chega mensagem do cliente com a conversa aberta — sem isso o
 * contador de não lidas subia mesmo com o atendente olhando a conversa.
 */
export const markRead = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;

  const ticket = await ShowTicketService(ticketId, companyId);
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
  await SetTicketMessagesAsRead(ticket);

  return res.status(204).send();
};

export const metaWindow = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;

  const ticket = await ShowTicketService(ticketId, companyId);
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
  const window = await getMetaWindow(ticket);

  return res.json(window);
};

export const sendTemplate = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;
  const { templateName, language, components } = req.body;

  const ticket = await ShowTicketService(ticketId, companyId);
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
  await assertSendConnection(ticketId, req);
  await SendMetaTemplateService({
    ticket,
    templateName,
    language,
    components: Array.isArray(components) ? components : []
  });

  return res.send();
};

/**
 * Link novo da mídia de uma mensagem. Os links assinados vencem (12 h); a
 * tela pede um novo aqui quando o arquivo deixa de carregar, e o
 * visualizador de anexos usa para abrir PDF/imagem/documento.
 */
export const mediaLink = async (req: Request, res: Response): Promise<Response> => {
  const { messageId } = req.params;
  const { companyId } = req.user;

  await assertMessageAccess(messageId, req);

  const message = await Message.findOne({ where: { id: messageId, companyId } });
  const raw = message?.getDataValue("mediaUrl") as string | null;
  if (!message || !raw) {
    throw new AppError("ERR_NO_MEDIA", 404);
  }

  return res.json({
    mediaUrl: message.mediaUrl,
    mediaUrlMp3: message.mediaUrlMp3,
    fileName: path.basename(raw),
    mimeType: mimeFromFileName(path.basename(raw), message.mediaType),
    mediaType: message.mediaType
  });
};


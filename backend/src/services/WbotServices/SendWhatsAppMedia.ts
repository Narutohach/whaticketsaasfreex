import { contactJid } from "../../helpers/ContactJid";
import { WAMessage, AnyMessageContent } from "@whiskeysockets/baileys";
import * as Sentry from "@sentry/node";
import fs from "fs";
import AppError from "../../errors/AppError";
import GetTicketWbotWithRetry from "../../helpers/GetTicketWbotWithRetry";
import Ticket from "../../models/Ticket";
import PersistSentMessage from "./PersistSentMessage";
import mime from "mime-types";

import convertAudioToOgg from "../../helpers/ConvertAudioToOgg";
import formatBody from "../../helpers/Mustache";
import describeSendError from "../../helpers/DescribeSendError";
import { logger } from "../../utils/logger";

interface Request {
  media: Express.Multer.File;
  ticket: Ticket;
  companyId?: number;
  body?: string;
  isForwarded?: boolean;  
}

export const getMessageOptions = async (
  fileName: string,
  pathMedia: string,
  companyId?: string,
  body: string = " "
): Promise<any> => {
  const mimeType = mime.lookup(pathMedia);
  try {
    if (!mimeType) {
      throw new Error("Invalid mimetype");
    }
    const typeMessage = mimeType.split("/")[0];
    let options: AnyMessageContent;

    if (typeMessage === "video") {
      options = {
        video: fs.readFileSync(pathMedia),
        caption: body ? body : null,
        fileName: fileName
        // gifPlayback: true
      };
    } else if (typeMessage === "audio") {
      const convertedAudio = await convertAudioToOgg(pathMedia);
      options = {
        audio: convertedAudio,
        mimetype: "audio/ogg; codecs=opus",
        ptt: true
      };
    } else if (typeMessage === "document") {
      options = {
        document: fs.readFileSync(pathMedia),
        caption: body ? body : null,
        fileName: fileName,
        mimetype: mimeType
      };
    } else if (typeMessage === "application") {
      options = {
        document: fs.readFileSync(pathMedia),
        caption: body ? body : null,
        fileName: fileName,
        mimetype: mimeType
      };
    } else {
      options = {
        image: fs.readFileSync(pathMedia),
        caption: body ? body : null,
      };
    }

    return options;
  } catch (e) {
    Sentry.captureException(e);
    console.log(e);
    return null;
  }
};


const SendWhatsAppMedia = async ({
  media,
  ticket,
  body,
  isForwarded = false
}: Request): Promise<any> => {
  try {
    const bodyMessage = formatBody(body, ticket.contact);

    // Conexões meta_cloud seguem o mesmo caminho: a ponte de
    // MetaSocketAdapter faz upload do buffer para a Graph API (sem depender
    // de URL pública/assinada) e ecoa a mensagem para ser gravada no banco.
    const wbot = await GetTicketWbotWithRetry(ticket);
    const pathMedia = media.path;
    const mimeType = media.mimetype;
    const typeMessage = mimeType.split("/")[0];
    let options: AnyMessageContent;

    if (typeMessage === "video") {
      options = {
        video: fs.readFileSync(pathMedia),
        caption: bodyMessage,
        fileName: media.originalname.replace('/', '-')
      };
    } else if (typeMessage === "audio") {
      // Verifica se o arquivo já é OGG
      if (mimeType === "audio/ogg") {
        options = {
          audio: fs.readFileSync(pathMedia),
          mimetype: "audio/ogg; codecs=opus",
          ptt: true // Define como push-to-talk
        };
      } else {
        // Converte para OGG se não for
        const convertedAudio = await convertAudioToOgg(pathMedia);
        options = {
          audio: convertedAudio,
          mimetype: "audio/ogg; codecs=opus",
          ptt: true
        };
      }
    } else if (typeMessage === "document" || mimeType === "application/pdf") {
      options = {
        document: fs.readFileSync(pathMedia),
        caption: bodyMessage,
        fileName: media.originalname.replace('/', '-'),
        mimetype: media.mimetype
      };
    } else if (typeMessage === "image") {
      options = {
        image: fs.readFileSync(pathMedia),
        caption: bodyMessage
      };
    } else {
      // Caso o tipo de mídia não seja reconhecido, trata como documento
      options = {
        document: fs.readFileSync(pathMedia),
        caption: bodyMessage,
        fileName: media.originalname.replace('/', '-'),
        mimetype: media.mimetype
      };
    }

    const sentMessage = await wbot.sendMessage(
      contactJid(ticket.contact, ticket.isGroup),
      {
        ...options
      }
    );

    // Mídia sem legenda: mostra o nome do arquivo na lista de atendimentos.
    await ticket.update({
      lastMessage: bodyMessage?.trim() ? bodyMessage : media.originalname
    });

    await PersistSentMessage(wbot, sentMessage, ticket, true);

    return sentMessage;
  } catch (err) {
    Sentry.captureException(err);
    logger.warn(
      `Falha ao enviar mídia do ticket ${ticket.id} (conexão ${ticket.whatsappId}): ${describeSendError(err)}`
    );
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

export default SendWhatsAppMedia;



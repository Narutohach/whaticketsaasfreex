import { contactJid } from "../../helpers/ContactJid";
import * as Sentry from "@sentry/node";
import { AnyMessageContent, WAMessage } from "@whiskeysockets/baileys";
import AppError from "../../errors/AppError";
import GetTicketWbotWithRetry from "../../helpers/GetTicketWbotWithRetry";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import PersistSentMessage from "./PersistSentMessage";

import formatBody from "../../helpers/Mustache";
import describeSendError from "../../helpers/DescribeSendError";
import { map_msg } from "../../utils/global";
import { logger } from "../../utils/logger";

interface ChoiceOption {
  id: string;
  label: string;
}

interface Request {
  body: string;
  ticket: Ticket;
  quotedMsg?: Message;
  isForwarded?: boolean;
  // Presente só quando a mensagem vem de um node "choice" do Flow Builder.
  // `body` já inclui o texto numerado (fallback pra quem não vê botões);
  // aqui montamos, na melhor tentativa, botões/lista reais do WhatsApp.
  choiceOptions?: ChoiceOption[];
}

/**
 * WhatsApp multi-device moderno costuma ignorar silenciosamente
 * buttonsMessage/listMessage "crus" enviados por sessões não-oficiais — não
 * há confirmação de entrega nem erro, a mensagem simplesmente não aparece
 * pro contato. Por isso `body` SEMPRE carrega a lista numerada por extenso
 * (já formatada antes de chegar aqui): se os botões não renderizarem, o
 * cliente ainda consegue responder digitando o número.
 */
/**
 * `buttons`/`sections` (mensagens interativas) não fazem parte do union
 * type `AnyMessageContent` do Baileys instalado aqui — só existem no
 * protocolo de fato. O cast é intencional: é a mesma forma que o próprio
 * Baileys serializa por baixo dos panos para esses campos "legados".
 */
const buildChoiceContent = (
  formattedBody: string,
  choiceOptions: ChoiceOption[]
): AnyMessageContent => {
  if (choiceOptions.length <= 3) {
    return {
      text: formattedBody,
      buttons: choiceOptions.map(opt => ({
        buttonId: opt.id,
        buttonText: { displayText: opt.label },
        type: 1
      })),
      headerType: 1
    } as unknown as AnyMessageContent;
  }

  return {
    text: formattedBody,
    buttonText: "Escolher",
    sections: [
      {
        title: "Opções",
        rows: choiceOptions.map(opt => ({
          title: opt.label,
          rowId: opt.id
        }))
      }
    ]
  } as unknown as AnyMessageContent;
};

const SendWhatsAppMessage = async ({
  body,
  ticket,
  quotedMsg,
  isForwarded = false,
  choiceOptions
}: Request): Promise<any> => {
  const formattedBody = formatBody(body, ticket.contact);

  // Conexões da Cloud API oficial (meta_cloud) também passam por aqui: a
  // sessão delas é a ponte de MetaSocketAdapter, que traduz o conteúdo para
  // a Graph API e ecoa a mensagem enviada para o listener gravá-la no banco
  // (o atalho direto pelo ChannelProvider não gravava nada — a mensagem do
  // atendente sumia do chat).
  let options = {};
  const wbot = await GetTicketWbotWithRetry(ticket);
  const number = contactJid(ticket.contact, ticket.isGroup);

  if (quotedMsg) {
    const chatMessages = await Message.findOne({
      where: {
        id: quotedMsg.id
      }
    });

    if (chatMessages) {
      const msgFound = JSON.parse(chatMessages.dataJson);

      options = {
        quoted: {
          key: msgFound.key,
          message: {
            extendedTextMessage: msgFound.message.extendedTextMessage
          }
        }
      };
    }
  }

  const content: AnyMessageContent =
    choiceOptions && choiceOptions.length > 0
      ? buildChoiceContent(formattedBody, choiceOptions)
      : {
          text: formattedBody,
          contextInfo: { forwardingScore: isForwarded ? 2 : 0, isForwarded: isForwarded ? true : false }
        };

  try {
    map_msg.set(ticket.contact.number, { lastSystemMsg: body });
    const sentMessage = await wbot.sendMessage(number, content, {
      ...options
    });
    await ticket.update({ lastMessage: formattedBody });
    await PersistSentMessage(wbot, sentMessage, ticket, false);
    return sentMessage;
  } catch (err: any) {
    Sentry.captureException(err);
    // AppError não estende Error: sem isso o motivo real (ex.: erro da Graph
    // API da Meta) some e o log só mostra "ERR_SENDING_WAPP_MSG".
    logger.warn(
      `Falha ao enviar mensagem do ticket ${ticket.id} (conexão ${ticket.whatsappId}, ${number.split("@")[1]}): ${describeSendError(err)}`
    );
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

export default SendWhatsAppMessage;

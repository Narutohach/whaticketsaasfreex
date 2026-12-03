import { contactJid } from "../../helpers/ContactJid";
import formatBody from "../../helpers/Mustache";
import { ratingHasOwnScale } from "../../helpers/RatingScale";
import { queueRoom } from "../../helpers/QueueRoom";
import moment from "moment";
import { logger } from "../../utils/logger";
import CheckContactOpenTickets from "../../helpers/CheckContactOpenTickets";
import SetTicketMessagesAsRead from "../../helpers/SetTicketMessagesAsRead";
import { getIO } from "../../libs/socket";
import Ticket from "../../models/Ticket";
import Setting from "../../models/Setting";
import Queue from "../../models/Queue";
import ShowTicketService from "./ShowTicketService";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import FindOrCreateATicketTrakingService from "./FindOrCreateATicketTrakingService";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import { verifyMessage } from "../WbotServices/wbotMessageListener";
import ListSettingsServiceOne from "../SettingServices/ListSettingsServiceOne"; 
import ShowUserService from "../UserServices/ShowUserService"; 
import { isNil } from "lodash";
import Whatsapp from "../../models/Whatsapp";
import { Op } from "sequelize";
import AppError from "../../errors/AppError";


interface TicketData {
  status?: string;
  userId?: number | null;
  queueId?: number | null;
  chatbot?: boolean;
  queueOptionId?: number;
  whatsappId?: string;
  useIntegration?: boolean;
  integrationId?: number | null;
  promptId?: number | null;
  lastMessage?: string;
}

interface Request {
  ticketData: TicketData;
  ticketId: string | number;
  companyId: number;
}

interface Response {
  ticket: Ticket;
  oldStatus: string;
  oldUserId: number | undefined;
}

const UpdateTicketService = async ({
  ticketData,
  ticketId,
  companyId
}: Request): Promise<Response> => {
    let { status } = ticketData;
    let { queueId, userId, whatsappId, lastMessage = null } = ticketData;
    let chatbot: boolean | null = ticketData.chatbot || false;
    let queueOptionId: number | null = ticketData.queueOptionId || null;
    let promptId: number | null = ticketData.promptId || null;
    let useIntegration: boolean | null = ticketData.useIntegration || false;
    let integrationId: number | null = ticketData.integrationId || null;

    const io = getIO();

    const ticket = await ShowTicketService(ticketId, companyId);
    const ticketTraking = await FindOrCreateATicketTrakingService({
      ticketId,
      companyId,
      whatsappId: ticket.whatsappId
    });

    if (isNil(whatsappId)) {
      whatsappId = ticket.whatsappId?.toString();
    }

    await SetTicketMessagesAsRead(ticket);

    const oldStatus = ticket.status;
    const oldUserId = ticket.user?.id;
    const oldQueueId = ticket.queueId;

    if (oldStatus === "closed" || Number(whatsappId) !== ticket.whatsappId) {
      // let otherTicket = await Ticket.findOne({
      //   where: {
      //     contactId: ticket.contactId,
      //     status: { [Op.or]: ["open", "pending", "group"] },
      //     whatsappId
      //   }
      // });
      // if (otherTicket) {
      //     otherTicket = await ShowTicketService(otherTicket.id, companyId)

      //     await ticket.update({status: "closed"})

      //     io.to(oldStatus).emit(`company-${companyId}-ticket`, {
      //       action: "delete",
      //       ticketId: ticket.id
      //     });

      //     return { ticket: otherTicket, oldStatus, oldUserId }
      // }
      await CheckContactOpenTickets(ticket.contact.id, whatsappId);
      chatbot = null;
      queueOptionId = null;
    }

    if (status === "closed") {
      const { complationMessage, ratingMessage } = ticket.whatsappId
        ? await ShowWhatsAppService(ticket.whatsappId, companyId)
        : { complationMessage: null, ratingMessage: null };

      const settingEvaluation = await ListSettingsServiceOne({
        companyId: companyId,
        key: "userRating"
      });

  // Envia a mensagem de avaliação apenas se o ticket não estiver em status 'pendente'
  if (
    ticket.status !== "pending" &&  // Adiciona a verificação para evitar avaliação em status pendente
    !ticket.contact.isGroup &&
    !ticket.contact.disableBot &&
    settingEvaluation?.value === "enabled" &&
    // Avaliação por conexão: só sai onde a "Mensagem de avaliação" está
    // preenchida (ex.: RH com avaliação, TI sem).
    !isNil(ratingMessage) &&
    ratingMessage.trim() !== ""
  ) {
    if (ticketTraking.ratingAt == null && ticketTraking.userId !== null) {
      // Se a mensagem da conexão já traz a própria escala (ex.: "1️⃣ Péssimo"
      // ou "1 - Péssimo"), ela vai como está; senão acrescenta a escala padrão.
      const hasOwnScale = ratingHasOwnScale(ratingMessage);
      const bodyRatingMessage = hasOwnScale
        ? formatBody(ratingMessage, ticket.contact)
        : `${
            ratingMessage ? formatBody(ratingMessage, ticket.contact) + "\n\n" : ""
          }Digite de 1 a 5 para qualificar nosso atendimento:\n\n*1* - 😞 _Péssimo_\n*2* - 😕 _Ruim_\n*3* - 😐 _Neutro_\n*4* - 🙂 _Bom_\n*5* - 😊 _Ótimo_`;

      // Estado próprio enquanto espera a nota. Antes o ticket continuava
      // "open" no banco: o eco da própria mensagem de avaliação era gravado
      // como mensagem nova e o atendimento reaparecia em "Atendendo" —
      // finaliza, reabre, finaliza... A nota (ou qualquer outra mensagem do
      // cliente) é tratada no wbotMessageListener.
      await ticket.update({ status: "nps" });
      await ticketTraking.update({
        ratingAt: moment().toDate()
      });

      try {
        // ‎ = marca de mensagem automática: o eco é ignorado pelo
        // listener; gravamos aqui mesmo para ficar no histórico.
        const sentRating = await SendWhatsAppMessage({
          body: `‎${bodyRatingMessage}`,
          ticket
        });
        if (sentRating) {
          const { verifyMessage } = await import(
            "../WbotServices/wbotMessageListener"
          );
          await verifyMessage(sentRating, ticket, ticket.contact);
        }
      } catch (err) {
        logger.warn(`Não foi possível enviar mensagem de avaliação do ticket ${ticket.id}: ${err}`);
      }

      // Remove o ticket da lista de abertos
      io.to(`company-${ticket.companyId}-open`)
        .to(queueRoom(ticket.companyId, ticket.queueId, "open"))
        .to(ticketId.toString())
        .emit(`company-${ticket.companyId}-ticket`, {
          action: "delete",
          ticketId: ticket.id
        });

      return { ticket, oldStatus, oldUserId };
    }

    ticketTraking.ratingAt = moment().toDate();
    ticketTraking.rated = false;
  } else {
    // Envia apenas a mensagem de finalização se estiver configurada
    ticketTraking.finishedAt = moment().toDate();

    if (
      !ticket.contact.isGroup &&
      !ticket.contact.disableBot &&
      !isNil(complationMessage) &&
      complationMessage !== ""
    ) {
      const body = `\u200e${formatBody(complationMessage, ticket.contact)}`;
      try {
        await SendWhatsAppMessage({ body, ticket });
      } catch (err) {
        logger.warn(`N\u00e3o foi poss\u00edvel enviar mensagem de finaliza\u00e7\u00e3o do ticket ${ticket.id}: ${err}`);
      }
    }
  }

  await ticket.update({
    promptId: null,
    integrationId: null,
    useIntegration: false,
    typebotStatus: false,
    typebotSessionId: null
  });

  ticketTraking.finishedAt = moment().toDate();
  ticketTraking.whatsappId = ticket.whatsappId;
  ticketTraking.userId = ticket.userId;

}

    if (queueId !== undefined && queueId !== null) {
      ticketTraking.queuedAt = moment().toDate();
    }

    const settingsTransfTicket = await ListSettingsServiceOne({ companyId: companyId, key: "sendMsgTransfTicket" });

    if (settingsTransfTicket?.value === "enabled") {
      // Mensagem de transferencia da FILA
      if (oldQueueId !== queueId && oldUserId === userId && !isNil(oldQueueId) && !isNil(queueId)) {

        const queue = await Queue.findByPk(queueId);
        const wbot = await GetTicketWbot(ticket);
        const msgtxt = "*Mensagem automática*:\nVocê foi transferido para o departamento *" + queue?.name + "*\naguarde, já vamos te atender!";

        const queueChangedMessage = await wbot.sendMessage(
          contactJid(ticket.contact, ticket.isGroup),
          {
            text: msgtxt
          }
        );
        await verifyMessage(queueChangedMessage, ticket, ticket.contact);
      }
      else
        // Mensagem de transferencia do ATENDENTE
        if (oldUserId !== userId && oldQueueId === queueId && !isNil(oldUserId) && !isNil(userId)) {
          const wbot = await GetTicketWbot(ticket);
          const nome = await ShowUserService(ticketData.userId);
          const msgtxt = "*Mensagem automática*:\nFoi transferido para o atendente *" + nome.name + "*\naguarde, já vamos te atender!";

          const queueChangedMessage = await wbot.sendMessage(
            contactJid(ticket.contact, ticket.isGroup),
            {
              text: msgtxt
            }
          );
          await verifyMessage(queueChangedMessage, ticket, ticket.contact);
        }
        else
          // Mensagem de transferencia do ATENDENTE e da FILA
          if (oldUserId !== userId && !isNil(oldUserId) && !isNil(userId) && oldQueueId !== queueId && !isNil(oldQueueId) && !isNil(queueId)) {
            const wbot = await GetTicketWbot(ticket);
            const queue = await Queue.findByPk(queueId);
            const nome = await ShowUserService(ticketData.userId);
            const msgtxt = "*Mensagem automática*:\nVocê foi transferido para o departamento *" + queue?.name + "* e contará com a presença de *" + nome.name + "*\naguarde, já vamos te atender!";

            const queueChangedMessage = await wbot.sendMessage(
              contactJid(ticket.contact, ticket.isGroup),
              {
                text: msgtxt
              }
            );
            await verifyMessage(queueChangedMessage, ticket, ticket.contact);
          } else
            if (oldUserId !== undefined && isNil(userId) && oldQueueId !== queueId && !isNil(queueId)) {

              const queue = await Queue.findByPk(queueId);
              const wbot = await GetTicketWbot(ticket);
              const msgtxt = "*Mensagem automática*:\nVocê foi transferido para o departamento *" + queue?.name + "*\naguarde, já vamos te atender!";

              const queueChangedMessage = await wbot.sendMessage(
                contactJid(ticket.contact, ticket.isGroup),
                {
                  text: msgtxt
                }
              );
              await verifyMessage(queueChangedMessage, ticket, ticket.contact);
            }      
    }

    const whatsappIdNumber = whatsappId != null ? Number(whatsappId) : undefined;

    await ticket.update({
      status,
      queueId,
      userId,
      whatsappId: whatsappIdNumber,
      chatbot,
      queueOptionId,
      lastMessage: lastMessage !== null ? lastMessage : ticket.lastMessage
    });

    await ticket.reload();

    if (status === "pending") {
      await ticketTraking.update({
        whatsappId: whatsappIdNumber,
        queuedAt: moment().toDate(),
        startedAt: null,
        userId: null
      });
    }

    if (status === "open") {
      await ticketTraking.update({
        startedAt: moment().toDate(),
        ratingAt: null,
        rated: false,
        whatsappId: whatsappIdNumber,
        userId: ticket.userId
      });
    }

    await ticketTraking.save();

    // O "delete" vai para a sala de ONDE o ticket saiu: fila antiga e status
    // antigo. Antes usava ticket.queueId (a fila nova) e ignorava troca só de
    // fila — o card ficava "fantasma" na fila anterior.
    if (
      ticket.status !== oldStatus ||
      ticket.user?.id !== oldUserId ||
      ticket.queueId !== oldQueueId
    ) {

      io.to(`company-${companyId}-${oldStatus}`)
        .to(queueRoom(ticket.companyId, oldQueueId, oldStatus))
        .to(`user-${oldUserId}`)
        .emit(`company-${companyId}-ticket`, {
          action: "delete",
          ticketId: ticket.id
        });
    }

    io.to(`company-${companyId}-${ticket.status}`)
      .to(`company-${companyId}-notification`)
      .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
      .to(queueRoom(ticket.companyId, ticket.queueId, "notification"))
      .to(ticketId.toString())
      .to(`user-${ticket?.userId}`)
      .to(`user-${oldUserId}`)
      .emit(`company-${companyId}-ticket`, {
        action: "update",
        ticket
      });

    return { ticket, oldStatus, oldUserId };
};

export default UpdateTicketService;

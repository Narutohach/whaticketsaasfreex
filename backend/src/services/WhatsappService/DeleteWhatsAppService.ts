import { queueRoom } from "../../helpers/QueueRoom";
import { Op } from "sequelize";
import moment from "moment";
import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import TicketTraking from "../../models/TicketTraking";
import Contact from "../../models/Contact";
import AppError from "../../errors/AppError";
import { getIO } from "../../libs/socket";

const DeleteWhatsAppService = async (id: string): Promise<void> => {
  const whatsapp = await Whatsapp.findOne({
    where: { id }
  });

  if (!whatsapp) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }

  const io = getIO();

  if (whatsapp.provider === "fake") {
    // Conexão de teste: ao contrário de uma conexão real (onde só
    // encerramos os tickets abertos e preservamos o histórico), aqui o
    // pedido é apagar tudo que a simulação gerou. Contact -> Ticket ->
    // Message/FlowSession já são ON DELETE CASCADE no banco (ver migrations
    // de Tickets/Messages/FlowSessions), então destruir só os contatos
    // fake já arrasta tickets, mensagens e sessões de fluxo junto.
    await Contact.destroy({
      where: { whatsappId: whatsapp.id, isFake: true }
    });
    await whatsapp.destroy();
    return;
  }

  const openTickets = await Ticket.findAll({
    where: {
      whatsappId: whatsapp.id,
      status: { [Op.ne]: "closed" }
    }
  });

  for (const ticket of openTickets) {
    const oldStatus = ticket.status;

    await ticket.update({
      status: "closed",
      chatbot: false,
      queueOptionId: null,
      promptId: null,
      integrationId: null,
      useIntegration: false
    });

    await TicketTraking.update(
      { finishedAt: moment().toDate() },
      { where: { ticketId: ticket.id, finishedAt: null } }
    );

    io.to(`company-${ticket.companyId}-${oldStatus}`)
      .to(queueRoom(ticket.companyId, ticket.queueId, oldStatus))
      .to(`user-${ticket.userId}`)
      .to(ticket.id.toString())
      .emit(`company-${ticket.companyId}-ticket`, {
        action: "delete",
        ticketId: ticket.id
      });
  }

  await whatsapp.destroy();
};

export default DeleteWhatsAppService;

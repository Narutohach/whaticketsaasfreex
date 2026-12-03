import AppError from "../../errors/AppError";
import CheckContactOpenTickets from "../../helpers/CheckContactOpenTickets";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import Ticket from "../../models/Ticket";
import ShowContactService from "../ContactServices/ShowContactService";
import { getIO } from "../../libs/socket";
import GetDefaultWhatsAppByUser from "../../helpers/GetDefaultWhatsAppByUser";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import Whatsapp from "../../models/Whatsapp";
import Queue from "../../models/Queue";
import { getUserQueueIds } from "../../helpers/UserProfiles";
import { pickGroupQueueId } from "../../helpers/GroupQueue";
import { getAllowedWhatsappIds } from "../../helpers/WhatsappAccess";

/**
 * Fila de um atendimento aberto pelo atendente sem escolher fila: a fila da
 * conexão que o atendente atende; senão a da conexão; senão a do atendente.
 * Sem fila o atendimento some para quem não é admin.
 */
export const resolveNewTicketQueueId = async (
  whatsappId: number,
  userId: number
): Promise<number | null> => {
  const whatsapp = await Whatsapp.findByPk(whatsappId, {
    include: [{ model: Queue, as: "queues", attributes: ["id", "orderQueue"] }]
  });
  const connQueues = whatsapp?.queues || [];
  const userQueueIds = userId ? await getUserQueueIds(userId) : [];

  const shared = connQueues.filter(q => userQueueIds.includes(q.id));
  if (shared.length) return pickGroupQueueId(shared);
  if (connQueues.length) return pickGroupQueueId(connQueues);
  if (userQueueIds.length) return Math.min(...userQueueIds);
  return null;
};

interface Request {
  contactId: number;
  status: string;
  userId: number;
  companyId: number;
  queueId?: number;
  whatsappId?: string;
  /** Quem está abrindo a conversa (req.user); sem ele não há restrição. */
  requester?: { id: number | string; profile: string };
}

const CreateTicketService = async ({
  contactId,
  status,
  userId,
  queueId,
  companyId,
  whatsappId,
  requester
}: Request): Promise<Ticket> => {
  let whatsapp;
  const restricted = !!requester && requester.profile !== "admin";

  if (whatsappId !== undefined && whatsappId !== null && whatsappId !==  "") {
    whatsapp = await ShowWhatsAppService(whatsappId, companyId)
  }

  let defaultWhatsapp = await GetDefaultWhatsAppByUser(userId);

  if (whatsapp) {
    defaultWhatsapp = whatsapp;
  }

  if (restricted) {
    // Quem não é admin só abre conversa pelos números das próprias filas.
    // Conexão escolhida fora delas é recusada; sem escolha, a padrão do
    // atendente só vale se for de uma fila dele, senão a primeira permitida.
    const allowed = await getAllowedWhatsappIds(requester!.id, companyId);
    if (whatsapp) {
      if (!allowed.includes(whatsapp.id)) {
        throw new AppError("ERR_WHATSAPP_NOT_ALLOWED", 403);
      }
    } else if (!defaultWhatsapp || !allowed.includes(defaultWhatsapp.id)) {
      if (!allowed.length) {
        throw new AppError("ERR_WHATSAPP_NOT_ALLOWED", 403);
      }
      defaultWhatsapp = await ShowWhatsAppService(allowed[0], companyId);
    }
    if (queueId) {
      const myQueues = await getUserQueueIds(requester!.id);
      if (!myQueues.includes(Number(queueId))) {
        throw new AppError("ERR_NO_PERMISSION", 403);
      }
    }
  }

  if (!defaultWhatsapp)
    defaultWhatsapp = await GetDefaultWhatsApp(companyId);

  // Na conexão efetiva: um atendimento aberto na TI não impede o RH de
  // abrir conversa com a mesma pessoa pelo número do RH.
  await CheckContactOpenTickets(contactId, String(defaultWhatsapp.id));

  const { isGroup } = await ShowContactService(contactId, companyId);

  const finalQueueId =
    queueId || (await resolveNewTicketQueueId(defaultWhatsapp.id, userId));

  const [{ id }] = await Ticket.findOrCreate({
    where: {
      contactId,
      companyId,
      // Conexão efetiva (a escolhida ou a do atendente): com `whatsappId`
      // vazio a busca ignorava a conexão.
      whatsappId: defaultWhatsapp.id
    },
    defaults: {
      contactId,
      companyId,
      whatsappId: defaultWhatsapp.id,
      status,
      isGroup,
      userId
    }
  });

  await Ticket.update(
    { companyId, queueId: finalQueueId, userId, whatsappId: defaultWhatsapp.id, status: "open" },
    { where: { id } }
  );

  const ticket = await Ticket.findByPk(id, { include: ["contact", "queue"] });

  if (!ticket) {
    throw new AppError("ERR_CREATING_TICKET");
  }

  const io = getIO();

  io.to(ticket.id.toString()).emit("ticket", {
    action: "update",
    ticket
  });

  return ticket;
};

export default CreateTicketService;

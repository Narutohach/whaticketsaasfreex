import AppError from "../errors/AppError";
import Ticket from "../models/Ticket";
import { getUserQueueIds } from "./UserProfiles";

/**
 * Quem pode alterar (aceitar, transferir, finalizar) um atendimento pela API:
 * admin; o dono; ou quem atende a fila dele (atendimento sem fila aparece
 * para todos na lista, então também vale). Mesma regra da tela.
 */
export const assertTicketAccess = async (
  ticketId: number | string,
  companyId: number,
  userId: number | string,
  profile: string
): Promise<void> => {
  const ticket = await Ticket.findOne({
    where: { id: ticketId, companyId },
    attributes: ["id", "userId", "queueId"]
  });
  if (!ticket) {
    throw new AppError("ERR_NO_TICKET_FOUND", 404);
  }
  if (profile === "admin") return;
  if (ticket.userId && Number(ticket.userId) === Number(userId)) return;
  if (!ticket.queueId) return;

  const myQueues = await getUserQueueIds(userId);
  if (myQueues.includes(ticket.queueId)) return;

  throw new AppError("ERR_NO_PERMISSION", 403);
};

export default assertTicketAccess;

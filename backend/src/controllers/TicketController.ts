import { queueRoom } from "../helpers/QueueRoom";
import { Op } from "sequelize";
import { restrictQueueIds } from "../helpers/UserProfiles";
import AppError from "../errors/AppError";
import TicketTraking from "../models/TicketTraking";
import { assertTicketAccess } from "../helpers/TicketAccess";
import { getAllowedWhatsappIds, getQueueWhatsappIds } from "../helpers/WhatsappAccess";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";
import Ticket from "../models/Ticket";

import CreateTicketService from "../services/TicketServices/CreateTicketService";
import DeleteTicketService from "../services/TicketServices/DeleteTicketService";
import ListTicketsService from "../services/TicketServices/ListTicketsService";
import ShowTicketUUIDService from "../services/TicketServices/ShowTicketFromUUIDService";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import ListTicketsServiceReport from "../services/TicketServices/ListTicketsServiceReport";
import UpdateTicketService from "../services/TicketServices/UpdateTicketService";
import ListTicketsServiceKanban from "../services/TicketServices/ListTicketsServiceKanban";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
  status: string;
  date: string;
  updatedAt?: string;
  showAll: string;
  withUnreadMessages: string;
  queueIds: string;
  tags: string;
  users: string;
};

interface TicketData {
  contactId: number;
  status: string;
  queueId: number;
  userId: number;
  whatsappId: string;
  useIntegration: boolean;
  promptId: number;
  integrationId: number;
}

type IndexQueryReport = {
  searchParam: string;
  contactId: string;
  whatsappId: string;
  dateFrom: string;
  dateTo: string;
  status: string;
  //lastMessage: string;
  queueIds: string;
  tags: string;
  users: string;
  page: string;
  pageSize: string;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const {
    pageNumber,
    status,
    date,
    updatedAt,
    searchParam,
    showAll,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    withUnreadMessages
  } = req.query as IndexQuery;

  const userId = req.user.id;
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  // As filas vêm do navegador: fora o admin, ninguém lista fila que não é sua.
  queueIds = await restrictQueueIds(queueIds, userId, req.user.profile);

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  const { tickets, count, hasMore } = await ListTicketsService({
    searchParam,
    tags: tagsIds,
    users: usersIds,
    pageNumber,
    status,
    date,
    updatedAt,
    showAll,
    userId,
    queueIds,
    withUnreadMessages,
    companyId,


  });
  return res.status(200).json({ tickets, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { contactId, status, userId, queueId, whatsappId }: TicketData = req.body;
  const { companyId } = req.user;

  const ticket = await CreateTicketService({
    contactId,
    status,
    userId,
    companyId,
    queueId,
    whatsappId,
    requester: { id: req.user.id, profile: req.user.profile }
  });

  const io = getIO();
  io.to(ticket.status).emit(`company-${companyId}-ticket`, {
    action: "update",
    ticket
  });
  return res.status(200).json(ticket);
};

export const kanban = async (req: Request, res: Response): Promise<Response> => {
  const {
    pageNumber,
    status,
    date,
    updatedAt,
    searchParam,
    showAll,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    withUnreadMessages
  } = req.query as IndexQuery;


  const userId = req.user.id;
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  const { tickets, count, hasMore } = await ListTicketsServiceKanban({
    searchParam,
    tags: tagsIds,
    users: usersIds,
    pageNumber,
    status,
    date,
    updatedAt,
    showAll,
    userId,
    queueIds,
    withUnreadMessages,
    companyId

  });

  return res.status(200).json({ tickets, count, hasMore });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;

  // Mesma regra da tela e do envio: só quem enxerga o atendimento o abre.
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
  const contact = await ShowTicketService(ticketId, companyId);
  return res.status(200).json(contact);
};

export const showFromUUID = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { uuid } = req.params;

  const ticket: Ticket = await ShowTicketUUIDService(uuid, req.user.companyId);
  await assertTicketAccess(ticket.id, req.user.companyId, req.user.id, req.user.profile);

  return res.status(200).json(ticket);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const ticketData: TicketData = req.body;
  const { companyId } = req.user;

  // Fora o admin, só mexe no atendimento quem enxerga ele na tela: dono,
  // atendimento sem fila ou de uma fila do usuário. Antes bastava ser da
  // mesma empresa para transferir/finalizar qualquer atendimento pela API.
  await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);

  // Troca de conexão (transferência) por quem não é admin: só para um número
  // das filas do usuário ou um número que atenda a fila de destino.
  if (
    req.user.profile !== "admin" &&
    ticketData.whatsappId !== undefined &&
    ticketData.whatsappId !== null &&
    String(ticketData.whatsappId) !== ""
  ) {
    const current = await Ticket.findOne({
      where: { id: ticketId, companyId },
      attributes: ["id", "whatsappId", "queueId"]
    });
    if (Number(ticketData.whatsappId) !== current?.whatsappId) {
      const allowed = await getAllowedWhatsappIds(req.user.id, companyId);
      const targetQueueId = ticketData.queueId || current?.queueId;
      const queueConns = targetQueueId
        ? await getQueueWhatsappIds(targetQueueId, companyId)
        : [];
      if (![...allowed, ...queueConns].includes(Number(ticketData.whatsappId))) {
        throw new AppError("ERR_WHATSAPP_NOT_ALLOWED", 403);
      }
    }
  }

  const { ticket } = await UpdateTicketService({
    ticketData,
    ticketId,
    companyId
  });


  return res.status(200).json(ticket);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;

  await ShowTicketService(ticketId, companyId);

  const ticket = await DeleteTicketService(ticketId, companyId);

  const io = getIO();
  io.to(ticketId)
    .to(`company-${companyId}-${ticket.status}`)
    .to(`company-${companyId}-notification`)
    .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
    .to(queueRoom(ticket.companyId, ticket.queueId, "notification"))
    .emit(`company-${companyId}-ticket`, {
      action: "delete",
      ticketId: +ticketId
    });

  return res.status(200).json({ message: "ticket deleted" });
};


export const report = async (req: Request, res: Response): Promise<Response> => {
  const {
    searchParam,
    contactId,
    whatsappId: whatsappIdsStringified,
    dateFrom,
    dateTo,
    status: statusStringified,
	//lastMessage,
    queueIds: queueIdsStringified,
    tags: tagIdsStringified,
    users: userIdsStringified,
    page: pageNumber,
    pageSize
  } = req.query as IndexQueryReport;

  const userId = req.user.id;
  const { companyId } = req.user;

  let queueIds: number[] = [];
  let whatsappIds: string[] = [];
  let tagsIds: number[] = [];
  let usersIds: number[] = [];
  let statusIds: string[] = [];


  if (statusStringified) {
    statusIds = JSON.parse(statusStringified);
  }

  if (whatsappIdsStringified) {
    whatsappIds = JSON.parse(whatsappIdsStringified);
  }

  if (queueIdsStringified) {
    queueIds = JSON.parse(queueIdsStringified);
  }

  if (tagIdsStringified) {
    tagsIds = JSON.parse(tagIdsStringified);
  }

  if (userIdsStringified) {
    usersIds = JSON.parse(userIdsStringified);
  }

  const { tickets, totalTickets } = await ListTicketsServiceReport(
    companyId,
    {
      searchParam,
      queueIds,
      tags: tagsIds,
      users: usersIds,
      status: statusIds,
      dateFrom,
      dateTo,
      userId,
      contactId,
      whatsappId: whatsappIds
    },
    +pageNumber,
    +pageSize
  );

  return res.status(200).json({ tickets, totalTickets });
};

export const closeAll = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { status }: TicketData = req.body;

  // Só fecha em massa o que está em andamento ou aguardando.
  if (!["open", "pending"].includes(`${status}`)) {
    throw new AppError("ERR_INVALID_STATUS", 400);
  }

  // Respeita as filas selecionadas na tela (antes eram ignoradas e o
  // botão fechava as de todas as filas).
  const { selectedQueueIds } = req.body as { selectedQueueIds?: number[] };
  const where: any = { companyId, status };
  if (Array.isArray(selectedQueueIds) && selectedQueueIds.length) {
    where[Op.or] = [
      { queueId: selectedQueueIds.map(Number) },
      { queueId: null }
    ];
  }

  const tickets = await Ticket.findAll({
    where,
    order: [["updatedAt", "DESC"]]
  });

  // Sequencial e aguardado (antes era forEach async: a resposta voltava
  // antes de terminar e os erros sumiam) e registrando o encerramento.
  for (const ticket of tickets) {
    const oldStatus = ticket.status;
    await ticket.update({
      status: "closed",
      useIntegration: false,
      promptId: null,
      integrationId: null,
      unreadMessages: 0
    });
    await TicketTraking.update(
      { finishedAt: new Date() },
      { where: { ticketId: ticket.id, finishedAt: null } }
    );

    getIO()
      .to(`${ticket.id}`)
      .to(`company-${companyId}-${oldStatus}`)
      .to(`company-${companyId}-notification`)
      .to(queueRoom(ticket.companyId, ticket.queueId, oldStatus))
      .to(queueRoom(ticket.companyId, ticket.queueId, "notification"))
      .emit(`company-${companyId}-ticket`, {
        action: "delete",
        ticketId: ticket.id
      });
  }

  return res.status(200).json({ closed: tickets.length });
};


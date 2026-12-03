import fs from "fs";
import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { assertTicketAccess } from "../helpers/TicketAccess";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import {
  importExportedChat,
  previewExportedChat
} from "../services/ImportServices/ImportExportedChatService";

const cleanup = (req: Request) => {
  if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => undefined);
};

/** Lê o arquivo exportado e devolve os nomes encontrados, sem gravar nada. */
export const preview = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;
  try {
    if (!req.file) throw new AppError("ERR_IMPORT_INVALID_FILE", 400);
    await ShowTicketService(ticketId, companyId);
    await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
    const result = await previewExportedChat(req.file.path, req.file.originalname);
    return res.json(result);
  } finally {
    cleanup(req);
  }
};

/** Importa as mensagens do arquivo para dentro do atendimento. */
export const store = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const { companyId } = req.user;
  const { ownerAuthor } = req.body;
  try {
    if (!req.file) throw new AppError("ERR_IMPORT_INVALID_FILE", 400);
    if (!ownerAuthor || typeof ownerAuthor !== "string") {
      throw new AppError("ERR_IMPORT_OWNER_REQUIRED", 400);
    }
    const ticket = await ShowTicketService(ticketId, companyId);
    await assertTicketAccess(ticketId, companyId, req.user.id, req.user.profile);
    const result = await importExportedChat({
      ticket,
      filePath: req.file.path,
      originalName: req.file.originalname,
      ownerAuthor
    });
    return res.json(result);
  } finally {
    cleanup(req);
  }
};

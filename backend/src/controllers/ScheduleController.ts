import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import { resolveInsideFolder } from "../helpers/UploadSecurity";
import AppError from "../errors/AppError";
import { assertWhatsappAllowed, getAllowedWhatsappIds } from "../helpers/WhatsappAccess";

import CreateService from "../services/ScheduleServices/CreateService";
import ListService from "../services/ScheduleServices/ListService";
import UpdateService from "../services/ScheduleServices/UpdateService";
import ShowService from "../services/ScheduleServices/ShowService";
import DeleteService from "../services/ScheduleServices/DeleteService";
import Schedule from "../models/Schedule";
import path from "path";
import fs from "fs";
import { head } from "lodash";

/**
 * Quem não é admin agenda só pelos números das próprias filas. Sem conexão
 * escolhida ("escolher na hora"), o envio poderia cair no número de outra
 * fila, então fixa a primeira conexão permitida.
 */
const restrictScheduleWhatsapp = async (
  whatsappId: number | string | null | undefined,
  req: Request
): Promise<number | string | null | undefined> => {
  if (req.user.profile === "admin") return whatsappId;
  const { companyId } = req.user;
  if (whatsappId === undefined || whatsappId === null || whatsappId === "") {
    const allowed = await getAllowedWhatsappIds(req.user.id, companyId);
    if (!allowed.length) throw new AppError("ERR_WHATSAPP_NOT_ALLOWED", 403);
    return allowed[0];
  }
  await assertWhatsappAllowed(whatsappId, {
    id: req.user.id,
    profile: req.user.profile,
    companyId
  });
  return whatsappId;
};

type IndexQuery = {
  searchParam?: string;
  contactId?: number | string;
  userId?: number | string;
  pageNumber?: string | number;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { contactId, userId, pageNumber, searchParam } = req.query as IndexQuery;
  const { companyId } = req.user;

  const { schedules, count, hasMore } = await ListService({
    searchParam,
    contactId,
    userId,
    pageNumber,
    companyId
  });

  return res.json({ schedules, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const {
    body,
    sendAt,
    contactId,
    userId,
    whatsappId
  } = req.body;
  const { companyId } = req.user;

  const schedule = await CreateService({
    body,
    sendAt,
    contactId,
    companyId,
    userId,
    whatsappId: await restrictScheduleWhatsapp(whatsappId, req)
  });

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("schedule", {
    action: "create",
    schedule
  });
  io.to(`company-${companyId}-mainchannel`).emit(`company${companyId}-schedule`, {
    action: "create",
    schedule
  });

  return res.status(200).json(schedule);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { scheduleId } = req.params;
  const { companyId } = req.user;

  const schedule = await ShowService(scheduleId, companyId);

  return res.status(200).json(schedule);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { scheduleId } = req.params;
  const scheduleData = req.body;
  const { companyId } = req.user;

  if (req.user.profile !== "admin") {
    const current = await ShowService(scheduleId, companyId);
    scheduleData.whatsappId = await restrictScheduleWhatsapp(
      scheduleData.whatsappId !== undefined
        ? scheduleData.whatsappId
        : current?.whatsappId,
      req
    );
  }

  const schedule = await UpdateService({ scheduleData, id: scheduleId, companyId });

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("schedule", {
    action: "update",
    schedule
  });
  io.to(`company-${companyId}-mainchannel`).emit(`company${companyId}-schedule`, {
    action: "update",
    schedule
  });

  return res.status(200).json(schedule);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { scheduleId } = req.params;
  const { companyId } = req.user;

  await DeleteService(scheduleId, companyId);

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit("schedule", {
    action: "delete",
    scheduleId
  });
  io.to(`company-${companyId}-mainchannel`).emit(`company${companyId}-schedule`, {
    action: "delete",
    scheduleId
  });

  return res.status(200).json({ message: "Schedule deleted" });
};

export const mediaUpload = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id } = req.params;
  const { companyId } = req.user;
  const files = req.files as Express.Multer.File[];
  const file = head(files);

  if (!file) {
    throw new AppError("ERR_NO_FILE", 400);
  }

  // ShowService confere a empresa: antes, qualquer usuário logado trocava o
  // anexo de agendamentos de outra empresa só pelo id.
  const schedule = await ShowService(id, companyId);
  schedule.mediaPath = file.filename;
  schedule.mediaName = file.originalname;
  await schedule.save();

  return res.send({ mensagem: "Arquivo Anexado" });
};

export const deleteMedia = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id } = req.params;
  const { companyId } = req.user;

  const schedule = await ShowService(id, companyId);

  if (schedule.mediaPath) {
    // O upload grava em public/company<id>/ — antes a exclusão procurava em
    // public/ e o arquivo nunca era apagado.
    try {
      const filePath = resolveInsideFolder(
        path.resolve("public"),
        `company${companyId}`,
        schedule.mediaPath
      );
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (err) {
      // Caminho inválido: só desvincula, não apaga nada fora da pasta.
    }
  }

  schedule.mediaPath = null;
  schedule.mediaName = null;
  await schedule.save();

  return res.send({ mensagem: "Arquivo Excluído" });
};
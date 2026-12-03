import { assertScheduleOwnership } from "./AssertScheduleOwnership";
import * as Yup from "yup";

import AppError from "../../errors/AppError";
import Schedule from "../../models/Schedule";
import Contact from "../../models/Contact";
import User from "../../models/User";
import ShowService from "./ShowService";
import Whatsapp from "../../models/Whatsapp";
import { assertScheduleWhatsapp } from "./ResolveScheduleWhatsapp";

interface ScheduleData {
  id?: number;
  body?: string;
  sendAt?: string;
  sentAt?: string;
  contactId?: number;
  companyId?: number;
  ticketId?: number;
  userId?: number;
  whatsappId?: number | string | null;
}

interface Request {
  scheduleData: ScheduleData;
  id: string | number;
  companyId: number;
}

const UpdateUserService = async ({
  scheduleData,
  id,
  companyId
}: Request): Promise<Schedule | undefined> => {
  const schedule = await ShowService(id, companyId);

  if (schedule?.companyId !== companyId) {
    throw new AppError("Não é possível alterar registros de outra empresa");
  }

  if (schedule.status === "ENVIADA" || schedule.sentAt != null) {
    throw new AppError("Não é possível editar um agendamento que já foi cumprido.");
  }

  const schema = Yup.object().shape({
    body: Yup.string().min(5)
  });

  const {
    body,
    sendAt,
    contactId,
    ticketId,
    userId,
    whatsappId
  } = scheduleData;

  try {
    await schema.validate({ body });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  if (sendAt && Number.isNaN(new Date(sendAt).getTime())) {
    throw new AppError("ERR_SCHEDULE_INVALID_DATE");
  }

  await assertScheduleOwnership(companyId, contactId, userId);

  const scheduleWhatsappId =
    whatsappId === undefined
      ? schedule.whatsappId
      : await assertScheduleWhatsapp(whatsappId, companyId);

  await schedule.update({
    whatsappId: scheduleWhatsappId,
    body,
    sendAt: sendAt ? new Date(sendAt) : schedule.sendAt,
    status: "PENDENTE",
    sentAt: null,
    contactId: contactId != null ? Number(contactId) : schedule.contactId,
    ticketId,
    userId,
  });

  await schedule.reload({
    include: [
      { model: Contact, as: "contact", attributes: ["id", "name", "number"] },
      { model: User, as: "user", attributes: ["id", "name"] },
      { model: Whatsapp, as: "whatsapp", attributes: ["id", "name"] }
    ]
  });
  return schedule;
};

export default UpdateUserService;

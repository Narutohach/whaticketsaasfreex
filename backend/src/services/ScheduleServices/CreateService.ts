import { assertScheduleOwnership } from "./AssertScheduleOwnership";
import * as Yup from "yup";

import AppError from "../../errors/AppError";
import Schedule from "../../models/Schedule";
import Contact from "../../models/Contact";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { assertScheduleWhatsapp } from "./ResolveScheduleWhatsapp";

interface Request {
  body: string;
  sendAt: string;
  contactId: number | string;
  companyId: number | string;
  userId?: number | string;
  whatsappId?: number | string | null;
}

const CreateService = async ({
  body,
  sendAt,
  contactId,
  companyId,
  userId,
  whatsappId
}: Request): Promise<Schedule> => {
  const schema = Yup.object().shape({
    body: Yup.string().required().min(5),
    sendAt: Yup.string().required()
  });

  try {
    await schema.validate({ body, sendAt });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  if (Number.isNaN(new Date(sendAt).getTime())) {
    throw new AppError("ERR_SCHEDULE_INVALID_DATE");
  }

  await assertScheduleOwnership(companyId, contactId, userId);

  const scheduleWhatsappId = await assertScheduleWhatsapp(whatsappId, companyId);

  const schedule = await Schedule.create(
    {
      body,
      sendAt: new Date(sendAt),
      contactId: Number(contactId),
      companyId: Number(companyId),
      userId: userId != null ? Number(userId) : undefined,
      status: "PENDENTE",
      whatsappId: scheduleWhatsappId
    }
  );

  await schedule.reload({
    include: [
      { model: Contact, as: "contact", attributes: ["id", "name", "number"] },
      { model: User, as: "user", attributes: ["id", "name"] },
      { model: Whatsapp, as: "whatsapp", attributes: ["id", "name"] }
    ]
  });

  return schedule;
};

export default CreateService;

import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import User from "../../models/User";

/**
 * Contato e responsável do agendamento precisam ser da mesma empresa — antes
 * qualquer id era aceito (dava para agendar mensagem para contato de outra
 * empresa).
 */
export const assertScheduleOwnership = async (
  companyId: number | string,
  contactId?: number | string | null,
  userId?: number | string | null
): Promise<void> => {
  if (contactId !== undefined && contactId !== null && contactId !== "") {
    const contact = await Contact.findOne({
      where: { id: Number(contactId), companyId: Number(companyId) },
      attributes: ["id"]
    });
    if (!contact) throw new AppError("ERR_SCHEDULE_INVALID_CONTACT");
  }
  if (userId !== undefined && userId !== null && userId !== "") {
    const user = await User.findOne({
      where: { id: Number(userId), companyId: Number(companyId) },
      attributes: ["id"]
    });
    if (!user) throw new AppError("ERR_SCHEDULE_INVALID_USER");
  }
};

export default assertScheduleOwnership;

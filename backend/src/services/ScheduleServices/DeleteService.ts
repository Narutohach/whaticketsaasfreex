import Schedule from "../../models/Schedule";
import AppError from "../../errors/AppError";

const DeleteService = async (id: string | number, companyId: number): Promise<void> => {
  const schedule = await Schedule.findOne({
    where: { id, companyId }
  });

  if (!schedule) {
    throw new AppError("ERR_NO_SCHEDULE_FOUND", 404);
  }

  if (schedule.status === "ENVIADA" || schedule.sentAt != null) {
    throw new AppError("Não é possível excluir um agendamento que já foi cumprido.");
  }

  await schedule.destroy();
};

export default DeleteService;

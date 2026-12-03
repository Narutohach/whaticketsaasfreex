import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";

const FAKE = "fake";

/**
 * Valida a conexão escolhida no agendamento: precisa ser da mesma empresa.
 * Vazio/null = "escolher na hora do envio".
 */
export const assertScheduleWhatsapp = async (
  whatsappId: number | string | null | undefined,
  companyId: number | string
): Promise<number | null> => {
  if (whatsappId === undefined || whatsappId === null || whatsappId === "") {
    return null;
  }
  const whatsapp = await Whatsapp.findOne({
    where: { id: Number(whatsappId), companyId: Number(companyId) },
    attributes: ["id"]
  });
  if (!whatsapp) {
    throw new AppError("ERR_SCHEDULE_INVALID_CONNECTION");
  }
  return whatsapp.id;
};

/**
 * Decide por qual conexão o agendamento sai.
 *
 * 1. Conexão escolhida no agendamento — se estiver desconectada, falha (vira
 *    ERRO) em vez de mandar silenciosamente por outro número.
 * 2. Sem escolha (agendamentos antigos): a conexão do último atendimento do
 *    contato, se estiver conectada; senão a padrão conectada; senão qualquer
 *    conectada.
 *
 * A conexão de simulação (fake) nunca é usada para contato real: ela só
 * "ecoa" a mensagem dentro do sistema, marcando ENVIADA sem nada chegar ao
 * cliente — era exatamente o que acontecia quando ela era a padrão.
 */
export const resolveScheduleWhatsapp = async (schedule: {
  companyId: number;
  whatsappId?: number | null;
  contact: Contact;
}): Promise<Whatsapp> => {
  const { companyId, contact } = schedule;

  if (schedule.whatsappId) {
    const chosen = await Whatsapp.findOne({
      where: { id: schedule.whatsappId, companyId }
    });
    if (!chosen) {
      throw new AppError("ERR_SCHEDULE_INVALID_CONNECTION");
    }
    if (chosen.status !== "CONNECTED") {
      throw new AppError("ERR_SCHEDULE_CONNECTION_OFFLINE");
    }
    return chosen;
  }

  const usable = (w?: Whatsapp | null): w is Whatsapp =>
    !!w &&
    w.status === "CONNECTED" &&
    (contact?.isFake ? w.provider === FAKE : w.provider !== FAKE);

  const lastTicket = await Ticket.findOne({
    where: { contactId: contact.id, companyId, whatsappId: { [Op.ne]: null } },
    order: [["updatedAt", "DESC"]],
    include: [{ model: Whatsapp, as: "whatsapp" }]
  });
  if (usable(lastTicket?.whatsapp)) {
    return lastTicket!.whatsapp;
  }

  const connected = await Whatsapp.findAll({
    where: { companyId, status: "CONNECTED" },
    order: [["isDefault", "DESC"], ["id", "ASC"]]
  });
  const fallback = connected.find(usable);
  if (!fallback) {
    throw new AppError("ERR_SCHEDULE_NO_CONNECTION");
  }
  return fallback;
};

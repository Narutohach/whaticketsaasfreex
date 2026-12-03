import AppError from "../errors/AppError";
import Queue from "../models/Queue";
import Whatsapp from "../models/Whatsapp";
import { getUserQueueIds } from "./UserProfiles";

/**
 * Por quais conexões (números) o usuário pode iniciar conversa e enviar
 * mensagem: admin, qualquer uma da empresa; os demais perfis (supervisor e
 * user), só as conexões ligadas a alguma fila do usuário. Ex.: quem está só
 * na fila RH envia só pelo número do RH, nunca pelo número da TI.
 *
 * Conexão sem fila não entra para quem não é admin.
 */
export const getAllowedWhatsappIds = async (
  userId: number | string,
  companyId: number | string
): Promise<number[]> => {
  const queueIds = await getUserQueueIds(userId);
  if (!queueIds.length) return [];

  const whatsapps = await Whatsapp.findAll({
    where: { companyId: Number(companyId) },
    attributes: ["id"],
    include: [
      {
        model: Queue,
        as: "queues",
        attributes: [],
        where: { id: queueIds },
        required: true
      }
    ],
    order: [["id", "ASC"]]
  });

  return whatsapps.map(w => w.id);
};

/** Conexões que atendem uma fila (usado na transferência). */
export const getQueueWhatsappIds = async (
  queueId: number | string,
  companyId: number | string
): Promise<number[]> => {
  const whatsapps = await Whatsapp.findAll({
    where: { companyId: Number(companyId) },
    attributes: ["id"],
    include: [
      {
        model: Queue,
        as: "queues",
        attributes: [],
        where: { id: Number(queueId) },
        required: true
      }
    ]
  });
  return whatsapps.map(w => w.id);
};

export const isWhatsappAllowed = async (
  whatsappId: number | string | null | undefined,
  user: { id: number | string; profile: string; companyId: number | string }
): Promise<boolean> => {
  if (user.profile === "admin") return true;
  if (whatsappId === undefined || whatsappId === null || whatsappId === "") {
    return false;
  }
  const allowed = await getAllowedWhatsappIds(user.id, user.companyId);
  return allowed.includes(Number(whatsappId));
};

/** Barra quem não é admin de usar conexão fora das suas filas. */
export const assertWhatsappAllowed = async (
  whatsappId: number | string | null | undefined,
  user: { id: number | string; profile: string; companyId: number | string }
): Promise<void> => {
  if (!(await isWhatsappAllowed(whatsappId, user))) {
    throw new AppError("ERR_WHATSAPP_NOT_ALLOWED", 403);
  }
};

export default assertWhatsappAllowed;

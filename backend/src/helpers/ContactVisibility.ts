import { Op, WhereOptions } from "sequelize";
import Whatsapp from "../models/Whatsapp";
import Queue from "../models/Queue";
import { getUserQueueIds } from "./UserProfiles";

export const CONTACTS_VISIBILITY = ["company", "queues"] as const;

/**
 * Conexões cujos contatos este usuário NÃO pode ver: as marcadas como
 * "só as filas desta conexão" (contactsVisibility = "queues") em que ele
 * não atende nenhuma fila. Admin vê tudo.
 */
export const hiddenContactWhatsappIds = async (
  userId: number | string,
  profile: string,
  companyId: number
): Promise<number[]> => {
  if (profile === "admin") return [];

  const restricted = await Whatsapp.findAll({
    where: { companyId, contactsVisibility: "queues" },
    attributes: ["id"],
    include: [{ model: Queue, as: "queues", attributes: ["id"] }]
  });
  if (!restricted.length) return [];

  const myQueues = await getUserQueueIds(userId);
  return restricted
    .filter(w => !(w.queues || []).some(q => myQueues.includes(q.id)))
    .map(w => w.id);
};

/**
 * Condição para somar ao `where` da busca de contatos. Contatos sem conexão
 * (cadastrados à mão) continuam visíveis para todos.
 */
export const contactVisibilityWhere = (hidden: number[]): WhereOptions =>
  hidden.length
    ? {
        [Op.or]: [
          { whatsappId: null },
          { whatsappId: { [Op.notIn]: hidden } }
        ]
      }
    : {};

import User from "../models/User";
import Queue from "../models/Queue";

/**
 * Perfis de usuário dentro de uma empresa.
 *
 * - admin: tudo da empresa (todas as filas, conexões, configurações).
 * - supervisor: gerencia só as próprias filas — vê os atendimentos de todos
 *   os colegas dessas filas (inclusive em andamento, finalizados e grupos),
 *   espia conversas e transfere atendimentos de quem faltou. Não mexe em
 *   conexões, configurações, usuários nem financeiro.
 * - user: atende o que é dele e o que está aguardando nas filas dele.
 */
export const USER_PROFILES = ["admin", "supervisor", "user"] as const;
export type UserProfile = typeof USER_PROFILES[number];

export const isSupervisor = (profile?: string): boolean =>
  profile === "supervisor";

/** IDs das filas do usuário (lidos do banco, nunca do cliente). */
export const getUserQueueIds = async (userId: number | string): Promise<number[]> => {
  const user = await User.findByPk(userId, {
    attributes: ["id"],
    include: [{ model: Queue, as: "queues", attributes: ["id"] }]
  });
  return (user?.queues || []).map(q => q.id);
};

/**
 * Filas que o usuário pode consultar na listagem de atendimentos: admin
 * consulta o que pedir; os demais só as próprias filas, mesmo que o
 * navegador peça outras.
 */
export const restrictQueueIds = async (
  requested: number[],
  userId: number | string,
  profile: string
): Promise<number[]> => {
  if (profile === "admin") return requested;
  const allowed = await getUserQueueIds(userId);
  return requested.filter(id => allowed.includes(Number(id)));
};

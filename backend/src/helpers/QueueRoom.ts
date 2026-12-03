/**
 * Nome da sala do Socket.IO para tickets de uma fila.
 *
 * IDs de fila são globais, então `queue-<id>-*` já é exclusivo de uma
 * empresa. Mas ticket sem fila caía em `queue-null-*`, sala COMPARTILHADA por
 * todas as empresas — atendentes com "ver todos os tickets" de uma empresa
 * recebiam tickets/contatos das outras. Sem fila, a sala leva o companyId.
 */
export const queueRoom = (
  companyId: number | string,
  queueId: number | string | null | undefined,
  suffix: string
): string =>
  queueId === null || queueId === undefined || queueId === ""
    ? `company-${companyId}-queue-null-${suffix}`
    : `queue-${queueId}-${suffix}`;

export default queueRoom;

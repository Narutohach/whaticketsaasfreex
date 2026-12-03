/**
 * Fila em que entram os atendimentos de grupo de uma conexão: a primeira
 * pela ordem configurada (orderQueue), desempatando pelo id.
 *
 * Grupos não passam pelo menu de filas, e atendimento sem fila aparece para
 * todo mundo — inclusive para quem atende outras conexões.
 */
export const pickGroupQueueId = (
  queues: Array<{ id: number; orderQueue?: number | null }>
): number =>
  [...queues].sort(
    (a, b) => (a.orderQueue ?? 0) - (b.orderQueue ?? 0) || a.id - b.id
  )[0].id;

export default pickGroupQueueId;

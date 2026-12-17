// Mensagem que nunca descriptografa derruba a conexão em ciclo.
//
// Baileys 6.7.24, quando não consegue descriptografar uma mensagem
// (Invalid PreKey ID, Bad MAC, No matching sessions), pede reenvio até
// maxMsgRetryCount (5) vezes e depois desiste em silêncio, sem mandar `ack`
// do nó ao servidor. O servidor do WhatsApp mantém a mensagem pendente,
// derruba o stream com stream:error <ack id=.../> e a reentrega a cada
// reconexão. Visto em produção de 2026-12-10 a 2026-12-17 (Daniel TI): uma
// mensagem enviada pelo próprio celular (fromMe, contato @lid) derrubou a
// conexão 114 vezes, uma a cada ~50 min.
//
// Este guarda conta as falhas por mensagem (sobrevive às reconexões, pois fica
// por conexão e não por socket) e, ao passar do limite, devolve o nó para quem
// chama responder ao servidor com ack de erro — a mensagem é descartada lá e
// para de voltar. Perde-se a cópia dessa mensagem no painel, que de todo modo
// nunca seria lida.

export const UNDECRYPTABLE_FAILURE_LIMIT = 6;
const MAX_TRACKED = 500;

export interface FailureResult<N> {
  count: number;
  /** Nó a ser respondido com ack de erro; só vem quando passou do limite. */
  nodeToNack?: N;
}

export class UndecryptableMessageGuard<N = unknown> {
  private nodes = new Map<string, N>();

  private failures = new Map<string, number>();

  constructor(
    private readonly limit = UNDECRYPTABLE_FAILURE_LIMIT,
    private readonly maxTracked = MAX_TRACKED
  ) {}

  /** Guarda o nó recebido mais recente de cada mensagem (precisa dele para o ack). */
  rememberNode(id: string | undefined, node: N): void {
    if (!id) return;
    this.nodes.delete(id);
    this.nodes.set(id, node);
    this.trim(this.nodes);
  }

  recordFailure(id: string | undefined): FailureResult<N> {
    if (!id) return { count: 0 };
    const count = (this.failures.get(id) ?? 0) + 1;
    this.failures.delete(id);
    this.failures.set(id, count);
    this.trim(this.failures);

    if (count < this.limit) return { count };
    const nodeToNack = this.nodes.get(id);
    if (!nodeToNack) return { count };
    this.failures.delete(id);
    this.nodes.delete(id);
    return { count, nodeToNack };
  }

  /** A mensagem descriptografou: esquece o histórico de falhas. */
  recordSuccess(id: string | undefined): void {
    if (!id) return;
    this.failures.delete(id);
    this.nodes.delete(id);
  }

  failureCount(id: string): number {
    return this.failures.get(id) ?? 0;
  }

  private trim(map: Map<string, unknown>): void {
    while (map.size > this.maxTracked) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
}

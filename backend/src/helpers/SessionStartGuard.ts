// Garante no máximo UM socket Baileys por conexão.
//
// Sem isso, dois "Iniciar sessão" próximos (clique duplo em "Tentar novamente",
// ou o clique coincidindo com uma reconexão automática) abriam dois sockets do
// mesmo número. O WhatsApp derruba um quando o outro conecta
// (stream:error conflict type="replaced"), o derrubado reconecta e derruba o
// outro, e o laço nunca termina — cada "open" zera o contador de tentativas.
// Visto em produção em 2026-12-07 (Daniel TI, ~1 queda a cada 3 s).
//
// Ciclo: claim() reserva a conexão de forma síncrona, antes de qualquer await
// (entre o clique e o makeWASocket há consultas ao banco e à rede). Quando o
// socket é criado, attach() troca a reserva pelo socket vivo. Quando esse
// socket fecha, detach() libera. Um socket que fecha sem ser o atual é
// "antigo" e não deve disparar reconexão nem mexer na sessão registrada.

export interface GuardedSocket {
  ws?: { isClosed?: boolean } | null;
}

export class SessionStartGuard<S extends GuardedSocket = GuardedSocket> {
  private starting = new Set<number>();

  private live = new Map<number, S>();

  /** Reserva o início da sessão. false = já existe uma iniciando ou viva. */
  claim(id: number): boolean {
    if (this.starting.has(id)) return false;
    const current = this.live.get(id);
    if (current && !current.ws?.isClosed) return false;
    if (current) this.live.delete(id);
    this.starting.add(id);
    return true;
  }

  /** Desfaz a reserva quando o início falha antes de criar o socket. */
  release(id: number): void {
    this.starting.delete(id);
  }

  /** O socket foi criado: passa a ser o socket vivo da conexão. */
  attach(id: number, socket: S): void {
    this.starting.delete(id);
    this.live.set(id, socket);
  }

  /** true se este socket é o atual da conexão. */
  isCurrent(id: number, socket: S): boolean {
    return this.live.get(id) === socket;
  }

  /**
   * Remove o socket atual. Com `socket`, só remove se ele ainda for o atual
   * (um socket antigo fechando não pode apagar o novo).
   */
  detach(id: number, socket?: S): boolean {
    if (socket !== undefined && this.live.get(id) !== socket) return false;
    return this.live.delete(id);
  }

  /** Socket vivo da conexão, se houver. */
  get(id: number): S | undefined {
    return this.live.get(id);
  }
}

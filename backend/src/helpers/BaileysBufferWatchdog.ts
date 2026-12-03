/**
 * Baileys 6.7.2x: `ev.createBufferedFunction` liga o buffer de eventos e não o
 * esvazia mais ("flushing is now controlled centrally by the state machine").
 * Quem esvazia é o processamento do PRÓXIMO pacote que chega do WhatsApp.
 *
 * Efeito prático: o eco da mensagem que o próprio sistema envia
 * (`sendMessage` → `upsertMessage`, que é uma função "buffered") fica preso no
 * buffer até chegar qualquer outra coisa naquela conexão. Em conversa
 * movimentada o atraso é de 1–2 s; em conversa parada a mensagem do atendente
 * (texto, áudio, mídia, agendamento, bot) não é gravada nem aparece no chat
 * por minutos.
 *
 * Este vigia esvazia o buffer quando ele fica ligado além de `stallMs`, mas só
 * depois que a sincronização inicial terminou (aí o buffer é intencional — o
 * próprio Baileys força o flush em 20 s se o histórico não chegar).
 */

export interface BufferingEmitter {
  isBuffering(): boolean;
  flush(): boolean;
}

export interface BufferWatchdogOptions {
  stallMs?: number;
  tickMs?: number;
  graceMs?: number;
  isAlive?: () => boolean;
  now?: () => number;
}

export interface BufferWatchdog {
  /** Chamar quando a conexão recebe as notificações pendentes (fim do offline). */
  markReady(): void;
  /** Uma verificação; exposta para teste. */
  tick(): void;
  stop(): void;
}

export const startBaileysBufferWatchdog = (
  ev: BufferingEmitter,
  {
    stallMs = 300,
    tickMs = 150,
    graceMs = 30_000,
    isAlive = () => true,
    now = Date.now
  }: BufferWatchdogOptions = {}
): BufferWatchdog => {
  let activeAfter: number | null = null;
  let bufferingSince = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const tick = () => {
    if (!isAlive()) {
      stop();
      return;
    }
    if (!ev.isBuffering()) {
      bufferingSince = 0;
      return;
    }
    const t = now();
    if (!bufferingSince) {
      bufferingSince = t;
      return;
    }
    if (activeAfter === null || t < activeAfter) return;
    if (t - bufferingSince >= stallMs) {
      ev.flush();
      bufferingSince = 0;
    }
  };

  timer = setInterval(tick, tickMs);
  if (typeof (timer as any).unref === "function") (timer as any).unref();

  return {
    markReady() {
      if (activeAfter === null) activeAfter = now() + graceMs;
    },
    tick,
    stop
  };
};

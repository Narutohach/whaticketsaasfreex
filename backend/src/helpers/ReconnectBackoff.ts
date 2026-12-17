const BASE_DELAY_MS = 2000;
const MAX_DELAY_MS = 60000;
const JITTER_RATIO = 0.3;

export const MAX_RECONNECT_ATTEMPTS = 10;

export function calculateReconnectDelay(
  attempt: number,
  random: () => number = Math.random
): number {
  const safeAttempt = Math.max(attempt, 0);
  const exponential = Math.min(BASE_DELAY_MS * 2 ** safeAttempt, MAX_DELAY_MS);
  const jitter = exponential * JITTER_RATIO * random();
  return Math.round(exponential + jitter);
}

export function hasExceededReconnectAttempts(attempt: number): boolean {
  return attempt >= MAX_RECONNECT_ATTEMPTS;
}

// Depois de esgotar as tentativas rápidas a conexão fica DISCONNECTED, mas
// continua tentando sozinha neste intervalo. Quedas do lado do WhatsApp
// (stream:error 503) costumam durar mais que os ~7 min do ciclo rápido;
// desistir de vez deixava a conexão parada até alguém clicar em "Tentar novamente".
export const SLOW_RETRY_DELAY_MS = 5 * 60 * 1000;

// Resumo legível do lastDisconnect do Baileys para o log. Interpolar o objeto
// direto gera "[object Object]" e esconde o código do motivo.
export function describeDisconnect(lastDisconnect: unknown): string {
  if (!lastDisconnect || typeof lastDisconnect !== "object") return "";
  const error = (lastDisconnect as { error?: any }).error;
  if (!error) return "";
  const statusCode = error?.output?.statusCode;
  const message = error?.message || error?.output?.payload?.message || "";
  const parts: string[] = [];
  if (statusCode !== undefined) parts.push(`code=${statusCode}`);
  if (message) parts.push(`msg=${String(message).slice(0, 200)}`);
  return parts.join(" ");
}

// Depois que o celular lê o QR, o WhatsApp encerra o socket com 515
// ("restart required") e espera que ele seja reaberto já com as credenciais
// novas. É o passo normal do pareamento, não uma queda: esperar o backoff
// (2 s ou mais, crescendo a cada QR vencido) faz o celular desistir com
// "Não foi possível conectar".
export const RESTART_REQUIRED_CODE = 515;
export const RESTART_REQUIRED_DELAY_MS = 300;

export function isRestartRequired(statusCode: unknown): boolean {
  return statusCode === RESTART_REQUIRED_CODE;
}

// Quantos QR uma sessão mostra antes de desistir e ficar DISCONNECTED. O
// primeiro vale ~60 s e os seguintes ~20 s: 5 QR dão cerca de 2 min e 20 s
// para a pessoa ler (com 3 eram ~1 min e 40 s, curto para quem vai buscar o
// celular).
export const MAX_QR_CODES = 5;

export function hasExhaustedQrCodes(shownQrCodes: number | undefined): boolean {
  return (shownQrCodes ?? 0) >= MAX_QR_CODES;
}

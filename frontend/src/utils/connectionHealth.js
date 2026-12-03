// Alerta de conexão que envia mas não recebe (calculado no backend, em
// helpers/ConnectionHealth.ts, e enviado no campo `health` de cada conexão).

const formatTime = (iso) => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

/** Devolve null quando está tudo bem, ou { short, detail } para exibir. */
export const getConnectionProblem = (whatsApp) => {
  const status = whatsApp?.health?.status;
  if (!status || status === "ok" || whatsApp.status !== "CONNECTED") return null;

  const last = formatTime(whatsApp.health.lastInboundAt);
  if (status === "decrypt_errors") {
    return {
      short: "Mensagens ilegíveis",
      detail:
        `A conexão "${whatsApp.name}" está recebendo mensagens que não consegue abrir ` +
        "(criptografia dessincronizada). Desconecte e leia um novo QR Code.",
    };
  }
  return {
    short: "Não está recebendo",
    detail:
      `A conexão "${whatsApp.name}" está enviando, mas não recebe mensagens` +
      (last ? ` desde ${last}` : "") +
      ". O celular recebe, o sistema não. Desconecte e leia um novo QR Code.",
  };
};

export const connectionsWithProblem = (whatsApps = []) =>
  whatsApps
    .map((w) => ({ whatsApp: w, problem: getConnectionProblem(w) }))
    .filter((item) => item.problem);

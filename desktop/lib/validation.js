const net = require("node:net");

const cleanText = (value, maxLength) => {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
};

const normalizeSipConfig = input => {
  const username = cleanText(input?.username, 80);
  const authUsername = cleanText(input?.authUsername || username, 80);
  const password = typeof input?.password === "string" ? input.password.slice(0, 256) : "";
  const domain = cleanText(input?.domain, 253);
  const port = Number(input?.port || 5060);

  if (!username || !authUsername || !password || !domain) {
    throw new Error("Configuração SIP incompleta.");
  }
  if (!/^[-a-zA-Z0-9_.]+$/.test(username) || !/^[-a-zA-Z0-9_.]+$/.test(authUsername)) {
    throw new Error("Usuário SIP inválido.");
  }
  if (!net.isIP(domain) && !/^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(domain)) {
    throw new Error("Servidor SIP inválido.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Porta SIP inválida.");
  }

  return { username, authUsername, password, domain, port, transport: "udp" };
};

const normalizeDestination = value => {
  const destination = cleanText(value, 40).replace(/[^\d*#+]/g, "");
  if (!destination) throw new Error("Número ou ramal inválido.");
  return destination;
};

const normalizeCallId = value => {
  const callId = Number(value);
  if (!Number.isInteger(callId) || callId < 0) throw new Error("Chamada inválida.");
  return callId;
};

module.exports = { normalizeSipConfig, normalizeDestination, normalizeCallId };

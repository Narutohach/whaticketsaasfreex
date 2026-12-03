import Whatsapp from "../models/Whatsapp";
import { getConnectionHealth } from "./ConnectionHealth";

/**
 * Campos que NUNCA podem sair num evento de socket:
 *
 * - `token`: é a credencial da API externa e o middleware tokenAuth autentica
 *   só com ela (ver middleware/tokenAuth.ts). Quem obtém o token de uma
 *   conexão consegue enviar WhatsApp em nome daquela empresa.
 * - `session`: credenciais do Baileys — permitem assumir a sessão do número.
 *
 * Até esta correção o objeto Whatsapp inteiro era emitido, e com `io.emit()`
 * (sem sala) o payload chegava a todos os sockets conectados, de todas as
 * empresas.
 */
// `metaAppSecret`: App Secret da Meta do cliente (valida webhooks). No lugar
// vai só `hasMetaAppSecret`, para a tela mostrar "configurado".
const SOCKET_FORBIDDEN_FIELDS = ["token", "session", "metaAppSecret"];

export const serializeWhatsappForSocket = (
  whatsapp: Whatsapp | null | undefined
): Record<string, unknown> | null => {
  if (!whatsapp) {
    return null;
  }

  const plain = (
    typeof (whatsapp as Whatsapp).toJSON === "function"
      ? (whatsapp as Whatsapp).toJSON()
      : { ...whatsapp }
  ) as Record<string, unknown>;

  plain.hasMetaAppSecret = Boolean(plain.metaAppSecret);
  // A tela não recebe o token da API; só sabe se existe um configurado.
  plain.hasToken = Boolean(plain.token);
  // Alerta de conexão que envia mas não recebe (ver helpers/ConnectionHealth).
  if (typeof plain.id === "number") {
    plain.health = getConnectionHealth(plain.id);
  }
  SOCKET_FORBIDDEN_FIELDS.forEach(field => {
    delete plain[field];
  });

  return plain;
};

export default serializeWhatsappForSocket;

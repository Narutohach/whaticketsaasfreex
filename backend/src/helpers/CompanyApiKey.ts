import crypto from "crypto";

// Chave de API de uma empresa inteira (rotas /api/v1). Diferente do token de
// conexão (Whatsapp.token, que só envia por aquela conexão), esta chave deixa
// um sistema externo — ex.: Aquaflow — criar e gerenciar as conexões da
// própria empresa e enviar por qualquer uma delas.
//
// Formato: hwk_<companyId>_<segredo base64url de 32 bytes>. O companyId no
// prefixo só serve para achar o registro; a autenticação é o hash. No banco
// fica apenas o SHA-256 da chave inteira (Setting "externalApiKeyHash"), então
// quem lê o banco não consegue usá-la, e ela só é exibida uma vez, ao gerar.

export const COMPANY_API_KEY_SETTING = "externalApiKeyHash";

const KEY_PATTERN = /^hwk_(\d+)_([A-Za-z0-9_-]{40,})$/;

export const hashCompanyApiKey = (key: string): string =>
  crypto.createHash("sha256").update(key, "utf8").digest("hex");

export const generateCompanyApiKey = (
  companyId: number
): { key: string; hash: string } => {
  const secret = crypto.randomBytes(32).toString("base64url");
  const key = `hwk_${companyId}_${secret}`;
  return { key, hash: hashCompanyApiKey(key) };
};

/** companyId embutido na chave, ou null se o formato não bate. */
export const parseCompanyApiKey = (key: string): number | null => {
  const match = KEY_PATTERN.exec(key || "");
  if (!match) return null;
  const companyId = Number(match[1]);
  return Number.isSafeInteger(companyId) && companyId > 0 ? companyId : null;
};

/** Compara a chave recebida com o hash guardado em tempo constante. */
export const companyApiKeyMatches = (
  key: string,
  storedHash: string | null | undefined
): boolean => {
  if (!key || !storedHash || !/^[0-9a-f]{64}$/.test(storedHash)) return false;
  const received = Buffer.from(hashCompanyApiKey(key), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return received.length === stored.length && crypto.timingSafeEqual(received, stored);
};

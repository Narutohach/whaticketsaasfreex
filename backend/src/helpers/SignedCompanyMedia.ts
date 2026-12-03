import crypto from "crypto";
import authConfig from "../config/auth";

// 12 h: a conversa fica aberta horas na tela sem recarregar; com 15 min o
// áudio/anexo passava a dar erro até recarregar a página.
const TTL_MS = 12 * 60 * 60 * 1000;

const normalizeMediaPath = (mediaPath: string): string | null => {
  const normalized = mediaPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.split("/").some(part => !part || part === "." || part === "..")) {
    return null;
  }
  return normalized;
};

const signatureFor = (companyId: number, mediaPath: string, expires: number): string =>
  crypto
    .createHmac("sha256", `${authConfig.secret}:company-media`)
    .update(`${companyId}:${mediaPath}:${expires}`)
    .digest("hex");

export const createSignedCompanyMediaUrl = (
  companyId: number,
  mediaPath: string
): string | null => {
  const normalizedPath = normalizeMediaPath(mediaPath);
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !normalizedPath) return null;

  const expires = Date.now() + TTL_MS;
  const signature = signatureFor(companyId, normalizedPath, expires);
  const encodedPath = normalizedPath.split("/").map(encodeURIComponent).join("/");
  // Só acrescenta PROXY_PORT se BACKEND_URL ainda não tiver porta (com as
  // duas configuradas o link saía "host:8082:8082" e não abria).
  const backendUrl = (process.env.BACKEND_URL || "http://localhost:8080").replace(/\/+$/, "");
  const hasPort = /:\d+$/.test(backendUrl.replace(/^https?:\/\//, ""));
  const baseUrl = `${backendUrl}${process.env.PROXY_PORT && !hasPort ? `:${process.env.PROXY_PORT}` : ""}`;

  return `${baseUrl}/public/company${companyId}/${encodedPath}?expires=${expires}&signature=${signature}`;
};

export const hasValidCompanyMediaSignature = (
  companyId: number,
  mediaPath: string,
  expires: unknown,
  signature: unknown
): boolean => {
  const normalizedPath = normalizeMediaPath(mediaPath);
  const expiration = Number(expires);
  if (!normalizedPath || !Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(expiration) || expiration < Date.now() || typeof signature !== "string") {
    return false;
  }

  const expected = signatureFor(companyId, normalizedPath, expiration);
  const expectedBuffer = Buffer.from(expected, "utf8");
  const actualBuffer = Buffer.from(signature, "utf8");
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
};

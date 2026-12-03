import crypto from "crypto";
import { encrypt } from "./crypto";

/**
 * Credenciais de webhook por conexão da API oficial, para quando o número
 * está no app da Meta do PRÓPRIO cliente (sem passar pelo app da Hacto):
 *
 * - verify token: gerado aqui, mostrado na tela da conexão para o cliente
 *   colar no campo "Verificar token" do webhook do app dele;
 * - App Secret: o cliente cola o do app dele; fica criptografado e é usado
 *   para validar a assinatura (X-Hub-Signature-256) dos webhooks.
 */

const META_PROVIDERS = ["meta_cloud", "meta"];

export const generateMetaVerifyToken = (): string => `hw_${crypto.randomBytes(18).toString("hex")}`;

interface Input {
  provider?: string | null;
  metaAppSecret?: string | null;
  currentVerifyToken?: string | null;
}

/**
 * Campos a gravar. App Secret: vazio/indefinido mantém o atual; null limpa;
 * valor novo é criptografado. Verify token: gerado uma vez por conexão Meta.
 */
export const resolveMetaCredentials = ({
  provider,
  metaAppSecret,
  currentVerifyToken
}: Input): { metaAppSecret?: string | null; metaVerifyToken?: string } => {
  const result: { metaAppSecret?: string | null; metaVerifyToken?: string } = {};
  if (!META_PROVIDERS.includes(String(provider))) return result;

  if (!currentVerifyToken) result.metaVerifyToken = generateMetaVerifyToken();

  if (metaAppSecret === null) {
    result.metaAppSecret = null;
  } else if (typeof metaAppSecret === "string" && metaAppSecret.trim()) {
    result.metaAppSecret = encrypt(metaAppSecret.trim());
  }
  // Senão mantém o App Secret atual (a tela manda vazio quando não muda).
  return result;
};

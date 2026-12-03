import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import { encrypt } from "../../helpers/crypto";
import { logger } from "../../utils/logger";
import CreateWhatsAppService from "../WhatsappService/CreateWhatsAppService";
import {
  DEFAULT_META_API_VERSION,
  GRAPH_HOST,
  MetaCloudApiChannelProvider
} from "./MetaCloudApiChannelProvider";

/**
 * Embedded Signup da Meta ("Conectar com o Facebook"): o cliente conecta o
 * próprio número sem passar pelo painel de desenvolvedor. Com o número já no
 * app WhatsApp Business, entra em COEXISTÊNCIA — continua usando o app no
 * celular e o HactoWhats recebe/responde pela Cloud API ao mesmo tempo.
 *
 * Fluxo: o front abre o popup (FB.login com o config_id do app) e recebe um
 * `code` (válido por ~30s) + os IDs do número/WABA pela mensagem
 * WA_EMBEDDED_SIGNUP. Aqui o code vira o token da empresa (troca feita só
 * no servidor, com o App Secret), a conexão é criada e, na coexistência,
 * contatos e histórico são pedidos (uma única vez, até 24h após o onboarding).
 */

const META_PROVIDER = "meta_cloud";

export interface EmbeddedSignupConfig {
  enabled: boolean;
  appId?: string;
  configId?: string;
  graphVersion: string;
}

export const getEmbeddedSignupConfig = (): EmbeddedSignupConfig => {
  const appId = process.env.META_APP_ID || "";
  const configId = process.env.META_ES_CONFIG_ID || "";
  const enabled = Boolean(appId && configId && process.env.META_APP_SECRET);
  return {
    enabled,
    appId: enabled ? appId : undefined,
    configId: enabled ? configId : undefined,
    graphVersion: DEFAULT_META_API_VERSION
  };
};

const graphGet = async (path: string, params: Record<string, string>): Promise<any> => {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${GRAPH_HOST}/${DEFAULT_META_API_VERSION}/${path}?${query}`, {
    signal: AbortSignal.timeout(30000)
  });
  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }
  if (!response.ok) {
    throw new AppError(parsed?.error?.message || `Meta Graph API error (${response.status})`, 400);
  }
  return parsed;
};

/**
 * `redirect_uri` da troca. O code do Embedded Signup fica amarrado ao
 * redirect_uri do diálogo OAuth que o SDK JS abriu, e a Meta recusa a troca
 * ("Error validating verification code... redirect_uri is identical") com
 * qualquer outro valor. Esse valor não é documentado: o front captura o que
 * o SDK colocou na URL do popup e manda junto.
 *
 * Aceita só endereços do próprio painel (FRONTEND_URL) ou do Facebook, para
 * ninguém usar o App Secret da Hacto para trocar codes de outro site.
 */
export const sanitizeRedirectUri = (redirectUri?: string): string | undefined => {
  if (!redirectUri) return undefined;
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== "https:") return undefined;
    const host = url.hostname.toLowerCase();
    if (host === "facebook.com" || host.endsWith(".facebook.com")) {
      // Do Facebook: tem que ir idêntico ao que o SDK usou (query e fragmento).
      return url.href;
    }
    const frontend = (process.env.FRONTEND_URL || "").replace(/\/+$/, "");
    if (!frontend || url.origin !== new URL(frontend).origin) return undefined;
    return `${url.origin}${url.pathname}`;
  } catch {
    return undefined;
  }
};

const isRedirectMismatch = (err: any): boolean =>
  /redirect_uri|verification code/i.test(String(err?.message || ""));

/**
 * Troca o code do popup pelo token da empresa (server-to-server, com o App
 * Secret). Tenta, em ordem: os redirect_uri capturados do popup, a página do
 * painel, sem redirect_uri e vazio — só avança quando a Meta acusa
 * redirect_uri diferente (outros erros param na hora). Loga qual funcionou.
 */
export const exchangeCodeForToken = async (
  code: string,
  redirectUris: Array<string | undefined> = []
): Promise<string> => {
  const { appId } = getEmbeddedSignupConfig();
  const appSecret = process.env.META_APP_SECRET || "";
  if (!appId || !appSecret) throw new AppError("ERR_META_EMBEDDED_SIGNUP_DISABLED", 400);

  const candidates: Array<string | undefined> = [];
  const add = (uri?: string) => {
    if (uri && !candidates.includes(uri)) candidates.push(uri);
  };
  redirectUris.map(sanitizeRedirectUri).forEach(uri => {
    add(uri);
    // Mesmo endereço sem o fragmento (#cb=...), caso a Meta compare sem ele.
    if (uri && uri.includes("#")) add(uri.split("#")[0]);
  });
  candidates.push(undefined, "");

  let lastError: any;
  for (const redirectUri of candidates) {
    const params: Record<string, string> = { client_id: appId, client_secret: appSecret, code };
    if (redirectUri !== undefined) params.redirect_uri = redirectUri;
    try {
      // eslint-disable-next-line no-await-in-loop
      const data = await graphGet("oauth/access_token", params);
      if (!data?.access_token) throw new AppError("ERR_META_EMBEDDED_SIGNUP_TOKEN", 400);
      logger.info(
        `Meta Embedded Signup: code trocado com redirect_uri=${
          redirectUri === undefined ? "(omitido)" : JSON.stringify(redirectUri)
        }`
      );
      return data.access_token;
    } catch (err: any) {
      lastError = err;
      logger.warn(
        `Meta Embedded Signup: troca recusada com redirect_uri=${
          redirectUri === undefined ? "(omitido)" : JSON.stringify(redirectUri)
        }: ${err?.message || err}`
      );
      if (!isRedirectMismatch(err)) break;
    }
  }
  throw lastError || new AppError("ERR_META_EMBEDDED_SIGNUP_TOKEN", 400);
};

/**
 * Quando a mensagem do popup não traz os IDs (bloqueador de pop-up, versão
 * diferente do fluxo...), descobre a WABA pelos escopos concedidos ao token
 * e o número pela lista de números da WABA.
 */
export const resolveSignupAssets = async (
  token: string,
  hint: { wabaId?: string; phoneNumberId?: string }
): Promise<{ wabaId: string; phoneNumberId: string }> => {
  let { wabaId, phoneNumberId } = hint;

  if (!wabaId) {
    const appId = process.env.META_APP_ID || "";
    const appSecret = process.env.META_APP_SECRET || "";
    const debug = await graphGet("debug_token", {
      input_token: token,
      access_token: `${appId}|${appSecret}`
    });
    const scopes: any[] = debug?.data?.granular_scopes || [];
    const scope =
      scopes.find(s => s.scope === "whatsapp_business_management") ||
      scopes.find(s => s.scope === "whatsapp_business_messaging");
    wabaId = scope?.target_ids?.[0];
  }
  if (!wabaId) throw new AppError("ERR_META_EMBEDDED_SIGNUP_NO_WABA", 400);

  if (!phoneNumberId) {
    const list = await graphGet(`${wabaId}/phone_numbers`, { access_token: token });
    phoneNumberId = list?.data?.[0]?.id;
  }
  if (!phoneNumberId) throw new AppError("ERR_META_EMBEDDED_SIGNUP_NO_PHONE", 400);

  return { wabaId: String(wabaId), phoneNumberId: String(phoneNumberId) };
};

/** Pede contatos e histórico. Falha não derruba o onboarding: só registra. */
export const requestCoexistenceSync = async (
  provider: MetaCloudApiChannelProvider,
  whatsappId: number
): Promise<void> => {
  const syncTypes: Array<"smb_app_state_sync" | "history"> = ["smb_app_state_sync", "history"];
  for (const syncType of syncTypes) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const requestId = await provider.requestSmbAppSync(syncType);
      logger.info(`Meta coexistência: sync "${syncType}" pedido para a conexão ${whatsappId} (request ${requestId})`);
    } catch (err: any) {
      // 135000 = sincronização já pedida antes (só pode uma vez): não é erro.
      const level = err?.metaCode === 135000 ? "info" : "error";
      logger[level](
        `Meta coexistência: sync "${syncType}" da conexão ${whatsappId} não foi pedido: ${err?.message || err}`
      );
    }
  }
};

interface CompleteRequest {
  code: string;
  companyId: number;
  wabaId?: string;
  phoneNumberId?: string;
  name?: string;
  redirectUri?: string;
  popupRedirectUris?: string[];
}

export interface CompleteResult {
  whatsapp: Whatsapp;
  created: boolean;
  coexistence: boolean;
  oldDefaultWhatsapp: Whatsapp | null;
}

const CompleteEmbeddedSignupService = async ({
  code,
  companyId,
  wabaId: wabaHint,
  phoneNumberId: phoneHint,
  name,
  redirectUri,
  popupRedirectUris = []
}: CompleteRequest): Promise<CompleteResult> => {
  if (!code) throw new AppError("ERR_META_EMBEDDED_SIGNUP_CODE", 400);

  const token = await exchangeCodeForToken(code, [...popupRedirectUris.slice(0, 3), redirectUri]);
  const { wabaId, phoneNumberId } = await resolveSignupAssets(token, {
    wabaId: wabaHint,
    phoneNumberId: phoneHint
  });

  // Um número só pode pertencer a uma empresa: o webhook roteia por phone_number_id.
  const takenByOther = await Whatsapp.findOne({
    where: { phoneNumberId, provider: META_PROVIDER, companyId: { [Op.ne]: companyId } },
    attributes: ["id"]
  });
  if (takenByOther) throw new AppError("ERR_META_NUMBER_IN_USE", 409);

  const provider = new MetaCloudApiChannelProvider({
    phoneNumberId,
    wabaId,
    accessToken: token,
    apiVersion: DEFAULT_META_API_VERSION
  });
  const details = await provider.getPhoneDetails();
  const number = (details.displayPhoneNumber || "").replace(/\D/g, "");

  // Sem isso a Meta não entrega webhooks desta WABA (ver StartWhatsAppSession).
  await provider.subscribeApp();

  let whatsapp = await Whatsapp.findOne({
    where: { phoneNumberId, provider: META_PROVIDER, companyId }
  });
  let created = false;
  let oldDefaultWhatsapp: Whatsapp | null = null;

  if (whatsapp) {
    // Reconexão do mesmo número: só renova credenciais.
    await whatsapp.update({ token: encrypt(token), wabaId, apiVersion: "" });
  } else {
    const baseName = (name || details.verifiedName || `WhatsApp ${details.displayPhoneNumber || phoneNumberId}`)
      .toString()
      .trim()
      .slice(0, 60);
    let finalName = baseName;
    // eslint-disable-next-line no-await-in-loop
    for (let n = 2; await Whatsapp.findOne({ where: { name: finalName, companyId }, attributes: ["id"] }); n += 1) {
      finalName = `${baseName} (${n})`;
    }
    const result = await CreateWhatsAppService({
      name: finalName,
      companyId,
      provider: META_PROVIDER,
      token,
      phoneNumberId,
      wabaId,
      apiVersion: ""
    });
    whatsapp = result.whatsapp;
    oldDefaultWhatsapp = result.oldDefaultWhatsapp;
    created = true;
  }

  if (number && whatsapp.number !== number) {
    await whatsapp.update({ number });
  }

  if (details.isOnBizApp) {
    await requestCoexistenceSync(provider, whatsapp.id);
  }

  logger.info(
    `Meta Embedded Signup: conexão ${whatsapp.id} (${created ? "criada" : "atualizada"}) empresa ${companyId}, ` +
      `WABA ${wabaId}, coexistência=${details.isOnBizApp}, plataforma=${details.platformType || "?"}`
  );

  return { whatsapp, created, coexistence: details.isOnBizApp, oldDefaultWhatsapp };
};

export default CompleteEmbeddedSignupService;

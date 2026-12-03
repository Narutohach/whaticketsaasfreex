import { Request, Response } from "express";
import crypto from "crypto";
import { Op } from "sequelize";
import User from "../models/User";
import Setting from "../models/Setting";
import AppError from "../errors/AppError";
import { encrypt, decrypt } from "../helpers/crypto";
import { logger } from "../utils/logger";
import ResolvePabxCallerService from "../services/PabxServices/ResolvePabxCallerService";

// Cada empresa tem seu próprio PABX (SaaS multi-tenant), então servidor,
// porta SIP e token de webhook são configuração por empresa —
// guardados na tabela genérica Settings, mesmo mecanismo já usado para as
// outras integrações (IXC, MK-AUTH, Asaas) em components/Settings/Options.js.
const PABX_SETTING_KEYS = {
  sipDomain: "pabxSipDomain",
  sipPort: "pabxSipPort",
  webhookToken: "pabxWebhookToken"
};

/**
 * Credenciais SIP do próprio usuário logado, para o cliente desktop
 * registrar no PABX da empresa via SIP/UDP. Só retorna dados do
 * usuário autenticado — nunca de terceiros.
 */
export const myCredentials = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id, companyId } = req.user;

  const user = await User.findOne({
    where: { id, companyId },
    attributes: ["id", "companyId", "sipExtension", "sipPassword"]
  });

  if (!user || !user.sipExtension) {
    return res.status(404).json({ error: "SIP_EXTENSION_NOT_CONFIGURED" });
  }

  const companySettings = await Setting.findAll({
    where: {
      companyId,
      key: { [Op.in]: [PABX_SETTING_KEYS.sipDomain, PABX_SETTING_KEYS.sipPort] }
    }
  });

  const sipDomain = companySettings.find(
    s => s.key === PABX_SETTING_KEYS.sipDomain
  )?.value;
  const configuredPort = Number(
    companySettings.find(s => s.key === PABX_SETTING_KEYS.sipPort)?.value || 5060
  );

  if (!sipDomain) {
    return res.status(404).json({ error: "PABX_DOMAIN_NOT_CONFIGURED" });
  }

  if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
    throw new AppError("ERR_INVALID_SIP_PORT", 422);
  }

  let sipPassword = "";
  try {
    sipPassword = user.sipPassword ? decrypt(user.sipPassword) : "";
  } catch (err) {
    logger.error(err, "Failed to decrypt sipPassword");
    throw new AppError("ERR_SIP_CREDENTIALS", 500);
  }
  if (!sipPassword) {
    throw new AppError("ERR_SIP_PASSWORD_NOT_CONFIGURED", 422);
  }

  return res.json({
    sipExtension: user.sipExtension,
    sipPassword,
    sipDomain,
    sipPort: configuredPort,
    transport: "udp",
    mode: "desktop"
  });
};

/**
 * Associa um ramal SIP a um usuário. `sipExtension` deve ser o username SIP
 * completo cadastrado na central do cliente (ex.: "132_8059", já com o
 * prefixo de tenant do PABX dele) — é esse valor que o softphone usa para
 * registrar via WebRTC e que o webhook de chamadas casa por substring.
 * Apenas admin da própria empresa: é uma credencial de autenticação, não um
 * dado de perfil comum.
 */
export const updateUserExtension = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { profile, companyId } = req.user;
  const { userId } = req.params;
  const sipExtension =
    typeof req.body.sipExtension === "string"
      ? req.body.sipExtension.trim()
      : undefined;
  const sipPassword =
    typeof req.body.sipPassword === "string" ? req.body.sipPassword : undefined;

  if (profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const user = await User.findOne({ where: { id: userId, companyId } });
  if (!user) {
    throw new AppError("ERR_NO_USER_FOUND", 404);
  }

  if (sipExtension !== undefined && sipExtension.length > 80) {
    throw new AppError("ERR_INVALID_SIP_EXTENSION", 400);
  }

  if (sipPassword !== undefined && sipPassword.length > 256) {
    throw new AppError("ERR_INVALID_SIP_PASSWORD", 400);
  }

  if (sipExtension) {
    // Unicidade só importa dentro da própria empresa: cada instalação de
    // PABX é independente, então duas empresas podem ter o mesmo ramal.
    const inUse = await User.findOne({
      where: { sipExtension, companyId },
      attributes: ["id"]
    });
    if (inUse && String(inUse.id) !== String(user.id)) {
      throw new AppError("ERR_SIP_EXTENSION_IN_USE");
    }
    user.sipExtension = sipExtension;
  } else if (sipExtension === "") {
    user.sipExtension = null;
    user.sipPassword = null;
  }

  if (sipPassword) {
    user.sipPassword = encrypt(sipPassword);
  }

  await user.save();

  return res.json({
    id: user.id,
    sipExtension: user.sipExtension
  });
};

/** Resolve o contato para uma chamada detectada pelo motor SIP local. */
export const resolveCaller = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const callerNumber =
    typeof req.query.number === "string" ? req.query.number.slice(0, 80) : "";
  if (!callerNumber) {
    return res.status(400).json({ error: "ERR_MISSING_CALLER_NUMBER" });
  }

  const result = await ResolvePabxCallerService({
    companyId: req.user.companyId,
    callerNumber
  });
  return res.json(result);
};

/**
 * Gera (ou rotaciona) o token secreto embutido na URL de webhook do PABX
 * desta empresa — mesmo padrão de "URL com segredo embutido" usado por
 * provedores como Stripe/GitHub, já que o payload do PABX não carrega
 * companyId nem qualquer outra credencial de sessão do Whaticket.
 */
export const generateWebhookToken = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { profile, companyId } = req.user;

  if (profile !== "admin") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const token = crypto.randomBytes(24).toString("hex");
  const tokenHash = `sha256:${crypto
    .createHash("sha256")
    .update(token)
    .digest("hex")}`;

  const [setting] = await Setting.findOrCreate({
    where: { key: PABX_SETTING_KEYS.webhookToken, companyId },
    defaults: {
      key: PABX_SETTING_KEYS.webhookToken,
      value: tokenHash,
      companyId
    }
  });
  await setting.update({ value: tokenHash });

  const backendUrl = process.env.BACKEND_URL || "";
  return res.json({
    webhookToken: token,
    webhookUrl: `${backendUrl}/webhooks/pabx/${token}/call-event`
  });
};

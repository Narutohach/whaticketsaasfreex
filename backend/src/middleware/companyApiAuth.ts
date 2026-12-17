import { Request, Response, NextFunction } from "express";
import AppError from "../errors/AppError";
import Company from "../models/Company";
import Plan from "../models/Plan";
import Setting from "../models/Setting";
import {
  COMPANY_API_KEY_SETTING,
  companyApiKeyMatches,
  parseCompanyApiKey
} from "../helpers/CompanyApiKey";

/**
 * Autentica as rotas /api/v1 pela chave de API da empresa
 * (Authorization: Bearer hwk_...). Deixa o companyId em res.locals.apiCompanyId;
 * nada nessas rotas pode confiar em companyId vindo do corpo ou da URL.
 */
const companyApiAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const header = req.headers.authorization || "";
  const key = header.replace(/^Bearer\s+/i, "").trim();

  const companyId = parseCompanyApiKey(key);
  if (!companyId) {
    throw new AppError("ERR_INVALID_API_KEY", 401);
  }

  const setting = await Setting.findOne({
    where: { companyId, key: COMPANY_API_KEY_SETTING }
  });
  if (!companyApiKeyMatches(key, setting?.value)) {
    throw new AppError("ERR_INVALID_API_KEY", 401);
  }

  const company = await Company.findByPk(companyId, {
    attributes: ["id", "status", "planId"],
    include: [{ model: Plan, as: "plan", attributes: ["id", "useExternalApi"] }]
  });
  if (!company) {
    throw new AppError("ERR_INVALID_API_KEY", 401);
  }
  if (company.status === false) {
    throw new AppError("ERR_COMPANY_SUSPENDED", 402);
  }
  if (!company.plan?.useExternalApi) {
    throw new AppError("ERR_EXTERNAL_API_NOT_IN_PLAN", 403);
  }

  res.locals.apiCompanyId = company.id;
  return next();
};

export default companyApiAuth;

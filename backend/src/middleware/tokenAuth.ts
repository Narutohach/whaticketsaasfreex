import { Request, Response, NextFunction } from "express";

import AppError from "../errors/AppError";
import Whatsapp from "../models/Whatsapp";

// Token da API de mensagens (definido na conexão). Curto demais é recusado:
// conexões sem token ficam com token "" no banco, e antes um cabeçalho
// "Authorization: Bearer " (vazio) casava com elas — qualquer um enviava
// WhatsApp pela conexão sem senha nenhuma.
export const MIN_API_TOKEN_LENGTH = 16;

const tokenAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const header = req.headers.authorization || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();

  if (!token || token.length < MIN_API_TOKEN_LENGTH) {
    throw new AppError("Acesso não permitido", 401);
  }

  const whatsapp = await Whatsapp.findOne({ where: { token } });
  if (!whatsapp) {
    throw new AppError("Acesso não permitido", 401);
  }

  req.params = {
    whatsappId: whatsapp.id.toString()
  };

  return next();
};

export default tokenAuth;

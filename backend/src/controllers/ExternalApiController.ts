import { Request, Response, NextFunction } from "express";
import AppError from "../errors/AppError";
import Whatsapp from "../models/Whatsapp";
import { getIO } from "../libs/socket";
import { getWbot, removeWbot, stopLiveSocket } from "../libs/wbot";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import CreateWhatsAppService from "../services/WhatsappService/CreateWhatsAppService";
import DeleteWhatsAppService from "../services/WhatsappService/DeleteWhatsAppService";
import serializeWhatsappForSocket from "../helpers/SerializeWhatsappForSocket";
import { logger } from "../utils/logger";

/**
 * API v1 por chave de empresa (ver middleware/companyApiAuth.ts). Feita para
 * um sistema externo (ex.: Aquaflow) gerenciar as conexões de WhatsApp dos
 * próprios clientes sem acesso ao painel: cria a conexão, mostra o QR para o
 * cliente ler, acompanha o status e envia mensagens.
 *
 * Toda consulta filtra por res.locals.apiCompanyId — nunca por companyId
 * vindo do pedido.
 */

const companyIdOf = (res: Response): number => Number(res.locals.apiCompanyId);

const toApi = (w: Whatsapp) => ({
  id: w.id,
  name: w.name,
  status: w.status,
  connected: w.status === "CONNECTED",
  number: w.number && w.number !== "-" ? w.number : null,
  // Texto do QR (desenhar com qualquer biblioteca de QR). Só existe enquanto
  // a conexão aguarda leitura; expira e é trocado sozinho a cada ~20 s.
  qrcode: w.status === "qrcode" && w.qrcode ? w.qrcode : null,
  updatedAt: w.updatedAt
});

const findOwned = async (id: unknown, companyId: number): Promise<Whatsapp> => {
  const whatsappId = Number(id);
  if (!Number.isSafeInteger(whatsappId) || whatsappId <= 0) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }
  const whatsapp = await Whatsapp.findOne({ where: { id: whatsappId, companyId } });
  if (!whatsapp) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }
  return whatsapp;
};

const isBaileys = (w: Whatsapp) => !w.provider || w.provider === "baileys";

// Não espera: StartWhatsAppSession só resolve quando a conexão abre (depois
// da leitura do QR). O status é acompanhado por GET /connections/:id.
const startInBackground = (whatsapp: Whatsapp, companyId: number): void => {
  StartWhatsAppSession(whatsapp, companyId).catch(err =>
    logger.error(err, `API v1: falha ao iniciar a conexão ${whatsapp.id}`)
  );
};

const emitUpdate = (whatsapp: Whatsapp, companyId: number): void => {
  getIO()
    .to(`company-${companyId}-mainchannel`)
    .emit(`company-${companyId}-whatsappSession`, {
      action: "update",
      session: serializeWhatsappForSocket(whatsapp)
    });
};

export const listConnections = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const connections = await Whatsapp.findAll({
    where: { companyId },
    order: [["id", "ASC"]]
  });
  return res.json(connections.map(toApi));
};

export const createConnection = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new AppError("ERR_INVALID_CONNECTION_NAME", 400);
  }

  const { whatsapp } = await CreateWhatsAppService({ name, companyId });
  startInBackground(whatsapp, companyId);

  return res.status(201).json(toApi(whatsapp));
};

export const showConnection = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await findOwned(req.params.id, companyIdOf(res));
  return res.json(toApi(whatsapp));
};

/** "Tentar novamente": reabre a sessão salva, sem pedir QR se ainda for válida. */
export const restartConnection = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const whatsapp = await findOwned(req.params.id, companyId);
  if (!isBaileys(whatsapp)) {
    throw new AppError("ERR_UNSUPPORTED_PROVIDER", 400);
  }
  if (whatsapp.status !== "CONNECTED") {
    startInBackground(whatsapp, companyId);
  }
  return res.status(202).json(toApi(whatsapp));
};

/** Descarta a sessão salva e gera um QR novo (ex.: trocar o celular). */
export const newQrCode = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const whatsapp = await findOwned(req.params.id, companyId);
  if (!isBaileys(whatsapp)) {
    throw new AppError("ERR_UNSUPPORTED_PROVIDER", 400);
  }
  if (whatsapp.status === "CONNECTED") {
    // Trocar de aparelho com a conexão ativa deixaria o vínculo antigo no
    // celular; o certo é desconectar antes (POST /disconnect).
    throw new AppError("ERR_CONNECTION_ALREADY_CONNECTED", 409);
  }

  await whatsapp.update({ session: "", qrcode: "" });
  stopLiveSocket(whatsapp.id);
  startInBackground(whatsapp, companyId);

  return res.status(202).json(toApi(whatsapp));
};

/** Desvincula o celular. A conexão continua existindo e pode gerar QR novo. */
export const disconnectConnection = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const whatsapp = await findOwned(req.params.id, companyId);

  if (whatsapp.session) {
    await whatsapp.update({ status: "DISCONNECTED", session: "" });
    try {
      await getWbot(whatsapp.id).logout();
    } catch (err) {
      // Sem sessão ativa no processo: o desvínculo no banco já basta.
      stopLiveSocket(whatsapp.id);
    }
  } else {
    stopLiveSocket(whatsapp.id);
    await whatsapp.update({ status: "DISCONNECTED", qrcode: "" });
  }
  emitUpdate(whatsapp, companyId);

  return res.json(toApi(whatsapp));
};

/** Remove a conexão (ex.: cliente saiu). Desvincula o celular antes. */
export const deleteConnection = async (req: Request, res: Response): Promise<Response> => {
  const companyId = companyIdOf(res);
  const whatsapp = await findOwned(req.params.id, companyId);

  await DeleteWhatsAppService(String(whatsapp.id));
  removeWbot(whatsapp.id);

  getIO()
    .to(`company-${companyId}-mainchannel`)
    .emit(`company-${companyId}-whatsapp`, { action: "delete", whatsappId: whatsapp.id });

  return res.status(204).send();
};

/**
 * Antes do MessageController.send: confere que a conexão é da empresa e está
 * conectada, e entrega o id no formato que o envio já espera.
 */
export const bindConnectionForSend = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const whatsapp = await findOwned(req.params.id, companyIdOf(res));
  if (whatsapp.status !== "CONNECTED") {
    throw new AppError("ERR_CONNECTION_NOT_CONNECTED", 409);
  }
  req.params = { whatsappId: String(whatsapp.id) };
  return next();
};

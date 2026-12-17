import { Router } from "express";
import multer from "multer";
import uploadConfig from "../config/upload";
import companyApiAuth from "../middleware/companyApiAuth";
import { createRateLimiter } from "../middleware/rateLimiter";
import * as ExternalApiController from "../controllers/ExternalApiController";
import * as MessageController from "../controllers/MessageController";

// API v1 por chave de empresa (Authorization: Bearer hwk_...). Ver
// controllers/ExternalApiController.ts.
const externalApiRoutes = Router();
const upload = multer(uploadConfig);

// Gerência e consulta de conexões (inclui o polling do QR/status).
const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyPrefix: "apiv1"
});

// Cada pedido dispara um envio real no WhatsApp (custo e risco de ban).
const apiSendLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: "apiv1-send",
  message: "ERR_TOO_MANY_MESSAGE_REQUESTS"
});

const base = "/api/v1/connections";

externalApiRoutes.get(base, apiLimiter, companyApiAuth, ExternalApiController.listConnections);
externalApiRoutes.post(base, apiLimiter, companyApiAuth, ExternalApiController.createConnection);
externalApiRoutes.get(`${base}/:id`, apiLimiter, companyApiAuth, ExternalApiController.showConnection);
externalApiRoutes.post(`${base}/:id/restart`, apiLimiter, companyApiAuth, ExternalApiController.restartConnection);
externalApiRoutes.post(`${base}/:id/new-qr`, apiLimiter, companyApiAuth, ExternalApiController.newQrCode);
externalApiRoutes.post(`${base}/:id/disconnect`, apiLimiter, companyApiAuth, ExternalApiController.disconnectConnection);
externalApiRoutes.delete(`${base}/:id`, apiLimiter, companyApiAuth, ExternalApiController.deleteConnection);
externalApiRoutes.post(
  `${base}/:id/messages`,
  apiSendLimiter,
  companyApiAuth,
  ExternalApiController.bindConnectionForSend,
  upload.array("medias"),
  MessageController.send
);

export default externalApiRoutes;

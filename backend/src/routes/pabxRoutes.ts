import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as PabxConfigController from "../controllers/PabxConfigController";
import * as PabxWebhookController from "../controllers/PabxWebhookController";
import { createRateLimiter } from "../middleware/rateLimiter";

const pabxRoutes = Router();

// Frente A: o softphone do próprio agente busca suas credenciais SIP
// (ramal do usuário + domínio/WS do PABX configurados pela empresa dele).
pabxRoutes.get(
  "/pabx/my-credentials",
  isAuth,
  PabxConfigController.myCredentials
);

pabxRoutes.get(
  "/pabx/resolve-caller",
  isAuth,
  PabxConfigController.resolveCaller
);

// Admin associa um ramal SIP a um usuário da empresa.
pabxRoutes.put(
  "/pabx/users/:userId/extension",
  isAuth,
  PabxConfigController.updateUserExtension
);

// Admin gera/rotaciona o token embutido na URL de webhook desta empresa.
pabxRoutes.post(
  "/pabx/webhook-token",
  isAuth,
  PabxConfigController.generateWebhookToken
);

// Frente B: webhook do PABX (AMI/ARI) — chega de fora, sem sessão de
// usuário; o segredo por empresa vai embutido na própria URL.
const pabxWebhookLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: "ERR_TOO_MANY_REQUESTS",
  keyPrefix: "pabx_webhook"
});

pabxRoutes.post(
  "/webhooks/pabx/:webhookToken/call-event",
  pabxWebhookLimiter,
  PabxWebhookController.handle
);

export default pabxRoutes;

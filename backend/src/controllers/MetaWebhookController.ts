import { Request, Response } from "express";
import crypto from "crypto";
import { Op } from "sequelize";
import { logger } from "../utils/logger";
import Whatsapp from "../models/Whatsapp";
import { decrypt } from "../helpers/crypto";
import HandleMetaWebhookService from "../services/Channels/HandleMetaWebhookService";

// Comparação em tempo constante. timingSafeEqual lança quando os buffers têm
// tamanhos diferentes, por isso o tamanho é checado antes.
const safeCompare = (a: string, b: string): boolean => {
  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");

  if (bufferA.length !== bufferB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufferA, bufferB);
};

const SIGNATURE_PREFIX = "sha256=";

/**
 * App Secrets que podem ter assinado este webhook: o do app da Hacto (env) e
 * o das conexões citadas no payload que estão num app da Meta do PRÓPRIO
 * cliente. Buscar pela conexão do phone_number_id do payload é seguro: quem
 * forjar o payload não conhece o App Secret daquela conexão.
 */
const candidateSecrets = async (body: any): Promise<string[]> => {
  const secrets: string[] = [];
  if (process.env.META_APP_SECRET) secrets.push(process.env.META_APP_SECRET);

  const phoneNumberIds = new Set<string>();
  (Array.isArray(body?.entry) ? body.entry : []).forEach((entry: any) => {
    (Array.isArray(entry?.changes) ? entry.changes : []).forEach((change: any) => {
      const id = change?.value?.metadata?.phone_number_id;
      if (id) phoneNumberIds.add(String(id));
    });
  });
  if (phoneNumberIds.size === 0) return secrets;

  const connections = await Whatsapp.findAll({
    where: { phoneNumberId: { [Op.in]: [...phoneNumberIds] }, metaAppSecret: { [Op.ne]: null } },
    attributes: ["id", "metaAppSecret"]
  });
  connections.forEach(connection => {
    try {
      const secret = decrypt(connection.metaAppSecret);
      if (secret && !secrets.includes(secret)) secrets.push(secret);
    } catch {
      logger.error(`Meta webhook: App Secret da conexão ${connection.id} não pôde ser lido`);
    }
  });
  return secrets;
};

// A Meta assina todo POST com HMAC-SHA256 do corpo bruto usando o app secret.
const isValidSignature = async (req: Request): Promise<boolean> => {
  const secrets = await candidateSecrets(req.body);

  // Instalações existentes não têm META_APP_SECRET definido. Recusar tudo
  // aqui derrubaria o webhook delas em produção, então a escolha é seguir
  // sem validar e registrar o aviso em vez de quebrar quem já está no ar.
  if (secrets.length === 0) {
    logger.warn(
      "META_APP_SECRET não configurado: webhook da Meta sendo aceito SEM verificação de assinatura"
    );
    return true;
  }

  const header = req.headers["x-hub-signature-256"];
  const signature = Array.isArray(header) ? header[0] : header;

  if (!signature || !signature.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }

  // Preenchido pelo callback `verify` do bodyParser em app.ts. O HMAC precisa
  // dos bytes originais: re-serializar o JSON já parseado invalida a assinatura.
  const rawBody = (req as any).rawBody as Buffer | undefined;

  if (!rawBody || rawBody.length === 0) {
    logger.error(
      "Corpo bruto indisponível: não é possível validar a assinatura do webhook da Meta"
    );
    return false;
  }

  const received = signature.slice(SIGNATURE_PREFIX.length);
  return secrets.some(secret =>
    safeCompare(crypto.createHmac("sha256", secret).update(rawBody).digest("hex"), received)
  );
};

export const verify = async (req: Request, res: Response): Promise<Response> => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  // Não existe coluna de verify token por conexão no modelo Whatsapp — a
  // versão anterior consultava a coluna `session` (credenciais do Baileys),
  // o que transformava o endpoint em oráculo de adivinhação. O token vem só
  // de variável de ambiente. META_WEBHOOK_VERIFY_TOKEN é mantido por
  // compatibilidade com instalações existentes.
  const expectedToken =
    process.env.META_VERIFY_TOKEN ||
    process.env.META_WEBHOOK_VERIFY_TOKEN ||
    "whaticket_meta_token";

  if (!process.env.META_VERIFY_TOKEN && !process.env.META_WEBHOOK_VERIFY_TOKEN) {
    logger.warn(
      "META_VERIFY_TOKEN não configurado: webhook da Meta usando o token padrão público"
    );
  }

  if (mode === "subscribe" && typeof token === "string" && safeCompare(token, expectedToken)) {
    return res.status(200).send(challenge);
  }

  // Webhook cadastrado no app da Meta do próprio cliente: usa o verify token
  // gerado para a conexão dele (mostrado na tela da conexão).
  if (mode === "subscribe" && typeof token === "string" && token.length >= 16) {
    const connection = await Whatsapp.findOne({ where: { metaVerifyToken: token }, attributes: ["id"] });
    if (connection) {
      logger.info(`Meta webhook verificado com o token da conexão ${connection.id}`);
      return res.status(200).send(challenge);
    }
  }

  return res.status(403).json({ error: "Verification failed" });
};

export const handle = async (req: Request, res: Response): Promise<Response> => {
  if (!(await isValidSignature(req))) {
    logger.warn("Webhook da Meta rejeitado: X-Hub-Signature-256 inválida ou ausente");
    return res.status(401).send("INVALID_SIGNATURE");
  }

  const body = req.body;

  if (body?.object === "whatsapp_business_account") {
    try {
      // A busca antes era por `number: phoneNumberId`, coluna que a conexão
      // Meta nunca preenche com esse valor — nenhum evento chegava ao
      // pipeline. O serviço busca pela coluna phoneNumberId e despacha para
      // o wbotMessageListener (contato, ticket, filas, chatbot, ack).
      const result = await HandleMetaWebhookService(body);
      logger.info(
        `Meta webhook: ${result.messages} mensagem(ns), ${result.statuses} status despachados`
      );

      return res.status(200).send("EVENT_RECEIVED");
    } catch (err: any) {
      logger.error(`Error processing Meta Webhook: ${err.message}`);
      return res.status(500).send("INTERNAL_ERROR");
    }
  }

  return res.sendStatus(404);
};

/**
 * Webhook da Meta com credenciais por conexão (número no app da Meta do
 * próprio cliente). Mocks de Baileys/wbot/puppeteer: ver ticketRooms.spec.ts.
 */
jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
});

jest.mock("@whiskeysockets/baileys", () => {
  const callableNoop: any = new Proxy(() => undefined, {
    get: (_target, prop) => (prop === "__esModule" ? true : callableNoop)
  });
  return callableNoop;
});

jest.mock("../../libs/wbot", () => ({
  getWbot: jest.fn(() => {
    throw new Error("ERR_WAPP_NOT_INITIALIZED");
  }),
  initFakeWASocket: jest.fn(),
  initMetaWASocket: jest.fn(),
  removeWbot: jest.fn(),
  restartWbot: jest.fn(),
  initWASocket: jest.fn()
}));

jest.mock("puppeteer", () => ({}));


import crypto from "crypto";
import sequelize from "../../database";
import Company from "../../models/Company";
import Whatsapp from "../../models/Whatsapp";
import * as MetaWebhookController from "../../controllers/MetaWebhookController";
import * as HandleMeta from "../../services/Channels/HandleMetaWebhookService";
import { resolveMetaCredentials } from "../../helpers/MetaConnectionCredentials";
import { decrypt } from "../../helpers/crypto";
import serializeWhatsappForSocket from "../../helpers/SerializeWhatsappForSocket";

const fakeRes = () => {
  const res: any = {};
  res.status = jest.fn(() => res);
  res.send = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.sendStatus = jest.fn(() => res);
  return res;
};

const signedRequest = (body: any, secret: string | null) => {
  const raw = Buffer.from(JSON.stringify(body));
  const headers: Record<string, string> = {};
  if (secret) {
    headers["x-hub-signature-256"] = `sha256=${crypto.createHmac("sha256", secret).update(raw).digest("hex")}`;
  }
  return { body, headers, rawBody: raw } as any;
};

describe("webhook da Meta com app próprio do cliente (credenciais por conexão)", () => {
  const originalEnv = { ...process.env };
  let company: Company;
  let clientConnection: Whatsapp;
  const stamp = Date.now();
  const clientPhoneId = `PN-CLIENTE-${stamp}`;
  const hactoPhoneId = `PN-HACTO-${stamp}`;
  const clientSecret = "segredo-do-app-do-cliente";
  const hactoSecret = "segredo-do-app-da-hacto";

  const body = (phoneNumberId: string) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "WABA", changes: [{ field: "messages", value: { metadata: { phone_number_id: phoneNumberId } } }] }]
  });

  beforeAll(async () => {
    process.env.META_APP_SECRET = hactoSecret;
    process.env.META_VERIFY_TOKEN = "token-global-da-hacto";
    jest.spyOn(HandleMeta, "default").mockResolvedValue({ messages: 0, statuses: 0, unknownPhoneNumberIds: [] });
    company = await Company.create({ name: `Empresa-webhook-${stamp}`, status: true } as Company);
    clientConnection = await Whatsapp.create({
      name: `Cliente-${stamp}`,
      companyId: company.id,
      provider: "meta_cloud",
      status: "CONNECTED",
      phoneNumberId: clientPhoneId,
      ...resolveMetaCredentials({ provider: "meta_cloud", metaAppSecret: clientSecret })
    } as Whatsapp);
  });

  afterAll(async () => {
    process.env = originalEnv;
    jest.restoreAllMocks();
    await sequelize.close();
  });

  it("gera verify token e guarda o App Secret criptografado", () => {
    expect(clientConnection.metaVerifyToken).toMatch(/^hw_[0-9a-f]{36}$/);
    expect(clientConnection.metaAppSecret).not.toBe(clientSecret);
    expect(decrypt(clientConnection.metaAppSecret)).toBe(clientSecret);
  });

  it("o App Secret nunca sai para a tela/socket; só o indicador", () => {
    const plain = serializeWhatsappForSocket(clientConnection)!;
    expect(plain.metaAppSecret).toBeUndefined();
    expect(plain.hasMetaAppSecret).toBe(true);
    expect(plain.metaVerifyToken).toBe(clientConnection.metaVerifyToken);
  });

  it("aceita webhook assinado com o App Secret do app do cliente", async () => {
    const res = fakeRes();
    await MetaWebhookController.handle(signedRequest(body(clientPhoneId), clientSecret), res);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("continua aceitando o App Secret da Hacto (Embedded Signup / app da Hacto)", async () => {
    const res = fakeRes();
    await MetaWebhookController.handle(signedRequest(body(hactoPhoneId), hactoSecret), res);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("recusa assinatura com segredo errado ou sem assinatura", async () => {
    const wrong = fakeRes();
    await MetaWebhookController.handle(signedRequest(body(clientPhoneId), "segredo-falso"), wrong);
    expect(wrong.status).toHaveBeenCalledWith(401);

    const missing = fakeRes();
    await MetaWebhookController.handle(signedRequest(body(clientPhoneId), null), missing);
    expect(missing.status).toHaveBeenCalledWith(401);
  });

  it("o segredo de uma conexão não vale para o número de outra", async () => {
    const res = fakeRes();
    // Assinado com o segredo do cliente, mas citando um número que não é dele.
    await MetaWebhookController.handle(signedRequest(body(hactoPhoneId), clientSecret), res);
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("verificação do webhook aceita o token global e o token da conexão; recusa outros", async () => {
    const query = (token: string) => ({ query: { "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "123" } } as any);

    const global = fakeRes();
    await MetaWebhookController.verify(query("token-global-da-hacto"), global);
    expect(global.send).toHaveBeenCalledWith("123");

    const perConnection = fakeRes();
    await MetaWebhookController.verify(query(clientConnection.metaVerifyToken), perConnection);
    expect(perConnection.send).toHaveBeenCalledWith("123");

    const wrong = fakeRes();
    await MetaWebhookController.verify(query("hw_token_que_nao_existe_000000"), wrong);
    expect(wrong.status).toHaveBeenCalledWith(403);
  });
});

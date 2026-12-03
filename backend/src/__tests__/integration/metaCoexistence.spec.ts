/**
 * Embedded Signup da Meta com coexistência (app WhatsApp Business + Cloud
 * API no mesmo número), contra o Postgres de teste. Só a Graph API é
 * simulada (global.fetch). Mocks de Baileys/socket/wbot: ver metaCloudApi.spec.ts.
 */
jest.mock("@whiskeysockets/baileys", () => {
  const callableNoop: any = new Proxy(() => undefined, {
    get: (_target, prop) => {
      if (prop === "__esModule") return true;
      if (prop === "getContentType") {
        return (message: any) => {
          if (!message) return undefined;
          return Object.keys(message).find(key => !!message[key]);
        };
      }
      if (prop === "extractMessageContent") {
        return (message: any) => message;
      }
      if (prop === "jidNormalizedUser") {
        return (jid: string) => jid;
      }
      return callableNoop;
    }
  });
  return callableNoop;
});

jest.mock("../../libs/socket", () => {
  const chain: any = {
    to: () => chain,
    emit: () => chain
  };
  return { getIO: () => chain, initIO: jest.fn() };
});

jest.mock("../../libs/wbot", () => {
  const sessions: any[] = [];
  return {
    getWbot: jest.fn((id: number) => {
      const found = sessions.find(s => s.id === id);
      if (!found) throw new Error("ERR_WAPP_NOT_INITIALIZED");
      return found;
    }),
    // Usa a ponte real — só o registro de sessões é reimplementado, porque
    // libs/wbot.ts importa pacotes ESM do Baileys que o ts-jest não carrega.
    initMetaWASocket: jest.fn((whatsapp: any) => {
      const existing = sessions.find(s => s.id === whatsapp.id);
      if (existing) return { session: existing, isNew: false };
      const { createMetaSocket } = jest.requireActual(
        "../../services/Channels/MetaSocketAdapter"
      );
      const session = createMetaSocket(whatsapp);
      sessions.push(session);
      return { session, isNew: true };
    }),
    removeWbot: jest.fn(),
    restartWbot: jest.fn(),
    initWASocket: jest.fn(),
    initFakeWASocket: jest.fn()
  };
});

jest.mock("puppeteer", () => ({}));

import sequelize from "../../database";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import { decrypt } from "../../helpers/crypto";
import HandleMetaWebhookService from "../../services/Channels/HandleMetaWebhookService";
import * as MetaEmbeddedSignupController from "../../controllers/MetaEmbeddedSignupController";
import CompleteEmbeddedSignupService, {
  getEmbeddedSignupConfig
} from "../../services/Channels/MetaEmbeddedSignupService";

type GraphCall = { url: string; method: string; body: any };
const graphCalls: GraphCall[] = [];

const jsonResponse = (data: unknown, ok = true, status = 200): any => ({
  ok,
  status,
  headers: { get: () => "application/json" },
  text: async () => JSON.stringify(data)
});

// Estado da "Meta" simulada para cada teste.
const meta = {
  phoneNumberId: "",
  wabaId: "",
  isOnBizApp: true,
  syncAlreadyRequested: false,
  // Quando definido, a troca do code só aceita este redirect_uri (como a Meta real).
  acceptRedirect: undefined as string | undefined
};

const fakeGraphFetch = async (input: any, init: any = {}): Promise<any> => {
  const url = String(input);
  const method = init.method || "GET";
  let body: any = init.body;
  if (typeof body === "string") body = JSON.parse(body);
  graphCalls.push({ url, method, body });

  if (url.includes("/oauth/access_token")) {
    const sent = new URL(url).searchParams.get("redirect_uri");
    if (meta.acceptRedirect !== undefined && sent !== meta.acceptRedirect) {
      return jsonResponse(
        {
          error: {
            message:
              "Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request",
            code: 100,
            error_subcode: 36008
          }
        },
        false,
        400
      );
    }
    return jsonResponse({ access_token: "EAAG-business-token", token_type: "bearer" });
  }
  if (url.includes("/debug_token")) {
    return jsonResponse({
      data: { granular_scopes: [{ scope: "whatsapp_business_management", target_ids: [meta.wabaId] }] }
    });
  }
  if (method === "GET" && url.includes(`/${meta.wabaId}/phone_numbers`)) {
    return jsonResponse({ data: [{ id: meta.phoneNumberId }] });
  }
  if (method === "GET" && url.includes(`/${meta.phoneNumberId}?fields=`)) {
    return jsonResponse({
      id: meta.phoneNumberId,
      display_phone_number: "+55 43 99906-7309",
      verified_name: "Loja do Daniel",
      is_on_biz_app: meta.isOnBizApp,
      platform_type: "CLOUD_API"
    });
  }
  if (url.includes("/subscribed_apps")) {
    return jsonResponse(method === "POST" ? { success: true } : { data: [{ whatsapp_business_api_data: { name: "Hacto Desk" } }] });
  }
  if (url.endsWith("/smb_app_data")) {
    if (meta.syncAlreadyRequested) {
      return jsonResponse({ error: { message: "already requested", code: 135000 } }, false, 400);
    }
    return jsonResponse({ messaging_product: "whatsapp", request_id: `REQ-${body?.sync_type}` });
  }
  return jsonResponse({ id: "ok" });
};

const waitFor = async <T>(fn: () => Promise<T | null>, attempts = 40): Promise<T> => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const value = await fn();
    if (value) return value;
    // eslint-disable-next-line no-await-in-loop
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error("timeout aguardando condição");
};

const webhook = (field: string, phoneNumberId: string, value: Record<string, unknown>) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA",
      changes: [
        {
          field,
          value: {
            messaging_product: "whatsapp",
            metadata: { display_phone_number: "5543999067309", phone_number_id: phoneNumberId },
            ...value
          }
        }
      ]
    }
  ]
});

describe("Embedded Signup + coexistência (app WhatsApp Business)", () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };
  let plan: Plan;
  let company: Company;
  let otherCompany: Company;
  let whatsapp: Whatsapp;

  beforeAll(async () => {
    global.fetch = jest.fn(fakeGraphFetch) as any;
    process.env.META_APP_ID = "1108894661743803";
    process.env.META_ES_CONFIG_ID = "CONFIG123";
    process.env.META_APP_SECRET = "app-secret-de-teste";

    const stamp = Date.now();
    meta.phoneNumberId = `PNID${stamp}`;
    meta.wabaId = `WABA${stamp}`;
    plan = await Plan.create({ name: `Plano-coex-${stamp}`, users: 10, connections: 10, queues: 10, value: 0 } as Plan);
    company = await Company.create({ name: `Empresa-coex-${stamp}`, status: true, planId: plan.id } as Company);
    otherCompany = await Company.create({ name: `Outra-coex-${stamp}`, status: true, planId: plan.id } as Company);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    process.env = originalEnv;
    await sequelize.close();
  });

  beforeEach(() => {
    graphCalls.length = 0;
  });

  it("config só habilita o botão com App ID, config_id e App Secret", () => {
    expect(getEmbeddedSignupConfig()).toMatchObject({ enabled: true, appId: "1108894661743803", configId: "CONFIG123" });
    const secret = process.env.META_APP_SECRET;
    delete process.env.META_APP_SECRET;
    expect(getEmbeddedSignupConfig()).toMatchObject({ enabled: false, appId: undefined });
    process.env.META_APP_SECRET = secret;
  });

  it("config devolve os dados da empresa para pré-preencher a janela da Meta", async () => {
    await company.update({ email: "contato@loja.com.br", phone: "+55 (43) 99906-7309" });
    const json = jest.fn();
    const res: any = { status: jest.fn(() => ({ json })) };
    await MetaEmbeddedSignupController.config({ user: { companyId: company.id } } as any, res);
    expect(json.mock.calls[0][0]).toMatchObject({
      enabled: true,
      prefill: { name: company.name, email: "contato@loja.com.br", phone: { code: 55, number: "43999067309" } }
    });
  });

  it("onboarding em coexistência cria a conexão, inscreve o app e pede contatos e histórico", async () => {
    const result = await CompleteEmbeddedSignupService({
      code: "CODE-1",
      companyId: company.id,
      wabaId: meta.wabaId,
      phoneNumberId: meta.phoneNumberId
    });
    whatsapp = result.whatsapp;

    expect(result).toMatchObject({ created: true, coexistence: true });
    expect(whatsapp).toMatchObject({
      provider: "meta_cloud",
      phoneNumberId: meta.phoneNumberId,
      wabaId: meta.wabaId,
      number: "5543999067309",
      name: "Loja do Daniel"
    });
    // Token guardado criptografado.
    expect(whatsapp.token).not.toBe("EAAG-business-token");
    expect(decrypt(whatsapp.token)).toBe("EAAG-business-token");

    const exchange = graphCalls.find(c => c.url.includes("/oauth/access_token"));
    expect(exchange!.url).toContain("client_id=1108894661743803");
    expect(exchange!.url).toContain("code=CODE-1");
    expect(graphCalls.some(c => c.method === "POST" && c.url.endsWith(`/${meta.wabaId}/subscribed_apps`))).toBe(true);
    const syncs = graphCalls.filter(c => c.url.endsWith("/smb_app_data")).map(c => c.body.sync_type);
    expect(syncs).toEqual(["smb_app_state_sync", "history"]);
    // Coexistência não registra o número (ele já está registrado no app).
    expect(graphCalls.some(c => c.url.endsWith("/register"))).toBe(false);
  });

  it("refazer o fluxo com o mesmo número só renova o token (não duplica) e tolera sync já pedido", async () => {
    meta.syncAlreadyRequested = true;
    const result = await CompleteEmbeddedSignupService({ code: "CODE-2", companyId: company.id });
    meta.syncAlreadyRequested = false;

    expect(result.created).toBe(false);
    expect(result.whatsapp.id).toBe(whatsapp.id);
    // Sem IDs na mensagem do popup: descobriu pelo debug_token e pela lista de números.
    expect(graphCalls.some(c => c.url.includes("/debug_token"))).toBe(true);
    expect(await Whatsapp.count({ where: { phoneNumberId: meta.phoneNumberId } })).toBe(1);
  });

  it("repassa o redirect_uri da página do painel na troca do code, mas recusa outro site", async () => {
    process.env.FRONTEND_URL = "https://whats.hacker.ind.br";
    await CompleteEmbeddedSignupService({
      code: "CODE-R1",
      companyId: company.id,
      wabaId: meta.wabaId,
      phoneNumberId: meta.phoneNumberId,
      redirectUri: "https://whats.hacker.ind.br/connections?x=1"
    });
    const exchange = graphCalls.find(c => c.url.includes("/oauth/access_token"));
    expect(decodeURIComponent(exchange!.url)).toContain("redirect_uri=https://whats.hacker.ind.br/connections");
    expect(exchange!.url).not.toContain("x%3D1");

    graphCalls.length = 0;
    await CompleteEmbeddedSignupService({
      code: "CODE-R2",
      companyId: company.id,
      wabaId: meta.wabaId,
      phoneNumberId: meta.phoneNumberId,
      redirectUri: "https://site-malicioso.com/x"
    });
    const second = graphCalls.find(c => c.url.includes("/oauth/access_token"));
    expect(second!.url).not.toContain("redirect_uri");
  });

  it("usa o redirect_uri que o SDK pôs no popup, tentando com e sem o fragmento", async () => {
    const fromPopup = "https://staticxx.facebook.com/x/connect/xd_arbiter/?version=46#cb=f1a2&domain=whats.hacker.ind.br";
    meta.acceptRedirect = "https://staticxx.facebook.com/x/connect/xd_arbiter/?version=46";
    try {
      await CompleteEmbeddedSignupService({
        code: "CODE-POPUP",
        companyId: company.id,
        wabaId: meta.wabaId,
        phoneNumberId: meta.phoneNumberId,
        redirectUri: "https://whats.hacker.ind.br/connections",
        popupRedirectUris: [fromPopup, "https://evil.example.com/cb"]
      });
    } finally {
      meta.acceptRedirect = undefined;
    }
    const tried = graphCalls
      .filter(c => c.url.includes("/oauth/access_token"))
      .map(c => new URL(c.url).searchParams.get("redirect_uri"));
    // 1º o valor completo do popup (recusado), 2º sem o fragmento (aceito). O site estranho nunca é usado.
    expect(tried).toEqual([fromPopup, "https://staticxx.facebook.com/x/connect/xd_arbiter/?version=46"]);
  });

  it("sem nenhum redirect_uri aceito, tenta omitido e vazio e devolve o erro da Meta", async () => {
    meta.acceptRedirect = "nunca-bate";
    const before = graphCalls.length;
    // Sem candidato válido: tenta página, omitido e vazio e desiste com o erro da Meta.
    await expect(
      CompleteEmbeddedSignupService({ code: "CODE-X", companyId: company.id, wabaId: meta.wabaId, phoneNumberId: meta.phoneNumberId })
    ).rejects.toMatchObject({ message: expect.stringContaining("redirect_uri") });
    meta.acceptRedirect = undefined;
    const tries = graphCalls.slice(before).filter(c => c.url.includes("/oauth/access_token")).length;
    expect(tries).toBe(2); // omitido e vazio
  });

  it("o mesmo número não pode ser conectado por outra empresa", async () => {
    await expect(
      CompleteEmbeddedSignupService({
        code: "CODE-3",
        companyId: otherCompany.id,
        wabaId: meta.wabaId,
        phoneNumberId: meta.phoneNumberId
      })
    ).rejects.toMatchObject({ message: "ERR_META_NUMBER_IN_USE", statusCode: 409 });
  });

  it("smb_app_state_sync cria contatos e só melhora o nome que ainda é o número", async () => {
    const existing = await Contact.create({
      name: "5543988887777",
      number: "5543988887777",
      companyId: company.id,
      isGroup: false
    } as Contact);
    const named = await Contact.create({
      name: "Nome do atendente",
      number: "5543977776666",
      companyId: company.id,
      isGroup: false
    } as Contact);

    await HandleMetaWebhookService(
      webhook("smb_app_state_sync", meta.phoneNumberId, {
        state_sync: [
          { type: "contact", action: "add", contact: { full_name: "Maria Silva", phone_number: "5543955554444" } },
          { type: "contact", action: "add", contact: { full_name: "João Agenda", phone_number: "5543988887777" } },
          { type: "contact", action: "add", contact: { full_name: "Outro Nome", phone_number: "5543977776666" } },
          { type: "contact", action: "remove", contact: { phone_number: "5543900000000" } }
        ]
      })
    );

    const maria = await Contact.findOne({ where: { companyId: company.id, number: "5543955554444" } });
    expect(maria!.name).toBe("Maria Silva");
    expect((await existing.reload()).name).toBe("João Agenda");
    expect((await named.reload()).name).toBe("Nome do atendente");
    expect(await Contact.count({ where: { companyId: company.id, number: "5543900000000" } })).toBe(0);
  });

  it("mensagem enviada pelo app do celular (eco) entra no ticket como mensagem da empresa", async () => {
    const echoId = `wamid.ECHO1-${Date.now()}`;
    await HandleMetaWebhookService(
      webhook("smb_message_echoes", meta.phoneNumberId, {
        message_echoes: [
          {
            from: "5543999067309",
            to: "5543911112222",
            id: echoId,
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: "text",
            text: { body: "Respondi pelo celular" }
          },
          { from: "5543999067309", id: "wamid.ECHO_BSUID", timestamp: "1", type: "text", text: { body: "sem to" } }
        ]
      })
    );

    const echo = await waitFor(() => Message.findOne({ where: { id: echoId, companyId: company.id } }));
    expect(echo).toMatchObject({ fromMe: true, body: "Respondi pelo celular" });
    const ticket = await Ticket.findByPk(echo.ticketId, { include: ["contact"] });
    expect((ticket as any).contact.number).toBe("5543911112222");
    expect(await Message.count({ where: { id: "wamid.ECHO_BSUID" } })).toBe(0);
  });

  it("history importa conversas antigas em ticket fechado, sem duplicar no reenvio", async () => {
    const base = Math.floor(Date.now() / 1000) - 86400 * 10 - Math.floor(Math.random() * 1000);
    const historyValue = {
      history: [
        {
          metadata: { phase: 1, chunk_order: 1, progress: 100 },
          threads: [
            {
              id: "5543933334444",
              context: { wa_id: "5543933334444", username: "Cliente Antigo" },
              messages: [
                { from: "5543933334444", id: `wamid.H1-${base}`, timestamp: String(base), type: "text", text: { body: "Oi, tem horário?" }, history_context: { status: "read" } },
                { from: "5543999067309", to: "5543933334444", id: `wamid.H2-${base}`, timestamp: String(base + 60), type: "text", text: { body: "Tenho sim, às 14h" }, history_context: { status: "read" } },
                { from: "5543933334444", id: `wamid.H3-${base}`, timestamp: String(base + 120), type: "image", image: { caption: "comprovante" }, history_context: { status: "delivered" } }
              ]
            }
          ]
        }
      ]
    };

    await HandleMetaWebhookService(webhook("history", meta.phoneNumberId, historyValue));
    await HandleMetaWebhookService(webhook("history", meta.phoneNumberId, historyValue));

    const contact = await Contact.findOne({ where: { companyId: company.id, number: "5543933334444" } });
    expect(contact!.name).toBe("Cliente Antigo");
    const tickets = await Ticket.findAll({ where: { contactId: contact!.id, companyId: company.id } });
    expect(tickets).toHaveLength(1);
    expect(tickets[0].status).toBe("closed");

    const messages = await Message.findAll({ where: { ticketId: tickets[0].id }, order: [["createdAt", "ASC"]] });
    expect(messages.map(m => [m.body, m.fromMe])).toEqual([
      ["Oi, tem horário?", false],
      ["Tenho sim, às 14h", true],
      ["📷 Imagem (histórico): comprovante", false]
    ]);
    expect(messages[1].ack).toBe(4);
    expect(new Date(messages[0].createdAt).getTime()).toBe(base * 1000);
  });

  it("history recusado pelo cliente (2593109) não quebra nada", async () => {
    const result = await HandleMetaWebhookService(
      webhook("history", meta.phoneNumberId, {
        history: [{ errors: [{ code: 2593109, title: "History sync is turned off by the business from the WhatsApp Business App" }] }]
      })
    );
    expect(result.messages).toBe(0);
  });
});

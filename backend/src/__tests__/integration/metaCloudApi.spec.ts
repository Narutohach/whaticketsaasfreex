/**
 * Ponta a ponta da API oficial (Meta Cloud API) contra o Postgres de teste:
 * webhook -> contato/ticket/mensagem, resposta do atendente -> Graph API +
 * Message gravada, status -> ack, mídia recebida e 9º dígito brasileiro.
 *
 * Só a Graph API é simulada (global.fetch). O pipeline (HandleMetaWebhook,
 * MetaSocketAdapter, wbotMessageListener, CreateMessageService) é o real.
 * Ver simulateIncomingMessage.spec.ts para o porquê dos mocks de Baileys,
 * socket e libs/wbot.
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
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import { encrypt } from "../../helpers/crypto";
import HandleMetaWebhookService from "../../services/Channels/HandleMetaWebhookService";
import SendWhatsAppMessage from "../../services/WbotServices/SendWhatsAppMessage";
import {
  assertMetaWindowOpen,
  getMetaWindow,
  SendMetaTemplateService
} from "../../services/Channels/MetaWindowService";
import ValidateMetaCampaign from "../../services/CampaignService/ValidateMetaCampaign";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

type GraphCall = { url: string; method: string; body: any };
const graphCalls: GraphCall[] = [];
let outCounter = 0;

// O ambiente de teste do Jest não expõe Response/Headers globais; o provider
// só usa ok/status/text/arrayBuffer/headers.get, então um objeto basta.
const fakeResponse = (payload: Buffer | string, contentType: string): any => ({
  ok: true,
  status: 200,
  headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? contentType : null) },
  text: async () => payload.toString(),
  arrayBuffer: async () => {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
});

const jsonResponse = (data: unknown) => fakeResponse(JSON.stringify(data), "application/json");

const fakeGraphFetch = async (input: any, init: any = {}): Promise<any> => {
  const url = String(input);
  const method = init.method || "GET";
  let body: any = init.body;
  if (typeof body === "string") body = JSON.parse(body);
  graphCalls.push({ url, method, body });

  if (url.startsWith("https://lookaside.example/")) {
    return fakeResponse(JPEG, "image/jpeg");
  }
  if (method === "POST" && url.endsWith("/messages")) {
    if (body?.status === "read") return jsonResponse({ success: true });
    outCounter += 1;
    return jsonResponse({ messages: [{ id: `wamid.OUT${outCounter}` }] });
  }
  if (method === "POST" && url.endsWith("/media")) {
    return jsonResponse({ id: "UPLOADED_MEDIA" });
  }
  if (method === "GET" && url.includes("/WABA/message_templates")) {
    return jsonResponse({
      data: [
        {
          name: "boas_vindas",
          language: "pt_BR",
          status: "APPROVED",
          components: [{ type: "BODY", text: "Olá {{1}}, tudo bem?" }]
        }
      ]
    });
  }
  if (method === "GET" && /\/IN_MEDIA_1$/.test(url)) {
    return jsonResponse({ url: "https://lookaside.example/IN_MEDIA_1", mime_type: "image/jpeg" });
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

const webhook = (phoneNumberId: string, value: Record<string, unknown>) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "WABA",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: { display_phone_number: "551130000000", phone_number_id: phoneNumberId },
            ...value
          }
        }
      ]
    }
  ]
});

describe("Meta Cloud API — ponta a ponta", () => {
  const originalFetch = global.fetch;
  let company: Company;
  let whatsapp: Whatsapp;
  let phoneNumberId: string;

  beforeAll(async () => {
    global.fetch = jest.fn(fakeGraphFetch) as any;
    phoneNumberId = `PNID${Date.now()}`;
    company = await Company.create({ name: `Empresa-meta-${Date.now()}`, status: true } as Company);
    whatsapp = await Whatsapp.create({
      name: `Conexao-meta-${Date.now()}`,
      companyId: company.id,
      provider: "meta_cloud",
      status: "CONNECTED",
      phoneNumberId,
      wabaId: "WABA",
      token: encrypt("EAAG-test-token"),
      apiVersion: "v20.0"
    } as Whatsapp);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    await sequelize.close();
  });

  it("mensagem recebida no webhook vira contato, ticket e Message", async () => {
    const result = await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        contacts: [{ wa_id: "5511912345678", profile: { name: "Cliente Meta" } }],
        messages: [
          {
            id: "wamid.IN1",
            from: "5511912345678",
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: "text",
            text: { body: "Olá pela API oficial" }
          }
        ]
      })
    );
    expect(result.messages).toBe(1);

    const message = await waitFor(() => Message.findOne({ where: { id: "wamid.IN1", companyId: company.id } }));
    expect(message).toMatchObject({ body: "Olá pela API oficial", fromMe: false });

    const contact = await Contact.findOne({ where: { companyId: company.id, number: "5511912345678" } });
    expect(contact?.name).toBe("Cliente Meta");

    const ticket = await Ticket.findByPk(message.ticketId);
    expect(ticket).toMatchObject({ whatsappId: whatsapp.id, contactId: contact!.id });
  });

  it("resposta do atendente sai pela Graph API e fica gravada no chat", async () => {
    const contact = await Contact.findOne({ where: { companyId: company.id, number: "5511912345678" } });
    const ticket = await Ticket.findOne({
      where: { contactId: contact!.id, companyId: company.id },
      include: ["contact", "whatsapp"]
    });
    const quoted = await Message.findByPk("wamid.IN1");

    graphCalls.length = 0;
    const sent = await SendWhatsAppMessage({ body: "Resposta do atendente", ticket: ticket!, quotedMsg: quoted! });

    const call = graphCalls.find(c => c.method === "POST" && c.url.endsWith(`/${phoneNumberId}/messages`));
    expect(call?.url).toContain("/v23.0/");
    expect(call?.body).toMatchObject({
      to: "5511912345678",
      type: "text",
      text: { body: "Resposta do atendente" },
      context: { message_id: "wamid.IN1" }
    });

    const persisted = await Message.findByPk(sent.key.id);
    expect(persisted).toMatchObject({ body: "Resposta do atendente", fromMe: true, ticketId: ticket!.id });
  });

  it("status do webhook atualiza o ack da mensagem enviada", async () => {
    const sentMsg = await Message.findOne({
      where: { companyId: company.id, fromMe: true },
      order: [["createdAt", "DESC"]]
    });

    await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        statuses: [{ id: sentMsg!.id, status: "read", recipient_id: "5511912345678", timestamp: "1" }]
      })
    );

    await waitFor(async () => {
      const reloaded = await Message.findByPk(sentMsg!.id);
      return reloaded?.ack === 4 ? reloaded : null;
    });
  });

  it("status 'failed' marca a mensagem como não entregue, com o motivo, e não volta atrás", async () => {
    const previous = await Message.findOne({
      where: { companyId: company.id, fromMe: true },
      order: [["createdAt", "DESC"]]
    });
    const failedMsg = await Message.create({
      id: `wamid.FAIL${Date.now()}`,
      body: "Resposta que a Meta não entregou",
      fromMe: true,
      read: true,
      ack: 0,
      ticketId: previous!.ticketId,
      contactId: previous!.contactId,
      companyId: company.id
    } as Message);

    await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        statuses: [
          {
            id: failedMsg.id,
            status: "failed",
            recipient_id: "5511912345678",
            timestamp: "1",
            errors: [{ code: 130497, title: "Business account is restricted from messaging users in this country." }]
          }
        ]
      })
    );

    const failed = await waitFor(async () => {
      const reloaded = await Message.findByPk(failedMsg.id);
      return reloaded?.ack === -1 ? reloaded : null;
    });
    expect(failed.deliveryError).toContain("código 130497");

    // "sent" atrasado (webhooks chegam fora de ordem) não desfaz a falha.
    await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        statuses: [{ id: failedMsg.id, status: "sent", recipient_id: "5511912345678", timestamp: "2" }]
      })
    );
    await new Promise(resolve => setTimeout(resolve, 1500));
    const after = await Message.findByPk(failedMsg.id);
    expect(after!.ack).toBe(-1);
  });

  it("imagem recebida é baixada da Graph API e gravada como mídia", async () => {
    await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        contacts: [{ wa_id: "5511912345678", profile: { name: "Cliente Meta" } }],
        messages: [
          {
            id: "wamid.IMG1",
            from: "5511912345678",
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: "image",
            image: { id: "IN_MEDIA_1", mime_type: "image/jpeg", caption: "minha foto" }
          }
        ]
      })
    );

    const message = await waitFor(() => Message.findOne({ where: { id: "wamid.IMG1", companyId: company.id } }));
    expect(message.mediaType).toBe("image");
    expect(message.body).toBe("minha foto");
    expect(message.getDataValue("mediaUrl")).toBeTruthy();
    expect(graphCalls.some(c => c.url === "https://lookaside.example/IN_MEDIA_1")).toBe(true);
  });

  it("wa_id sem o 9º dígito cai no contato já cadastrado com 13 dígitos", async () => {
    await Contact.create({
      name: "Cadastrado no painel",
      number: "5521987654321",
      companyId: company.id,
      isGroup: false
    } as Contact);

    await HandleMetaWebhookService(
      webhook(phoneNumberId, {
        contacts: [{ wa_id: "552187654321", profile: { name: "Sem nove" } }],
        messages: [
          {
            id: "wamid.BR9",
            from: "552187654321",
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: "text",
            text: { body: "oi" }
          }
        ]
      })
    );

    const message = await waitFor(() => Message.findOne({ where: { id: "wamid.BR9", companyId: company.id } }));
    const contact = await Contact.findByPk(message.contactId);
    expect(contact?.number).toBe("5521987654321");
    expect(await Contact.count({ where: { companyId: company.id, number: "552187654321" } })).toBe(0);
  });

  it("janela de 24h: aberta após mensagem do cliente, fechada sem nenhuma", async () => {
    const contact = await Contact.findOne({ where: { companyId: company.id, number: "5511912345678" } });
    const ticket = await Ticket.findOne({ where: { contactId: contact!.id, companyId: company.id } });
    const window = await getMetaWindow(ticket!);
    expect(window).toMatchObject({ isMeta: true, open: true });

    const later = new Date(Date.now() + 25 * 60 * 60 * 1000);
    expect((await getMetaWindow(ticket!, later)).open).toBe(false);

    const silent = await Contact.create({
      name: "Nunca escreveu",
      number: "5531900000001",
      companyId: company.id,
      isGroup: false
    } as Contact);
    const coldTicket = await Ticket.create({
      contactId: silent.id,
      companyId: company.id,
      whatsappId: whatsapp.id,
      status: "open"
    } as Ticket);
    await expect(assertMetaWindowOpen(coldTicket)).rejects.toMatchObject({
      message: "ERR_META_24H_WINDOW_CLOSED"
    });
  });

  it("template sai pela Graph API e o texto renderizado fica no histórico", async () => {
    const contact = await Contact.findOne({ where: { companyId: company.id, number: "5531900000001" } });
    const ticket = await Ticket.findOne({
      where: { contactId: contact!.id, companyId: company.id },
      include: ["contact", "whatsapp"]
    });

    graphCalls.length = 0;
    const sent = await SendMetaTemplateService({
      ticket: ticket!,
      templateName: "boas_vindas",
      language: "pt_BR",
      components: [{ type: "body", parameters: [{ type: "text", text: "Ana" }] }]
    });

    const call = graphCalls.find(c => c.method === "POST" && c.url.endsWith("/messages"));
    expect(call?.body).toMatchObject({
      to: "5531900000001",
      type: "template",
      template: { name: "boas_vindas", language: { code: "pt_BR" } }
    });
    const persisted = await Message.findByPk(sent.key.id);
    expect(persisted).toMatchObject({ body: "Olá Ana, tudo bem?", fromMe: true });
  });

  it("campanha em conexão Meta exige template e não aceita confirmação", async () => {
    await expect(ValidateMetaCampaign({ whatsappId: whatsapp.id })).rejects.toMatchObject({
      message: "ERR_META_CAMPAIGN_TEMPLATE_REQUIRED"
    });
    await expect(
      ValidateMetaCampaign({
        whatsappId: whatsapp.id,
        templateName: "boas_vindas",
        templateLanguage: "pt_BR",
        confirmation: true
      })
    ).rejects.toMatchObject({ message: "ERR_META_CAMPAIGN_CONFIRMATION_NOT_SUPPORTED" });

    const ok = await ValidateMetaCampaign({
      whatsappId: whatsapp.id,
      templateName: "boas_vindas",
      templateLanguage: "pt_BR",
      templateVariables: ["{nome}"]
    });
    expect(ok.templateVariables).toBe('["{nome}"]');
  });
});

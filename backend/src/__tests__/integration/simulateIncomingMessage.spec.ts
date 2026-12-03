// wbotMessageListener.ts (importado transitivamente por
// SimulateIncomingMessageService) usa getContentType(msg.message) do Baileys
// para descobrir o tipo da mensagem. O mock global de @whiskeysockets/baileys
// (jest.config.js -> moduleNameMapper) devolve um proxy que sempre retorna
// undefined para qualquer chamada — bom o suficiente para não quebrar o
// import em outros testes, mas isso faz handleMessage descartar toda
// mensagem como inválida antes mesmo de processar. Este teste precisa de um
// getContentType real (mensagens fake só usam `conversation`, então uma
// reimplementação mínima basta) — sobrescrever aqui localmente tem prioridade
// sobre o moduleNameMapper só para este arquivo de teste.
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
      // extractMessageContent só desembrulha ephemeral/viewOnce; para uma
      // mensagem simples de texto (sem wrapper) é a identidade — usada por
      // getQuotedMessageId para checar se a mensagem enviada cita outra.
      if (prop === "extractMessageContent") {
        return (message: any) => message;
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

// libs/wbot.ts importa makeWASocket/@rodrigogs/baileys-store no topo do
// arquivo — pacotes ESM que o ts-jest não consegue parsear (mesmo problema
// documentado em __tests__/integration/helpers/testServer.ts). Não dá para
// importar o initFakeWASocket real aqui; este mock reimplementa só o
// suficiente do stub (sessions em memória + sendMessage/profilePictureUrl)
// para exercitar o pipeline real de handleMessage sem tocar em Baileys.
jest.mock("../../libs/wbot", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { EventEmitter } = require("events");
  const sessions: any[] = [];
  return {
    getWbot: jest.fn((id: number) => {
      const found = sessions.find(s => s.id === id);
      if (!found) throw new Error("ERR_WAPP_NOT_INITIALIZED");
      return found;
    }),
    initFakeWASocket: jest.fn((whatsapp: any) => {
      const existing = sessions.find(s => s.id === whatsapp.id);
      if (existing) return existing;
      const ev = new EventEmitter();
      const fake = {
        id: whatsapp.id,
        ev,
        // Espelha initFakeWASocket real (libs/wbot.ts): sendMessage não
        // persiste nada sozinho, só "ecoa" a mensagem via messages.upsert —
        // é esse eco que wbotMessageListener escuta e persiste, tanto pra
        // resposta do atendente quanto pra simulação de mensagem recebida.
        sendMessage: async (jid: string, content: any) => {
          const sentMessage = {
            key: {
              remoteJid: jid,
              fromMe: true,
              id: `FAKE_${Date.now()}_${Math.floor(Math.random() * 100000)}`
            },
            message: {
              conversation: typeof content?.text === "string" ? content.text : ""
            },
            messageTimestamp: Math.floor(Date.now() / 1000),
            status: 2
          };
          // Espera os listeners terminarem (ver comentário equivalente em
          // libs/wbot.ts) — senão duas mensagens seguidas do FlowEngine
          // podem persistir fora de ordem.
          const listeners = ev.listeners("messages.upsert");
          await Promise.all(
            listeners.map((listener: any) =>
              listener({ messages: [sentMessage], type: "notify" })
            )
          );
          return sentMessage;
        },
        profilePictureUrl: async () => {
          throw new Error("ERR_FAKE_SESSION_NO_PROFILE_PIC");
        },
        groupMetadata: async () => {
          throw new Error("ERR_FAKE_SESSION_NO_GROUPS");
        },
        logout: async () => {},
        ws: { close: () => {} }
      };
      sessions.push(fake);
      return fake;
    }),
    removeWbot: jest.fn(),
    restartWbot: jest.fn(),
    initWASocket: jest.fn()
  };
});

// providers.ts (integração de boleto/IXC, importado transitivamente por
// wbotMessageListener.ts) usa puppeteer, que neste ambiente de teste não tem
// o Chromium baixado — mesmo mock de helpers/testServer.ts.
jest.mock("puppeteer", () => ({}));

import sequelize from "../../database";
import Company from "../../models/Company";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import SimulateIncomingMessageService from "../../services/WbotServices/SimulateIncomingMessageService";
import DeleteWhatsAppService from "../../services/WhatsappService/DeleteWhatsAppService";
import Flow from "../../models/Flow";
import FlowSession from "../../models/FlowSession";
import Queue from "../../models/Queue";
import { initFakeWASocket } from "../../libs/wbot";
import { wbotMessageListener } from "../../services/WbotServices/wbotMessageListener";

describe("SimulateIncomingMessageService — número de teste (fake)", () => {
  afterAll(async () => {
    await sequelize.close();
  });

  it("cria contato de teste, ticket e mensagem sem tocar em Baileys real", async () => {
    const company = await Company.create({
      name: `Empresa-fake-${Date.now()}`,
      status: true
    } as Company);

    const whatsapp = await Whatsapp.create({
      name: `Conexao-fake-${Date.now()}`,
      companyId: company.id,
      provider: "fake",
      status: "CONNECTED"
    } as Whatsapp);

    await SimulateIncomingMessageService({
      whatsappId: whatsapp.id,
      companyId: company.id,
      contactName: "Cliente Teste 1",
      body: "Olá, isso é uma mensagem de teste"
    });

    const contact = await Contact.findOne({
      where: { companyId: company.id, isFake: true }
    });
    expect(contact).toMatchObject({
      name: "Cliente Teste 1",
      isFake: true,
      whatsappId: whatsapp.id
    });

    const ticket = await Ticket.findOne({
      where: { contactId: contact!.id, companyId: company.id, whatsappId: whatsapp.id }
    });
    expect(ticket).not.toBeNull();

    const message = await Message.findOne({
      where: { ticketId: ticket!.id, companyId: company.id }
    });
    expect(message).toMatchObject({
      body: "Olá, isso é uma mensagem de teste",
      fromMe: false
    });
  });

  it("persiste a resposta do atendente enviada via wbot.sendMessage (eco messages.upsert)", async () => {
    // Regressão: SendWhatsAppMessage só chama wbot.sendMessage e devolve o
    // resultado — quem persiste é o eco via messages.upsert que o Baileys
    // real dispara sozinho. Sem wbotMessageListener conectado ao socket
    // fake, uma resposta do atendente nunca virava Message no banco.
    const company = await Company.create({
      name: `Empresa-echo-${Date.now()}`,
      status: true
    } as Company);

    const whatsapp = await Whatsapp.create({
      name: `Conexao-echo-${Date.now()}`,
      companyId: company.id,
      provider: "fake",
      status: "CONNECTED"
    } as Whatsapp);

    await SimulateIncomingMessageService({
      whatsappId: whatsapp.id,
      companyId: company.id,
      contactName: "Cliente Teste Echo",
      body: "Preciso de ajuda"
    });

    const contact = await Contact.findOne({
      where: { companyId: company.id, isFake: true, whatsappId: whatsapp.id }
    });
    const ticket = await Ticket.findOne({
      where: { contactId: contact!.id, companyId: company.id }
    });

    const wbot = initFakeWASocket(whatsapp as any);
    await wbotMessageListener(wbot, company.id);
    await wbot.sendMessage(`${contact!.number}@s.whatsapp.net`, {
      text: "Claro, pode me passar o número do pedido?"
    });

    // O eco é processado de forma assíncrona (mesmo comportamento do
    // Baileys real, onde messages.upsert chega bem depois de sendMessage
    // resolver) — não tem promise pra aguardar, então faz polling com um
    // teto de tempo em vez de um número fixo de ticks.
    let agentMessage: Message | null = null;
    for (let attempt = 0; attempt < 30 && !agentMessage; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => setTimeout(resolve, 50));
      // eslint-disable-next-line no-await-in-loop
      agentMessage = await Message.findOne({
        where: { ticketId: ticket!.id, companyId: company.id, fromMe: true }
      });
    }
    expect(agentMessage).toMatchObject({
      body: "Claro, pode me passar o número do pedido?",
      fromMe: true
    });
  });

  it("apaga contatos, tickets e mensagens ao excluir a conexão fake", async () => {
    const company = await Company.create({
      name: `Empresa-cascade-${Date.now()}`,
      status: true
    } as Company);

    const whatsapp = await Whatsapp.create({
      name: `Conexao-cascade-${Date.now()}`,
      companyId: company.id,
      provider: "fake",
      status: "CONNECTED"
    } as Whatsapp);

    await SimulateIncomingMessageService({
      whatsappId: whatsapp.id,
      companyId: company.id,
      contactName: "Cliente Cascade",
      body: "Vou ser apagado"
    });

    const contact = await Contact.findOne({
      where: { companyId: company.id, isFake: true, whatsappId: whatsapp.id }
    });
    const ticket = await Ticket.findOne({
      where: { contactId: contact!.id, companyId: company.id }
    });
    const message = await Message.findOne({
      where: { ticketId: ticket!.id, companyId: company.id }
    });
    // Confere que existia algo pra apagar antes de excluir a conexão.
    expect(contact).not.toBeNull();
    expect(ticket).not.toBeNull();
    expect(message).not.toBeNull();

    await DeleteWhatsAppService(String(whatsapp.id));

    expect(await Contact.findByPk(contact!.id)).toBeNull();
    expect(await Ticket.findByPk(ticket!.id)).toBeNull();
    expect(await Message.findByPk(message!.id)).toBeNull();
    expect(await Whatsapp.findByPk(whatsapp.id)).toBeNull();
  });

  it(
    "um fluxo com loop (condição sempre verdadeira) para com segurança no limite de passos, sem travar",
    async () => {
      const company = await Company.create({
        name: `Empresa-loop-${Date.now()}`,
        status: true
      } as Company);

      const whatsapp = await Whatsapp.create({
        name: `Conexao-loop-${Date.now()}`,
        companyId: company.id,
        provider: "fake",
        status: "CONNECTED"
      } as Whatsapp);

      // condição compara uma variável nunca definida (undefined) com "" —
      // dá "equals" verdadeiro sempre, então cond-1 sempre volta pro msg-1:
      // um loop genuíno, sem nenhuma saída, exatamente o cenário que
      // MAX_STEPS_PER_MESSAGE precisa conter.
      const flow = await Flow.create({
        name: `Flow-loop-${Date.now()}`,
        companyId: company.id,
        isActive: true,
        nodes: [
          { id: "start-1", type: "start", position: { x: 0, y: 0 }, data: { label: "Início" } },
          { id: "msg-1", type: "message", position: { x: 200, y: 0 }, data: { text: "Girando..." } },
          {
            id: "cond-1",
            type: "condition",
            position: { x: 400, y: 0 },
            data: { variableName: "nunca_definida", operator: "equals", value: "" }
          }
        ],
        edges: [
          { id: "e1", source: "start-1", target: "msg-1" },
          { id: "e2", source: "msg-1", target: "cond-1" },
          { id: "e3", source: "cond-1", target: "msg-1", sourceHandle: "true" }
        ]
      } as unknown as Flow);

      const queue = await Queue.create({
        name: `Fila-loop-${Date.now()}`,
        color: "#000000",
        companyId: company.id,
        flowId: flow.id
      } as Queue);

      await whatsapp.$add("queues", queue);

      // SimulateIncomingMessageService cria a sessão fake sozinho se
      // precisar, mas só StartWhatsAppSession (não chamado neste teste)
      // conecta o wbotMessageListener nela — sem isso, os envios do node
      // "message" (via SendWhatsAppMessage -> wbot.sendMessage) nunca
      // seriam ecoados/persistidos, mesmo com o loop girando direitinho.
      const wbot = initFakeWASocket(whatsapp as any);
      await wbotMessageListener(wbot, company.id);

      await SimulateIncomingMessageService({
        whatsappId: whatsapp.id,
        companyId: company.id,
        contactName: "Loop Tester",
        body: "oi"
      });

      const contact = await Contact.findOne({
        where: { companyId: company.id, isFake: true, whatsappId: whatsapp.id }
      });
      const ticket = await Ticket.findOne({
        where: { contactId: contact!.id, companyId: company.id }
      });

      const session = await FlowSession.findOne({ where: { ticketId: ticket!.id } });
      expect(session?.status).toBe("stopped");

      const botMessages = await Message.findAll({
        where: { ticketId: ticket!.id, companyId: company.id, fromMe: true }
      });
      // MAX_STEPS_PER_MESSAGE = 25 e cada volta do loop consome 2 passos
      // (message + condition) — o motor tem que ter mandado várias mensagens
      // (provando que o loop girou de verdade) mas parado bem antes de
      // virar um loop infinito de verdade.
      expect(botMessages.length).toBeGreaterThan(5);
      expect(botMessages.length).toBeLessThan(20);
    },
    20000
  );

  it(
    "conexão com 1 fila envia a saudação da fila na entrada do cliente",
    async () => {
      const company = await Company.create({
        name: `Empresa-1fila-${Date.now()}`,
        status: true
      } as Company);

      const whatsapp = await Whatsapp.create({
        name: `Conexao-1fila-${Date.now()}`,
        companyId: company.id,
        provider: "fake",
        status: "CONNECTED"
      } as Whatsapp);

      const queue = await Queue.create({
        name: `Fila-unica-${Date.now()}`,
        color: "#000000",
        companyId: company.id,
        greetingMessage: "Olá {{firstName}}, bem-vindo ao suporte!"
      } as Queue);

      await whatsapp.$add("queues", queue);

      const wbot = initFakeWASocket(whatsapp as any);
      await wbotMessageListener(wbot, company.id);

      await SimulateIncomingMessageService({
        whatsappId: whatsapp.id,
        companyId: company.id,
        contactName: "Maria Teste",
        body: "oi"
      });

      const contact = await Contact.findOne({
        where: { companyId: company.id, isFake: true, whatsappId: whatsapp.id }
      });
      const ticket = await Ticket.findOne({
        where: { contactId: contact!.id, companyId: company.id }
      });

      expect(ticket!.queueId).toBe(queue.id);

      const greetings = (
        await Message.findAll({
          where: { ticketId: ticket!.id, companyId: company.id, fromMe: true }
        })
      ).filter(m => m.body.includes("bem-vindo ao suporte"));

      expect(greetings).toHaveLength(1);
      expect(greetings[0].body).toContain("Olá Maria, bem-vindo ao suporte!");
    },
    20000
  );

  it("rejeita simular mensagem em conexão que não é do tipo fake", async () => {
    const company = await Company.create({
      name: `Empresa-real-${Date.now()}`,
      status: true
    } as Company);

    const whatsapp = await Whatsapp.create({
      name: `Conexao-real-${Date.now()}`,
      companyId: company.id,
      provider: "baileys"
    } as Whatsapp);

    await expect(
      SimulateIncomingMessageService({
        whatsappId: whatsapp.id,
        companyId: company.id,
        contactName: "Cliente Teste 2",
        body: "Teste"
      })
    ).rejects.toMatchObject({ message: "ERR_WAPP_NOT_FAKE_PROVIDER" });
  });

  it("rejeita corpo de mensagem vazio", async () => {
    const company = await Company.create({
      name: `Empresa-vazia-${Date.now()}`,
      status: true
    } as Company);

    const whatsapp = await Whatsapp.create({
      name: `Conexao-vazia-${Date.now()}`,
      companyId: company.id,
      provider: "fake",
      status: "CONNECTED"
    } as Whatsapp);

    await expect(
      SimulateIncomingMessageService({
        whatsappId: whatsapp.id,
        companyId: company.id,
        contactName: "Cliente Teste 3",
        body: "   "
      })
    ).rejects.toMatchObject({ message: "ERR_SIMULATE_MESSAGE_EMPTY_BODY" });
  });
});

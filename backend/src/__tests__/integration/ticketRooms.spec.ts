/**
 * Salas do Socket.IO por onde os eventos de ticket/mensagem saem, contra o
 * Postgres de teste. O socket é substituído por um gravador de `.to()/emit`.
 * Mocks de Baileys/wbot/puppeteer: ver simulateIncomingMessage.spec.ts.
 */
const emitted: Array<{ rooms: string[]; event: string; payload: any }> = [];

jest.mock("../../libs/socket", () => {
  const makeChain = (rooms: string[]): any => ({
    to: (room: string) => makeChain([...rooms, room]),
    emit: (event: string, payload: any) => {
      emitted.push({ rooms, event, payload });
      return true;
    }
  });
  return { getIO: () => makeChain([]), initIO: jest.fn() };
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

import sequelize from "../../database";
import Company from "../../models/Company";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Queue from "../../models/Queue";
import User from "../../models/User";
import UpdateTicketService from "../../services/TicketServices/UpdateTicketService";
import CreateMessageService from "../../services/MessageServices/CreateMessageService";

describe("salas do Socket.IO para tickets", () => {
  let company: Company;
  let whatsapp: Whatsapp;
  let queue: Queue;
  let user: User;

  beforeAll(async () => {
    const stamp = Date.now();
    company = await Company.create({ name: `Empresa-rooms-${stamp}`, status: true } as Company);
    whatsapp = await Whatsapp.create({
      name: `Conexao-rooms-${stamp}`,
      companyId: company.id,
      provider: "fake",
      status: "CONNECTED"
    } as Whatsapp);
    queue = await Queue.create({
      name: `Fila-${stamp}`,
      color: "#000000",
      greetingMessage: "",
      companyId: company.id
    } as Queue);
    user = await User.create({
      name: "Atendente",
      email: `atendente-${stamp}@teste.local`,
      password: "senha-de-teste-123",
      profile: "user",
      companyId: company.id
    } as User);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  beforeEach(() => {
    emitted.length = 0;
  });

  const newTicket = async (data: Partial<Ticket>) => {
    const contact = await Contact.create({
      name: "Cliente",
      number: `55119${Math.floor(10000000 + Math.random() * 89999999)}`,
      companyId: company.id,
      isGroup: false
    } as Contact);
    return Ticket.create({
      contactId: contact.id,
      companyId: company.id,
      whatsappId: whatsapp.id,
      status: "pending",
      ...data
    } as Ticket);
  };

  it("ticket sem fila movido para uma fila sai da sala sem-fila da EMPRESA", async () => {
    const ticket = await newTicket({ queueId: null });

    await UpdateTicketService({
      ticketData: { queueId: queue.id },
      ticketId: ticket.id,
      companyId: company.id
    });

    const deletion = emitted.find(e => e.payload?.action === "delete");
    expect(deletion).toBeDefined();
    // Sala de onde o ticket SAIU (antes ia para a fila nova, e o card ficava
    // "fantasma"); e com o companyId (antes era a sala global queue-null).
    expect(deletion!.rooms).toContain(`company-${company.id}-queue-null-pending`);
    expect(deletion!.rooms).not.toContain(`queue-${queue.id}-pending`);
    expect(emitted.flatMap(e => e.rooms)).not.toContain("queue-null-pending");

    const update = emitted.find(e => e.payload?.action === "update");
    expect(update!.rooms).toContain(`queue-${queue.id}-pending`);
  });

  it("mensagem de ticket atribuído chega na sala do atendente", async () => {
    const ticket = await newTicket({ status: "open", userId: user.id, queueId: null });

    await CreateMessageService({
      messageData: {
        id: `MSG_${Date.now()}`,
        ticketId: ticket.id,
        body: "oi",
        fromMe: false,
        read: false
      },
      companyId: company.id
    });

    const appMessage = emitted.find(e => e.event === `company-${company.id}-appMessage`);
    expect(appMessage!.rooms).toContain(`user-${user.id}`);
    expect(appMessage!.rooms).toContain(`company-${company.id}-queue-null-open`);
  });
});

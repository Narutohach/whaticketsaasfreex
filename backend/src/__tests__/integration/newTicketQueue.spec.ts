jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
});

import sequelize from "../../database";
import Company from "../../models/Company";
import Contact from "../../models/Contact";
import Queue from "../../models/Queue";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import CreateTicketService from "../../services/TicketServices/CreateTicketService";

describe("Conversa aberta pelo atendente", () => {
  let companyId: number;
  let rhQueue: Queue;
  let rhWhats: Whatsapp;
  let tiWhats: Whatsapp;
  let david: User;

  beforeAll(async () => {
    const stamp = Date.now();
    const company = await Company.create({ name: `Empresa-ntq-${stamp}`, status: true } as Company);
    companyId = company.id;
    rhQueue = await Queue.create({ name: `RH-${stamp}`, color: "#111111", companyId } as Queue);
    const tiQueue = await Queue.create({ name: `TI-${stamp}`, color: "#222222", companyId } as Queue);
    rhWhats = await Whatsapp.create({
      name: `RH-${stamp}`, companyId, provider: "fake", status: "CONNECTED"
    } as Whatsapp);
    tiWhats = await Whatsapp.create({
      name: `TI-${stamp}`, companyId, provider: "fake", status: "CONNECTED"
    } as Whatsapp);
    await rhWhats.$add("queues", rhQueue);
    await tiWhats.$add("queues", tiQueue);
    david = await User.create({
      name: "David", email: `david-${stamp}@t.test`, password: "Senha123!",
      profile: "supervisor", companyId, whatsappId: rhWhats.id
    } as User);
    await david.$set("queues", [rhQueue.id]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("sem fila informada, entra na fila RH pela conexão do atendente", async () => {
    const contact = await Contact.create({
      name: "Candidato", number: `5511${Date.now()}`.slice(0, 12), companyId
    } as Contact);

    const ticket = await CreateTicketService({
      contactId: contact.id,
      status: "open",
      userId: david.id,
      companyId
    });

    expect(ticket.whatsappId).toBe(rhWhats.id);
    expect(ticket.queueId).toBe(rhQueue.id);
    expect(ticket.userId).toBe(david.id);
  });

  it("atendimento aberto na TI não impede o RH de falar com a mesma pessoa", async () => {
    const contact = await Contact.create({
      name: "Cliente das duas", number: `5521${Date.now()}`.slice(0, 12), companyId
    } as Contact);
    await Ticket.create({
      contactId: contact.id, companyId, whatsappId: tiWhats.id, status: "open"
    } as Ticket);

    const ticket = await CreateTicketService({
      contactId: contact.id,
      status: "open",
      userId: david.id,
      companyId
    });

    expect(ticket.whatsappId).toBe(rhWhats.id);
    expect(ticket.queueId).toBe(rhQueue.id);
  });
});

import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin } from "./helpers/fixtures";
import { createAccessToken } from "../../helpers/CreateTokens";
import Contact from "../../models/Contact";
import Queue from "../../models/Queue";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";

/**
 * Quem não é admin só inicia conversa e envia pelos números (conexões) das
 * próprias filas. Caso real: David, supervisor só da fila RH, abriu conversa
 * em Contatos escolhendo o número da TI e mandou mensagem por ele.
 */
let server: http.Server;
let companyId: number;
let adminToken: string;
let rhQueue: Queue;
let tiQueue: Queue;
let rhWhats: Whatsapp;
let tiWhats: Whatsapp;
let david: User;
let davidToken: string;

const newContact = async (label: string) =>
  Contact.create({
    name: label,
    number: `55119${Math.floor(Math.random() * 100000000)}`,
    companyId
  } as Contact);

beforeAll(async () => {
  server = await createTestServer();
  const admin = await createCompanyWithAdmin();
  companyId = admin.company.id;
  adminToken = admin.token;

  const stamp = Date.now();
  rhQueue = await Queue.create({ name: `RH-${stamp}`, color: "#111111", companyId } as Queue);
  tiQueue = await Queue.create({ name: `TI-${stamp}`, color: "#222222", companyId } as Queue);
  rhWhats = await Whatsapp.create({
    name: `Whats RH ${stamp}`, companyId, provider: "fake", status: "CONNECTED"
  } as Whatsapp);
  tiWhats = await Whatsapp.create({
    name: `Daniel TI ${stamp}`, companyId, provider: "fake", status: "CONNECTED"
  } as Whatsapp);
  await rhWhats.$add("queues", rhQueue);
  await tiWhats.$add("queues", tiQueue);

  // Conexão padrão errada de propósito: nem ela pode abrir a porta da TI.
  david = await User.create({
    name: "David", email: `david-${stamp}@example.com`, password: "senha-forte-123",
    profile: "supervisor", companyId, whatsappId: tiWhats.id
  } as unknown as User);
  await david.$set("queues", [rhQueue.id]);
  davidToken = createAccessToken(david);
});

afterAll(async () => {
  await closeTestServer();
});

describe("Envio só pelos números das filas do usuário", () => {
  it("supervisor do RH não abre conversa pelo número da TI", async () => {
    const contact = await newContact("Daniel Hach");

    const res = await request(server)
      .post("/tickets")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ contactId: contact.id, status: "open", userId: david.id, queueId: rhQueue.id, whatsappId: tiWhats.id })
      .expect(403);
    expect(res.body.error).toBe("ERR_WHATSAPP_NOT_ALLOWED");

    expect(await Ticket.count({ where: { contactId: contact.id } })).toBe(0);
  });

  it("supervisor do RH não abre conversa na fila da TI", async () => {
    const contact = await newContact("Fila alheia");
    await request(server)
      .post("/tickets")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ contactId: contact.id, status: "open", userId: david.id, queueId: tiQueue.id, whatsappId: rhWhats.id })
      .expect(403);
  });

  it("pelo número do RH abre normalmente", async () => {
    const contact = await newContact("Candidato");
    const res = await request(server)
      .post("/tickets")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ contactId: contact.id, status: "open", userId: david.id, queueId: rhQueue.id, whatsappId: rhWhats.id })
      .expect(200);
    expect(res.body.whatsappId).toBe(rhWhats.id);
  });

  it("sem conexão escolhida, a padrão da TI é trocada pelo número do RH", async () => {
    const contact = await newContact("Sem escolha");
    const res = await request(server)
      .post("/tickets")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ contactId: contact.id, status: "open", userId: david.id, queueId: rhQueue.id })
      .expect(200);
    expect(res.body.whatsappId).toBe(rhWhats.id);
  });

  it("admin abre conversa por qualquer número", async () => {
    const contact = await newContact("Pelo admin");
    const res = await request(server)
      .post("/tickets")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ contactId: contact.id, status: "open", whatsappId: tiWhats.id })
      .expect(200);
    expect(res.body.whatsappId).toBe(tiWhats.id);
  });

  it("dono de atendimento no número da TI não consegue enviar mensagem", async () => {
    const contact = await newContact("Ticket antigo da TI");
    const ticket = await Ticket.create({
      contactId: contact.id, companyId, whatsappId: tiWhats.id,
      queueId: tiQueue.id, userId: david.id, status: "open", unreadMessages: 0
    } as Ticket);

    const res = await request(server)
      .post(`/messages/${ticket.id}`)
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ body: "Fala amigo", fromMe: true, read: 1 })
      .expect(403);
    expect(res.body.error).toBe("ERR_WHATSAPP_NOT_ALLOWED");
  });

  it("transferência: número da fila de destino pode, número alheio não", async () => {
    const contact = await newContact("Transferência");
    const ticket = await Ticket.create({
      contactId: contact.id, companyId, whatsappId: rhWhats.id,
      queueId: rhQueue.id, userId: david.id, status: "open", unreadMessages: 0
    } as Ticket);

    // Para a fila RH (dele) mas pelo número da TI: recusado.
    await request(server)
      .put(`/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ queueId: rhQueue.id, whatsappId: tiWhats.id })
      .expect(403);

    // Passa para a fila TI pelo número da TI: permitido.
    await request(server)
      .put(`/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ queueId: tiQueue.id, userId: null, status: "pending", whatsappId: tiWhats.id })
      .expect(200);
  });

  it("agendamento: número da TI recusado; sem escolha fica no número do RH", async () => {
    const contact = await newContact("Agendado");
    const sendAt = new Date(Date.now() + 3600 * 1000).toISOString();

    await request(server)
      .post("/schedules")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ body: "Lembrete de entrevista", sendAt, contactId: contact.id, userId: david.id, whatsappId: tiWhats.id })
      .expect(403);

    const ok = await request(server)
      .post("/schedules")
      .set("Authorization", `Bearer ${davidToken}`)
      .send({ body: "Lembrete de entrevista", sendAt, contactId: contact.id, userId: david.id })
      .expect(200);
    expect(ok.body.whatsappId).toBe(rhWhats.id);
  });
});

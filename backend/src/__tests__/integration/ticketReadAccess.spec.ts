import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin } from "./helpers/fixtures";
import { createAccessToken } from "../../helpers/CreateTokens";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Queue from "../../models/Queue";
import Ticket from "../../models/Ticket";
import User from "../../models/User";

/**
 * Leitura de atendimento: mensagens (GET /messages/:ticketId), o próprio
 * atendimento (GET /tickets/:id e /tickets/u/:uuid) e a janela da Meta.
 * Antes qualquer usuário da empresa lia pelo ID: sem fila, todas as
 * mensagens; com fila, as que chegaram antes do roteamento (queueId nulo).
 */
let server: http.Server;
let companyId: number;
let adminToken: string;
let tiTicket: Ticket;
let supRhToken: string;
let semFilaToken: string;
let tiAgentToken: string;
let dono: User;

beforeAll(async () => {
  server = await createTestServer();
  const admin = await createCompanyWithAdmin();
  companyId = admin.company.id;
  adminToken = admin.token;

  const s = Date.now();
  const rh = await Queue.create({ name: `RH-${s}`, color: "#111111", companyId } as Queue);
  const ti = await Queue.create({ name: `TI-${s}`, color: "#222222", companyId } as Queue);
  const contact = await Contact.create({
    name: "Cliente da TI", number: `5511${s}`.slice(0, 12), companyId
  } as Contact);
  tiTicket = await Ticket.create({
    contactId: contact.id, companyId, queueId: ti.id, status: "open", unreadMessages: 2
  } as Ticket);
  await Message.create({
    id: `TI-${s}`, body: "mensagem já na fila TI", ticketId: tiTicket.id,
    contactId: contact.id, companyId, queueId: ti.id, fromMe: false, read: false
  } as any);
  await Message.create({
    id: `NULL-${s}`, body: "mensagem antes do roteamento", ticketId: tiTicket.id,
    contactId: contact.id, companyId, queueId: null, fromMe: false, read: false
  } as any);

  const mk = async (name: string, profile: string, queueIds: number[]) => {
    const u = await User.create({
      name, email: `${name.replace(/\W/g, "")}-${s}@example.com`,
      password: "senha-forte-123", profile, companyId
    } as unknown as User);
    if (queueIds.length) await u.$set("queues", queueIds);
    return u;
  };
  supRhToken = createAccessToken(await mk("Supervisor RH", "supervisor", [rh.id]));
  semFilaToken = createAccessToken(await mk("Sem fila", "user", []));
  tiAgentToken = createAccessToken(await mk("Atendente TI", "user", [ti.id]));
  dono = await mk("Dono de outra fila", "user", [rh.id]);
});

afterAll(async () => {
  await closeTestServer();
});

const paths = () => [
  `/messages/${tiTicket.id}`,
  `/messages/${tiTicket.id}/meta-window`,
  `/tickets/${tiTicket.id}`,
  `/tickets/u/${tiTicket.uuid}`
];

describe("Leitura de atendimento de outra fila", () => {
  it("supervisor do RH e atendente sem fila não leem o atendimento da TI", async () => {
    for (const token of [supRhToken, semFilaToken]) {
      for (const p of paths()) {
        await request(server).get(p).set("Authorization", `Bearer ${token}`).expect(403);
      }
    }
    // A tentativa também não marca as mensagens como lidas.
    await tiTicket.reload();
    expect(tiTicket.unreadMessages).toBe(2);
  });

  it("quem atende a fila TI e o admin leem normalmente", async () => {
    for (const token of [tiAgentToken, adminToken]) {
      const res = await request(server)
        .get(`/messages/${tiTicket.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);
      expect(res.body.messages.length).toBeGreaterThan(0);
      await request(server).get(`/tickets/u/${tiTicket.uuid}`)
        .set("Authorization", `Bearer ${token}`).expect(200);
    }
  });

  it("o dono do atendimento lê mesmo sendo de outra fila", async () => {
    const contact = await Contact.create({
      name: "Do dono", number: `5521${Date.now()}`.slice(0, 12), companyId
    } as Contact);
    const t = await Ticket.create({
      contactId: contact.id, companyId, queueId: tiTicket.queueId,
      userId: dono.id, status: "open", unreadMessages: 0
    } as Ticket);
    await request(server).get(`/messages/${t.id}`)
      .set("Authorization", `Bearer ${createAccessToken(dono)}`).expect(200);
  });
});

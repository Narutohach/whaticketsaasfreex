import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin, createTicketForCompany } from "./helpers/fixtures";
import Message from "../../models/Message";
import User from "../../models/User";
import { createAccessToken } from "../../helpers/CreateTokens";

let server: http.Server;

beforeAll(async () => {
  server = await createTestServer();
});

afterAll(async () => {
  await closeTestServer();
});

describe("POST /contacts/delete-impact", () => {
  it("mostra quantos atendimentos e mensagens somem ao excluir o contato", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const { contact, ticket } = await createTicketForCompany(companyId);
    await Message.bulkCreate([
      { id: `IMP1-${Date.now()}`, ticketId: ticket.id, contactId: contact.id, companyId, body: "oi", fromMe: false, read: true },
      { id: `IMP2-${Date.now()}`, ticketId: ticket.id, contactId: contact.id, companyId, body: "tudo bem?", fromMe: true, read: true }
    ] as any[]);

    const res = await request(server)
      .post("/contacts/delete-impact")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ contactIds: [contact.id] })
      .expect(200);

    expect(res.body).toMatchObject({ contacts: 1, tickets: 1, messages: 2, schedules: 0 });
  });

  it("não conta contatos de outra empresa e não é liberado para atendente", async () => {
    const owner = await createCompanyWithAdmin();
    const other = await createCompanyWithAdmin();
    const { contact } = await createTicketForCompany(owner.company.id);

    const res = await request(server)
      .post("/contacts/delete-impact")
      .set("Authorization", `Bearer ${other.token}`)
      .send({ contactIds: [contact.id] })
      .expect(200);
    expect(res.body).toMatchObject({ contacts: 0, tickets: 0, messages: 0 });

    const agent = await User.create({
      name: "Atendente", email: `imp-${Date.now()}@example.com`,
      password: "senha-forte-123", profile: "user", companyId: owner.company.id
    } as unknown as User);
    await request(server)
      .post("/contacts/delete-impact")
      .set("Authorization", `Bearer ${createAccessToken(agent)}`)
      .send({ contactIds: [contact.id] })
      .expect(403);
  });
});

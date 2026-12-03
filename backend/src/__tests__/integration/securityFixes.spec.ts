import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin, createTicketForCompany } from "./helpers/fixtures";
import Setting from "../../models/Setting";
import Queue from "../../models/Queue";
import Schedule from "../../models/Schedule";
import Contact from "../../models/Contact";
import { createAccessToken } from "../../helpers/CreateTokens";
import User from "../../models/User";

let server: http.Server;

beforeAll(async () => {
  server = await createTestServer();
});

afterAll(async () => {
  await closeTestServer();
});

describe("Correções da varredura de segurança", () => {
  it("atendente não lê credenciais de integração em /settings", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    await Setting.bulkCreate([
      { key: "asaas", value: "token-secreto", companyId },
      { key: "userRating", value: "enabled", companyId }
    ] as any[]);
    const agent = await User.create({
      name: "Atendente", email: `at-${Date.now()}@example.com`,
      password: "senha-forte-123", profile: "user", companyId
    } as unknown as User);
    const agentToken = createAccessToken(agent);

    const asAgent = await request(server)
      .get("/settings")
      .set("Authorization", `Bearer ${agentToken}`)
      .expect(200);
    const keys = asAgent.body.map((s: any) => s.key);
    expect(keys).toContain("userRating");
    expect(keys).not.toContain("asaas");

    await request(server)
      .get("/settings/asaas")
      .set("Authorization", `Bearer ${agentToken}`)
      .expect(403);

    const asAdmin = await request(server)
      .get("/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(asAdmin.body.map((s: any) => s.key)).toContain("asaas");
  });

  it("atendente não altera atendimento de fila que não é dele, nem exclui ou fecha em massa", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const ti = await Queue.create({ name: `TI-${Date.now()}`, color: "#000000", companyId } as Queue);
    const { ticket } = await createTicketForCompany(companyId);
    await ticket.update({ queueId: ti.id });

    const agent = await User.create({
      name: "Atendente RH", email: `rh-${Date.now()}@example.com`,
      password: "senha-forte-123", profile: "user", companyId
    } as unknown as User);
    const agentToken = createAccessToken(agent);

    await request(server)
      .put(`/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ status: "closed" })
      .expect(403);

    await request(server)
      .delete(`/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .expect(403);

    await request(server)
      .post("/tickets/closeAll")
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ status: "open" })
      .expect(403);

    await request(server)
      .post("/tickets/closeAll")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "closed" })
      .expect(400);
  });

  it("anexo de agendamento não pode ser removido por outra empresa", async () => {
    const owner = await createCompanyWithAdmin();
    const other = await createCompanyWithAdmin();
    const contact = await Contact.create({
      name: "Cliente", number: `5511${Date.now()}`.slice(0, 13), companyId: owner.company.id
    } as Contact);
    const schedule = await Schedule.create({
      body: "Lembrete de teste",
      sendAt: new Date(Date.now() + 3600000),
      contactId: contact.id,
      companyId: owner.company.id,
      status: "PENDENTE",
      mediaPath: "anexo.pdf",
      mediaName: "anexo.pdf"
    } as Schedule);

    const res = await request(server)
      .delete(`/schedules/${schedule.id}/media-upload`)
      .set("Authorization", `Bearer ${other.token}`);
    expect(res.status).toBeGreaterThanOrEqual(400);

    await schedule.reload();
    expect(schedule.mediaPath).toBe("anexo.pdf");
  });

  it("agendamento com data inválida é recusado", async () => {
    const admin = await createCompanyWithAdmin();
    const contact = await Contact.create({
      name: "Cliente", number: `5521${Date.now()}`.slice(0, 13), companyId: admin.company.id
    } as Contact);

    await request(server)
      .post("/schedules")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ body: "Mensagem de teste", sendAt: "amanhã cedo", contactId: contact.id })
      .expect(400);
  });

  it("atendente não envia mensagem nem pega link de mídia de atendimento de outra fila", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const ti = await Queue.create({ name: `TI2-${Date.now()}`, color: "#000000", companyId } as Queue);
    const { ticket, contact } = await createTicketForCompany(companyId);
    await ticket.update({ queueId: ti.id });
    const MessageModel = (await import("../../models/Message")).default;
    const msg = await MessageModel.create({
      id: `MSG-${Date.now()}`, ticketId: ticket.id, contactId: contact.id, companyId,
      body: "contrato.pdf", fromMe: false, read: true,
      mediaUrl: "1700000000000_contrato.pdf", mediaType: "application"
    } as any);

    const agent = await User.create({
      name: "Atendente", email: `msg-${Date.now()}@example.com`,
      password: "senha-forte-123", profile: "user", companyId
    } as unknown as User);
    const agentToken = createAccessToken(agent);

    await request(server)
      .post(`/messages/${ticket.id}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ body: "oi" })
      .expect(403);

    await request(server)
      .get(`/messages/media/${msg.id}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .expect(403);

    const ok = await request(server)
      .get(`/messages/media/${msg.id}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(ok.body.fileName).toBe("1700000000000_contrato.pdf");
    expect(ok.body.mimeType).toBe("application/pdf");
    expect(ok.body.mediaUrl).toContain("signature=");
  });

  it("agendamento não aceita contato de outra empresa", async () => {
    const owner = await createCompanyWithAdmin();
    const other = await createCompanyWithAdmin();
    const foreign = await Contact.create({
      name: "Alheio", number: `5531${Date.now()}`.slice(0, 13), companyId: other.company.id
    } as Contact);

    await request(server)
      .post("/schedules")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ body: "Mensagem de teste", sendAt: new Date(Date.now() + 3600000).toISOString(), contactId: foreign.id })
      .expect(400);
  });
});


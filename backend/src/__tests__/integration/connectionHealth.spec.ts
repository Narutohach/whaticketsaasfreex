import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin, createTicketForCompany } from "./helpers/fixtures";
import Whatsapp from "../../models/Whatsapp";
import Message from "../../models/Message";
import {
  markConnectionOpened,
  refreshConnectionHealth
} from "../../helpers/ConnectionHealth";

let server: http.Server;

beforeAll(async () => {
  server = await createTestServer();
});

afterAll(async () => {
  await closeTestServer();
});

const HOUR = 60 * 60 * 1000;

const addMessage = async (
  ticketId: number,
  contactId: number,
  companyId: number,
  fromMe: boolean,
  at: Date
) => {
  const msg = await Message.create({
    id: `HEALTH-${Math.random().toString(36).slice(2)}`,
    ticketId,
    contactId,
    companyId,
    body: fromMe ? "enviada" : "recebida",
    fromMe,
    read: true
  } as any);
  // createdAt é controlado pelo Sequelize; ajusta direto para simular o tempo.
  await Message.update({ createdAt: at } as any, { where: { id: msg.id }, silent: true } as any);
};

describe("Alerta de conexão que envia mas não recebe", () => {
  it("marca not_receiving, expõe em /whatsapp e volta a ok ao receber", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const whatsapp = await Whatsapp.create({
      name: `RH-${Date.now()}`,
      status: "CONNECTED",
      provider: "beta",
      companyId
    } as Whatsapp);

    const a = await createTicketForCompany(companyId);
    const b = await createTicketForCompany(companyId);
    await a.ticket.update({ whatsappId: whatsapp.id });
    await b.ticket.update({ whatsappId: whatsapp.id });

    const now = Date.now();
    await addMessage(a.ticket.id, a.contact.id, companyId, false, new Date(now - 3 * HOUR));
    for (let i = 0; i < 3; i += 1) {
      await addMessage(a.ticket.id, a.contact.id, companyId, true, new Date(now - 2 * HOUR + i * 1000));
      await addMessage(b.ticket.id, b.contact.id, companyId, true, new Date(now - 2 * HOUR + i * 2000));
    }

    expect(await refreshConnectionHealth(whatsapp, now)).toBe(true);

    const list = await request(server)
      .get("/whatsapp/?session=0")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    const listed = list.body.find((w: any) => w.id === whatsapp.id);
    expect(listed.health.status).toBe("not_receiving");
    expect(listed.session).toBeUndefined();

    // Cliente respondeu: volta ao normal.
    await addMessage(b.ticket.id, b.contact.id, companyId, false, new Date(now - 1000));
    expect(await refreshConnectionHealth(whatsapp, now)).toBe(true);
    const again = await request(server)
      .get("/whatsapp/?session=0")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(again.body.find((w: any) => w.id === whatsapp.id).health.status).toBe("ok");
  });

  it("logo depois de reconectar não alerta pelo silêncio antigo", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const whatsapp = await Whatsapp.create({
      name: `RH2-${Date.now()}`,
      status: "CONNECTED",
      provider: "beta",
      companyId
    } as Whatsapp);
    const a = await createTicketForCompany(companyId);
    const b = await createTicketForCompany(companyId);
    await a.ticket.update({ whatsappId: whatsapp.id });
    await b.ticket.update({ whatsappId: whatsapp.id });

    const now = Date.now();
    await addMessage(a.ticket.id, a.contact.id, companyId, false, new Date(now - 5 * HOUR));
    for (let i = 0; i < 4; i += 1) {
      await addMessage(a.ticket.id, a.contact.id, companyId, true, new Date(now - 4 * HOUR + i * 1000));
      await addMessage(b.ticket.id, b.contact.id, companyId, true, new Date(now - 4 * HOUR + i * 2000));
    }

    markConnectionOpened(whatsapp.id, now - 10 * 60 * 1000); // reconectou há 10 min
    await refreshConnectionHealth(whatsapp, now);

    const list = await request(server)
      .get("/whatsapp/?session=0")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(list.body.find((w: any) => w.id === whatsapp.id).health.status).toBe("ok");
  });
});

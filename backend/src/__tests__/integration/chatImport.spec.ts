import fs from "fs";
import path from "path";
import http from "http";
import request from "supertest";
import { createTestServer, closeTestServer } from "./helpers/testServer";
import { createCompanyWithAdmin, createTicketForCompany } from "./helpers/fixtures";
import Whatsapp from "../../models/Whatsapp";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import ImportWhatsAppHistoryService from "../../services/ImportServices/ImportWhatsAppHistoryService";

let server: http.Server;

beforeAll(async () => {
  server = await createTestServer();
});

afterAll(async () => {
  await closeTestServer();
});

const androidTxt = Buffer.from(
  [
    "16/11/2026 16:20 - As mensagens e as ligações são protegidas com a criptografia de ponta a ponta.",
    "16/11/2026 16:27 - Cliente: Boa tarde",
    "16/11/2026 16:28 - Hacker RH: Olá! Como posso ajudar?",
    "16/11/2026 16:29 - Cliente: <Mídia oculta>"
  ].join("\n"),
  "utf8"
);

describe("Importação manual (arquivo exportado)", () => {
  it("prévia lista os nomes; importação grava sem duplicar e com a data original", async () => {
    const admin = await createCompanyWithAdmin();
    const { ticket } = await createTicketForCompany(admin.company.id);

    const preview = await request(server)
      .post(`/tickets/${ticket.id}/import-chat/preview`)
      .set("Authorization", `Bearer ${admin.token}`)
      .attach("file", androidTxt, "Conversa.txt")
      .expect(200);
    expect(preview.body.total).toBe(3);
    expect(preview.body.authors.map((a: any) => a.name)).toEqual(["Cliente", "Hacker RH"]);

    const first = await request(server)
      .post(`/tickets/${ticket.id}/import-chat`)
      .set("Authorization", `Bearer ${admin.token}`)
      .field("ownerAuthor", "Hacker RH")
      .attach("file", androidTxt, "Conversa.txt")
      .expect(200);
    expect(first.body).toMatchObject({ imported: 3, total: 3 });

    const again = await request(server)
      .post(`/tickets/${ticket.id}/import-chat`)
      .set("Authorization", `Bearer ${admin.token}`)
      .field("ownerAuthor", "Hacker RH")
      .attach("file", androidTxt, "Conversa.txt")
      .expect(200);
    expect(again.body.imported).toBe(0);

    const msgs = await Message.findAll({ where: { ticketId: ticket.id }, order: [["createdAt", "ASC"]] });
    expect(msgs).toHaveLength(3);
    expect(msgs[0].body).toBe("Boa tarde");
    expect(msgs[0].fromMe).toBe(false);
    expect(new Date(msgs[0].createdAt)).toEqual(new Date(2026, 10, 16, 16, 27, 0));
    expect(msgs[1].fromMe).toBe(true);
    expect(msgs[2].body).toContain("Mídia não incluída");

    await ticket.reload();
    expect(ticket.unreadMessages).toBe(0);
  });

  it("lê o .zip do Android e salva a imagem anexada", async () => {
    const admin = await createCompanyWithAdmin();
    const { ticket } = await createTicketForCompany(admin.company.id);
    const zip = path.join(__dirname, "fixtures", "whatsapp-export.zip");

    const res = await request(server)
      .post(`/tickets/${ticket.id}/import-chat`)
      .set("Authorization", `Bearer ${admin.token}`)
      .field("ownerAuthor", "Hacker RH")
      .attach("file", zip)
      .expect(200);
    expect(res.body).toMatchObject({ imported: 3, media: 1 });

    const photo = await Message.findOne({ where: { ticketId: ticket.id, mediaType: "image" } });
    expect(photo?.body).toBe("segue a foto");
    const saved = photo?.getDataValue("mediaUrl") as string;
    expect(saved).toMatch(/IMG-20261116-WA0001\.png$/);
    // não deixa a imagem de teste na pasta pública
    fs.rmSync(path.resolve(__dirname, "..", "..", "..", "public", `company${admin.company.id}`), {
      recursive: true,
      force: true
    });
  });

  it("recusa arquivo que não é .zip/.txt", async () => {
    const admin = await createCompanyWithAdmin();
    const { ticket } = await createTicketForCompany(admin.company.id);
    const res = await request(server)
      .post(`/tickets/${ticket.id}/import-chat/preview`)
      .set("Authorization", `Bearer ${admin.token}`)
      .attach("file", Buffer.from("x"), "virus.exe");
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

describe("Importação automática (histórico ao ler o QR Code)", () => {
  it("cria contato e atendimento FECHADO, grava a conversa e não duplica", async () => {
    const admin = await createCompanyWithAdmin();
    const companyId = admin.company.id;
    const whatsapp = await Whatsapp.create({
      name: `RH-hist-${Date.now()}`,
      status: "CONNECTED",
      provider: "beta",
      companyId
    } as Whatsapp);

    const jid = `5549988${Math.floor(Math.random() * 100000).toString().padStart(5, "0")}@s.whatsapp.net`;
    const ts = Math.floor(new Date(2026, 9, 1, 10, 0, 0).getTime() / 1000);
    const messages: any[] = [
      { key: { id: `H1-${jid}`, remoteJid: jid, fromMe: false }, messageTimestamp: ts, pushName: "Maria Antiga", message: { conversation: "oi, tudo bem?" } },
      { key: { id: `H2-${jid}`, remoteJid: jid, fromMe: true }, messageTimestamp: ts + 60, message: { extendedTextMessage: { text: "Tudo sim!" } } },
      { key: { id: `H3-${jid}`, remoteJid: jid, fromMe: false }, messageTimestamp: ts + 70, message: { protocolMessage: { type: 0 } } },
      { key: { id: `H4-${jid}`, remoteJid: "status@broadcast", fromMe: false }, messageTimestamp: ts, message: { conversation: "status" } }
    ];

    const count = await ImportWhatsAppHistoryService({ wbot: {}, whatsappId: whatsapp.id, companyId, messages });
    expect(count).toBe(2);

    const contact = await Contact.findOne({ where: { number: jid.split("@")[0], companyId } });
    expect(contact?.name).toBe("Maria Antiga");
    const ticket = await Ticket.findOne({ where: { contactId: contact!.id, whatsappId: whatsapp.id } });
    expect(ticket?.status).toBe("closed");
    expect(ticket?.unreadMessages).toBe(0);

    const msgs = await Message.findAll({ where: { ticketId: ticket!.id }, order: [["createdAt", "ASC"]] });
    expect(msgs.map(m => m.body)).toEqual(["oi, tudo bem?", "Tudo sim!"]);
    expect(new Date(msgs[0].createdAt).getTime()).toBe(ts * 1000);

    const again = await ImportWhatsAppHistoryService({ wbot: {}, whatsappId: whatsapp.id, companyId, messages });
    expect(again).toBe(0);
  });
});

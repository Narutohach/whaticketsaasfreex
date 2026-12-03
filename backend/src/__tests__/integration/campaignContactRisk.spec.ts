/**
 * Aviso de risco da campanha (contatos que nunca conversaram com a empresa),
 * contra o Postgres de teste. Mocks de Baileys/wbot/puppeteer: ver ticketRooms.spec.ts.
 */
jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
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
import Contact from "../../models/Contact";
import ContactList from "../../models/ContactList";
import ContactListItem from "../../models/ContactListItem";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import ContactRiskService from "../../services/CampaignService/ContactRiskService";

describe("aviso de risco da campanha", () => {
  let company: Company;
  let otherCompany: Company;
  let list: ContactList;
  let baileys: Whatsapp;
  let meta: Whatsapp;
  const stamp = Date.now();
  // Números únicos por execução (o banco de teste guarda dados entre rodadas).
  const suffix = String(stamp).slice(-7);
  const talkedWith9 = `55439${suffix}1`.slice(0, 13);
  const talkedWithout9 = talkedWith9.slice(0, 4) + talkedWith9.slice(5); // wa_id sem o 9º dígito
  const onlyOutbound = `55119${suffix}2`.slice(0, 13);
  const stranger = `55219${suffix}3`.slice(0, 13);

  beforeAll(async () => {
    company = await Company.create({ name: `Empresa-risco-${stamp}`, status: true } as Company);
    otherCompany = await Company.create({ name: `Outra-risco-${stamp}`, status: true } as Company);
    baileys = await Whatsapp.create({ name: `WA-${stamp}`, companyId: company.id, provider: "baileys", status: "CONNECTED" } as Whatsapp);
    meta = await Whatsapp.create({ name: `Meta-${stamp}`, companyId: company.id, provider: "meta_cloud", status: "CONNECTED" } as Whatsapp);
    list = await ContactList.create({ name: `Lista-${stamp}`, companyId: company.id } as ContactList);

    // Lista com o número COM o 9; o contato que conversou está salvo SEM o 9 (wa_id da Meta).
    for (const number of [talkedWith9, onlyOutbound, stranger]) {
      // eslint-disable-next-line no-await-in-loop
      await ContactListItem.create({ name: number, number, contactListId: list.id, companyId: company.id } as ContactListItem);
    }

    const talkedContact = await Contact.create({ name: "Cliente", number: talkedWithout9, companyId: company.id, isGroup: false } as Contact);
    const outboundContact = await Contact.create({ name: "Só recebeu", number: onlyOutbound, companyId: company.id, isGroup: false } as Contact);
    const ticket1 = await Ticket.create({ contactId: talkedContact.id, companyId: company.id, whatsappId: baileys.id, status: "closed" } as Ticket);
    const ticket2 = await Ticket.create({ contactId: outboundContact.id, companyId: company.id, whatsappId: baileys.id, status: "closed" } as Ticket);
    await Message.create({ id: `RISK-IN-${stamp}`, body: "oi", fromMe: false, read: true, ticketId: ticket1.id, contactId: talkedContact.id, companyId: company.id } as Message);
    await Message.create({ id: `RISK-OUT-${stamp}`, body: "promo", fromMe: true, read: true, ticketId: ticket2.id, companyId: company.id } as Message);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("conta quem nunca mandou mensagem, considerando o 9º dígito, e indica WhatsApp Web", async () => {
    const result = await ContactRiskService({ companyId: company.id, contactListId: list.id, whatsappId: baileys.id });
    // Só recebeu mensagem nossa não conta como conversa.
    expect(result).toMatchObject({ total: 3, neverTalked: 2, unofficial: true });
    expect(result.protections).toMatchObject({ minIntervalSeconds: 15, defaultDailyLimit: 250 });
  });

  it("na API oficial não lista as travas do WhatsApp Web", async () => {
    const result = await ContactRiskService({ companyId: company.id, contactListId: list.id, whatsappId: meta.id });
    expect(result).toMatchObject({ unofficial: false, protections: undefined });
  });

  it("não vaza lista de outra empresa", async () => {
    await expect(
      ContactRiskService({ companyId: otherCompany.id, contactListId: list.id })
    ).rejects.toMatchObject({ message: "ERR_NO_CONTACTLIST_FOUND", statusCode: 404 });
  });
});

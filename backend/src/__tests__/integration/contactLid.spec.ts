jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
});

import sequelize from "../../database";
import Company from "../../models/Company";
import Contact from "../../models/Contact";
import CreateOrUpdateContactService from "../../services/ContactServices/CreateOrUpdateContactService";
import { contactJid } from "../../helpers/ContactJid";
import UpdateContactService from "../../services/ContactServices/UpdateContactService";

const LID = "201348167544980";
const PHONE = "554399067309";

describe("Contato que chega por LID", () => {
  let companyId: number;

  beforeAll(async () => {
    const company = await Company.create({
      name: `Empresa-lid-${Date.now()}`,
      status: true
    } as Company);
    companyId = company.id;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("grava o telefone real como número e o LID à parte", async () => {
    const contact = await CreateOrUpdateContactService({
      name: "Novo LID",
      number: `55${Date.now()}`.slice(0, 12),
      isGroup: false,
      companyId,
      isLid: true,
      lid: `9${Date.now()}`
    });

    expect(contact.isLid).toBe(true);
    expect(contact.lid).toMatch(/^9\d+$/);
    expect(contactJid(contact)).toBe(`${contact.lid}@lid`);
  });

  it("corrige contato antigo que tinha o LID no lugar do telefone", async () => {
    const legacy = await Contact.create({
      name: "Daniel Hach",
      number: LID,
      isLid: true,
      companyId
    } as Contact);

    // Mensagem nova do mesmo contato, agora com senderPn informado.
    const contact = await CreateOrUpdateContactService({
      name: "Daniel Hach",
      number: PHONE,
      isGroup: false,
      companyId,
      isLid: true,
      lid: LID
    });

    expect(contact.id).toBe(legacy.id);
    await contact.reload();
    expect(contact.number).toBe(PHONE);
    expect(contact.lid).toBe(LID);
    // Continua respondendo pelo LID (sessão Signal da conversa).
    expect(contactJid(contact)).toBe(`${LID}@lid`);
  });

  it("eco de mensagem enviada (só com LID) reencontra o mesmo contato", async () => {
    const before = await Contact.count({ where: { companyId } });
    const contact = await CreateOrUpdateContactService({
      name: LID,
      number: LID,
      isGroup: false,
      companyId,
      isLid: true,
      lid: LID
    });

    expect(contact.number).toBe(PHONE);
    expect(await Contact.count({ where: { companyId } })).toBe(before);
  });

  it("participante de grupo por LID: corrige o número e o privado segue pelo telefone", async () => {
    const pLid = `25${Date.now()}`.slice(0, 15);
    const legacy = await Contact.create({
      name: "Participante",
      number: pLid,
      isLid: false,
      companyId
    } as Contact);

    const contact = await CreateOrUpdateContactService({
      name: "Participante",
      number: "5511988887777",
      isGroup: false,
      companyId,
      isLid: false,
      lid: pLid
    });

    expect(contact.id).toBe(legacy.id);
    await contact.reload();
    expect(contact.number).toBe("5511988887777");
    expect(contact.lid).toBe(pLid);
    expect(contactJid(contact)).toBe("5511988887777@s.whatsapp.net");
  });

  it("editar o número à mão num contato LID antigo preserva o LID", async () => {
    const otherLid = `7${Date.now()}`.slice(0, 15);
    const legacy = await Contact.create({
      name: "Legado",
      number: otherLid,
      isLid: true,
      companyId
    } as Contact);

    const updated = await UpdateContactService({
      contactData: { number: "554399990000" },
      contactId: String(legacy.id),
      companyId
    });

    expect(updated.number).toBe("554399990000");
    expect(updated.lid).toBe(otherLid);
    expect(contactJid(updated)).toBe(`${otherLid}@lid`);
  });

  it("contato antigo sem lid continua indo para <number>@lid", () => {
    expect(contactJid({ number: LID, isLid: true, lid: null })).toBe(`${LID}@lid`);
    expect(contactJid({ number: PHONE, isLid: false })).toBe(`${PHONE}@s.whatsapp.net`);
    expect(contactJid({ number: "1203630", isLid: true }, true)).toBe("1203630@g.us");
  });
});

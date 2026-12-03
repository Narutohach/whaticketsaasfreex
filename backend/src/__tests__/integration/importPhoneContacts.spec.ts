jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
});
// GetContactCheckWbot importa libs/wbot (Baileys ESM); aqui o atendente já
// tem conexão própria, então ele não é chamado.
jest.mock("../../helpers/GetContactCheckWbot", () => jest.fn());

import sequelize from "../../database";
import Company from "../../models/Company";
import Contact from "../../models/Contact";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import Baileys from "../../models/Baileys";
import ImportContactsService from "../../services/WbotServices/ImportContactsService";

describe("Importar agenda do celular", () => {
  let companyId: number;
  let rh: Whatsapp;
  let user: User;

  beforeAll(async () => {
    const stamp = Date.now();
    const company = await Company.create({ name: `Empresa-imp-${stamp}`, status: true } as Company);
    companyId = company.id;
    rh = await Whatsapp.create({
      name: `RH-${stamp}`, companyId, provider: "baileys", status: "CONNECTED"
    } as Whatsapp);
    user = await User.create({
      name: "Giovana", email: `imp-${stamp}@t.test`, password: "Senha123!",
      profile: "supervisor", companyId, whatsappId: rh.id
    } as User);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it("sem agenda sincronizada dá erro explicando o que fazer", async () => {
    await expect(ImportContactsService(companyId, user.id)).rejects.toMatchObject({
      message: "ERR_CONTACTS_NOT_SYNCED"
    });
  });

  it("importa só telefones, com a conexão do atendente, sem duplicar", async () => {
    const p1 = `5543${Date.now()}`.slice(0, 12);
    const p2 = `5511${Date.now()}`.slice(0, 13);
    await Baileys.create({
      whatsappId: rh.id,
      contacts: JSON.stringify([
        { id: `${p1}@s.whatsapp.net`, name: "Candidata Ana" },
        { id: `${p2}@s.whatsapp.net`, notify: "Bruno" },
        { id: "201348167544980@lid", name: "LID não é telefone" },
        { id: "120363000000000@g.us", name: "Grupo" },
        { id: "status@broadcast" }
      ])
    } as Baileys);

    const first = await ImportContactsService(companyId, user.id);
    expect(first).toMatchObject({ created: 2, updated: 0, whatsapp: rh.name });

    const ana = await Contact.findOne({ where: { companyId, number: p1 } });
    expect(ana).toMatchObject({ name: "Candidata Ana", whatsappId: rh.id });
    expect(await Contact.count({ where: { companyId, number: "201348167544980" } })).toBe(0);

    const second = await ImportContactsService(companyId, user.id);
    expect(second.created).toBe(0);
    expect(await Contact.count({ where: { companyId } })).toBe(2);
  });

  it("descobre o telefone de contato que só tinha o LID e corrige o nome ao responder", async () => {
    const lid = `13${Date.now()}`.slice(0, 14);
    const phone = `5549${Date.now()}`.slice(0, 12);
    const hidden = await Contact.create({
      name: lid, number: lid, isLid: true, companyId, whatsappId: rh.id
    } as Contact);

    const row = await Baileys.findOne({ where: { whatsappId: rh.id } });
    const list = JSON.parse(row!.contacts);
    list.push({ id: `${lid}@lid`, jid: `${phone}@s.whatsapp.net`, name: "Carla" });
    await row!.update({ contacts: JSON.stringify(list) });

    const result = await ImportContactsService(companyId, user.id);
    expect(result.resolved).toBe(1);
    await hidden.reload();
    expect(hidden.number).toBe(phone);
    expect(hidden.lid).toBe(lid);

    // Pessoa responde (com nome no perfil): o nome-código vira o nome real.
    const CreateOrUpdateContactService = (await import(
      "../../services/ContactServices/CreateOrUpdateContactService"
    )).default;
    const updated = await CreateOrUpdateContactService({
      name: "Carla Souza", number: lid, isGroup: false, companyId,
      isLid: true, lid, whatsappId: rh.id
    });
    expect(updated.id).toBe(hidden.id);
    await updated.reload();
    expect(updated.name).toBe("Carla Souza");
    expect(updated.number).toBe(phone);
  });

  it("contato novo que chega só com LID pega o telefone da agenda", async () => {
    const lid = `17${Date.now()}`.slice(0, 14);
    const phone = `5548${Date.now()}`.slice(0, 12);
    const row = await Baileys.findOne({ where: { whatsappId: rh.id } });
    const list = JSON.parse(row!.contacts);
    list.push({ id: `${phone}@s.whatsapp.net`, lid: `${lid}@lid`, name: "Diego" });
    await row!.update({ contacts: JSON.stringify(list) });

    const CreateOrUpdateContactService = (await import(
      "../../services/ContactServices/CreateOrUpdateContactService"
    )).default;
    const created = await CreateOrUpdateContactService({
      name: lid, number: lid, isGroup: false, companyId,
      isLid: true, lid, whatsappId: rh.id
    });
    expect(created.number).toBe(phone);
    expect(created.lid).toBe(lid);
  });
});

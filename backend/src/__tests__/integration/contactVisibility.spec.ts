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
import ListContactsService from "../../services/ContactServices/ListContactsService";
import SimpleListService from "../../services/ContactServices/SimpleListService";
import { hiddenContactWhatsappIds } from "../../helpers/ContactVisibility";

describe("Visibilidade dos contatos por conexão", () => {
  let companyId: number;
  let rhUser: User;
  let tiUser: User;
  let tiWhats: Whatsapp;

  beforeAll(async () => {
    const stamp = Date.now();
    const company = await Company.create({ name: `Empresa-vis-${stamp}`, status: true } as Company);
    companyId = company.id;

    const rh = await Queue.create({ name: `RH-${stamp}`, color: "#111111", companyId } as Queue);
    const ti = await Queue.create({ name: `TI-${stamp}`, color: "#222222", companyId } as Queue);

    const rhWhats = await Whatsapp.create({
      name: `RH-${stamp}`, companyId, provider: "fake", status: "CONNECTED"
    } as Whatsapp);
    tiWhats = await Whatsapp.create({
      name: `TI-${stamp}`, companyId, provider: "fake", status: "CONNECTED",
      contactsVisibility: "queues"
    } as Whatsapp);
    await rhWhats.$add("queues", rh);
    await tiWhats.$add("queues", ti);

    rhUser = await User.create({
      name: "Giovana", email: `rh-${stamp}@t.test`, password: "Senha123!", profile: "supervisor", companyId
    } as User);
    await rhUser.$set("queues", [rh.id]);
    tiUser = await User.create({
      name: "Daniel", email: `ti-${stamp}@t.test`, password: "Senha123!", profile: "user", companyId
    } as User);
    await tiUser.$set("queues", [ti.id]);

    await Contact.bulkCreate([
      { name: "Cliente RH", number: `5511${stamp}`.slice(0, 13), companyId, whatsappId: rhWhats.id },
      { name: "Cliente TI", number: `5521${stamp}`.slice(0, 13), companyId, whatsappId: tiWhats.id },
      { name: "Cadastro manual", number: `5531${stamp}`.slice(0, 13), companyId }
    ] as any[]);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  const names = (list: Contact[]) => list.map(c => c.name).sort();

  it("quem não atende a fila da conexão restrita não vê os contatos dela", async () => {
    const hidden = await hiddenContactWhatsappIds(rhUser.id, "supervisor", companyId);
    expect(hidden).toEqual([tiWhats.id]);

    const { contacts } = await ListContactsService({ companyId, hiddenWhatsappIds: hidden });
    expect(names(contacts)).toEqual(["Cadastro manual", "Cliente RH"]);

    const simple = await SimpleListService({ companyId, hiddenWhatsappIds: hidden });
    expect(names(simple)).toEqual(["Cadastro manual", "Cliente RH"]);
  });

  it("quem atende a fila da conexão restrita vê os contatos dela", async () => {
    const hidden = await hiddenContactWhatsappIds(tiUser.id, "user", companyId);
    expect(hidden).toEqual([]);
    const { contacts } = await ListContactsService({ companyId, hiddenWhatsappIds: hidden });
    expect(names(contacts)).toEqual(["Cadastro manual", "Cliente RH", "Cliente TI"]);
  });

  it("admin vê tudo", async () => {
    expect(await hiddenContactWhatsappIds(rhUser.id, "admin", companyId)).toEqual([]);
  });

  it("conexão de volta para 'toda a empresa' libera os contatos", async () => {
    await tiWhats.update({ contactsVisibility: "company" });
    expect(await hiddenContactWhatsappIds(rhUser.id, "supervisor", companyId)).toEqual([]);
    await tiWhats.update({ contactsVisibility: "queues" });
  });
});

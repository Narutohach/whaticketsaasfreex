jest.mock("../../libs/socket", () => {
  const chain: any = { to: () => chain, emit: () => chain };
  return { getIO: () => chain, initIO: jest.fn() };
});

import sequelize from "../../database";
import Company from "../../models/Company";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import FindOrCreateTicketService from "../../services/TicketServices/FindOrCreateTicketService";

describe("Atendimento por conexão", () => {
  afterAll(async () => {
    await sequelize.close();
  });

  it("contato que já fala com a TI ganha atendimento próprio ao escrever no RH", async () => {
    const stamp = Date.now();
    const company = await Company.create({ name: `Empresa-tpc-${stamp}`, status: true } as Company);
    const ti = await Whatsapp.create({
      name: `TI-${stamp}`, companyId: company.id, provider: "fake", status: "CONNECTED"
    } as Whatsapp);
    const rh = await Whatsapp.create({
      name: `RH-${stamp}`, companyId: company.id, provider: "fake", status: "CONNECTED"
    } as Whatsapp);
    const contact = await Contact.create({
      name: "Daniel", number: `5543${stamp}`.slice(0, 12), companyId: company.id
    } as Contact);

    // Atendimento recente pela TI (atualizado agora).
    const tiTicket = await FindOrCreateTicketService(contact, ti.id, 1, company.id);
    expect(tiTicket.whatsappId).toBe(ti.id);

    // Mesma pessoa escreve para o número do RH.
    const rhTicket = await FindOrCreateTicketService(contact, rh.id, 1, company.id);

    expect(rhTicket.id).not.toBe(tiTicket.id);
    expect(rhTicket.whatsappId).toBe(rh.id);
    // O atendimento da TI continua da TI.
    expect((await Ticket.findByPk(tiTicket.id))!.whatsappId).toBe(ti.id);

    // Nova mensagem no RH volta para o atendimento do RH.
    const again = await FindOrCreateTicketService(contact, rh.id, 1, company.id);
    expect(again.id).toBe(rhTicket.id);
  });
});

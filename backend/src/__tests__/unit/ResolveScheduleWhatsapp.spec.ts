jest.mock("../../models/Whatsapp", () => ({
  findOne: jest.fn(),
  findAll: jest.fn()
}));
jest.mock("../../models/Ticket", () => ({ findOne: jest.fn() }));
jest.mock("../../models/Contact", () => ({}));

import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import {
  resolveScheduleWhatsapp,
  assertScheduleWhatsapp
} from "../../services/ScheduleServices/ResolveScheduleWhatsapp";

const W = Whatsapp as any;
const T = Ticket as any;

const fake = { id: 2, provider: "fake", status: "CONNECTED", isDefault: true };
const real = { id: 3, provider: "baileys", status: "CONNECTED", isDefault: false };
const realContact = { id: 10, isFake: false } as any;

describe("resolveScheduleWhatsapp", () => {
  beforeEach(() => jest.resetAllMocks());

  it("usa a conexão escolhida no agendamento", async () => {
    W.findOne.mockResolvedValue(real);
    const w = await resolveScheduleWhatsapp({ companyId: 1, whatsappId: 3, contact: realContact });
    expect(w.id).toBe(3);
  });

  it("falha (não troca de número) se a conexão escolhida está desconectada", async () => {
    W.findOne.mockResolvedValue({ ...real, status: "DISCONNECTED" });
    await expect(
      resolveScheduleWhatsapp({ companyId: 1, whatsappId: 3, contact: realContact })
    ).rejects.toMatchObject({ message: "ERR_SCHEDULE_CONNECTION_OFFLINE" });
  });

  it("sem escolha, usa a conexão do último atendimento do contato", async () => {
    T.findOne.mockResolvedValue({ whatsapp: real });
    const w = await resolveScheduleWhatsapp({ companyId: 1, whatsappId: null, contact: realContact });
    expect(w.id).toBe(3);
    expect(W.findAll).not.toHaveBeenCalled();
  });

  it("nunca manda contato real pela conexão de simulação, mesmo sendo a padrão", async () => {
    T.findOne.mockResolvedValue({ whatsapp: fake });
    W.findAll.mockResolvedValue([fake, real]);
    const w = await resolveScheduleWhatsapp({ companyId: 1, whatsappId: null, contact: realContact });
    expect(w.id).toBe(3);
  });

  it("erro claro quando só existe a conexão de simulação", async () => {
    T.findOne.mockResolvedValue(null);
    W.findAll.mockResolvedValue([fake]);
    await expect(
      resolveScheduleWhatsapp({ companyId: 1, whatsappId: null, contact: realContact })
    ).rejects.toMatchObject({ message: "ERR_SCHEDULE_NO_CONNECTION" });
  });

  it("contato de teste (simulação) continua saindo pela conexão fake", async () => {
    T.findOne.mockResolvedValue(null);
    W.findAll.mockResolvedValue([fake, real]);
    const w = await resolveScheduleWhatsapp({
      companyId: 1,
      whatsappId: null,
      contact: { id: 11, isFake: true } as any
    });
    expect(w.id).toBe(2);
  });
});

describe("assertScheduleWhatsapp", () => {
  beforeEach(() => jest.resetAllMocks());

  it("vazio = automático", async () => {
    expect(await assertScheduleWhatsapp("", 1)).toBeNull();
    expect(await assertScheduleWhatsapp(null, 1)).toBeNull();
  });

  it("recusa conexão de outra empresa", async () => {
    W.findOne.mockResolvedValue(null);
    await expect(assertScheduleWhatsapp(99, 1)).rejects.toMatchObject({
      message: "ERR_SCHEDULE_INVALID_CONNECTION"
    });
  });
});

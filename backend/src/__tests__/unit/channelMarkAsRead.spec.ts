const mockChatModify = jest.fn().mockResolvedValue(undefined);
const mockReadMessages = jest.fn().mockResolvedValue(undefined);

jest.mock("../../libs/wbot", () => ({
  getWbot: jest.fn().mockReturnValue({
    chatModify: (...args: unknown[]) => mockChatModify(...args),
    readMessages: (...args: unknown[]) => mockReadMessages(...args)
  })
}));

jest.mock("../../models/Ticket", () => ({}));

const mockFindByPk = jest.fn();
const mockFindAll = jest.fn();
jest.mock("../../models/Message", () => ({
  findByPk: (...args: unknown[]) => mockFindByPk(...args),
  findAll: (...args: unknown[]) => mockFindAll(...args)
}));

// eslint-disable-next-line import/first -- precisa vir depois dos jest.mock acima
import { BaileysChannelProvider } from "../../services/Channels/BaileysChannelProvider";

const msg = (id: string, remoteJid: string, fromMe = false) => ({
  id,
  ticketId: 6,
  dataJson: JSON.stringify({ key: { id, remoteJid, fromMe } }),
  ticket: { isGroup: false, contact: { number: "5511999999999" } }
});

describe("BaileysChannelProvider.markAsRead", () => {
  const provider = new BaileysChannelProvider(1);

  beforeEach(() => {
    jest.clearAllMocks();
    mockFindAll.mockResolvedValue([]);
  });

  it("envia recibo de leitura (tiques azuis) de todas as não lidas, com o jid original (@lid)", async () => {
    mockFindByPk.mockResolvedValueOnce(msg("m3", "8087876444210@lid"));
    mockFindAll.mockResolvedValueOnce([
      msg("m3", "8087876444210@lid"),
      msg("m2", "8087876444210@lid"),
      msg("m1", "8087876444210@lid")
    ]);

    await provider.markAsRead("m3");

    expect(mockReadMessages).toHaveBeenCalledTimes(1);
    const keys = mockReadMessages.mock.calls[0][0];
    expect(keys.map((k: any) => k.id).sort()).toEqual(["m1", "m2", "m3"]);
    expect(keys.every((k: any) => k.remoteJid === "8087876444210@lid")).toBe(true);
    // a sincronização da conversa usa o mesmo jid, não um montado pelo número
    expect(mockChatModify).toHaveBeenCalledWith(expect.anything(), "8087876444210@lid");
  });

  it("falha do chatModify (sem app-state key) não impede o recibo", async () => {
    mockFindByPk.mockResolvedValueOnce(msg("m1", "5511999999999@s.whatsapp.net"));
    mockChatModify.mockRejectedValueOnce(new Error("App state key not present!"));

    await expect(provider.markAsRead("m1")).resolves.toBeUndefined();
    expect(mockReadMessages).toHaveBeenCalled();
  });

  it("não faz nada quando a mensagem não existe mais", async () => {
    mockFindByPk.mockResolvedValueOnce(null);

    await provider.markAsRead("unknown");

    expect(mockReadMessages).not.toHaveBeenCalled();
    expect(mockChatModify).not.toHaveBeenCalled();
  });

  it("não faz nada para mensagem enviada pelo atendente (fromMe)", async () => {
    mockFindByPk.mockResolvedValueOnce(msg("m2", "5511999999999@s.whatsapp.net", true));

    await provider.markAsRead("m2");

    expect(mockReadMessages).not.toHaveBeenCalled();
    expect(mockChatModify).not.toHaveBeenCalled();
  });
});

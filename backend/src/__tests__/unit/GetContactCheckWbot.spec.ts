const sessions: Record<number, any> = {};

jest.mock("../../libs/wbot", () => ({
  getWbot: jest.fn((id: number) => {
    if (!sessions[id]) throw new Error("ERR_WAPP_NOT_INITIALIZED");
    return sessions[id];
  })
}));
jest.mock("../../helpers/GetDefaultWhatsApp", () => jest.fn());
jest.mock("../../models/Whatsapp", () => ({ findAll: jest.fn() }));

import GetContactCheckWbot from "../../helpers/GetContactCheckWbot";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import Whatsapp from "../../models/Whatsapp";

const mockDefault = GetDefaultWhatsApp as unknown as jest.Mock;
const mockFindAll = (Whatsapp as any).findAll as jest.Mock;

describe("GetContactCheckWbot", () => {
  beforeEach(() => {
    Object.keys(sessions).forEach(k => delete sessions[Number(k)]);
  });

  it("usa a conexão padrão quando ela é Baileys com sessão ativa", async () => {
    sessions[1] = { id: 1 };
    mockDefault.mockResolvedValue({ id: 1, provider: "baileys" });

    const result = await GetContactCheckWbot(10);

    expect(result.whatsapp.id).toBe(1);
    expect(mockFindAll).not.toHaveBeenCalled();
  });

  it("prefere uma Baileys real quando a padrão é fake", async () => {
    sessions[2] = { id: 2, type: "fake" };
    sessions[3] = { id: 3 };
    mockDefault.mockResolvedValue({ id: 2, provider: "fake" });
    mockFindAll.mockResolvedValue([{ id: 3, provider: "baileys" }]);

    const result = await GetContactCheckWbot(10);

    expect(result.whatsapp.id).toBe(3);
    expect(result.wbot).toBe(sessions[3]);
  });

  it("cai na padrão quando não há Baileys com sessão carregada", async () => {
    sessions[2] = { id: 2, type: "fake" };
    mockDefault.mockResolvedValue({ id: 2, provider: "fake" });
    mockFindAll.mockResolvedValue([{ id: 3, provider: "baileys" }]);

    const result = await GetContactCheckWbot(10);

    expect(result.whatsapp.id).toBe(2);
  });
});

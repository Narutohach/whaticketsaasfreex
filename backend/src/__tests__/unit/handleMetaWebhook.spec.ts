const mockFindOne = jest.fn();
const mockListener = jest.fn();
const mockEmit = jest.fn();
const mockSession = { id: 5, ev: { emit: mockEmit } };
const mockGetWbot = jest.fn();
const mockInitMeta = jest.fn();

jest.mock("../../models/Whatsapp", () => ({
  findOne: (...args: unknown[]) => mockFindOne(...args)
}));

jest.mock("../../libs/wbot", () => ({
  getWbot: (...args: unknown[]) => mockGetWbot(...args),
  initMetaWASocket: (...args: unknown[]) => mockInitMeta(...args)
}));

jest.mock("../../services/WbotServices/wbotMessageListener", () => ({
  wbotMessageListener: (...args: unknown[]) => mockListener(...args)
}));

jest.mock("../../helpers/crypto", () => ({ decrypt: (v: string) => v }));

const mockContactFindAll = jest.fn().mockResolvedValue([]);
jest.mock("../../models/Contact", () => ({
  findAll: (...args: unknown[]) => mockContactFindAll(...args)
}));

// eslint-disable-next-line import/first -- precisa vir depois dos jest.mock acima
import HandleMetaWebhookService, {
  brazilAlternateNumber
} from "../../services/Channels/HandleMetaWebhookService";

const change = (phoneNumberId: string, value: Record<string, unknown>) => ({
  field: "messages",
  value: { metadata: { phone_number_id: phoneNumberId }, ...value }
});

describe("HandleMetaWebhookService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetWbot.mockReturnValue(mockSession);
  });

  it("busca a conexão pela coluna phoneNumberId, não por number", async () => {
    mockFindOne.mockResolvedValue({ id: 5, companyId: 2 });
    await HandleMetaWebhookService({
      object: "whatsapp_business_account",
      entry: [{ changes: [change("PNID", { messages: [] })] }]
    });
    const where = mockFindOne.mock.calls[0][0].where;
    expect(where.phoneNumberId).toBe("PNID");
    expect(where.number).toBeUndefined();
  });

  it("percorre todos os entries/changes e emite upsert e update", async () => {
    mockFindOne.mockResolvedValue({ id: 5, companyId: 2 });

    const result = await HandleMetaWebhookService({
      object: "whatsapp_business_account",
      entry: [
        { changes: [change("PNID", { messages: [{ id: "w1", from: "551", type: "text", text: { body: "a" } }] })] },
        {
          changes: [
            change("PNID", { statuses: [{ id: "w0", status: "read", recipient_id: "551" }] }),
            change("PNID", { messages: [{ id: "w2", from: "551", type: "text", text: { body: "b" } }] })
          ]
        }
      ]
    });

    expect(result).toEqual({ messages: 2, statuses: 1, unknownPhoneNumberIds: [] });
    const upserts = mockEmit.mock.calls.filter(c => c[0] === "messages.upsert");
    expect(upserts.map(c => c[1].messages[0].key.id)).toEqual(["w1", "w2"]);
    const updates = mockEmit.mock.calls.filter(c => c[0] === "messages.update");
    expect(updates[0][1]).toEqual([
      { key: { id: "w0", remoteJid: "551@s.whatsapp.net", fromMe: true }, update: { status: 4 } }
    ]);
  });

  it("cria a ponte e conecta o listener quando a sessão ainda não existe", async () => {
    mockFindOne.mockResolvedValue({ id: 5, companyId: 2 });
    mockGetWbot.mockImplementation(() => {
      throw new Error("ERR_WAPP_NOT_INITIALIZED");
    });
    mockInitMeta.mockReturnValue({ session: mockSession, isNew: true });

    await HandleMetaWebhookService({
      object: "whatsapp_business_account",
      entry: [{ changes: [change("PNID", { messages: [{ id: "w1", from: "1", type: "text", text: { body: "x" } }] })] }]
    });

    expect(mockListener).toHaveBeenCalledWith(mockSession, 2);
    expect(mockEmit).toHaveBeenCalledWith("messages.upsert", expect.anything());
  });

  it("phone_number_id desconhecido não emite nada", async () => {
    mockFindOne.mockResolvedValue(null);
    const result = await HandleMetaWebhookService({
      object: "whatsapp_business_account",
      entry: [{ changes: [change("OUTRO", { messages: [{ id: "w", from: "1", type: "text" }] })] }]
    });
    expect(result.unknownPhoneNumberIds).toEqual(["OUTRO"]);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it("usa o contato existente com 9º dígito quando o wa_id vem sem ele", async () => {
    mockFindOne.mockResolvedValue({ id: 5, companyId: 2 });
    mockContactFindAll
      .mockResolvedValueOnce([]) // ninguém com o número exato de 12 dígitos
      .mockResolvedValueOnce([{ number: "5511987654321" }]); // existe com 13

    await HandleMetaWebhookService({
      object: "whatsapp_business_account",
      entry: [{ changes: [change("PNID", { messages: [{ id: "w1", from: "551187654321", type: "text", text: { body: "oi" } }] })] }]
    });

    const upsert = mockEmit.mock.calls.find(c => c[0] === "messages.upsert");
    expect(upsert[1].messages[0].key.remoteJid).toBe("5511987654321@s.whatsapp.net");
  });
});

describe("brazilAlternateNumber", () => {
  it("alterna celular entre 12 e 13 dígitos", () => {
    expect(brazilAlternateNumber("551187654321")).toBe("5511987654321");
    expect(brazilAlternateNumber("5511987654321")).toBe("551187654321");
  });

  it("não mexe em fixo nem em número estrangeiro", () => {
    expect(brazilAlternateNumber("551132654321")).toBeNull();
    expect(brazilAlternateNumber("14155550123")).toBeNull();
  });
});

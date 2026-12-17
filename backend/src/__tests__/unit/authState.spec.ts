const mockInitAuthCreds = jest.fn(() => ({
  me: undefined as any,
  registrationId: 1
}));

jest.mock("@whiskeysockets/baileys", () => ({
  __esModule: true,
  BufferJSON: {
    replacer: undefined,
    reviver: undefined
  },
  initAuthCreds: mockInitAuthCreds,
  proto: {
    Message: {
      AppStateSyncKeyData: {
        fromObject: (v: any) => v
      }
    }
  }
}));

import authState from "../../helpers/authState";
import Whatsapp from "../../models/Whatsapp";

describe("authState — sincronização em memória após pareamento", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockInitAuthCreds.mockClear();
  });

  it("atualiza whatsapp.session via setDataValue ao salvar e preserva credenciais no 515", async () => {
    const updateSpy = jest
      .spyOn(Whatsapp, "update")
      .mockResolvedValue([1] as any);

    const fakeWhatsapp: any = {
      id: 42,
      session: "",
      setDataValue: jest.fn((key: string, value: string) => {
        fakeWhatsapp[key] = value;
      })
    };

    const { state, saveState } = await authState(fakeWhatsapp);
    expect(mockInitAuthCreds).toHaveBeenCalledTimes(1);

    (state.creds as any).me = { id: "5511999999999@s.whatsapp.net" };
    await saveState();

    expect(updateSpy).toHaveBeenCalledWith(
      { session: expect.stringContaining("5511999999999@s.whatsapp.net") },
      { where: { id: 42 } }
    );
    expect(fakeWhatsapp.setDataValue).toHaveBeenCalledWith(
      "session",
      expect.stringContaining("5511999999999@s.whatsapp.net")
    );

    // Reabertura após 515 usando a mesma instância: restaura sem gerar credenciais novas.
    const reopened = await authState(fakeWhatsapp);
    expect(mockInitAuthCreds).toHaveBeenCalledTimes(1);
    expect((reopened.state.creds as any).me).toEqual({
      id: "5511999999999@s.whatsapp.net"
    });
  });

  it("atualiza whatsapp.session diretamente quando setDataValue não existe", async () => {
    jest.spyOn(Whatsapp, "update").mockResolvedValue([1] as any);

    const plainWhatsapp: any = {
      id: 99,
      session: ""
    };

    const { state, saveState } = await authState(plainWhatsapp);
    (state.creds as any).me = { id: "5511888888888@s.whatsapp.net" };
    await saveState();

    expect(plainWhatsapp.session).toContain("5511888888888@s.whatsapp.net");
  });
});

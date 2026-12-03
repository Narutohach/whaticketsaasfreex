const mockFindByPk = jest.fn();

jest.mock("../../models/Whatsapp", () => ({
  findByPk: (...args: unknown[]) => mockFindByPk(...args)
}));

jest.mock("../../helpers/crypto", () => ({
  decrypt: (value: string) => `plain:${value}`
}));

// eslint-disable-next-line import/first -- precisa vir depois dos jest.mock acima
import {
  createMetaSocket,
  describeMetaDeliveryError,
  downloadMetaMedia,
  MESSAGE_ACK_FAILED,
  metaMessageToWAMessage,
  metaStatusToUpdate,
  sendBaileysContentViaMeta
} from "../../services/Channels/MetaSocketAdapter";
// eslint-disable-next-line import/first
import {
  DEFAULT_META_API_VERSION,
  MetaCloudApiChannelProvider,
  resolveApiVersion
} from "../../services/Channels/MetaCloudApiChannelProvider";

const buildProvider = () =>
  ({
    sendText: jest.fn().mockResolvedValue({ id: "wamid.TEXT" }),
    sendInteractive: jest.fn().mockResolvedValue({ id: "wamid.INTERACTIVE" }),
    sendReaction: jest.fn().mockResolvedValue({ id: "wamid.REACTION" }),
    uploadMedia: jest.fn().mockResolvedValue("MEDIA_ID"),
    sendMediaById: jest.fn().mockResolvedValue({ id: "wamid.MEDIA" })
  }) as unknown as MetaCloudApiChannelProvider & Record<string, jest.Mock>;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

describe("metaMessageToWAMessage", () => {
  const contacts = [{ wa_id: "5511999990000", profile: { name: "Maria" } }];

  it("converte texto simples em conversation com pushName do contato", () => {
    const msg = metaMessageToWAMessage(
      { id: "wamid.1", from: "5511999990000", timestamp: "1700000000", type: "text", text: { body: "oi" } },
      contacts,
      9
    );
    expect(msg).toMatchObject({
      key: { id: "wamid.1", fromMe: false, remoteJid: "5511999990000@s.whatsapp.net" },
      message: { conversation: "oi" },
      pushName: "Maria",
      messageTimestamp: 1700000000
    });
  });

  it("texto em resposta vira extendedTextMessage com stanzaId", () => {
    const msg = metaMessageToWAMessage(
      { id: "wamid.2", from: "5511", type: "text", text: { body: "sim" }, context: { id: "wamid.0" } },
      [],
      9
    );
    expect(msg.message.extendedTextMessage).toEqual({ text: "sim", contextInfo: { stanzaId: "wamid.0" } });
  });

  it("mídia carrega o id da Meta e a conexão para download posterior", () => {
    const msg = metaMessageToWAMessage(
      {
        id: "wamid.3",
        from: "5511",
        type: "document",
        document: { id: "MID", mime_type: "application/pdf", filename: "nota.pdf", caption: "segue" }
      },
      [],
      9
    );
    expect(msg.message.documentMessage).toMatchObject({
      __metaMediaId: "MID",
      __metaWhatsappId: 9,
      mimetype: "application/pdf",
      fileName: "nota.pdf",
      caption: "segue",
      title: "segue"
    });
  });

  it("áudio de voz marca ptt", () => {
    const msg = metaMessageToWAMessage(
      { id: "wamid.4", from: "5511", type: "audio", audio: { id: "A", mime_type: "audio/ogg", voice: true } },
      [],
      9
    );
    expect(msg.message.audioMessage.ptt).toBe(true);
  });

  it("resposta de botão e de lista usam os formatos que o chatbot lê", () => {
    const button = metaMessageToWAMessage(
      { id: "w5", from: "1", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "opt1", title: "Sim" } } },
      [],
      9
    );
    expect(button.message.buttonsResponseMessage.selectedButtonId).toBe("opt1");

    const list = metaMessageToWAMessage(
      { id: "w6", from: "1", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "row2", title: "B" } } },
      [],
      9
    );
    expect(list.message.listResponseMessage.singleSelectReply.selectedRowId).toBe("row2");
  });

  it("tipo desconhecido vira texto informativo em vez de quebrar", () => {
    const msg = metaMessageToWAMessage({ id: "w7", from: "1", type: "order" }, [], 9);
    expect(msg.message.conversation).toContain("order");
  });
});

describe("metaStatusToUpdate", () => {
  it.each([
    ["sent", 2],
    ["delivered", 3],
    ["read", 4]
  ])("mapeia %s para ack %i", (status, ack) => {
    expect(metaStatusToUpdate({ id: "wamid.X", status, recipient_id: "5511" })).toEqual({
      key: { id: "wamid.X", remoteJid: "5511@s.whatsapp.net", fromMe: true },
      update: { status: ack }
    });
  });

  it("falha vira ack -1 (não o 0 padrão, que o front mostra como 'enviando') com o motivo", () => {
    const update = metaStatusToUpdate({
      id: "wamid.X",
      status: "failed",
      recipient_id: "554399067309",
      errors: [
        {
          code: 130497,
          title: "Business account is restricted from messaging users in this country."
        }
      ]
    });
    expect(update.update.status).toBe(MESSAGE_ACK_FAILED);
    expect(MESSAGE_ACK_FAILED).toBe(-1);
    expect(update.update.deliveryError).toContain("não tem permissão para enviar mensagens para este país");
    expect(update.update.deliveryError).toContain("código 130497");
  });

  it("falha com código desconhecido usa o texto da Meta", () => {
    const update = metaStatusToUpdate({
      id: "wamid.Y",
      status: "failed",
      recipient_id: "5511",
      errors: [{ code: 999999, title: "Something odd", error_data: { details: "Detalhe da Meta" } }]
    });
    expect(update.update.deliveryError).toBe("Não entregue: Detalhe da Meta. (código 999999)");
  });

  it("falha sem erros informados ainda grava um motivo genérico", () => {
    expect(describeMetaDeliveryError({ status: "failed" })).toMatch(/motivo não informado/);
  });

  it("ignora status desconhecido", () => {
    expect(metaStatusToUpdate({ id: "x", status: "deleted" })).toBeNull();
  });
});

describe("sendBaileysContentViaMeta", () => {
  it("texto com quoted envia context e ecoa extendedTextMessage", async () => {
    const provider = buildProvider();
    const result = await sendBaileysContentViaMeta(
      provider,
      "5511999990000@s.whatsapp.net",
      { text: "olá" },
      { quoted: { key: { id: "wamid.Q" } } }
    );
    expect(provider.sendText).toHaveBeenCalledWith({ to: "5511999990000", body: "olá", quotedMsgId: "wamid.Q" });
    expect(result).toEqual({
      id: "wamid.TEXT",
      message: { extendedTextMessage: { text: "olá", contextInfo: { stanzaId: "wamid.Q" } } }
    });
  });

  it("imagem em buffer faz upload, envia por id e guarda o buffer fora do JSON", async () => {
    const provider = buildProvider();
    const result = await sendBaileysContentViaMeta(provider, "5511@s.whatsapp.net", {
      image: JPEG,
      caption: "foto"
    });

    expect(provider.uploadMedia).toHaveBeenCalledWith(JPEG, "image/jpeg", expect.stringMatching(/\.jpg$/));
    expect(provider.sendMediaById).toHaveBeenCalledWith(
      expect.objectContaining({ to: "5511", mediaId: "MEDIA_ID", type: "image", caption: "foto" })
    );

    const echo = result.message.imageMessage;
    expect(echo.__metaMediaId).toBe("MEDIA_ID");
    expect(JSON.stringify(result.message)).not.toContain("__localBuffer");
    await expect(downloadMetaMedia(echo)).resolves.toEqual({ buffer: JPEG, mimetype: "image/jpeg" });
  });

  it("áudio ogg com codecs é enviado como audio/ogg", async () => {
    const provider = buildProvider();
    await sendBaileysContentViaMeta(provider, "5511@s.whatsapp.net", {
      audio: JPEG,
      mimetype: "audio/ogg; codecs=opus",
      ptt: true
    });
    expect(provider.uploadMedia).toHaveBeenCalledWith(JPEG, "audio/ogg", expect.stringMatching(/\.ogg$/));
    expect(provider.sendMediaById).toHaveBeenCalledWith(expect.objectContaining({ type: "audio" }));
  });

  it("botões viram mensagem interativa e o eco não duplica a lista", async () => {
    const provider = buildProvider();
    const result = await sendBaileysContentViaMeta(provider, "5511@s.whatsapp.net", {
      text: "Escolha:\n*1* - A",
      buttons: [{ buttonId: "a", buttonText: { displayText: "A" }, type: 1 }]
    });
    expect(provider.sendInteractive).toHaveBeenCalledWith(
      expect.objectContaining({ options: [{ id: "a", title: "A" }], bodyHasListing: true })
    );
    expect(result.message).toEqual({ conversation: "Escolha:\n*1* - A" });
  });

  it("reação usa o endpoint de reaction", async () => {
    const provider = buildProvider();
    await sendBaileysContentViaMeta(provider, "5511@s.whatsapp.net", {
      react: { key: { id: "wamid.T" }, text: "👍" }
    });
    expect(provider.sendReaction).toHaveBeenCalledWith("5511", "wamid.T", "👍");
  });

  it("apagar/editar não existe na Cloud API", async () => {
    const provider = buildProvider();
    await expect(
      sendBaileysContentViaMeta(provider, "5511@s.whatsapp.net", { delete: { id: "x" } })
    ).rejects.toMatchObject({ message: "ERR_META_ACTION_NOT_SUPPORTED" });
  });
});

describe("createMetaSocket", () => {
  beforeEach(() => mockFindByPk.mockReset());

  it("sendMessage envia pela Meta e ecoa em messages.upsert antes de resolver", async () => {
    mockFindByPk.mockResolvedValue({ id: 3, phoneNumberId: "PNID", token: "enc", apiVersion: "v20.0" });
    const sendText = jest
      .spyOn(MetaCloudApiChannelProvider.prototype, "sendText")
      .mockResolvedValue({ id: "wamid.OUT", status: "SENT", timestamp: 0 });

    const socket = createMetaSocket({ id: 3, name: "Oficial", number: "551130000000" } as any);
    const persisted: any[] = [];
    socket.ev.on("messages.upsert", async ({ messages }: any) => {
      await new Promise(r => setTimeout(r, 5));
      persisted.push(...messages);
    });

    const sent = await socket.sendMessage("5511999990000@s.whatsapp.net", { text: "oi" });

    expect(sendText).toHaveBeenCalledWith({ to: "5511999990000", body: "oi", quotedMsgId: undefined });
    expect(sent.key).toEqual({ remoteJid: "5511999990000@s.whatsapp.net", fromMe: true, id: "wamid.OUT" });
    expect(persisted).toHaveLength(1);
    expect(socket.user.id).toBe("551130000000@s.whatsapp.net");
    sendText.mockRestore();
  });

  it("sem credenciais falha com erro claro", async () => {
    mockFindByPk.mockResolvedValue({ id: 3, phoneNumberId: null, token: null });
    const socket = createMetaSocket({ id: 3, name: "Oficial" } as any);
    await expect(socket.sendMessage("1@s.whatsapp.net", { text: "oi" })).rejects.toMatchObject({
      message: "ERR_META_CLOUD_CREDENTIALS_MISSING"
    });
  });
});

describe("resolveApiVersion", () => {
  it("troca versão antiga gravada pela migration pelo padrão do servidor", () => {
    expect(resolveApiVersion("v20.0")).toBe(DEFAULT_META_API_VERSION);
    expect(resolveApiVersion("")).toBe(DEFAULT_META_API_VERSION);
    expect(resolveApiVersion(null)).toBe(DEFAULT_META_API_VERSION);
    expect(resolveApiVersion("lixo")).toBe(DEFAULT_META_API_VERSION);
  });

  it("mantém versão igual ou mais nova que o padrão", () => {
    expect(resolveApiVersion("v99.0")).toBe("v99.0");
    expect(resolveApiVersion(DEFAULT_META_API_VERSION)).toBe(DEFAULT_META_API_VERSION);
  });
});

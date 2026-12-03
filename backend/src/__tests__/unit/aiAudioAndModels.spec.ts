import fs from "fs";
import os from "os";
import path from "path";
import { DEFAULT_GEMINI_MODEL, normalizeGeminiModel } from "../../services/AI/AIProviderFactory";
import { OpenAIProvider } from "../../services/AI/providers/OpenAIProvider";
import { GeminiProvider } from "../../services/AI/providers/GeminiProvider";

describe("normalizeGeminiModel", () => {
  it.each(["gemini-3.8-flash", "gemini-3.7-flash", "gemini-1.5-flash", "", undefined, null])(
    "troca %p (inexistente/descontinuado/vazio) pelo padrão",
    model => {
      expect(normalizeGeminiModel(model as any)).toBe(DEFAULT_GEMINI_MODEL);
    }
  );

  it("mantém modelos válidos", () => {
    expect(normalizeGeminiModel("gemini-3.5-flash-lite")).toBe("gemini-3.5-flash-lite");
    expect(normalizeGeminiModel(" gemini-2.5-pro ")).toBe("gemini-2.5-pro");
  });
});

// O sandbox do Jest deste projeto não expõe FormData/Blob globais (o Node 24
// de produção expõe). Shim mínimo só para o teste inspecionar o envio.
class FormDataShim {
  private entries = new Map<string, unknown>();

  append(key: string, value: unknown) {
    this.entries.set(key, value);
  }

  get(key: string) {
    return this.entries.get(key);
  }
}
if (typeof (global as any).FormData === "undefined") {
  (global as any).FormData = FormDataShim;
}
if (typeof (global as any).Blob === "undefined") {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  (global as any).Blob = require("buffer").Blob;
}

describe("transcrição de áudio", () => {
  const originalFetch = global.fetch;
  const audioPath = path.join(os.tmpdir(), `audio-${Date.now()}.ogg`);

  beforeAll(() => fs.writeFileSync(audioPath, Buffer.from("OggS-fake-audio")));
  afterAll(() => fs.rmSync(audioPath, { force: true }));
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("OpenAI envia o arquivo para /v1/audio/transcriptions e devolve o texto", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ text: " quero segunda via do boleto " })
    });
    global.fetch = fetchMock as any;

    const provider = new OpenAIProvider({ apiKey: "sk-test" });
    await expect(provider.transcribeAudio(audioPath)).resolves.toBe("quero segunda via do boleto");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect(init.headers.Authorization).toBe("Bearer sk-test");
    expect(init.body.get("model")).toBe("whisper-1");
    expect(init.body.get("file")).toBeTruthy();
  });

  it("OpenAI propaga erro de chave inválida como AIError", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: { message: "Invalid API Key" } })
    }) as any;

    const provider = new OpenAIProvider({ apiKey: "sk-bad" });
    await expect(provider.transcribeAudio(audioPath)).rejects.toMatchObject({ code: "INVALID_API_KEY" });
  });

  it("Gemini manda o áudio inline (base64) e devolve a transcrição", async () => {
    const provider = new GeminiProvider({ apiKey: "g-test", defaultModel: "gemini-3.6-flash" });
    const spy = jest
      .spyOn(provider as any, "makeRequest")
      .mockResolvedValue({ candidates: [{ content: { parts: [{ text: "olá, tudo bem?" }] } }] });

    await expect(provider.transcribeAudio(audioPath)).resolves.toBe("olá, tudo bem?");
    const [model, payload] = spy.mock.calls[0] as [string, any];
    expect(model).toBe("gemini-3.6-flash");
    const inline = payload.contents[0].parts[1].inline_data;
    expect(inline.mime_type).toBe("audio/ogg");
    expect(Buffer.from(inline.data, "base64").toString()).toBe("OggS-fake-audio");
  });
});

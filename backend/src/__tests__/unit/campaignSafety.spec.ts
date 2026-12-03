import { countSpintaxVariations, resolveSpintax } from "../../helpers/Spintax";
import {
  applyCampaignSafety,
  BAILEYS_DEFAULT_DAILY_LIMIT,
  BAILEYS_MIN_GREATER_INTERVAL_SECONDS,
  BAILEYS_MIN_INTERVAL_SECONDS,
  isUnofficialProvider
} from "../../helpers/CampaignSafety";

// Gerador determinístico para sortear sempre a mesma posição.
const fixed = (value: number) => () => value;

describe("resolveSpintax", () => {
  it("sorteia uma opção de cada grupo e preserva variáveis como {nome}", () => {
    const text = "{Olá|Oi|Bom dia} {nome}, {tudo bem?|como vai?}";
    expect(resolveSpintax(text, fixed(0))).toBe("Olá {nome}, tudo bem?");
    expect(resolveSpintax(text, fixed(0.99))).toBe("Bom dia {nome}, como vai?");
  });

  it("resolve grupos aninhados e opções vazias", () => {
    expect(resolveSpintax("{Oi|Olá {nome|cliente}}{!|}", fixed(0.99))).toBe("Olá cliente");
    expect(resolveSpintax("{Oi|Olá {nome|cliente}}{!|}", fixed(0))).toBe("Oi!");
  });

  it("não mexe em texto sem grupo com |", () => {
    expect(resolveSpintax("Oi {nome}, seu pedido {numero} saiu")).toBe("Oi {nome}, seu pedido {numero} saiu");
    expect(resolveSpintax("")).toBe("");
  });

  it("gera textos diferentes entre contatos", () => {
    const text = "{Olá|Oi|E aí|Bom dia} {tudo certo|como vai|tudo bem}{?|!}";
    const results = new Set(Array.from({ length: 200 }, () => resolveSpintax(text)));
    expect(results.size).toBeGreaterThan(10);
    expect(countSpintaxVariations(text)).toBe(24);
  });
});

describe("applyCampaignSafety", () => {
  const aggressive = { messageInterval: 1, greaterInterval: 5, maxMessagesPerDay: 0 };

  it("WhatsApp Web: aplica piso de intervalo, jitter maior e limite diário padrão", () => {
    const pacing = applyCampaignSafety("baileys", aggressive);
    expect(pacing).toMatchObject({
      messageInterval: BAILEYS_MIN_INTERVAL_SECONDS,
      greaterInterval: BAILEYS_MIN_GREATER_INTERVAL_SECONDS,
      maxMessagesPerDay: BAILEYS_DEFAULT_DAILY_LIMIT,
      jitterRatio: 0.5
    });
    expect(pacing.adjustments).toHaveLength(3);
  });

  it("respeita configuração mais conservadora ou limite diário explícito do admin", () => {
    const pacing = applyCampaignSafety(null, { messageInterval: 40, greaterInterval: 120, maxMessagesPerDay: 500 });
    expect(pacing).toMatchObject({ messageInterval: 40, greaterInterval: 120, maxMessagesPerDay: 500 });
    expect(pacing.adjustments).toHaveLength(0);
  });

  it("API oficial e conexão simulada não recebem as travas do WhatsApp Web", () => {
    expect(applyCampaignSafety("meta_cloud", aggressive)).toMatchObject({ messageInterval: 1, maxMessagesPerDay: 0 });
    expect(applyCampaignSafety("fake", aggressive)).toMatchObject({ messageInterval: 1 });
    expect(isUnofficialProvider("baileys")).toBe(true);
    expect(isUnofficialProvider(undefined)).toBe(true);
    expect(isUnofficialProvider("meta_cloud")).toBe(false);
  });
});

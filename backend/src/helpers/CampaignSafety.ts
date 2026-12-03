/**
 * Proteções de campanha para conexões NÃO oficiais (Baileys / WhatsApp Web).
 *
 * O que mais derruba número é comportamento: ritmo de robô, volume alto e
 * mensagens para quem não conhece o número (gera denúncia/bloqueio). Estas
 * proteções valem mesmo que o admin configure intervalos agressivos nas
 * configurações de campanha. A API oficial (Meta) não entra aqui: lá o
 * controle é a qualidade do número e os limites da própria Meta.
 *
 * Os números são heurísticos (não há regra pública do WhatsApp) e
 * conservadores. Quem precisar de volume maior deve usar a API oficial ou
 * aumentar explicitamente o limite diário ("maxMessagesPerDay").
 */

/** Intervalo mínimo entre duas mensagens de campanha no mesmo número. */
export const BAILEYS_MIN_INTERVAL_SECONDS = 15;

/** Pausa longa mínima (depois de "longerIntervalAfter" mensagens). */
export const BAILEYS_MIN_GREATER_INTERVAL_SECONDS = 60;

/** Limite diário padrão quando o admin não configurou nenhum. */
export const BAILEYS_DEFAULT_DAILY_LIMIT = 250;

/** Variação aleatória do intervalo (0.5 = ±50%), maior que a padrão. */
export const BAILEYS_JITTER_RATIO = 0.5;

const OFFICIAL_PROVIDERS = ["meta_cloud", "meta"];

export const isUnofficialProvider = (provider?: string | null): boolean =>
  !OFFICIAL_PROVIDERS.includes(String(provider || "baileys")) && provider !== "fake";

export interface CampaignPacing {
  messageInterval: number;
  greaterInterval: number;
  maxMessagesPerDay: number;
  jitterRatio: number;
  /** O que foi ajustado, para log/aviso. */
  adjustments: string[];
}

export const applyCampaignSafety = (
  provider: string | null | undefined,
  settings: { messageInterval: number; greaterInterval: number; maxMessagesPerDay: number }
): CampaignPacing => {
  const pacing: CampaignPacing = {
    messageInterval: Number(settings.messageInterval) || 0,
    greaterInterval: Number(settings.greaterInterval) || 0,
    maxMessagesPerDay: Number(settings.maxMessagesPerDay) || 0,
    jitterRatio: 0.3,
    adjustments: []
  };
  if (!isUnofficialProvider(provider)) return pacing;

  pacing.jitterRatio = BAILEYS_JITTER_RATIO;
  if (pacing.messageInterval < BAILEYS_MIN_INTERVAL_SECONDS) {
    pacing.adjustments.push(
      `intervalo ${pacing.messageInterval}s -> ${BAILEYS_MIN_INTERVAL_SECONDS}s (mínimo para WhatsApp Web)`
    );
    pacing.messageInterval = BAILEYS_MIN_INTERVAL_SECONDS;
  }
  if (pacing.greaterInterval < BAILEYS_MIN_GREATER_INTERVAL_SECONDS) {
    pacing.adjustments.push(
      `pausa longa ${pacing.greaterInterval}s -> ${BAILEYS_MIN_GREATER_INTERVAL_SECONDS}s`
    );
    pacing.greaterInterval = BAILEYS_MIN_GREATER_INTERVAL_SECONDS;
  }
  if (pacing.maxMessagesPerDay <= 0) {
    pacing.adjustments.push(`limite diário padrão de ${BAILEYS_DEFAULT_DAILY_LIMIT} mensagens`);
    pacing.maxMessagesPerDay = BAILEYS_DEFAULT_DAILY_LIMIT;
  }
  return pacing;
};

import { AIProvider, AIProviderName } from "./AIProvider";
import { OpenAIProvider } from "./providers/OpenAIProvider";
import { GeminiProvider } from "./providers/GeminiProvider";
import { decrypt } from "../../helpers/crypto";
import AppError from "../../errors/AppError";

export interface AIProviderOptions {
  provider: AIProviderName | string;
  apiKey: string;
  model?: string;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";

// IDs que não existem na Gemini API (o modal de prompt chegou a oferecer
// gemini-3.8/3.7-flash) ou que já foram descontinuados (1.5). Prompts salvos
// com eles respondiam 404 MODEL_NOT_FOUND em toda mensagem.
const INVALID_GEMINI_MODELS = new Set([
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-1.5-flash",
  "gemini-1.5-pro"
]);

export const normalizeGeminiModel = (model?: string | null): string => {
  const trimmed = (model || "").trim();
  if (!trimmed || INVALID_GEMINI_MODELS.has(trimmed)) return DEFAULT_GEMINI_MODEL;
  return trimmed;
};

export class AIProviderFactory {
  static create(options: AIProviderOptions): AIProvider {
    const rawApiKey = options.apiKey ? decrypt(options.apiKey) : "";
    if (!rawApiKey) {
      throw new AppError("ERR_AI_API_KEY_REQUIRED");
    }

    const providerType = (options.provider || "openai").toLowerCase();

    switch (providerType) {
      case "gemini":
      case "google":
        return new GeminiProvider({
          apiKey: rawApiKey,
          defaultModel: normalizeGeminiModel(options.model)
        });

      case "openai":
      default:
        return new OpenAIProvider({
          apiKey: rawApiKey,
          defaultModel: options.model || "gpt-4o-mini"
        });
    }
  }
}

import {
  ChannelProvider,
  ChannelStatus,
  SendMediaInput,
  SendTemplateInput,
  SendTextInput,
  SentMessage
} from "./ChannelProvider";
import AppError from "../../errors/AppError";

export interface MetaCloudConfig {
  phoneNumberId: string;
  wabaId?: string;
  accessToken: string;
  apiVersion?: string;
}

export type MetaMediaType = "image" | "video" | "audio" | "document" | "sticker";

export interface SendMediaByIdInput {
  to: string;
  mediaId: string;
  type: MetaMediaType;
  caption?: string;
  filename?: string;
  quotedMsgId?: string;
}

export interface InteractiveOption {
  id: string;
  title: string;
}

export interface SendInteractiveInput {
  to: string;
  body: string;
  options: InteractiveOption[];
  buttonText?: string;
  quotedMsgId?: string;
  bodyHasListing?: boolean;
}

// v20.0 (padrão antigo) já saiu do ciclo de suporte da Graph API. A versão
// fica configurável por conexão (coluna apiVersion) ou globalmente via env,
// para dar para subir sem deploy de código quando a Meta descontinuar esta.
export const DEFAULT_META_API_VERSION =
  process.env.META_GRAPH_API_VERSION || "v23.0";

const versionNumber = (version?: string | null): number => {
  const match = /^v(\d+(?:\.\d+)?)$/.exec((version || "").trim());
  return match ? parseFloat(match[1]) : NaN;
};

// A migration gravou "v20.0" como default em toda conexão, e essa versão já
// saiu do suporte da Graph API. Uma versão salva só vale se não for mais
// antiga que o padrão do servidor; senão usa o padrão.
export const resolveApiVersion = (stored?: string | null): string => {
  const storedNumber = versionNumber(stored);
  const defaultNumber = versionNumber(DEFAULT_META_API_VERSION);
  if (!Number.isNaN(storedNumber) && !(storedNumber < defaultNumber)) {
    return (stored as string).trim();
  }
  return DEFAULT_META_API_VERSION;
};

// Sobrescrevível só para homologação/testes (mock local da Graph API).
export const GRAPH_HOST = (process.env.META_GRAPH_HOST || "https://graph.facebook.com").replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 30 * 1000;

// Limites documentados da Cloud API para mensagens interativas.
const MAX_BUTTONS = 3;
const MAX_BUTTON_TITLE = 20;
const MAX_LIST_ROWS = 10;
const MAX_ROW_TITLE = 24;

const truncate = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

export const toMetaMediaType = (mimetype: string): MetaMediaType => {
  if (mimetype === "image/webp") return "sticker";
  if (mimetype.startsWith("image")) return "image";
  if (mimetype.startsWith("video")) return "video";
  if (mimetype.startsWith("audio")) return "audio";
  return "document";
};

export class MetaCloudApiChannelProvider implements ChannelProvider {
  private phoneNumberId: string;

  private wabaId?: string;

  private accessToken: string;

  private apiVersion: string;

  constructor(config: MetaCloudConfig) {
    this.phoneNumberId = config.phoneNumberId;
    this.wabaId = config.wabaId;
    this.accessToken = config.accessToken;
    this.apiVersion = config.apiVersion || DEFAULT_META_API_VERSION;
  }

  private async rawFetch(url: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          ...(init.headers || {})
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (error: any) {
      throw new AppError(`Network error with Meta API: ${error.message}`);
    }
  }

  private async request(endpoint: string, method: string, data?: any): Promise<any> {
    const response = await this.rawFetch(`${GRAPH_HOST}/${this.apiVersion}/${endpoint}`, {
      method,
      headers: data ? { "Content-Type": "application/json" } : undefined,
      body: data ? JSON.stringify(data) : undefined
    });
    return this.parseResponse(response);
  }

  private async parseResponse(response: Response): Promise<any> {
    const text = await response.text();
    let parsed: any = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw new AppError(`Invalid response from Meta API: ${text}`);
    }
    if (!response.ok) {
      const error = new AppError(
        parsed.error?.message || `Meta Cloud API error (${response.status})`,
        response.status || 500
      );
      // Código numérico da Graph API (ex.: 135000), para quem precisa tratar casos específicos.
      (error as any).metaCode = parsed.error?.code;
      throw error;
    }
    return parsed;
  }

  private async postMessage(payload: Record<string, any>, quotedMsgId?: string): Promise<SentMessage> {
    const body: Record<string, any> = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...payload,
      to: String(payload.to).replace(/\D/g, "")
    };
    if (quotedMsgId) {
      body.context = { message_id: quotedMsgId };
    }

    const response = await this.request(`${this.phoneNumberId}/messages`, "POST", body);
    const messageId = response.messages?.[0]?.id || "";

    return {
      id: messageId,
      status: "SENT",
      timestamp: Date.now(),
      channelMessageId: messageId
    };
  }

  async sendText(input: SendTextInput): Promise<SentMessage> {
    return this.postMessage(
      {
        to: input.to,
        type: "text",
        text: { preview_url: false, body: input.body }
      },
      input.quotedMsgId
    );
  }

  async sendMedia(input: SendMediaInput): Promise<SentMessage> {
    const type = toMetaMediaType(input.mediaType);
    return this.postMessage({
      to: input.to,
      type,
      [type]: {
        link: input.mediaPath,
        // A Cloud API rejeita caption em áudio e sticker.
        ...(input.caption && (type === "image" || type === "video" || type === "document")
          ? { caption: input.caption }
          : {}),
        ...(input.filename && type === "document" ? { filename: input.filename } : {})
      }
    });
  }

  async sendMediaById(input: SendMediaByIdInput): Promise<SentMessage> {
    const { type } = input;
    return this.postMessage(
      {
        to: input.to,
        type,
        [type]: {
          id: input.mediaId,
          ...(input.caption && (type === "image" || type === "video" || type === "document")
            ? { caption: input.caption }
            : {}),
          ...(input.filename && type === "document" ? { filename: input.filename } : {})
        }
      },
      input.quotedMsgId
    );
  }

  /**
   * Botões (até 3) ou lista (até 10). Acima disso a Cloud API recusa a
   * mensagem interativa, então cai para texto numerado — a menos que
   * `bodyHasListing` diga que `body` já traz a lista por extenso (caso do
   * node "choice" do Flow Builder).
   */
  async sendInteractive(input: SendInteractiveInput): Promise<SentMessage> {
    const { options } = input;

    if (options.length > 0 && options.length <= MAX_BUTTONS) {
      return this.postMessage(
        {
          to: input.to,
          type: "interactive",
          interactive: {
            type: "button",
            body: { text: input.body || "-" },
            action: {
              buttons: options.map(opt => ({
                type: "reply",
                reply: { id: opt.id, title: truncate(opt.title, MAX_BUTTON_TITLE) }
              }))
            }
          }
        },
        input.quotedMsgId
      );
    }

    if (options.length > MAX_BUTTONS && options.length <= MAX_LIST_ROWS) {
      return this.postMessage(
        {
          to: input.to,
          type: "interactive",
          interactive: {
            type: "list",
            body: { text: input.body || "-" },
            action: {
              button: truncate(input.buttonText || "Escolher", MAX_BUTTON_TITLE),
              sections: [
                {
                  title: "Opções",
                  rows: options.map(opt => ({
                    id: opt.id,
                    title: truncate(opt.title, MAX_ROW_TITLE)
                  }))
                }
              ]
            }
          }
        },
        input.quotedMsgId
      );
    }

    const numbered = input.bodyHasListing
      ? ""
      : options.map((opt, i) => `*${i + 1}* - ${opt.title}`).join("\n");
    return this.sendText({
      to: input.to,
      body: numbered ? `${input.body}\n\n${numbered}` : input.body,
      quotedMsgId: input.quotedMsgId
    });
  }

  async sendReaction(to: string, messageId: string, emoji: string): Promise<SentMessage> {
    return this.postMessage({
      to,
      type: "reaction",
      reaction: { message_id: messageId, emoji }
    });
  }

  async sendTemplate(input: SendTemplateInput): Promise<SentMessage> {
    return this.postMessage({
      to: input.to,
      type: "template",
      template: {
        name: input.templateName,
        language: { code: input.language },
        components: input.components || []
      }
    });
  }

  async markAsRead(messageId: string): Promise<void> {
    await this.request(`${this.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId
    });
  }

  /** Sobe um arquivo para a Meta e devolve o media id (válido por 30 dias). */
  async uploadMedia(buffer: Buffer, mimetype: string, filename: string): Promise<string> {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", mimetype);
    form.append("file", new Blob([new Uint8Array(buffer)], { type: mimetype }), filename);

    const response = await this.rawFetch(
      `${GRAPH_HOST}/${this.apiVersion}/${this.phoneNumberId}/media`,
      { method: "POST", body: form }
    );
    const parsed = await this.parseResponse(response);
    if (!parsed.id) {
      throw new AppError("Meta API não devolveu id para a mídia enviada");
    }
    return parsed.id;
  }

  /**
   * Mídia recebida chega só com id: primeiro resolve a URL temporária, depois
   * baixa com o mesmo Bearer token (a URL não é pública).
   */
  async downloadMedia(mediaId: string): Promise<{ buffer: Buffer; mimetype: string }> {
    const info = await this.request(mediaId, "GET");
    if (!info.url) {
      throw new AppError(`Meta API não devolveu URL para a mídia ${mediaId}`);
    }
    const response = await this.rawFetch(info.url);
    if (!response.ok) {
      throw new AppError(`Falha ao baixar mídia ${mediaId} da Meta (${response.status})`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const mimetype =
      info.mime_type || response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
    return { buffer, mimetype };
  }

  async getStatus(): Promise<ChannelStatus> {
    try {
      const response = await this.request(this.phoneNumberId, "GET");
      if (response && response.id) {
        return "CONNECTED";
      }
      return "DISCONNECTED";
    } catch (err) {
      return "ERROR";
    }
  }

  async getPhoneInfo(): Promise<{ displayPhoneNumber?: string; verifiedName?: string }> {
    const response = await this.request(
      `${this.phoneNumberId}?fields=display_phone_number,verified_name`,
      "GET"
    );
    return {
      displayPhoneNumber: response.display_phone_number,
      verifiedName: response.verified_name
    };
  }

  /** Dados do número, incluindo se está em coexistência com o app WhatsApp Business. */
  async getPhoneDetails(): Promise<{
    displayPhoneNumber?: string;
    verifiedName?: string;
    isOnBizApp: boolean;
    platformType?: string;
  }> {
    const response = await this.request(
      `${this.phoneNumberId}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`,
      "GET"
    );
    return {
      displayPhoneNumber: response.display_phone_number,
      verifiedName: response.verified_name,
      isOnBizApp: response.is_on_biz_app === true,
      platformType: response.platform_type
    };
  }

  /**
   * Coexistência: pede à Meta para sincronizar contatos ("smb_app_state_sync")
   * ou o histórico de conversas ("history") do app WhatsApp Business. Cada tipo
   * só pode ser pedido uma vez e até 24h depois do onboarding; o resultado chega
   * depois, pelos webhooks de mesmo nome.
   */
  async requestSmbAppSync(syncType: "smb_app_state_sync" | "history"): Promise<string | undefined> {
    const response = await this.request(`${this.phoneNumberId}/smb_app_data`, "POST", {
      messaging_product: "whatsapp",
      sync_type: syncType
    });
    return response?.request_id;
  }

  /**
   * Inscreve o app (dono do token) na WABA. Sem isso a Meta não entrega os
   * webhooks daquela conta, mesmo com a URL de callback configurada no app.
   * É idempotente: repetir não duplica a inscrição.
   */
  async subscribeApp(): Promise<{ success: boolean; apps: string[] }> {
    if (!this.wabaId) {
      throw new AppError("WABA ID não configurado para esta conexão Meta Cloud", 400);
    }
    const result = await this.request(`${this.wabaId}/subscribed_apps`, "POST");
    const current = await this.request(`${this.wabaId}/subscribed_apps`, "GET");
    const apps = (current?.data || []).map(
      (entry: any) => entry?.whatsapp_business_api_data?.name || entry?.whatsapp_business_api_data?.id || "?"
    );
    return { success: Boolean(result?.success), apps };
  }

  async fetchTemplates(): Promise<any[]> {
    if (!this.wabaId) {
      throw new AppError("WABA ID não configurado para esta conexão Meta Cloud", 400);
    }
    const response = await this.request(`${this.wabaId}/message_templates`, "GET");
    return response.data || [];
  }
}

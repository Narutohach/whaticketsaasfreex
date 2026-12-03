import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import { isMetaProvider } from "../Channels/MetaSocketAdapter";

interface CampaignInput {
  whatsappId?: number | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  templateVariables?: unknown;
  confirmation?: boolean | string | null;
}

/**
 * Normaliza templateVariables para string JSON (o formulário pode mandar
 * array ou string) e garante as regras da API oficial: campanha em conexão
 * Meta precisa de template e não pode usar confirmação (a mensagem de
 * confirmação é texto livre, que a Meta recusa fora da janela de 24h).
 */
type Normalized<T> = Omit<T, "templateVariables"> & { templateVariables: string | null };

const ValidateMetaCampaign = async <T extends CampaignInput>(data: T): Promise<Normalized<T>> => {
  const normalized: any = { ...data };

  if (Array.isArray(normalized.templateVariables)) {
    normalized.templateVariables = JSON.stringify(
      normalized.templateVariables.map((v: unknown) => String(v ?? ""))
    );
  } else if (normalized.templateVariables === undefined) {
    // Ausente no payload: não mexe no valor gravado (update parcial).
    delete normalized.templateVariables;
  } else if (typeof normalized.templateVariables !== "string" || normalized.templateVariables === "") {
    normalized.templateVariables = null;
  }

  if (!normalized.whatsappId) return normalized;

  const whatsapp = await Whatsapp.findByPk(normalized.whatsappId, { attributes: ["id", "provider"] });
  if (!whatsapp || !isMetaProvider(whatsapp.provider)) return normalized;

  if (!normalized.templateName || !normalized.templateLanguage) {
    throw new AppError("ERR_META_CAMPAIGN_TEMPLATE_REQUIRED", 400);
  }
  if (normalized.confirmation === true || normalized.confirmation === "true") {
    throw new AppError("ERR_META_CAMPAIGN_CONFIRMATION_NOT_SUPPORTED", 400);
  }
  return normalized;
};

export default ValidateMetaCampaign;

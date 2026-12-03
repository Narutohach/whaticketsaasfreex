/**
 * Disparo de campanha pela API oficial: o primeiro contato com o cliente tem
 * que ser um template aprovado. As variáveis do template ({{1}}, {{2}}...) são
 * resolvidas por contato no momento de preparar o envio (mesmo momento em
 * que message1..5 são processadas) e guardadas em CampaignShipping.message.
 */
import Campaign from "../../models/Campaign";
import Whatsapp from "../../models/Whatsapp";
import { buildMetaProvider } from "../Channels/MetaSocketAdapter";
import { renderTemplatePreview } from "../Channels/MetaWindowService";
import { logger } from "../../utils/logger";

const SHIPPING_PREFIX = "__META_TEMPLATE__";

export const parseTemplateVariables = (raw?: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(v => String(v ?? "")) : [];
  } catch {
    return [];
  }
};

export const encodeShippingTemplateParams = (params: string[]): string =>
  `${SHIPPING_PREFIX}${JSON.stringify(params)}`;

export const decodeShippingTemplateParams = (message?: string | null): string[] => {
  if (!message || !message.startsWith(SHIPPING_PREFIX)) return [];
  try {
    const parsed = JSON.parse(message.slice(SHIPPING_PREFIX.length));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

// Definição do template (para o texto que fica no histórico) por campanha,
// para não consultar a Graph API a cada contato.
const definitionCache = new Map<number, { at: number; definition: any }>();
const CACHE_MS = 10 * 60 * 1000;

const getDefinition = async (campaign: Campaign, whatsapp: Whatsapp): Promise<any> => {
  const cached = definitionCache.get(campaign.id);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.definition;
  let definition: any = null;
  try {
    const templates = await buildMetaProvider(whatsapp).fetchTemplates();
    definition =
      templates.find(t => t.name === campaign.templateName && t.language === campaign.templateLanguage) ||
      null;
  } catch (err: any) {
    logger.warn(`Campanha ${campaign.id}: não foi possível buscar o template na Meta: ${err?.message}`);
  }
  definitionCache.set(campaign.id, { at: Date.now(), definition });
  return definition;
};

export const buildCampaignTemplateContent = async (
  campaign: Campaign,
  whatsapp: Whatsapp,
  params: string[]
): Promise<any> => {
  const components = params.length
    ? [{ type: "body", parameters: params.map(text => ({ type: "text", text })) }]
    : [];
  const definition = await getDefinition(campaign, whatsapp);
  return {
    __metaTemplate: {
      name: campaign.templateName,
      language: campaign.templateLanguage,
      components,
      previewText: renderTemplatePreview(definition, components) || `[Template: ${campaign.templateName}]`
    }
  };
};

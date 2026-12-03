/**
 * Regras da Cloud API que não existem no Baileys:
 *
 *  - Janela de atendimento de 24h: texto/mídia livres só podem ser enviados
 *    até 24h depois da última mensagem do cliente. Fora dela, só template
 *    aprovado — a Graph API até aceita a chamada, mas a mensagem falha depois
 *    (status "failed", erro 131047) e o atendente nunca fica sabendo.
 *  - Envio de template (com variáveis) a partir do ticket.
 */
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import GetTicketWbotWithRetry from "../../helpers/GetTicketWbotWithRetry";
import { buildMetaProvider, isMetaProvider } from "./MetaSocketAdapter";

export const META_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface MetaWindowInfo {
  isMeta: boolean;
  open: boolean;
  lastInboundAt: Date | null;
  expiresAt: Date | null;
}

const loadWhatsapp = async (ticket: Ticket): Promise<Whatsapp | null> => {
  if (!ticket.whatsappId) return null;
  if (ticket.whatsapp?.provider !== undefined && ticket.whatsapp?.id === ticket.whatsappId) {
    return ticket.whatsapp;
  }
  return Whatsapp.findByPk(ticket.whatsappId);
};

export const getMetaWindow = async (ticket: Ticket, now = new Date()): Promise<MetaWindowInfo> => {
  const whatsapp = await loadWhatsapp(ticket);
  if (!whatsapp || !isMetaProvider(whatsapp.provider)) {
    return { isMeta: false, open: true, lastInboundAt: null, expiresAt: null };
  }

  // A janela é por cliente + número da empresa, não por ticket: um ticket
  // novo aberto pelo atendente para um cliente que escreveu há 2h ainda está
  // dentro da janela.
  const lastInbound = await Message.findOne({
    where: { companyId: ticket.companyId, contactId: ticket.contactId, fromMe: false },
    include: [{ model: Ticket, as: "ticket", where: { whatsappId: whatsapp.id }, attributes: [] }],
    order: [["createdAt", "DESC"]],
    attributes: ["id", "createdAt"]
  });

  if (!lastInbound) {
    return { isMeta: true, open: false, lastInboundAt: null, expiresAt: null };
  }

  const lastInboundAt = new Date(lastInbound.createdAt);
  const expiresAt = new Date(lastInboundAt.getTime() + META_WINDOW_MS);
  return { isMeta: true, open: expiresAt.getTime() > now.getTime(), lastInboundAt, expiresAt };
};

export const assertMetaWindowOpen = async (ticket: Ticket): Promise<void> => {
  const window = await getMetaWindow(ticket);
  if (window.isMeta && !window.open) {
    throw new AppError("ERR_META_24H_WINDOW_CLOSED", 400);
  }
};

interface TemplateParameter {
  type: string;
  text?: string;
  [key: string]: unknown;
}

interface TemplateComponent {
  type: string;
  sub_type?: string;
  index?: string | number;
  parameters?: TemplateParameter[];
}

const fillPlaceholders = (text: string, parameters: TemplateParameter[] = []): string =>
  text.replace(/\{\{\s*(\d+)\s*\}\}/g, (match, index) => {
    const param = parameters[Number(index) - 1];
    return param?.text ?? match;
  });

/**
 * Texto que vai para o histórico do chat. A Graph API não devolve o texto
 * final do template, então ele é montado a partir da definição aprovada.
 */
export const renderTemplatePreview = (
  definition: any,
  components: TemplateComponent[] = []
): string => {
  if (!definition) return "";
  const paramsFor = (type: string) =>
    components.find(c => c.type?.toLowerCase() === type)?.parameters || [];

  const parts: string[] = [];
  (definition.components || []).forEach((component: any) => {
    const type = String(component.type || "").toLowerCase();
    if (type === "header" && component.format === "TEXT" && component.text) {
      parts.push(`*${fillPlaceholders(component.text, paramsFor("header"))}*`);
    } else if (type === "body" && component.text) {
      parts.push(fillPlaceholders(component.text, paramsFor("body")));
    } else if (type === "footer" && component.text) {
      parts.push(`_${component.text}_`);
    } else if (type === "buttons" && Array.isArray(component.buttons)) {
      parts.push(component.buttons.map((b: any) => `[${b.text}]`).join(" "));
    }
  });
  return parts.filter(Boolean).join("\n\n");
};

interface SendTemplateRequest {
  ticket: Ticket;
  templateName: string;
  language: string;
  components?: TemplateComponent[];
}

export const SendMetaTemplateService = async ({
  ticket,
  templateName,
  language,
  components = []
}: SendTemplateRequest): Promise<any> => {
  if (!templateName || !language) {
    throw new AppError("ERR_META_TEMPLATE_REQUIRED", 400);
  }

  const whatsapp = await Whatsapp.findByPk(ticket.whatsappId);
  if (!whatsapp || !isMetaProvider(whatsapp.provider)) {
    throw new AppError("ERR_META_TEMPLATE_ONLY_OFFICIAL_API", 400);
  }

  let definition: any = null;
  try {
    const templates = await buildMetaProvider(whatsapp).fetchTemplates();
    definition = templates.find(t => t.name === templateName && t.language === language);
  } catch {
    // Sem WABA ID não dá para buscar a definição; o envio em si não depende
    // dela, só o texto exibido no histórico.
  }
  if (definition && definition.status && definition.status !== "APPROVED") {
    throw new AppError("ERR_META_TEMPLATE_NOT_APPROVED", 400);
  }

  const previewText =
    renderTemplatePreview(definition, components) || `[Template: ${templateName}]`;

  const wbot = await GetTicketWbotWithRetry(ticket);
  const sent = await wbot.sendMessage(`${ticket.contact.number}@s.whatsapp.net`, {
    __metaTemplate: { name: templateName, language, components, previewText }
  } as any);

  await ticket.update({ lastMessage: previewText });
  return sent;
};

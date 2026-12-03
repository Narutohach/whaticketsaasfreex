import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import ContactList from "../../models/ContactList";
import ContactListItem from "../../models/ContactListItem";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import { brazilAlternateNumber } from "../Channels/brazilNumber";
import {
  BAILEYS_DEFAULT_DAILY_LIMIT,
  BAILEYS_MIN_INTERVAL_SECONDS,
  isUnofficialProvider
} from "../../helpers/CampaignSafety";

/**
 * Quantos contatos da lista NUNCA mandaram mensagem para a empresa. Disparar
 * para quem não conhece o número é o que mais gera denúncia e bloqueio — no
 * WhatsApp Web (Baileys) isso derruba o número; na API oficial derruba a
 * qualidade. O front mostra o aviso antes de a campanha ser salva.
 *
 * "Conversou" = existe ao menos uma mensagem recebida (fromMe = false) desse
 * contato na empresa, por qualquer conexão. Considera o 9º dígito brasileiro.
 */

interface Request {
  companyId: number;
  contactListId: number;
  whatsappId?: number;
}

export interface ContactRiskResult {
  total: number;
  neverTalked: number;
  unofficial: boolean;
  protections?: { minIntervalSeconds: number; defaultDailyLimit: number };
}

const ContactRiskService = async ({
  companyId,
  contactListId,
  whatsappId
}: Request): Promise<ContactRiskResult> => {
  const list = await ContactList.findOne({ where: { id: contactListId, companyId }, attributes: ["id"] });
  if (!list) throw new AppError("ERR_NO_CONTACTLIST_FOUND", 404);

  const items = await ContactListItem.findAll({
    where: { contactListId, companyId },
    attributes: ["number"]
  });
  const numbers = [...new Set(items.map(i => String(i.number || "").replace(/\D/g, "")).filter(Boolean))];

  // Cada número da lista com sua forma alternativa (com/sem 9º dígito).
  const lookup = new Map<string, string>();
  numbers.forEach(number => {
    lookup.set(number, number);
    const alternate = brazilAlternateNumber(number);
    if (alternate && !lookup.has(alternate)) lookup.set(alternate, number);
  });

  const talked = new Set<string>();
  if (lookup.size > 0) {
    const contacts = await Contact.findAll({
      where: { companyId, number: { [Op.in]: [...lookup.keys()] } },
      attributes: ["id", "number"]
    });
    const byId = new Map(contacts.map(c => [c.id, lookup.get(c.number) as string]));
    if (byId.size > 0) {
      const inbound = await Message.findAll({
        where: { companyId, fromMe: false, contactId: { [Op.in]: [...byId.keys()] } },
        attributes: ["contactId"],
        group: ["contactId"]
      });
      inbound.forEach(m => {
        const listNumber = byId.get(m.contactId);
        if (listNumber) talked.add(listNumber);
      });
    }
  }

  let unofficial = true;
  if (whatsappId) {
    const whatsapp = await Whatsapp.findOne({ where: { id: whatsappId, companyId }, attributes: ["provider"] });
    unofficial = isUnofficialProvider(whatsapp?.provider);
  }

  return {
    total: numbers.length,
    neverTalked: numbers.length - talked.size,
    unofficial,
    protections: unofficial
      ? { minIntervalSeconds: BAILEYS_MIN_INTERVAL_SECONDS, defaultDailyLimit: BAILEYS_DEFAULT_DAILY_LIMIT }
      : undefined
  };
};

export default ContactRiskService;

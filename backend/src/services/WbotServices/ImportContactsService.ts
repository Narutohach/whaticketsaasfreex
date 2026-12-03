import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import User from "../../models/User";
import { logger } from "../../utils/logger";
import ShowBaileysService from "../BaileysServices/ShowBaileysService";
import CreateContactService from "../ContactServices/CreateContactService";
import AppError from "../../errors/AppError";
import GetContactCheckWbot from "../../helpers/GetContactCheckWbot";
import { Op } from "sequelize";
import { lidPhoneMapFromAgenda } from "../../helpers/LidPhoneLookup";

interface PhoneContact {
  id: string;
  name?: string;
  notify?: string;
  verifiedName?: string;
}

/**
 * Conexão de onde vem a agenda: a do próprio atendente (RH importa a agenda
 * do número do RH), se for WhatsApp Web; senão a escolhida para validar
 * números (uma Baileys conectada).
 */
const pickImportWhatsapp = async (
  companyId: number,
  userId?: number | string
): Promise<Whatsapp> => {
  if (userId) {
    const user = await User.findByPk(userId, { attributes: ["whatsappId"] });
    if (user?.whatsappId) {
      const own = await Whatsapp.findOne({
        where: { id: user.whatsappId, companyId }
      });
      if (own && (!own.provider || own.provider === "baileys")) return own;
    }
  }
  const { whatsapp } = await GetContactCheckWbot(companyId);
  return whatsapp;
};

const ImportContactsService = async (
  companyId: number,
  userId?: number | string
): Promise<{ created: number; updated: number; resolved: number; whatsapp: string }> => {
  const whatsapp = await pickImportWhatsapp(companyId, userId);

  let phoneContacts: PhoneContact[] = [];
  try {
    const baileys = await ShowBaileysService(whatsapp.id);
    phoneContacts = baileys.contacts ? JSON.parse(baileys.contacts) : [];
  } catch (error) {
    logger.warn(
      `ImportContacts: agenda não sincronizada para a conexão ${whatsapp.id}: ${error}`
    );
  }

  // Só telefones: grupos, listas de transmissão e LIDs (identificador de
  // privacidade, que não é telefone) ficam de fora.
  const valid = (Array.isArray(phoneContacts) ? phoneContacts : []).filter(
    c => typeof c?.id === "string" && c.id.endsWith("@s.whatsapp.net")
  );

  if (!valid.length) {
    throw new AppError("ERR_CONTACTS_NOT_SYNCED");
  }

  let created = 0;
  let updated = 0;

  for (const { id, name, notify, verifiedName } of valid) {
    const number = id.split("@")[0].split(":")[0].replace(/\D/g, "");
    if (!number) continue;
    const displayName = name || notify || verifiedName || number;

    try {
      const existing = await Contact.findOne({ where: { number, companyId } });
      if (existing) {
        // Só troca o nome se ele ainda é o próprio número (sem nome salvo).
        if (name && existing.name === existing.number) {
          await existing.update({ name });
          updated += 1;
        }
      } else {
        await CreateContactService({
          number,
          name: displayName,
          companyId,
          whatsappId: whatsapp.id
        });
        created += 1;
      }
    } catch (error) {
      logger.error(`ImportContacts: não salvou um contato: ${error}`);
    }
  }

  // Contatos que só tinham o LID ("Número oculto pelo WhatsApp"): a agenda
  // traz LID e telefone juntos, então dá para preencher o telefone agora.
  let resolved = 0;
  const lidToPhone = await lidPhoneMapFromAgenda(whatsapp.id);
  if (lidToPhone.size) {
    const lidOnly = await Contact.findAll({
      where: { companyId, isLid: true, isGroup: false }
    });
    for (const c of lidOnly) {
      const lid = c.lid || c.number;
      const phone = lidToPhone.get(lid);
      if (!phone || c.number === phone) continue;
      const taken = await Contact.findOne({
        where: { companyId, number: phone, id: { [Op.ne]: c.id } }
      });
      if (taken) continue;
      await c.update({ number: phone, lid });
      resolved += 1;
    }
  }

  return { created, updated, resolved, whatsapp: whatsapp.name };
};

export default ImportContactsService;

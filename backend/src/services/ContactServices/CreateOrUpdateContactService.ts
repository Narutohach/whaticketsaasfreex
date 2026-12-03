import { getIO } from "../../libs/socket";
import Contact from "../../models/Contact";
import ContactCustomField from "../../models/ContactCustomField";
import { isNil } from "lodash";
import { Op } from "sequelize";
import { phoneForLid, isPlaceholderName } from "../../helpers/LidPhoneLookup";
interface ExtraInfo extends ContactCustomField {
  name: string;
  value: string;
}

interface Request {
  name: string;
  number: string;
  isGroup: boolean;
  email?: string;
  profilePicUrl?: string;
  companyId: number;
  extraInfo?: ExtraInfo[];
  whatsappId?: number;
  disableBot?: boolean;
  isLid?: boolean;
  lid?: string | null;
  isFake?: boolean;
}

const CreateOrUpdateContactService = async ({
  name,
  number: rawNumber,
  profilePicUrl,
  isGroup,
  email = "",
  companyId,
  extraInfo = [],
  whatsappId,
  disableBot = false,
  isLid = false,
  lid = null,
  isFake = false
}: Request): Promise<Contact> => {
  let number = isGroup ? rawNumber : rawNumber.replace(/[^0-9]/g, "");

  const io = getIO();
  let contact: Contact | null;

  const lidDigits = lid ? lid.replace(/[^0-9]/g, "") : null;

  // Só o LID (ex.: conversa iniciada por nós — o WhatsApp não manda o
  // telefone do destinatário): tenta o telefone pela agenda sincronizada.
  if (!isGroup && lidDigits && number === lidDigits) {
    const agendaPhone = await phoneForLid(whatsappId, lidDigits);
    if (agendaPhone) number = agendaPhone;
  }

  // Pelo telefone primeiro; com LID, também pelo LID (inclusive contatos
  // antigos, que guardavam o LID em `number`) — senão cada mensagem por LID
  // criaria um contato duplicado.
  contact = await Contact.findOne({ where: { number, companyId } });
  if (!contact && lidDigits) {
    contact = await Contact.findOne({
      where: {
        companyId,
        [Op.or]: [{ lid: lidDigits }, { number: lidDigits }]
      }
    });
  }

  if (contact && lidDigits && !isGroup) {
    const lidUpdate: Record<string, unknown> = {};
    if (contact.lid !== lidDigits) lidUpdate.lid = lidDigits;
    // Chegou por LID: as respostas precisam sair pelo LID. Só liga, nunca
    // desliga (ver comentário abaixo sobre não recalcular isLid).
    if (isLid && !contact.isLid) lidUpdate.isLid = true;
    // Contato antigo com o LID no lugar do telefone: agora que o WhatsApp
    // informou o telefone, corrige — se ninguém mais já usa esse telefone.
    if (contact.number === lidDigits && number !== lidDigits) {
      const phoneTaken = await Contact.findOne({
        where: { number, companyId, id: { [Op.ne]: contact.id } }
      });
      if (!phoneTaken) lidUpdate.number = number;
    }
    if (Object.keys(lidUpdate).length) {
      await contact.update(lidUpdate);
    }
  }

  if (contact) {
    // isLid is intentionally NOT touched here: it reflects how this chat was
    // originally addressed by WhatsApp (LID vs real phone number), which the
    // Signal session was negotiated against. Re-deriving it from every message
    // (including echoes of our own sent messages, which don't reliably report
    // the original addressing) would flip it back and forth and break sending.
    contact.update({ profilePicUrl });
    // Nome que é só um código (LID/número) troca pelo nome do perfil assim
    // que ele aparece (ex.: quando a pessoa responde).
    if (!isGroup && !isPlaceholderName(name) && isPlaceholderName(contact.name)) {
      await contact.update({ name });
    }
    if (isNil(contact.whatsappId === null)) {
      contact.update({
        whatsappId
      });
    }
    io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-contact`, {
      action: "update",
      contact
    });
  } else {
    contact = await Contact.create({
      name,
      number,
      profilePicUrl,
      email,
      isGroup,
      extraInfo,
      companyId,
      whatsappId,
      disableBot,
      isLid,
      lid: lidDigits,
      isFake
    });

    io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-contact`, {
      action: "create",
      contact
    });
  }

  return contact;
};

export default CreateOrUpdateContactService;

import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import ContactCustomField from "../../models/ContactCustomField";

interface ExtraInfo {
  id?: number;
  name: string;
  value: string;
}
interface ContactData {
  email?: string;
  number?: string;
  name?: string;
  active?: boolean;  
  extraInfo?: ExtraInfo[];
  disableBot?: boolean
}

interface Request {
  contactData: ContactData;
  contactId: string;
  companyId: number;
}

const UpdateContactService = async ({
  contactData,
  contactId,
  companyId
}: Request): Promise<Contact> => {
  const { email, name, number, extraInfo, active, disableBot } = contactData;

  const contact = await Contact.findOne({
    where: { id: contactId },
    attributes: ["id", "name", "number", "email", "companyId", "profilePicUrl", "active", "isLid", "lid"],
    include: ["extraInfo"]
  });

  if (contact?.companyId !== companyId) {
    throw new AppError("Não é possível alterar registros de outra empresa");
  }

  if (!contact) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  if (extraInfo) {
    await Promise.all(
      extraInfo.map(async (info: any) => {
        await ContactCustomField.upsert({ ...info, contactId: contact.id });
      })
    );

    await Promise.all(
      contact.extraInfo.map(async oldInfo => {
        const stillExists = extraInfo.findIndex(info => info.id === oldInfo.id);

        if (stillExists === -1) {
          await ContactCustomField.destroy({ where: { id: oldInfo.id } });
        }
      })
    );
  }

  // Contato por LID salvo antes da coluna `lid` tinha o LID em `number`.
  // Ao trocar o número à mão pelo telefone, o LID antigo tem que ser
  // preservado: as respostas continuam saindo por <lid>@lid (ContactJid).
  const lidUpdate: { lid?: string } = {};
  if (
    contact.isLid &&
    !contact.lid &&
    number &&
    number !== contact.number
  ) {
    lidUpdate.lid = contact.number;
  }

  await contact.update({
    ...lidUpdate,
    name,
    number,
    email,
	active,
  disableBot
  });

  await contact.reload({
    attributes: ["id", "name", "number", "email", "profilePicUrl", "active", "isLid", "lid"],
    include: ["extraInfo"]
  });

  return contact;
};

export default UpdateContactService;

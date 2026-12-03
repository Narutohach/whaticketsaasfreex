import Contact from "../../models/Contact";
import AppError from "../../errors/AppError";
import { contactVisibilityWhere } from "../../helpers/ContactVisibility";
import { FindOptions, Op } from "sequelize";

export interface SearchContactParams {
  companyId: string | number;
  name?: string;
  hiddenWhatsappIds?: number[];
}

const SimpleListService = async ({ name, companyId, hiddenWhatsappIds = [] }: SearchContactParams): Promise<Contact[]> => {
  let options: FindOptions = {
    order: [
      ['name', 'ASC']
    ]
  }

  if (name) {
    options.where = {
      name: {
        [Op.like]: `%${name}%`
      }
    }
  }

  options.where = {
    [Op.and]: [
      { ...options.where, companyId },
      contactVisibilityWhere(hiddenWhatsappIds)
    ]
  }

  const contacts = await Contact.findAll(options);

  if (!contacts) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  return contacts;
};

export default SimpleListService;

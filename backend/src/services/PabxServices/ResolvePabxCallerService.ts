import { Op } from "sequelize";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";

interface Request {
  companyId: number;
  callerNumber: string;
}

interface PabxCallerResolution {
  contact: { id: number; name: string; number: string } | null;
  ticket: { id: number; uuid: string; status: string } | null;
}

const normalizeNumber = (raw: string): string => (raw || "").replace(/\D/g, "");

const ResolvePabxCallerService = async ({
  companyId,
  callerNumber
}: Request): Promise<PabxCallerResolution> => {
  const number = normalizeNumber(callerNumber);
  if (number.length < 8) return { contact: null, ticket: null };

  const contact = await Contact.findOne({
    where: {
      companyId,
      number: { [Op.substring]: number.slice(-8) }
    }
  });

  const ticket = contact
    ? await Ticket.findOne({
        where: { contactId: contact.id, companyId },
        order: [["updatedAt", "DESC"]]
      })
    : null;

  return {
    contact: contact
      ? { id: contact.id, name: contact.name, number: contact.number }
      : null,
    ticket: ticket
      ? { id: ticket.id, uuid: ticket.uuid, status: ticket.status }
      : null
  };
};

export default ResolvePabxCallerService;

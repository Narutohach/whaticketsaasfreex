import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import Schedule from "../../models/Schedule";

export interface ContactDeleteImpact {
  contacts: number;
  tickets: number;
  messages: number;
  schedules: number;
}

/**
 * O que some junto ao excluir contatos: no banco, atendimentos, mensagens e
 * agendamentos do contato são apagados em cascata (sem volta). A tela mostra
 * esta conta antes de confirmar.
 */
const ContactDeleteImpactService = async (
  contactIds: (number | string)[],
  companyId: number
): Promise<ContactDeleteImpact> => {
  const ids = contactIds.map(Number).filter(Number.isFinite);
  if (!ids.length) return { contacts: 0, tickets: 0, messages: 0, schedules: 0 };

  const contacts = await Contact.count({ where: { id: ids, companyId } });
  const tickets = await Ticket.findAll({
    where: { contactId: ids, companyId },
    attributes: ["id"]
  });
  const ticketIds = tickets.map(t => t.id);
  const messages = ticketIds.length
    ? await Message.count({ where: { ticketId: ticketIds, companyId } })
    : 0;
  const schedules = await Schedule.count({ where: { contactId: ids, companyId } });

  return { contacts, tickets: ticketIds.length, messages, schedules };
};

export default ContactDeleteImpactService;

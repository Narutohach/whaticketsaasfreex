/**
 * Endereço (JID) do WhatsApp para falar com um contato.
 *
 * Conversas endereçadas por LID precisam continuar recebendo pelo LID: a
 * sessão Signal que o Baileys negociou é atrelada a essa identidade, e mandar
 * para o telefone faz a mensagem ficar com um tique só e nunca chegar.
 *
 * - grupo: <number>@g.us
 * - conversa por LID: <lid>@lid (contatos antigos guardavam o LID em `number`)
 * - demais: <number>@s.whatsapp.net
 */
export interface JidContact {
  number: string;
  isLid?: boolean | null;
  lid?: string | null;
}

export const contactJid = (contact: JidContact, isGroup = false): string => {
  if (isGroup) return `${contact.number}@g.us`;
  if (contact.isLid) return `${contact.lid || contact.number}@lid`;
  return `${contact.number}@s.whatsapp.net`;
};

/** Só os dígitos de um JID (`5543...@s.whatsapp.net` → `5543...`). */
export const jidDigits = (jid?: string | null): string =>
  (jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");

export default contactJid;

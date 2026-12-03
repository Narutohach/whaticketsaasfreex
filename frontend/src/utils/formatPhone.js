/**
 * Exibe um número de WhatsApp como telefone legível.
 *
 *   554399067309   → +55 (43) 9906-7309
 *   5543999067309  → +55 (43) 99906-7309
 *   14155550123    → +14155550123 (outros países: só o "+")
 *
 * Grupos e textos que não são número voltam como vieram. Só muda a
 * exibição: o valor salvo continua sendo só dígitos.
 */
export const formatPhone = (value) => {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  if (raw.includes("@") || raw.includes("-")) return raw; // grupos/JIDs
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;

  const br = digits.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  if (br) return `+55 (${br[1]}) ${br[2]}-${br[3]}`;

  if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return digits;
};

/**
 * Número de um contato para exibir. Contatos antigos que chegaram por LID
 * (identificador de privacidade do WhatsApp) guardavam o LID no lugar do
 * telefone; ele não é um telefone, então não é formatado como tal.
 */
export const formatContactNumber = (contact) => {
  if (!contact) return "";
  if (contact.isGroup) return contact.number || "";
  const lidOnly =
    contact.isLid && (!contact.lid || contact.lid === contact.number);
  if (lidOnly && !String(contact.number || "").startsWith("55")) {
    return "Número oculto pelo WhatsApp";
  }
  return formatPhone(contact.number);
};

export default formatPhone;

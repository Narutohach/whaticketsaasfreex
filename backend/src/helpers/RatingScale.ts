/**
 * A "Mensagem de avaliação" da conexão já traz a escala de notas?
 * Ex.: "1️⃣ Péssimo" (emoji de tecla) ou "1 - Péssimo" / "*1* - Péssimo".
 * Nesse caso ela é enviada como está, sem a escala padrão do sistema.
 */
export const ratingHasOwnScale = (message?: string | null): boolean => {
  if (!message) return false;
  if (/1️?⃣/.test(message) && /5️?⃣/.test(message)) return true;
  return (
    /(^|\n)\s*\*?1\*?\s*[-–.)]/.test(message) &&
    /(^|\n)\s*\*?5\*?\s*[-–.)]/.test(message)
  );
};

export default ratingHasOwnScale;

/**
 * Nota de 1 a 5 na resposta do cliente: "5", "5️⃣", "5⃣", "5 - Excelente",
 * "*5*". Qualquer outra coisa (texto, "10", "obrigado") → null.
 */
export const parseRating = (body?: string | null): number | null => {
  if (!body) return null;
  const text = body.trim().replace(/\*/g, "");
  const match = text.match(/^([1-5])(?:️?⃣)?(?=$|\s|[-–.)!,])/);
  if (!match) return null;
  // Depois da nota só cabe um rótulo curto ("Excelente", "- Bom"); frase
  // comprida ("5 currículos enviados") não é avaliação.
  const rest = text.slice(match[0].length).replace(/^[\s\-–.)!,]+/, "");
  if (rest.length > 12 || /\d/.test(rest)) return null;
  return Number(match[1]);
};

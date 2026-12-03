/**
 * Celular brasileiro com e sem o 9º dígito: 55 + DDD + 9XXXXXXXX (13) <->
 * 55 + DDD + XXXXXXXX (12). Fixos (8 dígitos começando em 2-5) não têm par.
 */
export const brazilAlternateNumber = (number: string): string | null => {
  if (!number.startsWith("55")) return null;
  if (number.length === 13 && number[4] === "9") {
    return number.slice(0, 4) + number.slice(5);
  }
  if (number.length === 12 && /[6-9]/.test(number[4])) {
    return `${number.slice(0, 4)}9${number.slice(4)}`;
  }
  return null;
};

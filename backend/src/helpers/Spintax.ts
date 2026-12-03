/**
 * Variação de texto ("spintax") para mensagens de campanha:
 *
 *   "{Olá|Oi|Bom dia} {nome}, {tudo bem?|como vai?}"
 *
 * Cada grupo `{a|b|c}` vira UMA das opções, sorteada por contato. Grupos sem
 * `|` (como `{nome}`, `{email}` ou variáveis da campanha) não são tocados,
 * então a sintaxe convive com as variáveis existentes. Aceita grupos
 * aninhados ("{Oi|Olá {nome|cliente}}"), resolvidos de dentro para fora, e
 * opções vazias ("{!|}" = com ou sem exclamação).
 *
 * Objetivo: a mesma campanha chegar com redações diferentes — parece menos
 * disparo em massa para quem recebe (menos denúncias/bloqueios) e, nas
 * denúncias que acontecerem, o WhatsApp não vê o mesmo texto repetido.
 */

// Grupo mais interno: chaves sem outras chaves dentro e com pelo menos um "|".
const INNERMOST_GROUP = /\{([^{}]*\|[^{}]*)\}/;

export const resolveSpintax = (text: string, random: () => number = Math.random): string => {
  if (!text || !text.includes("|")) return text;
  let result = text;
  // Limite de segurança contra texto patológico.
  for (let i = 0; i < 500; i += 1) {
    const match = INNERMOST_GROUP.exec(result);
    if (!match) break;
    const options = match[1].split("|");
    const choice = options[Math.min(options.length - 1, Math.floor(random() * options.length))];
    result = result.slice(0, match.index) + choice + result.slice(match.index + match[0].length);
  }
  return result;
};

/** Quantas versões diferentes um texto com spintax pode gerar (para mostrar ao usuário). */
export const countSpintaxVariations = (text: string): number => {
  if (!text || !text.includes("|")) return 1;
  let total = 1;
  let rest = text;
  for (let i = 0; i < 500; i += 1) {
    const match = INNERMOST_GROUP.exec(rest);
    if (!match) break;
    total *= match[1].split("|").length;
    // Substitui por um marcador neutro para seguir para os grupos externos.
    rest = rest.slice(0, match.index) + "\u0000" + rest.slice(match.index + match[0].length);
  }
  return total;
};

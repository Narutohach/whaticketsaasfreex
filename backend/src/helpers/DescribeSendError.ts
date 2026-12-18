/**
 * Resumo de uma falha de envio do Baileys para o log.
 *
 * Erros que o servidor do WhatsApp devolve numa consulta (IQ) viram um Boom
 * com só o texto (`bad-request`, `not-acceptable`...) e o código em
 * `data`. Sem o código e sem saber QUAL consulta falhou (lista de aparelhos,
 * chaves de criptografia, envio em si) não dá para diagnosticar: o log antigo
 * mostrava só "bad-request".
 *
 * Não inclui JID nem telefone (LGPD): só código, status e as funções do
 * Baileys/do backend na pilha.
 */
export const describeSendError = (err: any): string => {
  if (err === null || err === undefined) return "erro vazio";
  if (typeof err !== "object") return String(err);

  const parts: string[] = [];
  const message = err.message || err.error || err.statusCode;
  parts.push(String(message ?? JSON.stringify(err)));

  // Boom do Baileys: `data` é o código do nó <error code=...> (ex.: 400).
  const data = err.data;
  if (data !== undefined && data !== null) {
    parts.push(
      `data=${typeof data === "object" ? safeJson(data) : String(data)}`
    );
  }
  const status = err.output?.statusCode ?? err.statusCode;
  if (status !== undefined) parts.push(`status=${status}`);

  const where = stackFunctions(err.stack);
  if (where.length) parts.push(`em ${where.join(" < ")}`);

  return parts.join(" | ");
};

const safeJson = (value: unknown): string => {
  try {
    return JSON.stringify(value).slice(0, 200);
  } catch {
    return "[não serializável]";
  }
};

/**
 * Nomes das funções da pilha que dizem em que etapa o envio caiu, sem
 * caminhos de arquivo. Pula os frames do Node e os genéricos do Boom.
 */
export const stackFunctions = (stack?: string, max = 6): string[] => {
  if (!stack) return [];
  const names: string[] = [];
  for (const line of stack.split("\n").slice(1)) {
    const m = line.match(/^\s*at (?:async )?([^\s(]+)(?: \((.*)\))?/);
    if (!m) continue;
    const fn = m[1];
    const file = m[2] || fn;
    if (/node:internal|node_modules[\\/]@hapi[\\/]boom/.test(file)) continue;
    if (fn === "new" || fn === "<anonymous>") continue;
    const tag = /baileys/i.test(file) ? "baileys:" : "";
    names.push(`${tag}${fn}`);
    if (names.length >= max) break;
  }
  return names;
};

export default describeSendError;

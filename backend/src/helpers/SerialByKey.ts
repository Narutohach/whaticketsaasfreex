/**
 * Executa as tarefas de uma mesma chave em ordem, uma de cada vez; chaves
 * diferentes seguem em paralelo.
 *
 * Usado no listener do WhatsApp com a chave da conversa: quando o cliente manda
 * duas mensagens quase juntas ("Boa tarde" + "Mercado livre"), as duas eram
 * processadas ao mesmo tempo, cada uma via o atendimento ainda sem fila e as
 * duas mandavam a mensagem de boas-vindas.
 */
const tails = new Map<string, Promise<unknown>>();

export const runSerialByKey = <T>(key: string, task: () => Promise<T>): Promise<T> => {
  const previous = tails.get(key) || Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
};

export const pendingSerialKeys = (): number => tails.size;

import {
  UndecryptableMessageGuard,
  UNDECRYPTABLE_FAILURE_LIMIT
} from "../../helpers/UndecryptableMessageGuard";

describe("UndecryptableMessageGuard", () => {
  it("só pede o ack de erro ao atingir o limite de falhas", () => {
    const guard = new UndecryptableMessageGuard<string>(3);
    guard.rememberNode("A1", "node-A1");
    expect(guard.recordFailure("A1")).toEqual({ count: 1 });
    expect(guard.recordFailure("A1")).toEqual({ count: 2 });
    expect(guard.recordFailure("A1")).toEqual({ count: 3, nodeToNack: "node-A1" });
  });

  it("usa o nó mais recente recebido para a mensagem", () => {
    const guard = new UndecryptableMessageGuard<string>(2);
    guard.rememberNode("A1", "entrega-1");
    guard.recordFailure("A1");
    guard.rememberNode("A1", "entrega-2");
    expect(guard.recordFailure("A1").nodeToNack).toBe("entrega-2");
  });

  it("zera a contagem depois de devolver o nó (não manda ack duas vezes)", () => {
    const guard = new UndecryptableMessageGuard<string>(2);
    guard.rememberNode("A1", "n");
    guard.recordFailure("A1");
    guard.recordFailure("A1");
    expect(guard.failureCount("A1")).toBe(0);
    expect(guard.recordFailure("A1")).toEqual({ count: 1 });
  });

  it("sem o nó guardado não devolve nada, mas continua contando", () => {
    const guard = new UndecryptableMessageGuard<string>(2);
    guard.recordFailure("A1");
    expect(guard.recordFailure("A1")).toEqual({ count: 2 });
    guard.rememberNode("A1", "n");
    expect(guard.recordFailure("A1")).toEqual({ count: 3, nodeToNack: "n" });
  });

  it("mensagem que descriptografou esquece as falhas", () => {
    const guard = new UndecryptableMessageGuard<string>(2);
    guard.rememberNode("A1", "n");
    guard.recordFailure("A1");
    guard.recordSuccess("A1");
    expect(guard.failureCount("A1")).toBe(0);
    expect(guard.recordFailure("A1")).toEqual({ count: 1 });
  });

  it("mensagens diferentes contam separado", () => {
    const guard = new UndecryptableMessageGuard<string>(2);
    guard.rememberNode("A1", "n1");
    guard.rememberNode("B2", "n2");
    guard.recordFailure("A1");
    expect(guard.recordFailure("B2")).toEqual({ count: 1 });
    expect(guard.recordFailure("A1").nodeToNack).toBe("n1");
  });

  it("descarta os registros mais antigos acima do limite de memória", () => {
    const guard = new UndecryptableMessageGuard<string>(2, 2);
    guard.rememberNode("A", "a");
    guard.rememberNode("B", "b");
    guard.rememberNode("C", "c");
    guard.recordFailure("A");
    expect(guard.recordFailure("A")).toEqual({ count: 2 });
  });

  it("ignora id vazio", () => {
    const guard = new UndecryptableMessageGuard<string>();
    guard.rememberNode(undefined, "n");
    expect(guard.recordFailure(undefined)).toEqual({ count: 0 });
  });

  it("limite padrão fica acima das 5 tentativas de reenvio do Baileys", () => {
    expect(UNDECRYPTABLE_FAILURE_LIMIT).toBeGreaterThan(5);
  });
});

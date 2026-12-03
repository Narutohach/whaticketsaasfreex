import { runSerialByKey, pendingSerialKeys } from "../../helpers/SerialByKey";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

describe("runSerialByKey", () => {
  it("mesma conversa: uma de cada vez, na ordem (só uma boas-vindas)", async () => {
    let greeted = false;
    let greetings = 0;
    const handle = () =>
      runSerialByKey("4:cliente@lid", async () => {
        if (!greeted) {
          await sleep(20); // envio da saudação demora
          greetings += 1;
          greeted = true;
        }
      });
    await Promise.all([handle(), handle()]);
    expect(greetings).toBe(1);
  });

  it("conversas diferentes seguem em paralelo e erro não trava a fila", async () => {
    const order: string[] = [];
    const a = runSerialByKey("a", async () => { await sleep(30); order.push("a"); });
    const b = runSerialByKey("b", async () => { order.push("b"); });
    await Promise.all([a, b]);
    expect(order).toEqual(["b", "a"]);

    await expect(runSerialByKey("c", async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(runSerialByKey("c", async () => "ok")).resolves.toBe("ok");
    await sleep(0);
    expect(pendingSerialKeys()).toBe(0);
  });
});

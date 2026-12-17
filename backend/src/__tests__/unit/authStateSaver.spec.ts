import { createSerializedSaver, flushAllAuthStates } from "../../helpers/authState";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
};

describe("authState — gravação em série", () => {
  it("nunca grava em paralelo e a última gravação usa o estado mais novo", async () => {
    let state = 0;
    let running = 0;
    let maxRunning = 0;
    const written: number[] = [];
    const gates: Array<() => void> = [];

    const save = createSerializedSaver(async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      const snapshot = state;
      const gate = deferred();
      gates.push(gate.resolve);
      await gate.promise;
      written.push(snapshot);
      running -= 1;
    });

    state = 1;
    const p = save();
    state = 2;
    save();
    state = 3;
    save();

    // libera as gravações uma a uma
    while (written.length < 2) {
      await new Promise(r => setImmediate(r));
      gates.shift()?.();
    }
    await p;

    expect(maxRunning).toBe(1);
    // 1ª gravação pegou o estado 1; as chamadas seguintes viram UMA gravação
    // com o estado final (3), em vez de 2 e 3 brigando entre si.
    expect(written).toEqual([1, 3]);
  });

  it("flushAllAuthStates espera as gravações pendentes", async () => {
    const gate = deferred();
    let done = false;
    const save = createSerializedSaver(async () => {
      await gate.promise;
      done = true;
    });
    save();
    const flushed = flushAllAuthStates();
    expect(done).toBe(false);
    gate.resolve();
    await flushed;
    expect(done).toBe(true);
  });

  it("flush() resolve imediato sem gravar quando ocioso e aguarda gravação em andamento", async () => {
    const write = jest.fn();
    const gate = deferred();
    write.mockImplementationOnce(() => gate.promise);

    const save = createSerializedSaver(write);

    // Sem gravações pendentes, flush não dispara escrita nova.
    await save.flush();
    expect(write).not.toHaveBeenCalled();

    save();
    let flushedResolved = false;
    const flushPromise = save.flush().then(() => {
      flushedResolved = true;
    });

    await new Promise(r => setImmediate(r));
    expect(flushedResolved).toBe(false);

    gate.resolve();
    await flushPromise;
    expect(flushedResolved).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

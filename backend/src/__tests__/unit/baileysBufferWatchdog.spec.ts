import { startBaileysBufferWatchdog } from "../../helpers/BaileysBufferWatchdog";

const makeEv = () => {
  const ev = {
    buffering: false,
    flushes: 0,
    isBuffering: () => ev.buffering,
    flush: () => {
      if (!ev.buffering) return false;
      ev.buffering = false;
      ev.flushes += 1;
      return true;
    }
  };
  return ev;
};

describe("BaileysBufferWatchdog", () => {
  let clock = 0;
  const now = () => clock;

  beforeEach(() => {
    clock = 0;
  });

  it("esvazia o buffer travado depois da sincronização inicial", () => {
    const ev = makeEv();
    const wd = startBaileysBufferWatchdog(ev, { now, graceMs: 1000, stallMs: 300 });
    wd.markReady();
    clock = 2000;
    ev.buffering = true; // eco do sendMessage ligou o buffer e ninguém esvaziou
    wd.tick();
    expect(ev.flushes).toBe(0);
    clock = 2350;
    wd.tick();
    expect(ev.flushes).toBe(1);
    expect(ev.buffering).toBe(false);
    wd.stop();
  });

  it("não mexe no buffer durante a sincronização inicial", () => {
    const ev = makeEv();
    const wd = startBaileysBufferWatchdog(ev, { now, graceMs: 30000 });
    ev.buffering = true;
    wd.tick();
    clock = 10000;
    wd.tick();
    expect(ev.flushes).toBe(0);
    wd.markReady();
    clock = 20000;
    wd.tick();
    expect(ev.flushes).toBe(0);
    clock = 40001;
    wd.tick();
    expect(ev.flushes).toBe(1);
    wd.stop();
  });

  it("não esvazia buffer curto que o próprio Baileys já vai esvaziar", () => {
    const ev = makeEv();
    const wd = startBaileysBufferWatchdog(ev, { now, graceMs: 0, stallMs: 300 });
    wd.markReady();
    ev.buffering = true;
    wd.tick();
    clock = 100;
    ev.buffering = false; // Baileys esvaziou sozinho
    wd.tick();
    ev.buffering = true;
    clock = 350;
    wd.tick(); // novo período de buffer, começa a contar agora
    expect(ev.flushes).toBe(0);
    wd.stop();
  });

  it("para sozinho quando a conexão morre", () => {
    const ev = makeEv();
    let alive = true;
    const wd = startBaileysBufferWatchdog(ev, { now, graceMs: 0, isAlive: () => alive });
    wd.markReady();
    alive = false;
    ev.buffering = true;
    wd.tick();
    clock = 5000;
    wd.tick();
    expect(ev.flushes).toBe(0);
  });
});

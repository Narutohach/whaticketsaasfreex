import { SessionStartGuard } from "../../helpers/SessionStartGuard";

type FakeSocket = { ws: { isClosed: boolean } };
const socket = (isClosed = false): FakeSocket => ({ ws: { isClosed } });

describe("SessionStartGuard", () => {
  it("bloqueia um segundo início enquanto o primeiro ainda está iniciando", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    expect(guard.claim(1)).toBe(true);
    expect(guard.claim(1)).toBe(false);
  });

  it("bloqueia novo início enquanto o socket está vivo", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    guard.claim(1);
    guard.attach(1, socket());
    expect(guard.claim(1)).toBe(false);
  });

  it("permite novo início depois que o socket atual fecha (detach)", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    const s = socket();
    guard.claim(1);
    guard.attach(1, s);
    expect(guard.detach(1, s)).toBe(true);
    expect(guard.claim(1)).toBe(true);
  });

  it("um socket antigo fechando não remove o socket atual", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    const antigo = socket();
    const atual = socket();
    guard.claim(1);
    guard.attach(1, antigo);
    guard.detach(1);
    guard.claim(1);
    guard.attach(1, atual);

    expect(guard.isCurrent(1, antigo)).toBe(false);
    expect(guard.detach(1, antigo)).toBe(false);
    expect(guard.isCurrent(1, atual)).toBe(true);
    expect(guard.claim(1)).toBe(false);
  });

  it("libera a reserva quando o início falha antes de criar o socket", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    guard.claim(1);
    guard.release(1);
    expect(guard.claim(1)).toBe(true);
  });

  it("socket registrado mas já fechado não bloqueia novo início", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    guard.claim(1);
    guard.attach(1, socket(true));
    expect(guard.claim(1)).toBe(true);
    expect(guard.get(1)).toBeUndefined();
  });

  it("conexões diferentes não se bloqueiam", () => {
    const guard = new SessionStartGuard<FakeSocket>();
    expect(guard.claim(1)).toBe(true);
    expect(guard.claim(2)).toBe(true);
  });
});

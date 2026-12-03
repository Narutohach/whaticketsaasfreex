import fs from "fs";
import os from "os";
import path from "path";
import {
  assertSafeOutboundUrl,
  isPrivateAddress,
  PUBLIC_DIR,
  resolveSafeLocalMediaPath,
  safeFetch,
  sanitizeOutgoingMediaContent
} from "../../helpers/SafeOutbound";
import { queueRoom } from "../../helpers/QueueRoom";

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1"
  ])("bloqueia %s", ip => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "157.240.1.35", "172.32.0.1", "2a03:2880:f12f:83:face:b00c::25de"])(
    "libera %s",
    ip => {
      expect(isPrivateAddress(ip)).toBe(false);
    }
  );
});

describe("assertSafeOutboundUrl", () => {
  const original = process.env.OUTBOUND_ALLOWED_HOSTS;
  afterEach(() => {
    process.env.OUTBOUND_ALLOWED_HOSTS = original;
  });

  it.each([
    "file:///etc/passwd",
    "http://127.0.0.1:6379/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]:8080/",
    "http://localhost:8082/",
    "http://user:pass@8.8.8.8/",
    "gopher://8.8.8.8/",
    "não é url"
  ])("recusa %s", async url => {
    await expect(assertSafeOutboundUrl(url)).rejects.toMatchObject({
      message: expect.stringContaining("ERR_OUTBOUND_URL_BLOCKED")
    });
  });

  it("aceita IP público literal", async () => {
    await expect(assertSafeOutboundUrl("https://8.8.8.8/x")).resolves.toBeInstanceOf(URL);
  });

  it("host interno liberado em OUTBOUND_ALLOWED_HOSTS (host:porta exato)", async () => {
    process.env.OUTBOUND_ALLOWED_HOSTS = "localhost:8093, typebot";
    await expect(assertSafeOutboundUrl("http://localhost:8093/api")).resolves.toBeInstanceOf(URL);
    await expect(assertSafeOutboundUrl("http://typebot/api")).resolves.toBeInstanceOf(URL);
    // Outra porta do mesmo host continua bloqueada.
    await expect(assertSafeOutboundUrl("http://localhost:6379/")).rejects.toBeTruthy();
  });
});

describe("safeFetch", () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("revalida o destino de cada redirecionamento", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      status: 302,
      headers: { get: (h: string) => (h === "location" ? "http://127.0.0.1/admin" : null) }
    }) as any;

    await expect(safeFetch("https://8.8.8.8/start")).rejects.toMatchObject({
      message: expect.stringContaining("ERR_OUTBOUND_URL_BLOCKED")
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("arquivos locais", () => {
  const inside = path.join(PUBLIC_DIR, `safe-outbound-test-${Date.now()}.txt`);

  beforeAll(() => {
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(inside, "ok");
  });
  afterAll(() => {
    fs.rmSync(inside, { force: true });
  });

  it("aceita arquivo dentro de public/", async () => {
    await expect(resolveSafeLocalMediaPath(inside)).resolves.toBe(fs.realpathSync(inside));
  });

  it("recusa arquivo fora de public/, inclusive por ../", async () => {
    const outside = path.join(os.tmpdir(), `outside-${Date.now()}.txt`);
    fs.writeFileSync(outside, "segredo");
    await expect(resolveSafeLocalMediaPath(outside)).rejects.toBeTruthy();
    await expect(resolveSafeLocalMediaPath(path.join(PUBLIC_DIR, "..", ".env.example"))).rejects.toBeTruthy();
    fs.rmSync(outside, { force: true });
  });

  it("sanitizeOutgoingMediaContent bloqueia /etc/passwd e .env como mídia", async () => {
    await expect(
      sanitizeOutgoingMediaContent({ document: { url: path.resolve(PUBLIC_DIR, "..", ".env") }, mimetype: "text/plain" })
    ).rejects.toBeTruthy();
    await expect(sanitizeOutgoingMediaContent({ image: { url: "http://127.0.0.1/x.png" } })).rejects.toBeTruthy();
  });

  it("mantém buffers e texto intactos", async () => {
    const buf = Buffer.from("x");
    await expect(sanitizeOutgoingMediaContent({ image: buf, caption: "a" })).resolves.toEqual({ image: buf, caption: "a" });
    await expect(sanitizeOutgoingMediaContent({ text: "oi" })).resolves.toEqual({ text: "oi" });
  });
});

describe("queueRoom", () => {
  it("ticket com fila usa a sala da fila", () => {
    expect(queueRoom(1, 7, "pending")).toBe("queue-7-pending");
  });

  it("ticket sem fila fica na sala da própria empresa", () => {
    expect(queueRoom(1, null, "pending")).toBe("company-1-queue-null-pending");
    expect(queueRoom(2, undefined, "notification")).toBe("company-2-queue-null-notification");
  });
});

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeSipConfig,
  normalizeDestination,
  normalizeCallId
} = require("../lib/validation");

test("normaliza uma conta SIP UDP", () => {
  assert.deepEqual(normalizeSipConfig({
    username: "132_8059",
    password: "secret",
    domain: "177.38.8.212"
  }), {
    username: "132_8059",
    authUsername: "132_8059",
    password: "secret",
    domain: "177.38.8.212",
    port: 5060,
    transport: "udp"
  });
});

test("rejeita servidor e porta inválidos", () => {
  assert.throws(() => normalizeSipConfig({
    username: "100",
    password: "secret",
    domain: "https://example.com",
    port: 70000
  }));
});

test("limpa a formatação do destino", () => {
  assert.equal(normalizeDestination("+55 (49) 99999-0000"), "+5549999990000");
  assert.equal(normalizeCallId("12"), 12);
});

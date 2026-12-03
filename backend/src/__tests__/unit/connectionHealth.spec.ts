import {
  evaluateConnectionHealth,
  recordDecryptFailure,
  recentDecryptFailures,
  markConnectionOpened,
  NOT_RECEIVING_AFTER_MS,
  DECRYPT_WINDOW_MS
} from "../../helpers/ConnectionHealth";

const HOUR = 60 * 60 * 1000;
const now = 10 * 24 * HOUR;

describe("ConnectionHealth — regra do alerta", () => {
  it("alerta quando envia e não recebe nada há mais de 1h (caso do Whats RH)", () => {
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 2 * HOUR,
        outboundSinceInbound: 12,
        ticketsSinceInbound: 3,
        decryptFailures: 0
      })
    ).toBe("not_receiving");
  });

  it("não alerta conexão parada (sem envios) nem silêncio curto", () => {
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 5 * HOUR,
        outboundSinceInbound: 0,
        ticketsSinceInbound: 0,
        decryptFailures: 0
      })
    ).toBe("ok");
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - (NOT_RECEIVING_AFTER_MS - 1000),
        outboundSinceInbound: 30,
        ticketsSinceInbound: 10,
        decryptFailures: 0
      })
    ).toBe("ok");
  });

  it("não alerta quando os envios foram para uma conversa só", () => {
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 3 * HOUR,
        outboundSinceInbound: 9,
        ticketsSinceInbound: 1,
        decryptFailures: 0
      })
    ).toBe("ok");
  });

  it("alerta falhas de descriptografia quando nada legível chega", () => {
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 1000,
        outboundSinceInbound: 0,
        ticketsSinceInbound: 0,
        decryptFailures: 10,
        readableInboundInWindow: false
      })
    ).toBe("decrypt_errors");
  });

  it("não alerta falhas pontuais numa conexão que recebe normalmente (caso do Daniel TI)", () => {
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 1000,
        outboundSinceInbound: 3,
        ticketsSinceInbound: 2,
        decryptFailures: 40,
        readableInboundInWindow: true
      })
    ).toBe("ok");
    expect(
      evaluateConnectionHealth({
        now,
        lastInboundAt: now - 1000,
        outboundSinceInbound: 0,
        ticketsSinceInbound: 0,
        decryptFailures: 9,
        readableInboundInWindow: false
      })
    ).toBe("ok");
  });

  it("falhas de descriptografia expiram após a janela e zeram ao reconectar", () => {
    recordDecryptFailure(99, now - DECRYPT_WINDOW_MS - 1);
    recordDecryptFailure(99, now - 1000);
    expect(recentDecryptFailures(99, now)).toBe(1);
    markConnectionOpened(99, now);
    expect(recentDecryptFailures(99, now)).toBe(0);
  });
});

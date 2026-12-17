import {
  calculateReconnectDelay,
  hasExceededReconnectAttempts,
  MAX_RECONNECT_ATTEMPTS,
  SLOW_RETRY_DELAY_MS,
  describeDisconnect,
  isRestartRequired,
  RESTART_REQUIRED_DELAY_MS,
  hasExhaustedQrCodes,
  MAX_QR_CODES
} from "../../helpers/ReconnectBackoff";

describe("ReconnectBackoff Helper", () => {
  describe("calculateReconnectDelay", () => {
    it("returns the base delay (plus jitter) on the first attempt", () => {
      const delay = calculateReconnectDelay(0, () => 0);
      expect(delay).toBe(2000);
    });

    it("grows exponentially with the attempt number", () => {
      const noJitter = () => 0;
      expect(calculateReconnectDelay(0, noJitter)).toBe(2000);
      expect(calculateReconnectDelay(1, noJitter)).toBe(4000);
      expect(calculateReconnectDelay(2, noJitter)).toBe(8000);
      expect(calculateReconnectDelay(3, noJitter)).toBe(16000);
    });

    it("caps the delay at 60 seconds even for very high attempt counts", () => {
      const delay = calculateReconnectDelay(20, () => 0);
      expect(delay).toBeLessThanOrEqual(60000 * 1.3);
      expect(delay).toBeGreaterThanOrEqual(60000);
    });

    it("adds jitter proportional to the random function output", () => {
      const delayNoJitter = calculateReconnectDelay(2, () => 0);
      const delayMaxJitter = calculateReconnectDelay(2, () => 1);
      expect(delayMaxJitter).toBeGreaterThan(delayNoJitter);
      // jitter ratio is 30% of the exponential delay
      expect(delayMaxJitter - delayNoJitter).toBeCloseTo(8000 * 0.3, 0);
    });

    it("never returns a negative delay for a negative attempt", () => {
      const delay = calculateReconnectDelay(-5, () => 0);
      expect(delay).toBe(2000);
    });
  });

  describe("hasExceededReconnectAttempts", () => {
    it("is false while under the max attempts", () => {
      expect(hasExceededReconnectAttempts(0)).toBe(false);
      expect(hasExceededReconnectAttempts(MAX_RECONNECT_ATTEMPTS - 1)).toBe(false);
    });

    it("is true once the max attempts is reached or exceeded", () => {
      expect(hasExceededReconnectAttempts(MAX_RECONNECT_ATTEMPTS)).toBe(true);
      expect(hasExceededReconnectAttempts(MAX_RECONNECT_ATTEMPTS + 5)).toBe(true);
    });
  });

  describe("describeDisconnect", () => {
    it("shows the Boom status code and message instead of [object Object]", () => {
      const lastDisconnect = {
        error: { message: "Stream Errored (unknown)", output: { statusCode: 503 } },
        date: new Date()
      };
      expect(describeDisconnect(lastDisconnect)).toBe("code=503 msg=Stream Errored (unknown)");
    });

    it("returns an empty string when there is no disconnect info", () => {
      expect(describeDisconnect(undefined)).toBe("");
      expect(describeDisconnect({})).toBe("");
    });

    it("works with a plain error without output", () => {
      expect(describeDisconnect({ error: new Error("boom") })).toBe("msg=boom");
    });
  });

  it("slow retry runs every 5 minutes", () => {
    expect(SLOW_RETRY_DELAY_MS).toBe(5 * 60 * 1000);
  });

  describe("isRestartRequired (515 depois de ler o QR)", () => {
    it("reconhece o pedido de reinício do pareamento", () => {
      expect(isRestartRequired(515)).toBe(true);
    });

    it("não confunde com quedas de verdade", () => {
      for (const code of [401, 403, 408, 428, 440, 500, 503, undefined]) {
        expect(isRestartRequired(code)).toBe(false);
      }
    });

    it("reabre bem antes do backoff mais curto", () => {
      expect(RESTART_REQUIRED_DELAY_MS).toBeLessThan(calculateReconnectDelay(0, () => 0));
    });
  });

  describe("hasExhaustedQrCodes", () => {
    it("continua mostrando QR até o limite", () => {
      expect(hasExhaustedQrCodes(undefined)).toBe(false);
      expect(hasExhaustedQrCodes(0)).toBe(false);
      expect(hasExhaustedQrCodes(MAX_QR_CODES - 1)).toBe(false);
    });

    it("desiste depois de 5 QR (~2 min e 20 s)", () => {
      expect(MAX_QR_CODES).toBe(5);
      expect(hasExhaustedQrCodes(MAX_QR_CODES)).toBe(true);
    });
  });
});

import { Boom } from "@hapi/boom";
import {
  FilteringDeviceCache,
  isKeyFetchRejection,
  KeyGuardSocket,
  pruneRejectedDevices,
  withDeviceKeyRetry
} from "../../helpers/DeviceKeyGuard";

const ME = "554999110585";
const CONTACT = "554399067309";
const CONTACT_JID = `${CONTACT}@s.whatsapp.net`;

const keyRejection = () => {
  const err: any = new Boom("bad-request", { data: 400 });
  err.stack =
    "Error: bad-request\n    at assertNodeErrorFree (x)\n    at query (x)\n    at assertSessions (x)\n    at relayMessage (x)";
  return err;
};

/** Socket falso: o servidor recusa a chave do aparelho 7 do contato. */
const makeSock = (badJid = `${CONTACT}:7@s.whatsapp.net`) => {
  const asked: string[][] = [];
  const sock: KeyGuardSocket = {
    authState: { creds: { me: { id: `${ME}:12@s.whatsapp.net` } } },
    getUSyncDevices: jest.fn(async () => [
      { user: ME, device: 3 },
      { user: CONTACT, device: 7 },
      { user: CONTACT, device: 9 }
    ]),
    assertSessions: jest.fn(async (jids: string[]) => {
      asked.push(jids);
      if (jids.includes(badJid)) throw keyRejection();
      return true;
    })
  };
  return { sock, asked };
};

describe("FilteringDeviceCache", () => {
  it("não devolve aparelho bloqueado", () => {
    const cache = new FilteringDeviceCache();
    cache.block(CONTACT, 7);
    cache.set(CONTACT, [
      { user: CONTACT, device: 7 },
      { user: CONTACT, device: 9 }
    ]);
    expect(cache.get(CONTACT)).toEqual([{ user: CONTACT, device: 9 }]);
  });

  it("guarda a lista inteira quando nada está bloqueado", () => {
    const cache = new FilteringDeviceCache();
    const list = [{ user: CONTACT, device: 9 }];
    cache.set(CONTACT, list);
    expect(cache.get(CONTACT)).toBe(list);
    cache.del(CONTACT);
    expect(cache.get(CONTACT)).toBeUndefined();
  });
});

describe("isKeyFetchRejection", () => {
  it("só reconhece o 400 da busca de chaves", () => {
    expect(isKeyFetchRejection(keyRejection())).toBe(true);
    const other: any = new Boom("bad-request", { data: 400 });
    other.stack = "Error\n    at getUSyncDevices (x)";
    expect(isKeyFetchRejection(other)).toBe(false);
    expect(isKeyFetchRejection(new Error("Connection Closed"))).toBe(false);
    expect(isKeyFetchRejection(undefined)).toBe(false);
  });
});

describe("pruneRejectedDevices", () => {
  it("testa cada aparelho e bloqueia só o recusado", async () => {
    const { sock, asked } = makeSock();
    const cache = new FilteringDeviceCache();
    const res = await pruneRejectedDevices(sock, cache, CONTACT_JID);

    expect(res.blocked).toEqual(["aparelho 7 (do contato)"]);
    expect(asked.every(j => j.length === 1)).toBe(true);
    expect(cache.isBlocked(CONTACT, 7)).toBe(true);
    expect(cache.isBlocked(CONTACT, 9)).toBe(false);
    // Lista do contato já regravada sem o aparelho 7.
    expect(cache.get(CONTACT)).toEqual([{ user: CONTACT, device: 9 }]);
  });

  it("não bloqueia o aparelho principal", async () => {
    const { sock } = makeSock(CONTACT_JID);
    const cache = new FilteringDeviceCache();
    const res = await pruneRejectedDevices(sock, cache, CONTACT_JID);
    expect(res.blocked).toEqual([]);
  });
});

describe("withDeviceKeyRetry", () => {
  const log = { warn: jest.fn() };

  it("poda o aparelho recusado e reenvia uma vez", async () => {
    const { sock } = makeSock();
    const cache = new FilteringDeviceCache();
    const send = jest
      .fn()
      .mockRejectedValueOnce(keyRejection())
      .mockResolvedValueOnce({ key: { id: "OK" } });
    const guarded = withDeviceKeyRetry(send, () => sock, cache, log, "T");

    await expect(guarded(CONTACT_JID, { text: "oi" })).resolves.toEqual({
      key: { id: "OK" }
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("aparelho 7 (do contato)")
    );
  });

  it("repassa o erro quando nenhum aparelho falha sozinho", async () => {
    const { sock } = makeSock("nenhum");
    const send = jest.fn().mockRejectedValue(keyRejection());
    const guarded = withDeviceKeyRetry(
      send,
      () => sock,
      new FilteringDeviceCache(),
      log,
      "T"
    );
    await expect(guarded(CONTACT_JID, { text: "oi" })).rejects.toMatchObject({
      message: "bad-request"
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("não mexe em outros erros nem em grupos", async () => {
    const { sock } = makeSock();
    const other = jest.fn().mockRejectedValue(new Error("Connection Closed"));
    await expect(
      withDeviceKeyRetry(other, () => sock, new FilteringDeviceCache(), log, "T")(
        CONTACT_JID,
        {}
      )
    ).rejects.toThrow("Connection Closed");

    const group = jest.fn().mockRejectedValue(keyRejection());
    await expect(
      withDeviceKeyRetry(group, () => sock, new FilteringDeviceCache(), log, "T")(
        "123@g.us",
        {}
      )
    ).rejects.toMatchObject({ message: "bad-request" });
    expect(sock.getUSyncDevices).not.toHaveBeenCalled();
  });
});

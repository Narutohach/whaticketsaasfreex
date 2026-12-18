import NodeCache from "node-cache";

/**
 * Envio que falha com "bad-request" (400) na busca de chaves (prekeys).
 *
 * Antes de criptografar, o Baileys pede ao servidor as chaves de TODOS os
 * aparelhos do contato e da própria conta numa consulta só (`assertSessions`,
 * IQ `xmlns=encrypt`). Se o servidor recusa um único aparelho (aparelho
 * conectado que ficou quebrado/fantasma, aparelho hospedado...), recusa a
 * consulta inteira e a mensagem nunca sai — para sempre, a cada tentativa.
 *
 * Aqui: ao ver essa falha, testa as chaves aparelho por aparelho, bloqueia
 * por um tempo os que o servidor recusa e reenvia. A mensagem chega ao
 * celular e aos aparelhos válidos; só o aparelho recusado fica de fora
 * (ele não receberia de jeito nenhum).
 *
 * O bloqueio vale por BLOCK_TTL_S; depois disso o aparelho volta a ser
 * tentado e, se continuar recusado, o mesmo caminho o bloqueia de novo.
 */

export const DEVICE_CACHE_TTL_S = 5 * 60; // mesmo padrão do Baileys
export const BLOCK_TTL_S = 60 * 60;

interface DeviceEntry {
  user: string;
  device?: number;
}

const deviceKey = (user: string, device?: number) => `${user}:${device || 0}`;

/**
 * `userDevicesCache` do Baileys que nunca devolve aparelhos bloqueados. O
 * Baileys guarda a lista de aparelhos por usuário (`user` = parte antes do @)
 * e, com o cache ligado (padrão no relayMessage), envia só para esses.
 */
export class FilteringDeviceCache {
  private readonly cache: NodeCache;

  private readonly blocked: NodeCache;

  constructor(
    cacheTtlS = DEVICE_CACHE_TTL_S,
    private readonly blockTtlS = BLOCK_TTL_S
  ) {
    this.cache = new NodeCache({ stdTTL: cacheTtlS, useClones: false });
    this.blocked = new NodeCache({ stdTTL: blockTtlS, useClones: false });
  }

  get<T>(key: string): T | undefined {
    return this.cache.get<T>(key);
  }

  set<T>(key: string, value: T): void {
    if (!Array.isArray(value)) {
      this.cache.set(key, value);
      return;
    }
    const kept = (value as unknown as DeviceEntry[]).filter(
      d => !this.isBlocked(d.user, d.device)
    );
    if (kept.length === value.length) {
      this.cache.set(key, value);
    } else {
      // Lista com aparelho bloqueado: guarda enquanto durar o bloqueio, para
      // não voltar a buscar (e a falhar) a cada 5 min.
      this.cache.set(key, kept, this.blockTtlS);
    }
  }

  del(key: string): void {
    this.cache.del(key);
  }

  flushAll(): void {
    this.cache.flushAll();
  }

  block(user: string, device?: number): void {
    this.blocked.set(deviceKey(user, device), true);
  }

  isBlocked(user: string, device?: number): boolean {
    return this.blocked.has(deviceKey(user, device));
  }
}

/** Falha da busca de chaves recusada pelo servidor (ver describeSendError). */
export const isKeyFetchRejection = (err: any): boolean => {
  if (!err || typeof err !== "object") return false;
  const rejected = err.message === "bad-request" || err.data === 400;
  return rejected && /assertSessions/.test(String(err.stack || ""));
};

/** Partes do socket Baileys que o guard usa (facilita o teste). */
export interface KeyGuardSocket {
  authState: { creds: { me?: { id: string; lid?: string } | null } };
  getUSyncDevices: (
    jids: string[],
    useCache: boolean,
    ignoreZeroDevices: boolean
  ) => Promise<DeviceEntry[]>;
  assertSessions: (jids: string[], force: boolean) => Promise<boolean>;
}

const userOf = (jid: string) => jid.split("@")[0].split(":")[0];
const serverOf = (jid: string) => jid.split("@")[1] || "s.whatsapp.net";

/**
 * Descobre, aparelho por aparelho, quais o servidor recusa na busca de
 * chaves, bloqueia esses no cache e regrava a lista de aparelhos já
 * filtrada. Devolve quantos foram bloqueados (0 = não achou o culpado).
 */
export const pruneRejectedDevices = async (
  sock: KeyGuardSocket,
  cache: FilteringDeviceCache,
  jid: string
): Promise<{ blocked: string[]; checked: number }> => {
  const meId = sock.authState?.creds?.me?.id;
  if (!meId) return { blocked: [], checked: 0 };

  const server = serverOf(jid);
  const isLid = server === "lid";
  const meUser = userOf(meId);
  const meLidUser = sock.authState.creds.me?.lid
    ? userOf(sock.authState.creds.me.lid)
    : undefined;

  // Mesma lista que o relayMessage monta: aparelho 0 do contato e da conta
  // + os demais aparelhos (sem cache, para ver a lista real do servidor).
  const raw = await sock.getUSyncDevices([meId, jid], false, true);
  const devices: DeviceEntry[] = [
    { user: userOf(jid) },
    { user: meUser },
    ...raw
  ];

  const blocked: string[] = [];
  const seen = new Set<string>();
  for (const d of devices) {
    const k = deviceKey(d.user, d.device);
    if (seen.has(k)) continue;
    seen.add(k);
    const user = isLid && d.user === meUser && meLidUser ? meLidUser : d.user;
    const target = d.device
      ? `${user}:${d.device}@${server}`
      : `${user}@${server}`;
    try {
      // force=false: só consulta aparelho sem sessão (o candidato a culpado);
      // sessões que já existem não são tocadas.
      await sock.assertSessions([target], false);
    } catch (err) {
      if (!d.device) continue; // aparelho principal: não dá para pular
      cache.block(d.user, d.device);
      blocked.push(`aparelho ${d.device} (${d.user === meUser ? "da conta" : "do contato"})`);
    }
  }

  if (blocked.length) {
    const byUser = new Map<string, DeviceEntry[]>();
    raw.forEach(d => {
      byUser.set(d.user, [...(byUser.get(d.user) || []), d]);
    });
    byUser.forEach((list, user) => cache.set(user, list));
  }
  return { blocked, checked: seen.size };
};

type SendFn = (jid: string, content: any, options?: any) => Promise<any>;

/**
 * Envolve o sendMessage: se a busca de chaves for recusada, poda os
 * aparelhos recusados e tenta mais uma vez. Grupos ficam de fora (lá a
 * lista é dos participantes e o custo de testar um a um é alto).
 */
export const withDeviceKeyRetry = (
  send: SendFn,
  getSock: () => KeyGuardSocket,
  cache: FilteringDeviceCache,
  log: { warn: (msg: string) => void },
  label: string
): SendFn => async (jid, content, options) => {
  try {
    return await send(jid, content, options);
  } catch (err) {
    if (!isKeyFetchRejection(err) || /@g\.us$/.test(jid)) throw err;
    let pruned: { blocked: string[]; checked: number };
    try {
      pruned = await pruneRejectedDevices(getSock(), cache, jid);
    } catch (pruneErr: any) {
      log.warn(
        `Sessão ${label}: busca de chaves recusada e não deu para testar os aparelhos (${pruneErr?.message || pruneErr})`
      );
      throw err;
    }
    if (!pruned.blocked.length) {
      log.warn(
        `Sessão ${label}: busca de chaves recusada, mas nenhum dos ${pruned.checked} aparelhos falhou sozinho`
      );
      throw err;
    }
    log.warn(
      `Sessão ${label}: servidor recusou as chaves de ${pruned.blocked.join(", ")}; reenviando sem ele(s) por ${BLOCK_TTL_S / 60} min`
    );
    return send(jid, content, options);
  }
};

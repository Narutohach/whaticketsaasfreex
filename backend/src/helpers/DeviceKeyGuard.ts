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
  onWhatsApp?: (
    ...jids: string[]
  ) => Promise<{ jid: string; exists: unknown; lid?: unknown }[] | undefined>;
}

interface PruneResult {
  blocked: string[];
  checked: number;
  primaryRejected: boolean;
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
): Promise<PruneResult> => {
  const meId = sock.authState?.creds?.me?.id;
  if (!meId) return { blocked: [], checked: 0, primaryRejected: false };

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
  const rejected: DeviceEntry[] = [];
  let primaryRejected = false;
  const contactUser = userOf(jid);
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
      if (!d.device) {
        if (d.user === contactUser) primaryRejected = true;
        continue; // aparelho principal: não dá para pular
      }
      rejected.push(d);
    }
  }

  // Se nem o celular do contato aceita sozinho, o problema não é um aparelho
  // (é o endereçamento, ex.: a conta exige LID): não bloqueia ninguém.
  if (primaryRejected) {
    return { blocked: [], checked: seen.size, primaryRejected };
  }
  rejected.forEach(d => {
    cache.block(d.user, d.device);
    blocked.push(
      `aparelho ${d.device} (${d.user === meUser ? "da conta" : "do contato"})`
    );
  });

  if (blocked.length) {
    const byUser = new Map<string, DeviceEntry[]>();
    raw.forEach(d => {
      byUser.set(d.user, [...(byUser.get(d.user) || []), d]);
    });
    byUser.forEach((list, user) => cache.set(user, list));
  }
  return { blocked, checked: seen.size, primaryRejected };
};

type SendFn = (jid: string, content: any, options?: any) => Promise<any>;

/**
 * LID do contato pelo telefone (usync com o protocolo de LID). Contas que já
 * migraram para LID recusam a busca de chaves pelo telefone com 400; pelo
 * LID passa — é assim que as conversas importadas do histórico funcionam.
 */
export const resolveLid = async (
  sock: KeyGuardSocket,
  jid: string
): Promise<string | null> => {
  if (!sock.onWhatsApp || serverOf(jid) !== "s.whatsapp.net") return null;
  const [res] = (await sock.onWhatsApp(jid)) || [];
  const lid = typeof res?.lid === "string" ? userOf(res.lid) : "";
  return /^\d+$/.test(lid) ? lid : null;
};

/**
 * Envolve o sendMessage. Se a busca de chaves for recusada:
 *  1. contato por telefone: descobre o LID e reenvia pelo LID (e avisa
 *     `onLidResolved` para o contato passar a usar o LID);
 *  2. senão, poda os aparelhos recusados — só quando o celular do contato
 *     aceita sozinho — e tenta mais uma vez.
 * Grupos ficam de fora (lá a lista é dos participantes).
 */
export const withDeviceKeyRetry = (
  send: SendFn,
  getSock: () => KeyGuardSocket,
  cache: FilteringDeviceCache,
  log: { warn: (msg: string) => void },
  label: string,
  onLidResolved?: (phone: string, lid: string) => Promise<void> | void
): SendFn => async (jid, content, options) => {
  let target = jid;
  let lastErr: any;
  try {
    return await send(target, content, options);
  } catch (err) {
    if (!isKeyFetchRejection(err) || /@g\.us$/.test(jid)) throw err;
    lastErr = err;
  }

  let lid: string | null = null;
  try {
    lid = await resolveLid(getSock(), jid);
  } catch (lidErr: any) {
    log.warn(
      `Sessão ${label}: busca de chaves recusada e não deu para consultar o LID (${lidErr?.message || lidErr})`
    );
  }
  if (lid) {
    target = `${lid}@lid`;
    log.warn(
      `Sessão ${label}: servidor recusou as chaves pelo telefone; reenviando pelo LID do contato`
    );
    try {
      const sent = await send(target, content, options);
      try {
        await onLidResolved?.(userOf(jid), lid);
      } catch (saveErr: any) {
        log.warn(
          `Sessão ${label}: enviado pelo LID, mas não deu para gravar o LID no contato (${saveErr?.message || saveErr})`
        );
      }
      return sent;
    } catch (err) {
      if (!isKeyFetchRejection(err)) throw err;
      lastErr = err;
    }
  }

  let pruned: PruneResult;
  try {
    pruned = await pruneRejectedDevices(getSock(), cache, target);
  } catch (pruneErr: any) {
    log.warn(
      `Sessão ${label}: busca de chaves recusada e não deu para testar os aparelhos (${pruneErr?.message || pruneErr})`
    );
    throw lastErr;
  }
  if (!pruned.blocked.length) {
    log.warn(
      `Sessão ${label}: busca de chaves recusada${
        pruned.primaryRejected
          ? " até para o celular do contato sozinho"
          : `, mas nenhum dos ${pruned.checked} aparelhos falhou sozinho`
      }${lid ? " (também pelo LID)" : lid === null ? " (sem LID conhecido)" : ""}`
    );
    throw lastErr;
  }
  log.warn(
    `Sessão ${label}: servidor recusou as chaves de ${pruned.blocked.join(", ")}; reenviando sem ele(s) por ${BLOCK_TTL_S / 60} min`
  );
  return send(target, content, options);
};

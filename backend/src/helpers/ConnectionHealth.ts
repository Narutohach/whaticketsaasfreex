import { Op, QueryTypes } from "sequelize";
import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";

/**
 * Alerta de "conexão que envia mas não recebe".
 *
 * Em 2026-11-13 o WhatsApp parou de entregar ao HACTO Desk as mensagens que
 * chegavam para o Whats RH (o celular recebia, o sistema não). A conexão
 * seguia "CONNECTED" e enviando normalmente, então ninguém percebeu por horas.
 *
 * Dois sinais, avaliados por conexão Baileys conectada:
 * - not_receiving: nada recebido há mais de NOT_RECEIVING_AFTER_MS enquanto o
 *   sistema seguiu enviando (>= MIN_OUTBOUND mensagens em >= MIN_TICKETS
 *   conversas). Atividade de envio sem nenhuma resposta é o sintoma.
 * - decrypt_errors: mensagens recebidas que não puderam ser descriptografadas
 *   (sessão de criptografia corrompida — cliente escreveu e a mensagem se
 *   perdeu).
 *
 * A solução nos dois casos é reconectar pelo QR Code; o painel avisa.
 */

export type ConnectionHealthStatus = "ok" | "not_receiving" | "decrypt_errors";

export interface ConnectionHealth {
  status: ConnectionHealthStatus;
  since?: string;
  lastInboundAt?: string | null;
  checkedAt?: string;
}

export const NOT_RECEIVING_AFTER_MS = 60 * 60 * 1000;
export const MIN_OUTBOUND = 5;
export const MIN_TICKETS = 2;
export const DECRYPT_WINDOW_MS = 30 * 60 * 1000;
export const DECRYPT_THRESHOLD = 10;

const healthByWhatsapp = new Map<number, ConnectionHealth>();
const lastInboundInMemory = new Map<number, number>();
const decryptFailures = new Map<number, number[]>();
const openedAt = new Map<number, number>();
const lastReadableInbound = new Map<number, number>();

export const getConnectionHealth = (whatsappId: number): ConnectionHealth =>
  healthByWhatsapp.get(whatsappId) || { status: "ok" };

/** Qualquer mensagem de cliente que chegou ao Baileys (mesmo ilegível). */
export const recordInboundActivity = (
  whatsappId: number,
  now = Date.now(),
  readable = true
): void => {
  lastInboundInMemory.set(whatsappId, now);
  if (readable) lastReadableInbound.set(whatsappId, now);
};

/** Mensagem de cliente que chegou mas não pôde ser descriptografada. */
export const recordDecryptFailure = (whatsappId: number, now = Date.now()): void => {
  const list = (decryptFailures.get(whatsappId) || []).filter(
    t => now - t < DECRYPT_WINDOW_MS
  );
  list.push(now);
  decryptFailures.set(whatsappId, list);
};

export const recentDecryptFailures = (whatsappId: number, now = Date.now()): number =>
  (decryptFailures.get(whatsappId) || []).filter(t => now - t < DECRYPT_WINDOW_MS).length;

/**
 * Conexão (re)aberta: o silêncio passa a contar daqui. Sem isto, logo depois
 * de reconectar pelo QR o último recebimento no banco ainda é o antigo e o
 * alerta voltaria na hora.
 */
export const markConnectionOpened = (whatsappId: number, now = Date.now()): void => {
  openedAt.set(whatsappId, now);
  healthByWhatsapp.delete(whatsappId);
  decryptFailures.delete(whatsappId);
};

interface HealthInput {
  now: number;
  lastInboundAt: number | null;
  outboundSinceInbound: number;
  ticketsSinceInbound: number;
  decryptFailures: number;
  /** Chegou alguma mensagem legível na janela das falhas? */
  readableInboundInWindow?: boolean;
}

/** Regra pura (testável): decide o estado a partir dos números. */
export const evaluateConnectionHealth = ({
  now,
  lastInboundAt,
  outboundSinceInbound,
  ticketsSinceInbound,
  decryptFailures: failures,
  readableInboundInWindow = false
}: HealthInput): ConnectionHealthStatus => {
  // Falhas pontuais são normais: o Baileys pede reenvio ao celular do cliente
  // e a mensagem chega na segunda tentativa. Só é problema quando as falhas se
  // acumulam e NADA legível chega no mesmo período.
  if (failures >= DECRYPT_THRESHOLD && !readableInboundInWindow) return "decrypt_errors";
  const silentFor = lastInboundAt === null ? Infinity : now - lastInboundAt;
  if (
    silentFor > NOT_RECEIVING_AFTER_MS &&
    outboundSinceInbound >= MIN_OUTBOUND &&
    ticketsSinceInbound >= MIN_TICKETS
  ) {
    return "not_receiving";
  }
  return "ok";
};

const isBaileys = (whatsapp: Whatsapp) =>
  !["meta_cloud", "fake"].includes(whatsapp.provider);

/**
 * Reavalia uma conexão. Devolve true quando o estado mudou (quem chama emite a
 * atualização para o painel).
 */
export const refreshConnectionHealth = async (
  whatsapp: Whatsapp,
  now = Date.now()
): Promise<boolean> => {
  const previous = getConnectionHealth(whatsapp.id);

  if (whatsapp.status !== "CONNECTED" || !isBaileys(whatsapp)) {
    if (previous.status !== "ok") {
      healthByWhatsapp.delete(whatsapp.id);
      return true;
    }
    return false;
  }

  const [row] = (await Whatsapp.sequelize!.query(
    `SELECT MAX(m."createdAt") AS "lastIn"
       FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
      WHERE t."whatsappId" = :id AND m."fromMe" = false`,
    { replacements: { id: whatsapp.id }, type: QueryTypes.SELECT }
  )) as Array<{ lastIn: Date | null }>;

  const dbLastIn = row?.lastIn ? new Date(row.lastIn).getTime() : null;
  const memLastIn = lastInboundInMemory.get(whatsapp.id) ?? null;
  const lastInboundAt =
    dbLastIn === null ? memLastIn : memLastIn === null ? dbLastIn : Math.max(dbLastIn, memLastIn);

  // Só conta envios recentes: uma conexão parada há dias não deve alertar
  // por mensagens antigas.
  const outboundFrom = new Date(
    Math.max(lastInboundAt ?? 0, openedAt.get(whatsapp.id) ?? 0, now - 24 * 60 * 60 * 1000)
  );
  const [out] = (await Whatsapp.sequelize!.query(
    `SELECT COUNT(*)::int AS n, COUNT(DISTINCT m."ticketId")::int AS tickets
       FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
      WHERE t."whatsappId" = :id AND m."fromMe" = true AND m."createdAt" > :from`,
    { replacements: { id: whatsapp.id, from: outboundFrom }, type: QueryTypes.SELECT }
  )) as Array<{ n: number; tickets: number }>;

  const opened = openedAt.get(whatsapp.id) ?? null;
  const silenceStart =
    opened === null ? lastInboundAt : Math.max(lastInboundAt ?? 0, opened);

  const status = evaluateConnectionHealth({
    now,
    lastInboundAt: silenceStart,
    outboundSinceInbound: out?.n ?? 0,
    ticketsSinceInbound: out?.tickets ?? 0,
    decryptFailures: recentDecryptFailures(whatsapp.id, now),
    readableInboundInWindow:
      now - (lastReadableInbound.get(whatsapp.id) ?? 0) < DECRYPT_WINDOW_MS
  });

  const next: ConnectionHealth = {
    status,
    since: status === previous.status ? previous.since : new Date(now).toISOString(),
    lastInboundAt: lastInboundAt ? new Date(lastInboundAt).toISOString() : null,
    checkedAt: new Date(now).toISOString()
  };
  healthByWhatsapp.set(whatsapp.id, next);

  if (status !== previous.status) {
    if (status !== "ok") {
      logger.warn(
        `Conexão ${whatsapp.name} (id ${whatsapp.id}) com problema: ${status}; último recebimento ${next.lastInboundAt || "nunca"}`
      );
    }
    return true;
  }
  return false;
};

/** Reavalia todas as conexões conectadas; chamado pelo cron. */
export const refreshAllConnectionHealth = async (
  emit: (whatsapp: Whatsapp) => void
): Promise<void> => {
  const whatsapps = await Whatsapp.findAll({
    where: { status: { [Op.ne]: null } }
  });
  for (const whatsapp of whatsapps) {
    try {
      if (await refreshConnectionHealth(whatsapp)) emit(whatsapp);
    } catch (err: any) {
      logger.warn(`Falha ao avaliar saúde da conexão ${whatsapp.id}: ${err?.message}`);
    }
  }
};

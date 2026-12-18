import { queueRoom } from "../helpers/QueueRoom";
import { EventEmitter } from "events";
import * as Sentry from "@sentry/node";
import makeWASocket, {
  WASocket,
  Browsers,
  WAMessage,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  isJidBroadcast,
  WAMessageKey,
  jidNormalizedUser,
  proto,
  NACK_REASONS
} from "@whiskeysockets/baileys";
import { makeInMemoryStore } from '@rodrigogs/baileys-store';
import { Op } from "sequelize";
import { FindOptions } from "sequelize/types";
import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";
import { createMetaSocket } from "../services/Channels/MetaSocketAdapter";
import { sanitizeOutgoingMediaContent } from "../helpers/SafeOutbound";
import { startBaileysBufferWatchdog } from "../helpers/BaileysBufferWatchdog";
import { markConnectionOpened } from "../helpers/ConnectionHealth";
import serializeWhatsappForSocket from "../helpers/SerializeWhatsappForSocket";
import MAIN_LOGGER from "@whiskeysockets/baileys/lib/Utils/logger";
import authState from "../helpers/authState";
import {
  calculateReconnectDelay,
  hasExceededReconnectAttempts,
  MAX_RECONNECT_ATTEMPTS,
  SLOW_RETRY_DELAY_MS,
  describeDisconnect,
  isRestartRequired,
  RESTART_REQUIRED_DELAY_MS,
  hasExhaustedQrCodes
} from "../helpers/ReconnectBackoff";
import { SessionStartGuard } from "../helpers/SessionStartGuard";
import { UndecryptableMessageGuard } from "../helpers/UndecryptableMessageGuard";
import { Boom } from "@hapi/boom";
import AppError from "../errors/AppError";
import { getIO } from "./socket";
import { Store } from "./store";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import DeleteBaileysService from "../services/BaileysServices/DeleteBaileysService";
import {
  FilteringDeviceCache,
  KeyGuardSocket,
  withDeviceKeyRetry
} from "../helpers/DeviceKeyGuard";
import NodeCache from 'node-cache';
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
const loggerBaileys = MAIN_LOGGER.child({});
loggerBaileys.level = "error";

const msgRetryCounterCache = new NodeCache({
  stdTTL: 600,
  maxKeys: 1000,
  checkperiod: 300,
  useClones: false
});

const msgCache = new NodeCache({
  stdTTL: 60,
  maxKeys: 1000,
  checkperiod: 300,
  useClones: false
});

export type Session = WASocket & {
  id?: number;
  store?: Store;
};

export default function msg() {
  return {
    get: (key: WAMessageKey) => {
      const { id } = key;
      if (!id) return;
      let data = msgCache.get(id);
      if (data) {
        try {
          let msg = JSON.parse(data as string);
          return msg?.message;
        } catch (error) {
          logger.error(error);
        }
      }
    },
    save: (msg: WAMessage) => {
      const { id } = msg.key;
      const msgtxt = JSON.stringify(msg);
      try {
        msgCache.set(id as string, msgtxt);
      } catch (error) {
        logger.error(error);
      }
    }
  }
}

const sessions: Session[] = [];

const retriesQrCodeMap = new Map<number, number>();
const reconnectAttemptsMap = new Map<number, number>();
const slowRetryTimers = new Map<number, NodeJS.Timeout>();
const sessionGuard = new SessionStartGuard<Session>();
// Por conexão (não por socket): a contagem precisa sobreviver às reconexões.
const undecryptableGuards = new Map<number, UndecryptableMessageGuard<any>>();

/**
 * Reserva o início de uma sessão Baileys. Chamar de forma síncrona, antes de
 * qualquer await. false = já existe sessão iniciando ou conectada para esta
 * conexão, e um segundo socket só faria os dois se derrubarem ("replaced").
 */
export const claimSessionStart = (whatsappId: number): boolean =>
  sessionGuard.claim(whatsappId);

export const releaseSessionStart = (whatsappId: number): void =>
  sessionGuard.release(whatsappId);

/**
 * Encerra o socket vivo de propósito (ex.: "Novo QR CODE"). Ele sai do guarda
 * antes de fechar, então o fechamento é tratado como de socket antigo e não
 * agenda reconexão.
 */
export const stopLiveSocket = (whatsappId: number): void => {
  const socket = sessionGuard.get(whatsappId);
  sessionGuard.detach(whatsappId);
  clearSlowRetry(whatsappId);
  reconnectAttemptsMap.delete(whatsappId);
  const index = sessions.findIndex(s => s.id === whatsappId);
  if (index !== -1) sessions.splice(index, 1);
  try {
    socket?.ws?.close();
  } catch (err) {
    logger.warn(err, `Falha ao fechar socket da conexão ${whatsappId}`);
  }
};

const clearSlowRetry = (whatsappId: number): void => {
  const timer = slowRetryTimers.get(whatsappId);
  if (timer) {
    clearTimeout(timer);
    slowRetryTimers.delete(whatsappId);
  }
};

// Retentativa lenta depois de esgotar o ciclo rápido. Ao disparar, relê a
// conexão: se foi apagada, se alguém já reiniciou/pareou (status deixou de ser
// DISCONNECTED) ou se já existe sessão ativa, não faz nada.
const scheduleSlowRetry = (whatsappId: number, name: string): void => {
  clearSlowRetry(whatsappId);
  const timer = setTimeout(async () => {
    slowRetryTimers.delete(whatsappId);
    try {
      const current = await Whatsapp.findByPk(whatsappId);
      if (!current || current.status !== "DISCONNECTED") return;
      if (sessions.some(s => s.id === whatsappId)) return;
      logger.info(`Retentativa lenta da sessão ${name} (a cada ${SLOW_RETRY_DELAY_MS / 60000} min)`);
      await StartWhatsAppSession(current, current.companyId);
    } catch (err) {
      logger.error(err, `Falha na retentativa lenta da sessão ${name}`);
    }
  }, SLOW_RETRY_DELAY_MS);
  timer.unref?.();
  slowRetryTimers.set(whatsappId, timer);
};

export const getWbot = (whatsappId: number): Session => {
  const sessionIndex = sessions.findIndex(s => s.id === whatsappId);

  if (sessionIndex === -1) {
    throw new AppError("ERR_WAPP_NOT_INITIALIZED");
  }
  return sessions[sessionIndex];
};

export const removeWbot = async (
  whatsappId: number,
  isLogout = true
): Promise<void> => {
  try {
    const sessionIndex = sessions.findIndex(s => s.id === whatsappId);
    if (sessionIndex !== -1) {
      if (isLogout) {
        sessions[sessionIndex].logout();
        sessions[sessionIndex].ws.close();
      }

      sessions.splice(sessionIndex, 1);
    }
  } catch (err) {
    logger.error(err);
  }
};

export const restartWbot = async (
  companyId: number,
  session?: any
): Promise<void> => {
  try {
    const options: FindOptions = {
      where: {
        companyId,
      },
      attributes: ["id"],
    }

    const whatsapp = await Whatsapp.findAll(options);

    whatsapp.map(async c => {
      const sessionIndex = sessions.findIndex(s => s.id === c.id);
      if (sessionIndex !== -1) {
        sessions[sessionIndex].ws.close();
      }

    });

  } catch (err) {
    logger.error(err);
  }
};

export const msgDB = msg();

export const generateFakeWhatsappNumber = (id: number): string =>
  `55599${String(id).padStart(8, "0")}`;

/**
 * `content.buttons`/`content.sections` só existem quando SendWhatsAppMessage
 * monta um node "choice" do Flow Builder (ver buildChoiceContent lá). Aqui
 * extraímos só {id,label} pra carona no `dataJson` persistido — é dali que o
 * Simulador lê pra desenhar botões clicáveis em vez do texto numerado cru.
 * Fica como propriedade solta (não existe em proto.IWebMessageInfo de
 * verdade), então getContentType/getBodyMessage ignoram e continuam
 * tratando a mensagem como texto normal — só o Simulador olha pra ela.
 */
const extractChoiceOptions = (
  content: any
): Array<{ id: string; label: string }> | undefined => {
  if (Array.isArray(content?.buttons)) {
    return content.buttons.map((b: any) => ({
      id: b.buttonId,
      label: b.buttonText?.displayText || b.buttonId
    }));
  }
  if (Array.isArray(content?.sections)) {
    return content.sections.flatMap((s: any) =>
      (s.rows || []).map((r: any) => ({ id: r.rowId, label: r.title }))
    );
  }
  return undefined;
};

/**
 * Baileys de verdade recebe `{ image: { url } }` etc. e devolve, no eco de
 * `messages.upsert`, uma proto.imageMessage/audioMessage/... já criptografada
 * (com `mediaKey`, CDN `url` etc.) que `downloadMediaMessage` sabe decodificar.
 * O stub fake não tem nada disso — só guarda a URL original recebida direto
 * em `__fakeMediaUrl` (campo solto, igual `__choiceOptions`: proto de verdade
 * nunca tem esse nome, então getContentType/getTypeMessage continuam
 * reconhecendo a mensagem pelo tipo normal). É esse marcador que
 * `downloadMedia()` (wbotMessageListener.ts) usa pra saber que deve baixar a
 * URL puro via HTTP em vez de chamar `downloadMediaMessage`.
 */
const buildFakeSentMessage = (content: any) => {
  if (typeof content?.text === "string") {
    const message: Record<string, any> = { conversation: content.text };
    const choiceOptions = extractChoiceOptions(content);
    if (choiceOptions) {
      message.__choiceOptions = choiceOptions;
    }
    return message;
  }
  if (content?.image) {
    const url = content.image?.url || content.image;
    return {
      imageMessage: { caption: content.caption || "", mimetype: "image/jpeg", url, __fakeMediaUrl: url }
    };
  }
  if (content?.video) {
    const url = content.video?.url || content.video;
    return {
      videoMessage: { caption: content.caption || "", mimetype: "video/mp4", url, __fakeMediaUrl: url }
    };
  }
  if (content?.document) {
    const url = content.document?.url || content.document;
    return {
      documentMessage: {
        caption: content.caption || "",
        fileName: content.fileName || "arquivo",
        mimetype: content.mimetype || "application/octet-stream",
        url,
        __fakeMediaUrl: url
      }
    };
  }
  if (content?.audio) {
    const url = content.audio?.url || content.audio;
    return {
      audioMessage: { mimetype: content.mimetype || "audio/mpeg", ptt: !!content.ptt, url, __fakeMediaUrl: url }
    };
  }
  return { conversation: content?.caption || "" };
};

/**
 * Sessão "de mentirinha" para conexões provider === "fake": nunca fala com o
 * WhatsApp real (zero risco de bloqueio). Implementa só a superfície que
 * handleMessage/verifyMessage/removeWbot realmente tocam (ver
 * wbotMessageListener.ts e getWbot/removeWbot acima), para que o resto do
 * pipeline de Ticket/Fila/Chatbot/IA rode sem saber que não é Baileys de verdade.
 *
 * `sendMessage` não persiste nada sozinho — igual ao Baileys real, que só
 * confirma o envio e "ecoa" a própria mensagem depois via evento
 * `messages.upsert` (é esse eco que o wbotMessageListener escuta e persiste,
 * tanto pra mensagens reais quanto pras que o próprio atendente manda). O
 * stub fake replica esse eco na hora, emitindo em `ev` — sem isso, uma
 * resposta do atendente para uma conexão fake nunca vira Message no banco.
 */
export const initFakeWASocket = (whatsapp: Whatsapp): Session => {
  const existingIndex = sessions.findIndex(s => s.id === whatsapp.id);
  if (existingIndex !== -1) {
    return sessions[existingIndex];
  }

  const ev = new EventEmitter();

  const fakeSocket = {
    id: whatsapp.id,
    type: "fake",
    ev,
    sendMessage: async (jid: string, content: any) => {
      const sentMessage = {
        key: {
          remoteJid: jid,
          fromMe: true,
          id: `FAKE_${Date.now()}_${Math.floor(Math.random() * 100000)}`
        },
        message: buildFakeSentMessage(content),
        messageTimestamp: Math.floor(Date.now() / 1000),
        status: 2
      };
      // ev.emit() dispara os listeners (async) sem esperar por eles — se
      // devolvêssemos antes de handleMessage/CreateMessageService
      // terminarem de persistir, uma sequência message->question do
      // FlowEngine (que aguarda cada sendMessage antes do próximo nó)
      // dispararia os dois ecos quase juntos, e a ordem de gravação no
      // banco passa a depender de qual round-trip termina primeiro —
      // mensagens saem fora de ordem no histórico. Chamar os listeners
      // manualmente e aguardar todos mantém sendMessage só resolvendo
      // depois que a mensagem já está persistida, preservando a ordem.
      const listeners = ev.listeners("messages.upsert") as Array<
        (arg: { messages: unknown[]; type: string }) => unknown
      >;
      await Promise.all(
        listeners.map(listener =>
          listener({ messages: [sentMessage], type: "notify" })
        )
      );
      return sentMessage;
    },
    profilePictureUrl: async () => {
      throw new Error("ERR_FAKE_SESSION_NO_PROFILE_PIC");
    },
    groupMetadata: async () => {
      throw new Error("ERR_FAKE_SESSION_NO_GROUPS");
    },
    // Integrações (ex.: typebotListener.ts) chamam presença incondicionalmente
    // pra simular "digitando..." antes de mandar a resposta — sem esses dois
    // no-ops, qualquer integração ligada numa conexão fake quebraria com
    // "wbot.presenceSubscribe is not a function".
    presenceSubscribe: async () => {},
    sendPresenceUpdate: async () => {},
    // Simulador não consulta a rede: todo número é considerado existente
    // (mesmo comportamento da ponte Meta Cloud API). Sem isso, cadastrar ou
    // editar contato com a conexão fake como padrão falhava com
    // "wbot.onWhatsApp is not a function" (ERR_WAPP_CHECK_CONTACT).
    onWhatsApp: async (...jids: string[]) =>
      jids.map(j => ({
        exists: true,
        jid: `${String(j).split("@")[0].replace(/\D/g, "")}@s.whatsapp.net`
      })),
    logout: async () => {},
    ws: { close: () => {} }
  } as unknown as Session;

  sessions.push(fakeSocket);
  return fakeSocket;
};

/**
 * Sessão de uma conexão da Cloud API oficial (provider `meta_cloud`). Não abre
 * WebSocket nem gera QR Code: é só a ponte para o pipeline do
 * wbotMessageListener (ver services/Channels/MetaSocketAdapter.ts). Devolve
 * `isNew` para quem chama decidir se conecta o listener (conectar duas vezes
 * duplicaria cada mensagem).
 */
export const initMetaWASocket = (
  whatsapp: Whatsapp
): { session: Session; isNew: boolean } => {
  const existing = sessions.find(s => s.id === whatsapp.id);
  if (existing) {
    return { session: existing, isNew: false };
  }

  const metaSocket = createMetaSocket(whatsapp) as unknown as Session;
  sessions.push(metaSocket);
  return { session: metaSocket, isNew: true };
};

export const initWASocket = async (whatsapp: Whatsapp): Promise<Session> => {
  return new Promise(async (resolve, reject) => {
    try {
      (async () => {
        const io = getIO();

        const whatsappUpdate = await Whatsapp.findOne({
          where: { id: whatsapp.id }
        });

        if (!whatsappUpdate) {
          sessionGuard.release(whatsapp.id);
          return;
        }

        // Usa sempre o registro recém-lido do banco (com `session` atual) em
        // todas as etapas seguintes, inclusive no authState e nas reconexões.
        whatsapp = whatsappUpdate;

        const { id, name, provider } = whatsappUpdate;

        const { version, isLatest } = await fetchLatestBaileysVersion();
        const isLegacy = provider === "stable" ? true : false;

        logger.info(`using WA v${version.join(".")}, isLatest: ${isLatest}`);
        logger.info(`isLegacy: ${isLegacy}`);
        logger.info(`Starting session ${name}`);
        let retriesQrCode = 0;

        let wsocket: Session = null;
        const store = makeInMemoryStore({
          logger: loggerBaileys
        });

        const { state, saveState } = await authState(whatsapp);

        //const msgRetryCounterCache = new NodeCache();
        // Cache de aparelhos que pula os que o servidor recusa na busca de
        // chaves (ver helpers/DeviceKeyGuard.ts). Antes era criado e nunca
        // passado ao Baileys.
        const userDevicesCache = new FilteringDeviceCache();

        wsocket = makeWASocket({
          logger: loggerBaileys,
          printQRInTerminal: false,
          auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, logger),
          },
          version,
		  browser: Browsers.appropriate("Desktop"),
          defaultQueryTimeoutMs: undefined,
          msgRetryCounterCache,
          userDevicesCache,
		  markOnlineOnConnect: false,
		  connectTimeoutMs: 25_000,
		  retryRequestDelayMs: 500,
		  getMessage: msgDB.get,
		  emitOwnEvents: true,
		  // Ao ler o QR Code, pede ao celular o histórico completo (não só o
		  // recente) — importado como conversas antigas por
		  // ImportWhatsAppHistoryService. Só tem efeito no pareamento.
		  syncFullHistory: true,
          fireInitQueries: true,
		  transactionOpts: { maxCommitRetries: 10, delayBetweenTriesMs: 3000 },
          shouldIgnoreJid: jid => isJidBroadcast(jid),
        });
        // Daqui em diante este é o socket vivo da conexão (ver SessionStartGuard).
        const thisSocket = wsocket;
        sessionGuard.attach(id, thisSocket);

        // Mensagem que nunca descriptografa: depois do limite responde ao
        // servidor com ack de erro, senão ele derruba o stream a cada ~50 min
        // e a reentrega para sempre. Ver helpers/UndecryptableMessageGuard.ts.
        let undecryptable = undecryptableGuards.get(id);
        if (!undecryptable) {
          undecryptable = new UndecryptableMessageGuard<any>();
          undecryptableGuards.set(id, undecryptable);
        }
        const msgGuard = undecryptable;
        (thisSocket.ws as any)?.on?.("CB:message", (node: any) => {
          msgGuard.rememberNode(node?.attrs?.id, node);
        });
        thisSocket.ev.on("messages.upsert", ({ messages }) => {
          for (const m of messages || []) {
            const msgId = m?.key?.id;
            if (m?.messageStubType !== proto.WebMessageInfo.StubType.CIPHERTEXT) {
              if (m?.message) msgGuard.recordSuccess(msgId);
              continue;
            }
            const { count, nodeToNack } = msgGuard.recordFailure(msgId);
            if (!nodeToNack) continue;
            logger.warn(
              `Sessão ${name}: mensagem ${msgId} (fromMe=${!!m.key?.fromMe}) não descriptografou após ${count} tentativas (${m.messageStubParameters?.[0] || "?"}); respondendo ao servidor com ack de erro para descartá-la`
            );
            thisSocket
              .sendMessageAck(nodeToNack, NACK_REASONS.UnhandledError)
              .catch(err => logger.warn(err, `Falha ao enviar ack de erro da mensagem ${msgId}`));
          }
        });

        // Ponto único de saída de mídia do Baileys: com `{ url }` ele baixaria
        // qualquer URL (inclusive internas) ou leria qualquer arquivo do disco.
        // Ver helpers/SafeOutbound.ts.
        // Busca de chaves recusada (400) por causa de um aparelho: poda o
        // aparelho e reenvia. Ver helpers/DeviceKeyGuard.ts.
        const rawSendMessage = withDeviceKeyRetry(
          wsocket.sendMessage.bind(wsocket),
          () => thisSocket as unknown as KeyGuardSocket,
          userDevicesCache,
          logger,
          name,
          // Contato novo por telefone numa conta que exige LID: passa a usar o
          // LID (contactJid) e a resposta, que chega pelo LID, cai no mesmo
          // contato (CreateOrUpdateContactService procura pela coluna lid).
          async (phone, lid) => {
            await Contact.update(
              { lid, isLid: true },
              { where: { number: phone, companyId: whatsapp.companyId, isGroup: false } }
            );
          }
        );
        wsocket.sendMessage = (async (jid: string, content: any, options?: any) =>
          rawSendMessage(jid, await sanitizeOutgoingMediaContent(content), options)) as typeof wsocket.sendMessage;

        // Sem isso a mensagem enviada pelo painel só é gravada (e só aparece
        // no chat) quando chega outro evento na conexão. Ver o helper.
        const socketForWatchdog = wsocket;
        const bufferWatchdog = startBaileysBufferWatchdog(
          socketForWatchdog.ev as any,
          { isAlive: () => !socketForWatchdog.ws?.isClosed }
        );
        socketForWatchdog.ev.on("connection.update", ({ connection, receivedPendingNotifications }) => {
          if (receivedPendingNotifications) bufferWatchdog.markReady();
          if (connection === "close") bufferWatchdog.stop();
        });

        // wsocket = makeWASocket({
        //   version,
        //   logger: loggerBaileys,
        //   printQRInTerminal: false,
        //   auth: state as AuthenticationState,
        //   generateHighQualityLinkPreview: false,
        //   shouldIgnoreJid: jid => isJidBroadcast(jid),
        //   browser: ["Chat", "Chrome", "10.15.7"],
        //   patchMessageBeforeSending: (message) => {
        //     const requiresPatch = !!(
        //       message.buttonsMessage ||
        //       // || message.templateMessage
        //       message.listMessage
        //     );
        //     if (requiresPatch) {
        //       message = {
        //         viewOnceMessage: {
        //           message: {
        //             messageContextInfo: {
        //               deviceListMetadataVersion: 2,
        //               deviceListMetadata: {},
        //             },
        //             ...message,
        //           },
        //         },
        //       };
        //     }

        //     return message;
        //   },
        // })

        wsocket.ev.on(
          "connection.update",
          async ({ connection, lastDisconnect, qr }) => {
            logger.info(`Socket ${name} Connection Update ${connection || ""} ${describeDisconnect(lastDisconnect)}`);

            const disconect = (lastDisconnect?.error as Boom)?.output?.statusCode;

            if (connection === "close") {
              // Socket antigo (substituído ou encerrado de propósito): não
              // reconecta nem remove a sessão registrada, que pode ser de outro socket.
              if (!sessionGuard.detach(id, thisSocket)) {
                logger.warn(`Socket antigo da sessão ${name} fechou; ignorado (${describeDisconnect(lastDisconnect)})`);
                return;
              }

              // 440 = outra instância abriu a mesma sessão. Reconectar na hora
              // só faz as duas se derrubarem em laço; tenta de novo devagar.
              if (disconect === DisconnectReason.connectionReplaced) {
                logger.error(
                  `Sessão ${name} substituída por outra conexão com as mesmas credenciais (440); status DISCONNECTED, nova tentativa em ${SLOW_RETRY_DELAY_MS / 60000} min`
                );
                removeWbot(id, false);
                reconnectAttemptsMap.delete(id);
                await whatsapp.update({ status: "DISCONNECTED" });
                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });
                scheduleSlowRetry(id, name);
                return;
              }

              if (disconect === 403) {
                await whatsapp.update({ status: "PENDING", session: "", number: "" });
                removeWbot(id, false);

                await DeleteBaileysService(whatsapp.id);

                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });
              }

              // 515 logo depois de ler o QR: garante que as credenciais novas já
              // estão gravadas no banco e reabre na hora, sem contar como falha
              // nem esperar o backoff (ver isRestartRequired).
              if (isRestartRequired(disconect)) {
                logger.info(`Sessão ${name}: pareamento aceito, WhatsApp pediu reinício (515); reabrindo já`);
                await saveState();
                removeWbot(id, false);
                reconnectAttemptsMap.delete(id);
                retriesQrCodeMap.delete(id);
                setTimeout(() => {
                  StartWhatsAppSession(whatsapp, whatsapp.companyId).catch(err =>
                    logger.error(err, `Falha ao reabrir sessão ${name} após 515`)
                  );
                }, RESTART_REQUIRED_DELAY_MS);
                return;
              }

              if (disconect !== DisconnectReason.loggedOut) {
                await saveState.flush();
                removeWbot(id, false);

                const attempt = reconnectAttemptsMap.get(id) ?? 0;
                if (hasExceededReconnectAttempts(attempt)) {
                  logger.error(
                    `Sessão ${name} excedeu o limite de ${MAX_RECONNECT_ATTEMPTS} tentativas de reconexão; status marcado como DISCONNECTED, nova tentativa em ${SLOW_RETRY_DELAY_MS / 60000} min`
                  );
                  reconnectAttemptsMap.delete(id);
                  await whatsapp.update({ status: "DISCONNECTED" });
                  io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                    action: "update",
                    session: serializeWhatsappForSocket(whatsapp)
                  });
                  scheduleSlowRetry(id, name);
                } else {
                  reconnectAttemptsMap.set(id, attempt + 1);
                  const delay = calculateReconnectDelay(attempt);
                  logger.info(
                    `Reagendando reconexão da sessão ${name} em ${delay}ms (tentativa ${attempt + 1}/${MAX_RECONNECT_ATTEMPTS})`
                  );
                  setTimeout(() => StartWhatsAppSession(whatsapp, whatsapp.companyId), delay);
                }
              } else {
                await whatsapp.update({ status: "PENDING", session: "", number: "" });
                await DeleteBaileysService(whatsapp.id);

                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });
                removeWbot(id, false);
                setTimeout(() => StartWhatsAppSession(whatsapp, whatsapp.companyId), 2000);
              }
            }

            if (connection === "open") {
              reconnectAttemptsMap.delete(id);
              retriesQrCodeMap.delete(id);
              clearSlowRetry(id);
              markConnectionOpened(id);

              await whatsapp.update({
                status: "CONNECTED",
                qrcode: "",
                retries: 0,
                number:
                  wsocket.type === "md"
                    ? jidNormalizedUser((wsocket as WASocket).user.id).split("@")[0]
                    : "-"
              });

              if (whatsapp.number && whatsapp.number !== "-") {
                const duplicateSession = await Whatsapp.findOne({
                  where: {
                    number: whatsapp.number,
                    companyId: whatsapp.companyId,
                    status: "CONNECTED",
                    id: { [Op.ne]: whatsapp.id }
                  }
                });

                if (duplicateSession) {
                  logger.error(
                    `Número ${whatsapp.number} já está conectado na sessão "${duplicateSession.name}" (id ${duplicateSession.id}); a sessão "${name}" (id ${id}) será desconectada para evitar duas conexões simultâneas com o mesmo número.`
                  );
                  await whatsapp.update({ status: "DISCONNECTED", qrcode: "" });
                  io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                    action: "update",
                    session: serializeWhatsappForSocket(whatsapp)
                  });
                  removeWbot(id, false);
                  // Fecha de fato o socket (antes ficava aberto, sem registro).
                  // Sai do guarda primeiro: o fechamento não agenda reconexão.
                  sessionGuard.detach(id, thisSocket);
                  try {
                    thisSocket.ws?.close();
                  } catch (closeErr) {
                    logger.warn(closeErr, `Falha ao fechar socket duplicado da sessão ${name}`);
                  }
                  reject(new AppError("ERR_WAPP_DUPLICATE_NUMBER"));
                  return;
                }
              }

                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });

              const sessionIndex = sessions.findIndex(
                s => s.id === whatsapp.id
              );
              wsocket.id = whatsapp.id;
              if (sessionIndex === -1) {
                sessions.push(wsocket);
              } else if (sessions[sessionIndex] !== wsocket) {
                // Sobrou registro de um socket anterior: o atual é este.
                sessions[sessionIndex] = wsocket;
              }

              resolve(wsocket);
            }

            if (qr !== undefined) {
              if (hasExhaustedQrCodes(retriesQrCodeMap.get(id))) {
                await whatsapp.update({
                  status: "DISCONNECTED",
                  qrcode: ""
                });
                await DeleteBaileysService(whatsapp.id);

                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });
                sessionGuard.detach(id, thisSocket);
                wsocket.ev.removeAllListeners("connection.update");
                wsocket.ws.close();
                wsocket = null;
                retriesQrCodeMap.delete(id);
              } else {
                logger.info(`Session QRCode Generate ${name}`);
                retriesQrCodeMap.set(id, (retriesQrCode += 1));

                await whatsapp.update({
                  qrcode: qr,
                  status: "qrcode",
                  retries: 0,
                  number: ""
                });
                const sessionIndex = sessions.findIndex(
                  s => s.id === whatsapp.id
                );

                if (sessionIndex === -1) {
                  wsocket.id = whatsapp.id;
                  sessions.push(wsocket);
                }

                io.to(`company-${whatsapp.companyId}-mainchannel`).emit(`company-${whatsapp.companyId}-whatsappSession`, {
                  action: "update",
                  session: serializeWhatsappForSocket(whatsapp)
                });
              }
            }
          }
        );
        wsocket.ev.on("creds.update", saveState);

        wsocket.ev.on(
          "presence.update",
          async ({ id: remoteJid, presences }) => {
            try {
              // Nao logar remoteJid/presences: sao telefones de contatos (LGPD)
              logger.debug(
                `Received contact presence (${
                  Object.keys(presences || {}).length
                } entries)`
              );
              if (!presences[remoteJid]?.lastKnownPresence) {
                return;
              }
              const contact = await Contact.findOne({
                where: {
                  number: remoteJid.replace(/\D/g, ""),
                  companyId: whatsapp.companyId
                }
              });
              if (!contact) {
                return;
              }
              const ticket = await Ticket.findOne({
                where: {
                  contactId: contact.id,
                  whatsappId: whatsapp.id,
                  status: {
                    [Op.or]: ["open", "pending"]
                  }
                }
              });

              if (ticket) {
                io.to(ticket.id.toString())
                  .to(`company-${whatsapp.companyId}-${ticket.status}`)
                  .to(queueRoom(ticket.companyId, ticket.queueId, ticket.status))
                  .emit(`company-${whatsapp.companyId}-presence`, {
                    ticketId: ticket.id,
                    presence: presences[remoteJid].lastKnownPresence
                  });
              }
            } catch (error) {
              logger.error(
                { remoteJid, presences },
                "presence.update: error processing"
              );
              if (error instanceof Error) {
                logger.error(`Error: ${error.name} ${error.message}`);
              } else {
                logger.error(`Error was object of type: ${typeof error}`);
              }
            }
          }
        );

        store.bind(wsocket.ev);
      })().catch(error => {
        // Falhou antes de o socket existir (banco, versão do WA, authState):
        // libera a reserva para um novo início poder acontecer.
        if (!sessionGuard.get(whatsapp.id)) sessionGuard.release(whatsapp.id);
        Sentry.captureException(error);
        logger.error(error, `Falha ao iniciar sessão da conexão ${whatsapp.id}`);
        reject(error);
      });
    } catch (error) {
      sessionGuard.release(whatsapp.id);
      Sentry.captureException(error);
      console.log(error);
      reject(error);
    }
  });
};

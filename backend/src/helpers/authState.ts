import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataTypeMap
} from "@whiskeysockets/baileys";
import { BufferJSON, initAuthCreds, proto } from "@whiskeysockets/baileys";
import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";

const KEY_MAP: { [T in keyof SignalDataTypeMap]: string } = {
  "pre-key": "preKeys",
  session: "sessions",
  "sender-key": "senderKeys",
  "app-state-sync-key": "appStateSyncKeys",
  "app-state-sync-version": "appStateVersions",
  "sender-key-memory": "senderKeyMemory"
};

// Gravações pendentes de todas as conexões, para o desligamento do servidor
// (deploy) esperar terminarem. Ver flushAllAuthStates.
const pendingSaves = new Set<Promise<void>>();

export const flushAllAuthStates = async (): Promise<void> => {
  while (pendingSaves.size) {
    await Promise.all(Array.from(pendingSaves));
  }
};

/**
 * Grava o estado sempre em série e sempre com a versão mais nova.
 *
 * Antes cada atualização de chave disparava uma gravação do bloco inteiro sem
 * esperar a anterior: gravações sobrepostas podiam terminar fora de ordem (uma
 * versão velha sobrescrevendo a nova) e um reinício no meio perdia as últimas
 * chaves. A sessão voltava com chaves antigas — "Bad MAC", "Over 2000 messages
 * into the future" — e a conexão parava de receber mensagens.
 */
export type SerializedSaver = (() => Promise<void>) & {
  flush: () => Promise<void>;
};

export const createSerializedSaver = (
  write: () => Promise<void>
): SerializedSaver => {
  let running: Promise<void> | null = null;
  let dirty = false;

  const loop = async () => {
    while (dirty) {
      dirty = false;
      await write();
    }
  };

  const save = (() => {
    dirty = true;
    if (!running) {
      running = loop().finally(() => {
        pendingSaves.delete(running!);
        running = null;
      });
      pendingSaves.add(running);
    }
    return running;
  }) as SerializedSaver;

  save.flush = async () => {
    while (running) {
      await running;
    }
  };

  return save;
};

const authState = async (
  whatsapp: Whatsapp
): Promise<{ state: AuthenticationState; saveState: SerializedSaver }> => {
  let creds: AuthenticationCreds;
  let keys: any = {};

  const writeState = async () => {
    try {
      // O texto é montado na hora da gravação: sempre o estado mais recente.
      const serialized = JSON.stringify({ creds, keys }, BufferJSON.replacer, 0);
      await Whatsapp.update(
        { session: serialized },
        { where: { id: whatsapp.id } }
      );
      // Mantém a instância em memória sincronizada sem sujar outros campos,
      // pois reconexões (ex.: 515 após ler o QR) podem reaproveitá-la.
      if (typeof whatsapp.setDataValue === "function") {
        whatsapp.setDataValue("session", serialized);
      } else {
        (whatsapp as any).session = serialized;
      }
    } catch (error) {
      // Nunca logar o objeto de erro inteiro: o erro do Sequelize traz o SQL e os
      // parametros da query, ou seja, a sessao/credenciais do Baileys por completo.
      logger.error(
        `[authState] Falha ao salvar sessao do whatsapp ${whatsapp?.id}: ${
          error?.message
        }`
      );
    }
  };

  const saveState = createSerializedSaver(writeState);

  // const getSessionDatabase = await whatsappById(whatsapp.id);

  if (whatsapp.session && whatsapp.session !== null) {
    const result = JSON.parse(whatsapp.session, BufferJSON.reviver);
    creds = result.creds;
    keys = result.keys || {};
  } else {
    creds = initAuthCreds();
    keys = {};
  }

  return {
    state: {
      creds,
      keys: {
        get: (type, ids) => {
          const key = KEY_MAP[type];
          return ids.reduce((dict: any, id) => {
            let value = keys[key]?.[id];
            if (value) {
              if (type === "app-state-sync-key") {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              dict[id] = value;
            }
            return dict;
          }, {});
        },
        set: (data: any) => {
          // eslint-disable-next-line no-restricted-syntax, guard-for-in
          for (const i in data) {
            const key = KEY_MAP[i as keyof SignalDataTypeMap];
            keys[key] = keys[key] || {};
            Object.assign(keys[key], data[i]);
          }
          saveState();
        }
      }
    },
    saveState
  };
};

export default authState;

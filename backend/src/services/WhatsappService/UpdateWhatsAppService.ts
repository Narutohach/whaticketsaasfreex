import { MIN_API_TOKEN_LENGTH } from "../../middleware/tokenAuth";
import { CONTACTS_VISIBILITY } from "../../helpers/ContactVisibility";
import * as Yup from "yup";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import ShowWhatsAppService from "./ShowWhatsAppService";
import AssociateWhatsappQueue from "./AssociateWhatsappQueue";
import { encrypt } from "../../helpers/crypto";
import { resolveMetaCredentials } from "../../helpers/MetaConnectionCredentials";

interface WhatsappData {
  name?: string;
  status?: string;
  session?: string;
  isDefault?: boolean;
  greetingMessage?: string;
  complationMessage?: string;
  outOfHoursMessage?: string;
  ratingMessage?: string;
  queueIds?: number[];
  token?: string;
  provider?: string;
  phoneNumberId?: string;
  wabaId?: string;
  apiVersion?: string;
  metaAppSecret?: string | null;
  transferQueueId?: number; 
  timeToTransfer?: number;    
  promptId?: number;
  maxUseBotQueues?: number;
  timeUseBotQueues?: number;
  expiresTicket?: number;
  expiresInactiveMessage?: string;
  contactsVisibility?: string;
}

interface Request {
  whatsappData: WhatsappData;
  whatsappId: string;
  companyId: number;
}

interface Response {
  whatsapp: Whatsapp;
  oldDefaultWhatsapp: Whatsapp | null;
}

const UpdateWhatsAppService = async ({
  whatsappData,
  whatsappId,
  companyId
}: Request): Promise<Response> => {
  const schema = Yup.object().shape({
    name: Yup.string().min(2),
    status: Yup.string(),
    isDefault: Yup.boolean()
  });

  const {
    name,
    status,
    isDefault,
    session,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    ratingMessage,
    queueIds,
    token,
    provider,
    phoneNumberId,
    wabaId,
    apiVersion,
    metaAppSecret,
    transferQueueId,
    timeToTransfer,
    promptId,
    maxUseBotQueues,
    timeUseBotQueues,
    expiresTicket,
    expiresInactiveMessage,
    contactsVisibility
  } = whatsappData;

  try {
    await schema.validate({ name, status, isDefault });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  if (queueIds.length > 1 && !greetingMessage) {
    throw new AppError("ERR_WAPP_GREETING_REQUIRED");
  }

  let oldDefaultWhatsapp: Whatsapp | null = null;

  if (isDefault) {
    oldDefaultWhatsapp = await Whatsapp.findOne({
      where: {
        isDefault: true,
        id: { [Op.not]: whatsappId },
        companyId
      }
    });
    if (oldDefaultWhatsapp) {
      await oldDefaultWhatsapp.update({ isDefault: false });
    }
  }

  const whatsapp = await ShowWhatsAppService(whatsappId, companyId);

  // Token da API de mensagens (conexões WhatsApp Web): curto demais é
  // recusado — ver middleware/tokenAuth.ts. Vazio/ausente mantém o atual.
  if ((provider || whatsapp.provider) !== "meta_cloud" && token && token.length < MIN_API_TOKEN_LENGTH) {
    throw new AppError("ERR_API_TOKEN_TOO_SHORT");
  }

  let finalToken = token ? token : whatsapp.token;
  if (provider === "meta_cloud" && token && !token.includes(":")) {
    finalToken = encrypt(token);
  }

  await whatsapp.update({
    name,
    status: provider === "meta_cloud" ? "CONNECTED" : (status || whatsapp.status),
    session,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    ratingMessage,
    isDefault,
    companyId,
    token: finalToken,
    provider: provider || whatsapp.provider,
    phoneNumberId: phoneNumberId !== undefined ? phoneNumberId : whatsapp.phoneNumberId,
    wabaId: wabaId !== undefined ? wabaId : whatsapp.wabaId,
    apiVersion: apiVersion !== undefined ? apiVersion : whatsapp.apiVersion,
    ...resolveMetaCredentials({
      provider: provider || whatsapp.provider,
      metaAppSecret,
      currentVerifyToken: whatsapp.metaVerifyToken
    }),
    transferQueueId,	
    timeToTransfer,	
    promptId,
    maxUseBotQueues,
    timeUseBotQueues,
    expiresTicket,
    expiresInactiveMessage,
    contactsVisibility: CONTACTS_VISIBILITY.includes(contactsVisibility as any)
      ? contactsVisibility
      : whatsapp.contactsVisibility
  });

  await AssociateWhatsappQueue(whatsapp, queueIds);

  return { whatsapp, oldDefaultWhatsapp };
};

export default UpdateWhatsAppService;

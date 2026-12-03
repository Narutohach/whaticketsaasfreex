import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import AppError from "../../errors/AppError";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import { getWbot, initFakeWASocket } from "../../libs/wbot";
import { handleMessage } from "./wbotMessageListener";

interface Request {
  whatsappId: number;
  companyId: number;
  contactId?: number;
  contactName?: string;
  body: string;
}

const generateFakeContactNumber = (): string => {
  const random = Math.floor(10000000 + Math.random() * 89999999);
  return `559${random}`;
};

const SimulateIncomingMessageService = async ({
  whatsappId,
  companyId,
  contactId,
  contactName,
  body
}: Request): Promise<void> => {
  if (!body?.trim()) {
    throw new AppError("ERR_SIMULATE_MESSAGE_EMPTY_BODY");
  }

  const whatsapp = await Whatsapp.findOne({
    where: { id: whatsappId, companyId }
  });
  if (!whatsapp) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }
  if (whatsapp.provider !== "fake") {
    throw new AppError("ERR_WAPP_NOT_FAKE_PROVIDER");
  }

  let contact: Contact | null;
  if (contactId) {
    contact = await Contact.findOne({
      where: { id: contactId, companyId, isFake: true }
    });
    if (!contact) {
      throw new AppError("ERR_NO_CONTACT_FOUND", 404);
    }
  } else {
    contact = await CreateOrUpdateContactService({
      name: contactName?.trim() || "Cliente Teste",
      number: generateFakeContactNumber(),
      isGroup: false,
      companyId,
      whatsappId,
      isFake: true
    });
  }

  let wbot;
  try {
    wbot = getWbot(whatsappId);
  } catch {
    wbot = initFakeWASocket(whatsapp);
  }

  const fakeMsg = {
    key: {
      remoteJid: `${contact.number}@s.whatsapp.net`,
      fromMe: false,
      id: `FAKE_${Date.now()}_${Math.floor(Math.random() * 100000)}`
    },
    message: { conversation: body },
    pushName: contact.name,
    messageTimestamp: Math.floor(Date.now() / 1000)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  await handleMessage(fakeMsg, wbot, companyId);
};

export default SimulateIncomingMessageService;

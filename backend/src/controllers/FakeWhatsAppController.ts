import { Request, Response } from "express";
import Whatsapp from "../models/Whatsapp";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import AppError from "../errors/AppError";
import CreateOrUpdateContactService from "../services/ContactServices/CreateOrUpdateContactService";
import DeleteContactService from "../services/ContactServices/DeleteContactService";
import SimulateIncomingMessageService from "../services/WbotServices/SimulateIncomingMessageService";

const generateFakeContactNumber = (): string => {
  const random = Math.floor(10000000 + Math.random() * 89999999);
  return `559${random}`;
};

const findFakeWhatsapp = async (
  whatsappId: number,
  companyId: number
): Promise<Whatsapp> => {
  const whatsapp = await Whatsapp.findOne({
    where: { id: whatsappId, companyId }
  });
  if (!whatsapp) {
    throw new AppError("ERR_NO_WAPP_FOUND", 404);
  }
  if (whatsapp.provider !== "fake") {
    throw new AppError("ERR_WAPP_NOT_FAKE_PROVIDER");
  }
  return whatsapp;
};

export const listContacts = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { whatsappId } = req.params;

  await findFakeWhatsapp(Number(whatsappId), companyId);

  const contacts = await Contact.findAll({
    where: { whatsappId: Number(whatsappId), companyId, isFake: true },
    order: [["name", "ASC"]]
  });

  return res.status(200).json(contacts);
};

export const createContact = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { whatsappId } = req.params;
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

  await findFakeWhatsapp(Number(whatsappId), companyId);

  if (!name) {
    throw new AppError("ERR_SIMULATE_CONTACT_NAME_REQUIRED");
  }

  const contact = await CreateOrUpdateContactService({
    name,
    number: generateFakeContactNumber(),
    isGroup: false,
    companyId,
    whatsappId: Number(whatsappId),
    isFake: true
  });

  return res.status(200).json(contact);
};

export const deleteContact = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { whatsappId, contactId } = req.params;

  await findFakeWhatsapp(Number(whatsappId), companyId);

  const contact = await Contact.findOne({
    where: { id: Number(contactId), companyId, whatsappId: Number(whatsappId), isFake: true }
  });
  if (!contact) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  await DeleteContactService(String(contact.id), companyId);

  return res.status(200).json({ ok: true });
};

export const showContactTicket = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { whatsappId, contactId } = req.params;

  await findFakeWhatsapp(Number(whatsappId), companyId);

  const contact = await Contact.findOne({
    where: { id: Number(contactId), companyId, isFake: true }
  });
  if (!contact) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  const ticket = await Ticket.findOne({
    where: {
      contactId: contact.id,
      companyId,
      whatsappId: Number(whatsappId)
    },
    order: [["updatedAt", "DESC"]]
  });

  return res.status(200).json({ ticket });
};

export const sendMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { whatsappId } = req.params;
  const { contactId, contactName, body } = req.body;

  await SimulateIncomingMessageService({
    whatsappId: Number(whatsappId),
    companyId,
    contactId: contactId ? Number(contactId) : undefined,
    contactName,
    body
  });

  return res.status(200).json({ ok: true });
};

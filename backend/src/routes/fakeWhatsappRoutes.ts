import { Router } from "express";
import isAuth from "../middleware/isAuth";
import * as FakeWhatsAppController from "../controllers/FakeWhatsAppController";

const fakeWhatsappRoutes = Router();

fakeWhatsappRoutes.get(
  "/fake-whatsapp/:whatsappId/contacts",
  isAuth,
  FakeWhatsAppController.listContacts
);

fakeWhatsappRoutes.post(
  "/fake-whatsapp/:whatsappId/contacts",
  isAuth,
  FakeWhatsAppController.createContact
);

fakeWhatsappRoutes.delete(
  "/fake-whatsapp/:whatsappId/contacts/:contactId",
  isAuth,
  FakeWhatsAppController.deleteContact
);

fakeWhatsappRoutes.get(
  "/fake-whatsapp/:whatsappId/contacts/:contactId/ticket",
  isAuth,
  FakeWhatsAppController.showContactTicket
);

fakeWhatsappRoutes.post(
  "/fake-whatsapp/:whatsappId/messages",
  isAuth,
  FakeWhatsAppController.sendMessage
);

export default fakeWhatsappRoutes;

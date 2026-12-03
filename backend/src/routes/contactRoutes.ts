import express from "express";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";

import * as ContactController from "../controllers/ContactController";
import * as ImportPhoneContactsController from "../controllers/ImportPhoneContactsController";
import routes from "./contactListRoutes";
import uploadConfig from "../config/upload";
import multer from "multer";

const contactRoutes = express.Router();

const upload = multer(uploadConfig);

contactRoutes.post(
  "/contacts/import",
  isAuth,
  ImportPhoneContactsController.store
);

routes.post(
  "/contacts/upload",
  isAuth,
  upload.array("file"),
  ContactController.upload
);

contactRoutes.get("/contacts", isAuth, ContactController.index);

contactRoutes.get("/contacts/list", isAuth, ContactController.list);

contactRoutes.get("/contacts/:contactId", isAuth, ContactController.show);

contactRoutes.post("/contacts", isAuth, ContactController.store);

contactRoutes.put("/contacts/:contactId", isAuth, ContactController.update);

// Quanto será apagado junto (atendimentos, mensagens, agendamentos) —
// mostrado no aviso antes de excluir.
contactRoutes.post("/contacts/delete-impact", isAuth, isAdmin, ContactController.deleteImpact);
contactRoutes.delete("/contacts", isAuth, isAdmin, ContactController.removeAll);

contactRoutes.delete("/contacts/:contactId", isAuth, isAdmin, ContactController.remove);

contactRoutes.get("/contact", isAuth, ContactController.getContactVcard);



export default contactRoutes;

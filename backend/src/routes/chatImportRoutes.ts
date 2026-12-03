import os from "os";
import path from "path";
import { Router } from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import isActiveCompany from "../middleware/isActiveCompany";
import { UploadError } from "../helpers/UploadSecurity";
import * as ChatImportController from "../controllers/ChatImportController";

// Upload próprio: o arquivo exportado (com mídias) passa fácil dos 25 MB do
// upload geral. Vai para a pasta temporária e é apagado ao final. 100 MB fica
// abaixo do client_max_body_size do nginx de produção (110m).
const upload = multer({
  dest: path.join(os.tmpdir(), "hacto-chat-import"),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (/\.(zip|txt)$/i.test(file.originalname)) return cb(null, true);
    return cb(new UploadError("ERR_IMPORT_INVALID_FILE", 400));
  }
});

const chatImportRoutes = Router();

chatImportRoutes.post(
  "/tickets/:ticketId/import-chat/preview",
  isAuth,
  isActiveCompany,
  upload.single("file"),
  ChatImportController.preview
);

chatImportRoutes.post(
  "/tickets/:ticketId/import-chat",
  isAuth,
  isActiveCompany,
  upload.single("file"),
  ChatImportController.store
);

export default chatImportRoutes;

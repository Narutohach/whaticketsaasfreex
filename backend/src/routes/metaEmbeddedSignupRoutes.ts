import { Router } from "express";
import isAuth from "../middleware/isAuth";
import isAdmin from "../middleware/isAdmin";
import * as MetaEmbeddedSignupController from "../controllers/MetaEmbeddedSignupController";

const metaEmbeddedSignupRoutes = Router();

metaEmbeddedSignupRoutes.get("/meta/embedded-signup/config", isAuth, MetaEmbeddedSignupController.config);
metaEmbeddedSignupRoutes.post(
  "/meta/embedded-signup/complete",
  isAuth,
  isAdmin,
  MetaEmbeddedSignupController.complete
);

export default metaEmbeddedSignupRoutes;

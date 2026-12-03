import { getIO } from "../libs/socket";
import Whatsapp from "../models/Whatsapp";
import serializeWhatsappForSocket from "./SerializeWhatsappForSocket";

/** Manda a conexão atualizada (com `health`) para o painel da empresa. */
const emitWhatsappHealth = (whatsapp: Whatsapp, companyId = whatsapp.companyId): void => {
  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsapp`, {
    action: "update",
    whatsapp: serializeWhatsappForSocket(whatsapp)
  });
};

export default emitWhatsappHealth;

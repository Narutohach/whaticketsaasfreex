import { Request, Response } from "express";
import { getIO } from "../libs/socket";
import Company from "../models/Company";
import { registerAudit } from "../helpers/RegisterAudit";
import serializeWhatsappForSocket from "../helpers/SerializeWhatsappForSocket";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import CompleteEmbeddedSignupService, {
  getEmbeddedSignupConfig
} from "../services/Channels/MetaEmbeddedSignupService";

/**
 * App ID e config_id do popup (públicos; sem eles o botão fica oculto) e os
 * dados da empresa logada, para pré-preencher as telas da Meta — o cliente
 * só confere e avança até o QR Code.
 */
export const config = async (req: Request, res: Response): Promise<Response> => {
  const base = getEmbeddedSignupConfig();
  if (!base.enabled) return res.status(200).json(base);

  const company = await Company.findByPk(req.user.companyId, { attributes: ["name", "email", "phone"] });
  const digits = String(company?.phone || "").replace(/\D/g, "");
  // Telefone da Meta vai sem o código do país; cadastro BR pode vir com ou sem o 55.
  const localPhone = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;

  return res.status(200).json({
    ...base,
    prefill: {
      name: company?.name || undefined,
      email: company?.email || undefined,
      phone: localPhone.length >= 10 ? { code: 55, number: localPhone } : undefined
    }
  });
};

export const complete = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { code, wabaId, phoneNumberId, name, redirectUri, popupRedirectUris } = req.body || {};

  const { whatsapp, created, coexistence, oldDefaultWhatsapp } = await CompleteEmbeddedSignupService({
    code: String(code || ""),
    companyId,
    wabaId: wabaId ? String(wabaId) : undefined,
    phoneNumberId: phoneNumberId ? String(phoneNumberId) : undefined,
    name: name ? String(name) : undefined,
    redirectUri: redirectUri ? String(redirectUri) : undefined,
    popupRedirectUris: Array.isArray(popupRedirectUris) ? popupRedirectUris.map(String) : []
  });

  // Registra a ponte da Cloud API e valida o número (status CONNECTED).
  await StartWhatsAppSession(whatsapp, companyId);
  await whatsapp.reload();

  const io = getIO();
  io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsapp`, {
    action: "update",
    whatsapp: serializeWhatsappForSocket(whatsapp)
  });
  if (oldDefaultWhatsapp) {
    io.to(`company-${companyId}-mainchannel`).emit(`company-${companyId}-whatsapp`, {
      action: "update",
      whatsapp: serializeWhatsappForSocket(oldDefaultWhatsapp)
    });
  }

  await registerAudit(req, {
    action: created ? "connection.create" : "connection.update",
    entity: "whatsapp",
    entityId: whatsapp.id,
    metadata: { name: whatsapp.name, provider: whatsapp.provider, via: "embedded_signup", coexistence }
  });

  return res.status(created ? 201 : 200).json({
    id: whatsapp.id,
    name: whatsapp.name,
    number: whatsapp.number,
    status: whatsapp.status,
    coexistence
  });
};

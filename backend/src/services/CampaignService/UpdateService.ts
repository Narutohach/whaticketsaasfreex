import AppError from "../../errors/AppError";
import Campaign from "../../models/Campaign";
import ContactList from "../../models/ContactList";
import Whatsapp from "../../models/Whatsapp";
import ValidateMetaCampaign from "./ValidateMetaCampaign";

interface Data {
  id: number | string;
  name: string;
  status: string;
  confirmation: boolean;
  scheduledAt: string;
  companyId: number;
  contactListId: number;
  message1?: string;
  message2?: string;
  message3?: string;
  message4?: string;
  message5?: string;
  confirmationMessage1?: string;
  confirmationMessage2?: string;
  confirmationMessage3?: string;
  confirmationMessage4?: string;
  confirmationMessage5?: string;
  fileListId: number;
  whatsappId?: number;
  templateName?: string;
  templateLanguage?: string;
  templateVariables?: unknown;
}

const UpdateService = async (data: Data): Promise<Campaign> => {
  const { id, companyId } = data;

  const record = await Campaign.findOne({
    where: { id, companyId }
  });

  if (!record) {
    throw new AppError("ERR_NO_CAMPAIGN_FOUND", 404);
  }

  if (["INATIVA", "PROGRAMADA", "CANCELADA"].indexOf(data.status) === -1) {
    throw new AppError(
      "Só é permitido alterar campanha Inativa e Programada",
      400
    );
  }

  if (
    data.scheduledAt != null &&
    data.scheduledAt != "" &&
    data.status === "INATIVA"
  ) {
    data.status = "PROGRAMADA";
  }

  const validated = await ValidateMetaCampaign({
    ...data,
    whatsappId: data.whatsappId ?? record.whatsappId,
    templateName: data.templateName ?? record.templateName,
    templateLanguage: data.templateLanguage ?? record.templateLanguage,
    confirmation: data.confirmation ?? record.confirmation
  });

  const { id: _id, ...updateData } = validated;

  await record.update({
    ...updateData,
    scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null
  });

  await record.reload({
    include: [
      { model: ContactList },
      { model: Whatsapp, attributes: ["id", "name"] }
    ]
  });

  return record;
};

export default UpdateService;

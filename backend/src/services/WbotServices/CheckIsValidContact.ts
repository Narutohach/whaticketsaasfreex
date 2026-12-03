import AppError from "../../errors/AppError";
import GetContactCheckWbot from "../../helpers/GetContactCheckWbot";
import { logger } from "../../utils/logger";

const CheckIsValidContact = async (
  number: string,
  companyId: number
): Promise<void> => {
  // Erros de "nenhuma conexão" (AppError) sobem como estão, para a mensagem
  // da tela apontar a causa real.
  const { wbot } = await GetContactCheckWbot(companyId);

  let isValidNumber: unknown;
  try {
    isValidNumber = await wbot.onWhatsApp(`${number}`);
  } catch (err: any) {
    logger.warn(
      `CheckIsValidContact: falha ao consultar número (company ${companyId}): ${err?.message}`
    );
    throw new AppError("ERR_WAPP_CHECK_CONTACT");
  }

  if (!isValidNumber) {
    throw new AppError("ERR_WAPP_INVALID_CONTACT");
  }
};

export default CheckIsValidContact;

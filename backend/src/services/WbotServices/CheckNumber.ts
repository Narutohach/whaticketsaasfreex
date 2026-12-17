import AppError from "../../errors/AppError";
import GetContactCheckWbot from "../../helpers/GetContactCheckWbot";
import { logger } from "../../utils/logger";

interface IOnWhatsapp {
  jid: string;
  exists: boolean;
}

const checker = async (number: string, wbot: any) => {
  const [validNumber] = await wbot.onWhatsApp(`${number}@s.whatsapp.net`);

  // Nao logar o jid/telefone do contato (LGPD); apenas o resultado da checagem
  logger.debug(`CheckNumber: exists=${!!validNumber?.exists}`);

  return validNumber;
};

const CheckContactNumber = async (
  number: string,
  companyId: number,
  whatsappId?: number
): Promise<IOnWhatsapp> => {
  const { wbot } = await GetContactCheckWbot(companyId, whatsappId);
  const isNumberExit = await checker(number, wbot);

  if (!isNumberExit?.exists) {
    throw new AppError("ERR_CHECK_NUMBER");
  }
  return isNumberExit;
};

export default CheckContactNumber;

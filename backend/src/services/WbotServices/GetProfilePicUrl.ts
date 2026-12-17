import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import { getWbot } from "../../libs/wbot";

const GetProfilePicUrl = async (
  number: string,
  companyId: number,
  whatsappId?: number
): Promise<string> => {
  const fallback = `${process.env.FRONTEND_URL}/nopicture.png`;

  let wbot;
  try {
    // Com conexão informada usa ela; sem, a padrão da empresa (como antes).
    wbot = whatsappId
      ? getWbot(whatsappId)
      : getWbot((await GetDefaultWhatsApp(companyId)).id);
  } catch (error) {
    if (!whatsappId) throw error;
    return fallback;
  }

  try {
    return await wbot.profilePictureUrl(`${number}@s.whatsapp.net`);
  } catch (error) {
    return fallback;
  }
};

export default GetProfilePicUrl;

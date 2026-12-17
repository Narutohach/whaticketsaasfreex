import { Op } from "sequelize";
import Whatsapp from "../models/Whatsapp";
import { getWbot, Session } from "../libs/wbot";
import GetDefaultWhatsApp from "./GetDefaultWhatsApp";

/**
 * Sessão usada para consultar/validar números e importar a agenda do
 * WhatsApp. A conexão padrão da empresa pode ser `fake` (simulador) ou
 * `meta_cloud`, que não conseguem consultar se um número existe nem têm
 * agenda sincronizada — então, para essas operações, damos preferência a uma
 * conexão Baileys real que esteja conectada e com a sessão carregada. Só cai
 * na conexão padrão quando não houver nenhuma Baileys disponível.
 */
const GetContactCheckWbot = async (
  companyId: number,
  preferredWhatsappId?: number
): Promise<{ whatsapp: Whatsapp; wbot: Session }> => {
  const isBaileys = (w: Whatsapp) => !w.provider || w.provider === "baileys";

  const tryGet = (w: Whatsapp): Session | null => {
    try {
      return getWbot(w.id);
    } catch {
      return null;
    }
  };

  // Quem envia por uma conexão específica (API por token de conexão ou
  // /api/v1) valida o número por ela mesma: numa empresa com várias conexões
  // de clientes diferentes, a padrão pode ser o número de outro cliente.
  if (preferredWhatsappId) {
    const preferred = await Whatsapp.findOne({
      where: { id: preferredWhatsappId, companyId }
    });
    if (preferred && isBaileys(preferred)) {
      const wbot = tryGet(preferred);
      if (wbot) return { whatsapp: preferred, wbot };
    }
  }

  const defaultWhatsapp = await GetDefaultWhatsApp(companyId);

  if (isBaileys(defaultWhatsapp)) {
    const wbot = tryGet(defaultWhatsapp);
    if (wbot) return { whatsapp: defaultWhatsapp, wbot };
  }

  const candidates = await Whatsapp.findAll({
    where: {
      companyId,
      status: "CONNECTED",
      id: { [Op.ne]: defaultWhatsapp.id },
      [Op.or]: [{ provider: "baileys" }, { provider: null }]
    },
    order: [["isDefault", "DESC"], ["id", "ASC"]]
  });

  for (const candidate of candidates) {
    const wbot = tryGet(candidate);
    if (wbot) return { whatsapp: candidate, wbot };
  }

  return { whatsapp: defaultWhatsapp, wbot: getWbot(defaultWhatsapp.id) };
};

export default GetContactCheckWbot;

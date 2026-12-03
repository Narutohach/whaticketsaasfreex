import Baileys from "../models/Baileys";

const digits = (jid?: string | null): string =>
  (jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");

/**
 * Mapa LID → telefone a partir da agenda sincronizada do celular (tabela
 * Baileys). Cada contato da agenda pode trazer `lid` e `jid` (telefone) — é a
 * única fonte do telefone de quem nunca respondeu (mensagem enviada por nós
 * não traz o telefone do destinatário).
 */
export const lidPhoneMapFromAgenda = async (
  whatsappId: number
): Promise<Map<string, string>> => {
  const map = new Map<string, string>();
  const row = await Baileys.findOne({ where: { whatsappId } });
  if (!row?.contacts) return map;

  let contacts: any[] = [];
  try {
    contacts = JSON.parse(row.contacts);
  } catch {
    return map;
  }

  (Array.isArray(contacts) ? contacts : []).forEach(c => {
    const ids = [c?.id, c?.lid, c?.jid].filter(Boolean) as string[];
    const lid = ids.find(i => i.endsWith("@lid"));
    const phone = ids.find(i => i.endsWith("@s.whatsapp.net"));
    if (lid && phone) map.set(digits(lid), digits(phone));
  });
  return map;
};

/** Telefone de um LID pela agenda da conexão, se existir. */
export const phoneForLid = async (
  whatsappId: number | null | undefined,
  lid: string
): Promise<string | null> => {
  if (!whatsappId || !lid) return null;
  const map = await lidPhoneMapFromAgenda(whatsappId);
  return map.get(lid) || null;
};

/** Nome que é só um código (LID/telefone em dígitos) — não é nome de gente. */
export const isPlaceholderName = (name?: string | null): boolean =>
  !name || /^\+?\d[\d\s-]*$/.test(name.trim());

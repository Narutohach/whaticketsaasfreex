/**
 * Conexões (números) que o usuário pode usar para iniciar conversa e enviar:
 * admin, todas; os demais perfis, só as ligadas a alguma fila do usuário.
 * Mesma regra do backend (helpers/WhatsappAccess.ts), que é quem garante.
 */
export const canUseWhatsapp = (whatsapp, user) => {
  if (!whatsapp) return false;
  if (user?.profile === "admin") return true;
  const myQueueIds = (user?.queues || []).map((q) => q.id);
  return (whatsapp.queues || []).some((q) => myQueueIds.includes(q.id));
};

export const filterAllowedWhatsapps = (whatsapps, user) =>
  user?.profile === "admin"
    ? whatsapps || []
    : (whatsapps || []).filter((w) => canUseWhatsapp(w, user));

export default filterAllowedWhatsapps;

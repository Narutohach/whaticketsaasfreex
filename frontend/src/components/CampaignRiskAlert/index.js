import React, { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";

import api from "../../services/api";

/**
 * Aviso no formulário de campanha: quantos contatos da lista nunca mandaram
 * mensagem para a empresa (disparo para quem não conhece o número é o que
 * mais gera denúncia/bloqueio) e, no WhatsApp Web, quais proteções de ritmo
 * o HactoWhats aplica automaticamente.
 */
const CampaignRiskAlert = ({ contactListId, whatsappId }) => {
  const [risk, setRisk] = useState(null);

  useEffect(() => {
    if (!contactListId) {
      setRisk(null);
      return undefined;
    }
    let active = true;
    api
      .get("/campaigns/contact-risk", { params: { contactListId, whatsappId: whatsappId || undefined } })
      .then(({ data }) => active && setRisk(data))
      .catch(() => active && setRisk(null));
    return () => {
      active = false;
    };
  }, [contactListId, whatsappId]);

  if (!risk || !risk.total) return null;

  const share = risk.neverTalked / risk.total;
  const severity = !risk.unofficial ? "info" : share >= 0.5 ? "error" : share > 0 ? "warning" : "success";

  return (
    <Alert severity={severity} style={{ marginTop: 8 }}>
      <AlertTitle>
        {risk.neverTalked === 0
          ? "Todos os contatos já conversaram com você"
          : `${risk.neverTalked} de ${risk.total} contatos nunca mandaram mensagem para a empresa`}
      </AlertTitle>
      {risk.neverTalked > 0 && (
        <div>
          Mensagens para quem não conhece o número são as que mais geram denúncias e bloqueios
          {risk.unofficial ? " — e no WhatsApp Web podem derrubar o número" : " e baixam a qualidade do número na Meta"}.
          Prefira enviar para quem já falou com você ou pediu para receber.
        </div>
      )}
      {risk.unofficial && risk.protections && (
        <div style={{ marginTop: 6 }}>
          Proteções automáticas desta conexão (WhatsApp Web): intervalo mínimo de{" "}
          {risk.protections.minIntervalSeconds}s com variação aleatória entre envios e até{" "}
          {risk.protections.defaultDailyLimit} mensagens por dia (o excedente continua no dia seguinte), salvo
          limite diferente nas configurações de campanha.
        </div>
      )}
    </Alert>
  );
};

export default CampaignRiskAlert;

import React, { useEffect, useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import CircularProgress from "@mui/material/CircularProgress";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import api from "../../services/api";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Confirmação de exclusão de contato(s). Excluir um contato apaga em cascata
 * todos os atendimentos, mensagens e agendamentos dele — o aviso mostra
 * quanto será perdido e, havendo conversa, exige marcar a confirmação.
 */
const ContactDeleteDialog = ({ open, contactIds = [], label, onClose, onConfirm }) => {
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !contactIds.length) return;
    let cancelled = false;
    setAgreed(false);
    setImpact(null);
    setLoading(true);
    api
      .post("/contacts/delete-impact", { contactIds })
      .then(({ data }) => !cancelled && setImpact(data))
      .catch(() => !cancelled && setImpact(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, contactIds.join(",")]);

  const hasHistory = !impact || impact.tickets > 0 || impact.schedules > 0;
  const count = contactIds.length;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onClose={deleting ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <WarningAmberIcon style={{ color: "#f59e0b" }} />
        {count === 1 ? `Excluir ${label || "contato"}?` : `Excluir ${count} contatos?`}
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 16 }}>
            <CircularProgress size={28} />
          </div>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>
                Todas as conversas {count === 1 ? "deste contato" : "destes contatos"} serão
                excluídas permanentemente.
              </strong>
            </p>
            {impact && (
              <ul style={{ paddingLeft: 20, margin: "8px 0" }}>
                <li>{plural(impact.tickets, "atendimento", "atendimentos")}</li>
                <li>{plural(impact.messages, "mensagem (com anexos)", "mensagens (com anexos)")}</li>
                <li>{plural(impact.schedules, "agendamento", "agendamentos")}</li>
              </ul>
            )}
            <p style={{ opacity: 0.8, fontSize: 13 }}>
              Esta ação não pode ser desfeita: o histórico não poderá ser recuperado.
            </p>
            {hasHistory && (
              <FormControlLabel
                control={<Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />}
                label="Entendo que as conversas serão apagadas"
              />
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={deleting}>
          Cancelar
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={handleConfirm}
          disabled={loading || deleting || (hasHistory && !agreed)}
        >
          {deleting ? "Excluindo..." : "Excluir"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ContactDeleteDialog;

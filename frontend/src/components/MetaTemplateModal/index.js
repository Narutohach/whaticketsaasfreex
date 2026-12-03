import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ButtonWithSpinner from "../ButtonWithSpinner";
import MetaTemplatePicker from "../MetaTemplatePicker";

const EMPTY = { templateName: "", language: "", variables: [] };

const MetaTemplateModal = ({ open, onClose, ticketId, whatsappId, onSent }) => {
  const [value, setValue] = useState(EMPTY);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) setValue(EMPTY);
  }, [open]);

  const missingVariable = value.variables.some((v) => !v || !v.trim());
  const canSend = !!value.templateName && !missingVariable && !sending;

  const handleSend = async () => {
    setSending(true);
    try {
      await api.post(`/messages/${ticketId}/template`, {
        templateName: value.templateName,
        language: value.language,
        components: value.variables.length
          ? [{ type: "body", parameters: value.variables.map((text) => ({ type: "text", text })) }]
          : []
      });
      toast.success("Template enviado");
      if (onSent) onSent();
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Enviar template (API oficial)</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
          Fora da janela de 24h desde a última mensagem do cliente, a Meta só entrega templates
          aprovados. Quando o cliente responder, a conversa livre é liberada de novo.
        </Typography>
        <MetaTemplatePicker
          whatsappId={whatsappId}
          templateName={value.templateName}
          language={value.language}
          variables={value.variables}
          onChange={setValue}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sending}>
          Cancelar
        </Button>
        <ButtonWithSpinner
          variant="contained"
          color="primary"
          loading={sending}
          disabled={!canSend}
          onClick={handleSend}
        >
          Enviar
        </ButtonWithSpinner>
      </DialogActions>
    </Dialog>
  );
};

MetaTemplateModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  ticketId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  whatsappId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  onSent: PropTypes.func
};

export default MetaTemplateModal;

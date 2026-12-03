import React, { useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography,
} from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";

/**
 * Importa para o atendimento uma conversa exportada pelo WhatsApp do celular
 * ("Exportar conversa" → arquivo .zip com mídias, ou .txt sem mídias).
 * Passo 1: escolhe o arquivo (o servidor lê e mostra os nomes encontrados).
 * Passo 2: escolhe qual nome é a empresa (vira mensagem enviada) e importa.
 */
const fmt = (d) =>
  d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

const ImportChatModal = ({ open, onClose, ticket }) => {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setOwner("");
    setBusy(false);
  };

  const handleClose = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const handleFile = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    setFile(chosen);
    setPreview(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", chosen);
      const { data } = await api.post(`/tickets/${ticket.id}/import-chat/preview`, form);
      setPreview(data);
      // Sugestão: com dois nomes, a empresa é o que não é o contato.
      const contactName = (ticket.contact?.name || "").trim().toLowerCase();
      const guess =
        data.authors.length === 2
          ? data.authors.find((a) => a.name.trim().toLowerCase() !== contactName)
          : null;
      setOwner(guess ? guess.name : "");
    } catch (err) {
      setFile(null);
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!file || !owner) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("ownerAuthor", owner);
      const { data } = await api.post(`/tickets/${ticket.id}/import-chat`, form);
      toast.success(
        data.imported
          ? `${data.imported} mensagens importadas${data.media ? ` (${data.media} com mídia)` : ""}.`
          : "Nada novo: essas mensagens já estavam no atendimento."
      );
      window.dispatchEvent(new CustomEvent("ticket-messages-reload", { detail: ticket.id }));
      reset();
      onClose();
    } catch (err) {
      toastError(err);
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>Importar conversa do WhatsApp</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 1.5 }}>
          No celular, abra a conversa → ⋮ (ou o nome do contato no iPhone) → <b>Mais</b> →{" "}
          <b>Exportar conversa</b> → <b>Anexar mídia</b>. Envie o arquivo para o computador e escolha-o
          aqui (.zip com mídias, ou .txt só com texto, até 100 MB).
        </Typography>

        <Button
          component="label"
          variant="outlined"
          startIcon={busy && !preview ? <CircularProgress size={16} /> : <UploadFileIcon />}
          disabled={busy}
        >
          {file ? file.name : "Escolher arquivo"}
          <input hidden type="file" accept=".zip,.txt" onChange={handleFile} />
        </Button>

        {preview && (
          <Box sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 1.5 }}>
              {preview.total} mensagens, de {fmt(preview.from)} a {fmt(preview.to)}.
            </Alert>
            <Typography variant="subtitle2">Qual destes nomes é a empresa (mensagens enviadas)?</Typography>
            <RadioGroup value={owner} onChange={(e) => setOwner(e.target.value)}>
              {preview.authors.map((a) => (
                <FormControlLabel
                  key={a.name}
                  value={a.name}
                  control={<Radio size="small" />}
                  label={`${a.name} (${a.count})`}
                />
              ))}
            </RadioGroup>
            <Typography variant="caption" color="text.secondary">
              As mensagens entram no histórico com a data original, sem disparar bot, boas-vindas ou
              avaliação. Importar o mesmo arquivo de novo não duplica.
            </Typography>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={handleImport} disabled={!preview || !owner || busy}>
          {busy && preview ? <CircularProgress size={18} color="inherit" /> : "Importar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ImportChatModal;

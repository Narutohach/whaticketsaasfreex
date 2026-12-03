import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";

import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";

import api from "../../services/api";
import toastError from "../../errors/toastError";

/**
 * Associa o ramal SIP do PABX desta empresa a um usuário/atendente.
 * O domínio e o WebSocket da central são configurados uma vez em
 * Configurações > PABX/VOIP; aqui é só o ramal individual de cada pessoa.
 */
const PabxExtensionModal = ({ open, onClose, user }) => {
  const [sipExtension, setSipExtension] = useState("");
  const [sipPassword, setSipPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSipExtension(user?.sipExtension || "");
      setSipPassword("");
    }
  }, [open, user]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put(`/pabx/users/${user.id}/extension`, {
        sipExtension,
        sipPassword: sipPassword || undefined
      });
      toast.success("Ramal SIP atualizado com sucesso.");
      onClose();
    } catch (err) {
      toastError(err);
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Ramal SIP — {user?.name}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" style={{ marginBottom: 12, opacity: 0.8 }}>
          Use o username de autenticação completo cadastrado na central do
          cliente (ex.: "132_8059"), não só o número do ramal.
        </Typography>
        <TextField
          fullWidth
          margin="dense"
          label="Username SIP (ramal)"
          variant="outlined"
          value={sipExtension}
          onChange={e => setSipExtension(e.target.value)}
        />
        <TextField
          fullWidth
          margin="dense"
          label="Senha SIP"
          type="password"
          variant="outlined"
          placeholder={user?.sipExtension ? "Deixe em branco para manter a atual" : ""}
          value={sipPassword}
          onChange={e => setSipPassword(e.target.value)}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={saving} onClick={handleSave}>
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PabxExtensionModal;

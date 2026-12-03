import React, { useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Box from "@mui/material/Box";
import Portal from "@mui/material/Portal";
import PhoneInTalkIcon from "@mui/icons-material/PhoneInTalk";
import CloseIcon from "@mui/icons-material/Close";

import { SocketContext } from "../../context/Socket/SocketContext";

/**
 * "Screen pop" de chamada telefônica. O backend (PabxWebhookController)
 * recebe os eventos do PABX e emite `pabxCall` para a sala `user-<id>` do
 * atendente dono do ramal — até aqui ninguém escutava esse evento, então o
 * aviso nunca aparecia (nem na web, nem no desktop com aparelho físico).
 */
const EVENT_LABEL = {
  ringing: "Chamada recebendo",
  answered: "Em ligação",
  hangup: "Chamada encerrada"
};

const HANGUP_DISMISS_MS = 8000;

const PabxCallPopup = () => {
  const socketManager = useContext(SocketContext);
  const history = useHistory();
  const [call, setCall] = useState(null);

  useEffect(() => {
    const companyId = localStorage.getItem("companyId");
    const socket = socketManager.getSocket(companyId);

    const onCall = (data) => {
      if (!data || !data.event) return;
      setCall((current) => {
        // Hangup de outra chamada não deve apagar a que está tocando agora.
        if (data.event === "hangup" && current?.callId && data.callId && current.callId !== data.callId) {
          return current;
        }
        return { ...data, receivedAt: Date.now() };
      });
    };

    socket.on("pabxCall", onCall);
    return () => {
      socket.off("pabxCall", onCall);
    };
  }, [socketManager]);

  useEffect(() => {
    if (call?.event !== "hangup") return undefined;
    const timer = setTimeout(() => setCall(null), HANGUP_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [call]);

  if (!call) return null;

  const who = call.contact?.name || call.callerNumber || "Número desconhecido";
  const number = call.contact?.number || call.callerNumber;
  const openTicket = () => {
    if (call.ticket?.uuid) {
      history.push(`/tickets/${call.ticket.uuid}`);
    } else if (call.contact?.id) {
      history.push("/contacts");
    }
  };

  // Portal: o layout tem ancestral com transform, o que faria o
  // position: fixed ancorar nele (o aviso aparecia fora da tela).
  return (
    <Portal>
    <Paper
      elevation={8}
      role="alert"
      aria-live="assertive"
      sx={{
        position: "fixed",
        right: 16,
        bottom: 16,
        zIndex: 2000,
        width: "min(340px, calc(100vw - 32px))",
        p: 2,
        borderRadius: 3,
        borderLeft: (theme) =>
          `4px solid ${call.event === "hangup" ? theme.palette.grey[500] : theme.palette.success.main}`
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5 }}>
        <PhoneInTalkIcon color={call.event === "hangup" ? "disabled" : "success"} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="textSecondary">
            {EVENT_LABEL[call.event] || call.event} · ramal {call.ramal}
          </Typography>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap title={who}>
            {who}
          </Typography>
          {number && number !== who && (
            <Typography variant="body2" color="textSecondary" noWrap>
              {number}
            </Typography>
          )}
          {!call.contact && (
            <Typography variant="body2" color="textSecondary">
              Contato não cadastrado
            </Typography>
          )}
        </Box>
        <IconButton size="small" aria-label="Fechar aviso de chamada" onClick={() => setCall(null)}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      {(call.ticket?.uuid || call.contact?.id) && (
        <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
          <Button size="small" variant="contained" color="primary" onClick={openTicket}>
            {call.ticket?.uuid ? "Abrir ticket" : "Ver contatos"}
          </Button>
        </Box>
      )}
    </Paper>
    </Portal>
  );
};

export default PabxCallPopup;

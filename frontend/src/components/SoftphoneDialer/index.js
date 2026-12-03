import React, { useContext, useEffect, useMemo, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";

import IconButton from "@mui/material/IconButton";
import Badge from "@mui/material/Badge";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import Grid from "@mui/material/Grid";
import PhoneIcon from "@mui/icons-material/Phone";
import CallEndIcon from "@mui/icons-material/CallEnd";

import { AuthContext } from "../../context/Auth/AuthContext";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { getDesktopSip } from "../../utils/desktop";

const extractCaller = session => {
  const events = session?.Events || [];
  const data = events.length ? events[0]?.Data || {} : {};
  const raw =
    data.peerUri || data.peeruri || data.peer || data.from || data.uri || data.contact || "";
  const match = String(raw).match(/sip:([^@;>]+)/i);
  return (match?.[1] || String(raw)).replace(/\D/g, "");
};

const describeFailure = details => {
  if (typeof details === "string") return details;
  return details?.reason || details?.message || details?.statusText || "Falha no registro SIP.";
};

const SoftphoneDialer = () => {
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const desktopSip = useMemo(() => getDesktopSip(), []);

  const [sipConfig, setSipConfig] = useState(null);
  const [registerState, setRegisterState] = useState("idle");
  const [failureReason, setFailureReason] = useState("");
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCall, setActiveCall] = useState(null);
  const [dialerOpen, setDialerOpen] = useState(false);
  const [dialNumber, setDialNumber] = useState("");

  useEffect(() => {
    if (!desktopSip || !user?.id) return undefined;
    let mounted = true;

    const resolveCaller = async (number, session) => {
      let resolution = { contact: null, ticket: null };
      if (number) {
        try {
          const { data } = await api.get("/pabx/resolve-caller", { params: { number } });
          resolution = data;
        } catch {
          // A chamada deve continuar tocando mesmo se a busca do CRM falhar.
        }
      }
      if (mounted) setIncomingCall({ session, number, ...resolution });
    };

    const unsubscribe = desktopSip.onEvent(event => {
      if (!mounted || !event) return;

      if (event.type === "registering") setRegisterState("connecting");
      if (event.type === "registered") {
        setFailureReason("");
        setRegisterState("registered");
      }
      if (event.type === "registration-failed" || event.type === "engine-exited") {
        setFailureReason(describeFailure(event.details));
        setRegisterState("failed");
      }
      if (event.type === "audio-error") {
        toast.error("Falha no dispositivo de áudio do computador.");
      }
      if (event.type === "incoming") {
        setDialerOpen(false);
        resolveCaller(extractCaller(event.session), event.session);
      }
      if (["outgoing", "progress", "ringing", "answered", "connected"].includes(event.type)) {
        setActiveCall(current => ({
          ...(current || {}),
          session: event.session,
          phase: event.type
        }));
      }
      if (event.type === "ended") {
        setIncomingCall(current =>
          current?.session?.callId === event.session?.callId ? null : current
        );
        setActiveCall(current =>
          current?.session?.callId === event.session?.callId ? null : current
        );
      }
    });

    const configure = async () => {
      try {
        setRegisterState("connecting");
        const { data } = await api.get("/pabx/my-credentials");
        if (!mounted) return;
        setSipConfig(data);

        const result = await desktopSip.configure({
          username: data.sipExtension,
          authUsername: data.sipExtension,
          password: data.sipPassword,
          domain: data.sipDomain,
          port: data.sipPort
        });
        if (!mounted) return;
        if (result?.ok) {
          setFailureReason("");
          setRegisterState("registered");
        } else {
          setFailureReason(result?.error || "Não foi possível registrar o ramal.");
          setRegisterState("failed");
        }
      } catch (error) {
        if (error?.response?.status === 404) {
          if (mounted) setRegisterState("not-configured");
          return;
        }
        if (mounted) {
          setFailureReason("Não foi possível carregar a configuração do ramal.");
          setRegisterState("failed");
        }
        toastError(error);
      }
    };

    configure();
    return () => {
      mounted = false;
      unsubscribe?.();
      desktopSip.shutdown?.();
    };
  }, [desktopSip, user?.id]);

  const dialTarget = dialNumber.trim().replace(/[^\d*#+]/g, "");

  const handleCall = async () => {
    if (!dialTarget || registerState !== "registered") return;
    const result = await desktopSip.call(dialTarget);
    if (!result?.ok) {
      toast.error(result?.error || "Não foi possível iniciar a chamada.");
      return;
    }
    setActiveCall({ session: result.session, destination: dialTarget, phase: "outgoing" });
    setDialerOpen(false);
  };

  const answer = async () => {
    const result = await desktopSip.answer(incomingCall?.session?.callId);
    if (!result?.ok) {
      toast.error(result?.error || "Não foi possível atender.");
      return;
    }
    setActiveCall({
      session: incomingCall.session,
      destination: incomingCall.number,
      phase: "answered"
    });
    setIncomingCall(null);
  };

  const hangup = async callId => {
    const result = await desktopSip.hangup(callId);
    if (!result?.ok) toast.error(result?.error || "Não foi possível encerrar a chamada.");
  };

  const openTicket = () => {
    if (incomingCall?.ticket?.uuid) history.push(`/tickets/${incomingCall.ticket.uuid}`);
  };

  if (!desktopSip || registerState === "not-configured") return null;

  const tooltip = registerState === "registered"
    ? `Ramal ${sipConfig?.sipExtension} conectado por SIP/UDP`
    : registerState === "connecting"
      ? "Conectando ao PABX..."
      : failureReason || "Ramal indisponível";

  return (
    <>
      <Tooltip title={tooltip} arrow>
        <div>
          <IconButton
            color="inherit"
            disabled={registerState !== "registered"}
            onClick={() => setDialerOpen(true)}
          >
            <Badge
              overlap="rectangular"
              color={registerState === "registered" ? "success" : "error"}
              variant="dot"
            >
              <PhoneIcon />
            </Badge>
          </IconButton>
        </div>
      </Tooltip>

      <Dialog open={dialerOpen} onClose={() => setDialerOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Nova chamada</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Número ou ramal"
            value={dialNumber}
            onChange={event => setDialNumber(event.target.value)}
            onKeyDown={event => event.key === "Enter" && handleCall()}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialerOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={handleCall} disabled={!dialTarget}>Ligar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!incomingCall} onClose={() => hangup(incomingCall?.session?.callId)}>
        <DialogTitle>Chamada recebida</DialogTitle>
        <DialogContent>
          <Typography variant="h6">
            {incomingCall?.contact?.name || incomingCall?.number || "Número desconhecido"}
          </Typography>
          {incomingCall?.contact?.name && (
            <Typography variant="body2">{incomingCall.number}</Typography>
          )}
        </DialogContent>
        <DialogActions>
          {incomingCall?.ticket && <Button onClick={openTicket}>Abrir atendimento</Button>}
          <Button
            startIcon={<CallEndIcon />}
            color="error"
            onClick={() => hangup(incomingCall?.session?.callId)}
          >
            Recusar
          </Button>
          <Button startIcon={<PhoneIcon />} color="success" variant="contained" onClick={answer}>
            Atender
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!activeCall} onClose={() => hangup(activeCall?.session?.callId)} maxWidth="xs" fullWidth>
        <DialogTitle>{activeCall?.phase === "connected" ? "Em chamada" : "Chamando..."}</DialogTitle>
        <DialogContent>
          <Typography>{activeCall?.destination || "Chamada SIP"}</Typography>
          <Grid container spacing={1} style={{ marginTop: 12 }}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map(digit => (
              <Grid size={4} key={digit}>
                <Button
                  fullWidth
                  variant="outlined"
                  onClick={() => desktopSip.sendDtmf(activeCall?.session?.callId, digit)}
                >
                  {digit}
                </Button>
              </Grid>
            ))}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button
            startIcon={<CallEndIcon />}
            color="error"
            variant="contained"
            onClick={() => hangup(activeCall?.session?.callId)}
          >
            Encerrar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default SoftphoneDialer;

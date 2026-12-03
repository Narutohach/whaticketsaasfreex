import React, { useContext, useEffect, useRef, useState } from "react";
import { useHistory } from "react-router-dom/cjs/react-router-dom.min";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Select,
  TextField,
  Typography
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import SendIcon from "@mui/icons-material/Send";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import ScienceOutlinedIcon from "@mui/icons-material/ScienceOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";

import { makeStyles } from "../../styles/makeStyles";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import ConfirmationModal from "../../components/ConfirmationModal";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { SocketContext } from "../../context/Socket/SocketContext";

const useStyles = makeStyles((theme) => {
  const isDark = theme.palette.mode === "dark";
  return {
    mainPaper: {
      flex: 1,
      display: "flex",
      overflow: "hidden"
    },
    sidebar: {
      width: 280,
      minWidth: 280,
      borderRight: `1px solid ${isDark ? "#2a3441" : "#e2e8f0"}`,
      display: "flex",
      flexDirection: "column",
      padding: theme.spacing(2)
    },
    chatArea: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      minWidth: 0
    },
    messages: {
      flex: 1,
      overflowY: "auto",
      padding: theme.spacing(2),
      display: "flex",
      flexDirection: "column",
      gap: theme.spacing(1),
      ...theme.scrollbarStyles
    },
    bubbleRow: {
      display: "flex"
    },
    bubbleFromMe: {
      justifyContent: "flex-end"
    },
    bubbleFromContact: {
      justifyContent: "flex-start"
    },
    bubble: {
      maxWidth: "70%",
      padding: theme.spacing(1, 1.5),
      borderRadius: 12,
      fontSize: "0.9rem",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word"
    },
    bubbleMe: {
      backgroundColor: isDark ? "rgba(16, 185, 129, 0.25)" : "#dcf8c6"
    },
    bubbleContact: {
      backgroundColor: isDark ? "#2a3441" : "#f1f5f9"
    },
    inputRow: {
      display: "flex",
      gap: theme.spacing(1),
      padding: theme.spacing(2),
      borderTop: `1px solid ${isDark ? "#2a3441" : "#e2e8f0"}`
    },
    emptyState: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      color: isDark ? "#64748b" : "#94a3b8",
      gap: theme.spacing(1)
    }
  };
});

// Nó "Lista de opções" do Flow Builder guarda as opções soltas no
// dataJson da mensagem persistida (ver extractChoiceOptions em
// backend/src/libs/wbot.ts) — não faz parte do formato real do WhatsApp,
// então só o Simulador (e o próprio bot) sabe interpretar isso.
const getChoiceOptions = (message) => {
  if (!message?.dataJson) return null;
  try {
    const parsed = JSON.parse(message.dataJson);
    const options = parsed?.message?.__choiceOptions;
    return Array.isArray(options) && options.length > 0 ? options : null;
  } catch {
    return null;
  }
};

const Simulator = () => {
  const classes = useStyles();
  const history = useHistory();
  const { whatsApps } = useContext(WhatsAppsContext);
  const socketManager = useContext(SocketContext);

  const fakeWhatsapps = (whatsApps || []).filter((w) => w.provider === "fake");

  const [selectedWhatsappId, setSelectedWhatsappId] = useState("");
  const [contacts, setContacts] = useState([]);
  const [selectedContact, setSelectedContact] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [newContactOpen, setNewContactOpen] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [confirmDeleteContact, setConfirmDeleteContact] = useState(null);
  const [confirmDeleteConnection, setConfirmDeleteConnection] = useState(false);
  const messagesEndRef = useRef(null);

  const selectedWhatsapp = fakeWhatsapps.find((w) => w.id === selectedWhatsappId);

  useEffect(() => {
    if (!selectedWhatsappId && fakeWhatsapps.length > 0) {
      setSelectedWhatsappId(fakeWhatsapps[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whatsApps]);

  const fetchContacts = async (whatsappId) => {
    try {
      const { data } = await api.get(`/fake-whatsapp/${whatsappId}/contacts`);
      setContacts(data);
    } catch (err) {
      toastError(err);
    }
  };

  useEffect(() => {
    setSelectedContact(null);
    setTicket(null);
    setMessages([]);
    if (selectedWhatsappId) {
      fetchContacts(selectedWhatsappId);
    } else {
      setContacts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWhatsappId]);

  const fetchTicketAndMessages = async (contact) => {
    if (!contact) return;
    try {
      const { data } = await api.get(
        `/fake-whatsapp/${selectedWhatsappId}/contacts/${contact.id}/ticket`
      );
      setTicket(data.ticket);
      if (data.ticket) {
        const messagesResp = await api.get(`/messages/${data.ticket.id}`);
        setMessages(messagesResp.data.messages || []);
      } else {
        setMessages([]);
      }
    } catch (err) {
      toastError(err);
    }
  };

  useEffect(() => {
    fetchTicketAndMessages(selectedContact);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedContact]);

  useEffect(() => {
    if (!ticket) return;
    const companyId = localStorage.getItem("companyId");
    const socket = socketManager.getSocket(companyId);

    socket.on("ready", () => socket.emit("joinChatBox", `${ticket.id}`));

    socket.on(`company-${companyId}-appMessage`, (data) => {
      if (data.message.ticketId !== ticket.id) return;
      if (data.action === "create") {
        setMessages((prev) => [...prev, data.message]);
      }
      if (data.action === "update") {
        setMessages((prev) =>
          prev.map((m) => (m.id === data.message.id ? data.message : m))
        );
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [ticket, socketManager]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleCreateContact = async () => {
    if (!newContactName.trim()) return;
    try {
      const { data } = await api.post(`/fake-whatsapp/${selectedWhatsappId}/contacts`, {
        name: newContactName.trim()
      });
      setNewContactName("");
      setNewContactOpen(false);
      await fetchContacts(selectedWhatsappId);
      setSelectedContact(data);
    } catch (err) {
      toastError(err);
    }
  };

  const handleSendBody = async (body) => {
    if (!body.trim() || !selectedContact || sending) return;
    setSending(true);
    try {
      await api.post(`/fake-whatsapp/${selectedWhatsappId}/messages`, {
        contactId: selectedContact.id,
        body: body.trim()
      });
      setNewMessage("");
      await fetchTicketAndMessages(selectedContact);
    } catch (err) {
      toastError(err);
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => handleSendBody(newMessage);

  // Clicar numa opção manda o mesmo id que um clique real de botão/lista no
  // WhatsApp produziria (buttonsResponseMessage.selectedButtonId /
  // listResponseMessage...selectedRowId) — o motor de fluxo casa a resposta
  // por id, por número (1, 2, 3...) ou pelo texto do rótulo.
  const handleChoiceClick = (option) => handleSendBody(option.id);

  const handleKeyPress = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const lastMessage = messages[messages.length - 1];
  const pendingChoiceOptions =
    lastMessage?.fromMe ? getChoiceOptions(lastMessage) : null;

  const handleDeleteContact = async () => {
    if (!confirmDeleteContact) return;
    try {
      await api.delete(
        `/fake-whatsapp/${selectedWhatsappId}/contacts/${confirmDeleteContact.id}`
      );
      toast.success("Contato de teste excluído.");
      if (selectedContact?.id === confirmDeleteContact.id) {
        setSelectedContact(null);
      }
      await fetchContacts(selectedWhatsappId);
    } catch (err) {
      toastError(err);
    } finally {
      setConfirmDeleteContact(null);
    }
  };

  const handleDeleteConnection = async () => {
    if (!selectedWhatsapp) return;
    try {
      await api.delete(`/whatsapp/${selectedWhatsapp.id}`);
      toast.success("Número de teste excluído.");
      setSelectedWhatsappId("");
    } catch (err) {
      toastError(err);
    } finally {
      setConfirmDeleteConnection(false);
    }
  };

  if (fakeWhatsapps.length === 0) {
    return (
      <MainContainer>
        <MainHeader>
          <Title>Simulador</Title>
        </MainHeader>
        <Box className={classes.emptyState}>
          <ScienceOutlinedIcon style={{ fontSize: 48 }} />
          <Typography variant="body1">
            Nenhum número de teste configurado ainda.
          </Typography>
          <Typography variant="body2">
            Crie uma conexão com o provedor "Número de Teste (simulação interna)" em Conexões.
          </Typography>
        </Box>
      </MainContainer>
    );
  }

  return (
    <MainContainer>
      <ConfirmationModal
        title={confirmDeleteContact && `Excluir "${confirmDeleteContact.name}"?`}
        open={Boolean(confirmDeleteContact)}
        onClose={() => setConfirmDeleteContact(null)}
        onConfirm={handleDeleteContact}
      >
        O contato de teste e seu histórico de conversa somem daqui. O ticket associado
        não é apagado, só deixa de ter um contato de teste vinculado.
      </ConfirmationModal>

      <ConfirmationModal
        title={selectedWhatsapp && `Excluir a conexão de teste "${selectedWhatsapp.name}"?`}
        open={confirmDeleteConnection}
        onClose={() => setConfirmDeleteConnection(false)}
        onConfirm={handleDeleteConnection}
      >
        Isso remove o número de teste inteiro (e encerra os tickets abertos ligados a
        ele), incluindo todos os contatos de teste criados nele. Não pode ser desfeito.
      </ConfirmationModal>

      <Dialog open={newContactOpen} onClose={() => setNewContactOpen(false)}>
        <DialogTitle>Novo contato de teste</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Nome do contato"
            variant="outlined"
            value={newContactName}
            onChange={(e) => setNewContactName(e.target.value)}
            onKeyPress={(e) => e.key === "Enter" && handleCreateContact()}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNewContactOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={handleCreateContact}>
            Criar
          </Button>
        </DialogActions>
      </Dialog>

      <MainHeader>
        <Title>Simulador</Title>
      </MainHeader>

      <Box className={classes.mainPaper}>
        <Box className={classes.sidebar}>
          <Box display="flex" gap={1} mb={2}>
            <Select
              fullWidth
              size="small"
              value={selectedWhatsappId}
              onChange={(e) => setSelectedWhatsappId(e.target.value)}
            >
              {fakeWhatsapps.map((w) => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                </MenuItem>
              ))}
            </Select>
            <IconButton
              size="small"
              title="Excluir esta conexão de teste"
              onClick={() => setConfirmDeleteConnection(true)}
              disabled={!selectedWhatsapp}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Box>

          <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
            <Typography variant="subtitle2">Contatos de teste</Typography>
            <IconButton size="small" onClick={() => setNewContactOpen(true)}>
              <AddIcon fontSize="small" />
            </IconButton>
          </Box>

          <List style={{ overflowY: "auto", flex: 1 }}>
            {contacts.map((contact) => (
              <ListItemButton
                key={contact.id}
                selected={selectedContact?.id === contact.id}
                onClick={() => setSelectedContact(contact)}
              >
                <ListItemText primary={contact.name} secondary={contact.number} />
                <IconButton
                  size="small"
                  title="Excluir contato de teste"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDeleteContact(contact);
                  }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </ListItemButton>
            ))}
            {contacts.length === 0 && (
              <Typography variant="body2" color="textSecondary" style={{ padding: 8 }}>
                Nenhum contato de teste ainda.
              </Typography>
            )}
          </List>
        </Box>

        <Box className={classes.chatArea}>
          {!selectedContact ? (
            <Box className={classes.emptyState}>
              <Typography variant="body2">
                Selecione ou crie um contato de teste para começar a conversar.
              </Typography>
            </Box>
          ) : (
            <>
              <Box display="flex" alignItems="center" justifyContent="space-between" p={2} borderBottom="1px solid rgba(128,128,128,0.2)">
                <Typography variant="subtitle1">{selectedContact.name}</Typography>
                {ticket && (
                  <Chip
                    size="small"
                    icon={<OpenInNewIcon fontSize="small" />}
                    label="Abrir ticket completo"
                    onClick={() => history.push(`/tickets/${ticket.uuid}`)}
                    clickable
                  />
                )}
              </Box>

              <Box className={classes.messages}>
                {messages.map((message) => (
                  <Box
                    key={message.id}
                    className={`${classes.bubbleRow} ${
                      message.fromMe ? classes.bubbleFromMe : classes.bubbleFromContact
                    }`}
                  >
                    <Box
                      className={`${classes.bubble} ${
                        message.fromMe ? classes.bubbleMe : classes.bubbleContact
                      }`}
                    >
                      {message.body}
                    </Box>
                  </Box>
                ))}
                <div ref={messagesEndRef} />
              </Box>

              {pendingChoiceOptions && (
                <Box display="flex" flexWrap="wrap" gap={1} px={2} pb={1}>
                  {pendingChoiceOptions.map((option) => (
                    <Button
                      key={option.id}
                      size="small"
                      variant="outlined"
                      disabled={sending}
                      onClick={() => handleChoiceClick(option)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </Box>
              )}

              <Box className={classes.inputRow}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Digite como se fosse o cliente..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyPress={handleKeyPress}
                  disabled={sending}
                />
                <IconButton color="primary" onClick={handleSend} disabled={sending}>
                  {sending ? <CircularProgress size={20} /> : <SendIcon />}
                </IconButton>
              </Box>
            </>
          )}
        </Box>
      </Box>
    </MainContainer>
  );
};

export default Simulator;

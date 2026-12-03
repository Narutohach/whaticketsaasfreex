import React, { useContext, useEffect, useRef, useState } from "react";

import clsx from "clsx";
import { format, isSameDay, parseISO } from "date-fns";
import { useHistory, useParams } from "react-router-dom";
import Avatar from "@mui/material/Avatar";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemAvatar from "@mui/material/ListItemAvatar";
import ListItemSecondaryAction from "@mui/material/ListItemSecondaryAction";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import { blue, green, grey } from "@mui/material/colors";
import { makeStyles } from "../../styles/makeStyles";
import FaceIcon from "@mui/icons-material/Face";
import { i18n } from "../../translate/i18n";

import { Chip, Tooltip } from "@mui/material";
import { v4 as uuidv4 } from "uuid";
import { AuthContext } from "../../context/Auth/AuthContext";
import { TicketsContext } from "../../context/Tickets/TicketsContext";
import toastError from "../../errors/toastError";
import api from "../../services/api";
import ButtonWithSpinner from "../ButtonWithSpinner";
import MarkdownWrapper from "../MarkdownWrapper";

import AndroidIcon from "@mui/icons-material/Android";
import VisibilityIcon from "@mui/icons-material/Visibility";
import ContactTag from "../ContactTag";
import TicketMessagesDialog from "../TicketMessagesDialog";
import TransferTicketModalCustom from "../TransferTicketModalCustom";
import { getInitials } from "../../helpers/getInitials";
import { generateColor } from "../../helpers/colorGenerator";

const useStyles = makeStyles((theme) => ({
  ticket: {
    position: "relative",
    display: "flex",
    alignItems: "flex-start",
    borderRadius: 12,
    margin: "6px 8px",
    padding: "12px 12px 10px 14px !important",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(30, 41, 59, 0.45)" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.08)"}`,
    transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
    "&:hover": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(30, 41, 59, 0.8)" : "#f8fafc",
      borderColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.3)" : "rgba(16, 185, 129, 0.4)",
      transform: "translateY(-1px)",
      boxShadow: theme.palette.mode === "dark"
        ? "0 4px 12px rgba(0, 0, 0, 0.25)"
        : "0 4px 12px rgba(15, 23, 42, 0.06)",
    },
    "&.Mui-selected": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.12)" : "rgba(16, 185, 129, 0.08)",
      borderColor: "#10b981",
      "&:hover": {
        backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.16)" : "rgba(16, 185, 129, 0.12)",
      },
    },
  },

  pendingTicket: {
    cursor: "unset",
  },

  ticketQueueColor: {
    flex: "none",
    width: "4px",
    height: "calc(100% - 16px)",
    position: "absolute",
    top: "8px",
    left: "4px",
    borderRadius: "4px",
  },

  avatarContainer: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    marginRight: 12,
    minWidth: 44,
    marginTop: 2,
  },

  contentWrapper: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },

  headerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minWidth: 0,
  },

  nameAndMeta: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
    flex: 1,
  },

  contactName: {
    fontWeight: 600,
    fontSize: "0.9rem",
    color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },

  interactionPill: {
    display: "inline-flex",
    alignItems: "center",
    padding: "1px 6px",
    borderRadius: 6,
    fontSize: "0.68rem",
    fontWeight: 600,
    whiteSpace: "nowrap",
    flexShrink: 0,
  },

  headerRight: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },

  spyIcon: {
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    cursor: "pointer",
    fontSize: "1.05rem",
    transition: "color 0.15s ease",
    "&:hover": {
      color: "#10b981",
    },
  },

  lastMessageTime: {
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    fontSize: "0.72rem",
    fontWeight: 500,
    whiteSpace: "nowrap",
  },

  messageRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minWidth: 0,
  },

  contactLastMessage: {
    fontSize: "0.82rem",
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    flex: 1,
    minWidth: 0,
  },

  unreadBadge: {
    backgroundColor: "#10b981",
    color: "#ffffff",
    fontSize: "0.7rem",
    fontWeight: 700,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    padding: "0 6px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 6px rgba(16, 185, 129, 0.35)",
    flexShrink: 0,
  },

  footerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },

  tagsCluster: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
    minWidth: 0,
    flex: 1,
  },

  connectionTag: {
    display: "inline-flex",
    alignItems: "center",
    background: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.14)" : "rgba(16, 185, 129, 0.1)",
    color: theme.palette.mode === "dark" ? "#34d399" : "#059669",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(52, 211, 153, 0.25)" : "rgba(16, 185, 129, 0.2)"}`,
    padding: "1px 6px",
    fontWeight: 600,
    borderRadius: 6,
    fontSize: "0.66rem",
    letterSpacing: "0.02em",
    whiteSpace: "nowrap",
    lineHeight: 1.4,
  },

  userTag: {
    display: "inline-flex",
    alignItems: "center",
    background: theme.palette.mode === "dark" ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.06)",
    color: theme.palette.mode === "dark" ? "#cbd5e1" : "#334155",
    padding: "1px 6px",
    fontWeight: 600,
    borderRadius: 6,
    fontSize: "0.66rem",
    letterSpacing: "0.02em",
    whiteSpace: "nowrap",
    lineHeight: 1.4,
  },

  queuePill: {
    display: "inline-flex",
    alignItems: "center",
    padding: "1px 6px",
    fontWeight: 600,
    borderRadius: 6,
    fontSize: "0.66rem",
    letterSpacing: "0.02em",
    whiteSpace: "nowrap",
    lineHeight: 1.4,
    color: "#ffffff",
  },

  actionButtonsWrapper: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    marginLeft: "auto",
  },

  ticketActionButtonAccept: {
    backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.18) !important" : "rgba(16, 185, 129, 0.12) !important",
    color: theme.palette.mode === "dark" ? "#34d399 !important" : "#059669 !important",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(52, 211, 153, 0.35)" : "rgba(16, 185, 129, 0.3)"} !important`,
    borderRadius: "7px !important",
    fontSize: "0.7rem !important",
    fontWeight: "600 !important",
    padding: "2px 8px !important",
    minHeight: "22px !important",
    minWidth: "auto !important",
    textTransform: "none !important",
    boxShadow: "none !important",
    "&:hover": {
      backgroundColor: "#10b981 !important",
      color: "#ffffff !important",
    },
  },
  ticketActionButtonClose: {
    backgroundColor: theme.palette.mode === "dark" ? "rgba(239, 68, 68, 0.15) !important" : "rgba(239, 68, 68, 0.1) !important",
    color: theme.palette.mode === "dark" ? "#f87171 !important" : "#dc2626 !important",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(248, 113, 113, 0.3)" : "rgba(239, 68, 68, 0.25)"} !important`,
    borderRadius: "7px !important",
    fontSize: "0.7rem !important",
    fontWeight: "600 !important",
    padding: "2px 8px !important",
    minHeight: "22px !important",
    minWidth: "auto !important",
    textTransform: "none !important",
    boxShadow: "none !important",
    "&:hover": {
      backgroundColor: "#ef4444 !important",
      color: "#ffffff !important",
    },
  },
  ticketActionButtonTransfer: {
    backgroundColor: theme.palette.mode === "dark" ? "rgba(56, 189, 248, 0.14) !important" : "rgba(22, 119, 255, 0.08) !important",
    color: theme.palette.mode === "dark" ? "#38bdf8 !important" : "#0284c7 !important",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(56, 189, 248, 0.3)" : "rgba(22, 119, 255, 0.25)"} !important`,
    borderRadius: "7px !important",
    fontSize: "0.7rem !important",
    fontWeight: "600 !important",
    padding: "2px 8px !important",
    minHeight: "22px !important",
    minWidth: "auto !important",
    textTransform: "none !important",
    boxShadow: "none !important",
    "&:hover": {
      backgroundColor: "#0284c7 !important",
      color: "#ffffff !important",
    },
  },
  ticketActionButtonReopen: {
    backgroundColor: theme.palette.mode === "dark" ? "rgba(245, 158, 11, 0.16) !important" : "rgba(245, 158, 11, 0.1) !important",
    color: theme.palette.mode === "dark" ? "#fbbf24 !important" : "#d97706 !important",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(251, 191, 36, 0.3)" : "rgba(245, 158, 11, 0.25)"} !important`,
    borderRadius: "7px !important",
    fontSize: "0.7rem !important",
    fontWeight: "600 !important",
    padding: "2px 8px !important",
    minHeight: "22px !important",
    minWidth: "auto !important",
    textTransform: "none !important",
    boxShadow: "none !important",
    "&:hover": {
      backgroundColor: "#f59e0b !important",
      color: "#ffffff !important",
    },
  },

  presence: {
    color: "#10b981",
    fontWeight: 600,
  },
}));
  {/*INSERIDO O dentro do const handleChangeTab*/}
  const TicketListItemCustom = ({ ticket }) => {
  const classes = useStyles();
  const history = useHistory();
  const [loading, setLoading] = useState(false);
  const [ticketUser, setTicketUser] = useState(null);
  const [ticketQueueName, setTicketQueueName] = useState(null);
  const [ticketQueueColor, setTicketQueueColor] = useState(null);
  const [tag, setTag] = useState([]);
  const [whatsAppName, setWhatsAppName] = useState(null);
  const [lastInteractionLabel, setLastInteractionLabel] = useState('');
  const [openTicketMessageDialog, setOpenTicketMessageDialog] = useState(false);
  const { ticketId } = useParams();
  const isMounted = useRef(true);
  const { setCurrentTicket } = useContext(TicketsContext);
  const { user } = useContext(AuthContext);
  const [verpreview, setverpreview] = useState(false);
  const { profile } = user;
  const [transferTicketModalOpen, setTransferTicketModalOpen] = useState(false);
  const presenceMessage = { composing: "Digitando...", recording: "Gravando..." };
  
  useEffect(() => {
    if (ticket.userId && ticket.user) {
      setTicketUser(ticket.user?.name?.toUpperCase());
    }
    setTicketQueueName(ticket.queue?.name?.toUpperCase());
    setTicketQueueColor(ticket.queue?.color);

    if (ticket.whatsappId && ticket.whatsapp) {
      setWhatsAppName(ticket.whatsapp.name?.toUpperCase());
    }

    setTag(ticket?.tags);

    return () => {
      isMounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  {/*CÓDIGO NOVO SAUDAÇÃO*/}
  const handleCloseTicket = async (id) => {
    setTag(ticket?.tags);
    setLoading(true);
    try {
      await api.put(`/tickets/${id}`, {
        status: "closed",
        userId: user?.id,
        queueId: ticket?.queue?.id,
        useIntegration: false,
        promptId: null,
        integrationId: null
      });
    } catch (err) {
      setLoading(false);
      toastError(err);
    }
    if (isMounted.current) {
      setLoading(false);
    }
    history.push(`/tickets/`);
  };

  useEffect(() => {
    let timeoutId;

    const renderLastInteractionLabel = () => {
      let labelColor = "";
      let labelBg = "";
      let labelText = "";

      if (!ticket.lastMessage) return { labelText, labelColor, labelBg };

      const lastInteractionDate = parseISO(ticket.updatedAt);
      const currentDate = new Date();
      const timeDifference = currentDate - lastInteractionDate;
      const hoursDifference = Math.floor(timeDifference / (1000 * 60 * 60));
      const minutesDifference = Math.floor(timeDifference / (1000 * 60));

      if (minutesDifference >= 3 && minutesDifference <= 10) {
        labelText = `${minutesDifference}m`;
        labelColor = "#10b981";
        labelBg = "rgba(16, 185, 129, 0.14)";
      } else if (minutesDifference >= 30 && minutesDifference < 60) {
        labelText = `${minutesDifference}m`;
        labelColor = "#f59e0b";
        labelBg = "rgba(245, 158, 11, 0.15)";
      } else if (minutesDifference >= 60 && hoursDifference < 24) {
        labelText = `${hoursDifference}h`;
        labelColor = "#f87171";
        labelBg = "rgba(239, 68, 68, 0.14)";
      } else if (hoursDifference >= 24) {
        labelText = `${Math.floor(hoursDifference / 24)}d`;
        labelColor = "#f87171";
        labelBg = "rgba(239, 68, 68, 0.14)";
      }

      return { labelText, labelColor, labelBg };
    };

    const updateLastInteractionLabel = () => {
      const { labelText, labelColor, labelBg } = renderLastInteractionLabel();
      setLastInteractionLabel(
        labelText ? (
          <span
            className={classes.interactionPill}
            style={{ color: labelColor, backgroundColor: labelBg }}
          >
            {labelText}
          </span>
        ) : null
      );
      timeoutId = setTimeout(updateLastInteractionLabel, 30 * 1000);
    };

    updateLastInteractionLabel();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [ticket, classes.interactionPill]);

  const handleReopenTicket = async (id) => {
    setLoading(true);
    try {
      await api.put(`/tickets/${id}`, {
        status: "open",
        userId: user?.id,
        queueId: ticket?.queue?.id
      });
    } catch (err) {
      setLoading(false);
      toastError(err);
    }
    if (isMounted.current) {
      setLoading(false);
    }
    history.push(`/tickets/${ticket.uuid}`);
  };

    const handleAcepptTicket = async (id) => {
        setLoading(true);
        try {
            await api.put(`/tickets/${id}`, {
                status: "open",
                userId: user?.id,
            });
            
            let settingIndex;

            try {
                const { data } = await api.get("/settings/");
                
                settingIndex = data.filter((s) => s.key === "sendGreetingAccepted");
                
            } catch (err) {
                toastError(err);
                   
            }
            
            if (settingIndex[0].value === "enabled" && !ticket.isGroup) {
                handleSendMessage(ticket.id);
                
            }

        } catch (err) {
            setLoading(false);
            
            toastError(err);
        }
        if (isMounted.current) {
            setLoading(false);
        }

        // handleChangeTab(null, "tickets");
        // handleChangeTab(null, "open");
        history.push(`/tickets/${ticket.uuid}`);
    };
	
	    const handleSendMessage = async (id) => {
        
        const msg = `{{ms}} *{{name}}*, meu nome é *${user?.name}* e agora vou prosseguir com seu atendimento!`;
        const message = {
            read: 1,
            fromMe: true,
            mediaUrl: "",
            body: `*Mensagem Automática:*\n${msg.trim()}`,
        };
        try {
            await api.post(`/messages/${id}`, message);
        } catch (err) {
            toastError(err);
            
        }
    };
	{/*CÓDIGO NOVO SAUDAÇÃO*/}

  const handleSelectTicket = (ticket) => {
    const code = uuidv4();
    const { id, uuid } = ticket;
    setCurrentTicket({ id, uuid, code });
  };


  const renderTicketInfo = () => {
    return (
      <>
        {ticket.chatbot && (
          <Tooltip title="Chatbot">
            <AndroidIcon
              fontSize="small"
              style={{ color: "#10b981", fontSize: "1rem" }}
            />
          </Tooltip>
        )}
      </>
    );
  };

  const handleOpenTransferModal = () => {
    setTransferTicketModalOpen(true);
  }

  const handleCloseTransferTicketModal = () => {
    if (isMounted.current) {
      setTransferTicketModalOpen(false);
    }
  };

  return (
    <React.Fragment key={ticket.id}>
      <TransferTicketModalCustom
        modalOpen={transferTicketModalOpen}
        onClose={handleCloseTransferTicketModal}
        ticketid={ticket.id}
      />

      <TicketMessagesDialog
        open={openTicketMessageDialog}
        handleClose={() => setOpenTicketMessageDialog(false)}
        ticketId={ticket.id}
      />

      <ListItemButton
        dense
        onClick={() => {
          if (ticket.status === "pending") return;
          handleSelectTicket(ticket);
        }}
        selected={Boolean(ticketId && +ticketId === ticket.id)}
        className={clsx(classes.ticket, {
          [classes.pendingTicket]: ticket.status === "pending",
        })}
      >
        <Tooltip arrow placement="right" title={ticket.queue?.name?.toUpperCase() || "SEM FILA"}>
          <span
            style={{ backgroundColor: ticket.queue?.color || "#64748b" }}
            className={classes.ticketQueueColor}
          />
        </Tooltip>

        <ListItemAvatar className={classes.avatarContainer}>
          <Avatar
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              fontSize: "0.95rem",
              fontWeight: 700,
              backgroundColor: generateColor(ticket?.contact?.number),
            }}
            src={ticket?.contact?.profilePicUrl}
          >
            {getInitials(ticket?.contact?.name || "")}
          </Avatar>
        </ListItemAvatar>

        <div className={classes.contentWrapper}>
          {/* Linha 1: Nome, tempo de inatividade, espiar e horário */}
          <div className={classes.headerRow}>
            <div className={classes.nameAndMeta}>
              <span className={classes.contactName}>{ticket.contact.name}</span>
              {lastInteractionLabel}
              {renderTicketInfo()}
            </div>

            <div className={classes.headerRight}>
              {(profile === "admin" || profile === "supervisor") && (
                <Tooltip title="Espiar Conversa">
                  <VisibilityIcon
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenTicketMessageDialog(true);
                    }}
                    className={classes.spyIcon}
                  />
                </Tooltip>
              )}
              {ticket.lastMessage && (
                <span className={classes.lastMessageTime}>
                  {isSameDay(parseISO(ticket.updatedAt), new Date())
                    ? format(parseISO(ticket.updatedAt), "HH:mm")
                    : format(parseISO(ticket.updatedAt), "dd/MM/yyyy")}
                </span>
              )}
            </div>
          </div>

          {/* Linha 2: Última mensagem e contador de não lidas */}
          <div className={classes.messageRow}>
            <Typography
              className={classes.contactLastMessage}
              noWrap
              component="div"
              variant="body2"
            >
              {["composing", "recording"].includes(ticket?.presence) ? (
                <span className={classes.presence}>
                  {presenceMessage[ticket.presence]}
                </span>
              ) : (
                <>
                  {ticket.lastMessage?.includes("data:image/png;base64") ? (
                    <MarkdownWrapper>Localização</MarkdownWrapper>
                  ) : (
                    <MarkdownWrapper>{ticket.lastMessage}</MarkdownWrapper>
                  )}
                </>
              )}
            </Typography>

            {ticket.unreadMessages > 0 && (
              <span className={classes.unreadBadge}>
                {ticket.unreadMessages}
              </span>
            )}
          </div>

          {/* Linha 3: Badges/Tags à esquerda e Ações à direita */}
          <div className={classes.footerRow}>
            <div className={classes.tagsCluster}>
              {ticket?.whatsapp?.name && (
                <span className={classes.connectionTag}>
                  {ticket?.whatsapp?.name?.toUpperCase()}
                </span>
              )}
              {ticketUser && (
                <span className={classes.userTag}>{ticketUser}</span>
              )}
              <span
                style={{
                  backgroundColor: ticket.queue?.color || "#475569",
                }}
                className={classes.queuePill}
              >
                {ticket.queue?.name?.toUpperCase() || "SEM FILA"}
              </span>
              {tag?.map((tagItem) => (
                <ContactTag
                  tag={tagItem}
                  key={`ticket-contact-tag-${ticket.id}-${tagItem.id}`}
                />
              ))}
            </div>

            <div className={classes.actionButtonsWrapper}>
              {(ticket.status === "pending" || ticket.status === "attending") && (
                <>
                  <ButtonWithSpinner
                    className={classes.ticketActionButtonAccept}
                    size="small"
                    loading={loading}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAcepptTicket(ticket.id);
                    }}
                  >
                    {i18n.t("ticketsList.buttons.accept")}
                  </ButtonWithSpinner>
                  <ButtonWithSpinner
                    className={classes.ticketActionButtonClose}
                    size="small"
                    loading={loading}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTicket(ticket.id);
                    }}
                  >
                    {i18n.t("ticketsList.buttons.closed")}
                  </ButtonWithSpinner>
                </>
              )}

              {ticket.status !== "closed" &&
                ticket.status !== "pending" &&
                ticket.status !== "attending" && (
                  <>
                    <ButtonWithSpinner
                      className={classes.ticketActionButtonTransfer}
                      size="small"
                      loading={loading}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenTransferModal();
                      }}
                    >
                      {i18n.t("ticketsList.buttons.transfer")}
                    </ButtonWithSpinner>
                    <ButtonWithSpinner
                      className={classes.ticketActionButtonClose}
                      size="small"
                      loading={loading}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCloseTicket(ticket.id);
                      }}
                    >
                      {i18n.t("ticketsList.buttons.closed")}
                    </ButtonWithSpinner>
                  </>
                )}

              {ticket.status === "closed" && (
                <ButtonWithSpinner
                  className={classes.ticketActionButtonReopen}
                  size="small"
                  loading={loading}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleReopenTicket(ticket.id);
                  }}
                >
                  {i18n.t("ticketsList.buttons.reopen")}
                </ButtonWithSpinner>
              )}
            </div>
          </div>
        </div>
      </ListItemButton>
    </React.Fragment>
  );
};

export default TicketListItemCustom;

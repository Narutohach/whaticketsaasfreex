import { IconButton, Tooltip } from "@mui/material";
import { makeStyles } from "../../../styles/makeStyles";
import React, { useState } from "react";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import ScheduleModal from "../../ScheduleModal";
import { useHistory } from "react-router-dom/cjs/react-router-dom.min";
import ContactNotesDialog from "../../ContactNotesDialog";

const useStyles = makeStyles(theme => ({
    container: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: 8,
        marginTop: 6,
        borderTop: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.06)"}`,
    },
    leftActions: {
        display: "flex",
        alignItems: "center",
        gap: 4,
    },
    actionBtn: {
        width: 30,
        height: 30,
        borderRadius: 8,
        color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
        backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.04)",
        transition: "all 0.15s ease",
        "&:hover": {
            color: "#10b981",
            backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.16)" : "rgba(16, 185, 129, 0.12)",
        },
    },
    chatPill: {
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "4px 10px",
        borderRadius: 8,
        fontSize: "0.73rem",
        fontWeight: 600,
        cursor: "pointer",
        border: `1px solid ${theme.palette.mode === "dark" ? "rgba(52, 211, 153, 0.3)" : "rgba(16, 185, 129, 0.25)"}`,
        backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.14)" : "rgba(16, 185, 129, 0.1)",
        color: theme.palette.mode === "dark" ? "#34d399" : "#059669",
        transition: "all 0.15s ease",
        "&:hover": {
            backgroundColor: "#10b981",
            color: "#ffffff",
        },
    },
}));

export default function FooterButtons({ticket}) {
    const classes = useStyles();
    const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
    const [contactNotesModal, setContactNotesModal] = useState(false)
    const history = useHistory();

    const handleOpenScheduleModal = () => {
        setScheduleModalOpen(true);
    };

    const handleOpenContactNotesModal = () => {
        setContactNotesModal(true)
    }

    const handleCloseContactNotesModal = () => {
        setContactNotesModal(false)
    }

    const handleCloseScheduleModal = () => {
        setScheduleModalOpen(false);
    };

    const handleSelectTicket = () => {
        history.push(`/tickets/${ticket.uuid}`);
    };

    return (
        <>
            <ContactNotesDialog modalOpen={contactNotesModal} onClose={handleCloseContactNotesModal} ticket={ticket} />
            <div className={classes.container}>
                <div className={classes.leftActions}>
                    <Tooltip title="Anotações">
                        <IconButton className={classes.actionBtn} onClick={handleOpenContactNotesModal} size="small">
                            <MenuBookIcon style={{ fontSize: 16 }} />
                        </IconButton>
                    </Tooltip>
                    <Tooltip title="Criar agendamento">
                        <IconButton className={classes.actionBtn} onClick={handleOpenScheduleModal} size="small">
                            <CalendarTodayIcon style={{ fontSize: 15 }} />
                        </IconButton>
                    </Tooltip>
                </div>
                <Tooltip title="Ir para conversa">
                    <div onClick={handleSelectTicket} className={classes.chatPill} role="button" tabIndex={0}>
                        <WhatsAppIcon style={{ fontSize: 15 }} />
                        <span>Abrir</span>
                    </div>
                </Tooltip>

                <ScheduleModal
                    open={scheduleModalOpen}
                    onClose={handleCloseScheduleModal}
                    aria-labelledby="form-dialog-title"
                    contactId={ticket.contact.id}
                />
            </div>
        </>
    )
}

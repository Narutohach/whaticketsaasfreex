import React from 'react';
import { IconButton, Tooltip } from "@mui/material";
import { Can } from "../../Can";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import { i18n } from "../../../translate/i18n";
import ConfirmationModal from "../../ConfirmationModal";
import { useState } from "react";
import api from "../../../services/api";
import toastError from '../../../errors/toastError';
import { toast } from "react-toastify";

export default function DeleteButton({userProfile, ticket, setTickets}) {

	const [confirmationOpen, setConfirmationOpen] = useState(false);

    const handleOpenConfirmationModal = e => {
		setConfirmationOpen(true);
		// handleClose();
	};

    const handleDeleteTicket = async () => {
		try {
			await api.delete(`/tickets/${ticket.id}`);
			setTickets(prevTickets => prevTickets.filter(item => item.id !== ticket.id ))
			toast.success("Ticket excluído com sucesso")
		} catch (err) {
			toastError(err);
		}
	};

    return (
        <>
        <Can
            role={userProfile}
            perform="ticket-options:deleteTicket"
            yes={() => (
				<Tooltip title="Excluir atendimento">
					<IconButton
						disableRipple
						edge="end"
						size="small"
						onClick={handleOpenConfirmationModal}
						sx={{
							color: (theme) => theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
							borderRadius: "8px",
							padding: "5px",
							transition: "all 0.15s ease",
							"&:hover": {
								color: "#ef4444",
								backgroundColor: "rgba(239, 68, 68, 0.12)",
							},
						}}
					>
						<DeleteOutlineIcon style={{ fontSize: 18 }} />
					</IconButton>
				</Tooltip>
            )}
        />
            <ConfirmationModal
				title={`${i18n.t("ticketOptionsMenu.confirmationModal.title")}${
					ticket.id
				} ${i18n.t("ticketOptionsMenu.confirmationModal.titleFrom")} ${
					ticket.contact.name
				}?`}
				open={confirmationOpen}
				onClose={setConfirmationOpen}
				onConfirm={handleDeleteTicket}
			>
				{i18n.t("ticketOptionsMenu.confirmationModal.message")}
			</ConfirmationModal>
        </>
    )
}

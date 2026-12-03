import { Avatar } from '@mui/material';
import { makeStyles } from "../../../styles/makeStyles";
import React from 'react';
import { getInitials } from "../../../helpers/getInitials";
import { generateColor } from "../../../helpers/colorGenerator";
import { formatPhone, formatContactNumber } from "../../../utils/formatPhone";

const useStyles = makeStyles(theme => ({
    container: {
        position: "relative",
        display: "flex",
        gap: "12px",
        alignItems: "center",
        width: "100%",
        minWidth: 0,
    },
    avatar: {
        width: 42,
        height: 42,
        borderRadius: 11,
        fontSize: "0.9rem",
        fontWeight: 700,
        flexShrink: 0,
    },
    titleAndSubtitleContainer: {
        display: "flex",
        flex: 1,
        minWidth: 0,
        flexDirection: "column",
        gap: "2px",
    },
    title: {
        fontSize: "0.9rem",
        fontWeight: 600,
        color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        overflow: "hidden",
    },
    subtitle: {
        fontSize: "0.78rem",
        fontWeight: 500,
        color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        overflow: "hidden",
    },
}));

const CardTitle = ({ticket, userProfile}) => {
    const classes = useStyles();

    return (
        <div className={classes.container}>
            <Avatar
                className={classes.avatar}
                style={{ backgroundColor: generateColor(ticket?.contact?.number) }}
                alt={ticket.contact.name}
                src={ticket.contact.profilePicUrl}
            >
                {getInitials(ticket?.contact?.name || "")}
            </Avatar>
            <div className={classes.titleAndSubtitleContainer}>
                <span className={classes.title}>
                    {ticket.contact.name}
                </span>
                <span className={classes.subtitle}>
                    {formatContactNumber(ticket.contact)}
                </span>
            </div>
        </div>
    )
}

export default CardTitle;

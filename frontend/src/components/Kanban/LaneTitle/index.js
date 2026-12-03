import React from 'react';
import { makeStyles } from "../../../styles/makeStyles";

const useStyles = makeStyles(theme => ({
    kanbanSquare: {
        width: "10px",
        height: "10px",
        borderRadius: "50%",
        flexShrink: 0,
    },
    container: {
        display: "flex",
        gap: "8px",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
    },
    leftGroup: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        minWidth: 0,
    },
    quantity: {
        fontSize: "0.75rem",
        fontWeight: 700,
        color: theme.palette.mode === "light" ? "#059669" : "#34d399",
        backgroundColor: theme.palette.mode === "light" ? "rgba(16, 185, 129, 0.12)" : "rgba(16, 185, 129, 0.16)",
        border: `1px solid ${theme.palette.mode === "light" ? "rgba(16, 185, 129, 0.25)" : "rgba(52, 211, 153, 0.25)"}`,
        padding: "1px 8px",
        borderRadius: "999px",
        lineHeight: 1.4,
    },
    title: {
        color: theme.palette.mode === "light" ? "#0f172a" : "#f8fafc",
        fontWeight: 700,
        fontSize: "0.9rem",
        letterSpacing: "0.01em",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
}));

const LaneTitle = ({squareColor, firstLane, children, quantity}) => {
    const classes = useStyles();

    return (
        <div className={classes.container}>
            <div className={classes.leftGroup}>
                <div
                    className={classes.kanbanSquare}
                    style={{ backgroundColor: firstLane ? "#10b981" : (squareColor || "#64748b") }}
                />
                <span className={classes.title}>{children}</span>
            </div>
            <div className={classes.quantity}>{quantity}</div>
        </div>
    )
}

export default LaneTitle;

import { makeStyles } from "../../styles/makeStyles";
import React from "react";

const useStyles = makeStyles(theme => ({
    tag: {
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 7px",
        borderRadius: "6px",
        fontSize: "0.68rem",
        fontWeight: 700,
        letterSpacing: "0.02em",
        color: "#FFF",
        whiteSpace: "nowrap",
        lineHeight: 1.3,
        boxShadow: "0 1px 2px rgba(0, 0, 0, 0.12)"
    }
}));

const ContactTag = ({ tag }) => {
    const classes = useStyles();

    return (
        <div className={classes.tag} style={{ backgroundColor: tag.color }}>
            {tag.name.toUpperCase()}
        </div>
    )
}

export default ContactTag;

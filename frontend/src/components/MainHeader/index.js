import React from "react";

import { makeStyles } from "../../styles/makeStyles";

const useStyles = makeStyles(theme => ({
	contactsHeader: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		padding: "4px 4px 16px 4px",
		flexWrap: "wrap",
		gap: theme.spacing(1.5),
	},
}));

const MainHeader = ({ children }) => {
	const classes = useStyles();

	return <div className={classes.contactsHeader}>{children}</div>;
};

export default MainHeader;

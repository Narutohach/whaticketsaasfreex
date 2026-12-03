import React from "react";
import Typography from "@mui/material/Typography";

export default function Title(props) {
	return (
		<Typography
			variant="h5"
			sx={{
				fontWeight: 700,
				fontSize: "1.35rem",
				letterSpacing: "-0.01em",
				color: (theme) => (theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a"),
				 m: 0,
			}}
		>
			{props.children}
		</Typography>
	);
}

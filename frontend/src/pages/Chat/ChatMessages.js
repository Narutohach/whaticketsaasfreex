import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Box,
  FormControl,
  IconButton,
  Input,
  InputAdornment,
  Paper,
  Typography,
} from "@mui/material";
import { makeStyles } from "../../styles/makeStyles";
import SendIcon from "@mui/icons-material/Send";

import { AuthContext } from "../../context/Auth/AuthContext";
import { useDate } from "../../hooks/useDate";
import api from "../../services/api";
import { green } from "@mui/material/colors";

const useStyles = makeStyles((theme) => ({
  mainContainer: {
    display: "flex",
    flexDirection: "column",
    position: "relative",
    flex: 1,
    overflow: "hidden",
    borderRadius: 0,
    height: "100%",
    backgroundColor: "transparent",
  },
  messageList: {
    position: "relative",
    overflowY: "auto",
    height: "100%",
    padding: "16px",
    ...theme.scrollbarStyles,
    backgroundColor: theme.palette.mode === "dark" ? "#0b1120" : "#f8fafc",
  },
  inputArea: {
    position: "relative",
    height: "auto",
    padding: "10px 14px",
    backgroundColor: theme.palette.mode === "dark" ? "#0f172a" : "#ffffff",
    borderTop: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
  },
  input: {
    padding: "8px 14px",
    borderRadius: 12,
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9",
    fontSize: "0.9rem",
    "&:before, &:after": {
      display: "none",
    },
  },
  buttonSend: {
    color: "#10b981",
    margin: theme.spacing(0.5),
  },
  boxLeft: {
    padding: "10px 14px 8px",
    margin: "8px 0",
    position: "relative",
    backgroundColor: theme.palette.mode === "dark" ? "#1e293b" : "#ffffff",
    color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
    maxWidth: "70%",
    width: "fit-content",
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
  },
  boxRight: {
    padding: "10px 14px 8px",
    margin: "8px 0 8px auto",
    position: "relative",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.2)" : "#10b981",
    color: theme.palette.mode === "dark" ? "#f8fafc" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(52, 211, 153, 0.35)" : "#059669"}`,
    textAlign: "right",
    maxWidth: "70%",
    width: "fit-content",
    borderRadius: 14,
    borderBottomRightRadius: 4,
  },
}));

export default function ChatMessages({
  chat,
  messages,
  handleSendMessage,
  handleLoadMore,
  scrollToBottomRef,
  pageInfo,
  loading,
}) {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { datetimeToClient } = useDate();
  const baseRef = useRef();

  const [contentMessage, setContentMessage] = useState("");

  const scrollToBottom = () => {
    if (baseRef.current) {
      baseRef.current.scrollIntoView({});
    }
  };

  const unreadMessages = (chat) => {
    if (chat !== undefined) {
      const currentUser = chat.users.find((u) => u.userId === user.id);
      return currentUser.unreads > 0;
    }
    return 0;
  };

  useEffect(() => {
    if (unreadMessages(chat) > 0) {
      try {
        api.post(`/chats/${chat.id}/read`, { userId: user.id });
      } catch (err) {}
    }
    scrollToBottomRef.current = scrollToBottom;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScroll = (e) => {
    const { scrollTop } = e.currentTarget;
    if (!pageInfo.hasMore || loading) return;
    if (scrollTop < 600) {
      handleLoadMore();
    }
  };

  return (
    <Paper className={classes.mainContainer}>
      <div onScroll={handleScroll} className={classes.messageList}>
        {Array.isArray(messages) &&
          messages.map((item, key) => {
            if (item.senderId === user.id) {
              return (
                <Box key={key} className={classes.boxRight}>
                  <Typography variant="subtitle2">
                    {item.sender.name}
                  </Typography>
                  {item.message}
                  <Typography variant="caption" display="block">
                    {datetimeToClient(item.createdAt)}
                  </Typography>
                </Box>
              );
            } else {
              return (
                <Box key={key} className={classes.boxLeft}>
                  <Typography variant="subtitle2">
                    {item.sender.name}
                  </Typography>
                  {item.message}
                  <Typography variant="caption" display="block">
                    {datetimeToClient(item.createdAt)}
                  </Typography>
                </Box>
              );
            }
          })}
        <div ref={baseRef}></div>
      </div>
      <div className={classes.inputArea}>
        <FormControl variant="outlined" fullWidth>
          <Input
            multiline
            value={contentMessage}
            onKeyUp={(e) => {
              if (e.key === "Enter" && contentMessage.trim() !== "") {
                handleSendMessage(contentMessage);
                setContentMessage("");
              }
            }}
            onChange={(e) => setContentMessage(e.target.value)}
            className={classes.input}
            endAdornment={
              <InputAdornment position="end">
                <IconButton
                  onClick={() => {
                    if (contentMessage.trim() !== "") {
                      handleSendMessage(contentMessage);
                      setContentMessage("");
                    }
                  }}
                  className={classes.buttonSend}
                >
                  <SendIcon />
                </IconButton>
              </InputAdornment>
            }
          />
        </FormControl>
      </div>
    </Paper>
  );
}

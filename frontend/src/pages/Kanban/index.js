import React, { useState, useEffect, useContext, useMemo } from "react";
import { makeStyles } from "../../styles/makeStyles";
import { useTheme } from "@mui/material/styles";
import { Box, Paper, Typography } from "@mui/material";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import { toast } from "react-toastify";
import LaneTitle from "../../components/Kanban/LaneTitle";
import CardTitle from "../../components/Kanban/CardTitle";
import DeleteButton from "../../components/Kanban/DeleteButton";
import FooterButtons from "../../components/Kanban/FooterButtons";
import "./responsive.css";

const useStyles = makeStyles(theme => ({
  root: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    padding: theme.spacing(2, 2.5),
    height: "calc(100vh - 48px)",
    overflow: "hidden",
  }
}));

const Kanban = () => {
  const classes = useStyles();
  const theme = useTheme();
  const { user } = useContext(AuthContext);
  const jsonString = user.queues.map(queue => queue.UserQueue.queueId);
  
  const [tags, setTags] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [draggedCard, setDraggedCard] = useState(null);
  const [dragOverLane, setDragOverLane] = useState(null);

  const fetchTags = async () => {
    try {
      const response = await api.get("/tags/kanban");
      const fetchedTags = response.data.lista || []; 
      setTags(fetchedTags);
    } catch (error) {
      console.log(error);
    }
  };

  const fetchTickets = async () => {
    try {
      const { data } = await api.get("/ticket/kanban", {
        params: {
          queueIds: JSON.stringify(jsonString),
          teste: true
        }
      });
      setTickets(data.tickets);
    } catch (err) {
      console.log(err);
      setTickets([]);
    }
  };

  useEffect(() => {
    fetchTags();
    fetchTickets();
  }, []);

  const lanes = useMemo(() => [
    {
      id: "0",
      title: "Em aberto",
      firstLane: true,
      cards: tickets.filter(ticket => ticket.tags.length === 0),
    },
    ...tags.map(tag => ({
      id: tag.id.toString(),
      title: tag.name,
      color: tag.color,
      cards: tickets.filter(ticket => ticket.tags.some(t => t.id === tag.id)),
    })),
  ], [tags, tickets]);

  const handleDragStart = (event, card, laneId) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", JSON.stringify({ cardId: card.id, laneId }));
    setDraggedCard({ cardId: card.id, laneId });
  };

  const handleDragEnd = () => {
    setDraggedCard(null);
    setDragOverLane(null);
  };

  const handleDrop = async (event, targetLaneId) => {
    event.preventDefault();
    const payload = event.dataTransfer.getData("text/plain");
    const source = payload ? JSON.parse(payload) : draggedCard;

    if (source && source.laneId !== targetLaneId) {
      await handleCardMove(source.laneId, targetLaneId, source.cardId);
    }

    handleDragEnd();
  };

  const handleCardMove = async (sourceLaneId, targetLaneId, cardId) => {
    try {
      await api.delete(`/ticket-tags/${cardId}`);
      if(targetLaneId !== "0") {
        await api.put(`/ticket-tags/${cardId}/${targetLaneId}`);
      }
      toast.success('Ticket movido com sucesso');
      
      fetchTickets();
      fetchTags();
    } catch (err) {
      console.log(err);
    }
  };

  return (
    <Box className={classes.root} sx={{ width: "100%" }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 2,
          flexShrink: 0,
        }}
      >
        <Box>
          <Typography
            variant="h5"
            sx={{
              fontWeight: 700,
              fontSize: "1.35rem",
              color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
              letterSpacing: "-0.01em",
            }}
          >
            Kanban
          </Typography>
          <Typography
            variant="body2"
            sx={{
              color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
              fontSize: "0.82rem",
            }}
          >
            Arraste os cards entre as colunas para organizar seus atendimentos
          </Typography>
        </Box>
      </Box>

      <Box
        component="section"
        aria-label="Quadro Kanban"
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 2,
          overflowX: "auto",
          overflowY: "hidden",
          flex: 1,
          pb: 1.5,
          fontFamily: "Inter, sans-serif",
          ...theme.scrollbarStyles,
        }}
      >
        {lanes.map(lane => (
          <Paper
            key={lane.id}
            component="section"
            elevation={0}
            onDragOver={event => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDragOverLane(lane.id);
            }}
            onDragLeave={() => setDragOverLane(null)}
            onDrop={event => handleDrop(event, lane.id)}
            sx={{
              display: "flex",
              flexDirection: "column",
              width: { xs: 290, sm: 320 },
              maxHeight: "100%",
              minHeight: 280,
              p: 1.5,
              gap: 1.25,
              flexShrink: 0,
              bgcolor: theme.palette.mode === "dark" ? "rgba(15, 23, 42, 0.75)" : "#f1f5f9",
              border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
              borderRadius: "16px",
              transition: "border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease",
              ...(dragOverLane === lane.id && {
                borderColor: "#10b981",
                bgcolor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.08)" : "rgba(16, 185, 129, 0.06)",
                boxShadow: "0 0 0 2px rgba(16, 185, 129, 0.2)",
              }),
            }}
          >
            <Box
              sx={{
                px: 0.75,
                py: 0.5,
                borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.06)"}`,
                pb: 1.25,
              }}
            >
              <LaneTitle firstLane={lane.firstLane} squareColor={lane.color} quantity={lane.cards.length}>
                {lane.title}
              </LaneTitle>
            </Box>
            <Box
              component="div"
              role="list"
              aria-label={`Tickets em ${lane.title}`}
              sx={{
                overflowY: "auto",
                minHeight: 160,
                p: 0.25,
                display: "flex",
                flexDirection: "column",
                gap: 1.25,
                ...theme.scrollbarStylesSoft,
              }}
            >
              {lane.cards.map(ticket => (
                <Paper
                  key={ticket.id}
                  component="article"
                  role="listitem"
                  elevation={0}
                  draggable
                  onDragStart={event => handleDragStart(event, ticket, lane.id)}
                  onDragEnd={handleDragEnd}
                  sx={{
                    position: "relative",
                    p: 1.5,
                    cursor: "grab",
                    bgcolor: theme.palette.mode === "dark" ? "#1e293b" : "#ffffff",
                    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)"}`,
                    borderRadius: "12px",
                    boxShadow: theme.palette.mode === "dark"
                      ? "0 2px 8px rgba(0, 0, 0, 0.25)"
                      : "0 1px 3px rgba(15, 23, 42, 0.05)",
                    transition: "transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease",
                    "&:hover": {
                      transform: "translateY(-2px)",
                      borderColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.4)" : "rgba(16, 185, 129, 0.45)",
                      boxShadow: theme.palette.mode === "dark"
                        ? "0 8px 20px rgba(0, 0, 0, 0.35)"
                        : "0 8px 20px rgba(15, 23, 42, 0.08)",
                    },
                    "&:active": { cursor: "grabbing" },
                    ...(draggedCard?.cardId === ticket.id && { opacity: 0.45 }),
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <CardTitle ticket={ticket} userProfile={user.profile} />
                    </Box>
                    <DeleteButton setTickets={setTickets} ticket={ticket} userProfile={user.profile} />
                  </Box>
                  <FooterButtons ticket={ticket} />
                </Paper>
              ))}
              {!lane.cards.length && (
                <Box
                  sx={{
                    p: 3,
                    my: 1,
                    textAlign: "center",
                    borderRadius: "12px",
                    border: `1px dashed ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.12)"}`,
                  }}
                >
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.8rem" }}>
                    Arraste um ticket para cá
                  </Typography>
                </Box>
              )}
            </Box>
          </Paper>
        ))}
      </Box>
    </Box>
  );
};

export default Kanban;

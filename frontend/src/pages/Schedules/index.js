import React, { useState, useEffect, useReducer, useCallback, useContext } from "react";
import { toast } from "react-toastify";
import { useHistory } from "react-router-dom";
import { makeStyles } from "../../styles/makeStyles";
import Paper from "@mui/material/Paper";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import ScheduleModal from "../../components/ScheduleModal";
import ConfirmationModal from "../../components/ConfirmationModal";
import toastError from "../../errors/toastError";
import moment from "moment";
import { SocketContext } from "../../context/Socket/SocketContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import usePlans from "../../hooks/usePlans";
import { Calendar, momentLocalizer } from "react-big-calendar";
import "moment/locale/pt-br";
import "react-big-calendar/lib/css/react-big-calendar.css";
import SearchIcon from "@mui/icons-material/Search";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditIcon from "@mui/icons-material/Edit";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";

import "./Schedules.css"; // Importe o arquivo CSS

moment.locale("pt-br");

// Defina a função getUrlParam antes de usá-la
function getUrlParam(paramName) {
  const searchParams = new URLSearchParams(window.location.search);
  return searchParams.get(paramName);
}

const eventTitleStyle = {
  fontSize: "0.8rem",
  fontWeight: 600,
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
};

const localizer = momentLocalizer(moment);
var defaultMessages = {
  date: "Data",
  time: "Hora",
  event: "Evento",
  allDay: "Dia Todo",
  week: "Semana",
  work_week: "Agendamentos",
  day: "Dia",
  month: "Mês",
  previous: "Anterior",
  next: "Próximo",
  yesterday: "Ontem",
  tomorrow: "Amanhã",
  today: "Hoje",
  agenda: "Agenda",
  noEventsInRange: "Não há agendamentos no período.",
  showMore: function showMore(total) {
    return "+" + total + " mais";
  }
};

const calendarFormats = {
  timeGutterFormat: (date) =>
    date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  dayHeaderFormat: (date) =>
    date.toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
    }),
  dayRangeHeaderFormat: ({ start, end }) =>
    `${start.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
    })} — ${end.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })}`,
  monthHeaderFormat: (date) =>
    date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
  weekdayFormat: (date) =>
    date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
  agendaDateFormat: (date) =>
    date.toLocaleDateString("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
    }),
  agendaTimeFormat: (date) =>
    date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  agendaTimeRangeFormat: ({ start }) =>
    start.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  eventTimeRangeFormat: () => "",
};

const reducer = (state, action) => {
  if (action.type === "LOAD_SCHEDULES") {
    const schedules = action.payload || [];
    const nextState = [...state];
    const newSchedules = [];

    schedules.forEach((schedule) => {
      const idx = nextState.findIndex((s) => s.id === schedule.id);
      if (idx !== -1) {
        nextState[idx] = schedule;
      } else {
        newSchedules.push(schedule);
      }
    });

    return [...nextState, ...newSchedules];
  }

  if (action.type === "UPDATE_SCHEDULES") {
    const schedule = action.payload;
    if (!schedule) return state;
    const nextState = [...state];
    const scheduleIndex = nextState.findIndex((s) => s.id === schedule.id);

    if (scheduleIndex !== -1) {
      nextState[scheduleIndex] = schedule;
      return nextState;
    } else {
      return [schedule, ...nextState];
    }
  }

  if (action.type === "DELETE_SCHEDULE") {
    const scheduleId = action.payload;
    return state.filter((s) => s.id !== scheduleId);
  }

  if (action.type === "RESET") {
    return [];
  }

  return state;
};

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: theme.spacing(2.5),
    borderRadius: 16,
    overflowY: "auto",
    backgroundColor: theme.palette.mode === "dark" ? "#0f172a" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
    ...theme.scrollbarStyles,
  },
  calendarWrapper: {
    "& .rbc-calendar": {
      fontFamily: "Inter, sans-serif",
    },
    "& .rbc-toolbar": {
      marginBottom: 20,
      flexWrap: "wrap",
      gap: 12,
    },
    "& .rbc-toolbar-label": {
      fontSize: "1.1rem",
      fontWeight: 700,
      textTransform: "capitalize",
      color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
    },
    "& .rbc-btn-group": {
      display: "inline-flex",
      backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "#f1f5f9",
      padding: 4,
      borderRadius: 10,
      border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.06)"}`,
      "& > button": {
        border: "none !important",
        borderRadius: "7px !important",
        padding: "6px 14px",
        fontSize: "0.82rem",
        fontWeight: 600,
        color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
        backgroundColor: "transparent",
        transition: "all 0.15s ease",
        margin: "0 1px",
        "&:hover": {
          color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
          backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.05)",
        },
        "&.rbc-active": {
          backgroundColor: "#10b981 !important",
          color: "#ffffff !important",
          boxShadow: "0 2px 8px rgba(16, 185, 129, 0.35) !important",
        },
      },
    },
    "& .rbc-month-view, & .rbc-time-view, & .rbc-agenda-view": {
      borderRadius: 12,
      overflow: "hidden",
      border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "#e2e8f0"} !important`,
      backgroundColor: theme.palette.mode === "dark" ? "#0b1120" : "#ffffff",
    },
    "& .rbc-header": {
      padding: "10px 8px",
      fontSize: "0.75rem",
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.04em",
      color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
      backgroundColor: theme.palette.mode === "dark" ? "rgba(30, 41, 59, 0.5)" : "#f8fafc",
      borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "#e2e8f0"} !important`,
      "& + .rbc-header": {
        borderLeft: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "#e2e8f0"} !important`,
      },
    },
    "& .rbc-month-row + .rbc-month-row": {
      borderTop: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "#e2e8f0"} !important`,
    },
    "& .rbc-day-bg + .rbc-day-bg": {
      borderLeft: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "#e2e8f0"} !important`,
    },
    "& .rbc-off-range-bg": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(8, 12, 20, 0.65)" : "#f8fafc",
    },
    "& .rbc-today": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.07)" : "rgba(16, 185, 129, 0.06)",
    },
    "& .rbc-date-cell": {
      padding: "6px 10px",
      fontSize: "0.82rem",
      fontWeight: 600,
      color: theme.palette.mode === "dark" ? "#cbd5e1" : "#334155",
      "&.rbc-now": {
        color: "#10b981",
        fontWeight: 800,
      },
    },
    "& .rbc-off-range": {
      color: theme.palette.mode === "dark" ? "rgba(148, 163, 184, 0.3)" : "rgba(100, 116, 139, 0.38)",
    },
    /* Estilos das abas Dia e Semana (Time View) */
    "& .rbc-time-header": {
      borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "#e2e8f0"} !important`,
    },
    "& .rbc-time-header.rbc-overflowing": {
      borderRight: "none !important",
    },
    "& .rbc-time-header-content": {
      borderLeft: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "#e2e8f0"} !important`,
    },
    "& .rbc-allday-cell": {
      display: "none",
    },
    "& .rbc-time-content": {
      borderTop: "none !important",
      ...theme.scrollbarStyles,
      "& > * + * > *": {
        borderLeft: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "#e2e8f0"} !important`,
      },
    },
    "& .rbc-timeslot-group": {
      minHeight: "54px !important",
      borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9"} !important`,
    },
    "& .rbc-day-slot .rbc-time-slot": {
      borderTop: `1px dashed ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.02)" : "rgba(15, 23, 42, 0.03)"} !important`,
    },
    "& .rbc-time-gutter .rbc-timeslot-group": {
      borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9"} !important`,
    },
    "& .rbc-label": {
      fontSize: "0.75rem",
      fontWeight: 600,
      color: theme.palette.mode === "dark" ? "#64748b" : "#94a3b8",
      padding: "0 10px",
    },
    "& .rbc-current-time-indicator": {
      backgroundColor: "#10b981",
      height: "2px",
    },
    "& .rbc-event": {
      borderRadius: "8px !important",
      padding: "4px 8px !important",
      fontSize: "0.78rem",
      fontWeight: 600,
      minHeight: 28,
      display: "flex",
      alignItems: "center",
      boxShadow: "0 2px 6px rgba(0, 0, 0, 0.15)",
    },
    "& .rbc-day-slot .rbc-event": {
      minHeight: "34px !important",
      display: "flex !important",
      flexDirection: "row !important",
      alignItems: "center !important",
    },
    "& .rbc-event-label": {
      display: "none !important",
    },
    "& .rbc-event-content": {
      width: "100%",
      display: "flex",
      alignItems: "center",
    },
    /* Aba Agenda */
    "& .rbc-agenda-view table.rbc-agenda-table": {
      border: "none !important",
      "& thead > tr > th": {
        borderBottom: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0"} !important`,
        padding: "10px 12px",
        fontSize: "0.75rem",
        textTransform: "uppercase",
        color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
      },
      "& tbody > tr > td": {
        borderTop: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9"} !important`,
        padding: "10px 12px",
        fontSize: "0.85rem",
      },
      "& tbody > tr > td + td": {
        borderLeft: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9"} !important`,
      },
    },
  },
}));

const Schedules = () => {
  const classes = useStyles();
  const history = useHistory();

  const { user } = useContext(AuthContext);

  const [loading, setLoading] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [deletingSchedule, setDeletingSchedule] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [searchParam, setSearchParam] = useState("");
  const [schedules, dispatch] = useReducer(reducer, []);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [contactId, setContactId] = useState(+getUrlParam("contactId"));


  const fetchSchedules = useCallback(async () => {
    try {
      const { data } = await api.get("/schedules/", {
        params: { searchParam, pageNumber },
      });

      dispatch({ type: "LOAD_SCHEDULES", payload: data.schedules });
      setHasMore(data.hasMore);
      setLoading(false);
    } catch (err) {
      toastError(err);
    }
  }, [searchParam, pageNumber]);

  const handleOpenScheduleModalFromContactId = useCallback(() => {
    if (contactId) {
      handleOpenScheduleModal();
    }
  }, [contactId]);

  const socketManager = useContext(SocketContext);

  useEffect(() => {
    dispatch({ type: "RESET" });
    setPageNumber(1);
  }, [searchParam]);

  useEffect(() => {
    setLoading(true);
    const delayDebounceFn = setTimeout(() => {
      fetchSchedules();
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [
    searchParam,
    pageNumber,
    contactId,
    fetchSchedules,
    handleOpenScheduleModalFromContactId,
  ]);

  useEffect(() => {
    handleOpenScheduleModalFromContactId();
    const socket = socketManager.getSocket(user.companyId);

    const handleScheduleSocket = (data) => {
      if (data.action === "update" || data.action === "create") {
        dispatch({ type: "UPDATE_SCHEDULES", payload: data.schedule });
      }

      if (data.action === "delete") {
        dispatch({ type: "DELETE_SCHEDULE", payload: +data.scheduleId });
      }
    };

    socket.on(`company${user.companyId}-schedule`, handleScheduleSocket);
    socket.on("schedule", handleScheduleSocket);

    return () => {
      socket.disconnect();
    };
  }, [handleOpenScheduleModalFromContactId, socketManager, user]);

  const cleanContact = () => {
    setContactId("");
  };

  const handleOpenScheduleModal = () => {
    setSelectedSchedule(null);
    setScheduleModalOpen(true);
  };

  const handleCloseScheduleModal = () => {
    setSelectedSchedule(null);
    setScheduleModalOpen(false);
  };

  const handleSearch = (event) => {
    setSearchParam(event.target.value.toLowerCase());
  };

  const handleEditSchedule = (schedule) => {
    setSelectedSchedule(schedule);
    setScheduleModalOpen(true);
  };

  const handleDeleteSchedule = async (scheduleId) => {
    try {
      await api.delete(`/schedules/${scheduleId}`);
      toast.success(i18n.t("schedules.toasts.deleted"));
    } catch (err) {
      toastError(err);
    }
    setDeletingSchedule(null);
    setSearchParam("");
    setPageNumber(1);

    dispatch({ type: "RESET" });
    setPageNumber(1);
    await fetchSchedules();
  };

  const loadMore = () => {
    setPageNumber((prevState) => prevState + 1);
  };

  const handleScroll = (e) => {
    if (!hasMore || loading) return;
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - (scrollTop + 100) < clientHeight) {
      loadMore();
    }
  };

  const truncate = (str, len) => {
    if (str.length > len) {
      return str.substring(0, len) + "...";
    }
    return str;
  };

  return (
    <MainContainer>
      <ConfirmationModal
        title={
          deletingSchedule &&
          `${i18n.t("schedules.confirmationModal.deleteTitle")}`
        }
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={() => handleDeleteSchedule(deletingSchedule.id)}
      >
        {i18n.t("schedules.confirmationModal.deleteMessage")}
      </ConfirmationModal>
      <ScheduleModal
        open={scheduleModalOpen}
        onClose={handleCloseScheduleModal}
        reload={fetchSchedules}
        aria-labelledby="form-dialog-title"
        scheduleId={selectedSchedule && selectedSchedule.id}
        contactId={contactId}
        cleanContact={cleanContact}
      />
      <MainHeader>
        <Title>{i18n.t("schedules.title")} ({schedules.length})</Title>
        <MainHeaderButtonsWrapper>
          <TextField
            placeholder={i18n.t("contacts.searchPlaceholder")}
            type="search"
            size="small"
            value={searchParam}
            onChange={handleSearch}
            sx={{
              minWidth: 240,
              "& .MuiOutlinedInput-root": {
                borderRadius: "10px",
                height: 38,
                backgroundColor: (theme) =>
                  theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "#ffffff",
              },
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon style={{ color: "#94a3b8", fontSize: 20 }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button
            variant="contained"
            color="primary"
            sx={{ height: 38, px: 2 }}
            onClick={handleOpenScheduleModal}
          >
            {i18n.t("schedules.buttons.add")}
          </Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <Paper className={`${classes.mainPaper} ${classes.calendarWrapper}`} elevation={0} onScroll={handleScroll}>
        <Calendar
          messages={defaultMessages}
          formats={calendarFormats}
          localizer={localizer}
          scrollToTime={new Date(new Date().setHours(8, 0, 0, 0))}
          eventPropGetter={(event) => {
            if (event.isCompleted) {
              return {
                style: {
                  backgroundColor: "rgba(16, 185, 129, 0.22)",
                  border: "1px solid rgba(16, 185, 129, 0.55)",
                  color: "#ecfdf5",
                },
              };
            }
            if (event.isError) {
              return {
                style: {
                  backgroundColor: "rgba(239, 68, 68, 0.2)",
                  border: "1px solid rgba(239, 68, 68, 0.45)",
                  color: "#fecaca",
                },
              };
            }
            return {
              style: {
                backgroundColor: "rgba(56, 189, 248, 0.16)",
                border: "1px solid rgba(56, 189, 248, 0.4)",
                color: "#e0f2fe",
              },
            };
          }}
          events={schedules.map((schedule) => {
            const isCompleted =
              schedule.status === "ENVIADA" || Boolean(schedule.sentAt);
            const isError = schedule.status === "ERRO";
            const startDate = new Date(schedule.sendAt);
            const endDate = moment(schedule.sendAt).add(35, "minutes").toDate();
            const timeStr = startDate.toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            });

            return {
              isCompleted,
              isError,
              resource: schedule,
              title: (
                <div
                  className="event-container"
                  onClick={() => {
                    handleEditSchedule(schedule);
                    setScheduleModalOpen(true);
                  }}
                >
                  <div className="event-left">
                    {isCompleted ? (
                      <CheckCircleIcon
                        style={{ fontSize: 15, color: "#34d399", flexShrink: 0 }}
                      />
                    ) : isError ? (
                      <ErrorOutlineIcon
                        style={{ fontSize: 15, color: "#f87171", flexShrink: 0 }}
                      />
                    ) : (
                      <AccessTimeIcon
                        style={{ fontSize: 15, color: "#38bdf8", flexShrink: 0 }}
                      />
                    )}
                    <span className="event-time-badge">{timeStr}</span>
                    <div style={eventTitleStyle}>
                      {schedule.contact?.name || "Contato"}
                      {schedule.whatsapp?.name && (
                        <span style={{ opacity: 0.7, fontWeight: 400 }}>
                          {" · "}{schedule.whatsapp.name}
                        </span>
                      )}
                    </div>
                    {isCompleted && (
                      <span className="event-completed-pill">Cumprido</span>
                    )}
                  </div>

                  {!isCompleted && (
                    <div className="event-actions">
                      <EditIcon
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditSchedule(schedule);
                          setScheduleModalOpen(true);
                        }}
                        className="edit-icon"
                      />
                      <DeleteOutlineIcon
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeletingSchedule(schedule);
                          setConfirmModalOpen(true);
                        }}
                        className="delete-icon"
                      />
                    </div>
                  )}
                </div>
              ),
              start: startDate,
              end: endDate,
            };
          })}
          startAccessor="start"
          endAccessor="end"
          style={{ height: "calc(100vh - 180px)", minHeight: 520 }}
        />
      </Paper>
    </MainContainer>
  );
};

export default Schedules;

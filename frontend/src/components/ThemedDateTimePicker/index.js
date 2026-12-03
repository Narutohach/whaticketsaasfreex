import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Popover,
  TextField,
  IconButton,
  InputAdornment,
  Button,
  Typography,
  useTheme,
} from "@mui/material";
import EventRoundedIcon from "@mui/icons-material/EventRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import moment from "moment";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

const ThemedDateTimePicker = ({
  label,
  value,
  onChange,
  disabled = false,
  error = false,
  helperText = "",
  fullWidth = true,
  margin = "none",
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const [anchorEl, setAnchorEl] = useState(null);

  const parsedMoment = useMemo(() => {
    const m = value ? moment(value) : moment().add(1, "hour");
    return m.isValid() ? m : moment().add(1, "hour");
  }, [value]);

  const [viewMonth, setViewMonth] = useState(() => parsedMoment.clone().startOf("month"));

  const hourListRef = useRef(null);
  const minuteListRef = useRef(null);

  useEffect(() => {
    if (anchorEl) {
      setViewMonth(parsedMoment.clone().startOf("month"));
      setTimeout(() => {
        const hEl = hourListRef.current?.querySelector('[data-active="true"]');
        const mEl = minuteListRef.current?.querySelector('[data-active="true"]');
        if (hEl) hEl.scrollIntoView({ block: "center", behavior: "smooth" });
        if (mEl) mEl.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 60);
    }
  }, [anchorEl, parsedMoment]);

  const handleOpen = (e) => {
    if (disabled) return;
    setAnchorEl(e.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const emitChange = (nextMoment) => {
    if (typeof onChange === "function" && nextMoment.isValid()) {
      onChange(nextMoment.format("YYYY-MM-DDTHH:mm"));
    }
  };

  const calendarDays = useMemo(() => {
    const start = viewMonth.clone().startOf("month").startOf("week");
    const days = [];
    for (let i = 0; i < 42; i += 1) {
      days.push(start.clone().add(i, "days"));
    }
    return days;
  }, [viewMonth]);

  const handleSelectDay = (dayMoment) => {
    const next = parsedMoment
      .clone()
      .year(dayMoment.year())
      .month(dayMoment.month())
      .date(dayMoment.date());
    emitChange(next);
    if (dayMoment.month() !== viewMonth.month()) {
      setViewMonth(dayMoment.clone().startOf("month"));
    }
  };

  const handleSelectHour = (h) => {
    const next = parsedMoment.clone().hour(Number(h));
    emitChange(next);
  };

  const handleSelectMinute = (m) => {
    const next = parsedMoment.clone().minute(Number(m));
    emitChange(next);
  };

  const handlePreset = (presetFn) => {
    const next = presetFn();
    emitChange(next);
    setViewMonth(next.clone().startOf("month"));
  };

  const displayValue = useMemo(() => {
    if (!value) return "";
    const m = moment(value);
    return m.isValid() ? m.format("DD/MM/YYYY [às] HH:mm") : value;
  }, [value]);

  const currentHour = parsedMoment.format("HH");
  const currentMinute = parsedMoment.format("mm");
  const todayStr = moment().format("YYYY-MM-DD");
  const selectedDayStr = parsedMoment.format("YYYY-MM-DD");

  const open = Boolean(anchorEl);

  return (
    <>
      <TextField
        label={label}
        value={displayValue}
        onClick={handleOpen}
        disabled={disabled}
        error={error}
        helperText={helperText}
        fullWidth={fullWidth}
        margin={margin}
        variant="outlined"
        slotProps={{
          inputLabel: { shrink: true },
          input: {
            readOnly: true,
            style: {
              cursor: disabled ? "default" : "pointer",
              fontWeight: 600,
              letterSpacing: "0.01em",
            },
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpen(e.currentTarget.closest(".MuiFormControl-root") ? { currentTarget: e.currentTarget.closest(".MuiFormControl-root") } : e);
                  }}
                  style={{
                    color: disabled ? undefined : "#10b981",
                    backgroundColor: disabled
                      ? "transparent"
                      : isDark
                      ? "rgba(16, 185, 129, 0.14)"
                      : "rgba(16, 185, 129, 0.1)",
                    borderRadius: 8,
                    padding: 6,
                  }}
                >
                  <EventRoundedIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            style: {
              marginTop: 6,
              borderRadius: 16,
              backgroundColor: isDark ? "#0f172a" : "#ffffff",
              border: isDark
                ? "1px solid rgba(16, 185, 129, 0.28)"
                : "1px solid #e2e8f0",
              boxShadow: isDark
                ? "0 24px 48px rgba(0, 0, 0, 0.65)"
                : "0 20px 40px rgba(15, 23, 42, 0.14)",
              overflow: "hidden",
              width: 390,
              maxWidth: "94vw",
            },
          },
        }}
      >
        {/* Atalhos rápidos */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "10px 12px",
            backgroundColor: isDark ? "rgba(30, 41, 59, 0.65)" : "#f8fafc",
            borderBottom: isDark
              ? "1px solid rgba(255, 255, 255, 0.06)"
              : "1px solid #e2e8f0",
            flexWrap: "wrap",
          }}
        >
          {[
            { label: "+15 min", fn: () => moment().add(15, "minutes") },
            { label: "+30 min", fn: () => moment().add(30, "minutes") },
            { label: "+1 hora", fn: () => moment().add(1, "hour") },
            {
              label: "Amanhã 09:00",
              fn: () => moment().add(1, "day").hour(9).minute(0),
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => handlePreset(preset.fn)}
              style={{
                border: isDark
                  ? "1px solid rgba(16, 185, 129, 0.3)"
                  : "1px solid rgba(16, 185, 129, 0.35)",
                backgroundColor: isDark
                  ? "rgba(16, 185, 129, 0.12)"
                  : "rgba(16, 185, 129, 0.08)",
                color: isDark ? "#34d399" : "#059669",
                borderRadius: 8,
                padding: "4px 9px",
                fontSize: "0.73rem",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Corpo principal: Calendário + Seletor de Hora */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 122px",
          }}
        >
          {/* Coluna Esquerda: Calendário */}
          <div
            style={{
              padding: "12px 14px",
              borderRight: isDark
                ? "1px solid rgba(255, 255, 255, 0.06)"
                : "1px solid #e2e8f0",
            }}
          >
            {/* Cabeçalho do mês */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 10,
              }}
            >
              <IconButton
                size="small"
                onClick={() =>
                  setViewMonth((prev) => prev.clone().subtract(1, "month"))
                }
                style={{
                  color: isDark ? "#cbd5e1" : "#334155",
                  backgroundColor: isDark
                    ? "rgba(255,255,255,0.04)"
                    : "#f1f5f9",
                  borderRadius: 8,
                  padding: 4,
                }}
              >
                <ChevronLeftRoundedIcon fontSize="small" />
              </IconButton>

              <Typography
                style={{
                  fontWeight: 700,
                  fontSize: "0.86rem",
                  color: isDark ? "#f8fafc" : "#0f172a",
                }}
              >
                {MONTHS_PT[viewMonth.month()]} {viewMonth.year()}
              </Typography>

              <IconButton
                size="small"
                onClick={() =>
                  setViewMonth((prev) => prev.clone().add(1, "month"))
                }
                style={{
                  color: isDark ? "#cbd5e1" : "#334155",
                  backgroundColor: isDark
                    ? "rgba(255,255,255,0.04)"
                    : "#f1f5f9",
                  borderRadius: 8,
                  padding: 4,
                }}
              >
                <ChevronRightRoundedIcon fontSize="small" />
              </IconButton>
            </div>

            {/* Dias da semana */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7, 1fr)",
                gap: 2,
                marginBottom: 4,
              }}
            >
              {WEEKDAYS.map((w, idx) => (
                <div
                  key={idx}
                  style={{
                    textAlign: "center",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    color: isDark ? "#64748b" : "#94a3b8",
                    padding: "2px 0",
                  }}
                >
                  {w}
                </div>
              ))}
            </div>

            {/* Grade de dias */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7, 1fr)",
                gap: 3,
              }}
            >
              {calendarDays.map((dayMoment) => {
                const dayStr = dayMoment.format("YYYY-MM-DD");
                const isSelected = dayStr === selectedDayStr;
                const isToday = dayStr === todayStr;
                const isCurrentMonth = dayMoment.month() === viewMonth.month();

                return (
                  <button
                    key={dayStr}
                    type="button"
                    onClick={() => handleSelectDay(dayMoment)}
                    style={{
                      height: 30,
                      borderRadius: 8,
                      border:
                        isToday && !isSelected
                          ? "1px solid rgba(16, 185, 129, 0.55)"
                          : "1px solid transparent",
                      background: isSelected
                        ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                        : "transparent",
                      color: isSelected
                        ? "#ffffff"
                        : !isCurrentMonth
                        ? isDark
                          ? "rgba(148, 163, 184, 0.3)"
                          : "rgba(100, 116, 139, 0.35)"
                        : isToday
                        ? "#10b981"
                        : isDark
                        ? "#e2e8f0"
                        : "#1e293b",
                      fontWeight: isSelected || isToday ? 700 : 500,
                      fontSize: "0.78rem",
                      cursor: "pointer",
                      boxShadow: isSelected
                        ? "0 4px 10px rgba(16, 185, 129, 0.35)"
                        : "none",
                      transition: "all 0.12s ease",
                      padding: 0,
                    }}
                  >
                    {dayMoment.date()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coluna Direita: Horário */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              padding: "10px 8px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                paddingBottom: 8,
                marginBottom: 6,
                borderBottom: isDark
                  ? "1px solid rgba(255, 255, 255, 0.06)"
                  : "1px solid #e2e8f0",
                color: "#10b981",
                fontWeight: 700,
                fontSize: "0.84rem",
              }}
            >
              <AccessTimeRoundedIcon style={{ fontSize: 16 }} />
              <span>
                {currentHour}:{currentMinute}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 4,
                height: 196,
              }}
            >
              {/* Coluna Horas */}
              <div
                ref={hourListRef}
                style={{
                  overflowY: "auto",
                  paddingRight: 2,
                  scrollbarWidth: "thin",
                }}
              >
                {HOURS.map((h) => {
                  const active = h === currentHour;
                  return (
                    <button
                      key={h}
                      type="button"
                      data-active={active}
                      onClick={() => handleSelectHour(h)}
                      style={{
                        width: "100%",
                        padding: "5px 0",
                        marginBottom: 2,
                        borderRadius: 7,
                        border: "none",
                        background: active
                          ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                          : "transparent",
                        color: active
                          ? "#ffffff"
                          : isDark
                          ? "#cbd5e1"
                          : "#334155",
                        fontWeight: active ? 700 : 500,
                        fontSize: "0.78rem",
                        cursor: "pointer",
                      }}
                    >
                      {h}h
                    </button>
                  );
                })}
              </div>

              {/* Coluna Minutos */}
              <div
                ref={minuteListRef}
                style={{
                  overflowY: "auto",
                  paddingRight: 2,
                  scrollbarWidth: "thin",
                }}
              >
                {MINUTES.map((m) => {
                  const active = m === currentMinute;
                  return (
                    <button
                      key={m}
                      type="button"
                      data-active={active}
                      onClick={() => handleSelectMinute(m)}
                      style={{
                        width: "100%",
                        padding: "5px 0",
                        marginBottom: 2,
                        borderRadius: 7,
                        border: "none",
                        background: active
                          ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                          : "transparent",
                        color: active
                          ? "#ffffff"
                          : isDark
                          ? "#cbd5e1"
                          : "#334155",
                        fontWeight: active ? 700 : 500,
                        fontSize: "0.78rem",
                        cursor: "pointer",
                      }}
                    >
                      {m}m
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Rodapé */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 12px",
            backgroundColor: isDark ? "rgba(30, 41, 59, 0.55)" : "#f8fafc",
            borderTop: isDark
              ? "1px solid rgba(255, 255, 255, 0.06)"
              : "1px solid #e2e8f0",
          }}
        >
          <Button
            size="small"
            onClick={() => handlePreset(() => moment())}
            style={{
              color: isDark ? "#94a3b8" : "#64748b",
              fontSize: "0.78rem",
              fontWeight: 600,
            }}
          >
            Agora
          </Button>
          <Button
            size="small"
            variant="contained"
            color="primary"
            startIcon={<CheckRoundedIcon style={{ fontSize: 16 }} />}
            onClick={handleClose}
            style={{
              fontSize: "0.78rem",
              padding: "4px 12px",
              borderRadius: 8,
            }}
          >
            Confirmar
          </Button>
        </div>
      </Popover>
    </>
  );
};

export default ThemedDateTimePicker;

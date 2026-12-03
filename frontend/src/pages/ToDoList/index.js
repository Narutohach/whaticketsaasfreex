import React, { useState, useEffect } from "react";
import { makeStyles } from "../../styles/makeStyles";
import TextField from "@mui/material/TextField";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditIcon from "@mui/icons-material/Edit";
import AddTaskIcon from "@mui/icons-material/AddTask";
import AssignmentTurnedInOutlinedIcon from "@mui/icons-material/AssignmentTurnedInOutlined";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";

const useStyles = makeStyles((theme) => ({
  inputPaper: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: theme.spacing(2),
    marginBottom: theme.spacing(2),
    borderRadius: 16,
    backgroundColor: theme.palette.mode === "dark" ? "#0f172a" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
  },
  input: {
    flexGrow: 1,
  },
  addButton: {
    height: 40,
    padding: "0 20px",
    borderRadius: 10,
    whiteSpace: "nowrap",
  },
  listContainer: {
    flex: 1,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    paddingRight: 4,
    ...theme.scrollbarStyles,
  },
  taskCard: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "12px 16px",
    borderRadius: 14,
    backgroundColor: theme.palette.mode === "dark" ? "#0f172a" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
    transition: "all 0.15s ease",
    "&:hover": {
      borderColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.35)" : "rgba(16, 185, 129, 0.4)",
      transform: "translateY(-1px)",
    },
  },
  taskLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
    flex: 1,
  },
  taskContent: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  taskTitle: {
    fontWeight: 600,
    fontSize: "0.92rem",
    color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
    wordBreak: "break-word",
  },
  taskDone: {
    textDecoration: "line-through",
    opacity: 0.5,
  },
  taskDate: {
    fontSize: "0.75rem",
    color: theme.palette.mode === "dark" ? "#64748b" : "#94a3b8",
    marginTop: 2,
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  actionBtnEdit: {
    width: 32,
    height: 32,
    borderRadius: 8,
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.04)",
    "&:hover": {
      color: "#38bdf8",
      backgroundColor: "rgba(56, 189, 248, 0.14)",
    },
  },
  actionBtnDelete: {
    width: 32,
    height: 32,
    borderRadius: 8,
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.04)",
    "&:hover": {
      color: "#ef4444",
      backgroundColor: "rgba(239, 68, 68, 0.14)",
    },
  },
  emptyState: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing(6, 2),
    borderRadius: 16,
    backgroundColor: theme.palette.mode === "dark" ? "rgba(15, 23, 42, 0.5)" : "#ffffff",
    border: `1px dashed ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.1)" : "#cbd5e1"}`,
    color: theme.palette.mode === "dark" ? "#64748b" : "#94a3b8",
    textAlign: "center",
    gap: 8,
  },
}));

const formatTaskDate = (dateValue) => {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const ToDoList = () => {
  const classes = useStyles();

  const [task, setTask] = useState("");
  const [tasks, setTasks] = useState([]);
  const [editIndex, setEditIndex] = useState(-1);

  useEffect(() => {
    const savedTasks = localStorage.getItem("tasks");
    if (savedTasks) {
      try {
        setTasks(JSON.parse(savedTasks));
      } catch (e) {
        setTasks([]);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("tasks", JSON.stringify(tasks));
  }, [tasks]);

  const handleTaskChange = (event) => {
    setTask(event.target.value);
  };

  const handleAddTask = () => {
    if (!task.trim()) {
      return;
    }

    const now = new Date().toISOString();
    if (editIndex >= 0) {
      const newTasks = [...tasks];
      newTasks[editIndex] = {
        ...newTasks[editIndex],
        text: task,
        updatedAt: now,
        createdAt: newTasks[editIndex].createdAt || now,
      };
      setTasks(newTasks);
      setTask("");
      setEditIndex(-1);
    } else {
      setTasks([...tasks, { text: task, completed: false, createdAt: now, updatedAt: now }]);
      setTask("");
    }
  };

  const handleToggleTask = (index) => {
    const newTasks = [...tasks];
    newTasks[index] = {
      ...newTasks[index],
      completed: !newTasks[index].completed,
      updatedAt: new Date().toISOString(),
    };
    setTasks(newTasks);
  };

  const handleEditTask = (index) => {
    setTask(tasks[index].text);
    setEditIndex(index);
  };

  const handleDeleteTask = (index) => {
    const newTasks = [...tasks];
    newTasks.splice(index, 1);
    setTasks(newTasks);
  };

  return (
    <MainContainer>
      <MainHeader>
        <Title>Tarefas ({tasks.length})</Title>
      </MainHeader>

      <Paper elevation={0} className={classes.inputPaper}>
        <TextField
          className={classes.input}
          size="small"
          placeholder="Digite uma nova tarefa e pressione Enter..."
          value={task}
          onChange={handleTaskChange}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleAddTask();
          }}
          variant="outlined"
        />
        <Button
          variant="contained"
          color="primary"
          className={classes.addButton}
          startIcon={<AddTaskIcon />}
          onClick={handleAddTask}
        >
          {editIndex >= 0 ? "Salvar" : "Adicionar"}
        </Button>
      </Paper>

      <div className={classes.listContainer}>
        {tasks.length === 0 ? (
          <div className={classes.emptyState}>
            <AssignmentTurnedInOutlinedIcon style={{ fontSize: 40, opacity: 0.6 }} />
            <Typography variant="body1" style={{ fontWeight: 600 }}>
              Nenhuma tarefa cadastrada
            </Typography>
            <Typography variant="body2">
              Adicione suas tarefas acima para organizar sua rotina de atendimento.
            </Typography>
          </div>
        ) : (
          tasks.map((item, index) => (
            <Paper key={index} elevation={0} className={classes.taskCard}>
              <div className={classes.taskLeft}>
                <Checkbox
                  size="small"
                  color="primary"
                  checked={Boolean(item.completed)}
                  onChange={() => handleToggleTask(index)}
                />
                <div className={classes.taskContent}>
                  <span
                    className={`${classes.taskTitle} ${
                      item.completed ? classes.taskDone : ""
                    }`}
                  >
                    {item.text}
                  </span>
                  <span className={classes.taskDate}>
                    Atualizado em {formatTaskDate(item.updatedAt)}
                  </span>
                </div>
              </div>
              <div className={classes.actions}>
                <Tooltip title="Editar tarefa">
                  <IconButton
                    size="small"
                    className={classes.actionBtnEdit}
                    onClick={() => handleEditTask(index)}
                  >
                    <EditIcon style={{ fontSize: 17 }} />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Excluir tarefa">
                  <IconButton
                    size="small"
                    className={classes.actionBtnDelete}
                    onClick={() => handleDeleteTask(index)}
                  >
                    <DeleteOutlineIcon style={{ fontSize: 17 }} />
                  </IconButton>
                </Tooltip>
              </div>
            </Paper>
          ))
        )}
      </div>
    </MainContainer>
  );
};

export default ToDoList;

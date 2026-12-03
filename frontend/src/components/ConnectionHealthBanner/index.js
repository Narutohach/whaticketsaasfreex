import React, { useContext } from "react";
import { useHistory } from "react-router-dom";
import { Alert, Button } from "@mui/material";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import { connectionsWithProblem } from "../../utils/connectionHealth";

/**
 * Faixa no topo para quem administra conexões: avisa quando uma conexão está
 * "conectada" mas não recebe mensagens. Em 2026-11-13 o Whats RH ficou horas
 * assim sem ninguém perceber.
 */
const ConnectionHealthBanner = () => {
  const { whatsApps } = useContext(WhatsAppsContext);
  const { user } = useContext(AuthContext);
  const history = useHistory();

  if (!["admin", "supervisor"].includes(user?.profile)) return null;
  const problems = connectionsWithProblem(whatsApps);
  if (!problems.length) return null;

  return (
    <div style={{ padding: "8px 16px 0" }}>
      {problems.map(({ whatsApp, problem }) => (
        <Alert
          key={whatsApp.id}
          severity="error"
          variant="filled"
          sx={{ mb: 1, alignItems: "center" }}
          action={
            <Button color="inherit" size="small" onClick={() => history.push("/connections")}>
              Abrir Conexões
            </Button>
          }
        >
          {problem.detail}
        </Alert>
      ))}
    </div>
  );
};

export default ConnectionHealthBanner;

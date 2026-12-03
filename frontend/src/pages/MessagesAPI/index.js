import React, { useState, useEffect } from "react";
import { useHistory } from "react-router-dom";
import { makeStyles } from "../../styles/makeStyles";
import {
  Button,
  CircularProgress,
  TextField,
  Typography,
  IconButton,
  Tooltip,
  useTheme,
} from "@mui/material";
import { Field, Form, Formik } from "formik";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import AutoFixHighRoundedIcon from "@mui/icons-material/AutoFixHighRounded";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import CodeRoundedIcon from "@mui/icons-material/CodeRounded";
import TerminalRoundedIcon from "@mui/icons-material/TerminalRounded";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { i18n } from "../../translate/i18n";
import toastError from "../../errors/toastError";
import { toast } from "react-toastify";
import axios from "axios";
import api from "../../services/api";
import usePlans from "../../hooks/usePlans";

const useStyles = makeStyles((theme) => ({
  root: {
    overflowY: "auto",
    paddingBottom: theme.spacing(5),
    paddingRight: theme.spacing(0.5),
    ...theme.scrollbarStyles,
  },
}));

const generateRandomToken = () => {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "hacto_";
  for (let i = 0; i < 26; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const MessagesAPI = () => {
  const classes = useStyles();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const history = useHistory();

  const [formMessageTextData, setFormMessageTextData] = useState({
    token: "",
    number: "",
    body: "",
  });
  const [formMessageMediaData, setFormMessageMediaData] = useState({
    token: "",
    number: "",
    medias: "",
  });
  const [file, setFile] = useState({});
  const [whatsapps, setWhatsapps] = useState([]);
  const [tokenInputs, setTokenInputs] = useState({});
  const [savingTokenId, setSavingTokenId] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  const { getPlanCompany } = usePlans();

  useEffect(() => {
    async function fetchData() {
      const companyId = localStorage.getItem("companyId");
      const planConfigs = await getPlanCompany(undefined, companyId);
      if (!planConfigs.plan.useExternalApi) {
        toast.error(
          "Esta empresa não possui permissão para acessar essa página! Estamos lhe redirecionando."
        );
        setTimeout(() => {
          history.push(`/`);
        }, 1000);
        return;
      }

      try {
        const { data } = await api.get("/whatsapp/");
        const list = Array.isArray(data)
          ? data.filter((w) => w.provider !== "fake")
          : [];
        setWhatsapps(list);
      } catch (err) {
        // ignore if user has no permission to list connections
      }
    }
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getEndpoint = () => {
    return import.meta.env.REACT_APP_BACKEND_URL + "/api/messages/send";
  };

  const handleCopy = (key, text) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    toast.info("Copiado para a área de transferência!");
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleUseTokenInTests = (tokenValue) => {
    if (!tokenValue) {
      toast.warn("Informe ou gere um token primeiro.");
      return;
    }
    setFormMessageTextData((prev) => ({ ...prev, token: tokenValue }));
    setFormMessageMediaData((prev) => ({ ...prev, token: tokenValue }));
    toast.success("Token preenchido nos formulários de teste abaixo!");
  };

  const handleSaveConnectionToken = async (whatsapp) => {
    const newToken = (tokenInputs[whatsapp.id] || "").trim();
    if (!newToken) {
      toast.warn("Digite ou gere um token antes de salvar.");
      return;
    }
    setSavingTokenId(whatsapp.id);
    try {
      await api.put(`/whatsapp/${whatsapp.id}`, {
        name: whatsapp.name,
        status: whatsapp.status,
        isDefault: whatsapp.isDefault,
        greetingMessage: whatsapp.greetingMessage || "",
        complationMessage: whatsapp.complationMessage || "",
        outOfHoursMessage: whatsapp.outOfHoursMessage || "",
        ratingMessage: whatsapp.ratingMessage || "",
        queueIds: Array.isArray(whatsapp.queues)
          ? whatsapp.queues.map((q) => q.id)
          : [],
        token: newToken,
      });
      toast.success(`Token salvo na conexão "${whatsapp.name}"!`);
      setFormMessageTextData((prev) => ({ ...prev, token: newToken }));
      setFormMessageMediaData((prev) => ({ ...prev, token: newToken }));
    } catch (err) {
      toastError(err);
    } finally {
      setSavingTokenId(null);
    }
  };

  const handleSendTextMessage = async (values) => {
    const { number, body } = values;
    const data = { number, body };
    try {
      await axios.request({
        url: getEndpoint(),
        method: "POST",
        data,
        headers: {
          "Content-type": "application/json",
          Authorization: `Bearer ${values.token}`,
        },
      });
      toast.success("Mensagem enviada com sucesso");
    } catch (err) {
      toastError(err);
    }
  };

  const handleSendMediaMessage = async (values) => {
    try {
      const firstFile = file[0];
      if (!firstFile) {
        toast.warn("Selecione um arquivo para enviar.");
        return;
      }
      const data = new FormData();
      data.append("number", values.number);
      data.append("body", firstFile.name);
      data.append("medias", firstFile);
      await axios.request({
        url: getEndpoint(),
        method: "POST",
        data,
        headers: {
          "Content-type": "multipart/form-data",
          Authorization: `Bearer ${values.token}`,
        },
      });
      toast.success("Mensagem enviada com sucesso");
    } catch (err) {
      toastError(err);
    }
  };

  const surfaceBg = isDark ? "rgba(15, 23, 42, 0.78)" : "#ffffff";
  const subtleBg = isDark ? "rgba(30, 41, 59, 0.55)" : "#f8fafc";
  const codeBg = isDark ? "#080c14" : "#0f172a";
  const borderCol = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const textPrimary = isDark ? "#f8fafc" : "#0f172a";
  const textMuted = isDark ? "#94a3b8" : "#64748b";

  const endpointUrl = getEndpoint();
  const sampleTextJson = JSON.stringify(
    {
      number: "5549999999999",
      body: "Olá! Sua fatura já está disponível.",
    },
    null,
    2
  );

  const sampleTextCurl = `curl -X POST "${endpointUrl}" \\
  -H "Authorization: Bearer SEU_TOKEN_AQUI" \\
  -H "Content-Type: application/json" \\
  -d '{"number": "5549999999999", "body": "Sua mensagem"}'`;

  return (
    <MainContainer>
      <MainHeader>
        <Title>API de Mensagens & Tokens</Title>
      </MainHeader>

      <div className={classes.root}>
        {/* HERO BANNER */}
        <div
          style={{
            padding: "24px 28px",
            borderRadius: 18,
            marginBottom: 22,
            background: isDark
              ? "linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(15, 23, 42, 0.95) 60%, rgba(59, 130, 246, 0.10) 100%)"
              : "linear-gradient(135deg, rgba(16, 185, 129, 0.10) 0%, #ffffff 60%, rgba(59, 130, 246, 0.08) 100%)",
            border: isDark
              ? "1px solid rgba(16, 185, 129, 0.25)"
              : "1px solid #cbd5e1",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 10px",
              borderRadius: 999,
              fontSize: "0.7rem",
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              backgroundColor: "rgba(16, 185, 129, 0.16)",
              color: "#10b981",
              border: "1px solid rgba(16, 185, 129, 0.3)",
              marginBottom: 8,
            }}
          >
            <CodeRoundedIcon style={{ fontSize: 15 }} /> Documentação & Playground REST API
          </div>

          <Typography
            style={{
              fontWeight: 800,
              fontSize: "1.3rem",
              color: textPrimary,
              marginBottom: 4,
            }}
          >
            Envio Externo de Mensagens (Texto & Mídia)
          </Typography>
          <Typography
            style={{
              fontSize: "0.85rem",
              color: textMuted,
              maxWidth: 740,
              lineHeight: 1.5,
            }}
          >
            Integre seu ERP, CRM, n8n ou sistema próprio para disparar mensagens
            de texto e arquivos diretamente pela sua conexão WhatsApp usando autenticação{" "}
            <strong>Bearer Token</strong>.
          </Typography>

          {/* Resumo rápido de Endpoint e Regras */}
          <div
            style={{
              marginTop: 18,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
              gap: 12,
            }}
          >
            <div
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                backgroundColor: surfaceBg,
                border: `1px solid ${borderCol}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#10b981",
                  }}
                >
                  Endpoint Único (POST)
                </div>
                <div
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: textPrimary,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {endpointUrl}
                </div>
              </div>
              <Tooltip title="Copiar URL do Endpoint">
                <IconButton
                  size="small"
                  onClick={() => handleCopy("endpoint", endpointUrl)}
                  style={{ color: "#10b981" }}
                >
                  {copiedKey === "endpoint" ? (
                    <CheckRoundedIcon fontSize="small" />
                  ) : (
                    <ContentCopyRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </div>

            <div
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                backgroundColor: surfaceBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <div
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "#3b82f6",
                }}
              >
                Formato do Número (Sem máscara)
              </div>
              <div
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: textPrimary,
                  marginTop: 2,
                }}
              >
                DDI + DDD + Número →{" "}
                <code style={{ color: "#10b981", fontWeight: 700 }}>
                  5549999999999
                </code>
              </div>
            </div>
          </div>
        </div>

        {/* SEÇÃO DE CADASTRO RÁPIDO DE TOKEN POR CONEXÃO */}
        <div
          style={{
            padding: 22,
            borderRadius: 16,
            backgroundColor: surfaceBg,
            border: `1px solid ${borderCol}`,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
              marginBottom: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  backgroundColor: "rgba(16, 185, 129, 0.15)",
                  color: "#10b981",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <KeyRoundedIcon fontSize="small" />
              </div>
              <div>
                <Typography
                  style={{ fontWeight: 800, fontSize: "1rem", color: textPrimary }}
                >
                  Cadastrar ou Gerar Token nas Conexões
                </Typography>
                <Typography style={{ fontSize: "0.78rem", color: textMuted }}>
                  Defina ou gere um token para a conexão que enviará as mensagens pela API, sem precisar sair desta tela.
                </Typography>
              </div>
            </div>

            <Button
              size="small"
              variant="outlined"
              endIcon={<OpenInNewRoundedIcon fontSize="small" />}
              onClick={() => history.push("/connections")}
              style={{ borderRadius: 9 }}
            >
              Ver Conexões
            </Button>
          </div>

          {whatsapps.length === 0 ? (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                backgroundColor: subtleBg,
                border: `1px solid ${borderCol}`,
                fontSize: "0.84rem",
                color: textMuted,
              }}
            >
              Nenhuma conexão WhatsApp encontrada. Crie uma conexão em{" "}
              <strong
                style={{ color: "#10b981", cursor: "pointer" }}
                onClick={() => history.push("/connections")}
              >
                Administração › Conexões
              </strong>{" "}
              para vincular um token de envio.
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
                gap: 12,
              }}
            >
              {whatsapps
                .filter((w) => w.provider !== "meta_cloud")
                .map((w) => {
                  const currentVal = tokenInputs[w.id] ?? "";
                  const isConnected = w.status === "CONNECTED";
                  return (
                    <div
                      key={w.id}
                      style={{
                        padding: 16,
                        borderRadius: 12,
                        backgroundColor: subtleBg,
                        border: `1px solid ${borderCol}`,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: "0.9rem",
                              color: textPrimary,
                            }}
                          >
                            {w.name}
                          </span>
                          {w.isDefault && (
                            <span
                              style={{
                                fontSize: "0.65rem",
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 6,
                                backgroundColor: "rgba(59, 130, 246, 0.16)",
                                color: "#60a5fa",
                              }}
                            >
                              Padrão
                            </span>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            backgroundColor: isConnected
                              ? "rgba(16, 185, 129, 0.16)"
                              : "rgba(239, 68, 68, 0.15)",
                            color: isConnected ? "#10b981" : "#f87171",
                          }}
                        >
                          {isConnected ? "CONECTADO" : w.status}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: 6 }}>
                        <TextField
                          size="small"
                          fullWidth
                          label="Token da API para esta conexão"
                          placeholder="Digite ou clique na varinha para gerar..."
                          value={currentVal}
                          onChange={(e) =>
                            setTokenInputs((prev) => ({
                              ...prev,
                              [w.id]: e.target.value,
                            }))
                          }
                        />
                        <Tooltip title="Gerar token seguro aleatório">
                          <IconButton
                            onClick={() => {
                              const generated = generateRandomToken();
                              setTokenInputs((prev) => ({
                                ...prev,
                                [w.id]: generated,
                              }));
                            }}
                            style={{
                              border: `1px solid ${borderCol}`,
                              borderRadius: 10,
                              color: "#10b981",
                            }}
                          >
                            <AutoFixHighRoundedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        {currentVal && (
                          <Tooltip title="Copiar token">
                            <IconButton
                              onClick={() => handleCopy(`tok-${w.id}`, currentVal)}
                              style={{
                                border: `1px solid ${borderCol}`,
                                borderRadius: 10,
                                color: textPrimary,
                              }}
                            >
                              {copiedKey === `tok-${w.id}` ? (
                                <CheckRoundedIcon fontSize="small" />
                              ) : (
                                <ContentCopyRoundedIcon fontSize="small" />
                              )}
                            </IconButton>
                          </Tooltip>
                        )}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: 8,
                        }}
                      >
                        {currentVal && (
                          <Button
                            size="small"
                            onClick={() => handleUseTokenInTests(currentVal)}
                            style={{ fontSize: "0.75rem" }}
                          >
                            Usar no teste
                          </Button>
                        )}
                        <Button
                          size="small"
                          variant="contained"
                          color="primary"
                          disabled={savingTokenId === w.id}
                          onClick={() => handleSaveConnectionToken(w)}
                          style={{ fontSize: "0.76rem", padding: "4px 12px" }}
                        >
                          {savingTokenId === w.id
                            ? "Salvando..."
                            : "Salvar Token"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* 1. MENSAGENS DE TEXTO: DOCUMENTAÇÃO + PLAYGROUND */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
            gap: 18,
            marginBottom: 24,
          }}
        >
          {/* Coluna Esquerda: Especificação Técnica (Texto) */}
          <div
            style={{
              padding: 22,
              borderRadius: 16,
              backgroundColor: surfaceBg,
              border: `1px solid ${borderCol}`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <Typography
                  style={{ fontWeight: 800, fontSize: "1.02rem", color: textPrimary }}
                >
                  1. Envio de Mensagem de Texto
                </Typography>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    padding: "3px 9px",
                    borderRadius: 6,
                    backgroundColor: "rgba(16, 185, 129, 0.16)",
                    color: "#10b981",
                  }}
                >
                  POST • JSON
                </span>
              </div>

              <Typography
                style={{ fontSize: "0.82rem", color: textMuted, marginBottom: 12 }}
              >
                Envie mensagens de texto simples informando o número com DDI+DDD e o corpo da mensagem em JSON:
              </Typography>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  fontSize: "0.8rem",
                  marginBottom: 12,
                }}
              >
                <div>
                  <strong style={{ color: textMuted }}>Header 1:</strong>{" "}
                  <code>Authorization: Bearer {"<SEU_TOKEN>"}</code>
                </div>
                <div>
                  <strong style={{ color: textMuted }}>Header 2:</strong>{" "}
                  <code>Content-Type: application/json</code>
                </div>
              </div>

              {/* Bloco de Código JSON */}
              <div
                style={{
                  borderRadius: 12,
                  backgroundColor: codeBg,
                  border: "1px solid rgba(255,255,255,0.1)",
                  padding: "12px 14px",
                  position: "relative",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: "#34d399",
                      textTransform: "uppercase",
                    }}
                  >
                    Body (JSON)
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => handleCopy("json-text", sampleTextJson)}
                      style={{
                        background: "rgba(255,255,255,0.08)",
                        border: "none",
                        color: "#e2e8f0",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: "0.7rem",
                        cursor: "pointer",
                      }}
                    >
                      {copiedKey === "json-text" ? "Copiado ✓" : "Copiar JSON"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy("curl-text", sampleTextCurl)}
                      style={{
                        background: "rgba(16, 185, 129, 0.2)",
                        border: "none",
                        color: "#34d399",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: "0.7rem",
                        cursor: "pointer",
                      }}
                    >
                      {copiedKey === "curl-text" ? "Copiado ✓" : "Copiar cURL"}
                    </button>
                  </div>
                </div>
                <pre
                  style={{
                    margin: 0,
                    fontSize: "0.78rem",
                    color: "#f8fafc",
                    overflowX: "auto",
                    fontFamily: "monospace",
                  }}
                >
                  {sampleTextJson}
                </pre>
              </div>
            </div>
          </div>

          {/* Coluna Direita: Playground de Teste (Texto) */}
          <div
            style={{
              padding: 22,
              borderRadius: 16,
              backgroundColor: surfaceBg,
              border: `1px solid ${borderCol}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 14,
              }}
            >
              <TerminalRoundedIcon style={{ color: "#10b981", fontSize: 20 }} />
              <Typography
                style={{ fontWeight: 800, fontSize: "0.98rem", color: textPrimary }}
              >
                Teste de Envio — Mensagem de Texto
              </Typography>
            </div>

            <Formik
              initialValues={formMessageTextData}
              enableReinitialize={true}
              onSubmit={(values, actions) => {
                setTimeout(async () => {
                  await handleSendTextMessage(values);
                  actions.setSubmitting(false);
                  actions.resetForm();
                }, 400);
              }}
            >
              {({ isSubmitting }) => (
                <Form
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 10,
                    }}
                  >
                    <Field
                      as={TextField}
                      label={i18n.t("messagesAPI.textMessage.token")}
                      name="token"
                      size="small"
                      variant="outlined"
                      fullWidth
                      required
                    />
                    <Field
                      as={TextField}
                      label={i18n.t("messagesAPI.textMessage.number")}
                      placeholder="Ex.: 5549999999999"
                      name="number"
                      size="small"
                      variant="outlined"
                      fullWidth
                      required
                    />
                  </div>

                  <Field
                    as={TextField}
                    label={i18n.t("messagesAPI.textMessage.body")}
                    placeholder="Digite a mensagem de teste..."
                    name="body"
                    multiline
                    rows={3}
                    size="small"
                    variant="outlined"
                    fullWidth
                    required
                  />

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      type="submit"
                      color="primary"
                      variant="contained"
                      disabled={isSubmitting}
                      endIcon={!isSubmitting && <SendRoundedIcon fontSize="small" />}
                    >
                      {isSubmitting ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        "Disparar Teste de Texto"
                      )}
                    </Button>
                  </div>
                </Form>
              )}
            </Formik>
          </div>
        </div>

        {/* 2. MENSAGENS DE MÍDIA: DOCUMENTAÇÃO + PLAYGROUND */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
            gap: 18,
          }}
        >
          {/* Coluna Esquerda: Especificação Técnica (Mídia) */}
          <div
            style={{
              padding: 22,
              borderRadius: 16,
              backgroundColor: surfaceBg,
              border: `1px solid ${borderCol}`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <Typography
                  style={{ fontWeight: 800, fontSize: "1.02rem", color: textPrimary }}
                >
                  2. Envio de Arquivo / Mídia
                </Typography>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    padding: "3px 9px",
                    borderRadius: 6,
                    backgroundColor: "rgba(59, 130, 246, 0.16)",
                    color: "#60a5fa",
                  }}
                >
                  POST • MULTIPART
                </span>
              </div>

              <Typography
                style={{ fontSize: "0.82rem", color: textMuted, marginBottom: 12 }}
              >
                Para enviar imagens, PDFs ou áudios, envie um payload{" "}
                <code>multipart/form-data</code> contendo os campos abaixo:
              </Typography>

              <div
                style={{
                  borderRadius: 12,
                  overflow: "hidden",
                  border: `1px solid ${borderCol}`,
                  backgroundColor: subtleBg,
                }}
              >
                {[
                  {
                    field: "number",
                    type: "Text",
                    desc: "Número com DDI + DDD (ex.: 5549999999999)",
                  },
                  {
                    field: "medias",
                    type: "File",
                    desc: "Arquivo binário anexado (PDF, PNG, JPG, MP3, etc.)",
                  },
                  {
                    field: "body",
                    type: "Text",
                    desc: "Nome do arquivo ou legenda opcional",
                  },
                ].map((row, idx) => (
                  <div
                    key={row.field}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "90px 70px 1fr",
                      padding: "8px 12px",
                      borderBottom: idx < 2 ? `1px solid ${borderCol}` : "none",
                      fontSize: "0.78rem",
                      alignItems: "center",
                    }}
                  >
                    <code style={{ color: "#10b981", fontWeight: 700 }}>
                      {row.field}
                    </code>
                    <span style={{ color: textMuted, fontWeight: 600 }}>
                      {row.type}
                    </span>
                    <span style={{ color: textPrimary }}>{row.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coluna Direita: Playground de Teste (Mídia) */}
          <div
            style={{
              padding: 22,
              borderRadius: 16,
              backgroundColor: surfaceBg,
              border: `1px solid ${borderCol}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 14,
              }}
            >
              <AttachFileRoundedIcon style={{ color: "#3b82f6", fontSize: 20 }} />
              <Typography
                style={{ fontWeight: 800, fontSize: "0.98rem", color: textPrimary }}
              >
                Teste de Envio — Arquivo / Mídia
              </Typography>
            </div>

            <Formik
              initialValues={formMessageMediaData}
              enableReinitialize={true}
              onSubmit={(values, actions) => {
                setTimeout(async () => {
                  await handleSendMediaMessage(values);
                  actions.setSubmitting(false);
                  actions.resetForm();
                  setFile({});
                  const fileEl = document.getElementById("medias");
                  if (fileEl) {
                    fileEl.files = null;
                    fileEl.value = null;
                  }
                }, 400);
              }}
            >
              {({ isSubmitting }) => (
                <Form
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 10,
                    }}
                  >
                    <Field
                      as={TextField}
                      label={i18n.t("messagesAPI.mediaMessage.token")}
                      name="token"
                      size="small"
                      variant="outlined"
                      fullWidth
                      required
                    />
                    <Field
                      as={TextField}
                      label={i18n.t("messagesAPI.mediaMessage.number")}
                      placeholder="Ex.: 5549999999999"
                      name="number"
                      size="small"
                      variant="outlined"
                      fullWidth
                      required
                    />
                  </div>

                  {/* Upload Zone estilizado */}
                  <label
                    htmlFor="medias"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 10,
                      padding: "16px 14px",
                      borderRadius: 12,
                      border: file?.[0]
                        ? "1px dashed #10b981"
                        : `1px dashed ${isDark ? "rgba(148,163,184,0.35)" : "#cbd5e1"}`,
                      backgroundColor: subtleBg,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="file"
                      name="medias"
                      id="medias"
                      required
                      onChange={(e) => setFile(e.target.files)}
                      style={{ display: "none" }}
                    />
                    {file?.[0] ? (
                      <>
                        <CheckCircleRoundedIcon
                          style={{ color: "#10b981", fontSize: 20 }}
                        />
                        <span
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            color: "#10b981",
                          }}
                        >
                          {file[0].name}
                        </span>
                      </>
                    ) : (
                      <>
                        <CloudUploadOutlinedIcon
                          style={{ color: textMuted, fontSize: 22 }}
                        />
                        <span
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 600,
                            color: textPrimary,
                          }}
                        >
                          Clique para selecionar um arquivo (Imagem, PDF, Áudio...)
                        </span>
                      </>
                    )}
                  </label>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      type="submit"
                      color="primary"
                      variant="contained"
                      disabled={isSubmitting}
                      endIcon={!isSubmitting && <SendRoundedIcon fontSize="small" />}
                    >
                      {isSubmitting ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        "Disparar Teste de Mídia"
                      )}
                    </Button>
                  </div>
                </Form>
              )}
            </Formik>
          </div>
        </div>
      </div>
    </MainContainer>
  );
};

export default MessagesAPI;

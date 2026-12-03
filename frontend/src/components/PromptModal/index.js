import React, { useState, useEffect } from "react";
import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";

import { makeStyles } from "../../styles/makeStyles";
import { green } from "@mui/material/colors";
import {
  Button,
  TextField,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  CircularProgress,
  MenuItem,
  FormControl,
  InputLabel,
  Select,
  Switch,
  InputAdornment,
  IconButton,
  Typography,
  useTheme,
} from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import PsychologyOutlinedIcon from "@mui/icons-material/PsychologyOutlined";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import RecordVoiceOverOutlinedIcon from "@mui/icons-material/RecordVoiceOverOutlined";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";

import { i18n } from "../../translate/i18n";
import QueueSelectSingle from "../../components/QueueSelectSingle";
import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(() => ({
  root: {
    display: "flex",
    flexWrap: "wrap",
  },
  btnWrapper: {
    position: "relative",
  },
  buttonProgress: {
    color: green[500],
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -12,
    marginLeft: -12,
  },
}));

const OPENAI_MODELS = [
  { id: "gpt-4o-mini", label: "GPT-4o Mini", tag: "Recomendado" },
  { id: "gpt-4o", label: "GPT-4o", tag: "Multimodal" },
  { id: "gpt-5.6-luna", label: "GPT-5.6 Luna", tag: "Econômico" },
  { id: "gpt-5.6-terra", label: "GPT-5.6 Terra", tag: "Equilibrado" },
  { id: "gpt-5.6-sol", label: "GPT-5.6 Sol", tag: "Raciocínio" },
];

const GEMINI_MODELS = [
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", tag: "Mais Recente" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", tag: "Alta Precisão" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", tag: "Econômico" },
];

const PROMPT_TEMPLATES = [
  {
    label: "💼 Atendimento Comercial",
    text: "Você é o assistente virtual comercial da nossa empresa. Seja cordial, objetivo e prestativo.\n\nObjetivos:\n1. Cumprimentar o cliente pelo nome e entender qual produto ou serviço ele procura.\n2. Apresentar os principais benefícios e tirar dúvidas sobre planos e formas de pagamento.\n3. Caso o cliente deseje fechar negócio ou falar com um consultor humano, informe que um especialista já vai atendê-lo.",
  },
  {
    label: "🛠️ Suporte Técnico",
    text: "Você é o especialista de suporte técnico nível 1 da nossa empresa.\n\nDiretrizes:\n1. Peça ao cliente uma breve descrição do problema ou mensagem de erro.\n2. Oriente o passo a passo básico de verificação com linguagem simples e clara.\n3. Nunca invente procedimentos fora da base; se o problema persistir, encaminhe para a equipe técnica.",
  },
  {
    label: "👋 Recepção & Triagem",
    text: "Você faz a recepção inicial dos clientes no WhatsApp.\n\nInstruções:\n1. Dê boas-vindas de forma simpática e pergunte como pode ajudar hoje.\n2. Identifique o assunto principal (Comercial, Financeiro ou Suporte) e colete os dados essenciais para agilizar o atendimento humano.",
  },
];

const VOICE_OPTIONS = [
  { value: "texto", label: "Apenas Texto (Sem geração de áudio)" },
  { value: "pt-BR-FranciscaNeural", label: "Voz Feminina — Francisca (Neural)" },
  { value: "pt-BR-AntonioNeural", label: "Voz Masculina — Antônio (Neural)" },
  { value: "pt-BR-BrendaNeural", label: "Voz Feminina — Brenda (Neural)" },
  { value: "pt-BR-DonatoNeural", label: "Voz Masculina — Donato (Neural)" },
  { value: "pt-BR-ElzaNeural", label: "Voz Feminina — Elza (Neural)" },
  { value: "pt-BR-FabioNeural", label: "Voz Masculina — Fábio (Neural)" },
  { value: "pt-BR-GiovannaNeural", label: "Voz Feminina — Giovanna (Neural)" },
  { value: "pt-BR-HumbertoNeural", label: "Voz Masculina — Humberto (Neural)" },
  { value: "pt-BR-JulioNeural", label: "Voz Masculina — Julio (Neural)" },
  { value: "pt-BR-LeilaNeural", label: "Voz Feminina — Leila (Neural)" },
  { value: "pt-BR-LeticiaNeural", label: "Voz Feminina — Letícia (Neural)" },
  { value: "pt-BR-ManuelaNeural", label: "Voz Feminina — Manuela (Neural)" },
  { value: "pt-BR-NicolauNeural", label: "Voz Masculina — Nicolau (Neural)" },
  { value: "pt-BR-ValerioNeural", label: "Voz Masculina — Valério (Neural)" },
  { value: "pt-BR-YaraNeural", label: "Voz Feminina — Yara (Neural)" },
];

const PromptSchema = Yup.object().shape({
  name: Yup.string()
    .min(5, "Muito curto!")
    .max(100, "Muito longo!")
    .required("Obrigatório"),
  prompt: Yup.string()
    .min(50, "Descreva pelo menos 50 caracteres nas instruções da IA")
    .required("Descreva o treinamento para Inteligência Artificial"),
  voice: Yup.string().required("Informe o modo para Voz"),
  max_tokens: Yup.number().required("Informe o número máximo de tokens"),
  temperature: Yup.number().required("Informe a temperatura"),
  queueId: Yup.number().required("Informe a fila"),
  max_messages: Yup.number().required("Informe o número máximo de mensagens"),
});

const initialState = {
  name: "",
  prompt: "",
  provider: "openai",
  model: "gpt-4o-mini",
  voice: "texto",
  voiceKey: "",
  voiceRegion: "",
  maxTokens: 300,
  temperature: 0.7,
  apiKey: "",
  isDefault: false,
  queueId: "",
  maxMessages: 10,
};

const PromptModal = ({ open, onClose, promptId }) => {
  const classes = useStyles();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  const [selectedVoice, setSelectedVoice] = useState("texto");
  const [showApiKey, setShowApiKey] = useState(false);
  const [prompt, setPrompt] = useState(initialState);

  useEffect(() => {
    const fetchPrompt = async () => {
      if (!promptId) {
        setPrompt(initialState);
        setSelectedVoice("texto");
        return;
      }
      try {
        const { data } = await api.get(`/prompt/${promptId}`);
        setPrompt((prevState) => ({
          ...prevState,
          ...data,
          queueId: data.queueId ?? "",
        }));
        setSelectedVoice(data.voice || "texto");
      } catch (err) {
        toastError(err);
      }
    };

    fetchPrompt();
  }, [promptId, open]);

  const handleClose = () => {
    setPrompt(initialState);
    setSelectedVoice("texto");
    onClose();
  };

  const handleSavePrompt = async (values) => {
    const promptData = { ...values, voice: selectedVoice };
    if (!values.queueId) {
      toastError("Selecione a fila de atendimento para este prompt.");
      return;
    }
    try {
      if (promptId) {
        await api.put(`/prompt/${promptId}`, promptData);
      } else {
        await api.post("/prompt", promptData);
      }
      toast.success(i18n.t("promptModal.success"));
      handleClose();
    } catch (err) {
      toastError(err);
    }
  };

  const sectionBg = isDark ? "rgba(15, 23, 42, 0.65)" : "#f8fafc";
  const cardBg = isDark ? "rgba(30, 41, 59, 0.65)" : "#ffffff";
  const borderCol = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const textPrimary = isDark ? "#f8fafc" : "#0f172a";
  const textMuted = isDark ? "#94a3b8" : "#64748b";

  return (
    <div className={classes.root}>
      <Dialog
        open={open}
        onClose={handleClose}
        maxWidth="md"
        scroll="paper"
        fullWidth
      >
        <DialogTitle
          id="form-dialog-title"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "16px 24px",
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              backgroundColor: "rgba(16, 185, 129, 0.16)",
              color: "#10b981",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AutoAwesomeRoundedIcon fontSize="small" />
          </span>
          <div>
            <div style={{ fontWeight: 800, fontSize: "1.05rem", lineHeight: 1.2 }}>
              {promptId
                ? i18n.t("promptModal.title.edit")
                : i18n.t("promptModal.title.add")}
            </div>
            <div
              style={{
                fontSize: "0.76rem",
                fontWeight: 500,
                color: textMuted,
                marginTop: 2,
              }}
            >
              Configure o provedor de IA, instruções do assistente e fila vinculada.
            </div>
          </div>
        </DialogTitle>

        <Formik
          initialValues={prompt}
          enableReinitialize={true}
          validationSchema={PromptSchema}
          onSubmit={(values, actions) => {
            setTimeout(() => {
              handleSavePrompt(values);
              actions.setSubmitting(false);
            }, 400);
          }}
        >
          {({ touched, errors, isSubmitting, values, setFieldValue }) => {
            const activeModels =
              values.provider === "gemini" ? GEMINI_MODELS : OPENAI_MODELS;

            return (
              <Form style={{ width: "100%" }}>
                <DialogContent
                  dividers
                  style={{
                    padding: "20px 24px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 18,
                  }}
                >
                  {/* SEÇÃO 1: IDENTIFICAÇÃO, PROVEDOR E CHAVE */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      backgroundColor: sectionBg,
                      border: `1px solid ${borderCol}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <KeyRoundedIcon style={{ fontSize: 18, color: "#10b981" }} />
                      <Typography
                        style={{
                          fontWeight: 700,
                          fontSize: "0.86rem",
                          color: textPrimary,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        1. Identificação, Provedor & Modelo
                      </Typography>
                    </div>

                    <Field
                      as={TextField}
                      label={i18n.t("promptModal.form.name")}
                      placeholder="Ex.: Assistente Comercial, Triagem Suporte..."
                      name="name"
                      size="small"
                      error={touched.name && Boolean(errors.name)}
                      helperText={touched.name && errors.name}
                      variant="outlined"
                      fullWidth
                    />

                    {/* Cards Seletores de Provedor (OpenAI vs Gemini) */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                        gap: 10,
                      }}
                    >
                      {[
                        {
                          id: "openai",
                          title: "OpenAI (ChatGPT)",
                          desc: "Modelos GPT-4o Mini, GPT-4o e família GPT-5.6",
                          accent: "#10b981",
                          defaultModel: "gpt-4o-mini",
                        },
                        {
                          id: "gemini",
                          title: "Google Gemini",
                          desc: "Modelos Gemini 3.6 Flash e Gemini 2.5 Pro",
                          accent: "#3b82f6",
                          defaultModel: "gemini-3.6-flash",
                        },
                      ].map((prov) => {
                        const isSelected = (values.provider || "openai") === prov.id;
                        return (
                          <div
                            key={prov.id}
                            onClick={() => {
                              setFieldValue("provider", prov.id);
                              setFieldValue("model", prov.defaultModel);
                            }}
                            style={{
                              padding: "12px 14px",
                              borderRadius: 12,
                              backgroundColor: isSelected
                                ? `${prov.accent}16`
                                : cardBg,
                              border: isSelected
                                ? `1px solid ${prov.accent}`
                                : `1px solid ${borderCol}`,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                              transition: "all 0.15s ease",
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: "0.88rem",
                                  color: isSelected ? prov.accent : textPrimary,
                                }}
                              >
                                {prov.title}
                              </div>
                              <div
                                style={{
                                  fontSize: "0.74rem",
                                  color: textMuted,
                                  marginTop: 2,
                                }}
                              >
                                {prov.desc}
                              </div>
                            </div>
                            {isSelected && (
                              <CheckCircleRoundedIcon
                                style={{ color: prov.accent, fontSize: 20 }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Pílulas rápidas de modelos pré-definidos */}
                    <div>
                      <div
                        style={{
                          fontSize: "0.74rem",
                          fontWeight: 600,
                          color: textMuted,
                          marginBottom: 6,
                        }}
                      >
                        Escolha um modelo sugerido ou digite o identificador abaixo:
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {activeModels.map((m) => {
                          const active = values.model === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setFieldValue("model", m.id)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                padding: "5px 11px",
                                borderRadius: 8,
                                border: active
                                  ? "1px solid #10b981"
                                  : `1px solid ${borderCol}`,
                                backgroundColor: active
                                  ? "rgba(16, 185, 129, 0.16)"
                                  : cardBg,
                                color: active ? "#10b981" : textPrimary,
                                fontSize: "0.76rem",
                                fontWeight: active ? 700 : 600,
                                cursor: "pointer",
                              }}
                            >
                              <span>{m.label}</span>
                              <span
                                style={{
                                  fontSize: "0.65rem",
                                  opacity: 0.75,
                                  padding: "1px 5px",
                                  borderRadius: 4,
                                  backgroundColor: isDark
                                    ? "rgba(255,255,255,0.06)"
                                    : "#f1f5f9",
                                }}
                              >
                                {m.tag}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                        gap: 12,
                      }}
                    >
                      <Field
                        as={TextField}
                        label="Identificador Exato do Modelo"
                        name="model"
                        size="small"
                        placeholder={
                          values.provider === "gemini"
                            ? "Ex: gemini-3.6-flash"
                            : "Ex: gpt-4o-mini"
                        }
                        variant="outlined"
                        fullWidth
                      />

                      <Field
                        as={TextField}
                        label={i18n.t("promptModal.form.apikey")}
                        name="apiKey"
                        size="small"
                        type={showApiKey ? "text" : "password"}
                        error={touched.apiKey && Boolean(errors.apiKey)}
                        placeholder={
                          promptId
                            ? "•••••••• (em branco mantém a chave atual)"
                            : "Cole sua chave de API aqui..."
                        }
                        helperText={touched.apiKey && errors.apiKey}
                        variant="outlined"
                        fullWidth
                        slotProps={{
                          input: {
                            endAdornment: (
                              <InputAdornment position="end">
                                <IconButton
                                  size="small"
                                  onClick={() => setShowApiKey(!showApiKey)}
                                >
                                  {showApiKey ? (
                                    <VisibilityOff fontSize="small" />
                                  ) : (
                                    <Visibility fontSize="small" />
                                  )}
                                </IconButton>
                              </InputAdornment>
                            ),
                          },
                        }}
                      />
                    </div>
                  </div>

                  {/* SEÇÃO 2: INSTRUÇÕES DO ASSISTENTE (PROMPT) */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      backgroundColor: sectionBg,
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
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <PsychologyOutlinedIcon
                          style={{ fontSize: 20, color: "#8b5cf6" }}
                        />
                        <Typography
                          style={{
                            fontWeight: 700,
                            fontSize: "0.86rem",
                            color: textPrimary,
                            textTransform: "uppercase",
                            letterSpacing: "0.04em",
                          }}
                        >
                          2. Treinamento & Instruções da IA (Prompt)
                        </Typography>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {PROMPT_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() => setFieldValue("prompt", tpl.text)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: 7,
                              border: `1px solid ${borderCol}`,
                              backgroundColor: cardBg,
                              color: textPrimary,
                              fontSize: "0.72rem",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Field
                      as={TextField}
                      label={i18n.t("promptModal.form.prompt")}
                      placeholder="Descreva quem é o assistente, o tom de voz, produtos/serviços da empresa e regras de atendimento..."
                      name="prompt"
                      error={touched.prompt && Boolean(errors.prompt)}
                      helperText={
                        (touched.prompt && errors.prompt) ||
                        `${(values.prompt || "").length} caracteres (mínimo 50)`
                      }
                      variant="outlined"
                      fullWidth
                      rows={7}
                      multiline={true}
                    />
                  </div>

                  {/* SEÇÃO 3: VINCULAÇÃO DE FILA & PARÂMETROS */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      backgroundColor: sectionBg,
                      border: `1px solid ${borderCol}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <TuneRoundedIcon style={{ fontSize: 19, color: "#3b82f6" }} />
                      <Typography
                        style={{
                          fontWeight: 700,
                          fontSize: "0.86rem",
                          color: textPrimary,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        3. Fila de Atendimento & Parâmetros de Geração
                      </Typography>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                        gap: 12,
                        alignItems: "center",
                      }}
                    >
                      <QueueSelectSingle />

                      <div
                        onClick={() =>
                          setFieldValue("isDefault", !values.isDefault)
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 12px",
                          borderRadius: 10,
                          backgroundColor: cardBg,
                          border: values.isDefault
                            ? "1px solid rgba(16, 185, 129, 0.45)"
                            : `1px solid ${borderCol}`,
                          cursor: "pointer",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: "0.82rem",
                              color: textPrimary,
                            }}
                          >
                            Prompt Padrão da Empresa
                          </div>
                          <div style={{ fontSize: "0.7rem", color: textMuted }}>
                            Usado quando a fila ou conexão não tiver IA própria.
                          </div>
                        </div>
                        <Switch
                          size="small"
                          color="primary"
                          checked={Boolean(values.isDefault)}
                          onChange={(e) =>
                            setFieldValue("isDefault", e.target.checked)
                          }
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                        gap: 12,
                      }}
                    >
                      <Field
                        as={TextField}
                        label={i18n.t("promptModal.form.temperature")}
                        name="temperature"
                        size="small"
                        type="number"
                        inputProps={{ step: "0.1", min: "0", max: "2" }}
                        error={
                          touched.temperature && Boolean(errors.temperature)
                        }
                        helperText={
                          (touched.temperature && errors.temperature) ||
                          "0.2 = preciso | 1.0 = criativo"
                        }
                        variant="outlined"
                        fullWidth
                      />
                      <Field
                        as={TextField}
                        label={i18n.t("promptModal.form.max_tokens")}
                        name="maxTokens"
                        size="small"
                        type="number"
                        error={touched.maxTokens && Boolean(errors.maxTokens)}
                        helperText={
                          (touched.maxTokens && errors.maxTokens) ||
                          "Tamanho máx. da resposta"
                        }
                        variant="outlined"
                        fullWidth
                      />
                      <Field
                        as={TextField}
                        label={i18n.t("promptModal.form.max_messages")}
                        name="maxMessages"
                        size="small"
                        type="number"
                        error={
                          touched.maxMessages && Boolean(errors.maxMessages)
                        }
                        helperText={
                          (touched.maxMessages && errors.maxMessages) ||
                          "Mensagens lidas do contexto"
                        }
                        variant="outlined"
                        fullWidth
                      />
                    </div>
                  </div>

                  {/* SEÇÃO 4: SÍNTESE DE VOZ (OPCIONAL) */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      backgroundColor: sectionBg,
                      border: `1px solid ${borderCol}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <RecordVoiceOverOutlinedIcon
                        style={{ fontSize: 19, color: "#f59e0b" }}
                      />
                      <Typography
                        style={{
                          fontWeight: 700,
                          fontSize: "0.86rem",
                          color: textPrimary,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        4. Resposta em Voz / Áudio (Opcional)
                      </Typography>
                    </div>

                    <FormControl fullWidth size="small" variant="outlined">
                      <InputLabel id="voice-select-label">
                        {i18n.t("promptModal.form.voice")}
                      </InputLabel>
                      <Select
                        id="type-select"
                        label={i18n.t("promptModal.form.voice")}
                        labelId="voice-select-label"
                        name="voice"
                        value={selectedVoice ?? "texto"}
                        onChange={(e) => setSelectedVoice(e.target.value)}
                      >
                        {VOICE_OPTIONS.map((v) => (
                          <MenuItem key={v.value} value={v.value}>
                            {v.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>

                    {selectedVoice !== "texto" && (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(220px, 1fr))",
                          gap: 12,
                        }}
                      >
                        <Field
                          as={TextField}
                          label={i18n.t("promptModal.form.voiceKey")}
                          placeholder="Chave Azure Speech Services"
                          name="voiceKey"
                          size="small"
                          error={touched.voiceKey && Boolean(errors.voiceKey)}
                          helperText={touched.voiceKey && errors.voiceKey}
                          variant="outlined"
                          fullWidth
                        />
                        <Field
                          as={TextField}
                          label={i18n.t("promptModal.form.voiceRegion")}
                          placeholder="Ex.: brazilsouth, eastus"
                          name="voiceRegion"
                          size="small"
                          error={
                            touched.voiceRegion && Boolean(errors.voiceRegion)
                          }
                          helperText={touched.voiceRegion && errors.voiceRegion}
                          variant="outlined"
                          fullWidth
                        />
                      </div>
                    )}
                  </div>
                </DialogContent>

                <DialogActions style={{ padding: "12px 24px", gap: 8 }}>
                  <Button
                    onClick={handleClose}
                    disabled={isSubmitting}
                    variant="outlined"
                    style={{
                      borderColor: "rgba(148, 163, 184, 0.35)",
                      color: "inherit",
                    }}
                  >
                    {i18n.t("promptModal.buttons.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    color="primary"
                    disabled={isSubmitting}
                    variant="contained"
                    className={classes.btnWrapper}
                  >
                    {promptId
                      ? i18n.t("promptModal.buttons.okEdit")
                      : i18n.t("promptModal.buttons.okAdd")}
                    {isSubmitting && (
                      <CircularProgress
                        size={24}
                        className={classes.buttonProgress}
                      />
                    )}
                  </Button>
                </DialogActions>
              </Form>
            );
          }}
        </Formik>
      </Dialog>
    </div>
  );
};

export default PromptModal;

import React, { useState, useEffect } from "react";
import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";

import { makeStyles } from "../../styles/makeStyles";
import { useTheme } from "@mui/material/styles";
import { green } from "@mui/material/colors";

import {
  Dialog,
  DialogContent,
  DialogTitle,
  Button,
  DialogActions,
  CircularProgress,
  TextField,
  Switch,
  FormControlLabel,
  Grid,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from "@mui/material";

import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import toastError from "../../errors/toastError";
import QueueSelect from "../QueueSelect";

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexWrap: "wrap",
  },

  multFieldLine: {
    display: "flex",
    "& > *:not(:last-child)": {
      marginRight: theme.spacing(1),
    },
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

  sectionTitle: {
    fontSize: "0.75rem",
    fontWeight: 700,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: theme.palette.textPrimary,
    margin: theme.spacing(3, 0, 1),
  },

  firstSectionTitle: {
    marginTop: 0,
  },

  sectionHelperText: {
    fontSize: "0.8rem",
    color: theme.mode === "light" ? "#64748b" : "#94a3b8",
    margin: theme.spacing(0, 0, 1.5),
  },
}));

const SessionSchema = Yup.object().shape({
  name: Yup.string()
    .min(2, "Too Short!")
    .max(50, "Too Long!")
    .required("Required"),
});

const WhatsAppModal = ({ open, onClose, whatsAppId }) => {
  const classes = useStyles();
  const theme = useTheme();
  const initialState = {
    name: "",
    greetingMessage: "",
    complationMessage: "",
    outOfHoursMessage: "",
    ratingMessage: "",
    isDefault: false,
    token: "",
    provider: "baileys",
    phoneNumberId: "",
    wabaId: "",
    apiVersion: "",
    metaAppSecret: "",
    expiresInactiveMessage: "",
    contactsVisibility: "company",
    expiresTicket: 0,
    timeUseBotQueues: 0,
    maxUseBotQueues: 3
  };
  const [whatsApp, setWhatsApp] = useState(initialState);
  const [selectedQueueIds, setSelectedQueueIds] = useState([]);
  const [queues, setQueues] = useState([]);
  const [selectedQueueId, setSelectedQueueId] = useState(null);
  const [selectedPrompt, setSelectedPrompt] = useState(null);
  const [prompts, setPrompts] = useState([]);
  
  useEffect(() => {
    const fetchSession = async () => {
      if (!whatsAppId) return;

      try {
        const { data } = await api.get(`whatsapp/${whatsAppId}?session=0`);
        // App Secret nunca volta do servidor: o campo começa vazio (= manter).
        setWhatsApp({ ...data, metaAppSecret: "" });

        const whatsQueueIds = data.queues?.map((queue) => queue.id);
        setSelectedQueueIds(whatsQueueIds);
        setSelectedQueueId(data.transferQueueId);
        setSelectedPrompt(data.promptId);
      } catch (err) {
        toastError(err);
      }
    };
    fetchSession();
  }, [whatsAppId]);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/prompt");
        setPrompts(data.prompts);
      } catch (err) {
        toastError(err);
      }
    })();
  }, [whatsAppId]);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/queue");
        setQueues(data);
      } catch (err) {
        toastError(err);
      }
    })();
  }, []);

  const handleSaveWhatsApp = async (values) => {
    const whatsappData = {
      ...values,
      queueIds: selectedQueueIds,
      transferQueueId: selectedQueueId,
      promptId: selectedPrompt ? selectedPrompt : null
    };
    delete whatsappData["queues"];
    delete whatsappData["session"];
    // Campos só de leitura; App Secret vazio = manter o atual.
    delete whatsappData["hasMetaAppSecret"];
    delete whatsappData["metaVerifyToken"];
    if (!whatsappData.metaAppSecret) delete whatsappData["metaAppSecret"];
    // Token vazio = manter o atual (a tela não recebe o token salvo; antes,
    // salvar a conexão de novo apagava o token e a API parava).
    delete whatsappData["hasToken"];
    if (!whatsappData.token) delete whatsappData["token"];

    try {
      if (whatsAppId) {
        await api.put(`/whatsapp/${whatsAppId}`, whatsappData);
      } else {
        await api.post("/whatsapp", whatsappData);
      }
      toast.success(i18n.t("whatsappModal.success"));
      handleClose();
    } catch (err) {
      toastError(err);
    }
  };

  const handleChangeQueue = (e) => {
    setSelectedQueueIds(e);
    setSelectedPrompt(null);
  };

  const handleChangePrompt = (e) => {
    setSelectedPrompt(e.target.value);
    setSelectedQueueIds([]);
  };

  const handleClose = () => {
    onClose();
    setWhatsApp(initialState);
    setSelectedQueueId(null);
    setSelectedQueueIds([]);
  };

  return (
    <div className={classes.root}>
      <Dialog
        open={open}
        onClose={handleClose}
        maxWidth="md"
        fullWidth
        scroll="paper"
      >
        <DialogTitle>
          {whatsAppId
            ? i18n.t("whatsappModal.title.edit")
            : i18n.t("whatsappModal.title.add")}
        </DialogTitle>
        <Formik
          initialValues={whatsApp}
          enableReinitialize={true}
          validationSchema={SessionSchema}
          onSubmit={(values, actions) => {
            setTimeout(() => {
              handleSaveWhatsApp(values);
              actions.setSubmitting(false);
            }, 400);
          }}
        >
          {({ values, touched, errors, isSubmitting, setFieldValue }) => (
            <Form>
              <DialogContent dividers>
                <div className={`${classes.sectionTitle} ${classes.firstSectionTitle}`}>
                  Informações Gerais
                </div>
                <div className={classes.multFieldLine}>
                  <Grid spacing={2} container>
                    <Grid
                      size={{
                        xs: 12,
                        sm: 6
                      }}>
                      <Field
                        as={TextField}
                        label={i18n.t("whatsappModal.form.name")}
                        autoFocus
                        name="name"
                        error={touched.name && Boolean(errors.name)}
                        helperText={touched.name && errors.name}
                        variant="outlined"
                        margin="dense"
                        fullWidth
                      />
                    </Grid>
                    <Grid
                      size={{
                        xs: 12,
                        sm: 4
                      }}>
                      <FormControl fullWidth margin="dense" variant="outlined">
                        <InputLabel>Canal / Provedor</InputLabel>
                        <Select
                          label="Canal / Provedor"
                          name="provider"
                          value={values.provider || "baileys"}
                          onChange={(e) => setFieldValue("provider", e.target.value)}
                        >
                          <MenuItem value="baileys">WhatsApp Web (Baileys / QR Code)</MenuItem>
                          <MenuItem value="meta_cloud">WhatsApp Cloud API (Meta Oficial)</MenuItem>
                          <MenuItem value="fake">Número de Teste (simulação interna)</MenuItem>
                        </Select>
                      </FormControl>
                    </Grid>
                    <Grid
                      style={{ paddingTop: 15 }}
                      size={{
                        xs: 12,
                        sm: 2
                      }}>
                      <FormControlLabel
                        control={
                          <Field
                            as={Switch}
                            color="primary"
                            name="isDefault"
                            checked={values.isDefault}
                          />
                        }
                        label={i18n.t("whatsappModal.form.default")}
                      />
                    </Grid>
                  </Grid>
                </div>

                {values.provider === "meta_cloud" && (
                  <div style={{ marginTop: 10, padding: 15, border: "1px solid #128c7e", borderRadius: 8, backgroundColor: theme.mode === "light" ? "#f0faf8" : "#0a2e2a" }}>
                    <h4 style={{ margin: "0 0 10px 0", color: theme.mode === "light" ? "#128c7e" : "#5eead4" }}>⚙️ Configuração WhatsApp Cloud API (Oficial da Meta)</h4>
                    <Grid spacing={2} container>
                      <Grid
                        size={{
                          xs: 12,
                          sm: 6
                        }}>
                        <Field
                          as={TextField}
                          label="Phone Number ID"
                          name="phoneNumberId"
                          placeholder="Ex: 102938475610293"
                          variant="outlined"
                          margin="dense"
                          fullWidth
                        />
                      </Grid>
                      <Grid
                        size={{
                          xs: 12,
                          sm: 6
                        }}>
                        <Field
                          as={TextField}
                          label="WABA ID (WhatsApp Business Account)"
                          name="wabaId"
                          placeholder="Ex: 987654321098765"
                          variant="outlined"
                          margin="dense"
                          fullWidth
                        />
                      </Grid>
                      <Grid
                        size={{
                          xs: 12,
                          sm: 12
                        }}>
                        <Field
                          as={TextField}
                          label="Permanent Access Token da Meta"
                          name="token"
                          type="password"
                          placeholder="EAAG..."
                          variant="outlined"
                          margin="dense"
                          fullWidth
                        />
                      </Grid>
                      <Grid
                        size={{
                          xs: 12,
                          sm: 12
                        }}>
                        <Field
                          as={TextField}
                          label="App Secret do app da Meta (só se o número estiver num app seu)"
                          name="metaAppSecret"
                          type="password"
                          placeholder={values.hasMetaAppSecret ? "•••••••• (configurado — preencha só para trocar)" : "Chave Secreta do Aplicativo"}
                          helperText="Necessário quando o número está num app criado na SUA conta da Meta: o HactoWhats usa para confirmar que os webhooks vieram da Meta. Conexões feitas pelo botão Conectar com Facebook não precisam."
                          variant="outlined"
                          margin="dense"
                          fullWidth
                        />
                      </Grid>
                    </Grid>
                    <div style={{ fontSize: "12px", color: theme.mode === "light" ? "#334155" : "#cbd5e1", marginTop: 8, lineHeight: 1.6 }}>
                      <strong>Webhook para cadastrar no app da Meta</strong> (Casos de uso → WhatsApp → Configuração):
                      <br />
                      URL de callback: <code style={{ userSelect: "all" }}>{import.meta.env.REACT_APP_BACKEND_URL || "https://sua-api.com"}/webhooks/meta/whatsapp</code>
                      <br />
                      Verificar token:{" "}
                      {values.metaVerifyToken ? (
                        <code style={{ userSelect: "all" }}>{values.metaVerifyToken}</code>
                      ) : (
                        <em>gerado ao salvar a conexão — abra de novo para copiar</em>
                      )}
                      <br />
                      Assine o campo <code>messages</code>. Passo a passo completo no menu <strong>Guia de conexão</strong>.
                    </div>
                  </div>
                )}

                {values.provider === "fake" && (
                  <div style={{ marginTop: 10, padding: 15, border: "1px solid #7c3aed", borderRadius: 8, backgroundColor: theme.mode === "light" ? "#f5f3ff" : "#241b3d" }}>
                    <h4 style={{ margin: "0 0 10px 0", color: theme.mode === "light" ? "#7c3aed" : "#c4b5fd" }}>🧪 Número de Teste</h4>
                    <p style={{ fontSize: "13px", margin: 0, color: theme.mode === "light" ? "#4c1d95" : "#ddd6fe" }}>
                      Conexão simulada: nunca fala com o WhatsApp real, então não corre risco de bloqueio.
                      Ela aparece conectada imediatamente (sem QR code) e você pode enviar/receber mensagens de teste
                      pela tela <strong>Simulador</strong>, disparando filas, chatbot e fluxos normalmente.
                    </p>
                  </div>
                )}
                <div className={classes.sectionTitle}>
                  Mensagens Automáticas
                </div>
                <Grid spacing={2} container>
                  <Grid
                    size={{
                      xs: 12,
                      sm: 6
                    }}>
                    <Field
                      as={TextField}
                      label={i18n.t("queueModal.form.greetingMessage")}
                      type="greetingMessage"
                      multiline
                      rows={3}
                      fullWidth
                      name="greetingMessage"
                      error={
                        touched.greetingMessage && Boolean(errors.greetingMessage)
                      }
                      helperText={
                        touched.greetingMessage && errors.greetingMessage
                      }
                      variant="outlined"
                      margin="dense"
                    />
                  </Grid>
                  <Grid
                    size={{
                      xs: 12,
                      sm: 6
                    }}>
                    <Field
                      as={TextField}
                      label={i18n.t("queueModal.form.complationMessage")}
                      type="complationMessage"
                      multiline
                      rows={3}
                      fullWidth
                      name="complationMessage"
                      error={
                        touched.complationMessage &&
                        Boolean(errors.complationMessage)
                      }
                      helperText={
                        touched.complationMessage && errors.complationMessage
                      }
                      variant="outlined"
                      margin="dense"
                    />
                  </Grid>
                  <Grid
                    size={{
                      xs: 12,
                      sm: 6
                    }}>
                    <Field
                      as={TextField}
                      label={i18n.t("queueModal.form.outOfHoursMessage")}
                      type="outOfHoursMessage"
                      multiline
                      rows={3}
                      fullWidth
                      name="outOfHoursMessage"
                      error={
                        touched.outOfHoursMessage &&
                        Boolean(errors.outOfHoursMessage)
                      }
                      helperText={
                        touched.outOfHoursMessage && errors.outOfHoursMessage
                      }
                      variant="outlined"
                      margin="dense"
                    />
                  </Grid>
                  <Grid
                    size={{
                      xs: 12,
                      sm: 6
                    }}>
                    <Field
                      as={TextField}
                      label={i18n.t("queueModal.form.ratingMessage")}
                      type="ratingMessage"
                      multiline
                      rows={3}
                      fullWidth
                      name="ratingMessage"
                      error={
                        touched.ratingMessage && Boolean(errors.ratingMessage)
                      }
                      helperText={touched.ratingMessage && errors.ratingMessage}
                      variant="outlined"
                      margin="dense"
                    />
                  </Grid>
                </Grid>

                <div className={classes.sectionTitle}>
                  Filas, Token e Prompt
                </div>
                {values.provider !== "meta_cloud" && values.provider !== "fake" && (
                  <Grid spacing={2} container>
                    <Grid
                      size={{
                        xs: 12,
                        sm: 6
                      }}>
                      <Field
                        as={TextField}
                        label="Token da API de mensagens"
                        type="text"
                        fullWidth
                        name="token"
                        variant="outlined"
                        margin="dense"
                        placeholder={values.hasToken ? "Configurado — deixe vazio para manter" : "Sem token: API desativada"}
                        helperText={
                          values.token
                            ? "Copie e guarde este token antes de salvar: depois ele não é mostrado de novo."
                            : values.hasToken
                              ? "Token configurado. Para trocar, gere um novo."
                              : "Mínimo de 16 caracteres. Use \"Gerar token\"."
                        }
                      />
                    </Grid>
                    <Grid
                      size={{
                        xs: 12,
                        sm: 6
                      }}
                      style={{ display: "flex", alignItems: "center" }}>
                      <Button
                        variant="outlined"
                        onClick={() => {
                          const bytes = new Uint8Array(24);
                          window.crypto.getRandomValues(bytes);
                          setFieldValue(
                            "token",
                            Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
                          );
                        }}
                      >
                        Gerar token
                      </Button>
                    </Grid>
                  </Grid>
                )}
                <QueueSelect
                  selectedQueueIds={selectedQueueIds}
                  onChange={(selectedIds) => handleChangeQueue(selectedIds)}
                />
                <FormControl fullWidth margin="dense" variant="outlined">
                  <InputLabel>Contatos desta conexão visíveis para</InputLabel>
                  <Select
                    label="Contatos desta conexão visíveis para"
                    name="contactsVisibility"
                    value={values.contactsVisibility || "company"}
                    onChange={(e) => setFieldValue("contactsVisibility", e.target.value)}
                  >
                    <MenuItem value="company">Toda a empresa</MenuItem>
                    <MenuItem value="queues">
                      Somente quem atende as filas desta conexão (e administradores)
                    </MenuItem>
                  </Select>
                </FormControl>
                <FormControl
                  margin="dense"
                  variant="outlined"
                  fullWidth
                >
                  <InputLabel>
                    {i18n.t("whatsappModal.form.prompt")}
                  </InputLabel>
                  <Select
                    labelId="dialog-select-prompt-label"
                    id="dialog-select-prompt"
                    name="promptId"
                    value={selectedPrompt || ""}
                    onChange={handleChangePrompt}
                    label={i18n.t("whatsappModal.form.prompt")}
                    fullWidth
                    MenuProps={{
                      anchorOrigin: {
                        vertical: "bottom",
                        horizontal: "left",
                      },
                      transformOrigin: {
                        vertical: "top",
                        horizontal: "left",
                      },
                      getContentAnchorEl: null,
                    }}
                  >
                    {prompts.map((prompt) => (
                      <MenuItem
                        key={prompt.id}
                        value={prompt.id}
                      >
                        {prompt.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <div>
                  <div className={classes.sectionTitle}>{i18n.t("whatsappModal.form.queueRedirection")}</div>
                  <p className={classes.sectionHelperText}>{i18n.t("whatsappModal.form.queueRedirectionDesc")}</p>
				<Grid container spacing={2}>
                  <Grid
                    size={{
                      sm: 6
                    }}>
                    <Field
                      fullWidth
                      type="number"
                      as={TextField}
                      label='Transferir após x (minutos)'
                      name="timeToTransfer"
                      error={touched.timeToTransfer && Boolean(errors.timeToTransfer)}
                      helperText={touched.timeToTransfer && errors.timeToTransfer}
                      variant="outlined"
                      margin="dense"
                      className={classes.textField}
                      slotProps={{ inputLabel: { shrink: true } }}
                    />

                  </Grid>

                  <Grid
                    size={{
                      sm: 6
                    }}>
                    <QueueSelect
                      selectedQueueIds={selectedQueueId}
                      onChange={(selectedId) => {
                        setSelectedQueueId(selectedId)
                      }}
                      multiple={false}
                      title={'Fila de Transferência'}
                    />
                  </Grid>

                  </Grid>
                  <Grid spacing={2} container>
                    {/* ENCERRAR CHATS ABERTOS APÓS X HORAS */}
                    <Grid
                      size={{
                        xs: 12,
                        md: 12
                      }}>
                      <Field
                        as={TextField}
                        label={i18n.t("whatsappModal.form.expiresTicket")}
                        fullWidth
                        name="expiresTicket"
                        variant="outlined"
                        margin="dense"
                        error={touched.expiresTicket && Boolean(errors.expiresTicket)}
                        helperText={touched.expiresTicket && errors.expiresTicket}
                      />
                    </Grid>
                  </Grid>
                  {/* MENSAGEM POR INATIVIDADE*/}
                  <div>
                    <Field
                      as={TextField}
                      label={i18n.t("whatsappModal.form.expiresInactiveMessage")}
                      multiline
                      rows={4}
                      fullWidth
                      name="expiresInactiveMessage"
                      error={touched.expiresInactiveMessage && Boolean(errors.expiresInactiveMessage)}
                      helperText={touched.expiresInactiveMessage && errors.expiresInactiveMessage}
                      variant="outlined"
                      margin="dense"
                    />
                  </div>
                </div>
              </DialogContent>
              <DialogActions>
                <Button
                  onClick={handleClose}
                  color="secondary"
                  disabled={isSubmitting}
                  variant="outlined"
                >
                  {i18n.t("whatsappModal.buttons.cancel")}
                </Button>
                <Button
                  type="submit"
                  color="primary"
                  disabled={isSubmitting}
                  variant="contained"
                  className={classes.btnWrapper}
                >
                  {whatsAppId
                    ? i18n.t("whatsappModal.buttons.okEdit")
                    : i18n.t("whatsappModal.buttons.okAdd")}
                  {isSubmitting && (
                    <CircularProgress
                      size={24}
                      className={classes.buttonProgress}
                    />
                  )}
                </Button>
              </DialogActions>
            </Form>
          )}
        </Formik>
      </Dialog>
    </div>
  );
};

export default React.memo(WhatsAppModal);

import React, { useState, useEffect, useContext, useRef } from "react";
import useMediaQuery from "@mui/material/useMediaQuery";
import "emoji-mart/css/emoji-mart.css";
import { Picker } from "emoji-mart";
import MicRecorder from "mic-recorder-to-mp3";
import clsx from "clsx";
import { isNil } from "lodash";
import { Reply } from "@mui/icons-material";
import { makeStyles } from "../../styles/makeStyles";
import Paper from "@mui/material/Paper";
import InputBase from "@mui/material/InputBase";
import CircularProgress from "@mui/material/CircularProgress";
import { green, grey } from "@mui/material/colors";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import IconButton from "@mui/material/IconButton";
import MoodIcon from "@mui/icons-material/Mood";
import SendIcon from "@mui/icons-material/Send";
import CancelIcon from "@mui/icons-material/Cancel";
import ClearIcon from "@mui/icons-material/Clear";
import MicIcon from "@mui/icons-material/Mic";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutlineOutlined";
import HighlightOffIcon from "@mui/icons-material/HighlightOff";
import LockIcon from "@mui/icons-material/Lock";
import { toast } from "react-toastify";
import { FormControlLabel, Switch } from "@mui/material";
import Autocomplete from "@mui/material/Autocomplete";
import { isString, isEmpty, isObject, has } from "lodash";

import { i18n } from "../../translate/i18n";
import api from "../../services/api";
import axios from "axios";

import RecordingTimer from "./RecordingTimer";
import { ReplyMessageContext } from "../../context/ReplyingMessage/ReplyingMessageContext";
import { ForwardMessageContext } from "../../context/ForwarMessage/ForwardMessageContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import toastError from "../../errors/toastError";

import Compressor from 'compressorjs';
import MediaPreview from "./MediaPreview";

import useQuickMessages from "../../hooks/useQuickMessages";
import MetaTemplateModal from "../MetaTemplateModal";

const META_PROVIDERS = ["meta_cloud", "meta"];
const META_WINDOW_REFRESH_MS = 30 * 1000;

const formatWindowExpiry = (expiresAt) => {
  if (!expiresAt) return "";
  const date = new Date(expiresAt);
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

const Mp3Recorder = new MicRecorder({ bitRate: 128 });

const useStyles = makeStyles((theme) => ({
  mainWrapper: {
    backgroundColor: theme.palette.bordabox, //DARK MODE//
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    borderTop: "1px solid rgba(0, 0, 0, 0.12)",
  },

  metaWindowBanner: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "6px 12px",
    fontSize: 12.5,
    color: theme.palette.mode === "dark" ? "#a7f3d0" : "#065f46",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.12)" : "#ecfdf5",
    borderBottom: "1px solid rgba(16, 185, 129, 0.25)",
  },
  metaWindowBannerClosed: {
    color: theme.palette.mode === "dark" ? "#fde68a" : "#92400e",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(245, 158, 11, 0.14)" : "#fffbeb",
    borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
  },
  metaWindowAction: {
    flexShrink: 0,
    border: "1px solid currentColor",
    background: "transparent",
    color: "inherit",
    borderRadius: 999,
    padding: "3px 10px",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    "&:disabled": { opacity: 0.5, cursor: "default" },
  },

  composerTabs: {
    display: "flex",
    width: "100%",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(15, 23, 42, 0.6)" : "rgba(241, 245, 249, 0.8)",
    padding: "4px 12px 0 12px",
    gap: 6,
    borderBottom: theme.palette.mode === "dark" ? "1px solid rgba(255, 255, 255, 0.05)" : "1px solid rgba(0, 0, 0, 0.05)",
  },

  composerTab: {
    border: "none",
    background: "transparent",
    padding: "6px 14px",
    fontSize: "0.78rem",
    fontWeight: 600,
    cursor: "pointer",
    borderRadius: "8px 8px 0 0",
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    display: "flex",
    alignItems: "center",
    gap: 6,
    transition: "all 0.15s ease",
    "&.active": {
      backgroundColor: theme.palette.mode === "dark" ? "#1e293b" : "#ffffff",
      color: theme.palette.primary.main,
      borderTop: `2px solid ${theme.palette.primary.main}`,
    },
  },

  composerTabNote: {
    "&.active": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(245, 158, 11, 0.15)" : "#fffbeb !important",
      color: "#f59e0b !important",
      borderTop: "2px solid #f59e0b !important",
    },
  },

  noteModeWrapper: {
    backgroundColor: theme.palette.mode === "dark" ? "rgba(245, 158, 11, 0.08) !important" : "#fffbeb !important",
    border: "1px solid rgba(245, 158, 11, 0.35) !important",
  },

  newMessageBox: {
    backgroundColor: theme.palette.newmessagebox, //DARK MODE//
    width: "100%",
    display: "flex",
    padding: "7px",
    alignItems: "center",
    [theme.breakpoints.down("sm")]: {
      padding: "4px 6px",
    },
  },

  messageInputWrapper: {
    padding: 6,
    marginRight: 7,
    backgroundColor: theme.palette.inputdigita, //DARK MODE//
    display: "flex",
    borderRadius: 20,
    flex: 1,
    [theme.breakpoints.down("sm")]: {
      padding: "3px 6px",
      marginRight: 4,
    },
  },
 

  messageInput: {
    paddingLeft: 10,
    flex: 1,
    border: "none",
    [theme.breakpoints.down("sm")]: {
      paddingLeft: 6,
      fontSize: "0.9rem",
    },
  },

  sendMessageIcons: {
    color: "grey",
  },

  ForwardMessageIcons: {
    color: grey[700],
    transform: 'scaleX(-1)'
  },

  uploadInput: {
    display: "none",
  },

  viewMediaInputWrapper: {
    display: "flex",
    padding: "10px 13px",
    position: "relative",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: theme.palette.inputdigita,
    borderTop: "1px solid rgba(0, 0, 0, 0.12)",
    [theme.breakpoints.down("sm")]: {
      padding: "6px 8px",
    },
  },

  emojiBox: {
    position: "absolute",
    bottom: 63,
    width: 40,
    borderTop: "1px solid #e8e8e8",
    [theme.breakpoints.down("sm")]: {
      bottom: 54,
      left: 0,
      maxWidth: "100vw",
    },
  },

  circleLoading: {
    color: green[500],
    opacity: "70%",
    position: "absolute",
    top: "20%",
    left: "50%",
    marginLeft: -12,
  },

  audioLoading: {
    color: green[500],
    opacity: "70%",
  },

  recorderWrapper: {
    display: "flex",
    alignItems: "center",
    alignContent: "middle",
  },

  cancelAudioIcon: {
    color: "red",
  },

  sendAudioIcon: {
    color: "green",
  },

  replyginMsgWrapper: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    paddingLeft: 73,
    paddingRight: 7,
  },

  replyginMsgContainer: {
    flex: 1,
    marginRight: 5,
    overflowY: "hidden",
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: "7.5px",
    display: "flex",
    position: "relative",
  },

  replyginMsgBody: {
    padding: 10,
    height: "auto",
    display: "block",
    whiteSpace: "pre-wrap",
    overflow: "hidden",
  },

  replyginContactMsgSideColor: {
    flex: "none",
    width: "4px",
    backgroundColor: "#35cd96",
  },

  replyginSelfMsgSideColor: {
    flex: "none",
    width: "4px",
    backgroundColor: "#6bcbef",
  },

  messageContactName: {
    display: "flex",
    color: "#6bcbef",
    fontWeight: 500,
  },
}));

const EmojiOptions = (props) => {
  const { disabled, showEmoji, setShowEmoji, handleAddEmoji } = props;
  const classes = useStyles();
  return (
    <>
      <IconButton
        aria-label="emojiPicker"
        component="span"
        disabled={disabled}
        onClick={(e) => setShowEmoji((prevState) => !prevState)}
      >
        <MoodIcon className={classes.sendMessageIcons} />
      </IconButton>
      {showEmoji ? (
        <div className={classes.emojiBox}>
          <Picker
            perLine={16}
            showPreview={false}
            showSkinTones={false}
            onSelect={handleAddEmoji}
          />
        </div>
      ) : null}
    </>
  );
};

const SignSwitch = (props) => {
  const { setSignMessage, signMessage } = props;
  const isDesktop = useMediaQuery((theme) => theme.breakpoints.up("md"));
  if (isDesktop) {
    return (
      <FormControlLabel
        style={{ marginRight: 7, color: "gray" }}
        label={i18n.t("messagesInput.signMessage")}
        labelPlacement="start"
        control={
          <Switch
            size="small"
            checked={signMessage}
            onChange={(e) => {
              setSignMessage(e.target.checked);
            }}
            name="showAllTickets"
            color="primary"
          />
        }
      />
    );
  }
  return null;
};

const FileInput = (props) => {
  const { handleChangeMedias, disableOption } = props;
  const classes = useStyles();
  return (
    <>
      <input
        multiple
        type="file"
        id="upload-button"
        disabled={disableOption()}
        className={classes.uploadInput}
        onChange={handleChangeMedias}
      />
      <label htmlFor="upload-button">
        <IconButton
          aria-label="upload"
          component="span"
          disabled={disableOption()}
        >
          <AttachFileIcon className={classes.sendMessageIcons} />
        </IconButton>
      </label>
    </>
  );
};

const ActionButtons = (props) => {
  const {
    inputMode,
    inputMessage,
    loading,
    recording,
    ticketStatus,
    handleSendMessage,
    handleCancelAudio,
    handleUploadAudio,
    handleStartRecording,
    handleOpenModalForward,
    showSelectMessageCheckbox
  } = props;
  const classes = useStyles();
  if (inputMessage || showSelectMessageCheckbox) {
    return (
      <IconButton
        aria-label="sendMessage"
        component="span"
        onClick={showSelectMessageCheckbox ? handleOpenModalForward : handleSendMessage}
        disabled={loading}
      >
        {showSelectMessageCheckbox ? (
          <Reply className={classes.ForwardMessageIcons} />
        ) : inputMode === "note" ? (
          <LockIcon style={{ color: "#f59e0b" }} />
        ) : (
          <SendIcon className={classes.sendMessageIcons} />
        )}
      </IconButton>
    );
  } else if (recording) {
    return (
      <div className={classes.recorderWrapper}>
        <IconButton
          aria-label="cancelRecording"
          component="span"
          fontSize="large"
          disabled={loading}
          onClick={handleCancelAudio}
        >
          <HighlightOffIcon className={classes.cancelAudioIcon} />
        </IconButton>
        {loading ? (
          <div>
            <CircularProgress className={classes.audioLoading} />
          </div>
        ) : (
          <RecordingTimer />
        )}

        <IconButton
          aria-label="sendRecordedAudio"
          component="span"
          onClick={handleUploadAudio}
          disabled={loading}
        >
          <CheckCircleOutlineIcon className={classes.sendAudioIcon} />
        </IconButton>
      </div>
    );
  } else {
    return (
      <IconButton
        aria-label="showRecorder"
        component="span"
        disabled={loading || ticketStatus !== "open"}
        onClick={handleStartRecording}
      >
        <MicIcon className={classes.sendMessageIcons} />
      </IconButton>
    );
  }
};

const CustomInput = (props) => {
  const {
    inputMode,
    loading,
    inputRef,
    ticketStatus,
    inputMessage,
    setInputMessage,
    handleSendMessage,
    handleInputPaste,
    disableOption,
    handleQuickAnswersClick,
    replyingMessage
  } = props;
  const classes = useStyles();
  const [quickMessages, setQuickMessages] = useState([]);
  const [options, setOptions] = useState([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const { user } = useContext(AuthContext);

  const { list: listQuickMessages } = useQuickMessages();

  useEffect(() => {
    async function fetchData() {
      const companyId = localStorage.getItem("companyId");
      const messages = await listQuickMessages({ companyId, userId: user.id });
      const options = messages.map((m) => {
        let truncatedMessage = m.message;
        if (isString(truncatedMessage) && truncatedMessage.length > 35) {
          truncatedMessage = m.message.substring(0, 35) + "...";
        }
        return {
          value: m.message,
          label: `/${m.shortcode} - ${truncatedMessage}`,
          mediaPath: m.mediaPath,
        };
      });
      setQuickMessages(options);
    }
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

useEffect(() => {
  if (
    isString(inputMessage) &&
    !isEmpty(inputMessage) &&
    inputMessage.length > 0
  ) {
    const firstChar = inputMessage.charAt(0);
    setPopupOpen(firstChar === "/");

    if (firstChar === "/") {
      const filteredOptions = quickMessages.filter((m) =>
        m.label.toLowerCase().startsWith(inputMessage.slice(1).toLowerCase())
      );
      setOptions(filteredOptions);
    } else {
      setOptions([]);
    }
  } else {
    setPopupOpen(false);
    setOptions([]);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [inputMessage]);

  const onKeyPress = (e) => {
    if (loading || e.shiftKey) return;
    else if (e.key === "Enter") {
      handleSendMessage();
    }
  };

  const onPaste = (e) => {
    if (ticketStatus === "open") {
      handleInputPaste(e);
    }
  };

  const renderPlaceholder = () => {
    if (inputMode === "note") {
      return "Escreva uma nota interna para a equipe (não será enviada ao cliente)...";
    }
    if (ticketStatus === "open") {
      return i18n.t("messagesInput.placeholderOpen");
    }
    return i18n.t("messagesInput.placeholderClosed");
  };


  const setInputRef = (input) => {
    if (input) {
      input.focus();
      inputRef.current = input;
    }
  };

  return (
    <div className={clsx(classes.messageInputWrapper, {
      [classes.noteModeWrapper]: inputMode === "note"
    })}>
      <Autocomplete
        freeSolo
        open={popupOpen}
        id="grouped-demo"
        value={inputMessage}
        options={options}
        clearIcon={null}
        getOptionLabel={(option) => {
          if (isObject(option)) {
            return option.label;
          } else {
            return option;
          }
        }}
        onChange={(event, opt) => {
         
          if (isObject(opt) && has(opt, "value") && isNil(opt.mediaPath)) {
            setInputMessage(opt.value);
            setTimeout(() => {
              inputRef.current.scrollTop = inputRef.current.scrollHeight;
            }, 200);
          } else if (isObject(opt) && has(opt, "value") && !isNil(opt.mediaPath)) {
            handleQuickAnswersClick(opt);

            setTimeout(() => {
              inputRef.current.scrollTop = inputRef.current.scrollHeight;
            }, 200);
          }
        }}
        onInputChange={(event, opt, reason) => {
          if (reason === "input") {
            setInputMessage(event.target.value);
          }
        }}
        onPaste={onPaste}
        onKeyPress={onKeyPress}
        style={{ width: "100%" }}
        renderInput={(params) => {
          // MUI v7+: o Autocomplete entrega os props do elemento nativo
          // (onChange, value, onKeyDown, ref...) em slotProps.htmlInput.
          // Sem repassá-los, o textarea fica "solto": o texto aparece mas
          // onInputChange nunca dispara, inputMessage fica vazio e nada é
          // enviado (nem pelo Enter, nem pelo botão — que nem aparece).
          const { slotProps, ...rest } = params;
          return (
            <InputBase
              {...slotProps?.input}
              {...rest}
              inputProps={slotProps?.htmlInput}
              disabled={disableOption()}
              inputRef={setInputRef}
              placeholder={renderPlaceholder()}
              multiline
              className={classes.messageInput}
              maxRows={5}
            />
          );
        }}
      />
    </div>
  );
};

const MessageInputCustom = (props) => {
  const { ticketStatus, ticketId } = props;
  const classes = useStyles();
  const [inputMode, setInputMode] = useState("message"); // "message" | "note"
  const [percentLoading, setPercentLoading] = useState(0);
  const [medias, setMedias] = useState([]);
  const [mediaCaption, setMediaCaption] = useState("");
  const [inputMessage, setInputMessage] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const inputRef = useRef();
  const { setReplyingMessage, replyingMessage } =
    useContext(ReplyMessageContext);
  const { user } = useContext(AuthContext);

  const [signMessage, setSignMessage] = useLocalStorage("signOption", true);

  const {
    selectedMessages,
    setForwardMessageModalOpen,
    showSelectMessageCheckbox } = useContext(ForwardMessageContext);

  // API oficial (Meta Cloud API): texto livre só dentro da janela de 24h
  // desde a última mensagem do cliente; fora dela, só template aprovado.
  const isMetaConnection = META_PROVIDERS.includes(props.ticket?.whatsapp?.provider);
  const [metaWindow, setMetaWindow] = useState(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);

  const refreshMetaWindow = React.useCallback(async () => {
    if (!isMetaConnection || !ticketId) return;
    try {
      const { data } = await api.get(`/messages/${ticketId}/meta-window`);
      setMetaWindow(data);
    } catch (err) {
      // Aviso informativo: falha aqui não deve atrapalhar o chat.
    }
  }, [isMetaConnection, ticketId]);

  useEffect(() => {
    setMetaWindow(null);
    if (!isMetaConnection) return undefined;
    refreshMetaWindow();
    const interval = setInterval(refreshMetaWindow, META_WINDOW_REFRESH_MS);
    return () => clearInterval(interval);
  }, [isMetaConnection, refreshMetaWindow]);

  const metaWindowClosed = isMetaConnection && metaWindow && metaWindow.open === false;

  useEffect(() => {
    inputRef.current?.focus();
  }, [replyingMessage]);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      setInputMessage("");
      setShowEmoji(false);
      setMedias([]);
      setMediaCaption("");
      setReplyingMessage(null);
    };
  }, [ticketId, setReplyingMessage]);

  // const handleChangeInput = e => {
  // 	if (isObject(e) && has(e, 'value')) {
  // 		setInputMessage(e.value);
  // 	} else {
  // 		setInputMessage(e.target.value)
  // 	}
  // };

  const handleOpenModalForward = () => {
    if (selectedMessages.length === 0) {
      setForwardMessageModalOpen(false)
      toastError(i18n.t("messagesList.header.notMessage"));
      return;
    }
    setForwardMessageModalOpen(true);
  }

  const handleAddEmoji = (e) => {
    let emoji = e.native;
    setInputMessage((prevState) => prevState + emoji);
  };

  // Ao anexar, o texto já digitado vira a legenda (como no WhatsApp).
  const openMediaPreview = (files) => {
    if (!files.length) return;
    setMedias(files);
    setMediaCaption(inputMessage);
    setInputMessage("");
  };

  const handleChangeMedias = (e) => {
    if (!e.target.files) {
      return;
    }

    openMediaPreview(Array.from(e.target.files));
  };

  const handleInputPaste = (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) {
      e.preventDefault();
      openMediaPreview(files);
    }
  };

  const handleCancelMedia = () => {
    setInputMessage(mediaCaption);
    setMedias([]);
    setMediaCaption("");
  };

  const handleRemoveMedia = (idx) => {
    setMedias((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUploadQuickMessageMedia = async (blob, message) => {
    setLoading(true);
    try {
      const extension = blob.type.split("/")[1];

      const formData = new FormData();
      const filename = `${new Date().getTime()}.${extension}`;
      formData.append("medias", blob, filename);
      formData.append("body",  message);
      formData.append("fromMe", true);

      await api.post(`/messages/${ticketId}`, formData);
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
    setLoading(false);
  };
  
  const handleQuickAnswersClick = async (value) => {
    if (value.mediaPath) {
      try {
        const { data } = await axios.get(value.mediaPath, {
          responseType: "blob",
        });

        handleUploadQuickMessageMedia(data, value.value);
        setInputMessage("");
        return;
        //  handleChangeMedias(response)
      } catch (err) {
        toastError(err);
      }
    }

    setInputMessage("");
    setInputMessage(value.value);
  };

  const compressImage = (file) =>
    new Promise((resolve) => {
      // GIF/SVG perderiam animação/vetor; o resto vai comprimido.
      if (!/^image\/(jpeg|png|webp|bmp)$/.test(file.type)) {
        resolve(file);
        return;
      }
      new Compressor(file, {
        quality: 0.7,
        success: (result) => resolve(result),
        error: () => resolve(file),
      });
    });

  const handleUploadMedia = async (e) => {
    e?.preventDefault?.();
    if (!medias.length || loading) return;
    setLoading(true);

    const caption = mediaCaption.trim();
    const signedCaption =
      caption && signMessage ? `*${user?.name}:*\n${caption}` : caption;

    try {
      const files = await Promise.all(medias.map(compressImage));

      const formData = new FormData();
      formData.append("fromMe", true);
      // A legenda vai só na primeira mídia (como no WhatsApp). Um "body" por
      // arquivo mantém o índice alinhado no backend (body[index]).
      files.forEach((file, idx) => {
        const name = file.name || medias[idx].name;
        formData.append("medias", file, name);
        formData.append("body", idx === 0 ? signedCaption : "");
      });

      await api.post(`/messages/${ticketId}`, formData, {
        onUploadProgress: (event) => {
          if (!event.total) return;
          setPercentLoading(Math.round((event.loaded * 100) / event.total));
        },
      });

      setMedias([]);
      setMediaCaption("");
      setReplyingMessage(null);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
      setPercentLoading(0);
    }
  };

  const handleSendMessage = async () => {
    if (inputMessage.trim() === "") return;
    setLoading(true);

    if (inputMode === "note") {
      try {
        await api.post("/ticket-notes", {
          note: inputMessage.trim(),
          ticketId,
          contactId: props.ticket?.contactId || props.ticket?.contact?.id,
        });
        toast.success("Nota interna adicionada com sucesso!");
        setInputMessage("");
        // Avisa o painel "CRM & Detalhes do Lead" para recarregar as notas privadas.
        window.dispatchEvent(
          new CustomEvent("ticket-note-saved", { detail: { ticketId } })
        );
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
      return;
    }

    const message = {
      read: 1,
      fromMe: true,
      mediaUrl: "",
      body: signMessage
        ? `*${user?.name}:*\n${inputMessage.trim()}`
        : inputMessage.trim(),
      quotedMsg: replyingMessage,
    };
    try {
      await api.post(`/messages/${ticketId}`, message);
    } catch (err) {
      toastError(err);
    }

    setInputMessage("");
    setShowEmoji(false);
    setLoading(false);
    setReplyingMessage(null);
  };

  const handleStartRecording = async () => {
    setLoading(true);
    try {
      // Só pede a permissão: o gravador abre o próprio microfone. Antes este
      // acesso nunca era fechado e o indicador de microfone ficava aceso.
      const permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      permissionStream.getTracks().forEach(track => track.stop());
      await Mp3Recorder.start();
      setRecording(true);
      setLoading(false);
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
  };

  const handleUploadAudio = async () => {
    setLoading(true);
    try {
      const [, blob] = await Mp3Recorder.stop().getMp3();
      // ~10 KB era quase 1 s de áudio: recados curtos ("ok", "sim") sumiam
      // sem aviso. Agora só descarta o que é praticamente vazio, e avisa.
      if (blob.size < 2000) {
        setLoading(false);
        setRecording(false);
        toast.warn("Áudio muito curto: segure o microfone um pouco mais.");
        return;
      }

      const formData = new FormData();
      const filename = `audio-record-site-${new Date().getTime()}.mp3`;
      formData.append("medias", blob, filename);
      formData.append("body", filename);
      formData.append("fromMe", true);

      await api.post(`/messages/${ticketId}`, formData);
    } catch (err) {
      toastError(err);
    }

    setRecording(false);
    setLoading(false);
  };

  const handleCancelAudio = async () => {
    try {
      await Mp3Recorder.stop().getMp3();
      setRecording(false);
    } catch (err) {
      toastError(err);
    }
  };

  const disableOption = () => {
    // Nota interna não sai pelo WhatsApp, então a janela de 24h não se aplica.
    const blockedByMetaWindow = metaWindowClosed && inputMode === "message";
    return loading || recording || ticketStatus !== "open" || blockedByMetaWindow;
  };

  const renderMetaWindowBanner = () => {
    if (!isMetaConnection || !metaWindow || inputMode !== "message") return null;
    const closed = metaWindow.open === false;
    return (
      <div className={clsx(classes.metaWindowBanner, { [classes.metaWindowBannerClosed]: closed })}>
        <span>
          {closed
            ? "Janela de 24h fechada: a Meta só entrega template aprovado até o cliente responder."
            : `Janela de 24h aberta até ${formatWindowExpiry(metaWindow.expiresAt)}.`}
        </span>
        <button
          type="button"
          className={classes.metaWindowAction}
          disabled={ticketStatus !== "open"}
          onClick={() => setTemplateModalOpen(true)}
        >
          Enviar template
        </button>
      </div>
    );
  };

  const renderReplyingMessage = (message) => {
    return (
      <div className={classes.replyginMsgWrapper}>
        <div className={classes.replyginMsgContainer}>
          <span
            className={clsx(classes.replyginContactMsgSideColor, {
              [classes.replyginSelfMsgSideColor]: !message.fromMe,
            })}
          ></span>
          <div className={classes.replyginMsgBody}>
            {!message.fromMe && (
              <span className={classes.messageContactName}>
                {message.contact?.name}
              </span>
            )}
            {message.body}
          </div>
        </div>
        <IconButton
          aria-label="showRecorder"
          component="span"
          disabled={loading || ticketStatus !== "open"}
          onClick={() => setReplyingMessage(null)}
        >
          <ClearIcon className={classes.sendMessageIcons} />
        </IconButton>
      </div>
    );
  };

  if (medias.length > 0)
    return (
      <MediaPreview
        medias={medias}
        caption={mediaCaption}
        setCaption={setMediaCaption}
        onRemove={handleRemoveMedia}
        onCancel={handleCancelMedia}
        onSend={handleUploadMedia}
        loading={loading}
        percentLoading={percentLoading}
      />
    );
  else {
    return (
      <Paper square elevation={0} className={classes.mainWrapper}>
        {isMetaConnection && (
          <MetaTemplateModal
            open={templateModalOpen}
            onClose={() => setTemplateModalOpen(false)}
            ticketId={ticketId}
            whatsappId={props.ticket?.whatsapp?.id || props.ticket?.whatsappId}
            onSent={refreshMetaWindow}
          />
        )}
        {renderMetaWindowBanner()}
        {replyingMessage && renderReplyingMessage(replyingMessage)}

        {/* Abas de Modo: WhatsApp vs Nota Interna */}
        <div className={classes.composerTabs}>
          <button
            type="button"
            className={clsx(classes.composerTab, { active: inputMode === "message" })}
            onClick={() => setInputMode("message")}
          >
            💬 WhatsApp
          </button>
          <button
            type="button"
            className={clsx(classes.composerTab, classes.composerTabNote, { active: inputMode === "note" })}
            onClick={() => setInputMode("note")}
          >
            <LockIcon style={{ fontSize: 13 }} /> Nota Interna (Privada)
          </button>
        </div>

        <div className={classes.newMessageBox}>
          {inputMode === "message" && (
            <>
              <EmojiOptions
                disabled={disableOption()}
                handleAddEmoji={handleAddEmoji}
                showEmoji={showEmoji}
                setShowEmoji={setShowEmoji}
              />

              <FileInput
                disableOption={disableOption}
                handleChangeMedias={handleChangeMedias}
              />

              <SignSwitch
                setSignMessage={setSignMessage}
                signMessage={signMessage}
              />
            </>
          )}

          <CustomInput
            inputMode={inputMode}
            loading={loading}
            inputRef={inputRef}
            ticketStatus={ticketStatus}
            inputMessage={inputMessage}
            setInputMessage={setInputMessage}
            // handleChangeInput={handleChangeInput}
            handleSendMessage={handleSendMessage}
            handleInputPaste={handleInputPaste}
            disableOption={disableOption}
            replyingMessage={replyingMessage}
            handleQuickAnswersClick={handleQuickAnswersClick}
          />

          <ActionButtons
            inputMode={inputMode}
            inputMessage={inputMessage}
            loading={loading}
            recording={recording}
            ticketStatus={ticketStatus}
            handleSendMessage={handleSendMessage}
            handleCancelAudio={handleCancelAudio}
            handleUploadAudio={handleUploadAudio}
            handleStartRecording={handleStartRecording}
            handleOpenModalForward={handleOpenModalForward}
            showSelectMessageCheckbox={showSelectMessageCheckbox}
          />
        </div>
      </Paper>
    );
  }
};

export default MessageInputCustom;


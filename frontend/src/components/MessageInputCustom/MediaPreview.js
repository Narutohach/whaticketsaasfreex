import React, { useEffect, useMemo, useRef } from "react";
import Paper from "@mui/material/Paper";
import InputBase from "@mui/material/InputBase";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import SendIcon from "@mui/icons-material/Send";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import MovieIcon from "@mui/icons-material/Movie";
import AudiotrackIcon from "@mui/icons-material/Audiotrack";
import { makeStyles } from "../../styles/makeStyles";
import LinearWithValueLabel from "./ProgressBarCustom";

const useStyles = makeStyles((theme) => ({
  wrapper: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: "12px 13px",
    backgroundColor: theme.palette.inputdigita,
    borderTop: "1px solid rgba(0, 0, 0, 0.12)",
    [theme.breakpoints.down("sm")]: {
      padding: "8px",
    },
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    fontSize: 13,
    fontWeight: 600,
    opacity: 0.8,
  },
  thumbs: {
    display: "flex",
    gap: 8,
    overflowX: "auto",
    paddingBottom: 2,
  },
  thumb: {
    position: "relative",
    flex: "0 0 auto",
    width: 96,
    height: 96,
    borderRadius: 10,
    overflow: "hidden",
    border: "1px solid rgba(127, 127, 127, 0.25)",
    backgroundColor: "rgba(127, 127, 127, 0.08)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    "& img": {
      width: "100%",
      height: "100%",
      objectFit: "cover",
    },
  },
  singleImage: {
    width: "auto",
    height: "auto",
    maxWidth: "100%",
    "& img": {
      maxHeight: 220,
      maxWidth: "100%",
      width: "auto",
      height: "auto",
      objectFit: "contain",
      display: "block",
    },
  },
  fileName: {
    fontSize: 11,
    padding: "4px 6px 0",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  removeBtn: {
    position: "absolute",
    top: 2,
    right: 2,
    padding: 2,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    color: "#fff",
    "&:hover": { backgroundColor: "rgba(0, 0, 0, 0.75)" },
  },
  captionRow: {
    display: "flex",
    alignItems: "flex-end",
    gap: 8,
  },
  caption: {
    flex: 1,
    padding: "8px 14px",
    borderRadius: 20,
    backgroundColor: theme.palette.background?.paper,
    border: "1px solid rgba(127, 127, 127, 0.25)",
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: theme.palette.primary.main,
    color: "#fff",
    "&:hover": { backgroundColor: theme.palette.primary.dark },
    "&.Mui-disabled": { opacity: 0.5, color: "#fff" },
  },
}));

const fileIcon = (type = "") => {
  if (type.startsWith("video/")) return <MovieIcon />;
  if (type.startsWith("audio/")) return <AudiotrackIcon />;
  return <InsertDriveFileIcon />;
};

/**
 * Pré-visualização dos anexos com campo de legenda, como no WhatsApp: o
 * atendente vê o que vai enviar e escreve um texto que segue como legenda
 * da mídia (Enter envia, Shift+Enter quebra linha).
 */
const MediaPreview = ({
  medias,
  caption,
  setCaption,
  onRemove,
  onCancel,
  onSend,
  loading,
  percentLoading,
}) => {
  const classes = useStyles();
  const captionRef = useRef(null);

  const previews = useMemo(
    () =>
      medias.map((file) => ({
        file,
        url: file.type?.startsWith("image/") ? URL.createObjectURL(file) : null,
      })),
    [medias]
  );

  useEffect(
    () => () => previews.forEach((p) => p.url && URL.revokeObjectURL(p.url)),
    [previews]
  );

  useEffect(() => {
    captionRef.current?.focus();
  }, []);

  const single = previews.length === 1 && previews[0].url;

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!loading) onSend(e);
    }
    if (e.key === "Escape" && !loading) onCancel();
  };

  return (
    <Paper elevation={0} square className={classes.wrapper}>
      <div className={classes.header}>
        <span>
          {medias.length === 1 ? "1 arquivo" : `${medias.length} arquivos`}
        </span>
        <IconButton
          size="small"
          aria-label="cancel-upload"
          onClick={onCancel}
          disabled={loading}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </div>

      <div className={classes.thumbs}>
        {previews.map(({ file, url }, idx) => (
          <div
            key={`${file.name}-${idx}`}
            className={`${classes.thumb} ${single ? classes.singleImage : ""}`}
            title={file.name}
          >
            {url ? (
              <img src={url} alt={file.name} />
            ) : (
              <>
                {fileIcon(file.type)}
                <span className={classes.fileName}>{file.name}</span>
              </>
            )}
            {medias.length > 1 && !loading && (
              <IconButton
                size="small"
                className={classes.removeBtn}
                aria-label="remove-media"
                onClick={() => onRemove(idx)}
              >
                <CloseIcon style={{ fontSize: 14 }} />
              </IconButton>
            )}
          </div>
        ))}
      </div>

      {loading ? (
        <LinearWithValueLabel progress={percentLoading} />
      ) : (
        <div className={classes.captionRow}>
          <InputBase
            inputRef={captionRef}
            className={classes.caption}
            placeholder="Adicione uma legenda..."
            multiline
            maxRows={5}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <IconButton
            aria-label="send-upload"
            className={classes.sendBtn}
            onClick={onSend}
            disabled={loading}
          >
            <SendIcon />
          </IconButton>
        </div>
      )}
    </Paper>
  );
};

export default MediaPreview;

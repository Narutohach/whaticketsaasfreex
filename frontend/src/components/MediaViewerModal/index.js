import React, { useEffect, useRef, useState } from "react";
import Dialog from "@mui/material/Dialog";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import CloseIcon from "@mui/icons-material/Close";
import GetApp from "@mui/icons-material/GetApp";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import * as XLSX from "xlsx";
import { renderAsync } from "docx-preview";
import { makeStyles } from "../../styles/makeStyles";
import api from "../../services/api";

const useStyles = makeStyles((theme) => ({
  paper: {
    width: "92vw",
    maxWidth: 1100,
    height: "90vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    borderBottom: "1px solid rgba(127,127,127,0.25)",
  },
  title: {
    flex: 1,
    fontWeight: 600,
    fontSize: 14,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  body: {
    flex: 1,
    overflow: "auto",
    position: "relative",
    backgroundColor: theme.palette.mode === "dark" ? "#1e1e1e" : "#f3f3f3",
  },
  center: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    textAlign: "center",
  },
  frame: { width: "100%", height: "100%", border: 0, display: "block" },
  image: {
    display: "block",
    maxWidth: "100%",
    maxHeight: "100%",
    margin: "0 auto",
    objectFit: "contain",
  },
  text: {
    margin: 0,
    padding: 16,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    fontSize: 13,
  },
  sheetTabs: { display: "flex", gap: 6, padding: "8px 12px", flexWrap: "wrap" },
  sheet: {
    padding: "0 12px 12px",
    "& table": { borderCollapse: "collapse", fontSize: 12, background: "#fff", color: "#111" },
    "& td, & th": { border: "1px solid #ccc", padding: "4px 8px", whiteSpace: "nowrap" },
  },
  docx: { "& .docx-wrapper": { background: "transparent" } },
}));

// Remove o prefixo de data que o sistema põe no nome salvo ("1700000000000_").
export const displayFileName = (name = "") => name.replace(/^\d{10,}_/, "");

const kindOf = (fileName = "", mimeType = "") => {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (["jpg", "jpeg", "png", "gif", "webp", "bmp"].includes(ext) || mimeType.startsWith("image/")) return "image";
  if (ext === "docx") return "docx";
  if (["xlsx", "xls", "csv", "ods"].includes(ext)) return "sheet";
  if (["txt", "json", "xml", "log", "md"].includes(ext) || mimeType.startsWith("text/")) return "text";
  return "other";
};

/**
 * Abre anexos (PDF, imagem, Word .docx, planilhas e texto) dentro do sistema,
 * sem precisar baixar. Outros formatos (ex.: .doc antigo, .pptx) mostram só o
 * botão de baixar.
 */
const MediaViewerModal = ({ open, onClose, messageId, url, fileName }) => {
  const classes = useStyles();
  const docxRef = useRef(null);
  const [state, setState] = useState({ loading: false, error: null });
  const [resolved, setResolved] = useState({ url, fileName, mimeType: "" });
  const [blobUrl, setBlobUrl] = useState(null);
  const [text, setText] = useState("");
  const [sheets, setSheets] = useState([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [docxBlob, setDocxBlob] = useState(null);

  const kind = kindOf(resolved.fileName || fileName, resolved.mimeType);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    let createdUrl = null;

    (async () => {
      setState({ loading: true, error: null });
      setText("");
      setSheets([]);
      setActiveSheet(0);
      setDocxBlob(null);
      try {
        // Link novo (os assinados vencem) e o nome/tipo reais do arquivo.
        let info = { url, fileName, mimeType: "" };
        if (messageId) {
          try {
            const { data } = await api.get(`/messages/media/${messageId}`);
            info = { url: data.mediaUrl, fileName: data.fileName, mimeType: data.mimeType || "" };
          } catch (e) {
            // Mantém o link que a tela já tinha.
          }
        }
        if (cancelled) return;
        setResolved(info);

        const k = kindOf(info.fileName, info.mimeType);
        if (k === "other") {
          setState({ loading: false, error: null });
          return;
        }

        const response = await fetch(info.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (cancelled) return;

        if (k === "pdf" || k === "image") {
          const typed = k === "pdf" ? new Blob([blob], { type: "application/pdf" }) : blob;
          createdUrl = URL.createObjectURL(typed);
          setBlobUrl(createdUrl);
        } else if (k === "text") {
          setText(await blob.text());
        } else if (k === "sheet") {
          const workbook = XLSX.read(await blob.arrayBuffer(), { type: "array" });
          setSheets(
            workbook.SheetNames.map((name) => ({
              name,
              html: XLSX.utils.sheet_to_html(workbook.Sheets[name], { header: "", footer: "" }),
            }))
          );
        } else if (k === "docx") {
          setDocxBlob(blob);
        }
        setState({ loading: false, error: null });
      } catch (err) {
        if (!cancelled) setState({ loading: false, error: "Não foi possível abrir o arquivo." });
      }
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
      setBlobUrl(null);
    };
  }, [open, messageId, url, fileName]);

  // O Word é desenhado depois que o contêiner existe na tela.
  useEffect(() => {
    if (!docxBlob || !docxRef.current) return;
    docxRef.current.innerHTML = "";
    renderAsync(docxBlob, docxRef.current, undefined, {
      inWrapper: true,
      ignoreLastRenderedPageBreak: true,
    }).catch(() => setState({ loading: false, error: "Não foi possível abrir este documento do Word." }));
  }, [docxBlob]);

  const downloadUrl = resolved.url || url;
  const name = displayFileName(resolved.fileName || fileName || "arquivo");

  const renderBody = () => {
    if (state.loading) {
      return (
        <div className={classes.center}>
          <CircularProgress />
        </div>
      );
    }
    if (state.error || kind === "other") {
      return (
        <div className={classes.center}>
          <InsertDriveFileIcon style={{ fontSize: 56, opacity: 0.6 }} />
          <div>{state.error || "Este tipo de arquivo não tem pré-visualização. Baixe para abrir."}</div>
          <Button variant="contained" startIcon={<GetApp />} href={downloadUrl} target="_blank" rel="noopener noreferrer">
            Baixar
          </Button>
        </div>
      );
    }
    if (kind === "pdf" && blobUrl) {
      return <iframe title={name} src={blobUrl} className={classes.frame} />;
    }
    if (kind === "image" && blobUrl) {
      return (
        <div className={classes.center}>
          <img src={blobUrl} alt={name} className={classes.image} />
        </div>
      );
    }
    if (kind === "text") {
      return <pre className={classes.text}>{text}</pre>;
    }
    if (kind === "sheet") {
      const sheet = sheets[activeSheet];
      return (
        <>
          {sheets.length > 1 && (
            <div className={classes.sheetTabs}>
              {sheets.map((s, i) => (
                <Button
                  key={s.name}
                  size="small"
                  variant={i === activeSheet ? "contained" : "outlined"}
                  onClick={() => setActiveSheet(i)}
                >
                  {s.name}
                </Button>
              ))}
            </div>
          )}
          {sheet && (
            // HTML gerado pelo SheetJS a partir das células (valores escapados).
            <div className={classes.sheet} dangerouslySetInnerHTML={{ __html: sheet.html }} />
          )}
        </>
      );
    }
    if (kind === "docx") {
      return <div ref={docxRef} className={classes.docx} />;
    }
    return null;
  };

  return (
    <Dialog open={open} onClose={onClose} classes={{ paper: classes.paper }} maxWidth={false}>
      <div className={classes.header}>
        <InsertDriveFileIcon fontSize="small" />
        <span className={classes.title} title={name}>{name}</span>
        <Button size="small" startIcon={<GetApp />} href={downloadUrl} target="_blank" rel="noopener noreferrer">
          Baixar
        </Button>
        <IconButton size="small" onClick={onClose} aria-label="Fechar">
          <CloseIcon />
        </IconButton>
      </div>
      <div className={classes.body}>{renderBody()}</div>
    </Dialog>
  );
};

export default MediaViewerModal;

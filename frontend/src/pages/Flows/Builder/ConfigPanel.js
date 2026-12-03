import React, { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  IconButton,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
  FormControlLabel,
  InputLabel,
  FormControl
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineOutlinedIcon from "@mui/icons-material/DeleteOutlineOutlined";
import FormatBoldRoundedIcon from "@mui/icons-material/FormatBoldRounded";
import FormatItalicRoundedIcon from "@mui/icons-material/FormatItalicRounded";
import FormatStrikethroughRoundedIcon from "@mui/icons-material/FormatStrikethroughRounded";
import api from "../../../services/api";
import toastError from "../../../errors/toastError";
import { NODE_DEFINITIONS } from "./nodeDefinitions";

const field = { marginBottom: 16 };

const HelperText = ({ children }) => (
  <Typography style={{ fontSize: 11, color: "var(--flow-panel-subtext, #64748b)", marginTop: -12, marginBottom: 16 }}>
    {children}
  </Typography>
);

/**
 * WhatsApp só suporta negrito/itálico/tachado via marcadores de texto puro
 * (*negrito*, _itálico_, ~tachado~) — não existe sublinhado nem link em
 * markdown real (mensagens são texto puro). Por isso a toolbar só oferece o
 * que o WhatsApp de fato renderiza, envolvendo a seleção atual do textarea
 * com o marcador escolhido (ou inserindo um texto de exemplo se nada tiver
 * selecionado).
 */
const wrapSelection = (inputRef, value, onChange, marker) => {
  const el = inputRef.current;
  const currentValue = value || "";
  if (!el) {
    onChange(`${currentValue}${marker}texto${marker}`);
    return;
  }
  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? currentValue.length;
  const selected = currentValue.slice(start, end) || "texto";
  const newValue = `${currentValue.slice(0, start)}${marker}${selected}${marker}${currentValue.slice(end)}`;
  onChange(newValue);

  const cursorStart = start + marker.length;
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(cursorStart, cursorStart + selected.length);
  });
};

const FormattingToolbar = ({ inputRef, value, onChange }) => (
  <Box display="flex" gap={0.5} style={{ marginTop: -10, marginBottom: 6 }}>
    <IconButton size="small" title="Negrito" onClick={() => wrapSelection(inputRef, value, onChange, "*")}>
      <FormatBoldRoundedIcon fontSize="small" />
    </IconButton>
    <IconButton size="small" title="Itálico" onClick={() => wrapSelection(inputRef, value, onChange, "_")}>
      <FormatItalicRoundedIcon fontSize="small" />
    </IconButton>
    <IconButton size="small" title="Tachado" onClick={() => wrapSelection(inputRef, value, onChange, "~")}>
      <FormatStrikethroughRoundedIcon fontSize="small" />
    </IconButton>
  </Box>
);

const ConfigPanel = ({ node, onChange, onClose, onDelete }) => {
  const [prompts, setPrompts] = useState([]);
  const [tags, setTags] = useState([]);
  const [queues, setQueues] = useState([]);
  // Só um node tem seu texto principal editado por vez (o painel mostra um
  // node selecionado de cada vez), então uma única ref serve pra toolbar de
  // formatação de message/question/choice.
  const textFieldRef = useRef(null);

  const def = NODE_DEFINITIONS[node.type] || {};
  const data = node.data || {};

  useEffect(() => {
    if (node.type === "aiPrompt") {
      api
        .get("/prompt")
        .then(({ data: res }) => setPrompts(res.prompts || []))
        .catch(toastError);
    }
    if (node.type === "tag") {
      api
        .get("/tags/list")
        .then(({ data: res }) => setTags(res || []))
        .catch(toastError);
    }
    if (node.type === "transferQueue") {
      api
        .get("/queue")
        .then(({ data: res }) => setQueues(res || []))
        .catch(toastError);
    }
  }, [node.type]);

  const set = (key, value) => {
    onChange({ ...data, [key]: value });
  };

  const renderFields = () => {
    switch (node.type) {
      case "message":
        return (
          <>
            <FormattingToolbar
              inputRef={textFieldRef}
              value={data.text || ""}
              onChange={(v) => set("text", v)}
            />
            <TextField
              inputRef={textFieldRef}
              label="Mensagem"
              multiline
              minRows={4}
              fullWidth
              style={field}
              value={data.text || ""}
              onChange={(e) => set("text", e.target.value)}
              helperText="Use {{firstName}}, {{name}} ou variáveis salvas em nodes anteriores, ex: {{resposta}}"
            />
          </>
        );

      case "media": {
        const mediaType = data.mediaType || "image";
        return (
          <>
            <FormControl fullWidth style={field}>
              <InputLabel>Tipo de mídia</InputLabel>
              <Select
                value={mediaType}
                label="Tipo de mídia"
                onChange={(e) => set("mediaType", e.target.value)}
              >
                <MenuItem value="image">Imagem</MenuItem>
                <MenuItem value="audio">Áudio</MenuItem>
                <MenuItem value="video">Vídeo</MenuItem>
                <MenuItem value="document">Documento</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label="URL da mídia"
              fullWidth
              style={field}
              value={data.url || ""}
              onChange={(e) => set("url", e.target.value)}
              placeholder="https://exemplo.com/arquivo.jpg"
              helperText="Também aceita {{variavel}} — ex: uma URL vinda de um node de Requisição HTTP"
            />
            {mediaType !== "audio" && (
              <TextField
                label="Legenda (opcional)"
                multiline
                minRows={2}
                fullWidth
                style={field}
                value={data.caption || ""}
                onChange={(e) => set("caption", e.target.value)}
              />
            )}
            {mediaType === "document" && (
              <TextField
                label="Nome do arquivo"
                fullWidth
                style={field}
                value={data.fileName || ""}
                onChange={(e) => set("fileName", e.target.value)}
                placeholder="relatorio.pdf"
              />
            )}
            <HelperText>
              A URL precisa ser pública e acessível pelo servidor — não é upload,
              é um link direto pro arquivo.
            </HelperText>
          </>
        );
      }

      case "question":
        return (
          <>
            <FormattingToolbar
              inputRef={textFieldRef}
              value={data.text || ""}
              onChange={(v) => set("text", v)}
            />
            <TextField
              inputRef={textFieldRef}
              label="Mensagem (pergunta)"
              multiline
              minRows={3}
              fullWidth
              style={field}
              value={data.text || ""}
              onChange={(e) => set("text", e.target.value)}
            />
            <TextField
              label="Salvar resposta na variável"
              fullWidth
              style={field}
              value={data.variableName || ""}
              onChange={(e) => set("variableName", e.target.value.replace(/\s+/g, "_"))}
              helperText="Ex: nome_cliente — depois use {{nome_cliente}} em outros nodes"
            />
            <FormControl fullWidth style={field}>
              <InputLabel>Validar resposta como</InputLabel>
              <Select
                value={data.inputType || "text"}
                label="Validar resposta como"
                onChange={(e) => set("inputType", e.target.value)}
              >
                <MenuItem value="text">Texto livre (sem validação)</MenuItem>
                <MenuItem value="number">Número</MenuItem>
                <MenuItem value="email">E-mail</MenuItem>
                <MenuItem value="date">Data (ex: 31/12/2026)</MenuItem>
              </Select>
            </FormControl>
            {data.inputType && data.inputType !== "text" && (
              <TextField
                label="Mensagem se a resposta for inválida (opcional)"
                multiline
                minRows={2}
                fullWidth
                style={field}
                value={data.invalidMessage || ""}
                onChange={(e) => set("invalidMessage", e.target.value)}
                helperText="Se vazio, usa uma mensagem padrão pro tipo escolhido"
              />
            )}
            {data.inputType && data.inputType !== "text" && (
              <HelperText>
                Se a resposta não bater com o tipo escolhido, a mesma pergunta é
                reenviada em vez de o fluxo seguir com um valor inválido.
              </HelperText>
            )}
          </>
        );

      case "choice": {
        const options = Array.isArray(data.options) ? data.options : [];

        const updateOptionLabel = (index, label) => {
          set(
            "options",
            options.map((o, i) => (i === index ? { ...o, label } : o))
          );
        };

        const addOption = () => {
          set("options", [
            ...options,
            { id: `opt-${Date.now()}-${options.length}`, label: `Opção ${options.length + 1}` }
          ]);
        };

        const removeOption = (index) => {
          set(
            "options",
            options.filter((_, i) => i !== index)
          );
        };

        return (
          <>
            <FormattingToolbar
              inputRef={textFieldRef}
              value={data.text || ""}
              onChange={(v) => set("text", v)}
            />
            <TextField
              inputRef={textFieldRef}
              label="Mensagem"
              multiline
              minRows={3}
              fullWidth
              style={field}
              value={data.text || ""}
              onChange={(e) => set("text", e.target.value)}
              helperText="A lista numerada das opções é adicionada automaticamente ao enviar"
            />
            <TextField
              label="Salvar escolha na variável (opcional)"
              fullWidth
              style={field}
              value={data.variableName || ""}
              onChange={(e) => set("variableName", e.target.value.replace(/\s+/g, "_"))}
            />
            <Typography style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: "var(--flow-panel-text, #f1f5f9)" }}>
              Opções
            </Typography>
            {options.map((opt, index) => (
              <Box key={opt.id} display="flex" alignItems="center" gap={1} style={{ marginBottom: 8 }}>
                <TextField
                  size="small"
                  fullWidth
                  value={opt.label}
                  onChange={(e) => updateOptionLabel(index, e.target.value)}
                />
                <IconButton size="small" onClick={() => removeOption(index)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            ))}
            <Button size="small" onClick={addOption} startIcon={<AddIcon fontSize="small" />}>
              Adicionar opção
            </Button>
            <HelperText>
              Conecte a saída numerada de cada opção ao próximo passo. A saída "?"
              é opcional — só é usada se o cliente responder algo que não bate com
              nenhuma opção; sem conectá-la, o fluxo reenvia a mesma pergunta.
            </HelperText>
          </>
        );
      }

      case "condition":
        return (
          <>
            <TextField
              label="Variável"
              fullWidth
              style={field}
              value={data.variableName || ""}
              onChange={(e) => set("variableName", e.target.value.replace(/\s+/g, "_"))}
              helperText="Nome de uma variável definida antes (sem {{ }})"
            />
            <FormControl fullWidth style={field}>
              <InputLabel>Operador</InputLabel>
              <Select
                value={data.operator || "equals"}
                label="Operador"
                onChange={(e) => set("operator", e.target.value)}
              >
                <MenuItem value="equals">É igual a</MenuItem>
                <MenuItem value="not_equals">É diferente de</MenuItem>
                <MenuItem value="contains">Contém</MenuItem>
                <MenuItem value="not_contains">Não contém</MenuItem>
                <MenuItem value="greater_than">Maior que (número)</MenuItem>
                <MenuItem value="less_than">Menor que (número)</MenuItem>
                <MenuItem value="is_empty">Está vazia</MenuItem>
                <MenuItem value="is_not_empty">Não está vazia</MenuItem>
              </Select>
            </FormControl>
            {!["is_empty", "is_not_empty"].includes(data.operator) && (
              <TextField
                label="Valor de comparação"
                fullWidth
                style={field}
                value={data.value || ""}
                onChange={(e) => set("value", e.target.value)}
              />
            )}
            <HelperText>
              Conecte a saída <b style={{ color: "#10b981" }}>SIM</b> e{" "}
              <b style={{ color: "#ef4444" }}>NÃO</b> a caminhos diferentes do fluxo.
            </HelperText>
          </>
        );

      case "setVariable":
        return (
          <>
            <TextField
              label="Nome da variável"
              fullWidth
              style={field}
              value={data.variableName || ""}
              onChange={(e) => set("variableName", e.target.value.replace(/\s+/g, "_"))}
            />
            <TextField
              label="Valor"
              fullWidth
              style={field}
              value={data.value || ""}
              onChange={(e) => set("value", e.target.value)}
              helperText="Pode usar {{outra_variavel}} aqui também"
            />
          </>
        );

      case "delay":
        return (
          <TextField
            label="Segundos de espera"
            type="number"
            fullWidth
            style={field}
            value={data.seconds ?? 2}
            onChange={(e) => set("seconds", Number(e.target.value))}
            helperText="Máximo 15s — esperas mais longas devem usar Agendamentos"
          />
        );

      case "httpRequest":
        return (
          <>
            <FormControl fullWidth style={field}>
              <InputLabel>Método</InputLabel>
              <Select value={data.method || "GET"} label="Método" onChange={(e) => set("method", e.target.value)}>
                <MenuItem value="GET">GET</MenuItem>
                <MenuItem value="POST">POST</MenuItem>
                <MenuItem value="PUT">PUT</MenuItem>
                <MenuItem value="PATCH">PATCH</MenuItem>
                <MenuItem value="DELETE">DELETE</MenuItem>
              </Select>
            </FormControl>
            <TextField
              label="URL"
              fullWidth
              style={field}
              value={data.url || ""}
              onChange={(e) => set("url", e.target.value)}
              placeholder="https://sua-api.com/webhook"
            />
            <TextField
              label="Headers (JSON)"
              multiline
              minRows={2}
              fullWidth
              style={field}
              value={data.headers || ""}
              onChange={(e) => set("headers", e.target.value)}
              placeholder='{"Authorization": "Bearer ..."}'
            />
            {data.method !== "GET" && (
              <TextField
                label="Corpo (JSON)"
                multiline
                minRows={3}
                fullWidth
                style={field}
                value={data.body || ""}
                onChange={(e) => set("body", e.target.value)}
                placeholder='{"nome": "{{firstName}}"}'
              />
            )}
            <TextField
              label="Salvar resposta na variável"
              fullWidth
              style={field}
              value={data.saveResponseAs || ""}
              onChange={(e) => set("saveResponseAs", e.target.value.replace(/\s+/g, "_"))}
            />
          </>
        );

      case "aiPrompt":
        return (
          <>
            <FormControl fullWidth style={field}>
              <InputLabel>Prompt de IA</InputLabel>
              <Select
                value={data.promptId || ""}
                label="Prompt de IA"
                onChange={(e) => set("promptId", e.target.value)}
              >
                {prompts.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Instrução extra pra IA (opcional)"
              multiline
              minRows={2}
              fullWidth
              style={field}
              value={data.instruction || ""}
              onChange={(e) => set("instruction", e.target.value)}
            />
            <FormControlLabel
              style={field}
              control={
                <Switch
                  checked={data.sendAsMessage !== false}
                  onChange={(e) => set("sendAsMessage", e.target.checked)}
                />
              }
              label="Enviar resposta como mensagem"
            />
            <TextField
              label="Salvar resposta na variável (opcional)"
              fullWidth
              style={field}
              value={data.saveResponseAs || ""}
              onChange={(e) => set("saveResponseAs", e.target.value.replace(/\s+/g, "_"))}
            />
          </>
        );

      case "tag":
        return (
          <FormControl fullWidth style={field}>
            <InputLabel>Tag</InputLabel>
            <Select value={data.tagId || ""} label="Tag" onChange={(e) => set("tagId", e.target.value)}>
              {tags.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        );

      case "transferQueue":
        return (
          <FormControl fullWidth style={field}>
            <InputLabel>Fila</InputLabel>
            <Select
              value={data.queueId || ""}
              label="Fila"
              onChange={(e) => set("queueId", e.target.value)}
            >
              {queues.map((q) => (
                <MenuItem key={q.id} value={q.id}>
                  {q.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        );

      case "end":
        return (
          <Typography style={{ fontSize: 13, color: "var(--flow-panel-subtext, #94a3b8)" }}>
            Ao chegar aqui, o fluxo termina e o ticket volta pro atendimento
            normal (fila/menu/IA configurados fora deste fluxo).
          </Typography>
        );

      default:
        return null;
    }
  };

  return (
    <div
      style={{
        width: 320,
        flexShrink: 0,
        borderLeft: "1px solid var(--flow-panel-border, rgba(148,163,184,0.15))",
        background: "var(--flow-panel-bg, #0f172a)",
        padding: 18,
        overflowY: "auto"
      }}
    >
      <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
        <Box display="flex" alignItems="center" gap={1}>
          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: def.color
            }}
          />
          <Typography style={{ fontWeight: 800, fontSize: 14, color: "var(--flow-panel-text, #f1f5f9)" }}>
            {def.label}
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      {renderFields()}

      {node.type !== "start" && (
        <Box mt={3} pt={2} borderTop="1px solid var(--flow-panel-border, rgba(148,163,184,0.15))">
          <IconButton size="small" onClick={onDelete} style={{ color: "#ef4444" }}>
            <DeleteOutlineOutlinedIcon fontSize="small" style={{ marginRight: 6 }} />
            <Typography style={{ fontSize: 12.5, fontWeight: 700 }}>Excluir este node</Typography>
          </IconButton>
        </Box>
      )}
    </div>
  );
};

export default ConfigPanel;

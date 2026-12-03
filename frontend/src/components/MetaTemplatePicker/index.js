import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Templates da API oficial (Meta Cloud API). Só os aprovados podem ser
// enviados; as variáveis {{1}}, {{2}}... do corpo viram campos de texto.

export const templateKey = (t) => `${t.name}::${t.language}`;

const bodyOf = (template) =>
  (template?.components || []).find((c) => String(c.type).toUpperCase() === "BODY")?.text || "";

const headerOf = (template) => {
  const header = (template?.components || []).find((c) => String(c.type).toUpperCase() === "HEADER");
  return header?.format === "TEXT" ? header.text : "";
};

export const countBodyVariables = (template) => {
  const matches = bodyOf(template).match(/\{\{\s*(\d+)\s*\}\}/g) || [];
  return matches.reduce((max, m) => Math.max(max, Number(m.replace(/\D/g, ""))), 0);
};

const fill = (text, variables) =>
  text.replace(/\{\{\s*(\d+)\s*\}\}/g, (match, index) => {
    const value = variables[Number(index) - 1];
    return value ? value : match;
  });

export const hasMediaHeader = (template) => {
  const header = (template?.components || []).find((c) => String(c.type).toUpperCase() === "HEADER");
  return !!header && header.format && header.format !== "TEXT";
};

const MetaTemplatePicker = ({ whatsappId, templateName, language, variables, onChange, variableHelper }) => {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!whatsappId) {
      setTemplates([]);
      return undefined;
    }
    let active = true;
    setLoading(true);
    api
      .get(`/whatsapp/${whatsappId}/templates`)
      .then(({ data }) => {
        if (!active) return;
        setTemplates((Array.isArray(data) ? data : []).filter((t) => t.status === "APPROVED"));
      })
      .catch((err) => active && toastError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [whatsappId]);

  const selected = useMemo(
    () => templates.find((t) => t.name === templateName && t.language === language) || null,
    [templates, templateName, language]
  );

  const variableCount = countBodyVariables(selected);

  const handleSelect = (key) => {
    const template = templates.find((t) => templateKey(t) === key);
    if (!template) return;
    const count = countBodyVariables(template);
    onChange({
      templateName: template.name,
      language: template.language,
      variables: Array.from({ length: count }, (_, i) => variables?.[i] || "")
    });
  };

  const handleVariable = (index, value) => {
    const next = Array.from({ length: variableCount }, (_, i) => variables?.[i] || "");
    next[index] = value;
    onChange({ templateName, language, variables: next });
  };

  const preview = selected
    ? [headerOf(selected) && `*${headerOf(selected)}*`, fill(bodyOf(selected), variables || [])]
        .filter(Boolean)
        .join("\n\n")
    : "";

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <TextField
        select
        fullWidth
        size="small"
        variant="outlined"
        label="Template aprovado"
        value={selected ? templateKey(selected) : ""}
        onChange={(e) => handleSelect(e.target.value)}
        disabled={loading || !whatsappId}
        helperText={
          !loading && whatsappId && templates.length === 0
            ? "Nenhum template aprovado nesta conta. Crie e aprove no Gerenciador do WhatsApp (Meta)."
            : " "
        }
        slotProps={{
          input: {
            endAdornment: loading ? <CircularProgress size={18} style={{ marginRight: 24 }} /> : null
          }
        }}
      >
        {templates.map((t) => (
          <MenuItem key={templateKey(t)} value={templateKey(t)}>
            {t.name} ({t.language}) — {t.category}
          </MenuItem>
        ))}
      </TextField>

      {Array.from({ length: variableCount }, (_, i) => (
        <TextField
          key={i}
          fullWidth
          size="small"
          variant="outlined"
          label={`Variável {{${i + 1}}}`}
          value={variables?.[i] || ""}
          onChange={(e) => handleVariable(i, e.target.value)}
          helperText={i === 0 && variableHelper ? variableHelper : " "}
        />
      ))}

      {hasMediaHeader(selected) && (
        <Typography variant="caption" color="error">
          Este template tem cabeçalho de mídia, que ainda não é suportado aqui. Escolha um template com cabeçalho de texto ou sem cabeçalho.
        </Typography>
      )}

      {preview && (
        <Box
          sx={{
            whiteSpace: "pre-wrap",
            p: 1.5,
            borderRadius: 2,
            bgcolor: (theme) => (theme.palette.mode === "dark" ? "rgba(37, 211, 102, 0.12)" : "#dcf8c6"),
            fontSize: 14
          }}
        >
          {preview}
        </Box>
      )}
    </Box>
  );
};

MetaTemplatePicker.propTypes = {
  whatsappId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  templateName: PropTypes.string,
  language: PropTypes.string,
  variables: PropTypes.arrayOf(PropTypes.string),
  onChange: PropTypes.func.isRequired,
  variableHelper: PropTypes.string
};

export default MetaTemplatePicker;

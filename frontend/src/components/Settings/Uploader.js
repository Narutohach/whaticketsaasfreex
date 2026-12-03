import React, { useContext, useState, useEffect } from "react";
import { useHistory } from "react-router-dom";
import { Typography, useTheme } from "@mui/material";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { toast } from "react-toastify";

import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import ButtonWithSpinner from "../ButtonWithSpinner";

const LOGO_TARGETS = [
  {
    value: "interno",
    title: "Logotipo Interno (Tema Claro)",
    subtitle: "Exibido no menu lateral quando o tema claro está ativo.",
  },
  {
    value: "logo_w",
    title: "Logotipo Dark (Tema Escuro)",
    subtitle: "Exibido no menu lateral quando o modo escuro está ativo.",
  },
  {
    value: "login",
    title: "Tela de Login",
    subtitle: "Logo principal exibida na tela de entrada do sistema.",
  },
  {
    value: "signup",
    title: "Tela de Registro",
    subtitle: "Logo exibida no formulário de cadastro de novas empresas.",
  },
  {
    value: "favicon",
    title: "Favicon do Navegador",
    subtitle: "Ícone da aba do navegador (.ico, .png ou .svg).",
  },
];

const Uploader = () => {
  const [file, setFile] = useState(null);
  const [selectedOption, setSelectedOption] = useState("interno");
  const [selectedFileName, setSelectedFileName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const { user } = useContext(AuthContext);
  const history = useHistory();

  useEffect(() => {
    if (!user.super) {
      toast.error("Sem permissão para acessar!");
      setTimeout(() => {
        history.push(`/`);
      }, 500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = (event) => {
    const selectedFile = event.target.files[0];
    const allowedTypes = ["image/png", "image/x-icon", "image/svg+xml"];

    if (selectedFile && allowedTypes.includes(selectedFile.type)) {
      setFile(selectedFile);
      setSelectedFileName(selectedFile.name);
    } else {
      setFile(null);
      setSelectedFileName("");
      toast.error("Use somente arquivos em formato PNG, ICO ou SVG!");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!file) {
      toast.warn("Escolha um arquivo!");
      return;
    }

    if (!selectedOption) {
      toast.warn("Escolha um destino!");
      return;
    }

    setSubmitting(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const response = await api.post(
        `/settings/media-upload?ref=${selectedOption}`,
        formData
      );

      if (response.data.mensagem === "Arquivo Anexado") {
        toast.success("Arquivo enviado com sucesso!");
        window.location.reload();
      }
    } catch (error) {
      toast.error("Erro ao enviar o arquivo.");
    } finally {
      setSubmitting(false);
    }
  };

  const cardBg = isDark ? "rgba(15, 23, 42, 0.75)" : "#ffffff";
  const borderCol = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const textPrimary = isDark ? "#f8fafc" : "#0f172a";
  const textMuted = isDark ? "#94a3b8" : "#64748b";

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        maxWidth: 820,
        display: "flex",
        flexDirection: "column",
        gap: 20,
      }}
    >
      <div>
        <Typography
          style={{ fontWeight: 800, fontSize: "1.02rem", color: textPrimary }}
        >
          Identidade Visual & Logotipos
        </Typography>
        <Typography style={{ fontSize: "0.8rem", color: textMuted, marginTop: 2 }}>
          Selecione onde o logotipo será aplicado e envie um arquivo em formato PNG, SVG ou ICO.
        </Typography>
      </div>

      {/* 1. Seleção de Destino em Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
          gap: 12,
        }}
      >
        {LOGO_TARGETS.map((target) => {
          const active = selectedOption === target.value;
          return (
            <div
              key={target.value}
              onClick={() => setSelectedOption(target.value)}
              style={{
                padding: "14px 16px",
                borderRadius: 12,
                backgroundColor: active
                  ? isDark
                    ? "rgba(16, 185, 129, 0.12)"
                    : "rgba(16, 185, 129, 0.08)"
                  : cardBg,
                border: active
                  ? "1px solid #10b981"
                  : `1px solid ${borderCol}`,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 4,
                }}
              >
                <ImageOutlinedIcon
                  style={{
                    fontSize: 18,
                    color: active ? "#10b981" : textMuted,
                  }}
                />
                {active && (
                  <CheckCircleRoundedIcon
                    style={{ fontSize: 18, color: "#10b981" }}
                  />
                )}
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "0.86rem",
                  color: active ? "#10b981" : textPrimary,
                }}
              >
                {target.title}
              </div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: textMuted,
                  marginTop: 2,
                  lineHeight: 1.4,
                }}
              >
                {target.subtitle}
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Área de Upload */}
      <label
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          padding: "28px 20px",
          borderRadius: 14,
          border: file
            ? "2px dashed #10b981"
            : `2px dashed ${isDark ? "rgba(148,163,184,0.28)" : "#cbd5e1"}`,
          backgroundColor: cardBg,
          cursor: "pointer",
          textAlign: "center",
        }}
      >
        <input
          type="file"
          accept=".png,.ico,.svg"
          onChange={handleFileChange}
          style={{ display: "none" }}
        />
        <CloudUploadOutlinedIcon
          style={{ fontSize: 34, color: "#10b981" }}
        />
        <div
          style={{
            fontWeight: 700,
            fontSize: "0.9rem",
            color: textPrimary,
          }}
        >
          {selectedFileName
            ? `Arquivo selecionado: ${selectedFileName}`
            : "Clique aqui para escolher a imagem (PNG, SVG ou ICO)"}
        </div>
        <div style={{ fontSize: "0.75rem", color: textMuted }}>
          Recomendado fundo transparente
        </div>
      </label>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ButtonWithSpinner
          type="submit"
          loading={submitting}
          variant="contained"
          color="primary"
          style={{ padding: "8px 24px" }}
        >
          Enviar Logotipo
        </ButtonWithSpinner>
      </div>
    </form>
  );
};

export default Uploader;

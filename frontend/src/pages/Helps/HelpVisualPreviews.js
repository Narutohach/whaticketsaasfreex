import React, { useState, useEffect } from "react";
import { useTheme, Tooltip } from "@mui/material";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import RadioButtonUncheckedRoundedIcon from "@mui/icons-material/RadioButtonUncheckedRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import ArrowForwardRoundedIcon from "@mui/icons-material/ArrowForwardRounded";
import { MESSAGE_VARIABLES } from "./helpContent";

const CHECKLIST_STORAGE_KEY = "hacto_help_checklist_v1";

/**
 * Renderiza componentes visuais em HTML/CSS rico para ilustrar cada função
 * da Central de Ajuda sem depender de blocos cansativos de texto puro.
 */
const HelpVisualPreview = ({ articleId, onNavigate }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  const surfaceBg = isDark ? "rgba(15, 23, 42, 0.75)" : "#f8fafc";
  const cardBg = isDark ? "rgba(30, 41, 59, 0.7)" : "#ffffff";
  const borderCol = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const mutedText = isDark ? "#94a3b8" : "#64748b";
  const primaryText = isDark ? "#f8fafc" : "#0f172a";

  // Estado interativo para o Checklist de Configuração Inicial
  const [checkedItems, setCheckedItems] = useState(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedItems));
    } catch {
      // ignore storage errors
    }
  }, [checkedItems]);

  const toggleCheck = (key) => {
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // 1. VISÃO GERAL: Pipeline visual de ponta a ponta
  if (articleId === "visao-geral") {
    const stages = [
      {
        step: "1",
        title: "Conexão",
        subtitle: "WhatsApp QR ou Oficial",
        badge: "CONECTADO",
        color: "#10b981",
        path: "/connections",
      },
      {
        step: "2",
        title: "Fila & Triagem",
        subtitle: "[1] Comercial  [2] Suporte",
        badge: "SETORIZAÇÃO",
        color: "#3b82f6",
        path: "/queues",
      },
      {
        step: "3",
        title: "Atendimento",
        subtitle: "Aguardando ➔ Atendendo",
        badge: "HUMANO / IA",
        color: "#8b5cf6",
        path: "/tickets",
      },
      {
        step: "4",
        title: "Conclusão",
        subtitle: "Despedida + Avaliação ⭐",
        badge: "RESOLVIDO",
        color: "#f59e0b",
        path: "/tickets",
      },
    ];

    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 16,
          borderRadius: 14,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        <div
          style={{
            fontSize: "0.72rem",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "#10b981",
            marginBottom: 12,
          }}
        >
          Fluxo Visual do Atendimento (Clique em qualquer etapa para abrir)
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: 10,
          }}
        >
          {stages.map((s) => (
            <div
              key={s.step}
              onClick={() => onNavigate && onNavigate(s.path)}
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                backgroundColor: cardBg,
                border: `1px solid ${s.color}40`,
                cursor: "pointer",
                transition: "transform 0.15s ease, border-color 0.15s ease",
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
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    backgroundColor: `${s.color}22`,
                    color: s.color,
                    fontWeight: 800,
                    fontSize: "0.78rem",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {s.step}
                </span>
                <span
                  style={{
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 6,
                    backgroundColor: `${s.color}18`,
                    color: s.color,
                  }}
                >
                  {s.badge}
                </span>
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  color: primaryText,
                  marginBottom: 2,
                }}
              >
                {s.title}
              </div>
              <div style={{ fontSize: "0.76rem", color: mutedText }}>
                {s.subtitle}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 2. CHECKLIST INTERATIVO DE CONFIGURAÇÃO INICIAL
  if (articleId === "checklist-configuracao") {
    const items = [
      {
        id: "conn",
        label: "1. Conectar o WhatsApp com status CONECTADO",
        path: "/connections",
      },
      {
        id: "queue",
        label: "2. Criar pelo menos 1 Fila (ex.: Comercial, Suporte) e vincular à conexão",
        path: "/queues",
      },
      {
        id: "greet",
        label: "3. Preencher a Mensagem de Saudação (na fila ou na conexão)",
        path: "/connections",
      },
      {
        id: "users",
        label: "4. Cadastrar atendentes e vinculá-los às suas filas",
        path: "/users",
      },
      {
        id: "hours",
        label: "5. Configurar Horário de Expediente em Configurações",
        path: "/settings",
      },
      {
        id: "quick",
        label: "6. Criar Respostas Rápidas (/atalho) para dúvidas frequentes",
        path: "/quick-messages",
      },
    ];
    const doneCount = items.filter((i) => checkedItems[i.id]).length;
    const progress = Math.round((doneCount / items.length) * 100);

    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 16,
          borderRadius: 14,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <span
            style={{
              fontSize: "0.78rem",
              fontWeight: 700,
              color: primaryText,
            }}
          >
            Checklist Interativo de Implantação (clique para marcar)
          </span>
          <span
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              color: "#10b981",
              backgroundColor: "rgba(16, 185, 129, 0.14)",
              padding: "2px 10px",
              borderRadius: 999,
            }}
          >
            {doneCount}/{items.length} concluídos ({progress}%)
          </span>
        </div>

        {/* Barra de progresso */}
        <div
          style={{
            height: 7,
            borderRadius: 999,
            backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0",
            overflow: "hidden",
            marginBottom: 12,
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: "100%",
              background: "linear-gradient(90deg, #10b981 0%, #34d399 100%)",
              transition: "width 0.25s ease",
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {items.map((item) => {
            const done = Boolean(checkedItems[item.id]);
            return (
              <div
                key={item.id}
                onClick={() => toggleCheck(item.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 12px",
                  borderRadius: 10,
                  backgroundColor: done
                    ? isDark
                      ? "rgba(16, 185, 129, 0.10)"
                      : "rgba(16, 185, 129, 0.08)"
                    : cardBg,
                  border: done
                    ? "1px solid rgba(16, 185, 129, 0.35)"
                    : `1px solid ${borderCol}`,
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {done ? (
                    <CheckCircleRoundedIcon
                      style={{ color: "#10b981", fontSize: 20 }}
                    />
                  ) : (
                    <RadioButtonUncheckedRoundedIcon
                      style={{ color: mutedText, fontSize: 20 }}
                    />
                  )}
                  <span
                    style={{
                      fontSize: "0.83rem",
                      fontWeight: done ? 600 : 500,
                      color: done ? "#10b981" : primaryText,
                      textDecoration: done ? "line-through" : "none",
                    }}
                  >
                    {item.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onNavigate) onNavigate(item.path);
                  }}
                  style={{
                    border: "none",
                    backgroundColor: isDark
                      ? "rgba(255,255,255,0.06)"
                      : "#f1f5f9",
                    color: isDark ? "#cbd5e1" : "#334155",
                    borderRadius: 7,
                    padding: "4px 9px",
                    fontSize: "0.72rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Abrir →
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. ANATOMIA DO CARD DE ATENDIMENTO (TICKET)
  if (articleId === "atendimentos") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 16,
          borderRadius: 14,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        <div
          style={{
            fontSize: "0.72rem",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "#10b981",
            marginBottom: 10,
          }}
        >
          Anatomia Visual do Card de Atendimento
        </div>

        {/* Simulação das abas */}
        <div
          style={{
            display: "flex",
            gap: 8,
            marginBottom: 12,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              padding: "5px 12px",
              borderRadius: 8,
              backgroundColor: "rgba(16, 185, 129, 0.16)",
              borderBottom: "2px solid #10b981",
              color: "#10b981",
              fontWeight: 700,
              fontSize: "0.75rem",
            }}
          >
            ATENDENDO (Você já assumiu)
          </span>
          <span
            style={{
              padding: "5px 12px",
              borderRadius: 8,
              backgroundColor: cardBg,
              border: `1px solid ${borderCol}`,
              color: mutedText,
              fontWeight: 600,
              fontSize: "0.75rem",
            }}
          >
            AGUARDANDO (Fila de espera)
          </span>
          <span
            style={{
              padding: "5px 12px",
              borderRadius: 8,
              backgroundColor: cardBg,
              border: `1px solid ${borderCol}`,
              color: mutedText,
              fontWeight: 600,
              fontSize: "0.75rem",
            }}
          >
            RESOLVIDOS (Histórico)
          </span>
        </div>

        {/* Mockup HTML do Ticket */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 14px",
            borderRadius: 12,
            backgroundColor: cardBg,
            border: `1px solid ${borderCol}`,
            borderLeft: "4px solid #10b981",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                color: "#fff",
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.9rem",
              }}
            >
              DH
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: "0.9rem", color: primaryText }}>
                  Daniel Hach
                </span>
                <span style={{ fontSize: "0.72rem", color: mutedText }}>
                  14:32
                </span>
              </div>
              <div style={{ fontSize: "0.8rem", color: mutedText, marginBottom: 6 }}>
                Olá! Gostaria de saber sobre o plano empresarial...
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 5,
                    backgroundColor: "rgba(16, 185, 129, 0.15)",
                    color: "#10b981",
                    border: "1px solid rgba(16, 185, 129, 0.3)",
                  }}
                >
                  CONEXÃO: WHATSAPP PRINCIPAL
                </span>
                <span
                  style={{
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 5,
                    backgroundColor: "rgba(59, 130, 246, 0.15)",
                    color: "#60a5fa",
                    border: "1px solid rgba(59, 130, 246, 0.3)",
                  }}
                >
                  FILA: COMERCIAL
                </span>
                <span
                  style={{
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: 5,
                    backgroundColor: "rgba(139, 92, 246, 0.15)",
                    color: "#a78bfa",
                    border: "1px solid rgba(139, 92, 246, 0.3)",
                  }}
                >
                  TAG: VIP
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <span
              style={{
                padding: "5px 10px",
                borderRadius: 7,
                backgroundColor: "rgba(14, 165, 233, 0.15)",
                color: "#38bdf8",
                border: "1px solid rgba(14, 165, 233, 0.3)",
                fontSize: "0.73rem",
                fontWeight: 700,
              }}
            >
              Transferir
            </span>
            <span
              style={{
                padding: "5px 10px",
                borderRadius: 7,
                backgroundColor: "rgba(239, 68, 68, 0.15)",
                color: "#f87171",
                border: "1px solid rgba(239, 68, 68, 0.3)",
                fontSize: "0.73rem",
                fontWeight: 700,
              }}
            >
              Finalizar
            </span>
          </div>
        </div>
      </div>
    );
  }

  // 4. NOTA INTERNA VS MENSAGEM DO CLIENTE
  if (articleId === "nota-interna") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
        }}
      >
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: "rgba(16, 185, 129, 0.10)",
            border: "1px solid rgba(16, 185, 129, 0.3)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 700,
              fontSize: "0.78rem",
              color: "#10b981",
              marginBottom: 6,
            }}
          >
            <WhatsAppIcon style={{ fontSize: 16 }} /> Aba WhatsApp (Pública)
          </div>
          <div style={{ fontSize: "0.8rem", color: primaryText }}>
            "Olá Daniel, seu boleto já foi atualizado!"
          </div>
          <div style={{ fontSize: "0.7rem", color: mutedText, marginTop: 6 }}>
            ✓ Enviada ao celular do cliente no WhatsApp.
          </div>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 12,
            backgroundColor: "rgba(245, 158, 11, 0.12)",
            border: "1px dashed rgba(245, 158, 11, 0.55)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 700,
              fontSize: "0.78rem",
              color: "#f59e0b",
              marginBottom: 6,
            }}
          >
            <LockOutlinedIcon style={{ fontSize: 16 }} /> Aba Nota Interna (Privada)
          </div>
          <div style={{ fontSize: "0.8rem", color: primaryText }}>
            "⚠️ Equipe: cliente pediu 10% de desconto, autorizado pela gerência."
          </div>
          <div style={{ fontSize: "0.7rem", color: mutedText, marginTop: 6 }}>
            🔒 Invisível para o cliente. Só os atendentes veem.
          </div>
        </div>
      </div>
    );
  }

  // 5. RESPOSTAS RÁPIDAS (/atalho)
  if (articleId === "respostas-rapidas") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 14,
          borderRadius: 12,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        <div
          style={{
            fontSize: "0.72rem",
            fontWeight: 700,
            color: "#10b981",
            marginBottom: 8,
            textTransform: "uppercase",
          }}
        >
          Demonstração Visual: Digitando "/" no Chat
        </div>
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            backgroundColor: cardBg,
            border: `1px solid ${borderCol}`,
            marginBottom: 6,
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 10px",
              borderRadius: 8,
              backgroundColor: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.3)",
            }}
          >
            <div>
              <strong style={{ color: "#10b981", fontSize: "0.82rem" }}>/pix</strong>
              <span style={{ fontSize: "0.78rem", color: primaryText, marginLeft: 8 }}>
                Nossa chave PIX CNPJ é 00.000.000/0001-00...
              </span>
            </div>
            <span
              style={{
                fontSize: "0.68rem",
                padding: "2px 6px",
                borderRadius: 5,
                backgroundColor: "rgba(16, 185, 129, 0.2)",
                color: "#10b981",
                fontWeight: 700,
              }}
            >
              Enter ↵
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 10px",
              borderRadius: 8,
            }}
          >
            <div>
              <strong style={{ color: mutedText, fontSize: "0.82rem" }}>/catalogo</strong>
              <span style={{ fontSize: "0.78rem", color: mutedText, marginLeft: 8 }}>
                Segue nosso catálogo atualizado em PDF 📎
              </span>
            </div>
          </div>
        </div>
        <div
          style={{
            padding: "9px 14px",
            borderRadius: 999,
            backgroundColor: cardBg,
            border: "1px solid #10b981",
            fontSize: "0.84rem",
            color: primaryText,
          }}
        >
          <span style={{ color: "#10b981", fontWeight: 700 }}>/pix</span>
          <span style={{ opacity: 0.4 }}>|</span>
        </div>
      </div>
    );
  }

  // 6. KANBAN: Funil visual em colunas
  if (articleId === "kanban") {
    const cols = [
      { title: "Em Aberto", count: 3, color: "#64748b", card: "Daniel Hach • R$ 1.200" },
      { title: "Em Negociação", count: 2, color: "#3b82f6", card: "Maria Silva • Proposta enviada" },
      { title: "Fechado ✓", count: 5, color: "#10b981", card: "Empresa XYZ • Contrato assinado" },
    ];
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        {cols.map((col) => (
          <div
            key={col.title}
            style={{
              padding: 10,
              borderRadius: 10,
              backgroundColor: cardBg,
              border: `1px solid ${borderCol}`,
              borderTop: `3px solid ${col.color}`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <span style={{ fontWeight: 700, fontSize: "0.78rem", color: primaryText }}>
                {col.title}
              </span>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  padding: "1px 6px",
                  borderRadius: 6,
                  backgroundColor: `${col.color}22`,
                  color: col.color,
                }}
              >
                {col.count}
              </span>
            </div>
            <div
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                backgroundColor: surfaceBg,
                border: `1px solid ${borderCol}`,
                fontSize: "0.75rem",
                color: primaryText,
                fontWeight: 500,
              }}
            >
              {col.card}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // 7. AGENDAMENTOS: Estados visuais no calendário
  if (articleId === "agendamentos") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 10,
        }}
      >
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 10,
            backgroundColor: "rgba(16, 185, 129, 0.14)",
            border: "1px solid rgba(16, 185, 129, 0.35)",
            borderLeft: "3px solid #10b981",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.78rem", color: "#10b981" }}>
            🕒 PENDENTE (Editável)
          </div>
          <div style={{ fontSize: "0.75rem", color: primaryText, marginTop: 4 }}>
            Pode alterar o horário ou excluir antes do envio.
          </div>
        </div>

        <div
          style={{
            padding: "10px 12px",
            borderRadius: 10,
            backgroundColor: "rgba(16, 185, 129, 0.08)",
            border: "1px dashed rgba(16, 185, 129, 0.45)",
            borderLeft: "3px solid #059669",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.78rem", color: "#34d399" }}>
            ✓ CUMPRIDO (Registro Permanente)
          </div>
          <div style={{ fontSize: "0.75rem", color: primaryText, marginTop: 4 }}>
            Já enviado ao cliente. Fica salvo no histórico e bloqueado contra exclusão.
          </div>
        </div>
      </div>
    );
  }

  // 8. CONTATOS: Anatomia do Número DDI + DDD + Número
  if (articleId === "adicionar-contato") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 14,
          borderRadius: 12,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
        }}
      >
        <div
          style={{
            fontSize: "0.72rem",
            fontWeight: 700,
            color: "#10b981",
            textTransform: "uppercase",
            marginBottom: 8,
          }}
        >
          Formato Correto do Número (Apenas dígitos)
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 10,
          }}
        >
          <div
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              backgroundColor: "rgba(16, 185, 129, 0.15)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: "#10b981",
              fontWeight: 800,
              fontSize: "0.86rem",
            }}
          >
            55 <span style={{ fontSize: "0.7rem", fontWeight: 600 }}>(DDI Brasil)</span>
          </div>
          <span style={{ fontWeight: 700, color: mutedText }}>+</span>
          <div
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              backgroundColor: "rgba(59, 130, 246, 0.15)",
              border: "1px solid rgba(59, 130, 246, 0.35)",
              color: "#60a5fa",
              fontWeight: 800,
              fontSize: "0.86rem",
            }}
          >
            49 <span style={{ fontSize: "0.7rem", fontWeight: 600 }}>(DDD)</span>
          </div>
          <span style={{ fontWeight: 700, color: mutedText }}>+</span>
          <div
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              backgroundColor: "rgba(139, 92, 246, 0.15)",
              border: "1px solid rgba(139, 92, 246, 0.35)",
              color: "#a78bfa",
              fontWeight: 800,
              fontSize: "0.86rem",
            }}
          >
            999998888 <span style={{ fontSize: "0.7rem", fontWeight: 600 }}>(Número)</span>
          </div>
          <ArrowForwardRoundedIcon style={{ color: mutedText, fontSize: 18 }} />
          <code
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              backgroundColor: cardBg,
              border: `1px solid ${borderCol}`,
              color: primaryText,
              fontWeight: 700,
              fontSize: "0.85rem",
            }}
          >
            ✅ 5549999998888
          </code>
        </div>
      </div>
    );
  }

  // 9. SAUDAÇÃO: Matriz visual dos 3 cenários de filas
  if (articleId === "saudacao") {
    const scenarios = [
      {
        badge: "0 FILAS",
        title: "Conexão sem fila",
        desc: "Envia a Saudação da Conexão assim que o cliente manda a 1ª mensagem.",
        color: "#64748b",
      },
      {
        badge: "1 FILA (Recomendado)",
        title: "Conexão com 1 única fila",
        desc: "Envia direto a Saudação da Fila. Deixe a da conexão em branco para não duplicar.",
        color: "#10b981",
      },
      {
        badge: "2+ FILAS (Chatbot)",
        title: "Múltiplos setores",
        desc: "Envia Saudação da Conexão + Menu numerado ([1] Comercial, [2] Suporte).",
        color: "#3b82f6",
      },
    ];

    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 10,
        }}
      >
        {scenarios.map((sc) => (
          <div
            key={sc.badge}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: cardBg,
              border: `1px solid ${sc.color}45`,
              borderTop: `3px solid ${sc.color}`,
            }}
          >
            <span
              style={{
                fontSize: "0.66rem",
                fontWeight: 800,
                padding: "2px 7px",
                borderRadius: 5,
                backgroundColor: `${sc.color}20`,
                color: sc.color,
              }}
            >
              {sc.badge}
            </span>
            <div
              style={{
                fontWeight: 700,
                fontSize: "0.84rem",
                color: primaryText,
                marginTop: 6,
                marginBottom: 4,
              }}
            >
              {sc.title}
            </div>
            <div style={{ fontSize: "0.76rem", color: mutedText, lineHeight: 1.45 }}>
              {sc.desc}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // 10. FLUXOS (HACTOFLOW) & IA
  if (articleId === "fluxos" || articleId === "ia-prompts") {
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          padding: 14,
          borderRadius: 12,
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        {[
          { label: "⚡ Cliente entra na Fila", color: "#10b981" },
          {
            label:
              articleId === "fluxos"
                ? "🤖 Bloco de Pergunta / Menu"
                : "✨ IA (OpenAI / Gemini) responde",
            color: "#8b5cf6",
          },
          { label: "👤 Atendente Aceita o Ticket", color: "#3b82f6" },
          { label: "✅ Humano assume a conversa", color: "#f59e0b" },
        ].map((node, idx, arr) => (
          <React.Fragment key={node.label}>
            <div
              style={{
                padding: "7px 12px",
                borderRadius: 9,
                backgroundColor: cardBg,
                border: `1px solid ${node.color}55`,
                color: primaryText,
                fontSize: "0.78rem",
                fontWeight: 600,
              }}
            >
              {node.label}
            </div>
            {idx < arr.length - 1 && (
              <ArrowForwardRoundedIcon style={{ color: mutedText, fontSize: 16 }} />
            )}
          </React.Fragment>
        ))}
      </div>
    );
  }

  // 11. TABELA COMPARATIVA DE PERFIS DE USUÁRIO (User vs Supervisor vs Admin)
  if (articleId === "usuarios") {
    const rows = [
      { feat: "Atender tickets das próprias filas", user: true, sup: true, adm: true },
      { feat: "Ver e transferir tickets de colegas da fila", user: false, sup: true, adm: true },
      { feat: "Acessar Relatórios e gerenciar Tags", user: false, sup: true, adm: true },
      { feat: "Gerenciar Conexões, Filas, Usuários e Financeiro", user: false, sup: false, adm: true },
    ];
    return (
      <div
        style={{
          marginTop: 12,
          marginBottom: 14,
          borderRadius: 12,
          overflow: "hidden",
          border: `1px solid ${borderCol}`,
          backgroundColor: cardBg,
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.6fr repeat(3, 90px)",
            padding: "8px 12px",
            backgroundColor: surfaceBg,
            borderBottom: `1px solid ${borderCol}`,
            fontSize: "0.72rem",
            fontWeight: 700,
            color: mutedText,
            textTransform: "uppercase",
          }}
        >
          <span>Permissão no Sistema</span>
          <span style={{ textAlign: "center" }}>User</span>
          <span style={{ textAlign: "center", color: "#38bdf8" }}>Supervisor</span>
          <span style={{ textAlign: "center", color: "#10b981" }}>Admin</span>
        </div>
        {rows.map((r, i) => (
          <div
            key={r.feat}
            style={{
              display: "grid",
              gridTemplateColumns: "1.6fr repeat(3, 90px)",
              padding: "8px 12px",
              borderBottom: i < rows.length - 1 ? `1px solid ${borderCol}` : "none",
              fontSize: "0.79rem",
              color: primaryText,
              alignItems: "center",
            }}
          >
            <span>{r.feat}</span>
            <span style={{ textAlign: "center" }}>{r.user ? "✅" : "—"}</span>
            <span style={{ textAlign: "center" }}>{r.sup ? "✅" : "—"}</span>
            <span style={{ textAlign: "center" }}>{r.adm ? "✅" : "—"}</span>
          </div>
        ))}
      </div>
    );
  }

  return null;
};

/**
 * Simulador interativo de variáveis de mensagem (para a seção Mensagens Automáticas)
 */
export const InteractiveVariablesCard = () => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const [copiedTag, setCopiedTag] = useState(null);
  const [template, setTemplate] = useState(
    "{{ms}}, {{firstName}}! Tudo bem? Seu protocolo de atendimento é #{{protocol}} (iniciado às {{hora}})."
  );

  const handleCopy = (tag) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(tag);
    }
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 1500);
  };

  const handleInsertVariable = (tag) => {
    setTemplate((prev) => `${prev} ${tag}`);
  };

  const renderedPreview = template
    .replace(/\{\{firstName\}\}/g, "Daniel")
    .replace(/\{\{name\}\}/g, "Daniel Hach")
    .replace(/\{\{ms\}\}/g, "Boa tarde")
    .replace(/\{\{gretting\}\}/g, "Boa tarde")
    .replace(/\{\{protocol\}\}/g, "2026111298")
    .replace(/\{\{hora\}\}/g, "14:35:10");

  return (
    <div
      style={{
        marginTop: 12,
        padding: 18,
        borderRadius: 16,
        backgroundColor: isDark ? "rgba(15, 23, 42, 0.85)" : "#ffffff",
        border: isDark
          ? "1px solid rgba(16, 185, 129, 0.28)"
          : "1px solid #cbd5e1",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 12,
        }}
      >
        <div>
          <div
            style={{
              fontWeight: 700,
              fontSize: "0.95rem",
              color: isDark ? "#f8fafc" : "#0f172a",
            }}
          >
            ✨ Laboratório Interativo de Variáveis Dinâmicas
          </div>
          <div
            style={{
              fontSize: "0.78rem",
              color: isDark ? "#94a3b8" : "#64748b",
            }}
          >
            Clique em uma variável para copiar ou testar ao vivo como a mensagem chega no WhatsApp do cliente:
          </div>
        </div>
      </div>

      {/* Chips de variáveis clicáveis */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 14,
        }}
      >
        {MESSAGE_VARIABLES.map((v) => {
          const isCopied = copiedTag === v.tag;
          return (
            <Tooltip
              key={v.tag}
              title="Clique para copiar e inserir no teste abaixo"
              arrow
            >
              <button
                type="button"
                onClick={() => {
                  handleCopy(v.tag);
                  handleInsertVariable(v.tag);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 12px",
                  borderRadius: 10,
                  border: isCopied
                    ? "1px solid #10b981"
                    : isDark
                    ? "1px solid rgba(255,255,255,0.1)"
                    : "1px solid #e2e8f0",
                  backgroundColor: isCopied
                    ? "rgba(16, 185, 129, 0.18)"
                    : isDark
                    ? "rgba(30, 41, 59, 0.8)"
                    : "#f8fafc",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <code
                  style={{
                    color: "#10b981",
                    fontWeight: 800,
                    fontSize: "0.8rem",
                  }}
                >
                  {v.tag}
                </code>
                <span
                  style={{
                    fontSize: "0.75rem",
                    color: isDark ? "#cbd5e1" : "#475569",
                  }}
                >
                  {v.desc}
                </span>
                {isCopied ? (
                  <CheckRoundedIcon style={{ fontSize: 15, color: "#10b981" }} />
                ) : (
                  <ContentCopyRoundedIcon
                    style={{
                      fontSize: 14,
                      color: isDark ? "#64748b" : "#94a3b8",
                    }}
                  />
                )}
              </button>
            </Tooltip>
          );
        })}
      </div>

      {/* Comparativo lado a lado: Como você escreve vs Como o cliente recebe */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
          gap: 12,
        }}
      >
        <div>
          <div
            style={{
              fontSize: "0.72rem",
              fontWeight: 700,
              textTransform: "uppercase",
              color: isDark ? "#94a3b8" : "#64748b",
              marginBottom: 6,
            }}
          >
            1. Digite seu modelo de mensagem:
          </div>
          <textarea
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            rows={3}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 10,
              border: isDark
                ? "1px solid rgba(255,255,255,0.12)"
                : "1px solid #cbd5e1",
              backgroundColor: isDark ? "#080c14" : "#f8fafc",
              color: isDark ? "#f8fafc" : "#0f172a",
              fontSize: "0.82rem",
              fontFamily: "inherit",
              resize: "vertical",
              outline: "none",
            }}
          />
        </div>

        <div>
          <div
            style={{
              fontSize: "0.72rem",
              fontWeight: 700,
              textTransform: "uppercase",
              color: "#10b981",
              marginBottom: 6,
            }}
          >
            2. Prévia em tempo real no WhatsApp (Contato: Daniel Hach):
          </div>
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "12px 12px 12px 2px",
              backgroundColor: isDark
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(16, 185, 129, 0.1)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: isDark ? "#f8fafc" : "#0f172a",
              fontSize: "0.84rem",
              lineHeight: 1.5,
              minHeight: 74,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <span>{renderedPreview}</span>
            <span
              style={{
                alignSelf: "flex-end",
                fontSize: "0.68rem",
                color: "#10b981",
                fontWeight: 600,
                marginTop: 6,
              }}
            >
              14:35 ✓✓
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HelpVisualPreview;

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useHistory, useLocation } from "react-router-dom";
import {
  Paper,
  Typography,
  Modal,
  InputBase,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Button,
  IconButton,
  useTheme,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import RocketLaunchIcon from "@mui/icons-material/RocketLaunch";
import ForumIcon from "@mui/icons-material/Forum";
import ContactPhoneIcon from "@mui/icons-material/ContactPhone";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CampaignIcon from "@mui/icons-material/Campaign";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import ListAltIcon from "@mui/icons-material/ListAlt";
import UnfoldMoreRoundedIcon from "@mui/icons-material/UnfoldMoreRounded";
import UnfoldLessRoundedIcon from "@mui/icons-material/UnfoldLessRounded";
import PlayCircleOutlineRoundedIcon from "@mui/icons-material/PlayCircleOutlineRounded";
import { makeStyles } from "../../styles/makeStyles";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { i18n } from "../../translate/i18n";
import useHelps from "../../hooks/useHelps";
import categories from "./helpContent";
import HelpVisualPreview, { InteractiveVariablesCard } from "./HelpVisualPreviews";

const CATEGORY_ICONS = {
  rocket: RocketLaunchIcon,
  chat: ForumIcon,
  contacts: ContactPhoneIcon,
  bot: SmartToyIcon,
  ai: AutoAwesomeIcon,
  campaign: CampaignIcon,
  admin: AdminPanelSettingsIcon,
};

const CATEGORY_COLORS = {
  "primeiros-passos": "#10b981",
  atendimento: "#3b82f6",
  contatos: "#8b5cf6",
  "mensagens-automaticas": "#f59e0b",
  "automacao-ia": "#ec4899",
  campanhas: "#06b6d4",
  administracao: "#14b8a6",
};

const QUICK_TOPICS = [
  { label: "🚀 Fluxo Geral", id: "visao-geral" },
  { label: "✅ Checklist Inicial", id: "checklist-configuracao" },
  { label: "👋 Boas-vindas", id: "saudacao" },
  { label: "📅 Agendamentos", id: "agendamentos" },
  { label: "📋 Kanban", id: "kanban" },
  { label: "👥 Perfis de Usuário", id: "usuarios" },
];

const normalize = (text = "") =>
  text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const useStyles = makeStyles((theme) => ({
  root: {
    overflowY: "auto",
    paddingBottom: theme.spacing(5),
    paddingRight: theme.spacing(0.5),
    ...theme.scrollbarStyles,
  },
  hero: {
    padding: theme.spacing(3, 3.5),
    borderRadius: 18,
    marginBottom: theme.spacing(2.5),
    background:
      theme.palette.mode === "dark"
        ? "linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(15, 23, 42, 0.95) 55%, rgba(59, 130, 246, 0.10) 100%)"
        : "linear-gradient(135deg, rgba(16, 185, 129, 0.10) 0%, #ffffff 60%, rgba(59, 130, 246, 0.08) 100%)",
    border:
      theme.palette.mode === "dark"
        ? "1px solid rgba(16, 185, 129, 0.25)"
        : "1px solid #cbd5e1",
    boxShadow:
      theme.palette.mode === "dark"
        ? "0 12px 32px rgba(0, 0, 0, 0.35)"
        : "0 8px 24px rgba(15, 23, 42, 0.05)",
  },
  heroBadge: {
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
  },
  heroTitle: {
    fontWeight: 800,
    fontSize: "1.35rem",
    letterSpacing: "-0.02em",
    marginBottom: 4,
  },
  searchRow: {
    marginTop: theme.spacing(2),
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  search: {
    flex: "1 1 340px",
    maxWidth: 600,
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 14px",
    borderRadius: 12,
    backgroundColor:
      theme.palette.mode === "dark" ? "rgba(15, 23, 42, 0.85)" : "#ffffff",
    border:
      theme.palette.mode === "dark"
        ? "1px solid rgba(255, 255, 255, 0.14)"
        : "1px solid #cbd5e1",
    transition: "border-color 0.2s ease, box-shadow 0.2s ease",
    "&:focus-within": {
      borderColor: "#10b981",
      boxShadow: "0 0 0 3px rgba(16, 185, 129, 0.15)",
    },
  },
  quickTopicsRow: {
    marginTop: 12,
    display: "flex",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  categoryBar: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: theme.spacing(3),
  },
  section: {
    marginBottom: theme.spacing(3.5),
  },
  sectionHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: theme.spacing(1.5),
  },
  sectionTitle: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontWeight: 800,
    fontSize: "1.02rem",
  },
  articlesGrid: {
    display: "grid",
    gridTemplateColumns: "1fr",
    gap: 10,
  },
  accordion: {
    borderRadius: "14px !important",
    overflow: "hidden",
    backgroundColor:
      theme.palette.mode === "dark" ? "rgba(15, 23, 42, 0.85)" : "#ffffff",
    border:
      theme.palette.mode === "dark"
        ? "1px solid rgba(255, 255, 255, 0.08)"
        : "1px solid #e2e8f0",
    boxShadow: "none",
    transition: "border-color 0.18s ease, box-shadow 0.18s ease",
    "&:before": { display: "none" },
    "&.Mui-expanded": {
      borderColor: "rgba(16, 185, 129, 0.45)",
      boxShadow:
        theme.palette.mode === "dark"
          ? "0 8px 24px rgba(0, 0, 0, 0.35)"
          : "0 6px 20px rgba(16, 185, 129, 0.08)",
    },
  },
  articleTitle: {
    fontWeight: 700,
    fontSize: "0.95rem",
  },
  articleSummary: {
    opacity: 0.75,
    fontSize: "0.82rem",
    marginTop: 2,
  },
  stepsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: 10,
    marginTop: 4,
    marginBottom: 12,
  },
  stepCard: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 10,
    backgroundColor:
      theme.palette.mode === "dark"
        ? "rgba(30, 41, 59, 0.55)"
        : "#f8fafc",
    border:
      theme.palette.mode === "dark"
        ? "1px solid rgba(255, 255, 255, 0.06)"
        : "1px solid #e2e8f0",
  },
  stepNumber: {
    minWidth: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: "rgba(16, 185, 129, 0.16)",
    color: "#10b981",
    fontWeight: 800,
    fontSize: "0.76rem",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  tips: {
    marginTop: 10,
    padding: "12px 14px",
    borderRadius: 12,
    backgroundColor: "rgba(245, 158, 11, 0.10)",
    border: "1px solid rgba(245, 158, 11, 0.35)",
    "& ul": { margin: "6px 0 0", paddingLeft: 20 },
    "& li": { marginBottom: 4, lineHeight: 1.5, fontSize: "0.83rem" },
  },
  tipsTitle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontWeight: 700,
    fontSize: "0.82rem",
    color: "#f59e0b",
  },
  videos: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: theme.spacing(2),
  },
  videoCard: {
    cursor: "pointer",
    borderRadius: 14,
    overflow: "hidden",
    border: "1px solid rgba(127,127,127,0.18)",
    transition: "transform 0.2s",
    "&:hover": { transform: "translateY(-3px)" },
    "& img": {
      width: "100%",
      aspectRatio: "16/9",
      objectFit: "cover",
      display: "block",
    },
  },
  videoBody: { padding: theme.spacing(1.5) },
  videoModal: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  videoModalContent: {
    outline: "none",
    width: "90%",
    maxWidth: 1024,
    aspectRatio: "16/9",
    position: "relative",
    backgroundColor: "#000",
    borderRadius: 12,
    overflow: "hidden",
  },
  empty: {
    padding: theme.spacing(5),
    textAlign: "center",
    opacity: 0.75,
  },
}));

const Article = ({
  article,
  accentColor,
  expanded,
  onToggle,
  classes,
  onOpenPath,
}) => {
  return (
    <Accordion
      id={article.id}
      expanded={expanded}
      onChange={onToggle}
      className={classes.accordion}
      disableGutters
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon />}
        style={{
          borderLeft: `4px solid ${expanded ? "#10b981" : accentColor || "#10b981"}`,
          padding: "6px 18px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            gap: 12,
            paddingRight: 8,
            flexWrap: "wrap",
          }}
        >
          <div>
            <Typography className={classes.articleTitle}>
              {article.title}
            </Typography>
            <Typography className={classes.articleSummary}>
              {article.summary}
            </Typography>
          </div>
          {article.steps?.length > 0 && (
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 700,
                padding: "3px 9px",
                borderRadius: 999,
                backgroundColor: `${accentColor || "#10b981"}18`,
                color: accentColor || "#10b981",
                whiteSpace: "nowrap",
              }}
            >
              {article.steps.length} passos
            </span>
          )}
        </div>
      </AccordionSummary>

      <AccordionDetails
        style={{
          padding: "4px 20px 18px 22px",
          borderTop: "1px solid rgba(148, 163, 184, 0.12)",
        }}
      >
        {/* Prévia Visual Interativa em HTML (quando disponível para o artigo) */}
        <HelpVisualPreview articleId={article.id} onNavigate={onOpenPath} />

        {/* Passo a passo em cards numerados visuais */}
        {article.steps?.length > 0 && (
          <div className={classes.stepsGrid}>
            {article.steps.map((step, i) => (
              <div key={i} className={classes.stepCard}>
                <span
                  className={classes.stepNumber}
                  style={{
                    backgroundColor: `${accentColor || "#10b981"}20`,
                    color: accentColor || "#10b981",
                  }}
                >
                  {i + 1}
                </span>
                <span style={{ fontSize: "0.84rem", lineHeight: 1.48 }}>
                  {step}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Dicas e Solução de Problemas */}
        {article.tips?.length > 0 && (
          <div className={classes.tips}>
            <span className={classes.tipsTitle}>
              <LightbulbOutlinedIcon fontSize="small" /> Dicas importantes e solução de dúvidas
            </span>
            <ul>
              {article.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Botão direto para abrir a tela do sistema */}
        {article.path && (
          <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
            <Button
              size="small"
              variant="outlined"
              color="primary"
              endIcon={<OpenInNewIcon fontSize="small" />}
              onClick={() => onOpenPath(article.path)}
              style={{
                borderRadius: 9,
                fontWeight: 700,
                padding: "5px 14px",
              }}
            >
              Ir para esta tela
            </Button>
          </div>
        )}
      </AccordionDetails>
    </Accordion>
  );
};

const Helps = () => {
  const classes = useStyles();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const history = useHistory();
  const location = useLocation();
  const { list } = useHelps();
  const [videos, setVideos] = useState([]);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  // Permite múltiplos artigos abertos (por padrão já abre Visão Geral e Checklist para encantar visualmente)
  const [expandedMap, setExpandedMap] = useState(() => {
    if (location.hash) {
      return { [location.hash.slice(1)]: true };
    }
    return {
      "visao-geral": true,
      "checklist-configuracao": true,
    };
  });

  useEffect(() => {
    (async () => {
      try {
        const helps = await list();
        setVideos(Array.isArray(helps) ? helps.filter((h) => h.video) : []);
      } catch {
        setVideos([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Link direto para um artigo (/helps#saudacao) rola até ele.
  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.slice(1);
    setExpandedMap((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      document
        .getElementById(id)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  }, [location.hash]);

  const jumpToArticle = (id) => {
    setCategory("all");
    setSearch("");
    setExpandedMap((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      document
        .getElementById(id)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
  };

  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    return categories
      .filter((c) => category === "all" || c.id === category)
      .map((c) => ({
        ...c,
        articles: c.articles.filter((a) => {
          if (!term) return true;
          const haystack = normalize(
            [
              a.title,
              a.summary,
              a.keywords,
              ...(a.steps || []),
              ...(a.tips || []),
            ].join(" ")
          );
          return term.split(/\s+/).every((t) => haystack.includes(t));
        }),
      }))
      .filter((c) => c.articles.length > 0);
  }, [search, category]);

  const totalArticles = categories.reduce((n, c) => n + c.articles.length, 0);
  const searching = search.trim().length > 0;

  const allVisibleIds = useMemo(
    () => filtered.flatMap((c) => c.articles.map((a) => a.id)),
    [filtered]
  );

  const areMostExpanded =
    allVisibleIds.length > 0 &&
    allVisibleIds.filter((id) => expandedMap[id]).length >=
      Math.ceil(allVisibleIds.length / 2);

  const handleToggleAll = () => {
    if (areMostExpanded) {
      setExpandedMap({});
    } else {
      const next = {};
      allVisibleIds.forEach((id) => {
        next[id] = true;
      });
      setExpandedMap(next);
    }
  };

  const handleEsc = useCallback((event) => {
    if (event.key === "Escape") setSelectedVideo(null);
  }, []);

  useEffect(() => {
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [handleEsc]);

  return (
    <MainContainer>
      <MainHeader>
        <Title>{i18n.t("helps.title")}</Title>
      </MainHeader>

      <div className={classes.root}>
        {/* Hero Visual */}
        <Paper elevation={0} className={classes.hero}>
          <div className={classes.heroBadge}>
            <AutoAwesomeIcon style={{ fontSize: 14 }} /> Guia Visual & Interativo
          </div>
          <Typography variant="h5" className={classes.heroTitle}>
            Central de Ajuda do Sistema
          </Typography>
          <Typography variant="body2" style={{ opacity: 0.82, maxWidth: 680 }}>
            Explore {totalArticles} guias visuais interativos com diagramas de fluxo,
            simulador de variáveis em tempo real e atalhos diretos para cada tela.
          </Typography>

          <div className={classes.searchRow}>
            <div className={classes.search}>
              <SearchIcon fontSize="small" style={{ color: "#10b981" }} />
              <InputBase
                fullWidth
                placeholder="Pesquise por função: boas-vindas, QR Code, variáveis, agendamentos, kanban..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                inputProps={{ "aria-label": "Buscar na ajuda" }}
                style={{ fontSize: "0.9rem" }}
              />
              {search && (
                <IconButton size="small" onClick={() => setSearch("")}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              )}
            </div>

            <Button
              size="small"
              variant="outlined"
              onClick={handleToggleAll}
              startIcon={
                areMostExpanded ? (
                  <UnfoldLessRoundedIcon />
                ) : (
                  <UnfoldMoreRoundedIcon />
                )
              }
              style={{
                borderRadius: 10,
                borderColor: isDark
                  ? "rgba(255,255,255,0.16)"
                  : "#cbd5e1",
                color: isDark ? "#e2e8f0" : "#334155",
                padding: "7px 14px",
              }}
            >
              {areMostExpanded ? "Recolher guias" : "Expandir todos"}
            </Button>
          </div>

          {/* Tópicos de acesso rápido */}
          <div className={classes.quickTopicsRow}>
            <span
              style={{
                fontSize: "0.74rem",
                fontWeight: 700,
                opacity: 0.7,
                marginRight: 4,
              }}
            >
              Acesso rápido:
            </span>
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => jumpToArticle(topic.id)}
                style={{
                  border: isDark
                    ? "1px solid rgba(255,255,255,0.12)"
                    : "1px solid #cbd5e1",
                  backgroundColor: isDark
                    ? "rgba(30, 41, 59, 0.75)"
                    : "rgba(255, 255, 255, 0.9)",
                  color: isDark ? "#e2e8f0" : "#1e293b",
                  borderRadius: 999,
                  padding: "4px 11px",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {topic.label}
              </button>
            ))}
          </div>
        </Paper>

        {/* Barra de Categorias com Contadores e Cores */}
        <div className={classes.categoryBar}>
          <button
            type="button"
            onClick={() => setCategory("all")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 11,
              border:
                category === "all"
                  ? "1px solid #10b981"
                  : isDark
                  ? "1px solid rgba(255,255,255,0.08)"
                  : "1px solid #e2e8f0",
              background:
                category === "all"
                  ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                  : isDark
                  ? "rgba(15, 23, 42, 0.8)"
                  : "#ffffff",
              color:
                category === "all"
                  ? "#ffffff"
                  : isDark
                  ? "#cbd5e1"
                  : "#334155",
              fontWeight: 700,
              fontSize: "0.82rem",
              cursor: "pointer",
              boxShadow:
                category === "all"
                  ? "0 4px 12px rgba(16, 185, 129, 0.25)"
                  : "none",
            }}
          >
            <span>Tudo</span>
            <span
              style={{
                padding: "1px 7px",
                borderRadius: 999,
                fontSize: "0.7rem",
                backgroundColor:
                  category === "all"
                    ? "rgba(255,255,255,0.22)"
                    : "rgba(148,163,184,0.18)",
              }}
            >
              {totalArticles}
            </span>
          </button>

          {categories.map((c) => {
            const Icon = CATEGORY_ICONS[c.icon] || ListAltIcon;
            const active = category === c.id;
            const accent = CATEGORY_COLORS[c.id] || "#10b981";
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 14px",
                  borderRadius: 11,
                  border: active
                    ? `1px solid ${accent}`
                    : isDark
                    ? "1px solid rgba(255,255,255,0.08)"
                    : "1px solid #e2e8f0",
                  backgroundColor: active
                    ? `${accent}22`
                    : isDark
                    ? "rgba(15, 23, 42, 0.8)"
                    : "#ffffff",
                  color: active
                    ? accent
                    : isDark
                    ? "#cbd5e1"
                    : "#334155",
                  fontWeight: 700,
                  fontSize: "0.82rem",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                <Icon style={{ fontSize: 17, color: active ? accent : accent }} />
                <span>{c.title}</span>
                <span
                  style={{
                    padding: "1px 7px",
                    borderRadius: 999,
                    fontSize: "0.7rem",
                    backgroundColor: active
                      ? `${accent}30`
                      : "rgba(148,163,184,0.16)",
                    color: active ? accent : undefined,
                  }}
                >
                  {c.articles.length}
                </span>
              </button>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <Paper elevation={0} className={classes.empty}>
            <Typography variant="subtitle1" style={{ fontWeight: 700 }}>
              Nenhum guia encontrado para "{search}"
            </Typography>
            <Typography variant="body2" style={{ marginTop: 4 }}>
              Tente buscar por outra palavra-chave ou clique em "Tudo" acima.
            </Typography>
          </Paper>
        )}

        {/* Listagem de Categorias e Artigos Visuais */}
        {filtered.map((c) => {
          const Icon = CATEGORY_ICONS[c.icon] || ListAltIcon;
          const accent = CATEGORY_COLORS[c.id] || "#10b981";
          return (
            <section key={c.id} className={classes.section}>
              <div className={classes.sectionHeader}>
                <Typography className={classes.sectionTitle}>
                  <span
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 9,
                      backgroundColor: `${accent}20`,
                      color: accent,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon fontSize="small" />
                  </span>
                  <span>{c.title}</span>
                </Typography>
              </div>

              <div className={classes.articlesGrid}>
                {c.articles.map((a) => {
                  const isOpen = searching
                    ? true
                    : Boolean(expandedMap[a.id]);
                  return (
                    <Article
                      key={a.id}
                      article={a}
                      accentColor={accent}
                      classes={classes}
                      expanded={isOpen}
                      onToggle={(_, openState) =>
                        setExpandedMap((prev) => ({
                          ...prev,
                          [a.id]: openState,
                        }))
                      }
                      onOpenPath={(path) => history.push(path)}
                    />
                  );
                })}
              </div>

              {/* Laboratório Interativo de Variáveis na seção Mensagens Automáticas */}
              {c.id === "mensagens-automaticas" && <InteractiveVariablesCard />}
            </section>
          );
        })}

        {/* Seção de Vídeos (quando cadastrados) */}
        {videos.length > 0 && !searching && (
          <section className={classes.section}>
            <div className={classes.sectionHeader}>
              <Typography className={classes.sectionTitle}>
                <PlayCircleOutlineRoundedIcon color="primary" /> Vídeos Tutoriais
              </Typography>
            </div>
            <div className={classes.videos}>
              {videos.map((record) => (
                <Paper
                  key={record.id || record.video}
                  elevation={0}
                  className={classes.videoCard}
                  onClick={() => setSelectedVideo(record.video)}
                >
                  <img
                    src={`https://img.youtube.com/vi/${record.video}/mqdefault.jpg`}
                    alt={record.title}
                  />
                  <div className={classes.videoBody}>
                    <Typography variant="subtitle2" style={{ fontWeight: 700 }}>
                      {record.title}
                    </Typography>
                    <Typography variant="caption" style={{ opacity: 0.75 }}>
                      {record.description}
                    </Typography>
                  </div>
                </Paper>
              ))}
            </div>
          </section>
        )}
      </div>

      <Modal
        open={Boolean(selectedVideo)}
        onClose={() => setSelectedVideo(null)}
        className={classes.videoModal}
      >
        <div className={classes.videoModalContent}>
          {selectedVideo && (
            <iframe
              style={{
                width: "100%",
                height: "100%",
                position: "absolute",
                top: 0,
                left: 0,
              }}
              src={`https://www.youtube.com/embed/${selectedVideo}`}
              title="YouTube video player"
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          )}
        </div>
      </Modal>
    </MainContainer>
  );
};

export default Helps;

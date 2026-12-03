import React, { useEffect, useState } from "react";
import {
  Switch,
  TextField,
  Button,
  Typography,
  IconButton,
  Tooltip,
  CircularProgress,
  useTheme,
} from "@mui/material";
import StarOutlineRoundedIcon from "@mui/icons-material/StarOutlineRounded";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import PhoneCallbackOutlinedIcon from "@mui/icons-material/PhoneCallbackOutlined";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";
import WavingHandOutlinedIcon from "@mui/icons-material/WavingHandOutlined";
import SwapHorizRoundedIcon from "@mui/icons-material/SwapHorizRounded";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import LoginOutlinedIcon from "@mui/icons-material/LoginOutlined";
import HourglassEmptyRoundedIcon from "@mui/icons-material/HourglassEmptyRounded";
import SettingsPhoneOutlinedIcon from "@mui/icons-material/SettingsPhoneOutlined";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import RouterOutlinedIcon from "@mui/icons-material/RouterOutlined";
import HubOutlinedIcon from "@mui/icons-material/HubOutlined";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";

import useSettings from "../../hooks/useSettings";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { toast } from "react-toastify";
import OnlyForSuperUser from "../../components/OnlyForSuperUser";
import useAuth from "../../hooks/useAuth.js";

export default function Options(props) {
  const { settings, scheduleTypeChanged } = props;
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  const [currentUser, setCurrentUser] = useState({});
  const { getCurrentUserInfo } = useAuth();
  const [, setLoading] = useState(false);

  useEffect(() => {
    async function findData() {
      setLoading(true);
      try {
        const user = await getCurrentUserInfo();
        setCurrentUser(user);
      } catch (e) {
        toast.error(e);
      }
      setLoading(false);
    }
    findData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [userRating, setUserRating] = useState("disabled");
  const [scheduleType, setScheduleType] = useState("disabled");
  const [callType, setCallType] = useState("enabled");
  const [chatbotType, setChatbotType] = useState("text");
  const [CheckMsgIsGroup, setCheckMsgIsGroupType] = useState("enabled");

  const [loadingUserRating, setLoadingUserRating] = useState(false);
  const [loadingScheduleType, setLoadingScheduleType] = useState(false);
  const [loadingCallType, setLoadingCallType] = useState(false);
  const [loadingChatbotType, setLoadingChatbotType] = useState(false);
  const [loadingCheckMsgIsGroup, setCheckMsgIsGroup] = useState(false);

  const [viewclosed, setviewclosed] = useState("disabled");
  const [loadingviewclosed, setLoadingviewclosed] = useState(false);

  const [viewgroups, setviewgroups] = useState("disabled");
  const [loadingviewgroups, setLoadingviewgroups] = useState(false);

  const [ipixcType, setIpIxcType] = useState("");
  const [loadingIpIxcType, setLoadingIpIxcType] = useState(false);
  const [tokenixcType, setTokenIxcType] = useState("");
  const [loadingTokenIxcType, setLoadingTokenIxcType] = useState(false);

  const [ipmkauthType, setIpMkauthType] = useState("");
  const [loadingIpMkauthType, setLoadingIpMkauthType] = useState(false);
  const [clientidmkauthType, setClientIdMkauthType] = useState("");
  const [loadingClientIdMkauthType, setLoadingClientIdMkauthType] = useState(false);
  const [clientsecretmkauthType, setClientSecrectMkauthType] = useState("");
  const [loadingClientSecrectMkauthType, setLoadingClientSecrectMkauthType] = useState(false);

  const [asaasType, setAsaasType] = useState("");
  const [loadingAsaasType, setLoadingAsaasType] = useState(false);

  const [pabxSipDomain, setPabxSipDomain] = useState("");
  const [loadingPabxSipDomain, setLoadingPabxSipDomain] = useState(false);
  const [pabxSipPort, setPabxSipPort] = useState("5060");
  const [loadingPabxSipPort, setLoadingPabxSipPort] = useState(false);
  const [pabxWebhookToken, setPabxWebhookToken] = useState("");
  const [pabxWebhookUrl, setPabxWebhookUrl] = useState("");
  const [generatingWebhookToken, setGeneratingWebhookToken] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [trial, settrial] = useState("3");
  const [loadingtrial, setLoadingtrial] = useState(false);

  const [viewregister, setviewregister] = useState("disabled");
  const [loadingviewregister, setLoadingviewregister] = useState(false);

  const [allowregister, setallowregister] = useState("disabled");
  const [loadingallowregister, setLoadingallowregister] = useState(false);

  const [SendGreetingAccepted, setSendGreetingAccepted] = useState("disabled");
  const [loadingSendGreetingAccepted, setLoadingSendGreetingAccepted] = useState(false);

  const [SettingsTransfTicket, setSettingsTransfTicket] = useState("disabled");
  const [loadingSettingsTransfTicket, setLoadingSettingsTransfTicket] = useState(false);

  const [sendGreetingMessageOneQueues, setSendGreetingMessageOneQueues] = useState("disabled");
  const [loadingSendGreetingMessageOneQueues, setLoadingSendGreetingMessageOneQueues] = useState(false);

  const { update } = useSettings();

  useEffect(() => {
    if (Array.isArray(settings) && settings.length) {
      const userRating = settings.find((s) => s.key === "userRating");
      if (userRating) setUserRating(userRating.value);

      const scheduleType = settings.find((s) => s.key === "scheduleType");
      if (scheduleType) setScheduleType(scheduleType.value);

      const callType = settings.find((s) => s.key === "call");
      if (callType) setCallType(callType.value);

      const CheckMsgIsGroup = settings.find((s) => s.key === "CheckMsgIsGroup");
      if (CheckMsgIsGroup) setCheckMsgIsGroupType(CheckMsgIsGroup.value);

      const allowregister = settings.find((s) => s.key === "allowregister");
      if (allowregister) setallowregister(allowregister.value);

      const viewclosed = settings.find((s) => s.key === "viewclosed");
      if (viewclosed) setviewclosed(viewclosed.value);

      const viewgroups = settings.find((s) => s.key === "viewgroups");
      if (viewgroups) setviewgroups(viewgroups.value);

      const SendGreetingAccepted = settings.find((s) => s.key === "sendGreetingAccepted");
      if (SendGreetingAccepted) setSendGreetingAccepted(SendGreetingAccepted.value);

      const SettingsTransfTicket = settings.find((s) => s.key === "sendMsgTransfTicket");
      if (SettingsTransfTicket) setSettingsTransfTicket(SettingsTransfTicket.value);

      const viewregister = settings.find((s) => s.key === "viewregister");
      if (viewregister) setviewregister(viewregister.value);

      const sendGreetingMessageOneQueues = settings.find(
        (s) => s.key === "sendGreetingMessageOneQueues"
      );
      if (sendGreetingMessageOneQueues) {
        setSendGreetingMessageOneQueues(sendGreetingMessageOneQueues.value);
      }

      const chatbotType = settings.find((s) => s.key === "chatBotType");
      if (chatbotType) setChatbotType(chatbotType.value || "text");

      const trial = settings.find((s) => s.key === "trial");
      if (trial) settrial(trial.value);

      const ipixcType = settings.find((s) => s.key === "ipixc");
      if (ipixcType) setIpIxcType(ipixcType.value);

      const tokenixcType = settings.find((s) => s.key === "tokenixc");
      if (tokenixcType) setTokenIxcType(tokenixcType.value);

      const ipmkauthType = settings.find((s) => s.key === "ipmkauth");
      if (ipmkauthType) setIpMkauthType(ipmkauthType.value);

      const clientidmkauthType = settings.find((s) => s.key === "clientidmkauth");
      if (clientidmkauthType) setClientIdMkauthType(clientidmkauthType.value);

      const clientsecretmkauthType = settings.find((s) => s.key === "clientsecretmkauth");
      if (clientsecretmkauthType) setClientSecrectMkauthType(clientsecretmkauthType.value);

      const asaasType = settings.find((s) => s.key === "asaas");
      if (asaasType) setAsaasType(asaasType.value);

      const pabxSipDomain = settings.find((s) => s.key === "pabxSipDomain");
      if (pabxSipDomain) setPabxSipDomain(pabxSipDomain.value);

      const pabxSipPort = settings.find((s) => s.key === "pabxSipPort");
      if (pabxSipPort) setPabxSipPort(pabxSipPort.value);

      const pabxWebhookToken = settings.find((s) => s.key === "pabxWebhookToken");
      if (pabxWebhookToken) {
        const isHashed = pabxWebhookToken.value.startsWith("sha256:");
        setPabxWebhookToken(isHashed ? "configured" : pabxWebhookToken.value);
        setPabxWebhookUrl(
          isHashed
            ? ""
            : `${import.meta.env.REACT_APP_BACKEND_URL}/webhooks/pabx/${pabxWebhookToken.value}/call-event`
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  async function handleChangeUserRating(value) {
    setUserRating(value);
    setLoadingUserRating(true);
    await update({ key: "userRating", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingUserRating(false);
  }

  async function handleallowregister(value) {
    setallowregister(value);
    setLoadingallowregister(true);
    await update({ key: "allowregister", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingallowregister(false);
  }

  async function handleviewclosed(value) {
    setviewclosed(value);
    setLoadingviewclosed(true);
    await update({ key: "viewclosed", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingviewclosed(false);
  }

  async function handleviewgroups(value) {
    setviewgroups(value);
    setLoadingviewgroups(true);
    await update({ key: "viewgroups", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingviewgroups(false);
  }

  async function handleSendGreetingMessageOneQueues(value) {
    setSendGreetingMessageOneQueues(value);
    setLoadingSendGreetingMessageOneQueues(true);
    await update({ key: "sendGreetingMessageOneQueues", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingSendGreetingMessageOneQueues(false);
  }

  async function handleviewregister(value) {
    setviewregister(value);
    setLoadingviewregister(true);
    await update({ key: "viewregister", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingviewregister(false);
  }

  async function handletrial(value) {
    settrial(value);
    setLoadingtrial(true);
    await update({ key: "trial", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingtrial(false);
  }

  async function handleScheduleType(value) {
    setScheduleType(value);
    setLoadingScheduleType(true);
    await update({ key: "scheduleType", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingScheduleType(false);
    if (typeof scheduleTypeChanged === "function") {
      scheduleTypeChanged(value);
    }
  }

  async function handleCallType(value) {
    setCallType(value);
    setLoadingCallType(true);
    await update({ key: "call", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingCallType(false);
  }

  async function handleChatbotType(value) {
    setChatbotType(value);
    setLoadingChatbotType(true);
    await update({ key: "chatBotType", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingChatbotType(false);
  }

  async function handleGroupType(value) {
    setCheckMsgIsGroupType(value);
    setCheckMsgIsGroup(true);
    await update({ key: "CheckMsgIsGroup", value });
    toast.success("Operação atualizada com sucesso.");
    setCheckMsgIsGroup(false);
  }

  async function handleSendGreetingAccepted(value) {
    setSendGreetingAccepted(value);
    setLoadingSendGreetingAccepted(true);
    await update({ key: "sendGreetingAccepted", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingSendGreetingAccepted(false);
  }

  async function handleSettingsTransfTicket(value) {
    setSettingsTransfTicket(value);
    setLoadingSettingsTransfTicket(true);
    await update({ key: "sendMsgTransfTicket", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingSettingsTransfTicket(false);
  }

  async function handleChangeIPIxc(value) {
    setIpIxcType(value);
    setLoadingIpIxcType(true);
    await update({ key: "ipixc", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingIpIxcType(false);
  }

  async function handleChangeTokenIxc(value) {
    setTokenIxcType(value);
    setLoadingTokenIxcType(true);
    await update({ key: "tokenixc", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingTokenIxcType(false);
  }

  async function handleChangeIpMkauth(value) {
    setIpMkauthType(value);
    setLoadingIpMkauthType(true);
    await update({ key: "ipmkauth", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingIpMkauthType(false);
  }

  async function handleChangeClientIdMkauth(value) {
    setClientIdMkauthType(value);
    setLoadingClientIdMkauthType(true);
    await update({ key: "clientidmkauth", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingClientIdMkauthType(false);
  }

  async function handleChangeClientSecrectMkauth(value) {
    setClientSecrectMkauthType(value);
    setLoadingClientSecrectMkauthType(true);
    await update({ key: "clientsecretmkauth", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingClientSecrectMkauthType(false);
  }

  async function handleChangeAsaas(value) {
    setAsaasType(value);
    setLoadingAsaasType(true);
    await update({ key: "asaas", value });
    toast.success("Operação atualizada com sucesso.");
    setLoadingAsaasType(false);
  }

  async function handleChangePabxSipDomain(value) {
    const normalizedValue = value.trim();
    if (!normalizedValue) {
      toast.error("Informe o domínio ou IP do servidor SIP.");
      return;
    }
    setLoadingPabxSipDomain(true);
    try {
      await update({ key: "pabxSipDomain", value: normalizedValue });
      setPabxSipDomain(normalizedValue);
      toast.success("Servidor SIP atualizado com sucesso.");
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingPabxSipDomain(false);
    }
  }

  async function handleChangePabxSipPort(value) {
    const port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      toast.error("Informe uma porta SIP válida.");
      return;
    }
    setLoadingPabxSipPort(true);
    try {
      await update({ key: "pabxSipPort", value: String(port) });
      setPabxSipPort(String(port));
      toast.success("Porta SIP atualizada com sucesso.");
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingPabxSipPort(false);
    }
  }

  async function handleGenerateWebhookToken() {
    setGeneratingWebhookToken(true);
    try {
      const { data } = await api.post("/pabx/webhook-token");
      setPabxWebhookToken(data.webhookToken);
      setPabxWebhookUrl(data.webhookUrl);
      toast.success("Novo token gerado. Atualize a URL cadastrada no PABX.");
    } catch (err) {
      toastError(err);
    }
    setGeneratingWebhookToken(false);
  }

  const handleCopyWebhook = () => {
    if (!pabxWebhookUrl) return;
    navigator.clipboard?.writeText(pabxWebhookUrl);
    setCopiedWebhook(true);
    toast.info("URL de Webhook copiada!");
    setTimeout(() => setCopiedWebhook(false), 1800);
  };

  // Estilos dinâmicos para os cards
  const cardBg = isDark ? "rgba(15, 23, 42, 0.72)" : "#ffffff";
  const cardBorder = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const textPrimary = isDark ? "#f8fafc" : "#0f172a";
  const textMuted = isDark ? "#94a3b8" : "#64748b";

  const renderSectionHeader = (IconComp, title, subtitle, accent = "#10b981") => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        marginBottom: 14,
        marginTop: 8,
      }}
    >
      <div
        style={{
          width: 38,
          height: 38,
          borderRadius: 11,
          backgroundColor: `${accent}1a`,
          border: `1px solid ${accent}40`,
          color: accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <IconComp style={{ fontSize: 20 }} />
      </div>
      <div>
        <Typography
          style={{
            fontWeight: 800,
            fontSize: "1rem",
            color: textPrimary,
            lineHeight: 1.2,
          }}
        >
          {title}
        </Typography>
        <Typography
          style={{
            fontSize: "0.78rem",
            color: textMuted,
            marginTop: 2,
          }}
        >
          {subtitle}
        </Typography>
      </div>
    </div>
  );

  // Card de Configuração com Switch (On / Off)
  const renderToggleCard = ({
    icon: IconComp,
    title,
    description,
    value,
    onChange,
    loadingState,
    accent = "#10b981",
    activeLabel = "Ativo",
    inactiveLabel = "Inativo",
  }) => {
    const isEnabled = value === "enabled";
    return (
      <div
        onClick={() => !loadingState && onChange(isEnabled ? "disabled" : "enabled")}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          padding: "16px 18px",
          borderRadius: 14,
          backgroundColor: cardBg,
          border: isEnabled
            ? `1px solid ${accent}55`
            : `1px solid ${cardBorder}`,
          boxShadow: isEnabled
            ? isDark
              ? "0 6px 20px rgba(0, 0, 0, 0.28)"
              : "0 4px 14px rgba(16, 185, 129, 0.06)"
            : "none",
          cursor: "pointer",
          transition: "all 0.18s ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 11,
              backgroundColor: isEnabled
                ? `${accent}20`
                : isDark
                ? "rgba(255, 255, 255, 0.04)"
                : "#f1f5f9",
              color: isEnabled ? accent : textMuted,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              marginTop: 1,
              transition: "all 0.18s ease",
            }}
          >
            <IconComp style={{ fontSize: 20 }} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: "0.9rem",
                  color: textPrimary,
                }}
              >
                {title}
              </span>
              <span
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  backgroundColor: isEnabled
                    ? `${accent}20`
                    : isDark
                    ? "rgba(148, 163, 184, 0.12)"
                    : "#f1f5f9",
                  color: isEnabled ? accent : textMuted,
                }}
              >
                {loadingState
                  ? "Salvando..."
                  : isEnabled
                  ? activeLabel
                  : inactiveLabel}
              </span>
            </div>
            <div
              style={{
                fontSize: "0.78rem",
                color: textMuted,
                marginTop: 4,
                lineHeight: 1.4,
              }}
            >
              {description}
            </div>
          </div>
        </div>

        <div
          onClick={(e) => e.stopPropagation()}
          style={{ display: "flex", alignItems: "center", flexShrink: 0 }}
        >
          <Switch
            checked={isEnabled}
            onChange={(e) =>
              onChange(e.target.checked ? "enabled" : "disabled")
            }
            color="primary"
          />
        </div>
      </div>
    );
  };

  // Card de Configuração com Pílulas Segmentadas (Múltipla Escolha)
  const renderSegmentedCard = ({
    icon: IconComp,
    title,
    description,
    value,
    options,
    onChange,
    loadingState,
    accent = "#10b981",
  }) => {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 12,
          padding: "16px 18px",
          borderRadius: 14,
          backgroundColor: cardBg,
          border: `1px solid ${cardBorder}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 11,
              backgroundColor: `${accent}18`,
              color: accent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <IconComp style={{ fontSize: 20 }} />
          </div>
          <div style={{ flex: 1 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontWeight: 700,
                  fontSize: "0.9rem",
                  color: textPrimary,
                }}
              >
                {title}
              </span>
              {loadingState && (
                <CircularProgress size={14} style={{ color: accent }} />
              )}
            </div>
            <div
              style={{
                fontSize: "0.78rem",
                color: textMuted,
                marginTop: 4,
                lineHeight: 1.4,
              }}
            >
              {description}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 6,
            padding: 4,
            borderRadius: 10,
            backgroundColor: isDark ? "rgba(8, 12, 20, 0.65)" : "#f1f5f9",
            border: `1px solid ${cardBorder}`,
            flexWrap: "wrap",
          }}
        >
          {options.map((opt) => {
            const active = String(value) === String(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange(opt.value)}
                style={{
                  flex: 1,
                  minWidth: 70,
                  padding: "6px 10px",
                  borderRadius: 7,
                  border: "none",
                  background: active
                    ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                    : "transparent",
                  color: active ? "#ffffff" : textMuted,
                  fontWeight: active ? 700 : 600,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                  boxShadow: active
                    ? "0 2px 8px rgba(16, 185, 129, 0.3)"
                    : "none",
                  transition: "all 0.15s ease",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      {/* SEÇÃO 1: ATENDIMENTO E AUTOMAÇÃO */}
      <section>
        {renderSectionHeader(
          TuneRoundedIcon,
          "Fluxo de Atendimento & Automação",
          "Personalize o comportamento automático de tickets, saudações, chamadas e expediente.",
          "#10b981"
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
            gap: 14,
          }}
        >
          {renderToggleCard({
            icon: StarOutlineRoundedIcon,
            title: "Avaliações de Atendimento",
            description:
              "Envia pesquisa de satisfação (nota) ao cliente automaticamente quando o ticket é finalizado.",
            value: userRating,
            onChange: handleChangeUserRating,
            loadingState: loadingUserRating,
            activeLabel: "Habilitadas",
            inactiveLabel: "Desabilitadas",
          })}

          {renderSegmentedCard({
            icon: AccessTimeRoundedIcon,
            title: "Gerenciamento de Expediente",
            description:
              "Define como os horários de atendimento e a mensagem de ausência são controlados.",
            value: scheduleType,
            onChange: handleScheduleType,
            loadingState: loadingScheduleType,
            options: [
              { value: "disabled", label: "Desabilitado" },
              { value: "queue", label: "Por Fila" },
              { value: "company", label: "Por Empresa" },
            ],
          })}

          {renderToggleCard({
            icon: GroupsOutlinedIcon,
            title: "Ignorar Mensagens de Grupos",
            description:
              "Quando ativado, mensagens recebidas em grupos de WhatsApp não abrem novos tickets.",
            value: CheckMsgIsGroup,
            onChange: handleGroupType,
            loadingState: loadingCheckMsgIsGroup,
            activeLabel: "Ignorando Grupos",
            inactiveLabel: "Recebendo Grupos",
          })}

          {renderToggleCard({
            icon: PhoneCallbackOutlinedIcon,
            title: "Aceitar Chamadas no WhatsApp",
            description:
              "Quando desativado, recusa ligações de voz/vídeo automaticamente e avisa que só atende por texto.",
            value: callType,
            onChange: handleCallType,
            loadingState: loadingCallType,
            activeLabel: "Aceitando",
            inactiveLabel: "Recusando c/ Aviso",
          })}

          {renderToggleCard({
            icon: WavingHandOutlinedIcon,
            title: "Saudação ao Aceitar Ticket",
            description:
              "Envia uma mensagem automática apresentando o atendente assim que ele assume a conversa.",
            value: SendGreetingAccepted,
            onChange: handleSendGreetingAccepted,
            loadingState: loadingSendGreetingAccepted,
          })}

          {renderToggleCard({
            icon: SwapHorizRoundedIcon,
            title: "Aviso de Transferência de Fila/Agente",
            description:
              "Notifica o cliente no WhatsApp quando o atendimento é transferido para outro setor ou atendente.",
            value: SettingsTransfTicket,
            onChange: handleSettingsTransfTicket,
            loadingState: loadingSettingsTransfTicket,
          })}

          {renderToggleCard({
            icon: AccountTreeOutlinedIcon,
            title: "Saudação da Conexão com 1 Única Fila",
            description:
              "Envia também a saudação cadastrada na conexão quando houver somente 1 fila vinculada.",
            value: sendGreetingMessageOneQueues,
            onChange: handleSendGreetingMessageOneQueues,
            loadingState: loadingSendGreetingMessageOneQueues,
          })}

          {renderSegmentedCard({
            icon: SmartToyOutlinedIcon,
            title: "Formato do Menu Chatbot",
            description:
              "Define o formato padrão de envio dos menus numerados de filas e autoatendimento.",
            value: chatbotType || "text",
            onChange: handleChatbotType,
            loadingState: loadingChatbotType,
            options: [{ value: "text", label: "Texto Numerado" }],
          })}
        </div>
      </section>

      {/* SEÇÃO 2: PERMISSÕES DE OPERADORES */}
      <section>
        {renderSectionHeader(
          ShieldOutlinedIcon,
          "Visibilidade & Permissões de Operadores",
          "Controle o que atendentes com perfil Operador (User) podem visualizar na tela de tickets.",
          "#3b82f6"
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
            gap: 14,
          }}
        >
          {renderToggleCard({
            icon: VisibilityOutlinedIcon,
            title: "Operador Visualiza Tickets Fechados?",
            description:
              "Permite que operadores comuns consultem o histórico de conversas já finalizadas/resolvidas.",
            value: viewclosed,
            onChange: handleviewclosed,
            loadingState: loadingviewclosed,
            accent: "#3b82f6",
            activeLabel: "Sim",
            inactiveLabel: "Não",
          })}

          {renderToggleCard({
            icon: ForumOutlinedIcon,
            title: "Operador Visualiza Grupos?",
            description:
              "Permite que operadores (não-administradores) vejam e respondam conversas na aba de Grupos.",
            value: viewgroups,
            onChange: handleviewgroups,
            loadingState: loadingviewgroups,
            accent: "#3b82f6",
            activeLabel: "Sim",
            inactiveLabel: "Não",
          })}
        </div>
      </section>

      {/* SEÇÃO 3: CONFIGURAÇÕES GLOBAIS SAAS (SUPER ADMIN) */}
      <OnlyForSuperUser
        user={currentUser}
        yes={() => (
          <section>
            {renderSectionHeader(
              AdminPanelSettingsOutlinedIcon,
              "Configurações Globais da Plataforma (Super Admin)",
              "Controle o auto-cadastro de novas empresas e o período de avaliação gratuita.",
              "#8b5cf6"
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
                gap: 14,
              }}
            >
              {renderToggleCard({
                icon: HowToRegOutlinedIcon,
                title: "Permitir Novos Cadastros (Inscrição)",
                description:
                  "Autoriza que novas empresas criem conta própria através da página pública de registro.",
                value: allowregister,
                onChange: handleallowregister,
                loadingState: loadingallowregister,
                accent: "#8b5cf6",
                activeLabel: "Permitido",
                inactiveLabel: "Bloqueado",
              })}

              {renderToggleCard({
                icon: LoginOutlinedIcon,
                title: "Exibir Link de Cadastro na Tela de Login",
                description:
                  "Mostra o botão 'Não tem uma conta? Cadastre-se!' na tela inicial de login.",
                value: viewregister,
                onChange: handleviewregister,
                loadingState: loadingviewregister,
                accent: "#8b5cf6",
                activeLabel: "Visível",
                inactiveLabel: "Oculto",
              })}

              {renderSegmentedCard({
                icon: HourglassEmptyRoundedIcon,
                title: "Dias de Teste Grátis (Trial)",
                description:
                  "Quantidade de dias gratuitos concedidos automaticamente às novas empresas cadastradas.",
                value: trial,
                onChange: handletrial,
                loadingState: loadingtrial,
                accent: "#8b5cf6",
                options: [
                  { value: "1", label: "1d" },
                  { value: "2", label: "2d" },
                  { value: "3", label: "3d" },
                  { value: "4", label: "4d" },
                  { value: "5", label: "5d" },
                  { value: "6", label: "6d" },
                  { value: "7", label: "7d" },
                ],
              })}
            </div>
          </section>
        )}
      />

      {/* SEÇÃO 4: INTEGRAÇÕES EXTERNAS & TELEFONIA */}
      <section>
        {renderSectionHeader(
          HubOutlinedIcon,
          "Integrações Externas, Gateways & Telefonia VoIP",
          "Conecte seu servidor PABX SIP, gateway de cobrança Asaas e sistemas de gestão (IXC / MK-Auth).",
          "#f59e0b"
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
            gap: 16,
          }}
        >
          {/* CARD 1: PABX / VOIP */}
          <div
            style={{
              padding: 20,
              borderRadius: 16,
              backgroundColor: cardBg,
              border: `1px solid ${cardBorder}`,
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(16, 185, 129, 0.15)",
                  color: "#10b981",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SettingsPhoneOutlinedIcon fontSize="small" />
              </div>
              <div>
                <Typography
                  style={{ fontWeight: 700, fontSize: "0.95rem", color: textPrimary }}
                >
                  PABX / Telefonia VoIP (SIP)
                </Typography>
                <Typography style={{ fontSize: "0.75rem", color: textMuted }}>
                  Softphone Desktop e pop-up de identificação de chamadas na Web.
                </Typography>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "2fr 1fr",
                gap: 10,
              }}
            >
              <TextField
                id="pabxSipDomain"
                name="pabxSipDomain"
                size="small"
                label="Domínio ou IP do Servidor SIP"
                placeholder="ex.: 177.38.8.212"
                variant="outlined"
                fullWidth
                value={pabxSipDomain}
                onChange={(e) => setPabxSipDomain(e.target.value)}
                onBlur={(e) => handleChangePabxSipDomain(e.target.value)}
                helperText={loadingPabxSipDomain ? "Salvando..." : " "}
              />
              <TextField
                id="pabxSipPort"
                name="pabxSipPort"
                size="small"
                label="Porta SIP/UDP"
                variant="outlined"
                fullWidth
                value={pabxSipPort}
                onChange={(e) => setPabxSipPort(e.target.value)}
                onBlur={(e) => handleChangePabxSipPort(e.target.value)}
                helperText={loadingPabxSipPort ? "Salvando..." : "Padrão: 5060"}
              />
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <TextField
                id="pabxWebhookUrl"
                name="pabxWebhookUrl"
                size="small"
                label="URL de Webhook para eventos de chamada no PABX"
                variant="outlined"
                fullWidth
                value={pabxWebhookUrl}
                placeholder={
                  pabxWebhookToken
                    ? "Token ativo (protegido por hash SHA-256)"
                    : "Clique em Gerar Token ao lado"
                }
                slotProps={{ input: { readOnly: true } }}
                helperText={
                  pabxWebhookToken
                    ? pabxWebhookUrl
                      ? "Copie e cadastre esta URL no PABX agora; por segurança ela só é exibida uma vez."
                      : "Webhook já configurado. Gere um novo token apenas se precisar substituir a URL."
                    : "Gere um token para receber avisos de chamadas na tela."
                }
              />
              {pabxWebhookUrl && (
                <Tooltip title="Copiar URL de Webhook">
                  <IconButton
                    onClick={handleCopyWebhook}
                    style={{
                      marginTop: 2,
                      border: `1px solid ${cardBorder}`,
                      borderRadius: 10,
                      color: "#10b981",
                    }}
                  >
                    {copiedWebhook ? (
                      <CheckRoundedIcon fontSize="small" />
                    ) : (
                      <ContentCopyRoundedIcon fontSize="small" />
                    )}
                  </IconButton>
                </Tooltip>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                size="small"
                variant="outlined"
                color="primary"
                startIcon={<KeyRoundedIcon />}
                disabled={generatingWebhookToken}
                onClick={handleGenerateWebhookToken}
              >
                {pabxWebhookToken ? "Gerar Novo Token" : "Gerar Token de Webhook"}
              </Button>
            </div>
          </div>

          {/* CARD 2: ASAAS + IXC */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* ASAAS */}
            <div
              style={{
                padding: 20,
                borderRadius: 16,
                backgroundColor: cardBg,
                border: `1px solid ${cardBorder}`,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: "rgba(59, 130, 246, 0.15)",
                    color: "#3b82f6",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AccountBalanceWalletOutlinedIcon fontSize="small" />
                </div>
                <div>
                  <Typography
                    style={{ fontWeight: 700, fontSize: "0.95rem", color: textPrimary }}
                  >
                    Asaas (Cobranças & Boletos/PIX)
                  </Typography>
                  <Typography style={{ fontSize: "0.75rem", color: textMuted }}>
                    Chave de API para integração financeira automática.
                  </Typography>
                </div>
              </div>

              <TextField
                id="asaas"
                name="asaas"
                size="small"
                label="Token da API Asaas"
                placeholder="$aact_..."
                variant="outlined"
                fullWidth
                value={asaasType}
                onChange={(e) => handleChangeAsaas(e.target.value)}
                helperText={loadingAsaasType ? "Atualizando..." : ""}
              />
            </div>

            {/* IXC PROVEDOR */}
            <div
              style={{
                padding: 20,
                borderRadius: 16,
                backgroundColor: cardBg,
                border: `1px solid ${cardBorder}`,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: "rgba(245, 158, 11, 0.15)",
                    color: "#f59e0b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <RouterOutlinedIcon fontSize="small" />
                </div>
                <div>
                  <Typography
                    style={{ fontWeight: 700, fontSize: "0.95rem", color: textPrimary }}
                  >
                    IXC Soft (ERP Provedor)
                  </Typography>
                  <Typography style={{ fontSize: "0.75rem", color: textMuted }}>
                    Consulta de faturas e desbloqueio para provedores de internet.
                  </Typography>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: 10,
                }}
              >
                <TextField
                  id="ipixc"
                  name="ipixc"
                  size="small"
                  label="Domínio / IP do IXC"
                  variant="outlined"
                  fullWidth
                  value={ipixcType}
                  onChange={(e) => handleChangeIPIxc(e.target.value)}
                  helperText={loadingIpIxcType ? "Atualizando..." : ""}
                />
                <TextField
                  id="tokenixc"
                  name="tokenixc"
                  size="small"
                  label="Token do IXC"
                  variant="outlined"
                  fullWidth
                  value={tokenixcType}
                  onChange={(e) => handleChangeTokenIxc(e.target.value)}
                  helperText={loadingTokenIxcType ? "Atualizando..." : ""}
                />
              </div>
            </div>
          </div>

          {/* CARD 3: MK-AUTH */}
          <div
            style={{
              padding: 20,
              borderRadius: 16,
              backgroundColor: cardBg,
              border: `1px solid ${cardBorder}`,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              gridColumn: "1 / -1",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: "rgba(139, 92, 246, 0.15)",
                  color: "#8b5cf6",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <HubOutlinedIcon fontSize="small" />
              </div>
              <div>
                <Typography
                  style={{ fontWeight: 700, fontSize: "0.95rem", color: textPrimary }}
                >
                  MK-Auth (Gestão de Provedores)
                </Typography>
                <Typography style={{ fontSize: "0.75rem", color: textMuted }}>
                  Credenciais de integração com servidor MK-Auth.
                </Typography>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
              }}
            >
              <TextField
                id="ipmkauth"
                name="ipmkauth"
                size="small"
                label="IP / Domínio MK-Auth"
                variant="outlined"
                fullWidth
                value={ipmkauthType}
                onChange={(e) => handleChangeIpMkauth(e.target.value)}
                helperText={loadingIpMkauthType ? "Atualizando..." : ""}
              />
              <TextField
                id="clientidmkauth"
                name="clientidmkauth"
                size="small"
                label="Client ID"
                variant="outlined"
                fullWidth
                value={clientidmkauthType}
                onChange={(e) => handleChangeClientIdMkauth(e.target.value)}
                helperText={loadingClientIdMkauthType ? "Atualizando..." : ""}
              />
              <TextField
                id="clientsecretmkauth"
                name="clientsecretmkauth"
                size="small"
                label="Client Secret"
                variant="outlined"
                fullWidth
                value={clientsecretmkauthType}
                onChange={(e) => handleChangeClientSecrectMkauth(e.target.value)}
                helperText={loadingClientSecrectMkauthType ? "Atualizando..." : ""}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

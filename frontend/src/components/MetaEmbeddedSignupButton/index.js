import React, { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import FacebookIcon from "@mui/icons-material/Facebook";

import api from "../../services/api";
import toastError from "../../errors/toastError";

/**
 * "Conectar com o Facebook" (Embedded Signup da Meta).
 *
 * O cliente conecta o próprio número pela janela oficial da Meta, sem painel
 * de desenvolvedor. Se o número já usa o app WhatsApp Business, entra em
 * coexistência: continua no celular e o HactoWhats recebe/responde pela API.
 *
 * A janela devolve duas coisas, por caminhos separados:
 *  - o `code` (callback do FB.login), válido por ~30s, trocado pelo token
 *    no backend;
 *  - os IDs do número e da conta (window "message" WA_EMBEDDED_SIGNUP).
 * O backend também descobre os IDs sozinho se a mensagem não chegar.
 */

const SDK_ID = "facebook-jssdk";

const loadFacebookSdk = (appId, version) =>
  new Promise((resolve, reject) => {
    const init = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB);
    };
    if (window.FB) {
      init();
      return;
    }
    window.fbAsyncInit = init;
    if (document.getElementById(SDK_ID)) return;
    const script = document.createElement("script");
    script.id = SDK_ID;
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.src = "https://connect.facebook.net/pt_BR/sdk.js";
    script.onerror = () => reject(new Error("Não foi possível carregar o SDK do Facebook"));
    document.body.appendChild(script);
  });

const parseSignupMessage = (event) => {
  if (!event.origin || !/(^|\.)facebook\.com$/.test(new URL(event.origin).hostname)) return null;
  let data = event.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!data || data.type !== "WA_EMBEDDED_SIGNUP") return null;
  return data;
};

const MetaEmbeddedSignupButton = ({ onConnected }) => {
  const [config, setConfig] = useState(null);
  const [busy, setBusy] = useState(false);
  const sessionRef = useRef({});
  const popupRef = useRef(null);

  useEffect(() => {
    let active = true;
    api
      .get("/meta/embedded-signup/config")
      .then(({ data }) => active && setConfig(data))
      .catch(() => active && setConfig({ enabled: false }));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onMessage = (event) => {
      const data = parseSignupMessage(event);
      if (!data) return;
      const payload = data.data || {};
      if (String(data.event || "").startsWith("FINISH")) {
        sessionRef.current = {
          phoneNumberId: payload.phone_number_id,
          wabaId: payload.waba_id || (payload.messaging_account_ids || [])[0],
          coexistence: data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" || payload.is_on_biz_app === true
        };
      } else if (data.event === "CANCEL") {
        sessionRef.current = { cancelledAt: payload.current_step };
      } else if (data.event === "ERROR") {
        sessionRef.current = { error: payload.error_message };
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!config?.enabled) return null;

  const finish = async (code) => {
    // A mensagem com os IDs pode chegar um instante depois do callback.
    await new Promise((resolve) => setTimeout(resolve, 800));
    const { phoneNumberId, wabaId } = sessionRef.current;
    const popupRedirectUris = popupRef.current?.captured || [];
    // eslint-disable-next-line no-console
    console.info("[Embedded Signup] redirect_uri do popup:", popupRedirectUris);
    try {
      // Candidatos de redirect_uri para a troca: o que o SDK usou no popup
      // (capturado) e esta página (cadastrada nos URIs válidos da Meta).
      const redirectUri = `${window.location.origin}${window.location.pathname}`;
      const { data } = await api.post("/meta/embedded-signup/complete", {
        code,
        phoneNumberId,
        wabaId,
        redirectUri,
        popupRedirectUris
      });
      toast.success(
        data.coexistence
          ? `Conectado: ${data.name}. O app WhatsApp Business no celular continua funcionando junto.`
          : `Conectado: ${data.name}.`
      );
      if (onConnected) onConnected(data);
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  // Pré-preenche as telas da Meta com o cadastro da empresa (só o que existe).
  const buildSetup = () => {
    const prefill = config.prefill || {};
    const business = {};
    if (prefill.name) business.name = prefill.name;
    if (prefill.email) business.email = prefill.email;
    if (prefill.phone) business.phone = prefill.phone;
    if (Object.keys(business).length > 0) {
      business.address = { country: "BR" };
      business.timezone = "UTC-03:00";
      return { business };
    }
    return {};
  };

  /**
   * O code do Embedded Signup fica amarrado ao redirect_uri que o SDK põe no
   * diálogo OAuth (valor interno do SDK, não documentado). Para a troca no
   * backend usar exatamente o mesmo, lemos esse parâmetro da URL do popup
   * no momento em que o SDK o abre.
   */
  const capturePopupRedirects = () => {
    const captured = [];
    const originalOpen = window.open;
    window.open = function patchedOpen(url, ...rest) {
      try {
        const parsed = new URL(String(url), window.location.href);
        if (/(^|\.)facebook\.com$/.test(parsed.hostname)) {
          ["redirect_uri", "fallback_redirect_uri"].forEach((key) => {
            const value = parsed.searchParams.get(key);
            if (value && !captured.includes(value)) captured.push(value);
          });
        }
      } catch {
        // URL inesperada: só não captura.
      }
      return originalOpen.call(window, url, ...rest);
    };
    return {
      captured,
      restore: () => {
        window.open = originalOpen;
      }
    };
  };

  const handleClick = async () => {
    setBusy(true);
    sessionRef.current = {};
    try {
      const FB = await loadFacebookSdk(config.appId, config.graphVersion);
      if (popupRef.current) popupRef.current.restore();
      popupRef.current = capturePopupRedirects();
      FB.login(
        (response) => {
          if (popupRef.current) popupRef.current.restore();
          const code = response?.authResponse?.code;
          if (code) {
            finish(code);
            return;
          }
          setBusy(false);
          const { error, cancelledAt } = sessionRef.current;
          if (error) toast.error(`A Meta recusou a conexão: ${error}`);
          else if (cancelledAt) toast.info("Conexão com o Facebook cancelada.");
        },
        {
          config_id: config.configId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            setup: buildSetup(),
            // Habilita a coexistência (número que já está no app WhatsApp
            // Business). Na v5 do fluxo já vem ligada; os campos extras são
            // ignorados pela Meta quando não se aplicam.
            featureType: "whatsapp_business_app_onboarding",
            sessionInfoVersion: "3",
            version: "v5"
          }
        }
      );
    } catch (err) {
      setBusy(false);
      toast.error(err.message);
    }
  };

  return (
    <Tooltip title="Conecte o número pela conta oficial da Meta. Se ele já usa o app WhatsApp Business, o celular continua funcionando junto.">
      <span>
        <Button
          variant="contained"
          onClick={handleClick}
          disabled={busy}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <FacebookIcon />}
          style={{ borderRadius: 10, textTransform: "none", fontWeight: 700, backgroundColor: "#1877F2", color: "#fff" }}
        >
          Conectar com Facebook
        </Button>
      </span>
    </Tooltip>
  );
};

export default MetaEmbeddedSignupButton;

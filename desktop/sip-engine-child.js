const BareSIP = require("baresip-node");
const {
  normalizeSipConfig,
  normalizeDestination,
  normalizeCallId
} = require("./lib/validation");

let initialized = false;

const send = message => {
  if (process.send) process.send(message);
};

const event = (type, session, details) => {
  const snapshot = session ? JSON.parse(JSON.stringify(session)) : null;
  send({ type: "event", payload: { type, session: snapshot, details: details || null } });
};

const findSession = callId => BareSIP.Sessions.find(session => session.callId === callId);

BareSIP.Callbacks.OnRegistering = details => event("registering", null, details);
BareSIP.Callbacks.OnRegisterSuccess = details => event("registered", null, details);
BareSIP.Callbacks.OnRegisterFailure = details => event("registration-failed", null, details);
BareSIP.Callbacks.OnInviteIncoming = session => event("incoming", session);
BareSIP.Callbacks.OnCallOutgoing = session => event("outgoing", session);
BareSIP.Callbacks.OnCallProgress = session => event("progress", session);
BareSIP.Callbacks.OnCallRinging = session => event("ringing", session);
BareSIP.Callbacks.OnCallAnswered = session => event("answered", session);
BareSIP.Callbacks.OnCallConnected = session => event("connected", session);
BareSIP.Callbacks.OnCallEnded = session => event("ended", session);
BareSIP.Callbacks.OnAudioError = details => event("audio-error", null, details);

const handlers = {
  async configure(payload) {
    const config = normalizeSipConfig(payload);
    if (initialized) {
      await BareSIP.Shutdown();
      initialized = false;
    }

    await BareSIP.Init({
      userAgent: "HactoDeskDesktop/1.0",
      logLevel: "warn",
      sipTrace: false,
      SipUserName: config.username,
      SipAuthUser: config.authUsername,
      SipPassword: config.password,
      SipRegisterServer: `${config.domain}:${config.port}`,
      SipTransport: "udp",
      RegisterExpires: 300,
      codecs: { enableAll: false, preload: ["g711", "g722"] },
      AudioCodecs: ["PCMU/8000", "PCMA/8000", "G722/16000"]
    });
    initialized = true;
    const registered = await BareSIP.Register();
    return registered
      ? { ok: true, state: "registered" }
      : { ok: false, error: "A central recusou ou não respondeu ao registro SIP." };
  },

  async call(payload) {
    if (!initialized) return { ok: false, error: "Ramal ainda não inicializado." };
    const session = await BareSIP.Invite(normalizeDestination(payload.destination));
    return session
      ? { ok: true, session: JSON.parse(JSON.stringify(session)) }
      : { ok: false, error: "Não foi possível iniciar a chamada." };
  },

  async answer(payload) {
    const session = findSession(normalizeCallId(payload.callId));
    return session?.Answer()
      ? { ok: true }
      : { ok: false, error: "Chamada não encontrada." };
  },

  async hangup(payload) {
    const session = findSession(normalizeCallId(payload.callId));
    return session?.Hangup()
      ? { ok: true }
      : { ok: false, error: "Chamada não encontrada." };
  },

  async dtmf(payload) {
    const session = findSession(normalizeCallId(payload.callId));
    const digit = String(payload.digit || "");
    if (!session || !/^[0-9*#]$/.test(digit)) {
      return { ok: false, error: "Dígito DTMF ou chamada inválida." };
    }
    session.SendDTMF(digit);
    return { ok: true };
  },

  async status() {
    return {
      ok: true,
      initialized,
      sessions: BareSIP.Sessions.map(session => JSON.parse(JSON.stringify(session)))
    };
  },

  async shutdown() {
    if (initialized) await BareSIP.Shutdown();
    initialized = false;
    return { ok: true };
  }
};

process.on("message", async message => {
  if (!message || typeof message !== "object") return;
  const { id, command, payload } = message;
  const handler = handlers[command];
  if (!handler) {
    send({ type: "reply", id, result: { ok: false, error: "Comando desconhecido." } });
    return;
  }

  try {
    const result = await handler(payload || {});
    send({ type: "reply", id, result });
  } catch (error) {
    send({ type: "reply", id, result: { ok: false, error: error?.message || String(error) } });
  }
});

process.on("disconnect", async () => {
  try {
    if (initialized) await BareSIP.Shutdown();
  } finally {
    process.exit(0);
  }
});

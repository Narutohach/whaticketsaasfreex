const { app, BrowserWindow, ipcMain, shell, Notification } = require("electron");
const path = require("node:path");
const SipEngineClient = require("./lib/sip-engine-client");
const {
  normalizeSipConfig,
  normalizeDestination,
  normalizeCallId
} = require("./lib/validation");

const DEFAULT_APP_URL = "https://whats.hacto.com.br";
let mainWindow = null;
let engine = null;
let allowedOrigin = null;

const getAppUrl = () => {
  const candidate = process.env.HACTO_DESKTOP_URL || DEFAULT_APP_URL;
  const parsed = new URL(candidate);
  const localDevelopment = ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !localDevelopment) {
    throw new Error("HACTO_DESKTOP_URL precisa usar HTTPS fora do ambiente local.");
  }
  return parsed.toString();
};

const getNodePath = () => {
  if (process.env.HACTO_NODE_PATH) return process.env.HACTO_NODE_PATH;
  if (app.isPackaged) return path.join(process.resourcesPath, "runtime", "node.exe");
  return "node";
};

const senderIsTrusted = event => {
  try {
    return new URL(event.senderFrame.url).origin === allowedOrigin;
  } catch {
    return false;
  }
};

const trustedHandler = (channel, handler) => {
  ipcMain.handle(channel, async (event, payload) => {
    if (!senderIsTrusted(event)) return { ok: false, error: "Origem não autorizada." };
    try {
      return await handler(payload || {});
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });
};

const registerIpc = () => {
  trustedHandler("desktop:sip:configure", payload =>
    engine.ask("configure", normalizeSipConfig(payload), 25000)
  );
  trustedHandler("desktop:sip:call", payload =>
    engine.ask("call", { destination: normalizeDestination(payload.destination) })
  );
  trustedHandler("desktop:sip:answer", payload =>
    engine.ask("answer", { callId: normalizeCallId(payload.callId) })
  );
  trustedHandler("desktop:sip:hangup", payload =>
    engine.ask("hangup", { callId: normalizeCallId(payload.callId) })
  );
  trustedHandler("desktop:sip:dtmf", payload =>
    engine.ask("dtmf", {
      callId: normalizeCallId(payload.callId),
      digit: String(payload.digit || "")
    })
  );
  trustedHandler("desktop:sip:status", () => engine.ask("status"));
  trustedHandler("desktop:sip:shutdown", () => engine.ask("shutdown", {}, 5000));
};

const showIncomingCallNotification = payload => {
  if (!Notification.isSupported()) return;
  const peer = payload?.session?.Events?.[0]?.Data?.peerUri || "Chamada recebida";
  const notification = new Notification({
    title: "Hacto Desk — chamada recebida",
    body: String(peer).replace(/^sip:/, "").split("@")[0]
  });
  notification.on("click", () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
  notification.show();
};

const createWindow = async () => {
  const appUrl = getAppUrl();
  allowedOrigin = new URL(appUrl).origin;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: "Hacto Desk",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== allowedOrigin) event.preventDefault();
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  await mainWindow.loadURL(appUrl);
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    engine = new SipEngineClient({
      nodePath: getNodePath(),
      childPath: path.join(__dirname, "sip-engine-child.js")
    });
    engine.on("event", payload => {
      if (payload?.type === "incoming") showIncomingCallNotification(payload);
      if (payload?.type === "incoming") mainWindow?.flashFrame(true);
      if (payload?.type === "ended") mainWindow?.flashFrame(false);
      mainWindow?.webContents.send("desktop:sip:event", payload);
    });
    registerIpc();
    await createWindow();
  });
}

app.on("before-quit", () => {
  engine?.stop().catch(() => undefined);
});

app.on("window-all-closed", () => app.quit());

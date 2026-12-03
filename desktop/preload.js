const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld("hactoDesktop", Object.freeze({
  isDesktop: true,
  platform: process.platform,
  version: "1.0.0",
  sip: Object.freeze({
    configure: config => invoke("desktop:sip:configure", config),
    call: destination => invoke("desktop:sip:call", { destination }),
    answer: callId => invoke("desktop:sip:answer", { callId }),
    hangup: callId => invoke("desktop:sip:hangup", { callId }),
    sendDtmf: (callId, digit) => invoke("desktop:sip:dtmf", { callId, digit }),
    getStatus: () => invoke("desktop:sip:status"),
    shutdown: () => invoke("desktop:sip:shutdown"),
    onEvent: callback => {
      if (typeof callback !== "function") return () => undefined;
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on("desktop:sip:event", listener);
      return () => ipcRenderer.removeListener("desktop:sip:event", listener);
    }
  })
}));

import { createContext } from "react";
import openSocket from "socket.io-client";
import { isExpired, decodeToken } from "react-jwt";
import api, { storeSession } from "../../services/api";

const readStoredToken = () => {
  try {
    return JSON.parse(localStorage.getItem("token"));
  } catch {
    return null;
  }
};

let refreshingToken = null;

/** Token válido para o socket: o salvo, ou um renovado pelo cookie de refresh. */
export const getFreshToken = async () => {
  const stored = readStoredToken();
  if (stored && !isExpired(stored)) return stored;
  if (!refreshingToken) {
    refreshingToken = api
      .post("/auth/refresh_token")
      .then(({ data }) => {
        storeSession(data);
        return data.token;
      })
      .catch(() => null)
      .finally(() => {
        refreshingToken = null;
      });
  }
  return refreshingToken;
};

class ManagedSocket {
  constructor(socketManager) {
    this.socketManager = socketManager;
    this.rawSocket = socketManager.currentSocket;
    this.callbacks = [];
    this.joins = [];

    this.rawSocket.on("connect", () => {
      if (this.rawSocket.io.opts.query?.r && !this.rawSocket.recovered) {
        const refreshJoinsOnReady = () => {
          for (const j of this.joins) {
            console.debug("refreshing join", j);
            this.rawSocket.emit(`join${j.event}`, ...j.params);
          }
          this.rawSocket.off("ready", refreshJoinsOnReady);
        };
        for (const j of this.callbacks) {
          this.rawSocket.off(j.event, j.callback);
          this.rawSocket.on(j.event, j.callback);
        }
        
        this.rawSocket.on("ready", refreshJoinsOnReady);
      }
    });
  }
  
  on(event, callback) {
    if (event === "ready" || event === "connect") {
      return this.socketManager.onReady(callback);
    }
    this.callbacks.push({event, callback});
    return this.rawSocket.on(event, callback);
  }
  
  off(event, callback) {
    const i = this.callbacks.findIndex((c) => c.event === event && c.callback === callback);
    this.callbacks.splice(i, 1);
    return this.rawSocket.off(event, callback);
  }
  
  emit(event, ...params) {
    if (event.startsWith("join")) {
      this.joins.push({ event: event.substring(4), params });
      console.log("Joining", { event: event.substring(4), params});
    }
    return this.rawSocket.emit(event, ...params);
  }
  
  disconnect() {
    for (const j of this.joins) {
      this.rawSocket.emit(`leave${j.event}`, ...j.params);
    }
    this.joins = [];
    for (const c of this.callbacks) {
      this.rawSocket.off(c.event, c.callback);
    }
    this.callbacks = [];
  }
}

class DummySocket {
  on(..._) {}
  off(..._) {}
  emit(..._) {}
  disconnect() {}
}

const SocketManager = {
  currentCompanyId: -1,
  currentUserId: -1,
  currentSocket: null,
  socketReady: false,

  getSocket: function(companyId) {
    let userId = null;
    if (localStorage.getItem("userId")) {
      userId = localStorage.getItem("userId");
    }

    if (!companyId && !this.currentSocket) {
      return new DummySocket();
    }

    if (companyId && typeof companyId !== "string") {
      companyId = `${companyId}`;
    }

    if (companyId !== this.currentCompanyId || userId !== this.currentUserId) {
      if (this.currentSocket) {
        console.warn("closing old socket - company or user changed");
        this.currentSocket.removeAllListeners();
        this.currentSocket.disconnect();
        this.currentSocket = null;
        this.currentCompanyId = null;
		    this.currentUserId = null;
      }

      let token = JSON.parse(localStorage.getItem("token"));
      if (!token) {
        return new DummySocket();
      }
      
      if ( isExpired(token) ) {
        // Não apaga o login: o useAuth/interceptor da API renovam o token, e a
        // próxima chamada a getSocket já abre o socket com o token novo.
        console.warn("Expired token detected in SocketManager, waiting for refresh");
        getFreshToken();
        return new DummySocket();
      }

      this.currentCompanyId = companyId;
      this.currentUserId = userId;
      
      this.currentSocket = openSocket(import.meta.env.REACT_APP_BACKEND_URL, {
        transports: ["websocket"],
        pingTimeout: 18000,
        pingInterval: 18000,
        query: { token },
      });

      // O token de acesso dura 15 min e só é renovado quando uma chamada à API
      // falha. Antes, se o socket caísse (deploy, rede, notebook dormindo) com
      // o token vencido, a reconexão era abandonada e ainda apagava token,
      // companyId e userId do navegador: o chat parava de atualizar até um F5.
      // Agora renova o token (mesmo /auth/refresh_token do F5) e reconecta.
      const socket = this.currentSocket;
      socket.io.on("reconnect_attempt", () => {
        socket.io.opts.query.r = 1;
        const stored = readStoredToken();
        if (stored && !isExpired(stored)) {
          socket.io.opts.query.token = stored;
          return;
        }
        // Esta tentativa ainda vai com o token velho; o servidor recusa e o
        // handler de "disconnect" abaixo reconecta com o token renovado.
        getFreshToken().then((fresh) => {
          if (fresh) socket.io.opts.query.token = fresh;
        });
      });

      socket.on("disconnect", async (reason) => {
        console.warn(`socket disconnected because: ${reason}`);
        if (!reason.startsWith("io server disconnect")) return;
        const fresh = await getFreshToken();
        if (!fresh) {
          // Sessão realmente expirou: o interceptor da API leva ao login.
          console.warn("Could not refresh token; socket stays offline");
          return;
        }
        if (this.currentSocket !== socket) return;
        socket.io.opts.query.token = fresh;
        socket.io.opts.query.r = 1;
        socket.connect();
      });
      
      this.currentSocket.on("connect", (...params) => {
        console.warn("socket connected", params);
      })
      
      this.currentSocket.onAny((event, ...args) => {
        console.debug("Event: ", { socket: this.currentSocket, event, args });
      });
      
      this.onReady(() => {
        this.socketReady = true;
      });

    }
    
    return new ManagedSocket(this);
  },
  
  onReady: function( callbackReady ) {
    if (this.socketReady) {
      callbackReady();
      return
    }
    
    this.currentSocket.once("ready", () => {
      callbackReady();
    });
  },
  
  onConnect: function( callbackReady ) { this.onReady( callbackReady ) },

};

const SocketContext = createContext()

export { SocketContext, SocketManager };

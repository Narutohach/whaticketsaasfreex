const { spawn } = require("node:child_process");
const { EventEmitter } = require("node:events");

class SipEngineClient extends EventEmitter {
  constructor({ nodePath, childPath }) {
    super();
    this.nodePath = nodePath;
    this.childPath = childPath;
    this.child = null;
    this.nextId = 1;
    this.waiters = new Map();
  }

  start() {
    if (this.child && !this.child.killed) return;

    this.child = spawn(this.nodePath, [this.childPath], {
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      windowsHide: true,
      env: { ...process.env, BARESIP_NODE_NATIVE: "" }
    });

    this.child.on("message", message => this.handleMessage(message));
    this.child.stdout?.on("data", data => this.emit("log", String(data)));
    this.child.stderr?.on("data", data => this.emit("log", String(data)));
    this.child.on("error", error => this.failAll(error.message));
    this.child.on("exit", (code, signal) => {
      this.failAll(`Motor SIP encerrado (código ${code}, sinal ${signal || "nenhum"}).`);
      this.child = null;
      this.emit("event", { type: "engine-exited", code, signal });
    });
  }

  handleMessage(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "event") {
      this.emit("event", message.payload);
      return;
    }
    if (message.type !== "reply") return;

    const waiter = this.waiters.get(message.id);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    this.waiters.delete(message.id);
    waiter.resolve(message.result);
  }

  ask(command, payload = {}, timeoutMs = 20000) {
    this.start();
    return new Promise(resolve => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.waiters.delete(id);
        resolve({ ok: false, error: "O motor SIP não respondeu a tempo." });
      }, timeoutMs);
      this.waiters.set(id, { resolve, timer });

      try {
        this.child.send({ id, command, payload });
      } catch (error) {
        clearTimeout(timer);
        this.waiters.delete(id);
        resolve({ ok: false, error: error.message });
      }
    });
  }

  failAll(error) {
    for (const waiter of this.waiters.values()) {
      clearTimeout(waiter.timer);
      waiter.resolve({ ok: false, error });
    }
    this.waiters.clear();
  }

  async stop() {
    if (!this.child) return;
    await this.ask("shutdown", {}, 3000);
    if (this.child && !this.child.killed) this.child.kill();
    this.child = null;
  }
}

module.exports = SipEngineClient;

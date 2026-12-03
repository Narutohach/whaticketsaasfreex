const fs = require("node:fs");
const path = require("node:path");

if (process.platform !== "win32") {
  throw new Error("A geração atual do instalador está preparada somente para Windows.");
}

const runtimeDirectory = path.resolve(__dirname, "..", "runtime");
const destination = path.join(runtimeDirectory, "node.exe");
fs.mkdirSync(runtimeDirectory, { recursive: true });
fs.copyFileSync(process.execPath, destination);
console.log(`Runtime Node copiado para ${destination}`);

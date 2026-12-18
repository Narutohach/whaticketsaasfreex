import { Boom } from "@hapi/boom";
import {
  describeSendError,
  stackFunctions
} from "../../helpers/DescribeSendError";

describe("describeSendError", () => {
  it("inclui o código do nó <error> que o Baileys guarda em data", () => {
    // Mesmo formato de assertNodeErrorFree no Baileys.
    const err = new Boom("bad-request", { data: 400 });
    const out = describeSendError(err);
    expect(out).toContain("bad-request");
    expect(out).toContain("data=400");
    expect(out).toContain("status=500");
  });

  it("aponta as funções da pilha, marcando as do Baileys", () => {
    const err: any = new Error("bad-request");
    err.stack = [
      "Error: bad-request",
      "    at new Boom (/app/node_modules/@hapi/boom/lib/index.js:1:1)",
      "    at assertNodeErrorFree (/app/node_modules/@whiskeysockets/baileys/lib/WABinary/generic-utils.js:46:15)",
      "    at USyncDeviceProtocol.parser (/app/node_modules/@whiskeysockets/baileys/lib/WAUSync/Protocols/USyncDeviceProtocol.js:24:13)",
      "    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)",
      "    at async SendWhatsAppMessage (/app/dist/services/WbotServices/SendWhatsAppMessage.js:90:29)"
    ].join("\n");
    expect(stackFunctions(err.stack)).toEqual([
      "baileys:assertNodeErrorFree",
      "baileys:USyncDeviceProtocol.parser",
      "SendWhatsAppMessage"
    ]);
    expect(describeSendError(err)).toContain(
      "em baileys:assertNodeErrorFree < baileys:USyncDeviceProtocol.parser"
    );
  });

  it("aguenta AppError, string e vazio", () => {
    expect(describeSendError({ message: "ERR_X", statusCode: 400 })).toBe(
      "ERR_X | status=400"
    );
    expect(describeSendError("falhou")).toBe("falhou");
    expect(describeSendError(undefined)).toBe("erro vazio");
  });
});

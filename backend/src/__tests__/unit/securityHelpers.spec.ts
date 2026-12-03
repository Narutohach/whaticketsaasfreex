import path from "path";
import { isSecretSettingKey } from "../../helpers/SecretSettings";
import { sanitizeUploadFileName, resolveInsideFolder } from "../../helpers/UploadSecurity";

describe("isSecretSettingKey", () => {
  it("marca credenciais de integração", () => {
    ["asaas", "tokenixc", "clientsecretmkauth", "tokensgp", "pabxWebhookToken", "pabxSipDomain"].forEach(k =>
      expect(isSecretSettingKey(k)).toBe(true)
    );
  });

  it("deixa as configurações de uso normal visíveis", () => {
    ["userRating", "viewclosed", "viewgroups", "CheckMsgIsGroup", "scheduleType"].forEach(k =>
      expect(isSecretSettingKey(k)).toBe(false)
    );
  });
});

describe("nome de documento recebido pelo WhatsApp", () => {
  it("não escapa da pasta da empresa", () => {
    const base = path.resolve("/tmp/public/company1");
    const name = `1700000000000_${sanitizeUploadFileName("../../../etc/passwd")}`;
    expect(name).not.toContain("/");
    expect(name).not.toContain("..");
    expect(resolveInsideFolder(base, name).startsWith(base)).toBe(true);
  });

  it("caminho com .. é recusado mesmo se escapar do sanitizador", () => {
    const base = path.resolve("/tmp/public/company1");
    expect(() => resolveInsideFolder(base, "1700_../../../x")).toThrow();
  });
});

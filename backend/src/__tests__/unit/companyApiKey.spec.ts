import {
  companyApiKeyMatches,
  generateCompanyApiKey,
  hashCompanyApiKey,
  parseCompanyApiKey
} from "../../helpers/CompanyApiKey";

describe("CompanyApiKey", () => {
  it("gera chave com o companyId no prefixo e devolve o hash dela", () => {
    const { key, hash } = generateCompanyApiKey(42);
    expect(key).toMatch(/^hwk_42_[A-Za-z0-9_-]{40,}$/);
    expect(hash).toBe(hashCompanyApiKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cada chave gerada é diferente", () => {
    expect(generateCompanyApiKey(1).key).not.toBe(generateCompanyApiKey(1).key);
  });

  it("extrai o companyId de uma chave bem formada", () => {
    const { key } = generateCompanyApiKey(7);
    expect(parseCompanyApiKey(key)).toBe(7);
  });

  it("recusa formatos inválidos", () => {
    expect(parseCompanyApiKey("")).toBeNull();
    expect(parseCompanyApiKey("hwk_7_curta")).toBeNull();
    expect(parseCompanyApiKey("hwk_0_" + "a".repeat(43))).toBeNull();
    expect(parseCompanyApiKey("hwk_abc_" + "a".repeat(43))).toBeNull();
    expect(parseCompanyApiKey("token-de-conexao-qualquer-1234567890")).toBeNull();
  });

  it("confere a chave certa contra o hash guardado", () => {
    const { key, hash } = generateCompanyApiKey(3);
    expect(companyApiKeyMatches(key, hash)).toBe(true);
  });

  it("recusa outra chave, mesmo da mesma empresa", () => {
    const { hash } = generateCompanyApiKey(3);
    const { key: outra } = generateCompanyApiKey(3);
    expect(companyApiKeyMatches(outra, hash)).toBe(false);
  });

  it("recusa quando não há hash guardado ou ele está malformado", () => {
    const { key } = generateCompanyApiKey(3);
    expect(companyApiKeyMatches(key, null)).toBe(false);
    expect(companyApiKeyMatches(key, "")).toBe(false);
    expect(companyApiKeyMatches(key, "nao-e-hash")).toBe(false);
  });

  it("a chave de uma empresa não serve para o hash de outra", () => {
    const a = generateCompanyApiKey(1);
    const b = generateCompanyApiKey(2);
    expect(companyApiKeyMatches(a.key, b.hash)).toBe(false);
  });
});

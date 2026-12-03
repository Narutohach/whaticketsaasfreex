/**
 * Configurações que guardam credenciais/endereços de integrações. Só admin
 * pode ler (antes GET /settings devolvia tudo para qualquer usuário logado).
 */
const SECRET_KEYS = [
  "asaas",
  "tokenixc",
  "ipixc",
  "clientidmkauth",
  "clientsecretmkauth",
  "ipmkauth",
  "appsgp",
  "ipsgp",
  "tokensgp"
];

export const isSecretSettingKey = (key?: string | null): boolean => {
  if (!key) return false;
  const k = key.toLowerCase();
  return (
    SECRET_KEYS.includes(k) ||
    k.startsWith("pabx") ||
    /token|secret|password|apikey|api_key/.test(k)
  );
};

export default isSecretSettingKey;

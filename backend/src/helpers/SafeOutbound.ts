/**
 * Defesa central contra SSRF e leitura arbitrária de arquivos (LFI) para tudo
 * que o servidor busca ou anexa a partir de algo que um cliente do SaaS
 * controla: URL de mídia de nó do Flow Builder, nó "httpRequest", conteúdo
 * vindo do Typebot etc.
 *
 * Antes, `{ url: "/app/.env" }` como mídia fazia o Baileys (e a ponte da Meta)
 * ler o arquivo do disco e mandá-lo pelo WhatsApp; e qualquer URL interna
 * (127.0.0.1, Redis, metadados da nuvem) podia ser chamada pelo servidor.
 *
 * Regras:
 *  - URL: só http/https, e o host tem que resolver para IP público. Hosts
 *    internos legítimos (ex.: Typebot/n8n na rede do Docker) são liberados
 *    explicitamente em OUTBOUND_ALLOWED_HOSTS ("host" ou "host:porta",
 *    separados por vírgula). Redirecionamentos são revalidados a cada salto.
 *  - Arquivo local: só dentro de backend/public (após resolver symlinks).
 *
 * Limitação conhecida: o IP é checado antes da conexão, mas o fetch resolve o
 * DNS de novo (janela para DNS rebinding). Fechar isso exige fixar o IP na
 * conexão (dispatcher do undici), o que fica para uma próxima etapa.
 */
import dns from "dns";
import fs from "fs";
import net from "net";
import path from "path";
import AppError from "../errors/AppError";

export const PUBLIC_DIR = path.resolve(__dirname, "..", "..", "public");

const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 30 * 1000;
export const DEFAULT_MAX_MEDIA_BYTES = 100 * 1024 * 1024;

const blocked = (reason: string): AppError => new AppError(`ERR_OUTBOUND_URL_BLOCKED: ${reason}`, 400);

const ipv4ToInt = (ip: string): number =>
  ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;

const IPV4_BLOCKED_CIDRS: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4]
];

const isPrivateIPv4 = (ip: string): boolean => {
  const value = ipv4ToInt(ip);
  return IPV4_BLOCKED_CIDRS.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
};

export const isPrivateAddress = (ip: string): boolean => {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIPv4(ip);
  if (family !== 6) return true;

  const lower = ip.toLowerCase();
  // IPv4 mapeado/compatível em IPv6 (::ffff:127.0.0.1).
  const mapped = lower.match(/(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  if (lower === "::" || lower === "::1") return true;
  const first = parseInt(lower.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((first & 0xff00) === 0xff00) return true; // multicast
  return false;
};

const allowedHosts = (): Set<string> =>
  new Set(
    (process.env.OUTBOUND_ALLOWED_HOSTS || "")
      .split(",")
      .map(h => h.trim().toLowerCase())
      .filter(Boolean)
  );

const isAllowlisted = (url: URL): boolean => {
  const hosts = allowedHosts();
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  return hosts.has(hostname) || hosts.has(`${hostname}:${port}`);
};

/** Valida protocolo e destino. Lança ERR_OUTBOUND_URL_BLOCKED se não for seguro. */
export const assertSafeOutboundUrl = async (rawUrl: string): Promise<URL> => {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw blocked("URL inválida");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw blocked(`protocolo ${url.protocol} não permitido`);
  }
  if (url.username || url.password) {
    throw blocked("credenciais na URL não são permitidas");
  }
  if (isAllowlisted(url)) return url;

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  if (net.isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      const results = await dns.promises.lookup(hostname, { all: true, verbatim: true });
      addresses = results.map(r => r.address);
    } catch {
      throw blocked(`não foi possível resolver ${hostname}`);
    }
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw blocked(`${hostname} aponta para endereço interno`);
  }
  return url;
};

/**
 * fetch com validação de destino em cada salto de redirecionamento.
 * `signal` do chamador é respeitado; sem ele aplica timeout padrão.
 */
export const safeFetch = async (rawUrl: string, init: RequestInit = {}): Promise<Response> => {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    // eslint-disable-next-line no-await-in-loop
    const url = await assertSafeOutboundUrl(current);
    // eslint-disable-next-line no-await-in-loop
    const response = await fetch(url, {
      ...init,
      redirect: "manual",
      signal: init.signal || AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, url).toString();
      continue;
    }
    return response;
  }
  throw blocked("redirecionamentos demais");
};

/** Baixa mídia de URL externa validada, com teto de tamanho. */
export const fetchMediaBuffer = async (
  rawUrl: string,
  maxBytes = DEFAULT_MAX_MEDIA_BYTES
): Promise<{ buffer: Buffer; mimetype?: string }> => {
  const response = await safeFetch(rawUrl);
  if (!response.ok) {
    throw new AppError(`Falha ao baixar mídia (${response.status})`, 400);
  }
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new AppError("ERR_MEDIA_TOO_LARGE", 400);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new AppError("ERR_MEDIA_TOO_LARGE", 400);
  const mimetype = response.headers.get("content-type")?.split(";")[0] || undefined;
  return { buffer, mimetype };
};

/** Caminho local só é aceito se, resolvido (inclusive symlinks), ficar dentro de public/. */
export const resolveSafeLocalMediaPath = async (filePath: string): Promise<string> => {
  let real: string;
  let publicReal: string;
  try {
    real = await fs.promises.realpath(path.resolve(filePath));
    publicReal = await fs.promises.realpath(PUBLIC_DIR);
  } catch {
    throw blocked("arquivo local não encontrado");
  }
  const relative = path.relative(publicReal, real);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw blocked("arquivo fora da pasta pública");
  }
  return real;
};

const MEDIA_KEYS = ["image", "video", "audio", "document", "sticker"] as const;

/**
 * Normaliza o conteúdo de mídia antes de ir para o Baileys (que, com
 * `{ url }`, faria sozinho o download — sem nenhuma checagem — ou leria o
 * arquivo do disco): URL externa vira Buffer baixado com safeFetch; caminho
 * local precisa estar em public/. Buffers passam como estão.
 */
export const sanitizeOutgoingMediaContent = async <T>(content: T): Promise<T> => {
  if (!content || typeof content !== "object") return content;
  const next: any = { ...(content as any) };
  for (const key of MEDIA_KEYS) {
    const source = next[key];
    const url = source && typeof source === "object" && !Buffer.isBuffer(source) ? source.url : undefined;
    if (typeof url === "string") {
      if (/^https?:\/\//i.test(url)) {
        // eslint-disable-next-line no-await-in-loop
        next[key] = (await fetchMediaBuffer(url)).buffer;
      } else {
        // eslint-disable-next-line no-await-in-loop
        next[key] = { url: await resolveSafeLocalMediaPath(url) };
      }
    } else if (url !== undefined && !(url instanceof URL)) {
      throw blocked("origem de mídia inválida");
    } else if (url instanceof URL) {
      // eslint-disable-next-line no-await-in-loop
      next[key] = (await fetchMediaBuffer(url.toString())).buffer;
    }
  }
  return next;
};

import { lookup } from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTS = new Set(["localhost", "0.0.0.0"]);
const MAX_REDIRECTS = 3;

type UrlValidationResult = { safe: false; error: string } | { safe: true; url: URL };

function isPrivateIPv4(address: string) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isPrivateIPv6(address: string) {
  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized.startsWith("::ffff:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:")
  );
}

function isBlockedAddress(address: string) {
  const family = net.isIP(address);
  if (family === 4) return isPrivateIPv4(address);
  if (family === 6) return isPrivateIPv6(address);
  return true;
}

export async function validateRemoteHttpUrl(input: string): Promise<UrlValidationResult> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { safe: false, error: "无效 URL" };
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    return { safe: false, error: "Only http(s) URLs are supported" };
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[(.*)]$/, "$1");
  if (BLOCKED_HOSTS.has(hostname)) {
    return { safe: false, error: "不允许访问内部地址" };
  }

  if (net.isIP(hostname)) {
    return isBlockedAddress(hostname)
      ? { safe: false, error: "不允许访问内部地址" }
      : { safe: true, url };
  }

  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (addresses.length === 0 || addresses.some((item) => isBlockedAddress(item.address))) {
      return { safe: false, error: "不允许访问内部地址" };
    }
  } catch {
    return { safe: false, error: "无法解析 URL 主机" };
  }

  return { safe: true, url };
}

export async function fetchSafeRemoteUrl(
  input: string,
  options?: { headers?: Record<string, string>; signal?: AbortSignal }
) {
  let nextUrl = input;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    const check = await validateRemoteHttpUrl(nextUrl);
    if (!check.safe) return { ok: false as const, error: check.error };

    const response = await fetch(check.url, {
      redirect: "manual",
      headers: options?.headers,
      signal: options?.signal
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { ok: true as const, response, url: check.url };
    }

    const location = response.headers.get("location");
    if (!location) return { ok: false as const, error: "远程地址重定向无效" };
    nextUrl = new URL(location, check.url).toString();
  }

  return { ok: false as const, error: "远程地址重定向次数过多" };
}

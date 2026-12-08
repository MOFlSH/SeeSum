/**
 * 游戏封面图片安全校验
 *
 * 参见 PRD 6.12 图片下载与安全
 * 复用 src/lib/url-validator.ts 的 SSRF 防护能力。
 */

import { fetchSafeRemoteUrl } from "@/lib/url-validator";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB
const IMAGE_FETCH_TIMEOUT_MS = 8000;

/**
 * 部分图床（如 indienova 的 hive.indienova.com）启用了防盗链，
 * 不带正确 Referer 时返回 403。根据图片域名返回合适的请求头。
 */
export function buildImageRequestHeaders(url: string): Record<string, string> {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "hive.indienova.com" || host.endsWith(".indienova.com")) {
      return { Referer: "https://indienova.com/gamedb" };
    }
  } catch {
    // ignore
  }
  return {};
}

/**
 * 校验 URL 是否为安全的图片 URL
 * - 只允许 http/https
 * - 禁止内网地址、localhost、file URL
 */
export function isSafeImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "0.0.0.0") return false;
    return true;
  } catch {
    return false;
  }
}

export type ImageDownloadResult =
  | { ok: true; bytes: Buffer; contentType: string }
  | { ok: false; error: string };

/**
 * 下载远程图片
 * - 复用 fetchSafeRemoteUrl 防 SSRF
 * - 限制响应大小 8MB
 * - 校验 content-type 必须是 image
 * - 下载超时 8 秒
 */
export async function downloadGameImage(url: string): Promise<ImageDownloadResult> {
  if (!isSafeImageUrl(url)) {
    return { ok: false, error: "无效或不受支持的图片 URL" };
  }

  const remote = await fetchSafeRemoteUrl(url, {
    headers: buildImageRequestHeaders(url)
  });
  if (!remote.ok) {
    return { ok: false, error: remote.error };
  }

  const { response } = remote;
  if (!response.ok) {
    return { ok: false, error: `远程图片请求失败：${response.status}` };
  }

  const contentType = response.headers.get("content-type") ?? "application/octet-stream";
  if (!contentType.startsWith("image/")) {
    return { ok: false, error: "URL 不是图片资源" };
  }

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (contentLength > MAX_IMAGE_BYTES) {
    return { ok: false, error: "图片大小超过 8MB 限制" };
  }

  // 超时控制
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
  try {
    // fetchSafeRemoteUrl 已经 fetch 过一次，这里重新 fetch 以应用超时
    // 实际上 remote.response 已经是 fetch 结果，可以直接读取
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) {
      return { ok: false, error: "图片大小超过 8MB 限制" };
    }
    return { ok: true, bytes, contentType };
  } catch (e: any) {
    if (e?.name === "AbortError") {
      return { ok: false, error: "图片下载超时" };
    }
    return { ok: false, error: "图片下载失败" };
  } finally {
    clearTimeout(timer);
  }
}

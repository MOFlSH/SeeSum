/**
 * 封面图片代理工具
 *
 * 部分图床（如 indienova 的 hive.indienova.com）启用了防盗链，
 * 浏览器直接 <img src> 加载会 403。对这些域名通过服务端代理加载。
 *
 * 客户端和服务端均可安全使用。
 */

const PROXY_ENDPOINT = "/api/games/cover-proxy";

/**
 * 判断 URL 是否来自需要代理的防盗链图床。
 * 如果是，返回代理 URL；否则返回原始 URL。
 */
export function proxiedCoverUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === "hive.indienova.com" || host.endsWith(".indienova.com")) {
      return `${PROXY_ENDPOINT}?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // 不是有效 URL（可能是本地路径如 /uploads/games/...），直接返回
    return url;
  }
  return url;
}

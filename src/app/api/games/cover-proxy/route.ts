import { NextResponse } from "next/server";
import { validateRemoteHttpUrl } from "@/lib/url-validator";
import { buildImageRequestHeaders } from "@/lib/game-metadata/image-safety";

/**
 * GET /api/games/cover-proxy?url=...
 *
 * 代理加载外部游戏封面图片，解决部分图床（如 indienova hive.indienova.com）
 * 启用防盗链导致浏览器直接 <img src> 加载 403 的问题。
 *
 * 服务端带正确 Referer 获取图片后流式返回给浏览器。
 * 复用 validateRemoteHttpUrl 做 SSRF 防护。
 */
const PROXY_TIMEOUT_MS = 8000;
const PROXY_MAX_BYTES = 8 * 1024 * 1024;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get("url");

  if (!targetUrl) {
    return NextResponse.json({ error: "缺少 url 参数" }, { status: 400 });
  }

  // SSRF 防护：校验 URL 合法性，禁止内网地址
  const check = await validateRemoteHttpUrl(targetUrl);
  if (!check.safe) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);

  try {
    const response = await fetch(check.url, {
      headers: buildImageRequestHeaders(targetUrl),
      signal: controller.signal,
      redirect: "follow"
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `远程图片请求失败：${response.status}` },
        { status: 502 }
      );
    }

    const contentType = response.headers.get("content-type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json(
        { error: "URL 不是图片资源" },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > PROXY_MAX_BYTES) {
      return NextResponse.json(
        { error: "图片大小超过 8MB 限制" },
        { status: 413 }
      );
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": "public, max-age=86400, immutable",
        "content-length": String(bytes.length)
      }
    });
  } catch (e: any) {
    if (e?.name === "AbortError") {
      return NextResponse.json({ error: "图片下载超时" }, { status: 504 });
    }
    return NextResponse.json(
      { error: "图片代理失败" },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}

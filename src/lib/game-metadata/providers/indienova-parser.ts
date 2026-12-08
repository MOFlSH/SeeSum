import { normalizePlatform } from "../normalize";
import type { NormalizedGameCandidate } from "../types";

type IndienovaSuggestion = {
  slug?: unknown;
  title?: unknown;
};

const FIELD_SEPARATOR = "|g※|";
const DETAIL_BASE_URL = "https://indienova.com/game/";
const MAX_SECTION_LENGTH = 64_000;
const MAX_TITLE_INFO_LENGTH = 16_000;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  copy: "©",
  gt: ">",
  hellip: "…",
  laquo: "«",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  middot: "·",
  nbsp: " ",
  ndash: "–",
  quot: "\"",
  raquo: "»",
  rdquo: "”",
  reg: "®",
  rsquo: "’",
  trade: "™"
};

function clean(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim()
    : "";
}

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);?/gi,
    (entity, key: string) => {
      if (key[0] !== "#") {
        return NAMED_ENTITIES[key.toLowerCase()] ?? entity;
      }

      const isHex = key[1]?.toLowerCase() === "x";
      const codePoint = Number.parseInt(key.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (
        !Number.isFinite(codePoint) ||
        codePoint <= 0 ||
        codePoint > 0x10ffff
      ) {
        return entity;
      }

      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return entity;
      }
    }
  );
}

function textContent(value: string): string {
  return clean(
    decodeHtmlEntities(
      value
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
        .replace(/<br\b[^>]*>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    )
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasClass(attributes: string, className: string): boolean {
  const match = /\bclass\s*=\s*(["'])([\s\S]*?)\1/i.exec(attributes);
  return Boolean(
    match?.[2]
      .split(/\s+/)
      .some((token) => token.toLowerCase() === className.toLowerCase())
  );
}

function extractAnchors(fragment: string): string[] {
  return unique(
    Array.from(fragment.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi))
      .map((match) => textContent(match[1]))
      .filter(Boolean)
  );
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

/**
 * 剥离 indienova 图床的缩略图后缀，还原高清原图 URL。
 *
 * 搜索 API 返回的封面 URL 带有 _rect200 后缀（200x200 缩略图），
 * 详情页封面带有 _gcoverWp 后缀，hero 图带有 _webp 后缀。
 * 去掉这些后缀后即为原始高清图片。
 */
function normalizeCoverUrl(url: string): string {
  return url.replace(/_(?:rect\d+|gcoverWp|webp)(?=$|[?#])/i, "");
}

function splitOriginalTitle(value: string): {
  title: string;
  year: string | null;
} {
  const match = /^(.*?)(?:\s+\((\d{4})\))?$/.exec(value.trim());
  return {
    title: match?.[1]?.trim() ?? value.trim(),
    year: match?.[2] ?? null
  };
}

function findOpeningTag(
  html: string,
  predicate: (tagName: string, attributes: string) => boolean,
  fromIndex = 0
): { tagName: string; attributes: string; start: number; contentStart: number } | null {
  const openingTag = /<([a-z][\w:-]*)\b([^>]*)>/gi;
  openingTag.lastIndex = fromIndex;

  for (let match = openingTag.exec(html); match; match = openingTag.exec(html)) {
    if (predicate(match[1].toLowerCase(), match[2])) {
      return {
        tagName: match[1].toLowerCase(),
        attributes: match[2],
        start: match.index,
        contentStart: openingTag.lastIndex
      };
    }
  }

  return null;
}

function boundedElementContent(
  html: string,
  opening: { tagName: string; contentStart: number },
  maxLength = MAX_SECTION_LENGTH
): string {
  const limit = Math.min(html.length, opening.contentStart + maxLength);
  const bounded = html.slice(opening.contentStart, limit);
  const relativeClosingIndex = bounded
    .toLowerCase()
    .indexOf(`</${opening.tagName}`);
  const end =
    relativeClosingIndex === -1
      ? limit
      : opening.contentStart + relativeClosingIndex;
  return html.slice(opening.contentStart, end);
}

function elementContentByClass(
  html: string,
  tagName: string,
  className: string,
  maxLength = MAX_SECTION_LENGTH
): string {
  const opening = findOpeningTag(
    html,
    (tag, attributes) => tag === tagName && hasClass(attributes, className)
  );
  return opening ? boundedElementContent(html, opening, maxLength) : "";
}

function sectionFromId(html: string, id: string): string {
  const startPattern = new RegExp(
    `<[a-z][^>]*\\bid\\s*=\\s*(["'])${escapeRegExp(id)}\\1[^>]*>`,
    "i"
  );
  const start = startPattern.exec(html);
  if (!start || start.index === undefined) return "";

  const sectionStart = start.index + start[0].length;
  const sectionLimit = Math.min(html.length, sectionStart + MAX_SECTION_LENGTH);
  const remainder = html.slice(sectionStart, sectionLimit);
  const nextTabsId = /<[a-z][^>]*\bid\s*=\s*(["'])tabs-[^"']+\1[^>]*>/i.exec(
    remainder
  );
  return nextTabsId?.index === undefined
    ? remainder
    : remainder.slice(0, nextTabsId.index);
}

function labeledAnchors(html: string, label: string): string[] {
  const paragraphs = Array.from(
    html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)
  );

  for (const paragraph of paragraphs) {
    const strong = /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(paragraph[1]);
    if (!strong) continue;
    const normalizedLabel = textContent(strong[1]).replace(/[：:]\s*$/, "");
    if (normalizedLabel === label) return extractAnchors(paragraph[1]);
  }

  return [];
}

function classElementAnchors(
  html: string,
  tagName: string,
  className: string
): string[] {
  const content = elementContentByClass(
    html,
    tagName.toLowerCase(),
    className
  );
  return content ? extractAnchors(content) : [];
}

function extractDescription(intro: string): string | null {
  const descriptionOpening = findOpeningTag(
    intro,
    (_tag, attributes) => hasClass(attributes, "description")
  );
  if (descriptionOpening) {
    return textContent(boundedElementContent(intro, descriptionOpening)) || null;
  }

  const bottomMarginOpening = findOpeningTag(
    intro,
    (tag, attributes) =>
      tag === "div" && hasClass(attributes, "bottommargin-sm")
  );
  if (!bottomMarginOpening) return null;

  const bottomMargin = boundedElementContent(intro, bottomMarginOpening);
  const childOpening = findOpeningTag(
    bottomMargin,
    (tag) => tag === "div"
  );
  return childOpening
    ? textContent(boundedElementContent(bottomMargin, childOpening)) || null
    : null;
}

function extractAttributeUrls(html: string, attribute: "src" | "style"): string[] {
  const pattern = new RegExp(
    `\\b${attribute}\\s*=\\s*(["'])([\\s\\S]*?)\\1`,
    "gi"
  );
  return Array.from(html.matchAll(pattern))
    .map((match) => decodeHtmlEntities(match[2]).trim())
    .filter(Boolean);
}

function extractBackgroundUrl(style: string): string | null {
  const match = /background(?:-image)?\s*:[^;]*?url\(\s*(?:(["'])(.*?)\1|([^)'"\s]+))\s*\)/i.exec(
    style
  );
  return clean(match?.[2] ?? match?.[3]) || null;
}

function extractBackerHero(html: string): string | null {
  const elements = html.matchAll(/<[a-z][\w:-]*\b([^>]*)>/gi);
  for (const element of elements) {
    if (!hasClass(element[1], "backer")) continue;
    const style = /\bstyle\s*=\s*(["'])([\s\S]*?)\1/i.exec(element[1]);
    const url = style ? extractBackgroundUrl(decodeHtmlEntities(style[2])) : null;
    if (url) return url;
  }
  return null;
}

function extractTitle(html: string): {
  title: string;
  originalTitle: string | null;
} | null {
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (!heading) return null;

  const headingHtml = heading[1];
  const span = /<span\b[^>]*>([\s\S]*?)<\/span>/i.exec(headingHtml);
  const namedSmall = /<small\b([^>]*)>([\s\S]*?)<\/small>/gi;
  let smallOriginal = "";
  for (const small of headingHtml.matchAll(namedSmall)) {
    if (hasClass(small[1], "name")) {
      smallOriginal = textContent(small[2]);
      break;
    }
  }

  const original = textContent(span?.[1] ?? "") || smallOriginal;
  const title = textContent(
    headingHtml
      .replace(/<small\b[^>]*>[\s\S]*?<\/small>/gi, " ")
      .replace(/<span\b[^>]*>[\s\S]*?<\/span>/gi, " ")
  );
  if (!title) return null;

  return {
    title,
    originalTitle: original && original !== title ? original : null
  };
}

function extractReleaseDate(html: string): string | null {
  const releaseOpening = findOpeningTag(
    html,
    (_tag, attributes) => hasClass(attributes, "gamedb-release")
  );
  if (releaseOpening) {
    const exactDate = /\b(\d{4}-\d{2}-\d{2})\b/.exec(
      textContent(boundedElementContent(html, releaseOpening, 1_000))
    );
    if (exactDate) return exactDate[1];
  }

  const heading = /<h1\b[^>]*>[\s\S]*?<\/h1>/i.exec(html);
  if (!heading || heading.index === undefined) return null;

  const titleOpening = findOpeningTag(
    html,
    (_tag, attributes) => hasClass(attributes, "game-db-title")
  );
  if (titleOpening) {
    const titleInfo = boundedElementContent(
      html,
      titleOpening,
      MAX_TITLE_INFO_LENGTH
    );
    const titleDate = /\b(\d{4}-\d{2}-\d{2})\b/.exec(textContent(titleInfo));
    if (titleDate) return titleDate[1];
  }

  const headingEnd = heading.index + heading[0].length;
  const gameInfoOpening = findOpeningTag(
    html,
    (_tag, attributes) => hasClass(attributes, "game-info"),
    headingEnd
  );
  if (
    !gameInfoOpening ||
    gameInfoOpening.start - headingEnd > MAX_TITLE_INFO_LENGTH
  ) {
    return null;
  }

  const gameInfoDate = /\b(\d{4}-\d{2}-\d{2})\b/.exec(
    textContent(boundedElementContent(html, gameInfoOpening, MAX_TITLE_INFO_LENGTH))
  );
  return gameInfoDate?.[1] ?? null;
}

function extractPlatforms(html: string, devpub: string): string[] {
  const livePlatforms: string[] = [];
  let fromIndex = 0;

  while (fromIndex < html.length) {
    const cell = findOpeningTag(
      html,
      (tag, attributes) =>
        tag === "td" && hasClass(attributes, "gamedb-platform-text"),
      fromIndex
    );
    if (!cell) break;

    livePlatforms.push(
      ...extractAnchors(boundedElementContent(html, cell, 8_000))
    );
    fromIndex = Math.max(cell.contentStart, cell.start + 1);
  }

  return unique(
    (livePlatforms.length ? livePlatforms : labeledAnchors(devpub, "平台")).map(
      normalizePlatform
    )
  );
}

export function parseIndienovaSuggestions(
  input: unknown
): NormalizedGameCandidate[] {
  if (!Array.isArray(input)) return [];

  return input.flatMap((row: IndienovaSuggestion) => {
    const slug = clean(row?.slug);
    const packedTitle = clean(row?.title);
    if (!slug || !packedTitle) return [];

    const [originalWithYear = "", chineseTitle = "", cover = ""] =
      packedTitle.split(FIELD_SEPARATOR);
    const original = splitOriginalTitle(originalWithYear);
    const title = clean(chineseTitle) || original.title;
    if (!title) return [];

    return [
      {
        source: "indienova",
        externalId: slug,
        title,
        originalTitle: original.title !== title ? original.title : null,
        releaseDate: original.year ? `${original.year}-01-01` : null,
        platforms: [],
        genres: [],
        developers: [],
        publishers: [],
        coverUrl: normalizeCoverUrl(clean(cover) || "") || null,
        heroUrl: null,
        storeUrl: `${DETAIL_BASE_URL}${encodeURIComponent(slug)}`,
        description: null,
        score: 0,
        raw: { slug, year: original.year }
      }
    ];
  });
}

export function parseIndienovaGameDetails(
  html: string,
  slug: string
): NormalizedGameCandidate | null {
  const title = extractTitle(html);
  if (!title) return null;

  const intro = sectionFromId(html, "tabs-intro");
  const devpub = sectionFromId(html, "tabs-devpub");
  const imageUrls = extractAttributeUrls(html, "src");
  const rawCoverUrl =
    imageUrls.find((url) => /(?:gcoverWp|_gcover|\/cover\/)/i.test(url)) ??
    null;
  const coverUrl = rawCoverUrl ? normalizeCoverUrl(rawCoverUrl) : null;
  const rawHeroUrl =
    extractBackerHero(html) ??
    imageUrls.find((url) => /_webp(?:$|[?#])/i.test(url)) ??
    null;
  const heroUrl = rawHeroUrl ? normalizeCoverUrl(rawHeroUrl) : null;
  const liveDevelopers = classElementAnchors(devpub, "ul", "devs");
  const livePublishers = classElementAnchors(devpub, "ul", "pubs");
  const publisherFallback = classElementAnchors(
    html,
    "p",
    "gamedb-publisher"
  );

  return {
    source: "indienova",
    externalId: slug,
    title: title.title,
    originalTitle: title.originalTitle,
    releaseDate: extractReleaseDate(html),
    platforms: extractPlatforms(html, devpub),
    genres: labeledAnchors(intro, "类型"),
    developers:
      liveDevelopers.length > 0
        ? liveDevelopers
        : labeledAnchors(devpub, "开发"),
    publishers:
      livePublishers.length > 0
        ? livePublishers
        : labeledAnchors(devpub, "发行").length > 0
          ? labeledAnchors(devpub, "发行")
          : publisherFallback,
    coverUrl,
    heroUrl,
    storeUrl: `${DETAIL_BASE_URL}${encodeURIComponent(slug)}`,
    description: extractDescription(intro),
    score: 0,
    raw: { slug }
  };
}

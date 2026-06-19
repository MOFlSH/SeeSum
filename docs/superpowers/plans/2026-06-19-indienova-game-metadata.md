# indienova Game Metadata Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add indienova as an always-available Chinese game metadata source that searches lightweight candidates, fetches full details when selected, and reuses SeeSum's existing local cover download flow.

**Architecture:** Keep scraping rules in a pure parser module, isolate network behavior in a provider adapter, and register the provider in the existing metadata orchestrator. Add a focused details API so the client can enrich only the selected candidate; if enrichment fails, retain the lightweight search candidate and allow import to proceed.

**Tech Stack:** Next.js App Router, TypeScript, Node `fetch`, Node test runner via `tsx --test`, existing Prisma metadata cache, existing game cover cache.

---

## File Structure

- Create `src/lib/game-metadata/providers/indienova-parser.ts`: pure parsing and HTML decoding helpers.
- Create `src/lib/game-metadata/providers/indienova-parser.test.ts`: deterministic parser tests using small fixtures.
- Create `src/lib/game-metadata/providers/indienova.ts`: HTTP provider adapter and request policy.
- Create `src/lib/game-metadata/providers/indienova.test.ts`: provider request and fallback tests with injected fetch.
- Create `src/app/api/games/details/route.ts`: source/externalId details endpoint.
- Create `src/lib/game-metadata/candidate-details.ts`: client-safe candidate enrichment helper.
- Create `src/lib/game-metadata/candidate-details.test.ts`: enrichment fallback tests.
- Modify `src/lib/game-metadata/types.ts`: add the `indienova` source.
- Modify `src/lib/game-metadata/service.ts`: register the provider and status reason.
- Modify `src/lib/game-metadata/normalize.ts`: give indienova a multi-platform priority.
- Modify `src/components/game-search-drawer.tsx`: source label, loading state, and selected-candidate enrichment.
- Modify `src/app/api/games/search/route.ts`: update provider documentation.
- Modify `src/app/api/games/import-candidate/route.ts`: update accepted source documentation.
- Modify `src/app/settings/game-integrations/page.tsx`: explain that indienova is built in.
- Modify `src/components/game-integrations-manager.tsx`: display indienova as built in without credential fields.
- Modify `docs/wiki/12-game-management.md`: document the source and selection-time details request.

### Task 1: Parse indienova search suggestions

**Files:**
- Create: `src/lib/game-metadata/providers/indienova-parser.test.ts`
- Create: `src/lib/game-metadata/providers/indienova-parser.ts`

- [ ] **Step 1: Write the failing search parser tests**

Create tests using `node:test` and `node:assert/strict`:

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { parseIndienovaSuggestions } from "./indienova-parser";

test("parseIndienovaSuggestions maps slug, Chinese title, original title, year and cover", () => {
  const candidates = parseIndienovaSuggestions([
    {
      slug: "the-legend-of-zelda-breath-of-the-wild",
      title:
        "The Legend of Zelda: Breath of the Wild (2017)|g※|塞尔达传说：旷野之息|g※|https://hive.indienova.com/cover.jpg"
    }
  ]);

  assert.deepEqual(candidates[0], {
    source: "indienova",
    externalId: "the-legend-of-zelda-breath-of-the-wild",
    title: "塞尔达传说：旷野之息",
    originalTitle: "The Legend of Zelda: Breath of the Wild",
    releaseDate: "2017-01-01",
    platforms: [],
    genres: [],
    developers: [],
    publishers: [],
    coverUrl: "https://hive.indienova.com/cover.jpg",
    heroUrl: null,
    storeUrl: "https://indienova.com/game/the-legend-of-zelda-breath-of-the-wild",
    description: null,
    score: 0,
    raw: {
      slug: "the-legend-of-zelda-breath-of-the-wild",
      year: "2017"
    }
  });
});

test("parseIndienovaSuggestions falls back to original title and tolerates missing cover", () => {
  const candidates = parseIndienovaSuggestions([
    { slug: "inside", title: "INSIDE (2016)|g※||g※|" }
  ]);

  assert.equal(candidates[0].title, "INSIDE");
  assert.equal(candidates[0].originalTitle, null);
  assert.equal(candidates[0].coverUrl, null);
});

test("parseIndienovaSuggestions skips malformed entries without a slug or title", () => {
  assert.deepEqual(
    parseIndienovaSuggestions([
      { slug: "", title: "Broken (2020)|g※|坏数据|g※|" },
      { slug: "empty", title: "" }
    ]),
    []
  );
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova-parser.test.ts
```

Expected: FAIL because `./indienova-parser` does not exist.

- [ ] **Step 3: Implement the minimal search parser**

Implement:

```ts
import type { NormalizedGameCandidate } from "../types";

type IndienovaSuggestion = {
  slug?: unknown;
  title?: unknown;
};

const FIELD_SEPARATOR = "|g※|";

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function splitOriginalTitle(value: string) {
  const match = /^(.*?)(?:\s+\((\d{4})\))?$/.exec(value.trim());
  return {
    title: match?.[1]?.trim() ?? value.trim(),
    year: match?.[2] ?? null
  };
}

export function parseIndienovaSuggestions(input: unknown): NormalizedGameCandidate[] {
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

    return [{
      source: "indienova",
      externalId: slug,
      title,
      originalTitle: original.title !== title ? original.title : null,
      releaseDate: original.year ? `${original.year}-01-01` : null,
      platforms: [],
      genres: [],
      developers: [],
      publishers: [],
      coverUrl: clean(cover) || null,
      heroUrl: null,
      storeUrl: `https://indienova.com/game/${encodeURIComponent(slug)}`,
      description: null,
      score: 0,
      raw: { slug, year: original.year }
    }];
  });
}
```

- [ ] **Step 4: Run the search parser tests and verify GREEN**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova-parser.test.ts
```

Expected: 3 tests pass.

### Task 2: Parse indienova game details

**Files:**
- Modify: `src/lib/game-metadata/providers/indienova-parser.test.ts`
- Modify: `src/lib/game-metadata/providers/indienova-parser.ts`

- [ ] **Step 1: Add failing detail parser tests**

Add a compact fixture containing stable semantic markers rather than the full live page:

```ts
import { parseIndienovaGameDetails } from "./indienova-parser";

test("parseIndienovaGameDetails extracts core metadata and images", () => {
  const html = `
    <h1>
      塞尔达传说：旷野之息
      <small class="name">The Legend of Zelda: Breath of the Wild</small>
    </h1>
    <div class="game-info">
      <p><a href="/gamedb/company/nintendo-epd-production-group-no-3/p/1">Nintendo EPD Production Group No. 3</a></p>
      <p>2017-03-03</p>
    </div>
    <div id="tabs-intro">
      <div class="description">以广阔的世界为舞台，自由自在地冒险。</div>
      <p><strong>类型：</strong><a>益智解谜</a>, <a>冒险</a></p>
    </div>
    <div id="tabs-devpub">
      <p><strong>开发：</strong><a>Nintendo EPD</a></p>
      <p><strong>发行：</strong><a>Nintendo</a></p>
      <p><strong>平台：</strong><a>Nintendo Switch</a><a>Wii U</a></p>
    </div>
    <img src="https://hive.indienova.com/cover.jpg_gcoverWp">
    <div class="backer" style="background-image:url('https://hive.indienova.com/hero.jpg_webp')"></div>
  `;

  const candidate = parseIndienovaGameDetails(
    html,
    "the-legend-of-zelda-breath-of-the-wild"
  );

  assert.equal(candidate?.title, "塞尔达传说：旷野之息");
  assert.equal(candidate?.originalTitle, "The Legend of Zelda: Breath of the Wild");
  assert.equal(candidate?.releaseDate, "2017-03-03");
  assert.deepEqual(candidate?.platforms, ["Switch", "Wii U"]);
  assert.deepEqual(candidate?.genres, ["益智解谜", "冒险"]);
  assert.deepEqual(candidate?.developers, ["Nintendo EPD"]);
  assert.deepEqual(candidate?.publishers, ["Nintendo"]);
  assert.equal(candidate?.coverUrl, "https://hive.indienova.com/cover.jpg_gcoverWp");
  assert.equal(candidate?.heroUrl, "https://hive.indienova.com/hero.jpg_webp");
  assert.equal(candidate?.description, "以广阔的世界为舞台，自由自在地冒险。");
});

test("parseIndienovaGameDetails keeps available fields when optional sections are missing", () => {
  const candidate = parseIndienovaGameDetails(
    `<h1>INSIDE <small class="name">INSIDE</small></h1><p>2016-06-29</p>`,
    "inside"
  );

  assert.equal(candidate?.title, "INSIDE");
  assert.deepEqual(candidate?.genres, []);
  assert.deepEqual(candidate?.developers, []);
  assert.equal(candidate?.coverUrl, null);
});
```

- [ ] **Step 2: Run the detail tests and verify RED**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova-parser.test.ts
```

Expected: FAIL because `parseIndienovaGameDetails` is not exported.

- [ ] **Step 3: Implement detail parsing without executing page scripts**

Use bounded string/attribute helpers in the pure parser. Do not add a DOM library. The implementation must:

- Decode common named and numeric HTML entities.
- Remove tags and collapse whitespace.
- Read the first `<h1>` as the title block and remove nested alias/original-title elements before deriving the Chinese title.
- Read the exact `YYYY-MM-DD` date nearest the game heading.
- Locate labeled paragraphs by their `<strong>` label for 类型、平台、开发、发行.
- Normalize platform names with the existing `normalizePlatform`.
- Prefer an image URL containing `_gcover`, `/cover/`, or `gcoverWp` for `coverUrl`.
- Prefer `.backer` background URL, then the first `_webp` screenshot for `heroUrl`.
- Return `null` if no usable title exists.

Keep internal helpers unexported except where a focused test needs them.

- [ ] **Step 4: Run parser tests and verify GREEN**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova-parser.test.ts
```

Expected: all parser tests pass.

### Task 3: Add the indienova provider

**Files:**
- Create: `src/lib/game-metadata/providers/indienova.test.ts`
- Create: `src/lib/game-metadata/providers/indienova.ts`
- Modify: `src/lib/game-metadata/types.ts`

- [ ] **Step 1: Extend the source type**

Change:

```ts
export type GameMetadataSource =
  | "indienova"
  | "steam"
  | "rawg"
  | "igdb"
  | "manual";
```

- [ ] **Step 2: Write failing provider tests**

Design the provider factory with injectable `fetchImpl` so tests do not touch the live site:

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { createIndienovaProvider } from "./indienova";

test("indienova search sends the expected query and request headers", async () => {
  let captured: { url: string; init?: RequestInit } | null = null;
  const provider = createIndienovaProvider(async (input, init) => {
    captured = { url: String(input), init };
    return new Response(JSON.stringify([
      { slug: "inside", title: "INSIDE (2016)|g※|囚禁|g※|" }
    ]), { status: 200, headers: { "content-type": "application/json" } });
  });

  const results = await provider.search({ query: "囚禁" });

  assert.equal(results[0].externalId, "inside");
  assert.match(captured!.url, /gameDBName\?query=/);
  const headers = new Headers(captured!.init?.headers);
  assert.equal(headers.get("Referer"), "https://indienova.com/gamedb");
  assert.equal(headers.get("X-Requested-With"), "XMLHttpRequest");
});

test("indienova getDetails returns null for 404", async () => {
  const provider = createIndienovaProvider(async () => new Response("", { status: 404 }));
  assert.equal(await provider.getDetails("missing"), null);
});

test("indienova provider surfaces non-success search responses", async () => {
  const provider = createIndienovaProvider(async () => new Response("", { status: 429 }));
  await assert.rejects(
    () => provider.search({ query: "塞尔达" }),
    (error: Error & { status?: number }) => error.status === 429
  );
});
```

- [ ] **Step 3: Run provider tests and verify RED**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova.test.ts
```

Expected: FAIL because `./indienova` does not exist.

- [ ] **Step 4: Implement the provider**

Implement `createIndienovaProvider(fetchImpl = fetch)` and export a singleton:

```ts
const BASE_URL = "https://indienova.com";
const TIMEOUT_MS = 6000;
const REQUEST_HEADERS = {
  Accept: "application/json, text/html;q=0.9",
  Referer: `${BASE_URL}/gamedb`,
  "User-Agent": "SeeSum/0.1 game-metadata (+local personal asset manager)",
  "X-Requested-With": "XMLHttpRequest"
};

export function createIndienovaProvider(
  fetchImpl: typeof fetch = fetch
): GameMetadataProvider {
  return {
    source: "indienova",
    async enabled() {
      return true;
    },
    async search(params) {
      // validate query, apply limit, merge caller abort into timeout controller,
      // fetch JSON, throw an Error carrying status for non-2xx,
      // parse and slice suggestions
    },
    async getDetails(externalId) {
      // reject unsafe slugs with /^[a-z0-9][a-z0-9-]*$/i,
      // fetch HTML, return null for 404, throw for other non-2xx,
      // parse detail HTML
    }
  };
}

export const indienovaProvider = createIndienovaProvider();
```

Both methods must clear timers in `finally`. Search must propagate HTTP errors so the orchestrator can classify 403/429; details may return `null` on 404.

- [ ] **Step 5: Run provider tests and verify GREEN**

Run:

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova.test.ts
```

Expected: all provider tests pass.

### Task 4: Register the provider and metadata priority

**Files:**
- Modify: `src/lib/game-metadata/service.ts`
- Modify: `src/lib/game-metadata/normalize.ts`
- Create: `tests/game-metadata-sources.test.ts`

- [ ] **Step 1: Write a failing source-priority test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { sourcePriority } from "../src/lib/game-metadata/normalize";

test("indienova is treated as a preferred multi-platform metadata source", () => {
  assert.equal(sourcePriority("indienova"), 2);
});
```

- [ ] **Step 2: Run and verify RED**

Run:

```powershell
npx tsx --test tests/game-metadata-sources.test.ts
```

Expected: TypeScript compilation fails or the assertion fails because the source is not handled.

- [ ] **Step 3: Register indienova**

In `service.ts`:

```ts
import { indienovaProvider } from "./providers/indienova";

const ALL_PROVIDERS: GameMetadataProvider[] = [
  indienovaProvider,
  steamProvider,
  rawgProvider,
  igdbProvider,
  manualProvider
];
```

Add `case "indienova": return undefined;` to `providerReason`.

In `normalize.ts`, add:

```ts
if (source === "indienova") return 2;
```

Update the comment to describe indienova as the built-in Chinese multi-platform source.

- [ ] **Step 4: Run source and provider tests**

Run:

```powershell
npx tsx --test tests/game-metadata-sources.test.ts src/lib/game-metadata/providers/indienova-parser.test.ts src/lib/game-metadata/providers/indienova.test.ts
```

Expected: all tests pass.

### Task 5: Add selected-candidate detail enrichment

**Files:**
- Create: `src/lib/game-metadata/candidate-details.test.ts`
- Create: `src/lib/game-metadata/candidate-details.ts`
- Create: `src/app/api/games/details/route.ts`

- [ ] **Step 1: Write failing merge/fallback tests**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeCandidateDetails,
  loadCandidateDetails
} from "./candidate-details";

const lightweight = {
  source: "indienova" as const,
  externalId: "inside",
  title: "囚禁",
  originalTitle: "INSIDE",
  releaseDate: "2016-01-01",
  platforms: [],
  genres: [],
  developers: [],
  publishers: [],
  coverUrl: "https://example.com/thumb.jpg",
  heroUrl: null,
  storeUrl: "https://indienova.com/game/inside",
  description: null,
  score: 10
};

test("mergeCandidateDetails preserves search score and uses detailed fields", () => {
  const merged = mergeCandidateDetails(lightweight, {
    ...lightweight,
    releaseDate: "2016-06-29",
    genres: ["冒险"],
    description: "完整简介",
    score: 0
  });
  assert.equal(merged.score, 10);
  assert.equal(merged.releaseDate, "2016-06-29");
  assert.deepEqual(merged.genres, ["冒险"]);
});

test("loadCandidateDetails falls back to the lightweight candidate on request failure", async () => {
  const result = await loadCandidateDetails(lightweight, async () => {
    throw new Error("offline");
  });
  assert.deepEqual(result, lightweight);
});
```

- [ ] **Step 2: Run and verify RED**

Run:

```powershell
npx tsx --test src/lib/game-metadata/candidate-details.test.ts
```

Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement the client-safe helper**

`candidate-details.ts` must not import Prisma or server-only modules:

```ts
import type { NormalizedGameCandidate } from "./types";

export function mergeCandidateDetails(
  lightweight: NormalizedGameCandidate,
  details: NormalizedGameCandidate
): NormalizedGameCandidate {
  return {
    ...lightweight,
    ...details,
    source: lightweight.source,
    externalId: lightweight.externalId,
    score: lightweight.score
  };
}

export async function loadCandidateDetails(
  candidate: NormalizedGameCandidate,
  fetchImpl: typeof fetch = fetch
): Promise<NormalizedGameCandidate> {
  try {
    const params = new URLSearchParams({
      source: candidate.source,
      externalId: candidate.externalId
    });
    const response = await fetchImpl(`/api/games/details?${params}`);
    if (!response.ok) return candidate;
    const body = await response.json();
    return body?.candidate
      ? mergeCandidateDetails(candidate, body.candidate)
      : candidate;
  } catch {
    return candidate;
  }
}
```

- [ ] **Step 4: Implement the details route**

The GET route must:

- Read `source` and `externalId`.
- Return 400 when either is missing.
- Call `GameMetadataService.getDetails(source, externalId)`.
- Return `{ candidate }` for success.
- Return 404 with `{ error: "未找到游戏详情" }` when no detail is found.
- Return 500 only for unexpected errors.

- [ ] **Step 5: Run helper tests and type-check the route**

Run:

```powershell
npx tsx --test src/lib/game-metadata/candidate-details.test.ts
npx tsc --noEmit
```

Expected: tests pass and TypeScript exits 0.

### Task 6: Enrich the selected candidate in the search drawer

**Files:**
- Modify: `src/components/game-search-drawer.tsx`
- Modify: `src/app/api/games/search/route.ts`
- Modify: `src/app/api/games/import-candidate/route.ts`

- [ ] **Step 1: Add the source label and detail-loading state**

Import `loadCandidateDetails` and extend the source label:

```ts
const SOURCE_LABEL: Record<GameMetadataSource, string> = {
  indienova: "indienova",
  steam: "Steam",
  rawg: "RAWG",
  igdb: "IGDB",
  manual: "手动"
};
```

Add:

```ts
const [loadingDetails, setLoadingDetails] = useState(false);
```

- [ ] **Step 2: Make candidate selection asynchronous**

Replace the synchronous selection handler with:

```ts
async function handleSelectCandidate(candidate: NormalizedGameCandidate) {
  setError(null);
  setDuplicate(null);
  setLoadingDetails(true);

  const detailedCandidate = await loadCandidateDetails(candidate);
  setSelected(detailedCandidate);
  setLoadingDetails(false);

  const platformCandidate = detailedCandidate.platforms.find((value) =>
    PLATFORM_OPTIONS.some((option) => option.value === value)
  );

  if (detailedCandidate.source === "steam") {
    setPlatform("Steam");
    setMediaFormat("Digital");
  } else if (platformCandidate) {
    setPlatform(platformCandidate);
    if (CONSOLE_PLATFORMS.has(platformCandidate)) setMediaFormat("Digital");
  }
}
```

Use `try/finally` to guarantee `loadingDetails` resets. Disable result buttons while details load, show a compact spinner/message, and preserve the lightweight candidate if enrichment fails.

- [ ] **Step 3: Update explanatory copy**

Change “支持 Steam、RAWG、IGDB 等数据源” to “支持 indienova、Steam、RAWG、IGDB 等数据源”.

Update API route comments to include `indienova`.

- [ ] **Step 4: Run type checking**

Run:

```powershell
npx tsc --noEmit
```

Expected: exit 0.

### Task 7: Update settings and documentation

**Files:**
- Modify: `src/app/settings/game-integrations/page.tsx`
- Modify: `src/components/game-integrations-manager.tsx`
- Modify: `docs/wiki/12-game-management.md`

- [ ] **Step 1: Add built-in-source copy**

Add a concise read-only note alongside Steam:

```tsx
<strong>indienova GameDB 内置可用。</strong>
无需 API Key，用于中文游戏名、多平台资料和封面补全。
```

Do not add `indienova` to `IntegrationProvider`; it has no credentials and does not belong in the editable integration-setting model.

- [ ] **Step 2: Document the data flow**

Update the wiki:

- Search sources: indienova + Steam built in, RAWG/IGDB optional.
- Search endpoint uses lightweight candidates.
- `/api/games/details` fetches the selected candidate only.
- Cover cache remains local and failure-tolerant.

- [ ] **Step 3: Run type checking**

Run:

```powershell
npx tsc --noEmit
```

Expected: exit 0.

### Task 8: Verify the complete feature

**Files:**
- Verify all modified files; do not add unrelated working-tree files.

- [ ] **Step 1: Run focused tests**

```powershell
npx tsx --test src/lib/game-metadata/providers/indienova-parser.test.ts src/lib/game-metadata/providers/indienova.test.ts src/lib/game-metadata/candidate-details.test.ts tests/game-metadata-sources.test.ts
```

Expected: all tests pass with zero failures.

- [ ] **Step 2: Run the existing test suite**

```powershell
npx tsx --test tests/*.test.ts src/lib/*.test.ts
```

Expected: all existing tests pass with zero failures.

- [ ] **Step 3: Run TypeScript**

```powershell
npx tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 4: Run production build**

First confirm no active development server is being relied on. Then run:

```powershell
npm run build
```

Expected: Prisma generation and Next.js build both exit 0.

- [ ] **Step 5: Run a live provider smoke check**

Use a small `tsx` command to call only the indienova provider:

```powershell
@'
import { indienovaProvider } from "./src/lib/game-metadata/providers/indienova";
const results = await indienovaProvider.search({ query: "塞尔达", limit: 3 });
console.log(results.map(({ title, originalTitle, externalId }) => ({ title, originalTitle, externalId })));
if (!results.length) process.exitCode = 1;
'@ | npx tsx -
```

Expected: at least one candidate is printed.

- [ ] **Step 6: Verify selected detail and cover URL**

Call `getDetails` for the first smoke-test slug and confirm:

- Chinese title is present.
- `releaseDate` is present when the page supplies it.
- `coverUrl` is an `https` image URL.
- `storeUrl` points to the indienova detail page.

- [ ] **Step 7: Review the diff**

Run:

```powershell
git diff -- src/lib/game-metadata src/app/api/games src/components/game-search-drawer.tsx src/app/settings/game-integrations/page.tsx src/components/game-integrations-manager.tsx docs/wiki/12-game-management.md
git status --short
```

Confirm no unrelated user changes were modified or staged.


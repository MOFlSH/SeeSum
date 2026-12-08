import assert from "node:assert/strict";
import test from "node:test";
import {
  parseIndienovaGameDetails,
  parseIndienovaSuggestions
} from "./indienova-parser";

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
    storeUrl:
      "https://indienova.com/game/the-legend-of-zelda-breath-of-the-wild",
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

test("parseIndienovaGameDetails extracts core metadata and images from the compact fixture", () => {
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
  assert.equal(
    candidate?.originalTitle,
    "The Legend of Zelda: Breath of the Wild"
  );
  assert.equal(candidate?.releaseDate, "2017-03-03");
  assert.deepEqual(candidate?.platforms, ["Switch", "Wii U"]);
  assert.deepEqual(candidate?.genres, ["益智解谜", "冒险"]);
  assert.deepEqual(candidate?.developers, ["Nintendo EPD"]);
  assert.deepEqual(candidate?.publishers, ["Nintendo"]);
  assert.equal(
    candidate?.coverUrl,
    "https://hive.indienova.com/cover.jpg"
  );
  assert.equal(
    candidate?.heroUrl,
    "https://hive.indienova.com/hero.jpg"
  );
  assert.equal(
    candidate?.description,
    "以广阔的世界为舞台，自由自在地冒险。"
  );
});

test("parseIndienovaGameDetails supports current desktop page structures and entities", () => {
  const html = `
    <div class="game-db-title">
      <h1>
        塞尔达传说：旷野之息
        <small>旷野之息 &amp; BotW</small>
        <span>The Legend of Zelda: Breath of the Wild</span>
      </h1>
      <p class="gamedb-publisher"><a>Nintendo EPD Production Group No. 3</a></p>
      <p class="gamedb-release">2017-03-03</p>
    </div>
    <section id="tabs-intro">
      <div class="bottommargin-sm">
        <div>探索海拉鲁，解开 &#x53E4;&#20195; 文明的秘密。</div>
      </div>
      <p><strong>类型：</strong><a>动作</a><a>冒险</a></p>
    </section>
    <section id="tabs-devpub">
      <ul class="db-companies devs"><li><a>Nintendo EPD</a></li></ul>
      <ul class="db-companies pubs"><li><a>Nintendo</a></li></ul>
    </section>
    <table>
      <tr><td class="gamedb-platform-text"><a href="/gamedb/platform/switch/p/1">Nintendo Switch</a></td></tr>
      <tr><td class="gamedb-platform-text"><a href="/gamedb/platform/wii-u/p/1">Wii U</a></td></tr>
    </table>
    <img src="https://hive.indienova.com/zelda.jpg_gcover">
    <div class="backer" style="background-image: url(&quot;https://hive.indienova.com/zelda-hero.jpg_webp&quot;)"></div>
  `;

  const candidate = parseIndienovaGameDetails(
    html,
    "the-legend-of-zelda-breath-of-the-wild"
  );

  assert.equal(candidate?.title, "塞尔达传说：旷野之息");
  assert.equal(
    candidate?.originalTitle,
    "The Legend of Zelda: Breath of the Wild"
  );
  assert.equal(candidate?.releaseDate, "2017-03-03");
  assert.deepEqual(candidate?.genres, ["动作", "冒险"]);
  assert.deepEqual(candidate?.platforms, ["Switch", "Wii U"]);
  assert.deepEqual(candidate?.developers, ["Nintendo EPD"]);
  assert.deepEqual(candidate?.publishers, ["Nintendo"]);
  assert.equal(
    candidate?.description,
    "探索海拉鲁，解开 古代 文明的秘密。"
  );
  assert.equal(
    candidate?.coverUrl,
    "https://hive.indienova.com/zelda.jpg_gcover"
  );
  assert.equal(
    candidate?.heroUrl,
    "https://hive.indienova.com/zelda-hero.jpg"
  );
});

test("parseIndienovaGameDetails keeps available fields when optional sections are missing", () => {
  const candidate = parseIndienovaGameDetails(
    `<div class="game-db-title"><h1>INSIDE <small class="name">INSIDE</small></h1><p class="gamedb-release">2016-06-29</p></div>`,
    "inside"
  );

  assert.equal(candidate?.title, "INSIDE");
  assert.equal(candidate?.originalTitle, null);
  assert.equal(candidate?.releaseDate, "2016-06-29");
  assert.deepEqual(candidate?.genres, []);
  assert.deepEqual(candidate?.platforms, []);
  assert.deepEqual(candidate?.developers, []);
  assert.deepEqual(candidate?.publishers, []);
  assert.equal(candidate?.coverUrl, null);
  assert.equal(candidate?.heroUrl, null);
  assert.equal(candidate?.description, null);
});

test("parseIndienovaGameDetails reads a release date from the bounded title info region", () => {
  const candidate = parseIndienovaGameDetails(
    `
      <footer>站点更新于 2026-06-19</footer>
      <div class="game-db-title">
        <h1>INSIDE <small class="name">INSIDE</small></h1>
        <div class="game-info"><p>2016-06-29</p></div>
      </div>
    `,
    "inside"
  );

  assert.equal(candidate?.releaseDate, "2016-06-29");
});

test("parseIndienovaGameDetails ignores unrelated dates later in the page", () => {
  const candidate = parseIndienovaGameDetails(
    `
      <div class="game-db-title">
        <h1>INSIDE <small class="name">INSIDE</small></h1>
      </div>
      <article>本站资料更新于 2026-06-19</article>
    `,
    "inside"
  );

  assert.equal(candidate?.releaseDate, null);
});

test("parseIndienovaGameDetails bounds malformed large sections and does not invent metadata", () => {
  const malformedNoise = "<div>".repeat(20_000);
  const candidate = parseIndienovaGameDetails(
    `
      <div class="game-db-title">
        <h1>INSIDE <small class="name">INSIDE</small></h1>
      </div>
      <div id="tabs-intro">${malformedNoise}
      <div data-noise="2026-06-19 Nintendo Switch Nintendo">unfinished
    `,
    "inside"
  );

  assert.equal(candidate?.releaseDate, null);
  assert.deepEqual(candidate?.genres, []);
  assert.deepEqual(candidate?.platforms, []);
  assert.deepEqual(candidate?.developers, []);
  assert.deepEqual(candidate?.publishers, []);
  assert.equal(candidate?.description, null);
});

test("parseIndienovaGameDetails returns null when the page has no usable title", () => {
  assert.equal(
    parseIndienovaGameDetails(
      `<div id="tabs-intro"><p><strong>类型：</strong><a>冒险</a></p></div>`,
      "missing"
    ),
    null
  );
});

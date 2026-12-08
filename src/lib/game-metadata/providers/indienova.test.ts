import assert from "node:assert/strict";
import test from "node:test";
import { createIndienovaProvider } from "./indienova";

test("indienova is always enabled", async () => {
  const provider = createIndienovaProvider();
  assert.equal(await provider.enabled(), true);
});

test("search ignores queries shorter than two characters", async () => {
  let called = false;
  const provider = createIndienovaProvider(async () => {
    called = true;
    return new Response("[]");
  });

  assert.deepEqual(await provider.search({ query: "塞" }), []);
  assert.equal(called, false);
});

test("search sends the expected query, headers, signal and caps results at 15", async () => {
  const captured: Array<{ url: string; init?: RequestInit }> = [];
  const suggestions = Array.from({ length: 20 }, (_, index) => ({
    slug: `game-${index}`,
    title: `Game ${index} (2020)|g※|游戏 ${index}|g※|`
  }));
  const provider = createIndienovaProvider(async (input, init) => {
    captured.push({ url: String(input), init });
    return new Response(JSON.stringify(suggestions), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  });

  const results = await provider.search({ query: " 塞尔达  ", limit: 99 });

  assert.equal(results.length, 15);
  assert.equal(results[0].externalId, "game-0");
  assert.equal(
    captured[0]?.url,
    "https://indienova.com/get/gameDBName?query=%E5%A1%9E%E5%B0%94%E8%BE%BE"
  );
  const headers = new Headers(captured[0]?.init?.headers);
  assert.match(headers.get("Accept") ?? "", /application\/json/);
  assert.equal(headers.get("Referer"), "https://indienova.com/gamedb");
  assert.match(headers.get("User-Agent") ?? "", /^SeeSum\//);
  assert.equal(headers.get("X-Requested-With"), "XMLHttpRequest");
  assert.ok(captured[0]?.init?.signal instanceof AbortSignal);
});

test("search surfaces a non-success status for orchestrator classification", async () => {
  const provider = createIndienovaProvider(
    async () => new Response("", { status: 429 })
  );

  await assert.rejects(
    () => provider.search({ query: "塞尔达" }),
    (error: Error & { status?: number }) =>
      error instanceof Error && error.status === 429
  );
});

test("search aborts when the caller signal is aborted", async () => {
  const caller = new AbortController();
  const provider = createIndienovaProvider(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true }
        );
      })
  );

  const request = provider.search({ query: "塞尔达", signal: caller.signal });
  caller.abort();

  await assert.rejects(request, (error: Error) => error.name === "AbortError");
});

test("getDetails rejects unsafe slugs without fetching", async () => {
  let called = false;
  const provider = createIndienovaProvider(async () => {
    called = true;
    return new Response("");
  });

  assert.equal(await provider.getDetails("../admin"), null);
  assert.equal(called, false);
});

test("getDetails returns null for 404 and surfaces other non-success statuses", async () => {
  const missing = createIndienovaProvider(
    async () => new Response("", { status: 404 })
  );
  assert.equal(await missing.getDetails("missing"), null);

  const forbidden = createIndienovaProvider(
    async () => new Response("", { status: 403 })
  );
  await assert.rejects(
    () => forbidden.getDetails("inside"),
    (error: Error & { status?: number }) =>
      error instanceof Error && error.status === 403
  );
});

test("getDetails fetches the game page and parses its metadata", async () => {
  const captured: Array<{ url: string; init?: RequestInit }> = [];
  const provider = createIndienovaProvider(async (input, init) => {
    captured.push({ url: String(input), init });
    return new Response(
      `<div class="game-db-title"><h1>INSIDE</h1><p class="gamedb-release">2016-06-29</p></div>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  });

  const details = await provider.getDetails("inside");

  assert.equal(captured[0]?.url, "https://indienova.com/game/inside");
  assert.match(
    new Headers(captured[0]?.init?.headers).get("Accept") ?? "",
    /text\/html/
  );
  assert.equal(
    new Headers(captured[0]?.init?.headers).get("X-Requested-With"),
    "XMLHttpRequest"
  );
  assert.equal(details?.source, "indienova");
  assert.equal(details?.externalId, "inside");
  assert.equal(details?.title, "INSIDE");
  assert.equal(details?.releaseDate, "2016-06-29");
});

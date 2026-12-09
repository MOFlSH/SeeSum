import assert from "node:assert/strict";
import test from "node:test";
import {
  createNlibProvider,
  mapNlibGameToCandidate,
  normalizeNlibTitleId
} from "./nlib";

const TOTK_TID = "0100F2C0115B6000";

test("normalizeNlibTitleId accepts messy input and normalizes update ids to base", () => {
  assert.equal(normalizeNlibTitleId(" 0100f2c0-115b-6000 "), TOTK_TID);
  assert.equal(normalizeNlibTitleId("0100F2C0115B6800"), TOTK_TID);
  assert.equal(normalizeNlibTitleId("0100F2C0115B6"), null);
  assert.equal(normalizeNlibTitleId("0100F2C0115B60000"), null);
  assert.equal(normalizeNlibTitleId("ZZZZZZZZZZZZZZZZ"), null);
  assert.equal(normalizeNlibTitleId(""), null);
});

test("mapNlibGameToCandidate normalizes images to https and keeps Switch metadata", () => {
  const candidate = mapNlibGameToCandidate(
    {
      id: TOTK_TID,
      name: "  The Legend of Zelda™: Tears of the Kingdom ",
      description: "Adventure across Hyrule.",
      publisher: "Nintendo",
      developer: null,
      releaseDate: "2023-05-12",
      category: ["Adventure", "Action", "RPG"],
      numberOfPlayers: 1,
      type: "base",
      icon: `http://api.nlib.cc/nx/${TOTK_TID}/icon`,
      banner: `http://api.nlib.cc/nx/${TOTK_TID}/banner`,
      screens: {
        count: 2,
        screenshots: [
          `http://api.nlib.cc/nx/${TOTK_TID}/screen/1`,
          `http://api.nlib.cc/nx/${TOTK_TID}/screen/2`
        ]
      }
    },
    TOTK_TID
  );

  assert.ok(candidate);
  assert.equal(candidate.source, "nlib");
  assert.equal(candidate.externalId, TOTK_TID);
  assert.equal(candidate.title, "The Legend of Zelda™: Tears of the Kingdom");
  assert.deepEqual(candidate.platforms, ["Switch"]);
  assert.deepEqual(candidate.genres, ["Adventure", "Action", "RPG"]);
  assert.deepEqual(candidate.publishers, ["Nintendo"]);
  assert.deepEqual(candidate.developers, []);
  assert.equal(candidate.releaseDate, "2023-05-12");
  assert.equal(candidate.description, "Adventure across Hyrule.");
  assert.equal(candidate.coverUrl, `https://api.nlib.cc/nx/${TOTK_TID}/icon/1024`);
  assert.equal(candidate.heroUrl, `https://api.nlib.cc/nx/${TOTK_TID}/banner/1280/720`);
  assert.deepEqual(
    candidate.images?.map((image) => [image.kind, image.url]),
    [
      ["cover", `https://api.nlib.cc/nx/${TOTK_TID}/icon/1024`],
      ["backdrop", `https://api.nlib.cc/nx/${TOTK_TID}/banner/1280/720`],
      ["screenshot", `https://api.nlib.cc/nx/${TOTK_TID}/screen/1`],
      ["screenshot", `https://api.nlib.cc/nx/${TOTK_TID}/screen/2`]
    ]
  );
});

test("mapNlibGameToCandidate rejects responses without a name", () => {
  assert.equal(mapNlibGameToCandidate({ id: TOTK_TID }, TOTK_TID), null);
});

test("search returns no candidates because nlib has no name search", async () => {
  let called = false;
  const provider = createNlibProvider({
    baseUrl: "https://api.nlib.cc",
    fetchImpl: async () => {
      called = true;
      return new Response("{}");
    }
  });

  assert.deepEqual(await provider.search({ query: "zelda" }), []);
  assert.equal(called, false);
});

test("getDetails requests the title id with the configured language", async () => {
  const captured: string[] = [];
  const provider = createNlibProvider({
    baseUrl: "https://api.nlib.cc",
    lang: "ja",
    fetchImpl: async (input) => {
      captured.push(String(input));
      return new Response(
        JSON.stringify({ id: TOTK_TID, name: "ゼルダの伝説", publisher: "Nintendo" }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
  });

  const candidate = await provider.getDetails(` ${TOTK_TID.toLowerCase()} `);

  assert.equal(captured.length, 1);
  assert.equal(captured[0], `https://api.nlib.cc/nx/${TOTK_TID}?lang=ja`);
  assert.equal(candidate?.title, "ゼルダの伝説");
  assert.equal(candidate?.coverUrl, `https://api.nlib.cc/nx/${TOTK_TID}/icon/1024`);
});

test("getDetails returns null for missing ids and 404 responses", async () => {
  let called = false;
  const provider = createNlibProvider({
    baseUrl: "https://api.nlib.cc",
    fetchImpl: async () => {
      called = true;
      return new Response(JSON.stringify({ success: false, error: "Game not found" }), { status: 404 });
    }
  });

  assert.equal(await provider.getDetails("not-a-tid"), null);
  assert.equal(called, false);

  assert.equal(await provider.getDetails("0100F2C0115B1000"), null);
  assert.equal(called, true);
});
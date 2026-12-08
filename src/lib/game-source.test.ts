import assert from "node:assert/strict";
import test from "node:test";
import { compactExternalId, gameSourceLabel, trustedExternalUrl } from "@/lib/game-source";

test("game source labels prefer readable provider names", () => {
  assert.equal(gameSourceLabel("steam"), "Steam");
  assert.equal(gameSourceLabel("RAWG"), "RAWG");
  assert.equal(gameSourceLabel("custom-provider"), "custom-provider");
  assert.equal(gameSourceLabel(""), "外部来源");
});

test("trusted external URLs only allow http and https", () => {
  assert.equal(trustedExternalUrl("https://example.com/game?id=1"), "https://example.com/game?id=1");
  assert.equal(trustedExternalUrl("http://example.com"), "http://example.com/");
  assert.equal(trustedExternalUrl("javascript:alert(1)"), null);
  assert.equal(trustedExternalUrl("not a url"), null);
});

test("long external IDs are visually compact while short IDs stay unchanged", () => {
  assert.equal(compactExternalId("1245620"), "1245620");
  assert.equal(compactExternalId("abcdefghijklmnopqrstuvwxzy0123456789", 16), "abc…zy0123456789");
  assert.equal(compactExternalId(null), "");
});

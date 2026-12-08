import assert from "node:assert/strict";
import test from "node:test";
import { resolveActiveNavHref } from "./navigation-state";

const entries = [
  { href: "/" },
  { href: "/assets" },
  { href: "/timeline" },
  { href: "/subscriptions" },
  { href: "/games" },
  { href: "/insights" },
  { href: "/settings" },
  { href: "/trash" }
];

test("navigation highlights the route's top-level section", () => {
  const cases = [
    ["/", null, "/"],
    ["/assets", null, "/assets"],
    ["/assets/asset-1", null, "/assets"],
    ["/subscriptions", null, "/subscriptions"],
    ["/games", null, "/games"],
    ["/games/game-1", null, "/games"],
    ["/insights/trends", null, "/insights"],
    ["/settings/appearance", null, "/settings"],
    ["/trash", null, "/trash"]
  ] as const;

  for (const [pathname, section, expected] of cases) {
    assert.equal(resolveActiveNavHref(pathname, section, entries), expected, pathname);
  }
});

test("subscription detail overrides the shared asset detail route", () => {
  assert.equal(resolveActiveNavHref("/assets/subscription-1", "subscriptions", entries), "/subscriptions");
  assert.equal(resolveActiveNavHref("/assets/asset-1", "subscriptions", entries), "/subscriptions");
  assert.equal(resolveActiveNavHref("/assets/asset-1", null, entries), "/assets");
});

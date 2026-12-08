import assert from "node:assert/strict";
import test from "node:test";
import { getIntegrationCapabilities } from "./integration-capabilities";
import type { IntegrationProviderView } from "./integration-config-service";

function view(overrides: Partial<IntegrationProviderView> = {}): IntegrationProviderView {
  return {
    provider: "steam",
    enabled: true,
    configured: false,
    source: "none",
    status: "untested",
    lastErrorType: null,
    lastErrorMessage: null,
    fields: [
      { key: "steamWebApiKey", configured: false, source: "none" },
      { key: "steamId64", configured: false, source: "none" }
    ],
    ...overrides
  };
}

test("integration capabilities keep Steam store search available without credentials", () => {
  const capabilities = getIntegrationCapabilities(view());

  assert.deepEqual(
    capabilities.map(({ key, status }) => ({ key, status })),
    [
      { key: "steam-store-search", status: "available" },
      { key: "steam-owned-import", status: "unconfigured" }
    ]
  );
});

test("Steam owned import is partial until both key and default SteamID64 are configured", () => {
  const capabilities = getIntegrationCapabilities(view({
    fields: [
      { key: "steamWebApiKey", configured: true, source: "ui" },
      { key: "steamId64", configured: false, source: "none" }
    ]
  }));

  assert.equal(capabilities[1]?.status, "partial");
  assert.match(capabilities[1]?.detail ?? "", /SteamID64/);
});

test("configured provider failures preserve the difference between auth and network errors", () => {
  const fields = [{ key: "rawgApiKey" as const, configured: true, source: "ui" as const }];
  const auth = getIntegrationCapabilities({
    provider: "rawg",
    enabled: true,
    configured: true,
    source: "ui",
    status: "invalid",
    lastErrorType: "UNAUTHORIZED",
    lastErrorMessage: "API Key 无效或已过期",
    fields
  });
  const network = getIntegrationCapabilities({
    provider: "rawg",
    enabled: true,
    configured: true,
    source: "ui",
    status: "failed",
    lastErrorType: "NETWORK_TIMEOUT",
    lastErrorMessage: "请求超时",
    fields
  });

  assert.equal(auth[0]?.status, "invalid");
  assert.equal(auth[0]?.detail, "API Key 无效或已过期");
  assert.equal(network[0]?.status, "failed");
  assert.equal(network[0]?.detail, "请求超时");
});

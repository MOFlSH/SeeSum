import assert from "node:assert/strict";
import test from "node:test";
import { sourcePriority } from "../src/lib/game-metadata/normalize";
import { GameMetadataService } from "../src/lib/game-metadata/service";

test("indienova is treated as a preferred multi-platform metadata source", () => {
  assert.equal(sourcePriority("indienova"), 2);
});

test("indienova is registered before Steam and is enabled without configuration", async () => {
  const providers = GameMetadataService.getProviders();
  const indienovaIndex = providers.findIndex(
    (provider) => provider.source === "indienova"
  );
  const steamIndex = providers.findIndex((provider) => provider.source === "steam");

  assert.equal(indienovaIndex, 0);
  assert.ok(steamIndex > indienovaIndex);

  const statuses = await GameMetadataService.getProviderStatuses();
  assert.deepEqual(
    statuses.find((status) => status.source === "indienova"),
    { source: "indienova", enabled: true, reason: undefined }
  );
});

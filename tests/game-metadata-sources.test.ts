import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sourcePriority } from "../src/lib/game-metadata/normalize";

test("indienova is treated as a preferred multi-platform metadata source", () => {
  assert.equal(sourcePriority("indienova"), 2);
});

test("indienova is registered before Steam and is enabled without configuration", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "seesum-metadata-sources-"));
  const dbFile = path.join(tmpRoot, "test.db");
  execFileSync(process.execPath, [path.resolve(process.cwd(), "prisma", "init-db.cjs")], {
    env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    stdio: "pipe"
  });
  process.env.DATABASE_URL = `file:${dbFile}`;
  const { GameMetadataService } = await import("../src/lib/game-metadata/service");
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
  const { prisma } = await import("../src/lib/prisma");
  await prisma.$disconnect();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');

for (const script of ['init-db.cjs', 'init-db.ts']) {
  test(`${script} upgrades old DLC rows without rewriting payments or cost flags`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seesum-dlc-schema-'));
    const file = path.join(dir, 'test.db');
    const run = () => execFileSync(process.execPath, [
      ...(script.endsWith('.ts') ? ['--import', 'tsx'] : []),
      path.resolve('prisma', script)
    ], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: 'pipe' });
    let db;
    try {
      run();
      db = new Database(file);
      db.exec(`ALTER TABLE "GameAddOn" DROP COLUMN "acquisitionType";
        INSERT INTO "Game" (id, title, updatedAt) VALUES ('g', 'Legacy', CURRENT_TIMESTAMP);
        INSERT INTO "GameOwnership" (id, gameId, platform, mediaFormat, acquisitionType, updatedAt) VALUES ('o', 'g', 'Steam', 'DIGITAL', 'PURCHASED', CURRENT_TIMESTAMP);
        INSERT INTO "GameAddOn" (id, ownershipId, name, paidAmountCny, includeInCost, updatedAt) VALUES ('a', 'o', 'Legacy DLC', 39.9, false, CURRENT_TIMESTAMP);`);
      db.close(); db = undefined;
      run(); run();
      db = new Database(file);
      const row = db.prepare('SELECT name, paidAmountCny, includeInCost, acquisitionType FROM GameAddOn').get();
      assert.deepEqual(row, { name: 'Legacy DLC', paidAmountCny: 39.9, includeInCost: 0, acquisitionType: null });
    } finally { db?.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

for (const script of ['init-db.cjs', 'init-db.ts']) {
  test(`${script} migrates first-round DLC schema and creates refund ledger and season-pass indexes`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seesum-dlc-round2-schema-'));
    const file = path.join(dir, 'test.db');
    const run = () => execFileSync(process.execPath, [...(script.endsWith('.ts') ? ['--import', 'tsx'] : []), path.resolve('prisma', script)], { env: { ...process.env, DATABASE_URL: `file:${file}` }, stdio: 'pipe' });
    let db;
    try {
      run(); db = new Database(file);
      db.exec(`DROP TABLE "GameAddOnRefund"; DROP TABLE "GameAddOn";
        CREATE TABLE "GameAddOn" ("id" TEXT PRIMARY KEY, "ownershipId" TEXT NOT NULL, "name" TEXT NOT NULL, "type" TEXT, "acquisitionType" TEXT, "paidAmountCny" REAL NOT NULL, "includeInCost" BOOLEAN DEFAULT true, "deletedAt" DATETIME, "createdAt" DATETIME DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME, "purchaseDate" DATETIME);
        INSERT INTO "GameAddOn" (id, ownershipId, name, paidAmountCny, includeInCost, acquisitionType) VALUES ('old', 'o', 'Old DLC', 88, false, 'PURCHASED');`);
      db.close(); db = undefined; run(); run(); db = new Database(file);
      assert.deepEqual(db.prepare('SELECT paidAmountCny, includeInCost, acquisitionType, parentAddOnId, accessStatus, accessExpiresAt FROM GameAddOn').get(), { paidAmountCny: 88, includeInCost: 0, acquisitionType: 'PURCHASED', parentAddOnId: null, accessStatus: null, accessExpiresAt: null });
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GameAddOnRefund').get().n, 0);
      assert.ok(db.prepare('PRAGMA index_list("GameAddOn")').all().some((row) => row.name === 'GameAddOn_parentAddOnId_idx'));
      assert.ok(db.prepare('PRAGMA foreign_key_list("GameAddOn")').all().some((row) => row.from === 'parentAddOnId' && row.table === 'GameAddOn'));
    } finally { db?.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

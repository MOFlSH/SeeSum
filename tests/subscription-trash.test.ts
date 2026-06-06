import assert from "node:assert/strict";
import test from "node:test";
import { softDeleteSubscription } from "../src/lib/subscription-trash";

test("softDeleteSubscription marks subscription deleted instead of deleting the asset", async () => {
  const calls: any[] = [];
  const client = {
    asset: {
      update: async (args: any) => {
        calls.push(["update", args]);
        return { id: args.where.id, deletedAt: args.data.deletedAt };
      },
      delete: async (args: any) => {
        calls.push(["delete", args]);
        return { id: args.where.id };
      }
    }
  };

  await softDeleteSubscription("sub-1", client);

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "update");
  assert.deepEqual(calls[0][1].where, { id: "sub-1", isSubscription: true });
  assert.ok(calls[0][1].data.deletedAt instanceof Date);
});

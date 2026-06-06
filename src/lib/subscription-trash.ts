import { prisma } from "@/lib/prisma";

type SubscriptionTrashClient = {
  asset: {
    update: (args: { where: { id: string; isSubscription: true }; data: { deletedAt: Date } }) => Promise<unknown>;
  };
};

export async function softDeleteSubscription(id: string, client: SubscriptionTrashClient = prisma) {
  return client.asset.update({
    where: { id, isSubscription: true },
    data: { deletedAt: new Date() }
  });
}

import { prisma } from "@/lib/prisma";

type SubscriptionTrashClient = {
  $transaction?: <T>(callback: (tx: SubscriptionTrashClient) => Promise<T>) => Promise<T>;
  asset: {
    findFirst: (args: { where: { id: string; isSubscription: true; deletedAt: null }; select: { id: true } }) => Promise<{ id: string } | null>;
    update: (args: { where: { id: string }; data: { deletedAt: Date } }) => Promise<unknown>;
  };
};

export async function softDeleteSubscription(id: string, client: SubscriptionTrashClient = prisma) {
  const run = async (tx: SubscriptionTrashClient) => {
    const subscription = await tx.asset.findFirst({
      where: { id, isSubscription: true, deletedAt: null },
      select: { id: true }
    });
    if (!subscription) throw new Error("Subscription not found");
    return tx.asset.update({
      where: { id },
      data: { deletedAt: new Date() }
    });
  };

  return client.$transaction ? client.$transaction(run) : run(client);
}

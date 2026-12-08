import type { PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";
import { mapToDTO } from "./subscription-service";

/** 详情页一次读取实体与所需关系，订阅复用 Service 的 DTO/成本口径。 */
export async function getAssetDetail(id: string, db: PrismaClient = prisma) {
  const row = await db.asset.findFirst({
    where: { id, deletedAt: null },
    include: {
      category: true, location: { include: { parent: true } }, tags: { include: { tag: true } },
      maintenanceRecords: { orderBy: { date: "desc" } }, addOns: { orderBy: { createdAt: "desc" } },
      attachments: { orderBy: { createdAt: "desc" } }, reminders: true,
      subscriptionBills: { orderBy: { billDate: "desc" } },
    },
  });
  if (!row) return null;
  const subscription = row.isSubscription ? mapToDTO(row) : null;
  // 账单只通过订阅 DTO 传给客户端，避免同一批账单在两个 props 中重复序列化。
  const { subscriptionBills: _bills, ...asset } = row;
  return { asset, subscription };
}

import { InsightsClient } from "@/components/insights-client";
import { prisma } from "@/lib/prisma";

export default async function InsightsPage() {
  const assets = await prisma.asset.findMany({
    where: { deletedAt: null, isSubscription: false },
    include: {
      category: true,
      addOns: { select: { amount: true, includeInCost: true } },
      maintenanceRecords: { select: { cost: true, includeInCost: true } }
    }
  });

  return (
    <InsightsClient
      assets={assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        status: asset.status,
        price: asset.price,
        soldPrice: asset.soldPrice,
        purchaseDate: asset.purchaseDate?.toISOString() ?? null,
        soldDate: asset.soldDate?.toISOString() ?? null,
        retiredDate: asset.retiredDate?.toISOString() ?? null,
        lostDate: asset.lostDate?.toISOString() ?? null,
        category: asset.category ? { name: asset.category.name, color: asset.category.color } : null,
        addOnCost: asset.addOns.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.amount, 0),
        maintenanceCost: asset.maintenanceRecords.filter((item) => item.includeInCost).reduce((sum, item) => sum + item.cost, 0)
      }))}
    />
  );
}

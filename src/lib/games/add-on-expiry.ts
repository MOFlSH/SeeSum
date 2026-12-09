import { prisma } from "@/lib/prisma";
import { signedDaysBetween } from "@/lib/date";
import { addOnAccess } from "@/lib/games/add-on-access";

type ExpiryAccess = { id: string; accessStatus: string | null; accessExpiresAt: Date | null; deletedAt: Date | null; refunds: Array<{ endsAccess: boolean }> };
type ExpirySource = ExpiryAccess & { name: string; parentAddOnId: string | null; parentAddOn: ExpiryAccess | null; ownership: { game: { id: string; title: string } } };
export type GameAddOnExpiryFact = { id: string; gameId: string; gameTitle: string; name: string; expiresAt: Date };

export function buildGameAddOnExpiryFacts(rows: ExpirySource[], now = new Date()): GameAddOnExpiryFact[] {
  return rows.flatMap((row) => {
    if (row.deletedAt) return [];
    const access = addOnAccess(row, row.parentAddOn ? [row.parentAddOn] : [], now);
    if (!access.expiry || access.state === "ended" || (signedDaysBetween(now, access.expiry) ?? -8) < -7) return [];
    // 季票与所含内容在同一天失效时，只提醒季票；独立提前到期的子内容单独展示。
    if (row.parentAddOn?.accessExpiresAt && new Date(access.expiry).getTime() === row.parentAddOn.accessExpiresAt.getTime()) return [];
    return [{ id: row.id, gameId: row.ownership.game.id, gameTitle: row.ownership.game.title, name: row.name, expiresAt: new Date(access.expiry) }];
  });
}

/** 只读取有到期日的内容及判定季票有效性所需字段，不读取付款、备注和完整退款记录。 */
export async function loadGameAddOnExpiryFacts(db = prisma, now = new Date()) {
  const earliest = new Date(now); earliest.setHours(0, 0, 0, 0); earliest.setDate(earliest.getDate() - 7);
  const accessSelect = { id: true, accessStatus: true, accessExpiresAt: true, deletedAt: true, refunds: { where: { deletedAt: null, endsAccess: true }, select: { endsAccess: true } } } as const;
  const rows = await db.gameAddOn.findMany({
    where: { deletedAt: null, ownership: { deletedAt: null, game: { deletedAt: null } }, OR: [{ accessExpiresAt: { gte: earliest } }, { parentAddOn: { accessExpiresAt: { gte: earliest } } }] },
    select: { ...accessSelect, name: true, parentAddOnId: true, parentAddOn: { select: accessSelect }, ownership: { select: { game: { select: { id: true, title: true } } } } }
  });
  return buildGameAddOnExpiryFacts(rows, now);
}

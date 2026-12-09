import { prisma } from "@/lib/prisma";
import { signedDaysBetween } from "@/lib/date";
import { addOnRefundSchema } from "@/lib/games/schemas";
import { isNoChargeAddOn } from "@/lib/games/add-on-options";
import { gameError } from "@/lib/games/errors";
import type { GameDatabase } from "@/lib/games/database";
import type { GameAddOnRefundDTO } from "@/lib/games/types";

type RefundDb = Pick<GameDatabase, "gameAddOn" | "gameAddOnRefund">;
type RefundData = ReturnType<typeof addOnRefundSchema.parse>;

async function validateRefund(db: RefundDb, gameId: string, ownershipId: string, addOnId: string, input: RefundData, excludeId?: string) {
  const addOn = await db.gameAddOn.findFirst({
    where: { id: addOnId, ownershipId, deletedAt: null, ownership: { gameId, deletedAt: null, game: { deletedAt: null } } },
    select: { paidAmountCny: true, acquisitionType: true, purchaseDate: true, refunds: { where: { deletedAt: null }, select: { id: true, amountCny: true } } }
  });
  if (!addOn) throw gameError("ADD_ON_NOT_FOUND");
  if (isNoChargeAddOn(addOn.acquisitionType) || addOn.paidAmountCny <= 0) throw gameError("INVALID_INPUT", "该内容没有单独付款，不能记录退款");
  const used = addOn.refunds.filter((row) => row.id !== excludeId).reduce((sum, row) => sum + Math.round(row.amountCny * 100), 0);
  if (used + Math.round(input.amountCny * 100) > Math.round(addOn.paidAmountCny * 100)) throw gameError("INVALID_INPUT", "累计退款不能超过该内容的实际支付金额");
  if ((signedDaysBetween(new Date(), input.refundedAt) ?? 0) > 0) throw gameError("INVALID_INPUT", "退款日期不能晚于今天");
  if (addOn.purchaseDate && (signedDaysBetween(addOn.purchaseDate, input.refundedAt) ?? 0) < 0) throw gameError("INVALID_INPUT", "退款日期不能早于获得日期");
}

async function readRefund(db: RefundDb, id: string): Promise<GameAddOnRefundDTO> {
  const row = await db.gameAddOnRefund.findUniqueOrThrow({ where: { id } });
  return { id: row.id, addOnId: row.addOnId, amountCny: row.amountCny, refundedAt: row.refundedAt.toISOString(), endsAccess: row.endsAccess, note: row.note, deletedAt: row.deletedAt?.toISOString() ?? null };
}

export function createGameAddOnRefundService(db: GameDatabase) {
  return {
    async create(gameId: string, ownershipId: string, addOnId: string, input: unknown) {
      const parsed = addOnRefundSchema.parse(input);
      return db.$transaction(async (tx) => {
        await validateRefund(tx, gameId, ownershipId, addOnId, parsed);
        const row = await tx.gameAddOnRefund.create({ data: { addOnId, amountCny: parsed.amountCny, refundedAt: new Date(parsed.refundedAt), endsAccess: parsed.endsAccess, note: parsed.note ?? null } });
        return readRefund(tx, row.id);
      });
    },
    async update(gameId: string, ownershipId: string, addOnId: string, refundId: string, input: unknown) {
      const parsed = addOnRefundSchema.parse(input);
      return db.$transaction(async (tx) => {
        await validateRefund(tx, gameId, ownershipId, addOnId, parsed, refundId);
        const result = await tx.gameAddOnRefund.updateMany({
          where: { id: refundId, addOnId, deletedAt: null },
          data: { amountCny: parsed.amountCny, refundedAt: new Date(parsed.refundedAt), endsAccess: parsed.endsAccess, note: parsed.note ?? null }
        });
        if (result.count !== 1) throw gameError("INVALID_INPUT", "退款记录不存在或已移除");
        return readRefund(tx, refundId);
      });
    },
    async remove(gameId: string, ownershipId: string, addOnId: string, refundId: string) {
      return db.$transaction(async (tx) => {
        const parent = await tx.gameAddOn.findFirst({ where: { id: addOnId, ownershipId, deletedAt: null, ownership: { gameId, deletedAt: null, game: { deletedAt: null } } }, select: { id: true } });
        if (!parent) throw gameError("ADD_ON_NOT_FOUND");
        const result = await tx.gameAddOnRefund.updateMany({ where: { id: refundId, addOnId, deletedAt: null }, data: { deletedAt: new Date() } });
        if (result.count !== 1) throw gameError("INVALID_INPUT", "退款记录不存在或已移除");
        return readRefund(tx, refundId);
      });
    },
    async restore(gameId: string, ownershipId: string, addOnId: string, refundId: string) {
      return db.$transaction(async (tx) => {
        const row = await tx.gameAddOnRefund.findFirst({ where: { id: refundId, addOnId, deletedAt: { not: null } } });
        if (!row) throw gameError("INVALID_INPUT", "退款记录不存在或无需恢复");
        await validateRefund(tx, gameId, ownershipId, addOnId, addOnRefundSchema.parse({ amountCny: row.amountCny, refundedAt: row.refundedAt, endsAccess: row.endsAccess, note: row.note }));
        const result = await tx.gameAddOnRefund.updateMany({ where: { id: refundId, addOnId, deletedAt: { not: null } }, data: { deletedAt: null } });
        if (result.count !== 1) throw gameError("INVALID_INPUT", "退款记录已变化，请刷新后重试");
        return readRefund(tx, refundId);
      });
    }
  };
}

export const gameAddOnRefundService = createGameAddOnRefundService(prisma);

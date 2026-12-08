import { z } from "zod";

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseReminderDate(value: string) {
  const match = datePattern.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

const reminderDateSchema = z
  .string()
  .trim()
  .refine((value) => parseReminderDate(value) !== null, "请选择有效的提醒日期。");

const assetIdSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => (typeof value === "string" ? value.trim() || null : value ?? null));

export const reminderCreateSchema = z.object({
  title: z.string().trim().min(1, "请填写提醒标题。" ).max(200, "提醒标题不能超过 200 个字符。"),
  date: reminderDateSchema,
  assetId: assetIdSchema
}).strict();

export const reminderUpdateSchema = reminderCreateSchema.partial().extend({
  status: z.enum(["OPEN", "DONE", "IGNORED"] as const).optional()
}).strict();

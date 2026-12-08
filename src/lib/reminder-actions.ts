export type ReminderActionResult =
  | { recordId: string; success: true }
  | { recordId: string; success: false; message: string };

async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { error?: unknown } | null;
  return typeof body?.error === "string" && body.error.trim() ? body.error : fallback;
}

export async function acknowledgeReminderRequest(
  recordId: string,
  fetcher: typeof fetch = fetch
): Promise<ReminderActionResult> {
  try {
    const response = await fetcher(`/api/reminders/${recordId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "DONE" })
    });
    if (!response.ok) {
      return { recordId, success: false, message: await responseError(response, "处理提醒失败，请重试。") };
    }
    return { recordId, success: true };
  } catch {
    return { recordId, success: false, message: "网络异常，未能确认提醒状态，请重试。" };
  }
}

export async function acknowledgeReminderRequests(
  recordIds: string[],
  fetcher: typeof fetch = fetch
) {
  return Promise.all(recordIds.map((recordId) => acknowledgeReminderRequest(recordId, fetcher)));
}

export function summarizeReminderActions(successCount: number, failureCount: number) {
  if (failureCount === 0) return `已处理 ${successCount} 条提醒。`;
  return `已处理 ${successCount} 条提醒，${failureCount} 条失败。可仅重试失败项。`;
}

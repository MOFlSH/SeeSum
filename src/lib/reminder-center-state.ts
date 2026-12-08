export const reminderDismissedStorageKey = "seesum-reminder-center-acknowledged";
export const reminderCenterSyncStorageKey = "seesum-reminder-center-sync";
export const reminderCenterChangeEvent = "seesum-reminders-change";

export function readDismissedReminderKeys() {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const stored = window.localStorage.getItem(reminderDismissedStorageKey);
    const values = stored ? JSON.parse(stored) : [];
    return new Set(
      Array.isArray(values)
        ? values.filter((value): value is string => typeof value === "string")
        : []
    );
  } catch {
    return new Set<string>();
  }
}

export function writeDismissedReminderKeys(keys: ReadonlySet<string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(reminderDismissedStorageKey, JSON.stringify(Array.from(keys)));
  } catch {
    // localStorage 被禁用或空间不足时，当前页面状态仍可继续工作。
  }
}

export function notifyReminderCenterChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(reminderCenterChangeEvent));
    try {
      window.localStorage.setItem(reminderCenterSyncStorageKey, String(Date.now()));
    } catch {
      // 跨标签页同步不可用时，当前页面事件仍会完成同步。
    }
  }
}

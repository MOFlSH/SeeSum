import assert from "node:assert/strict";
import test from "node:test";
import { buildDashboardRecentItems } from "./dashboard-recent-items";
import { dashboardInsightLabel, groupDashboardInsightItems, dashboardInsightDismissKey } from "./dashboard-insight-dismissal";
import { signedDaysBetween } from "./date";

const now = new Date("2026-12-08T12:00:00+08:00");
const warranty = (id: string, date: string, status = "ACTIVE") => ({ id, name: id, status, warrantyExpireDate: date });
const subscription = (extra = {}) => ({ id: "sub", name: "云服务", status: "ACTIVE", subStatus: "active",
  billingCycle: "YEARLY", nextRenewalDate: "2026-12-10", serviceExpiresAt: "2026-12-10", ...extra });

test("warranty events expire after seven days while the complete history remains available", () => {
  const report = buildDashboardRecentItems({ now, subscriptions: [], assets: [
    warranty("seven-days", "2026-12-01"), warranty("eight-days", "2026-11-30"),
    warranty("ancient", "2025-01-28"), warranty("sold", "2026-12-01", "SOLD")
  ] });
  assert.deepEqual(report.items.map(item => item.assetId), ["seven-days"]);
  assert.deepEqual(report.endedWarranties.map(item => item.assetId), ["seven-days", "eight-days", "ancient"]);
  assert.equal(dashboardInsightLabel(report.items[0]), "保修已结束");
  assert.equal(dashboardInsightDismissKey(report.items[0]), "保修逾期:seven-days:2026-12-01");
});

test("the upcoming window includes today and day thirty, with the next event beyond it", () => {
  const report = buildDashboardRecentItems({ now, subscriptions: [], assets: [
    warranty("today", "2026-12-08"), warranty("thirty", "2027-01-07"),
    warranty("thirty-one", "2027-01-08"), warranty("later", "2027-05-01")
  ] });
  assert.deepEqual(report.items.map(item => item.daysRemaining), [0, 30]);
  assert.equal(report.nextItem?.assetId, "thirty-one");
  assert.equal(report.nextItem?.daysRemaining, 31);
});

test("a quiet dashboard names the nearest real future event rather than retaining old warnings", () => {
  const report = buildDashboardRecentItems({ now,
    assets: [warranty("old", "2025-01-28"), warranty("Apple Watch S11", "2027-01-09")],
    subscriptions: [subscription({ nextRenewalDate: "2027-03-26", serviceExpiresAt: "2027-03-26" })]
  });
  assert.equal(report.items.length, 0);
  assert.equal(report.nextItem?.title, "Apple Watch S11");
  assert.equal(report.nextItem?.daysRemaining, 32);
  assert.equal(report.endedWarranties.length, 1);
});

test("matching payment and coverage dates produce a single event, keeping an unknown quote unknown", () => {
  const report = buildDashboardRecentItems({ now, assets: [], subscriptions: [subscription()] });
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].type, "即将续费");
  assert.equal(report.items[0].amount, undefined);
});

test("stopped renewal still exposes paid coverage expiry without predicting a charge", () => {
  const report = buildDashboardRecentItems({ now, assets: [], subscriptions: [subscription({ renewalMode: "stop" })] });
  assert.deepEqual(report.items.map(item => item.type), ["权益到期"]);
  const expired = buildDashboardRecentItems({ now, assets: [], subscriptions: [subscription({
    renewalMode: "stop", serviceExpiresAt: "2026-11-30"
  })] });
  assert.equal(expired.items.length, 0);
});

test("overdue payment dates stay factual and are prioritized before upcoming warranties", () => {
  const report = buildDashboardRecentItems({ now, assets: [warranty("tomorrow", "2026-12-09")],
    subscriptions: [subscription({ nextRenewalDate: "2026-11-01", serviceExpiresAt: null })]
  });
  assert.equal(report.items[0].type, "续费逾期");
  assert.equal(dashboardInsightLabel(report.items[0]), "付款日期已过");
  assert.deepEqual(groupDashboardInsightItems(report.items).map(group => group.title), ["待处理", "接下来 30 天"]);
});

test("manual reminders retain persistent record ids and ignore completed or duplicate system records", () => {
  const report = buildDashboardRecentItems({ now, assets: [], subscriptions: [], reminders: [
    { id: "open", title: "相机送修", type: "MAINTENANCE", status: "OPEN", date: "2026-12-07", assetId: null },
    { id: "done", title: "已处理", type: "CUSTOM", status: "DONE", date: "2026-12-07", assetId: null },
    { id: "system", title: "系统保修", type: "WARRANTY_EXPIRY", status: "OPEN", date: "2026-12-08", assetId: "camera" }
  ] });
  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].reminderId, "open");
  assert.equal(report.items[0].href, "/reminders");
});

test("upcoming bill date and amount take precedence over a subscription plan", () => {
  const report = buildDashboardRecentItems({ now, assets: [], subscriptions: [subscription({
    nextRenewalDate: "2034-01-01", serviceExpiresAt: "2034-01-01", renewalPrice: 800,
    subscriptionBills: [{ billDate: "2026-12-09", amount: 99, status: "upcoming" }]
  })] });
  assert.equal(report.items[0].amount, 99);
  assert.equal(report.items[0].daysRemaining, 1);
});

test("deadline day counts are signed calendar days across daylight saving boundaries", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    const start = new Date(2026, 2, 8);
    const end = new Date(2026, 2, 9);
    assert.equal(signedDaysBetween(start, end), 1);
    assert.equal(signedDaysBetween(end, start), -1);
    assert.equal(signedDaysBetween(start, new Date(2026, 2, 8, 23)), 0);
    assert.equal(signedDaysBetween(start, "invalid"), null);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

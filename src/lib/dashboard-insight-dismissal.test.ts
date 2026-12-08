import assert from "node:assert/strict";
import test from "node:test";
import {
  collectOverdueDismissKeys,
  countInsightItems,
  filterDismissedInsightGroups
} from "./dashboard-insight-dismissal";

const groups = [
  {
    title: "即将续费",
    icon: "calendar-check",
    items: [
      {
        id: "renewal-sub-1",
        assetId: "sub-1",
        title: "云服务",
        type: "即将续费" as const,
        amount: 30,
        date: "2026-06-20",
        daysRemaining: 13,
        href: "/assets/sub-1"
      }
    ]
  },
  {
    title: "已逾期",
    icon: "alarm-warning",
    items: [
      {
        id: "overdue-renewal-sub-2",
        assetId: "sub-2",
        title: "设计工具",
        type: "续费逾期" as const,
        amount: 68,
        date: "2026-06-01",
        daysRemaining: -6,
        href: "/assets/sub-2"
      },
      {
        id: "overdue-warranty-asset-1",
        assetId: "asset-1",
        title: "相机",
        type: "保修逾期" as const,
        date: "2026-05-22",
        daysRemaining: -16,
        href: "/assets/asset-1"
      }
    ]
  }
];

test("collectOverdueDismissKeys returns stable keys for overdue renewal and warranty items", () => {
  assert.deepEqual(collectOverdueDismissKeys(groups), [
    "续费逾期:sub-2:2026-06-01",
    "保修逾期:asset-1:2026-05-22"
  ]);
});

test("filterDismissedInsightGroups hides dismissed overdue items without hiding upcoming facts", () => {
  const filtered = filterDismissedInsightGroups(groups, new Set(["续费逾期:sub-2:2026-06-01"]));

  assert.equal(countInsightItems(filtered), 2);
  assert.equal(filtered[0].items[0].title, "云服务");
  assert.equal(filtered[1].items[0].title, "相机");
});

test("filterDismissedInsightGroups removes empty groups after all overdue items are acknowledged", () => {
  const filtered = filterDismissedInsightGroups(groups, new Set(collectOverdueDismissKeys(groups)));

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, "即将续费");
  assert.equal(countInsightItems(filtered), 1);
});

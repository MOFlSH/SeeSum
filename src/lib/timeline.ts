export type TimelineEventType = "purchase" | "sold" | "retired" | "lost" | "gameAcquired" | "gameAddOnPurchased" | "gameRecovered" | "gameAddOnRefunded";
export type TimelineSort = "desc" | "asc";

export type TimelineAssetInput = {
  costTotals?: import("./cost-utils").AssetCostTotals;
  id: string;
  name: string;
  status: string;
  price: number;
  purchaseDate?: Date | string | null;
  soldDate?: Date | string | null;
  soldPrice?: number | null;
  retiredDate?: Date | string | null;
  lostDate?: Date | string | null;
  coverImage?: string | null;
  category?: { id: string; name: string } | null;
  location?: { id: string; name: string } | null;
  purchaseChannel?: string | null;
  notes?: string | null;
};

export type GameTimelineOwnershipInput = {
  id: string;
  platform: string;
  paidAmountCny: number | null;
  purchaseDate?: Date | string | null;
  soldAmountCny: number | null;
  soldDate?: Date | string | null;
  ownershipStatus: string;
};

export type GameTimelineAddOnInput = {
  id: string;
  name: string;
  refunds?: Array<{ id: string; amountCny: number; refundedAt: Date | string }>;
  paidAmountCny: number;
  purchaseDate?: Date | string | null;
};

export type GameTimelineInput = {
  id: string;
  title: string;
  playStatus: string;
  coverImage?: string | null;
  ownerships: GameTimelineOwnershipInput[];
  addOns: GameTimelineAddOnInput[];
};

export type TimelineSource = "asset" | "game";

export type TimelineEvent<TAsset extends TimelineAssetInput = TimelineAssetInput> = {
  id: string;
  type: TimelineEventType;
  label: string;
  date: Date | null;
  dateKey: string | null;
  asset: TAsset;
  source?: TimelineSource;
};

export type GameTimelineEvent = {
  id: string;
  type: TimelineEventType;
  label: string;
  /** 追加消费/退款事件对应的内容名称，用于时间线次级说明。 */
  detail?: string | null;
  date: Date | null;
  dateKey: string | null;
  amount: number;
  platform: string | null;
  game: GameTimelineInput;
  source: TimelineSource;
};

export type UnifiedTimelineEvent = TimelineEvent | GameTimelineEvent;

export type TimelineGroup<TAsset extends TimelineAssetInput = TimelineAssetInput> = {
  dateKey: string | null;
  date: Date | null;
  events: TimelineEvent<TAsset>[];
};

export type UnifiedTimelineGroup = {
  dateKey: string | null;
  date: Date | null;
  events: UnifiedTimelineEvent[];
};

const terminalEvents: Array<{
  status: string;
  type: TimelineEventType;
  label: string;
  dateField: "soldDate" | "retiredDate" | "lostDate";
}> = [
  { status: "SOLD", type: "sold", label: "卖出", dateField: "soldDate" },
  { status: "RETIRED", type: "retired", label: "退役", dateField: "retiredDate" },
  { status: "LOST", type: "lost", label: "丢失", dateField: "lostDate" }
];

export function toDateKey(value?: Date | string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dateFromKey(dateKey: string | null) {
  if (!dateKey) return null;
  const date = new Date(`${dateKey}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function buildAssetTimelineEvents<TAsset extends TimelineAssetInput>(assets: TAsset[]) {
  const events: TimelineEvent<TAsset>[] = [];

  for (const asset of assets) {
    const purchaseDateKey = toDateKey(asset.purchaseDate);
    if (purchaseDateKey) {
      events.push({
        id: `${asset.id}:purchase`,
        type: "purchase",
        label: "购入",
        date: dateFromKey(purchaseDateKey),
        dateKey: purchaseDateKey,
        asset
      });
    }

    const terminal = terminalEvents.find((item) => item.status === asset.status);
    if (terminal) {
      const dateKey = toDateKey(asset[terminal.dateField]);
      events.push({
        id: `${asset.id}:${terminal.type}`,
        type: terminal.type,
        label: terminal.label,
        date: dateFromKey(dateKey),
        dateKey,
        asset
      });
    }
  }

  return events;
}

export function groupTimelineEvents<TAsset extends TimelineAssetInput>(
  assets: TAsset[],
  sort: TimelineSort = "desc"
) {
  return groupTimelineEventList(buildAssetTimelineEvents(assets), sort);
}

export function groupTimelineEventList<TAsset extends TimelineAssetInput>(
  events: TimelineEvent<TAsset>[],
  sort: TimelineSort = "desc"
) {
  const grouped = new Map<string, TimelineGroup<TAsset>>();
  const undatedKey = "__undated__";

  for (const event of events) {
    const key = event.dateKey ?? undatedKey;
    const group = grouped.get(key) ?? {
      dateKey: event.dateKey,
      date: event.date,
      events: []
    };
    group.events.push(event);
    grouped.set(key, group);
  }

  return [...grouped.values()].sort((a, b) => {
    if (!a.dateKey && !b.dateKey) return 0;
    if (!a.dateKey) return 1;
    if (!b.dateKey) return -1;
    const diff = a.dateKey.localeCompare(b.dateKey);
    return sort === "asc" ? diff : -diff;
  });
}

export function timelineUsageEndDate<TAsset extends TimelineAssetInput>(
  event: TimelineEvent<TAsset>,
  today: Date = new Date()
) {
  if (event.type === "purchase") return today;
  return event.date ?? today;
}

export function timelineAmountMetric<TAsset extends TimelineAssetInput>(event: TimelineEvent<TAsset>) {
  if (event.type === "sold") {
    return {
      label: "卖出价格",
      value: event.asset.soldPrice ?? 0
    };
  }

  return {
    label: "购买价格",
    value: event.asset.price
  };
}

/**
 * 游戏时间线：从持有版本与追加消费构建事件（PRD 9.6）。
 * - 每个持有版本的 purchaseDate -> gameAcquired（金额 paidAmountCny）；
 * - 每个追加消费的 purchaseDate -> gameAddOnPurchased（金额 paidAmountCny）；
 * - 每个 SOLD 持有版本的 soldDate -> gameRecovered（金额 soldAmountCny）。
 * 愿望单新增、优先级调整、目标价变更与游玩状态变化不产生事件。
 */
export function buildGameTimelineEvents(games: GameTimelineInput[]) {
  const events: GameTimelineEvent[] = [];

  for (const game of games) {
    for (const ownership of game.ownerships) {
      const purchaseDateKey = toDateKey(ownership.purchaseDate);
      if (purchaseDateKey) {
        events.push({
          id: `${ownership.id}:gameAcquired`,
          type: "gameAcquired",
          label: "购入版本",
          date: dateFromKey(purchaseDateKey),
          dateKey: purchaseDateKey,
          amount: ownership.paidAmountCny ?? 0,
          platform: ownership.platform,
          game,
          source: "game"
        });
      }

      if (ownership.ownershipStatus === "SOLD") {
        const soldDateKey = toDateKey(ownership.soldDate);
        if (soldDateKey) {
          events.push({
            id: `${ownership.id}:gameRecovered`,
            type: "gameRecovered",
            label: "卖出回收",
            date: dateFromKey(soldDateKey),
            dateKey: soldDateKey,
            amount: ownership.soldAmountCny ?? 0,
            platform: ownership.platform,
            game,
            source: "game"
          });
        }
      }
    }

    for (const addOn of game.addOns) {
      for (const refund of addOn.refunds ?? []) {
        const refundDateKey = toDateKey(refund.refundedAt);
        if (refundDateKey) events.push({ id: `${refund.id}:gameAddOnRefunded`, type: "gameAddOnRefunded", label: `追加内容退款：${addOn.name}`, detail: addOn.name, date: dateFromKey(refundDateKey), dateKey: refundDateKey, amount: refund.amountCny, platform: null, game, source: "game" });
      }
      const dateKey = toDateKey(addOn.purchaseDate);
      if (dateKey) {
        events.push({
          id: `${addOn.id}:gameAddOnPurchased`,
          type: "gameAddOnPurchased",
          label: `追加消费：${addOn.name}`,
          detail: addOn.name,
          date: dateFromKey(dateKey),
          dateKey: dateKey,
          amount: addOn.paidAmountCny,
          platform: null,
          game,
          source: "game"
        });
      }
    }
  }

  return events;
}

export function groupUnifiedTimelineEventList(
  events: UnifiedTimelineEvent[],
  sort: TimelineSort = "desc"
): UnifiedTimelineGroup[] {
  const grouped = new Map<string, UnifiedTimelineGroup>();
  const undatedKey = "__undated__";

  for (const event of events) {
    const key = event.dateKey ?? undatedKey;
    const group = grouped.get(key) ?? {
      dateKey: event.dateKey,
      date: event.date,
      events: []
    };
    group.events.push(event);
    grouped.set(key, group);
  }

  return [...grouped.values()].sort((a, b) => {
    if (!a.dateKey && !b.dateKey) return 0;
    if (!a.dateKey) return 1;
    if (!b.dateKey) return -1;
    const diff = a.dateKey.localeCompare(b.dateKey);
    return sort === "asc" ? diff : -diff;
  });
}

export function timelineEventTypeLabel(type: TimelineEventType | "all") {
  const labels: Record<TimelineEventType | "all", string> = {
    all: "全部事件",
    purchase: "购入",
    sold: "卖出",
    retired: "退役",
    lost: "丢失",
    gameAcquired: "购入版本",
    gameAddOnPurchased: "追加消费",
    gameRecovered: "卖出回收",
    gameAddOnRefunded: "追加内容退款"
  };
  return labels[type];
}

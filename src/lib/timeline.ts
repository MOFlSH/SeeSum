export type TimelineEventType = "purchase" | "sold" | "retired" | "lost" | "acquired" | "started" | "finished" | "gameSold";
export type TimelineSort = "desc" | "asc";

export type TimelineAssetInput = {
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

export type GameTimelineInput = {
  id: string;
  title: string;
  status: string;
  price: number;
  purchaseDate?: Date | string | null;
  soldDate?: Date | string | null;
  soldPrice?: number | null;
  startedAt?: Date | string | null;
  finishedAt?: Date | string | null;
  platform: string;
  coverImage?: string | null;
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
  date: Date | null;
  dateKey: string | null;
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

const gameTerminalEvents: Array<{
  status: string;
  type: TimelineEventType;
  label: string;
}> = [
  { status: "SOLD", type: "gameSold", label: "卖出回血" }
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

export function buildGameTimelineEvents(games: GameTimelineInput[]) {
  const events: GameTimelineEvent[] = [];

  for (const game of games) {
    const purchaseDateKey = toDateKey(game.purchaseDate);
    if (purchaseDateKey) {
      events.push({
        id: `${game.id}:acquired`,
        type: "acquired",
        label: "购入游戏",
        date: dateFromKey(purchaseDateKey),
        dateKey: purchaseDateKey,
        game,
        source: "game"
      });
    }

    const startedDateKey = toDateKey(game.startedAt);
    if (startedDateKey) {
      events.push({
        id: `${game.id}:started`,
        type: "started",
        label: "开始游玩",
        date: dateFromKey(startedDateKey),
        dateKey: startedDateKey,
        game,
        source: "game"
      });
    }

    const finishedDateKey = toDateKey(game.finishedAt);
    if (finishedDateKey) {
      events.push({
        id: `${game.id}:finished`,
        type: "finished",
        label: "通关",
        date: dateFromKey(finishedDateKey),
        dateKey: finishedDateKey,
        game,
        source: "game"
      });
    }

    const terminal = gameTerminalEvents.find((item) => item.status === game.status);
    if (terminal) {
      const dateKey = toDateKey(game.soldDate);
      events.push({
        id: `${game.id}:gameSold`,
        type: terminal.type,
        label: terminal.label,
        date: dateFromKey(dateKey),
        dateKey,
        game,
        source: "game"
      });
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
    all: "全部",
    purchase: "购买",
    sold: "卖出",
    retired: "退役",
    lost: "丢失",
    acquired: "购入游戏",
    started: "开始游玩",
    finished: "通关",
    gameSold: "卖出回血"
  };
  return labels[type];
}

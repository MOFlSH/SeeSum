import type {
  GameMediaFormat,
  GamePlatformCategory,
  GamePlatformGroup
} from "@/lib/games/types";

/**
 * 游戏平台目录（单一事实来源）
 *
 * - 本模块只维护展示、分类与载体规则，不改变 GameOwnership.platform /
 *   GameWish.desiredPlatform 的存储语义。
 * - 分类由持有版本平台派生，不会写入 Game 档案，因此跨平台作品可以同时出现在
 *   主机与 PC 分类中。
 * - 旧平台（Xbox、GOG、AppStore、Other）保留原值，仅补充分类与展示名称。
 */

export type GamePlatformBrand = "nintendo" | "playstation" | "xbox" | "steam" | "epic" | "gog" | "appstore" | "other";

export type GamePlatformDefinition = {
  /** 平台标识的语义色与品牌图标。 */
  brand: GamePlatformBrand;
  /** 新记录写入的规范值；旧记录保留原值。 */
  value: string;
  /** 完整展示名称，用于筛选下拉。 */
  label: string;
  /** 紧凑标签，用于卡片与详情徽章。 */
  shortLabel: string;
  group: GamePlatformGroup;
  mediaFormats: readonly GameMediaFormat[];
  defaultMediaFormat: GameMediaFormat;
  /** 旧平台：仍可查看、筛选、编辑，但不作为新录入的一级推荐。 */
  legacy?: boolean;
  /** 可识别的历史写法，用于分类与筛选匹配，不重写原记录。 */
  aliases?: readonly string[];
};

export const ALL_GAME_MEDIA_FORMATS: readonly GameMediaFormat[] = ["DIGITAL", "CARTRIDGE", "DISC"];

const CONSOLE_DIGITAL_AND_CARTRIDGE: readonly GameMediaFormat[] = ["DIGITAL", "CARTRIDGE"];
const CONSOLE_DIGITAL_AND_DISC: readonly GameMediaFormat[] = ["DIGITAL", "DISC"];
const DIGITAL_ONLY: readonly GameMediaFormat[] = ["DIGITAL"];

export const GAME_PLATFORMS: readonly GamePlatformDefinition[] = [
  {
    value: "Switch",
    brand: "nintendo",
    label: "Nintendo Switch",
    shortLabel: "Switch",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_CARTRIDGE,
    defaultMediaFormat: "CARTRIDGE",
    aliases: ["Nintendo Switch", "Switch 1"]
  },
  {
    value: "Switch 2",
    brand: "nintendo",
    label: "Nintendo Switch 2",
    shortLabel: "Switch 2",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_CARTRIDGE,
    defaultMediaFormat: "CARTRIDGE",
    aliases: ["Nintendo Switch 2", "Switch2"]
  },
  {
    value: "PS4",
    brand: "playstation",
    label: "PlayStation 4",
    shortLabel: "PS4",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_DISC,
    defaultMediaFormat: "DISC",
    aliases: ["PlayStation 4", "PS 4", "Playstation 4"]
  },
  {
    value: "PS5",
    brand: "playstation",
    label: "PlayStation 5",
    shortLabel: "PS5",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_DISC,
    defaultMediaFormat: "DISC",
    aliases: ["PlayStation 5", "PS 5", "Playstation 5"]
  },
  {
    value: "Xbox One",
    brand: "xbox",
    label: "Xbox One",
    shortLabel: "Xbox One",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_DISC,
    defaultMediaFormat: "DISC",
    aliases: ["XboxOne", "XBOX ONE"]
  },
  {
    value: "Xbox Series",
    brand: "xbox",
    label: "Xbox Series",
    shortLabel: "Xbox Series",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_DISC,
    defaultMediaFormat: "DISC",
    aliases: [
      "Xbox Series X",
      "Xbox Series S",
      "Xbox Series X/S",
      "Xbox Series X|S",
      "Xbox Series XS",
      "XboxSeries"
    ]
  },
  {
    value: "Steam",
    brand: "steam",
    label: "Steam",
    shortLabel: "Steam",
    group: "pc",
    mediaFormats: DIGITAL_ONLY,
    defaultMediaFormat: "DIGITAL",
    aliases: ["Steam Deck", "SteamOS", "Steam OS"]
  },
  {
    value: "Epic",
    brand: "epic",
    label: "Epic Games",
    shortLabel: "Epic Games",
    group: "pc",
    mediaFormats: DIGITAL_ONLY,
    defaultMediaFormat: "DIGITAL",
    aliases: ["Epic Games", "Epic Games Store", "Epic Store", "EpicGames"]
  },
  {
    value: "Xbox",
    brand: "xbox",
    label: "Xbox（未细分）",
    shortLabel: "Xbox（未细分）",
    group: "console",
    mediaFormats: CONSOLE_DIGITAL_AND_DISC,
    defaultMediaFormat: "DISC",
    legacy: true,
    aliases: ["Xbox（未细分）", "XBOX", "Xbox 360"]
  },
  {
    value: "GOG",
    brand: "gog",
    label: "GOG（旧平台）",
    shortLabel: "GOG",
    group: "pc",
    mediaFormats: DIGITAL_ONLY,
    defaultMediaFormat: "DIGITAL",
    legacy: true,
    aliases: ["GOG.com", "GOG Galaxy"]
  },
  {
    value: "AppStore",
    brand: "appstore",
    label: "App Store（旧平台）",
    shortLabel: "App Store",
    group: "other",
    mediaFormats: DIGITAL_ONLY,
    defaultMediaFormat: "DIGITAL",
    legacy: true,
    aliases: ["App Store", "AppStore", "iOS", "Apple App Store"]
  },
  {
    value: "Other",
    brand: "other",
    label: "其他平台",
    shortLabel: "其他",
    group: "other",
    mediaFormats: ALL_GAME_MEDIA_FORMATS,
    defaultMediaFormat: "DIGITAL",
    legacy: true,
    aliases: ["其他", "未分类", "Unknown", "Other"]
  }
] as const;

export const GAME_PLATFORM_GROUPS: readonly GamePlatformGroup[] = ["console", "pc", "other"];

export const GAME_PLATFORM_GROUP_LABEL: Record<GamePlatformGroup, string> = {
  console: "主机游戏",
  pc: "PC 游戏",
  other: "其他 / 旧平台"
};

/**
 * 「其他 / 未分类」集合筛选项。
 * 它是筛选标识而不是平台存储值：命中所有不属于主机 / PC 的已有平台
 * （AppStore、Other 与用户自定义文字），但不会混入主机 / PC 作品。
 */
export const OTHER_PLATFORM_FILTER = "__other__";
export const OTHER_PLATFORM_FILTER_LABEL = "其他 / 未分类";

const RESERVED_PLATFORM_VALUES = new Set<string>([OTHER_PLATFORM_FILTER]);

export function isOtherPlatformFilter(value: string | null | undefined): boolean {
  return value === OTHER_PLATFORM_FILTER;
}

/** 内部筛选标识不得写入平台字段；用于表单初始化与服务端校验。 */
export function isReservedPlatformValue(value: string | null | undefined): boolean {
  return typeof value === "string" && RESERVED_PLATFORM_VALUES.has(value.trim());
}

/** 表单 / 上下文初始化时把内部筛选标识还原为空，要求用户主动选择平台。 */
export function normalizeSelectablePlatform(value: string | null | undefined): string {
  return isReservedPlatformValue(value) ? "" : value ?? "";
}

function normalizePlatformKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

const platformLookup = new Map<string, GamePlatformDefinition>();
for (const platform of GAME_PLATFORMS) {
  platformLookup.set(normalizePlatformKey(platform.value), platform);
  platformLookup.set(normalizePlatformKey(platform.label), platform);
  platformLookup.set(normalizePlatformKey(platform.shortLabel), platform);
  for (const alias of platform.aliases ?? []) {
    if (!platformLookup.has(normalizePlatformKey(alias))) {
      platformLookup.set(normalizePlatformKey(alias), platform);
    }
  }
}

export function findGamePlatform(value: string | null | undefined): GamePlatformDefinition | null {
  if (!value) return null;
  return platformLookup.get(normalizePlatformKey(value)) ?? null;
}

/** 返回规范存储值；无法识别时保留用户原始文字。 */
export function resolvePlatformValue(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  return findGamePlatform(raw)?.value ?? raw;
}

export function platformGroupOf(value: string | null | undefined): GamePlatformGroup {
  return findGamePlatform(value)?.group ?? "other";
}

export function platformCategoryOf(value: string | null | undefined): GamePlatformCategory | null {
  const group = platformGroupOf(value);
  return group === "console" || group === "pc" ? group : null;
}

export function platformBelongsToCategory(
  value: string | null | undefined,
  category: GamePlatformCategory
): boolean {
  return platformGroupOf(value) === category;
}

/** 与分类筛选使用同一归一化语义；空值与「未指定」不进入任何分组。 */
export function platformMatchesCategory(
  value: string | null | undefined,
  category: GamePlatformGroup
): boolean {
  if (!value || !value.trim()) return false;
  return platformGroupOf(value) === category;
}

export function samePlatform(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const left = resolvePlatformValue(a);
  const right = resolvePlatformValue(b);
  if (left === right) return true;
  return normalizePlatformKey(left) === normalizePlatformKey(right);
}

/** 卡片等紧凑位置使用短名，未知平台保留原值。 */
export function platformShortLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (isOtherPlatformFilter(value)) return OTHER_PLATFORM_FILTER_LABEL;
  return findGamePlatform(value)?.shortLabel ?? value;
}

/** 下拉与表单使用完整名称，旧 Xbox 显示「Xbox（未细分）」。 */
export function platformDisplayLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (isOtherPlatformFilter(value)) return OTHER_PLATFORM_FILTER_LABEL;
  return findGamePlatform(value)?.label ?? value;
}

export function platformsForGroup(group: GamePlatformGroup): readonly GamePlatformDefinition[] {
  return GAME_PLATFORMS.filter((platform) => platform.group === group);
}

/** 主分类只包含主机 / PC；other 不进入「全部游戏」以外的分类。 */
export function platformsForCategory(category: GamePlatformCategory): readonly GamePlatformDefinition[] {
  return platformsForGroup(category);
}

export function isLegacyPlatform(value: string | null | undefined): boolean {
  const platform = findGamePlatform(value);
  return platform ? Boolean(platform.legacy) : Boolean(value);
}

export type PlatformMatchTermOptions = {
  /** 具体平台，或「其他 / 未分类」集合标识。 */
  platform?: string;
  category?: GamePlatformGroup;
};

/**
 * 生成数据库预筛选所需的归一化匹配词。
 *
 * Prisma SQLite 的 `contains` 使用 LIKE，对 ASCII 大小写不敏感，可覆盖
 * ` steam `、`STEAM`、`Nintendo  Switch` 等历史写法；最终结果仍会通过
 * samePlatform / platformMatchesCategory 复核，避免预筛选放宽后误命中。
 * 「其他 / 未分类」返回空数组，表示不做平台预筛选，由服务端归一化过滤兜底。
 */
export function platformMatchTerms(options: PlatformMatchTermOptions): string[] {
  if (options.platform) {
    if (isOtherPlatformFilter(options.platform)) return [];
    const definition = findGamePlatform(options.platform);
    const terms = new Set<string>();
    if (definition) {
      addDefinitionTerms(terms, definition);
    }
    addNormalizedTerm(terms, options.platform);
    return [...terms];
  }
  if (options.category === "other") return [];
  if (options.category) {
    const terms = new Set<string>();
    for (const platform of platformsForGroup(options.category)) {
      addDefinitionTerms(terms, platform);
    }
    return [...terms];
  }
  return [];
}

function addDefinitionTerms(target: Set<string>, platform: GamePlatformDefinition) {
  for (const value of [
    platform.value,
    platform.label,
    platform.shortLabel,
    ...(platform.aliases ?? [])
  ]) {
    addNormalizedTerm(target, value);
  }
}

function addNormalizedTerm(target: Set<string>, value: string) {
  const key = normalizePlatformKey(value);
  if (!key) return;
  target.add(key);
  const firstWord = key.split(" ")[0];
  // 允许 PS 4 / PS  4 这类短前缀（ps）进入数据库预筛选，最终仍由归一化匹配复核。
  if (firstWord && firstWord !== key && firstWord.length >= 2) {
    target.add(firstWord);
  }
}

export type PlatformSelectOption = {
  value: string;
  label: string;
  heading?: boolean;
  disabled?: boolean;
};

/**
 * 生成带分组标题的平台选项。
 * - category 为空时按主机 / PC / 其他分组。
 * - category 指定时只显示该分类，但当前值仍会保留（未知自定义平台走「其他」组）。
 */
export function platformSelectOptions({
  category,
  currentValue,
  includeEmpty = false,
  includeOtherFilter = false,
  emptyLabel = "全部平台"
}: {
  category?: GamePlatformGroup | "";
  currentValue?: string | null;
  includeEmpty?: boolean;
  /** 筛选器专用：增加「其他 / 未分类（全部）」集合项；表单不显示。 */
  includeOtherFilter?: boolean;
  emptyLabel?: string;
}): PlatformSelectOption[] {
  const groups: GamePlatformGroup[] = category ? [category] : ["console", "pc", "other"];
  const options: PlatformSelectOption[] = [];
  if (includeEmpty) options.push({ value: "", label: emptyLabel });

  const seen = new Set<string>();
  const pushOption = (value: string, label: string) => {
    // 按真实保存值精确去重：历史值 "steam" 必须与规范值 "Steam" 同时保留，
    // 否则 CustomSelect 精确匹配会找不到当前选中项。
    if (seen.has(value)) return;
    seen.add(value);
    options.push({ value, label });
  };

  for (const group of groups) {
    const definitions = platformsForGroup(group);
    const groupOptions: PlatformSelectOption[] = [];
    if (group === "other" && includeOtherFilter) {
      groupOptions.push({ value: OTHER_PLATFORM_FILTER, label: `${OTHER_PLATFORM_FILTER_LABEL}（全部）` });
    }
    for (const platform of definitions) {
      groupOptions.push({ value: platform.value, label: platform.label });
    }

    const rawCurrent = currentValue ?? "";
    const trimmedCurrent = rawCurrent.trim();
    if (trimmedCurrent && !isReservedPlatformValue(rawCurrent)) {
      const currentDefinition = findGamePlatform(trimmedCurrent);
      if (!currentDefinition && group === "other") {
        groupOptions.push({ value: rawCurrent, label: `${trimmedCurrent}（自定义）` });
      } else if (currentDefinition && currentDefinition.group === group) {
        if (rawCurrent !== currentDefinition.value) {
          // 历史别名 / 大小写 / 空格写法保留原始保存值，编辑其他字段时不被改写。
          groupOptions.push({
            value: rawCurrent,
            label: `${currentDefinition.label}（当前记录）`
          });
        }
      }
    }

    if (groupOptions.length === 0) continue;
    // 只有一个分组且非「全部」时标题反而增加噪音，直接平铺。
    if (groups.length > 1) {
      options.push({ value: `__group_${group}`, label: GAME_PLATFORM_GROUP_LABEL[group], heading: true });
    }
    for (const option of groupOptions) pushOption(option.value, option.label);
  }

  return options;
}

export function mediaFormatsForPlatform(value: string | null | undefined): readonly GameMediaFormat[] {
  if (!value) return ALL_GAME_MEDIA_FORMATS;
  return findGamePlatform(value)?.mediaFormats ?? ALL_GAME_MEDIA_FORMATS;
}

export function defaultMediaFormatForPlatform(value: string | null | undefined): GameMediaFormat {
  if (!value) return "DIGITAL";
  return findGamePlatform(value)?.defaultMediaFormat ?? "DIGITAL";
}

export function isMediaFormatAllowed(
  platform: string | null | undefined,
  mediaFormat: string | null | undefined
): boolean {
  if (!mediaFormat) return false;
  return mediaFormatsForPlatform(platform).includes(mediaFormat as GameMediaFormat);
}

/** 分类层面是否存在任一平台支持该载体；用于切换分类时清理不可能的条件。 */
export function categoryAllowsMediaFormat(
  category: GamePlatformCategory,
  mediaFormat: string | null | undefined
): boolean {
  if (!mediaFormat) return true;
  return platformsForCategory(category).some((platform) =>
    platform.mediaFormats.includes(mediaFormat as GameMediaFormat)
  );
}

/** 分类切换时用于清理不兼容筛选；保留仍然兼容的平台与载体。 */
export function normalizePlatformFilterSelection(
  platform: string,
  mediaFormat: string,
  category: GamePlatformCategory | ""
): { platform: string; mediaFormat: string } {
  if (!category) return { platform: "", mediaFormat };
  if (!platform) return { platform, mediaFormat };
  if (!platformBelongsToCategory(platform, category)) return { platform: "", mediaFormat: "" };
  if (mediaFormat && !isMediaFormatAllowed(platform, mediaFormat)) {
    return { platform, mediaFormat: "" };
  }
  return { platform, mediaFormat };
}

export type PlatformMediaCombination = {
  platform: string;
  mediaFormat: string;
  originalPlatform?: string | null;
  originalMediaFormat?: string | null;
};

/** 平台与载体都未改变时，允许保留历史上不兼容的组合。 */
export function isHistoricalPlatformMediaCombination(input: PlatformMediaCombination): boolean {
  return Boolean(
    input.originalPlatform &&
      input.originalMediaFormat &&
      input.mediaFormat === input.originalMediaFormat &&
      samePlatform(input.platform, input.originalPlatform)
  );
}

/** 新组合执行平台规则；历史组合未改变时放行，供编辑旧记录使用。 */
export function isPlatformMediaCombinationValid(input: PlatformMediaCombination): boolean {
  if (!input.platform.trim() || !input.mediaFormat) return false;
  if (isHistoricalPlatformMediaCombination(input)) return true;
  return isMediaFormatAllowed(input.platform, input.mediaFormat);
}

/**
 * 编辑旧记录时把原载体保留在选项中（即使当前规则已不允许），
 * 避免下拉显示空值或静默替换；用户改平台后该选项自然消失。
 */
export function mediaFormatChoicesForPlatform(
  platform: string | null | undefined,
  originalPlatform?: string | null,
  originalMediaFormat?: string | null
): readonly GameMediaFormat[] {
  const allowed = mediaFormatsForPlatform(platform);
  if (
    originalMediaFormat &&
    samePlatform(platform, originalPlatform) &&
    !allowed.includes(originalMediaFormat as GameMediaFormat)
  ) {
    return [...allowed, originalMediaFormat as GameMediaFormat];
  }
  return allowed;
}
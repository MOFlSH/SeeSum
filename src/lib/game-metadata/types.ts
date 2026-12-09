/**
 * 游戏元数据外部数据源 - 类型定义
 *
 * 参见 PRD 6.9 Provider Adapter 接口
 * 所有 provider 只返回 NormalizedGameCandidate，不直接写数据库。
 */

export type GameMetadataSource =
  | "indienova"
  | "steam"
  | "rawg"
  | "igdb"
  | "nlib"
  | "manual";

export type GameSearchParams = {
  query: string;
  platform?: string;
  region?: string;
  limit?: number;
  signal?: AbortSignal;
};

/** 候选图片类型：竖版封面、横版背景、游戏截图 */
export type GameImageKind = "cover" | "backdrop" | "screenshot";

export type GameImageCandidate = {
  url: string;
  kind: GameImageKind;
};

/**
 * 归一化后的游戏候选结果
 * 不同 provider 的原始响应都映射为该结构
 */
export type NormalizedGameCandidate = {
  /**
   * 外部元数据候选快照。契约明确：不包含 playtime 等游玩时长字段，
   * 也不允许覆盖本地评分、游玩状态与备注（PRD 10.1 / 12.2）。
   */
  source: GameMetadataSource;
  externalId: string;
  title: string;
  originalTitle?: string | null;
  releaseDate?: string | null;
  platforms: string[];
  genres: string[];
  developers: string[];
  publishers: string[];
  coverUrl?: string | null;
  heroUrl?: string | null;
  /** 可供刮削选图的候选图片，首项通常与 coverUrl 相同 */
  images?: GameImageCandidate[];
  storeUrl?: string | null;
  description?: string | null;
  /** 评分：用于排序候选，由 normalize/score 阶段计算 */
  score: number;
  /** 原始响应的精简快照，仅用于调试和后续刷新，入库前需裁剪 */
  raw?: unknown;
};

/**
 * Provider 适配器接口
 * 每个 provider 只负责把外部 API 转换为 NormalizedGameCandidate
 */
export interface GameMetadataProvider {
  source: GameMetadataSource;
  /** 是否启用（通常取决于 API Key 是否配置） */
  enabled(): Promise<boolean>;
  /** 搜索游戏 */
  search(params: GameSearchParams): Promise<NormalizedGameCandidate[]>;
  /** 获取单个游戏详情（按 externalId） */
  getDetails(externalId: string): Promise<NormalizedGameCandidate | null>;
}

/**
 * 错误类型枚举（PRD 6.16）
 */
export type GameMetadataErrorType =
  | "CONFIG_MISSING"
  | "NETWORK_TIMEOUT"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "PROVIDER_UNAVAILABLE"
  | "INVALID_RESPONSE";

/**
 * Provider 调用结果中的错误信息
 * 不抛出，而是返回数组，便于服务层合并并降级
 */
export type ProviderError = {
  source: GameMetadataSource;
  type: GameMetadataErrorType;
  message: string;
};

/**
 * 搜索聚合结果
 */
export type GameSearchResult = {
  candidates: NormalizedGameCandidate[];
  errors: ProviderError[];
  /** 参与搜索的 provider 列表 */
  sources: GameMetadataSource[];
};

/**
 * Provider 状态（用于 /api/games/providers/status）
 */
export type ProviderStatus = {
  source: GameMetadataSource;
  enabled: boolean;
  /** 未启用原因，例如 "未配置 RAWG_API_KEY" */
  reason?: string;
};

/**
 * 导入候选时的用户输入（PRD 6.11）
 */
export type ImportCandidateUserInput = {
  platform: string;
  mediaFormat: "Digital" | "Cartridge" | "Disc" | "SubscriptionIncluded" | "Borrowed" | "Gift";
  price: number;
  purchaseDate?: string | null;
  store?: string | null;
  region?: string | null;
  status: string;
  purchaseChannel?: string | null;
  orderNumber?: string | null;
  currency?: string;
};

export type ImportGameCandidateBody = {
  source: GameMetadataSource;
  externalId: string;
  candidateSnapshot: NormalizedGameCandidate;
  userInput: ImportCandidateUserInput;
};

/**
 * 重复检测结果（PRD 6.11）
 */
export type DuplicateCheckResult = {
  /** 强匹配：source + externalId 已存在 */
  strongMatch: boolean;
  /** 弱匹配：title + platform + mediaFormat 已存在 */
  weakMatches: Array<{ id: string; title: string; platform: string; mediaFormat: string }>;
};

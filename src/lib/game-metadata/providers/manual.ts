/**
 * Manual Provider - 手动录入
 *
 * 参见 PRD 6.8 数据源能力分层
 * 永远可用，不调用任何外部 API
 * 不参与搜索，仅作为 provider 状态展示的一部分
 */

import type { GameMetadataProvider, GameSearchParams, NormalizedGameCandidate } from "../types";

export const manualProvider: GameMetadataProvider = {
  source: "manual",
  async enabled() {
    return true;
  },
  async search(_params: GameSearchParams): Promise<NormalizedGameCandidate[]> {
    // 手动录入不参与搜索
    return [];
  },
  async getDetails(_externalId: string): Promise<NormalizedGameCandidate | null> {
    return null;
  }
};

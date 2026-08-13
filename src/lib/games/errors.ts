/**
 * 游戏领域稳定错误码与错误对象。
 * API 路由层通过 toGameErrorResponse（Task 6）将 GameError 映射为 JSON 响应；
 * 服务层禁止直接抛出 Prisma 原始错误给客户端。
 */

export type GameErrorCode =
  | "GAME_NOT_FOUND"
  | "OWNERSHIP_NOT_FOUND"
  | "ADD_ON_NOT_FOUND"
  | "WISH_NOT_FOUND"
  | "MERGE_SAME_GAME"
  | "OWNERSHIP_STATE_CONFLICT"
  | "OWNERSHIP_NOT_SELLABLE"
  | "OWNERSHIP_NOT_RETURNABLE"
  | "OWNERSHIP_ACCESS_NOT_ENDABLE"
  | "GAME_DUPLICATE"
  | "INVALID_INPUT";

const DEFAULT_MESSAGES: Record<GameErrorCode, string> = {
  GAME_NOT_FOUND: "游戏档案不存在",
  OWNERSHIP_NOT_FOUND: "持有版本不存在",
  ADD_ON_NOT_FOUND: "追加消费不存在",
  WISH_NOT_FOUND: "愿望信息不存在",
  MERGE_SAME_GAME: "不能将游戏档案合并到自身",
  OWNERSHIP_STATE_CONFLICT: "持有版本状态已变化，请刷新后重试",
  OWNERSHIP_NOT_SELLABLE: "该持有版本不允许卖出",
  OWNERSHIP_NOT_RETURNABLE: "该持有版本不允许归还",
  OWNERSHIP_ACCESS_NOT_ENDABLE: "该持有版本不允许结束访问权",
  GAME_DUPLICATE: "疑似重复游戏，需要用户确认",
  INVALID_INPUT: "输入数据不合法"
};

const STATUS_BY_CODE: Record<GameErrorCode, number> = {
  GAME_NOT_FOUND: 404,
  OWNERSHIP_NOT_FOUND: 404,
  ADD_ON_NOT_FOUND: 404,
  WISH_NOT_FOUND: 404,
  MERGE_SAME_GAME: 409,
  OWNERSHIP_STATE_CONFLICT: 409,
  OWNERSHIP_NOT_SELLABLE: 409,
  OWNERSHIP_NOT_RETURNABLE: 409,
  OWNERSHIP_ACCESS_NOT_ENDABLE: 409,
  GAME_DUPLICATE: 409,
  INVALID_INPUT: 400
};

export class GameError extends Error {
  readonly code: GameErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    code: GameErrorCode,
    message?: string,
    options: { status?: number; fieldErrors?: Record<string, string[]> } = {}
  ) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = "GameError";
    this.code = code;
    this.status = options.status ?? STATUS_BY_CODE[code];
    if (options.fieldErrors) this.fieldErrors = options.fieldErrors;
  }
}

export function gameError(
  code: GameErrorCode,
  message?: string,
  options?: { status?: number; fieldErrors?: Record<string, string[]> }
): GameError {
  return new GameError(code, message, options);
}

export function isGameError(error: unknown): error is GameError {
  return error instanceof GameError;
}

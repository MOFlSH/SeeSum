import { z } from "zod";

export class SubscriptionNotFoundError extends Error {
  readonly code = "SUBSCRIPTION_NOT_FOUND";

  constructor() {
    super("Subscription not found");
    this.name = "SubscriptionNotFoundError";
  }
}

export class SubscriptionBillNotFoundError extends Error {
  readonly code = "SUBSCRIPTION_BILL_NOT_FOUND";

  constructor() {
    super("Subscription bill not found");
    this.name = "SubscriptionBillNotFoundError";
  }
}

export class InvalidSubscriptionRequestError extends Error {
  readonly code = "INVALID_SUBSCRIPTION_REQUEST";

  constructor(message = "请求体必须是有效 JSON") {
    super(message);
    this.name = "InvalidSubscriptionRequestError";
  }
}

export async function readSubscriptionRequestBody(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new InvalidSubscriptionRequestError();
  }
}

export type SubscriptionErrorMapping = {
  status: 400 | 404 | 500;
  body: {
    error: string;
    issues?: Array<{ path: Array<string | number>; message: string }>;
  };
};

export function mapSubscriptionError(error: unknown): SubscriptionErrorMapping {
  if (error instanceof z.ZodError) {
    return {
      status: 400,
      body: {
        error: "请求数据无效",
        issues: error.issues.map((issue) => ({ path: issue.path, message: issue.message }))
      }
    };
  }

  if (error instanceof InvalidSubscriptionRequestError) {
    return { status: 400, body: { error: error.message } };
  }

  if (error instanceof SubscriptionNotFoundError) {
    return { status: 404, body: { error: "订阅不存在" } };
  }

  if (error instanceof SubscriptionBillNotFoundError) {
    return { status: 404, body: { error: "账单记录不存在" } };
  }

  return { status: 500, body: { error: "服务器内部错误" } };
}

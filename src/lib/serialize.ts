export function toPlain<T = unknown>(data: unknown): T {
  return JSON.parse(JSON.stringify(data));
}

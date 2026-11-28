/** Per-run (stdin) / per-test-case wall-time limits for the run phase, in milliseconds. */
export const MIN_TIME_LIMIT_MS = 100;
export const MAX_TIME_LIMIT_MS = 30_000;
export const DEFAULT_TIME_LIMIT_MS = 10_000;

export function resolveTimeLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_TIME_LIMIT_MS;
  return Math.min(MAX_TIME_LIMIT_MS, Math.max(MIN_TIME_LIMIT_MS, Math.round(value)));
}

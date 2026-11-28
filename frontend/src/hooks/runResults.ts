import type { ExecutionResult, TestCase } from "../api";

/** Execution result, tolerant of a backend that has not been rebuilt with `durationMs` yet. */
export type RunOutput = ExecutionResult & { durationMs?: number };

/** Per-case detail, tolerant of older backends that omit the newer fields. */
export type CaseDetail = NonNullable<ExecutionResult["testResults"]>["details"][number] & {
  durationMs?: number;
  timedOut?: boolean;
  exitCode?: number;
  stderr?: string;
};

export type RunKind = "tests" | "custom";

/** What the last run was, so its results can be labelled stale when inputs change. */
export interface RunRecord {
  id: number;
  kind: RunKind;
  /** Real indices (into testCases) of the cases that were sent, in order. */
  caseIndices: number[];
  /** Content keys of the cases that were sent, to detect edits. */
  caseKeys: string[];
  stdin: string;
  codeVersion: number;
}

export type CaseStatus = "passed" | "failed" | "stale" | "none";

export interface StoredCaseResult {
  detail: CaseDetail;
  codeVersion: number;
}

/** Results are keyed by case content so they survive reordering, duplication and deletion. */
export type CaseResultMap = Record<string, StoredCaseResult>;

export function caseKey(testCase: TestCase): string {
  return JSON.stringify([testCase.input, testCase.expectedOutput]);
}

export function isRunnableCase(testCase: TestCase): boolean {
  return testCase.input.trim().length > 0 || testCase.expectedOutput.trim().length > 0;
}

export function caseStatuses(testCases: TestCase[], results: CaseResultMap, codeVersion: number): CaseStatus[] {
  return testCases.map((testCase) => {
    const stored = results[caseKey(testCase)];
    if (!stored) return "none";
    if (stored.codeVersion !== codeVersion) return "stale";
    return stored.detail.passed ? "passed" : "failed";
  });
}

export interface CaseSummary {
  passed: number;
  failed: number;
  total: number;
  /** True when at least one case has a result for the current code. */
  hasResults: boolean;
}

export function summarizeCases(testCases: TestCase[], statuses: CaseStatus[]): CaseSummary {
  let passed = 0;
  let failed = 0;
  let total = 0;
  let hasResults = false;
  testCases.forEach((testCase, index) => {
    if (!isRunnableCase(testCase)) return;
    total += 1;
    const status = statuses[index];
    if (status === "passed" || status === "failed") hasResults = true;
    if (status === "passed") passed += 1;
    if (status === "failed") failed += 1;
  });
  return { passed, failed, total, hasResults };
}

export function staleReason(
  record: RunRecord | null,
  codeVersion: number,
  scratchStdin: string,
  testCases: TestCase[]
): string | null {
  if (!record) return null;
  if (record.codeVersion !== codeVersion) return "Code changed since this run";
  if (record.kind === "custom" && record.stdin !== scratchStdin) return "Input changed since this run";
  if (record.kind === "tests") {
    const changed = record.caseIndices.some((caseIndex, i) => {
      const current = testCases[caseIndex];
      return !current || caseKey(current) !== record.caseKeys[i];
    });
    if (changed) return "Test cases changed since this run";
  }
  return null;
}

export function formatDuration(ms: number | undefined | null): string | null {
  // 0 means "not measured" (old backend, or compilation failed).
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
}

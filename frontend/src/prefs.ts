// Small, defensive wrappers around localStorage. Every access is wrapped in
// try/catch because storage can be unavailable (private mode, blocked site
// data, quota exceeded) and the UI must keep working without it.

const PREFIX = "algorithm-desk:";

export function readPref<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writePref<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable — ignore */
  }
}

export function removePref(key: string): void {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* storage unavailable — ignore */
  }
}

// --- New problem dialog defaults ---

export interface NewProblemPrefs {
  languageId?: string;
  runtimeId?: string;
  useStarter?: boolean;
  executionMode?: "stdin" | "tests";
}

const NEW_PROBLEM_KEY = "new-problem-prefs";

export function readNewProblemPrefs(): NewProblemPrefs {
  const value = readPref<NewProblemPrefs | null>(NEW_PROBLEM_KEY, null);
  return value && typeof value === "object" ? value : {};
}

export function writeNewProblemPrefs(prefs: NewProblemPrefs): void {
  writePref(NEW_PROBLEM_KEY, prefs);
}

// --- Practice timer ---

export function readTimerElapsed(problemKey: string): number {
  const value = readPref<unknown>(`timer:${problemKey}`, 0);
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function writeTimerElapsed(problemKey: string, elapsedMs: number): void {
  if (elapsedMs <= 0) removePref(`timer:${problemKey}`);
  else writePref(`timer:${problemKey}`, Math.round(elapsedMs));
}

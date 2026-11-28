const API_BASE = "/api";

export type LanguageId = "csharp" | "python" | "java";
export type ExecutionMode = "stdin" | "tests";
export type Difficulty = "easy" | "medium" | "hard";
export type ProblemStatus = "unsolved" | "attempted" | "solved";

export interface Snapshot {
  id: string;
  label: string;
  code: string;
  createdAt: string;
}

/** Same rule the server enforces for collection and problem names. */
export const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

/**
 * Converts a display name into the identifier the server will store:
 * whitespace runs become "-", other invalid characters are dropped, leading "-"/"_" are trimmed,
 * and the result is capped at 100 characters. Returns "" when nothing usable remains.
 */
export function toIdentifier(display: string): string {
  return display
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+/, "")
    .slice(0, 100);
}

export interface RuntimeOption {
  id: string;
  label: string;
  available: boolean;
  isDefault?: boolean;
}

export interface LanguageCapability {
  id: LanguageId;
  label: string;
  monacoLanguage: string;
  extension: string;
  available: boolean;
  runtimes: RuntimeOption[];
}

interface LegacyRuntimeCapability {
  languageId: LanguageId;
  runtimeId: string;
  displayName: string;
  sourceFileName?: string;
}

export interface RuntimeLimits {
  defaultTimeLimitMs: number;
  maxTimeLimitMs: number;
  minTimeLimitMs?: number;
}

export const DEFAULT_RUNTIME_LIMITS: RuntimeLimits = {
  defaultTimeLimitMs: 10000,
  maxTimeLimitMs: 30000,
  minTimeLimitMs: 100,
};

export interface RuntimeCapabilities {
  languages: LanguageCapability[];
  limits?: RuntimeLimits;
}

export const LEGACY_CAPABILITIES: RuntimeCapabilities = {
  languages: [{
    id: "csharp",
    label: "C#",
    monacoLanguage: "csharp",
    extension: ".cs",
    available: true,
    runtimes: [{ id: "dotnet-8", label: ".NET 8", available: true, isDefault: true }],
  }],
};

async function errorMessage(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  if (!body) return `Request failed: ${res.status}`;
  try {
    const parsed = JSON.parse(body);
    return parsed.message || parsed.error || parsed.detail || body;
  } catch {
    return body;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(await errorMessage(res));
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export interface TestCase {
  input: string;
  expectedOutput: string;
}

export interface FileEntry {
  name: string;
  code: string;
  testCases: TestCase[];
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  languageId: LanguageId;
  runtimeId: string;
  sourceFileName: string;
  executionMode: ExecutionMode;
  scratchStdin: string;
  /** Markdown problem statement. */
  statement: string;
  difficulty: Difficulty | null;
  /** Lowercase, trimmed, max 10 tags of <= 30 chars (server-normalized). */
  tags: string[];
  status: ProblemStatus;
  /** Newest first; the server keeps at most 20. */
  snapshots: Snapshot[];
  /** Per-case / per-run limit; null = server default. */
  timeLimitMs: number | null;
}

export interface FileListItem {
  name: string;
  updatedAt: string;
  schemaVersion: number;
  languageId: LanguageId;
  runtimeId: string;
  sourceFileName: string;
  executionMode: ExecutionMode;
  scratchStdin: string;
  difficulty: Difficulty | null;
  tags: string[];
  status: ProblemStatus;
}

/** Problem-level fields; optional on save, omitted ones keep their stored value. */
type ProblemFields = "statement" | "difficulty" | "tags" | "status" | "snapshots" | "timeLimitMs";

export type SaveFilePayload =
  Pick<FileEntry, "schemaVersion" | "languageId" | "runtimeId" | "sourceFileName" | "executionMode" | "scratchStdin" | "code" | "testCases">
  & Partial<Pick<FileEntry, ProblemFields>>;

export interface CollectionExport {
  format: "algorithm-desk/collection";
  version: 1;
  name: string;
  exportedAt: string;
  problems: FileEntry[];
}

export interface SolutionFolder {
  name: string;
  files: FileListItem[];
  updatedAt: string;
}

export interface LintError {
  line: number;
  column: number;
  message: string;
  severity: "error" | "warning";
}

export interface TestCaseResult {
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
  /** Wall time of this case's run, excluding compile. */
  durationMs: number;
  timedOut: boolean;
  exitCode: number;
  stderr: string;
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  compileErrors: string;
  compileErrorsList: LintError[];
  testResults?: {
    passed: number;
    total: number;
    details: TestCaseResult[];
  };
  timedOut: boolean;
  /** Wall time of the run phase (sum of cases in tests mode); 0 when compilation failed. */
  durationMs: number;
  /** Limit the server actually applied (after clamping), when reported. */
  timeLimitMs?: number;
}

const DIFFICULTIES: readonly unknown[] = ["easy", "medium", "hard"];
const STATUSES: readonly unknown[] = ["unsolved", "attempted", "solved"];

type ListFields = "schemaVersion" | "languageId" | "runtimeId" | "sourceFileName" | "executionMode" | "scratchStdin" | "difficulty" | "tags" | "status";

function normalizeMetadata<T extends { name?: string }>(entry: T): T & Pick<FileEntry, ListFields> {
  const raw = entry as any;
  return {
    ...entry,
    schemaVersion: Number(raw.schemaVersion) || 1,
    languageId: (["csharp", "python", "java"].includes(raw.languageId) ? raw.languageId : "csharp") as LanguageId,
    runtimeId: raw.runtimeId || "dotnet-8",
    sourceFileName: raw.sourceFileName || "Main.cs",
    executionMode: raw.executionMode === "tests" ? "tests" : "stdin",
    scratchStdin: raw.scratchStdin || "",
    difficulty: DIFFICULTIES.includes(raw.difficulty) ? raw.difficulty : null,
    tags: Array.isArray(raw.tags) ? raw.tags.filter((tag: unknown): tag is string => typeof tag === "string") : [],
    status: STATUSES.includes(raw.status) ? raw.status : "unsolved",
  };
}

function normalizeEntry(entry: Partial<FileEntry>, fallbackName: string): FileEntry {
  const raw = entry as any;
  return {
    ...normalizeMetadata({ ...entry, name: entry.name || fallbackName }),
    name: entry.name || fallbackName,
    code: typeof raw.code === "string" ? raw.code : "",
    testCases: Array.isArray(raw.testCases) ? raw.testCases : [],
    createdAt: raw.createdAt || "",
    updatedAt: raw.updatedAt || "",
    statement: typeof raw.statement === "string" ? raw.statement : "",
    snapshots: Array.isArray(raw.snapshots) ? raw.snapshots : [],
    timeLimitMs: typeof raw.timeLimitMs === "number" ? raw.timeLimitMs : null,
  };
}

function normalizeExecutionResult(result: ExecutionResult): ExecutionResult {
  const raw = result as any;
  return {
    ...result,
    durationMs: typeof raw.durationMs === "number" ? raw.durationMs : 0,
    testResults: result.testResults
      ? {
          ...result.testResults,
          details: (result.testResults.details || []).map((detail: any) => ({
            ...detail,
            durationMs: typeof detail.durationMs === "number" ? detail.durationMs : 0,
            timedOut: Boolean(detail.timedOut),
            exitCode: typeof detail.exitCode === "number" ? detail.exitCode : 0,
            stderr: typeof detail.stderr === "string" ? detail.stderr : "",
          })),
        }
      : undefined,
  };
}

export async function getRuntimes(): Promise<RuntimeCapabilities> {
  const payload = await request<RuntimeCapabilities | LanguageCapability[] | LegacyRuntimeCapability[]>(`${API_BASE}/runtimes`);
  const capabilities = Array.isArray(payload)
    ? "languageId" in (payload[0] || {})
      ? {
          languages: (["csharp", "python", "java"] as LanguageId[]).flatMap((id) => {
            const runtimes = (payload as LegacyRuntimeCapability[]).filter((item) => item.languageId === id);
            if (!runtimes.length) return [];
            const defaults = {
              csharp: { label: "C#", monacoLanguage: "csharp", extension: ".cs" },
              python: { label: "Python", monacoLanguage: "python", extension: ".py" },
              java: { label: "Java", monacoLanguage: "java", extension: ".java" },
            }[id];
            return [{
              id,
              ...defaults,
              available: true,
              runtimes: runtimes.map((runtime, index) => ({
                id: runtime.runtimeId,
                label: runtime.displayName,
                available: true,
                isDefault: index === 0,
              })),
            }];
          }),
        }
      : { languages: payload as LanguageCapability[] }
    : payload;
  const resolved = capabilities?.languages?.length ? capabilities : LEGACY_CAPABILITIES;
  const limits = (capabilities as RuntimeCapabilities | undefined)?.limits;
  return {
    ...resolved,
    limits: {
      ...DEFAULT_RUNTIME_LIMITS,
      ...(limits && typeof limits.defaultTimeLimitMs === "number" ? limits : {}),
    },
  };
}

// --- Solution/Folder API ---

export async function listSolutions(): Promise<SolutionFolder[]> {
  const solutions = await request<SolutionFolder[]>(`${API_BASE}/solutions`);
  return solutions.map((solution) => ({
    ...solution,
    files: (solution.files || []).map(normalizeMetadata),
  }));
}

export async function createSolution(name: string): Promise<void> {
  await request<void>(`${API_BASE}/solutions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export async function deleteSolution(name: string): Promise<void> {
  await request<void>(`${API_BASE}/solutions/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function renameSolution(name: string, newName: string): Promise<void> {
  await request<void>(`${API_BASE}/solutions/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ newName }),
  });
}

export async function exportSolution(name: string): Promise<CollectionExport> {
  const data = await request<CollectionExport>(`${API_BASE}/solutions/${encodeURIComponent(name)}/export`);
  return { ...data, problems: (data.problems || []).map((problem) => normalizeEntry(problem, problem.name)) };
}

/** Imports a collection; on a name conflict the server picks `name-2`, `name-3`, ... Returns the name used. */
export async function importSolution(data: CollectionExport, name?: string): Promise<{ name: string }> {
  return request<{ name: string }>(`${API_BASE}/solutions/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(name ? { ...data, name } : data),
  });
}

// --- File API (within solutions) ---

export async function listFilesInSolution(solution: string): Promise<FileListItem[]> {
  const files = await request<FileListItem[]>(
    `${API_BASE}/solutions/${encodeURIComponent(solution)}/files`
  );
  return files.map(normalizeMetadata);
}

export async function getFile(solution: string, file: string): Promise<FileEntry> {
  const entry = await request<FileEntry>(
    `${API_BASE}/solutions/${encodeURIComponent(solution)}/files/${encodeURIComponent(file)}`
  );
  return normalizeEntry(entry, file);
}

export async function saveFile(
  solution: string,
  file: string,
  document: SaveFilePayload
): Promise<void> {
  await request<void>(
    `${API_BASE}/solutions/${encodeURIComponent(solution)}/files/${encodeURIComponent(file)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(document),
    }
  );
}

/** Renames a problem. Rejects with the server message on 409 (name taken) / 400 (invalid identifier). */
export async function renameFile(solution: string, file: string, newName: string): Promise<void> {
  await request<void>(
    `${API_BASE}/solutions/${encodeURIComponent(solution)}/files/${encodeURIComponent(file)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newName }),
    }
  );
}

export async function deleteFile(solution: string, file: string): Promise<void> {
  await request<void>(
    `${API_BASE}/solutions/${encodeURIComponent(solution)}/files/${encodeURIComponent(file)}`,
    {
      method: "DELETE",
    }
  );
}

// --- Execution API ---

export async function executeCode(
  payload: {
    languageId: LanguageId;
    runtimeId: string;
    executionMode: ExecutionMode;
    code: string;
    testCases?: TestCase[];
    stdin?: string;
    /** Per-case / per-run limit; the server clamps to [100, 30000] and defaults when omitted. */
    timeLimitMs?: number;
  }
): Promise<ExecutionResult> {
  const result = await request<ExecutionResult>(`${API_BASE}/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return normalizeExecutionResult(result);
}

export async function lintCode(
  languageId: LanguageId,
  runtimeId: string,
  code: string
): Promise<{ errors: LintError[]; stdout: string; stderr: string }> {
  return request<{ errors: LintError[]; stdout: string; stderr: string }>(
    `${API_BASE}/lint`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ languageId, runtimeId, code }),
    }
  );
}

// --- Settings API ---

export interface Settings {
  storagePath: string;
}

export async function getSettings(): Promise<Settings> {
  return request<Settings>(`${API_BASE}/settings`);
}

export async function updateSettings(storagePath: string): Promise<Settings> {
  return request<Settings>(`${API_BASE}/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ storagePath }),
  });
}

export async function migrateProjects(
  storagePath: string,
  mode: "new-only" | "all"
): Promise<{ success: boolean; moved: number }> {
  return request<{ success: boolean; moved: number }>(
    `${API_BASE}/settings/migrate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storagePath, mode }),
    }
  );
}

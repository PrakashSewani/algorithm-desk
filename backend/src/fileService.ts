import fs from "fs/promises";
import path from "path";
import { getStoragePath } from "./configService.js";
import { randomUUID } from "crypto";
import { ExecutionMode, getRuntime, LanguageId } from "./runtimes.js";
import { MAX_TIME_LIMIT_MS, MIN_TIME_LIMIT_MS } from "./limits.js";

export interface TestCase {
  input: string;
  expectedOutput: string;
}

export type Difficulty = "easy" | "medium" | "hard";
export type ProblemStatus = "unsolved" | "attempted" | "solved";

export interface Snapshot {
  id: string;
  label: string;
  code: string;
  createdAt: string;
}

export interface ProblemMetadata {
  schemaVersion: 2;
  name: string;
  languageId: LanguageId;
  runtimeId: string;
  sourceFileName: string;
  executionMode: ExecutionMode;
  scratchStdin: string;
  testCases: TestCase[];
  statement: string;
  difficulty: Difficulty | null;
  tags: string[];
  status: ProblemStatus;
  snapshots: Snapshot[];
  timeLimitMs: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileEntry extends ProblemMetadata {
  code: string;
  metadata: ProblemMetadata;
}

interface FileListItem {
  name: string;
  updatedAt: string;
  languageId: LanguageId;
  runtimeId: string;
  sourceFileName: string;
  executionMode: ExecutionMode;
  difficulty: Difficulty | null;
  tags: string[];
  status: ProblemStatus;
}

export type ExportedProblem = Omit<FileEntry, "metadata">;

export interface CollectionExport {
  format: "algorithm-desk/collection";
  version: 1;
  name: string;
  exportedAt: string;
  problems: ExportedProblem[];
}

interface SolutionFolder {
  name: string;
  files: FileListItem[];
  updatedAt: string;
}

/** Problem-level fields that are optional on save; omitted (undefined) fields keep their stored value. */
export interface ProblemFieldsInput {
  statement?: unknown;
  difficulty?: unknown;
  tags?: unknown;
  status?: unknown;
  snapshots?: unknown;
  timeLimitMs?: unknown;
}

export interface SaveFileInput extends ProblemFieldsInput {
  code: string;
  testCases?: TestCase[];
  languageId: LanguageId;
  runtimeId: string;
  sourceFileName: string;
  executionMode: ExecutionMode;
  scratchStdin?: string;
}

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const SOURCE_FILE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const SNAPSHOT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const MAX_SNAPSHOTS = 20;
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;
const MAX_SNAPSHOT_LABEL = 100;
const MAX_CODE_CHARS = 512 * 1024;
const MAX_STATEMENT_CHARS = 100 * 1024;
const MAX_STDIN_CHARS = 1024 * 1024;
const MAX_TEST_CASES = 200;
const MAX_TEST_FIELD_CHARS = 1024 * 1024;
const MAX_IMPORT_PROBLEMS = 500;
const DIFFICULTIES: readonly unknown[] = ["easy", "medium", "hard"];
const STATUSES: readonly unknown[] = ["unsolved", "attempted", "solved"];

/** Error carrying an HTTP status for the route layer. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function assertIdentifier(value: string, label: string): string {
  if (!IDENTIFIER.test(value)) throw new Error(`Invalid ${label}`);
  return value;
}

function assertSourceFileName(value: string): string {
  if (!SOURCE_FILE.test(value) || path.basename(value) !== value) {
    throw new Error("Invalid sourceFileName");
  }
  return value;
}

function containedPath(root: string, ...segments: string[]): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, ...segments);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error("Path escapes storage root");
  }
  return resolved;
}

function normalizeTestCases(value: unknown): TestCase[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      input: typeof item.input === "string" ? item.input : "",
      expectedOutput: typeof item.expectedOutput === "string" ? item.expectedOutput : "",
    }));
}

function normalizeMetadata(name: string, raw: any, fallbackTimestamp = ""): ProblemMetadata {
  const languageId: LanguageId = raw?.languageId === "python" || raw?.languageId === "java"
    ? raw.languageId
    : "csharp";
  const defaults = languageId === "python"
    ? { runtimeId: "python-3", sourceFileName: "main.py" }
    : languageId === "java"
      ? { runtimeId: "java-21", sourceFileName: "Main.java" }
      : { runtimeId: "dotnet-8", sourceFileName: "Main.cs" };
  const runtimeId = typeof raw?.runtimeId === "string" ? raw.runtimeId : defaults.runtimeId;
  getRuntime(languageId, runtimeId);
  const sourceFileName = assertSourceFileName(
    typeof raw?.sourceFileName === "string" ? raw.sourceFileName : defaults.sourceFileName
  );
  const now = fallbackTimestamp || new Date().toISOString();

  return {
    schemaVersion: 2,
    name,
    languageId,
    runtimeId,
    sourceFileName,
    executionMode: raw?.executionMode === "tests" ? "tests" : "stdin",
    scratchStdin: typeof raw?.scratchStdin === "string" ? raw.scratchStdin : "",
    testCases: normalizeTestCases(raw?.testCases),
    ...normalizeProblemFields(raw, false),
    createdAt: typeof raw?.createdAt === "string" && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw?.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : now,
  };
}

type ProblemFields = Pick<ProblemMetadata, "statement" | "difficulty" | "tags" | "status" | "snapshots" | "timeLimitMs">;

function isoOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

export function clampTimeLimit(value: number): number {
  return Math.min(MAX_TIME_LIMIT_MS, Math.max(MIN_TIME_LIMIT_MS, Math.round(value)));
}

function normalizeTags(value: unknown, strict: boolean): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    if (strict) throw new Error("Invalid tags");
    return [];
  }
  const tags: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      if (strict) throw new Error("Invalid tags");
      continue;
    }
    const tag = item.trim().toLowerCase().replace(/\s+/g, " ").slice(0, MAX_TAG_LENGTH).trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function normalizeSnapshots(value: unknown, strict: boolean): Snapshot[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    if (strict) throw new Error("Invalid snapshots");
    return [];
  }
  const now = new Date().toISOString();
  const snapshots: Snapshot[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || typeof (item as any).code !== "string") {
      if (strict) throw new Error("Invalid snapshots");
      continue;
    }
    const raw = item as Record<string, unknown>;
    const code = raw.code as string;
    if (code.length > MAX_CODE_CHARS) {
      if (strict) throw new Error("Invalid snapshots: code too large");
      continue;
    }
    let id = typeof raw.id === "string" && SNAPSHOT_ID.test(raw.id) ? raw.id : randomUUID();
    if (seen.has(id)) id = randomUUID();
    seen.add(id);
    const label = typeof raw.label === "string" && raw.label.trim()
      ? raw.label.trim().slice(0, MAX_SNAPSHOT_LABEL)
      : "Snapshot";
    snapshots.push({ id, label, code, createdAt: isoOr(raw.createdAt, now) });
  }
  // Newest first, keep at most MAX_SNAPSHOTS; ties keep input order.
  return snapshots
    .map((snapshot, index) => ({ snapshot, index }))
    .sort((a, b) => Date.parse(b.snapshot.createdAt) - Date.parse(a.snapshot.createdAt) || a.index - b.index)
    .slice(0, MAX_SNAPSHOTS)
    .map(({ snapshot }) => snapshot);
}

/**
 * Normalizes the problem-level fields. strict=false (reading meta.json) silently falls back to
 * defaults; strict=true (save/import) rejects wrong types with an "Invalid ..." error (-> 400).
 */
function normalizeProblemFields(raw: any, strict: boolean): ProblemFields {
  const fail = (field: string): never => { throw new Error(`Invalid ${field}`); };

  let statement = "";
  if (typeof raw?.statement === "string") {
    if (strict && raw.statement.length > MAX_STATEMENT_CHARS) fail("statement: too large");
    statement = raw.statement.slice(0, MAX_STATEMENT_CHARS);
  } else if (strict && raw?.statement != null) fail("statement");

  let difficulty: Difficulty | null = null;
  if (DIFFICULTIES.includes(raw?.difficulty)) difficulty = raw.difficulty;
  else if (strict && raw?.difficulty != null && raw?.difficulty !== "") fail("difficulty");

  let status: ProblemStatus = "unsolved";
  if (STATUSES.includes(raw?.status)) status = raw.status;
  else if (strict && raw?.status != null) fail("status");

  let timeLimitMs: number | null = null;
  if (typeof raw?.timeLimitMs === "number" && Number.isFinite(raw.timeLimitMs)) {
    timeLimitMs = clampTimeLimit(raw.timeLimitMs);
  } else if (strict && raw?.timeLimitMs != null) fail("timeLimitMs");

  return {
    statement,
    difficulty,
    tags: normalizeTags(raw?.tags, strict),
    status,
    snapshots: normalizeSnapshots(raw?.snapshots, strict),
    timeLimitMs,
  };
}

function validateTestCasesStrict(value: unknown): TestCase[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > MAX_TEST_CASES) throw new Error("Invalid testCases");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Invalid testCases");
    const { input, expectedOutput } = item as Record<string, unknown>;
    if (typeof input !== "string" || typeof expectedOutput !== "string") throw new Error("Invalid testCases");
    if (input.length > MAX_TEST_FIELD_CHARS || expectedOutput.length > MAX_TEST_FIELD_CHARS) {
      throw new Error("Invalid testCases: too large");
    }
    return { input, expectedOutput };
  });
}

async function readMetadata(problemDir: string, name: string): Promise<ProblemMetadata> {
  const metaPath = containedPath(problemDir, "meta.json");
  let raw: any = {};
  let timestamp = "";
  try {
    raw = JSON.parse(await fs.readFile(metaPath, "utf-8"));
  } catch {
    try { timestamp = (await fs.stat(problemDir)).mtime.toISOString(); } catch {}
  }
  const metadata = normalizeMetadata(name, raw, timestamp);
  if (raw?.schemaVersion !== 2 || JSON.stringify(raw) !== JSON.stringify(metadata)) {
    await fs.writeFile(metaPath, JSON.stringify(metadata, null, 2), "utf-8");
  }
  return metadata;
}

export async function ensureDir(dir?: string): Promise<void> {
  const target = dir || (await getStoragePath());
  await fs.mkdir(target, { recursive: true });
}

export async function listSolutions(): Promise<SolutionFolder[]> {
  const filesDir = await getStoragePath();
  await ensureDir(filesDir);
  const entries = await fs.readdir(filesDir, { withFileTypes: true });
  const solutions: SolutionFolder[] = [];

  for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith("."))) {
    if (!IDENTIFIER.test(entry.name)) continue;
    const files = await listFilesInSolution(entry.name);
    let updatedAt = files[0]?.updatedAt || "";
    if (!updatedAt) {
      try { updatedAt = (await fs.stat(containedPath(filesDir, entry.name))).mtime.toISOString(); } catch {}
    }
    solutions.push({ name: entry.name, files, updatedAt });
  }

  return solutions.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

export async function createSolution(name: string): Promise<void> {
  const cleanName = assertIdentifier(name.trim(), "solution name");
  const filesDir = await getStoragePath();
  await ensureDir(filesDir);
  const solutionPath = containedPath(filesDir, cleanName);
  await fs.mkdir(solutionPath, { recursive: false });
  await fs.writeFile(containedPath(solutionPath, `${cleanName}.sln`), generateSlnFile(cleanName, []), "utf-8");
}

export async function deleteSolution(name: string): Promise<void> {
  const filesDir = await getStoragePath();
  await fs.rm(containedPath(filesDir, assertIdentifier(name, "solution name")), { recursive: true, force: true });
}

export async function renameSolution(oldName: string, newName: string): Promise<void> {
  const filesDir = await getStoragePath();
  const oldSafeName = assertIdentifier(oldName, "solution name");
  const cleanName = assertIdentifier(newName.trim(), "solution name");
  const oldPath = containedPath(filesDir, oldSafeName);
  const newPath = containedPath(filesDir, cleanName);
  if (!(await pathExists(oldPath))) throw new HttpError(404, "Collection not found");
  if (oldSafeName === cleanName) return;
  if (!isCaseOnlyRename(oldSafeName, cleanName) && (await pathExists(newPath))) {
    throw new HttpError(409, "A collection with that name already exists");
  }
  await fs.rename(oldPath, newPath);
  try {
    await fs.rename(
      containedPath(newPath, `${oldSafeName}.sln`),
      containedPath(newPath, `${cleanName}.sln`)
    );
  } catch {}
  await updateSlnFile(cleanName);
}

export async function listFilesInSolution(solutionName: string): Promise<FileListItem[]> {
  const filesDir = await getStoragePath();
  const solutionPath = containedPath(filesDir, assertIdentifier(solutionName, "solution name"));
  try {
    const entries = await fs.readdir(solutionPath, { withFileTypes: true });
    const results: FileListItem[] = [];
    for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith("."))) {
      if (!IDENTIFIER.test(entry.name)) continue;
      const metadata = await readMetadata(containedPath(solutionPath, entry.name), entry.name);
      results.push({
        name: entry.name,
        updatedAt: metadata.updatedAt,
        languageId: metadata.languageId,
        runtimeId: metadata.runtimeId,
        sourceFileName: metadata.sourceFileName,
        executionMode: metadata.executionMode,
        difficulty: metadata.difficulty,
        tags: metadata.tags,
        status: metadata.status,
      });
    }
    return results.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (error: any) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export async function getFile(solutionName: string, fileName: string): Promise<FileEntry | null> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  const file = assertIdentifier(fileName, "file name");
  const problemDir = containedPath(filesDir, solution, file);
  try {
    const metadata = await readMetadata(problemDir, file);
    const code = await fs.readFile(containedPath(problemDir, metadata.sourceFileName), "utf-8");
    return { ...metadata, code, metadata };
  } catch (error: any) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function saveFile(
  solutionName: string,
  fileName: string,
  input: SaveFileInput
): Promise<ProblemMetadata> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  const file = assertIdentifier(fileName, "file name");
  const runtime = getRuntime(input.languageId, input.runtimeId);
  const sourceFileName = assertSourceFileName(input.sourceFileName);
  if (sourceFileName !== runtime.sourceFileName) {
    throw new Error(`sourceFileName must be ${runtime.sourceFileName} for ${runtime.runtimeId}`);
  }
  if (typeof input.code !== "string" || input.code.length > MAX_CODE_CHARS) throw new Error("Invalid code");
  const scratchStdin = input.scratchStdin ?? "";
  if (typeof scratchStdin !== "string" || scratchStdin.length > MAX_STDIN_CHARS) throw new Error("Invalid scratchStdin");
  const testCases = validateTestCasesStrict(input.testCases);
  const solutionPath = containedPath(filesDir, solution);
  const problemDir = containedPath(solutionPath, file);

  let existing: ProblemMetadata | null = null;
  try {
    if (await pathExists(problemDir)) existing = await readMetadata(problemDir, file);
  } catch {}

  // Fields the client omitted keep their stored value, so older clients don't wipe them.
  const problemKeys = ["statement", "difficulty", "tags", "status", "snapshots", "timeLimitMs"] as const;
  const merged: Record<string, unknown> = {};
  for (const key of problemKeys) merged[key] = input[key] !== undefined ? input[key] : existing?.[key];
  const fields = normalizeProblemFields(merged, true);

  const now = new Date().toISOString();
  const metadata: ProblemMetadata = {
    schemaVersion: 2,
    name: file,
    languageId: input.languageId,
    runtimeId: input.runtimeId,
    sourceFileName,
    executionMode: input.executionMode,
    scratchStdin,
    testCases,
    ...fields,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };

  await fs.mkdir(problemDir, { recursive: true });
  await writeProblemFiles(problemDir, metadata, input.code, existing);
  await updateSlnFile(solution);
  return metadata;
}

async function writeProblemFiles(
  problemDir: string,
  metadata: ProblemMetadata,
  code: string,
  existing: ProblemMetadata | null
): Promise<void> {
  const file = metadata.name;
  await fs.writeFile(containedPath(problemDir, metadata.sourceFileName), code, "utf-8");
  if (existing && existing.sourceFileName !== metadata.sourceFileName) {
    await fs.rm(containedPath(problemDir, existing.sourceFileName), { force: true });
  }
  if (metadata.languageId === "csharp") {
    await fs.writeFile(containedPath(problemDir, `${file}.csproj`), csharpProjectFile(), "utf-8");
  } else {
    await fs.rm(containedPath(problemDir, `${file}.csproj`), { force: true });
  }
  await fs.writeFile(containedPath(problemDir, "meta.json"), JSON.stringify(metadata, null, 2), "utf-8");
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch (error: any) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

/** True when the rename only changes letter case (same entry on case-insensitive file systems). */
function isCaseOnlyRename(oldName: string, newName: string): boolean {
  return oldName !== newName && oldName.toLowerCase() === newName.toLowerCase();
}

export async function renameFile(solutionName: string, fileName: string, newName: unknown): Promise<void> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  const oldFile = assertIdentifier(fileName, "file name");
  if (typeof newName !== "string") throw new Error("Invalid file name");
  const newFile = assertIdentifier(newName.trim(), "file name");
  const solutionPath = containedPath(filesDir, solution);
  const oldDir = containedPath(solutionPath, oldFile);
  const newDir = containedPath(solutionPath, newFile);

  if (!(await pathExists(oldDir))) throw new HttpError(404, "Problem not found");
  if (oldFile === newFile) return;
  if (!isCaseOnlyRename(oldFile, newFile) && (await pathExists(newDir))) {
    throw new HttpError(409, "A problem with that name already exists");
  }

  const existing = await readMetadata(oldDir, oldFile);
  await fs.rename(oldDir, newDir);
  const metadata: ProblemMetadata = { ...existing, name: newFile, updatedAt: new Date().toISOString() };
  await fs.writeFile(containedPath(newDir, "meta.json"), JSON.stringify(metadata, null, 2), "utf-8");
  await fs.rm(containedPath(newDir, `${oldFile}.csproj`), { force: true });
  if (metadata.languageId === "csharp") {
    await fs.writeFile(containedPath(newDir, `${newFile}.csproj`), csharpProjectFile(), "utf-8");
  }
  await updateSlnFile(solution);
}

export async function exportSolution(solutionName: string): Promise<CollectionExport> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  if (!(await pathExists(containedPath(filesDir, solution)))) throw new HttpError(404, "Collection not found");
  const problems: ExportedProblem[] = [];
  for (const item of await listFilesInSolution(solution)) {
    const entry = await getFile(solution, item.name);
    if (!entry) continue;
    const { metadata: _metadata, ...problem } = entry;
    problems.push(problem);
  }
  return {
    format: "algorithm-desk/collection",
    version: 1,
    name: solution,
    exportedAt: new Date().toISOString(),
    problems,
  };
}

interface ValidatedImportProblem {
  metadata: ProblemMetadata;
  code: string;
}

function validateImportProblem(raw: unknown, index: number): ValidatedImportProblem {
  const label = `problem #${index + 1}`;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`Invalid ${label}`);
  const item = raw as Record<string, unknown>;
  if (typeof item.name !== "string") throw new Error(`Invalid ${label}: name`);
  const name = assertIdentifier(item.name, `${label} name`);
  let runtime;
  try {
    runtime = getRuntime(item.languageId, item.runtimeId);
  } catch {
    throw new Error(`Unsupported languageId/runtimeId in ${label}`);
  }
  if (item.sourceFileName !== undefined && item.sourceFileName !== runtime.sourceFileName) {
    throw new Error(`Invalid ${label}: sourceFileName must be ${runtime.sourceFileName}`);
  }
  if (typeof item.code !== "string" || item.code.length > MAX_CODE_CHARS) throw new Error(`Invalid ${label}: code`);
  const scratchStdin = item.scratchStdin ?? "";
  if (typeof scratchStdin !== "string" || scratchStdin.length > MAX_STDIN_CHARS) {
    throw new Error(`Invalid ${label}: scratchStdin`);
  }
  if (item.executionMode !== undefined && item.executionMode !== "stdin" && item.executionMode !== "tests") {
    throw new Error(`Invalid ${label}: executionMode`);
  }
  let fields: ProblemFields;
  let testCases: TestCase[];
  try {
    testCases = validateTestCasesStrict(item.testCases);
    fields = normalizeProblemFields(item, true);
  } catch (error: any) {
    throw new Error(`${error.message} in ${label}`);
  }
  const now = new Date().toISOString();
  const createdAt = isoOr(item.createdAt, now);
  return {
    code: item.code,
    metadata: {
      schemaVersion: 2,
      name,
      languageId: runtime.languageId,
      runtimeId: runtime.runtimeId,
      sourceFileName: runtime.sourceFileName,
      executionMode: item.executionMode === "tests" ? "tests" : "stdin",
      scratchStdin,
      testCases,
      ...fields,
      createdAt,
      updatedAt: isoOr(item.updatedAt, createdAt),
    },
  };
}

/** Builds `${base}-${n}` that still satisfies the identifier length limit. */
function suffixedName(base: string, n: number): string {
  const suffix = `-${n}`;
  return `${base.slice(0, 100 - suffix.length)}${suffix}`;
}

export async function importSolution(payload: unknown, nameOverride?: unknown): Promise<{ name: string }> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid import payload");
  const data = payload as Record<string, unknown>;
  if (data.format !== "algorithm-desk/collection") throw new Error("Invalid import format");
  if (data.version !== 1) throw new Error("Unsupported import version");
  if (!Array.isArray(data.problems)) throw new Error("Invalid import payload: problems");
  if (data.problems.length > MAX_IMPORT_PROBLEMS) {
    throw new Error(`Invalid import payload: at most ${MAX_IMPORT_PROBLEMS} problems`);
  }
  const requestedName = nameOverride !== undefined && nameOverride !== null && nameOverride !== ""
    ? nameOverride
    : data.name;
  if (typeof requestedName !== "string") throw new Error("Invalid collection name");
  const baseName = assertIdentifier(requestedName.trim(), "collection name");

  // Validate everything before touching the file system.
  const problems = data.problems.map((problem, index) => validateImportProblem(problem, index));
  const seen = new Set<string>();
  for (const { metadata } of problems) {
    const key = metadata.name.toLowerCase();
    if (seen.has(key)) throw new Error(`Invalid import payload: duplicate problem name ${metadata.name}`);
    seen.add(key);
  }

  const filesDir = await getStoragePath();
  await ensureDir(filesDir);
  let name = baseName;
  let solutionPath = "";
  for (let n = 1; n <= 1000; n++) {
    name = n === 1 ? baseName : suffixedName(baseName, n);
    solutionPath = containedPath(filesDir, assertIdentifier(name, "collection name"));
    try {
      await fs.mkdir(solutionPath, { recursive: false });
      break;
    } catch (error: any) {
      if (error.code !== "EEXIST") throw error;
      solutionPath = "";
    }
  }
  if (!solutionPath) throw new HttpError(409, "Could not find a free collection name");

  try {
    for (const { metadata, code } of problems) {
      const problemDir = containedPath(solutionPath, metadata.name);
      await fs.mkdir(problemDir, { recursive: false });
      await writeProblemFiles(problemDir, metadata, code, null);
    }
    await updateSlnFile(name);
  } catch (error) {
    await fs.rm(solutionPath, { recursive: true, force: true });
    throw error;
  }
  return { name };
}

export async function deleteFile(solutionName: string, fileName: string): Promise<void> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  const file = assertIdentifier(fileName, "file name");
  await fs.rm(containedPath(filesDir, solution, file), { recursive: true, force: true });
  await updateSlnFile(solution);
}

export async function migrateFlatFiles(): Promise<void> {
  const filesDir = await getStoragePath();
  await ensureDir(filesDir);
  const entries = await fs.readdir(filesDir, { withFileTypes: true });
  const dirs = entries.filter((entry) => entry.isDirectory() && IDENTIFIER.test(entry.name));
  const legacyDirs: string[] = [];
  for (const dir of dirs) {
    try {
      await fs.access(containedPath(filesDir, dir.name, "Main.cs"));
      legacyDirs.push(dir.name);
    } catch {}
  }

  if (legacyDirs.length) {
    const defaultPath = containedPath(filesDir, "Default");
    await fs.mkdir(defaultPath, { recursive: true });
    for (const name of legacyDirs) {
      await fs.rename(containedPath(filesDir, name), containedPath(defaultPath, name));
    }
    await fs.writeFile(containedPath(defaultPath, "Default.sln"), generateSlnFile("Default", []), "utf-8");
  }

  await listSolutions();
}

export async function migrateProjects(
  targetPath: string,
  mode: "new-only" | "all"
): Promise<{ moved: number }> {
  const oldPath = path.resolve(await getStoragePath());
  const newPath = path.resolve(targetPath);
  if (oldPath === newPath) return { moved: 0 };
  await ensureDir(newPath);
  if (mode === "new-only") return { moved: 0 };

  let moved = 0;
  try {
    const entries = await fs.readdir(oldPath, { withFileTypes: true });
    for (const entry of entries.filter((item) => item.isDirectory() && IDENTIFIER.test(item.name))) {
      const source = containedPath(oldPath, entry.name);
      const destination = containedPath(newPath, entry.name);
      try {
        await fs.access(destination);
        continue;
      } catch {}
      await fs.rename(source, destination);
      moved++;
    }
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }
  return { moved };
}

function csharpProjectFile(): string {
  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
  </PropertyGroup>
</Project>
`;
}

function generateGuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    return (character === "x" ? random : (random & 3) | 8).toString(16);
  });
}

function generateSlnFile(solutionName: string, projectNames: string[]): string {
  const lines = [
    "",
    "Microsoft Visual Studio Solution File, Format Version 12.00",
    "# Visual Studio Version 17",
    "VisualStudioVersion = 17.0.31903.59",
    "MinimumVisualStudioVersion = 10.0.40219.1",
  ];
  const projectGuids: string[] = [];
  for (const projectName of projectNames) {
    const guid = generateGuid();
    projectGuids.push(guid);
    lines.push(`Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "${projectName}", "${projectName}\\${projectName}.csproj", "{${guid}}"`);
    lines.push("EndProject");
  }
  lines.push("Global", "\tGlobalSection(SolutionConfigurationPlatforms) = preSolution", "\t\tDebug|Any CPU = Debug|Any CPU", "\t\tRelease|Any CPU = Release|Any CPU", "\tEndGlobalSection", "\tGlobalSection(ProjectConfigurationPlatforms) = postSolution");
  for (const guid of projectGuids) {
    lines.push(`\t\t{${guid}}.Debug|Any CPU.ActiveCfg = Debug|Any CPU`);
    lines.push(`\t\t{${guid}}.Debug|Any CPU.Build.0 = Debug|Any CPU`);
    lines.push(`\t\t{${guid}}.Release|Any CPU.ActiveCfg = Release|Any CPU`);
    lines.push(`\t\t{${guid}}.Release|Any CPU.Build.0 = Release|Any CPU`);
  }
  lines.push("\tEndGlobalSection", "EndGlobal", "");
  return lines.join("\r\n");
}

async function updateSlnFile(solutionName: string): Promise<void> {
  const filesDir = await getStoragePath();
  const solution = assertIdentifier(solutionName, "solution name");
  const solutionPath = containedPath(filesDir, solution);
  try {
    const files = await listFilesInSolution(solution);
    const csharpProjects = files.filter((file) => file.languageId === "csharp").map((file) => file.name);
    await fs.writeFile(
      containedPath(solutionPath, `${solution}.sln`),
      generateSlnFile(solution, csharpProjects),
      "utf-8"
    );
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }
}

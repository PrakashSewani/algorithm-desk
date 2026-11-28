import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { FileExplorer } from "./components/FileExplorer";
import { Editor } from "./components/Editor";
import { OutputPanel } from "./components/OutputPanel";
import { TestCasePanel } from "./components/TestCasePanel";
import { Header } from "./components/Header";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette } from "./components/CommandPalette";
import { ConfirmDeleteModal, NewSolutionModal, NewProblemModal, RenameModal } from "./components/Modals";
import type { NewProblemValues } from "./components/Modals";
import { SettingsModal } from "./components/SettingsModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { ProblemStatement } from "./components/ProblemStatement";
import { ProblemMetaBar } from "./components/ProblemMetaBar";
import type { ProblemMeta } from "./components/ProblemMetaBar";
import { SnapshotsMenu } from "./components/SnapshotsMenu";
import { PracticeTimer } from "./components/PracticeTimer";
import { downloadCollection, pickCollectionFile } from "./collectionFiles";
import { readPref, readTimerElapsed, writePref, writeTimerElapsed } from "./prefs";
import {
  Box,
  Button,
  Flex,
  HStack,
  IconButton,
  Text,
  Kbd,
} from "@chakra-ui/react";
import { BookOpenText, FolderOpen, FolderPlus, Plus, SlidersHorizontal, X } from "lucide-react";
import * as api from "./api";
import type {
  TestCase,
  LintError,
  SolutionFolder,
  LanguageId,
  ExecutionMode,
  RuntimeCapabilities,
  FileEntry,
  Difficulty,
  ProblemStatus,
  Snapshot,
  CollectionExport,
} from "./api";
import { sourceFileName, starterTemplate } from "./languages";
import {
  caseKey,
  caseStatuses,
  formatDuration,
  isRunnableCase,
  staleReason as computeStaleReason,
  summarizeCases,
} from "./hooks/runResults";
import type { CaseDetail, CaseResultMap, RunKind, RunOutput, RunRecord } from "./hooks/runResults";
import { useWorkspaceShortcuts } from "./hooks/useWorkspaceShortcuts";

const ERRORS_STORAGE_PREFIX = "compiler-diagnostics:";
type DocumentPayload = Pick<
  FileEntry,
  | "schemaVersion"
  | "languageId"
  | "runtimeId"
  | "sourceFileName"
  | "executionMode"
  | "scratchStdin"
  | "code"
  | "testCases"
  | "statement"
  | "difficulty"
  | "tags"
  | "status"
  | "snapshots"
  | "timeLimitMs"
>;
/** Problem metadata that C's components (statement, meta bar, snapshots) edit. */
export type ProblemMetaPatch = Partial<Pick<DocumentPayload, "statement" | "difficulty" | "tags" | "status" | "snapshots" | "timeLimitMs">>;

const STATUS_BADGE: Record<ProblemStatus, { label: string; color: string } | null> = {
  unsolved: null,
  attempted: { label: "Attempted", color: "accent.yellow" },
  solved: { label: "Solved", color: "accent.green" },
};

function loadPersistedErrors(fileKey: string): LintError[] {
  try {
    const raw = localStorage.getItem(ERRORS_STORAGE_PREFIX + fileKey);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

function persistErrors(fileKey: string, errors: LintError[]) {
  try {
    localStorage.setItem(ERRORS_STORAGE_PREFIX + fileKey, JSON.stringify(errors));
  } catch {}
}

function clearPersistedErrors(fileKey: string) {
  try {
    localStorage.removeItem(ERRORS_STORAGE_PREFIX + fileKey);
  } catch {}
}

function clearPersistedErrorsForSolution(solution: string) {
  try {
    const prefix = ERRORS_STORAGE_PREFIX + solution + "/";
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) keysToRemove.push(key);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

function moveStorageKeys(fromPrefix: string, toPrefix: string, exact = false) {
  try {
    const moves: [string, string][] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (exact ? key === fromPrefix : key.startsWith(fromPrefix)) {
        moves.push([key, toPrefix + key.slice(fromPrefix.length)]);
      }
    }
    for (const [from, to] of moves) {
      const value = localStorage.getItem(from);
      if (value !== null) localStorage.setItem(to, value);
      localStorage.removeItem(from);
    }
  } catch {}
}

/** Moves the practice timer's stored elapsed time when a problem key changes. */
function moveTimer(fromKey: string, toKey: string) {
  try {
    const elapsed = readTimerElapsed(fromKey);
    if (elapsed > 0) writeTimerElapsed(toKey, elapsed);
  } catch {}
}

function newSnapshotId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const SHOW_META_PREF = "algorithm-desk:show-problem-details";
const LAST_FILE_PREF = "algorithm-desk:last-open-problem";
const DIFFICULTY_COLOR: Record<Difficulty, string> = {
  easy: "accent.green",
  medium: "accent.yellow",
  hard: "accent.red",
};

export default function App() {
  const [solutions, setSolutions] = useState<SolutionFolder[]>([]);
  const [currentSolution, setCurrentSolution] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [code, setCode] = useState<string>("");
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [languageId, setLanguageId] = useState<LanguageId>("csharp");
  const [runtimeId, setRuntimeId] = useState("dotnet-8");
  const [sourceName, setSourceName] = useState("Main.cs");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("stdin");
  const [scratchStdin, setScratchStdin] = useState("");
  const [statement, setStatement] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [status, setStatus] = useState<ProblemStatus>("unsolved");
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [timeLimitMs, setTimeLimitMs] = useState<number | null>(null);
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities>(api.LEGACY_CAPABILITIES);
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isNarrow, setIsNarrow] = useState(false);
  const [output, setOutput] = useState<RunOutput | null>(null);
  const [lastRun, setLastRun] = useState<RunRecord | null>(null);
  const [caseResults, setCaseResults] = useState<CaseResultMap>({});
  const [codeVersion, setCodeVersion] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [runningKind, setRunningKind] = useState<RunKind | null>(null);
  const [runningCaseIndex, setRunningCaseIndex] = useState<number | null>(null);
  const [selectedCaseIndex, setSelectedCaseIndex] = useState(0);
  const [savedRunCase, setSavedRunCase] = useState<{ runId: number; caseNumber: number } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [openingFileKey, setOpeningFileKey] = useState<string | null>(null);
  const [openFileError, setOpenFileError] = useState("");
  const [executionErrors, setExecutionErrors] = useState<LintError[]>([]);
  const [lintErrors, setLintErrors] = useState<LintError[]>([]);
  const [showTestCases, setShowTestCases] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showOutput, setShowOutput] = useState(true);
  const [newSolutionModalOpen, setNewSolutionModalOpen] = useState(false);
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [newFileTargetSolution, setNewFileTargetSolution] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [showStatement, setShowStatement] = useState(false);
  const [showMeta, setShowMeta] = useState<boolean>(() => readPref(SHOW_META_PREF, false));
  const [autoExpandCollection, setAutoExpandCollection] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<
    | { kind: "collection"; name: string }
    | { kind: "problem"; solution: string; name: string }
    | null
  >(null);
  const [actionError, setActionError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "collection"; name: string }
    | { kind: "problem"; solution: string; name: string }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const pendingSaveCount = useRef(0);
  const pendingSave = useRef<{ solution: string; file: string; document: DocumentPayload } | null>(null);
  const openRequestId = useRef(0);
  const lintRequestId = useRef(0);
  const runRequestId = useRef(0);
  const editRevision = useRef(0);
  const runningRef = useRef(false);
  const diagnosticNavigator = useRef<((line: number, column?: number) => void) | null>(null);

  const currentFileKey = currentSolution && currentFile ? `${currentSolution}/${currentFile}` : null;
  const currentFileKeyRef = useRef(currentFileKey);
  currentFileKeyRef.current = currentFileKey;
  // Latest code/version, updated synchronously on edit so a run fired right after typing
  // (before React re-renders) never executes stale code.
  const codeRef = useRef(code);
  codeRef.current = code;
  const codeVersionRef = useRef(codeVersion);
  codeVersionRef.current = codeVersion;
  const statusRef = useRef(status);
  statusRef.current = status;
  const hasDocument = Boolean(currentFileKey);
  const hasCollections = solutions.length > 0;
  const language = capabilities.languages.find((item) => item.id === languageId) || api.LEGACY_CAPABILITIES.languages[0];
  const runtime = language.runtimes.find((item) => item.id === runtimeId) || language.runtimes[0];

  const errors = useMemo(
    () => (executionErrors.length > 0 ? executionErrors : lintErrors),
    [executionErrors, lintErrors]
  );

  const documentPayload = useCallback((nextCode = code, nextTestCases = testCases, overrides: Partial<DocumentPayload> = {}): DocumentPayload => ({
    schemaVersion: 2,
    languageId,
    runtimeId,
    sourceFileName: sourceName,
    executionMode,
    scratchStdin,
    code: nextCode,
    testCases: nextTestCases,
    statement,
    difficulty,
    tags,
    status,
    snapshots,
    timeLimitMs,
    ...overrides,
  }), [code, difficulty, executionMode, languageId, runtimeId, scratchStdin, snapshots, sourceName, statement, status, tags, testCases, timeLimitMs]);

  /** Latest full document, for saves that happen after an await (e.g. status after a run). */
  const latestDocument = useRef<DocumentPayload>(documentPayload());
  latestDocument.current = documentPayload();

  // ---- Derived run/test state ----
  const statuses = useMemo(() => caseStatuses(testCases, caseResults, codeVersion), [caseResults, codeVersion, testCases]);
  const caseDetails = useMemo(() => testCases.map((testCase) => caseResults[caseKey(testCase)]?.detail), [caseResults, testCases]);
  const caseSummary = useMemo(() => summarizeCases(testCases, statuses), [statuses, testCases]);
  const runnableCaseCount = useMemo(() => testCases.filter(isRunnableCase).length, [testCases]);
  const staleReason = useMemo(
    () => computeStaleReason(lastRun, codeVersion, scratchStdin, testCases),
    [codeVersion, lastRun, scratchStdin, testCases]
  );
  const canSaveRunAsCase = Boolean(
    lastRun?.kind === "custom"
      && output
      && !isRunning
      && !staleReason
      && output.exitCode === 0
      && !output.compileErrors
      && !output.timedOut
      && savedRunCase?.runId !== lastRun.id
  );

  const refreshSolutions = useCallback(async () => {
    try {
      const list = await api.listSolutions();
      setSolutions(list);
      setLoadError("");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load collections.");
    }
  }, []);

  const saveDocument = useCallback(
    (solution: string, file: string, document: DocumentPayload) => {
      pendingSaveCount.current += 1;
      setIsSaving(true);

      const save = saveChain.current
        .catch(() => undefined)
        .then(() => api.saveFile(solution, file, document));

      saveChain.current = save.catch(() => undefined);

      return save.then(() => setSaveError(""), (error) => {
        setSaveError(error instanceof Error ? error.message : "Save failed.");
        throw error;
      }).finally(() => {
        pendingSaveCount.current -= 1;
        if (pendingSaveCount.current === 0) setIsSaving(false);
      });
    },
    []
  );

  const scheduleSave = useCallback((solution: string, file: string, document: DocumentPayload, delay: number) => {
    const revision = ++editRevision.current;
    setIsDirty(true);
    pendingSave.current = { solution, file, document };
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const next = pendingSave.current;
      pendingSave.current = null;
      if (!next) return;
      void saveDocument(next.solution, next.file, next.document)
        .then(() => {
          if (revision === editRevision.current) setIsDirty(false);
          return refreshSolutions();
        })
        .catch((error) => console.error("Autosave failed:", error));
    }, delay);
  }, [refreshSolutions, saveDocument]);

  const flushPendingSave = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const next = pendingSave.current;
    pendingSave.current = null;
    if (!next) return;
    await saveDocument(next.solution, next.file, next.document);
    setIsDirty(false);
  }, [saveDocument]);

  /** Clears every run result (used when switching or closing a problem). */
  const resetRunState = useCallback(() => {
    setOutput(null);
    setLastRun(null);
    setCaseResults({});
    setSavedRunCase(null);
    setSelectedCaseIndex(0);
    setExecutionErrors([]);
  }, []);

  /** Resets the editor document to the empty "no problem open" state. */
  const resetDocumentState = useCallback(() => {
    setIsDirty(false);
    editRevision.current += 1;
    setCode("");
    setTestCases([]);
    resetRunState();
    setLintErrors([]);
    setLanguageId("csharp");
    setRuntimeId("dotnet-8");
    setSourceName("Main.cs");
    setExecutionMode("stdin");
    setScratchStdin("");
    setStatement("");
    setDifficulty(null);
    setTags([]);
    setStatus("unsolved");
    setSnapshots([]);
    setTimeLimitMs(null);
    setShowStatement(false);
  }, [resetRunState]);

  useEffect(() => {
    refreshSolutions();
    api.getRuntimes()
      .then(setCapabilities)
      .catch(() => setCapabilities(api.LEGACY_CAPABILITIES))
      .finally(() => setCapabilitiesLoading(false));
  }, [refreshSolutions]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setIsNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const openFile = useCallback(async (solution: string, file: string) => {
    const fileKey = `${solution}/${file}`;
    const requestId = ++openRequestId.current;
    setOpeningFileKey(fileKey);
    setOpenFileError("");

    try {
      await flushPendingSave();
      const entry = await api.getFile(solution, file);
      if (requestId !== openRequestId.current) return;
      await flushPendingSave();
      if (requestId !== openRequestId.current) return;
      clearTimeout(lintTimer.current);
      lintRequestId.current += 1;
      setCurrentSolution(solution);
      setCurrentFile(file);
      writePref(LAST_FILE_PREF, { solution, file });
      setCode(entry.code);
      setTestCases(entry.testCases || []);
      setLanguageId(entry.languageId);
      setRuntimeId(entry.runtimeId);
      setSourceName(entry.sourceFileName);
      setExecutionMode(entry.executionMode);
      setScratchStdin(entry.scratchStdin);
      setStatement(entry.statement ?? "");
      setDifficulty(entry.difficulty ?? null);
      setTags(entry.tags ?? []);
      setStatus(entry.status ?? "unsolved");
      setSnapshots(entry.snapshots ?? []);
      setTimeLimitMs(entry.timeLimitMs ?? null);
      setShowStatement(!isNarrow && (entry.statement ?? "").trim() !== "");
      setSaveError("");
      setIsDirty(false);
      editRevision.current += 1;
      resetRunState();
      setExecutionErrors(loadPersistedErrors(fileKey));
      setLintErrors(loadPersistedErrors(fileKey));
      if (isNarrow) {
        setShowSidebar(false);
        setShowTestCases(false);
      }
    } catch (error) {
      if (requestId === openRequestId.current) {
        setOpenFileError(error instanceof Error ? error.message : "Could not open this problem.");
      }
    } finally {
      if (requestId === openRequestId.current) setOpeningFileKey(null);
    }
  }, [flushPendingSave, isNarrow, resetRunState]);

  // Reopen the problem that was open when the page was last closed (once, after the library loads).
  const restoredLastFile = useRef(false);
  useEffect(() => {
    if (restoredLastFile.current || solutions.length === 0) return;
    restoredLastFile.current = true;
    if (currentFile) return;
    const last = readPref<{ solution?: string; file?: string } | null>(LAST_FILE_PREF, null);
    if (!last?.solution || !last.file) return;
    const exists = solutions.some((s) => s.name === last.solution && s.files.some((f) => f.name === last.file));
    if (exists) void openFile(last.solution, last.file);
  }, [currentFile, openFile, solutions]);

  const createNewSolution = useCallback(async (name: string) => {
    if (!name?.trim()) return;
    await api.createSolution(name);
    await refreshSolutions();
    setAutoExpandCollection(name);
    setNewSolutionModalOpen(false);
  }, [refreshSolutions]);

  const createNewFile = useCallback(async (values: NewProblemValues) => {
    if (!values.name?.trim()) return;
    const targetSolution = newFileTargetSolution || currentSolution;
    if (!targetSolution) return;

    // values.name is already a server identifier (toIdentifier in the modal).
    const cleanName = values.name.trim();
    if (!cleanName) return;
    const displayName = values.displayName?.trim() || cleanName;
    const capability = capabilities.languages.find((item) => item.id === values.languageId);
    const fileName = sourceFileName(cleanName, values.languageId, capability);
    const template = values.useStarter ? starterTemplate(values.languageId, values.executionMode, fileName) : "";

    await api.saveFile(targetSolution, cleanName, {
      schemaVersion: 2,
      languageId: values.languageId,
      runtimeId: values.runtimeId,
      sourceFileName: fileName,
      executionMode: values.executionMode,
      scratchStdin: "",
      code: template,
      testCases: [],
      statement: `# ${displayName}
`,
      difficulty: values.difficulty ?? null,
      tags: values.tags ?? [],
      status: "unsolved",
      snapshots: [],
      timeLimitMs: null,
    });
    await refreshSolutions();
    setAutoExpandCollection(targetSolution);
    await openFile(targetSolution, cleanName);
    setNewFileModalOpen(false);
    setNewFileTargetSolution(null);
  }, [capabilities.languages, currentSolution, newFileTargetSolution, refreshSolutions, openFile]);

  const handleCodeChange = useCallback(
    (newCode: string) => {
      setCode(newCode);
      codeRef.current = newCode;
      // Keep the last results visible; they are marked stale via codeVersion.
      codeVersionRef.current += 1;
      setCodeVersion(codeVersionRef.current);
      setExecutionErrors([]);
      setLintErrors([]);
      if (currentFileKey) clearPersistedErrors(currentFileKey);

      if (currentSolution && currentFile) {
        scheduleSave(currentSolution, currentFile, documentPayload(newCode, testCases), 1200);
      }

      clearTimeout(lintTimer.current);
      const requestId = ++lintRequestId.current;
      lintTimer.current = setTimeout(async () => {
        if (newCode.trim().length > 20) {
          try {
            const result = await api.lintCode(languageId, runtimeId, newCode);
            if (requestId !== lintRequestId.current) return;
            setLintErrors(result.errors);
            if (currentFileKey) persistErrors(currentFileKey, result.errors);
          } catch {
            if (requestId === lintRequestId.current) setLintErrors([]);
          }
        } else {
          setLintErrors([]);
        }
      }, 2000);
    },
    [currentSolution, currentFile, currentFileKey, testCases, scheduleSave, documentPayload, languageId, runtimeId]
  );

  const handleTestCasesChange = useCallback(
    (newTestCases: TestCase[]) => {
      setTestCases(newTestCases);
      if (currentSolution && currentFile) {
        scheduleSave(currentSolution, currentFile, documentPayload(code, newTestCases), 700);
      }
    },
    [currentSolution, currentFile, code, scheduleSave, documentPayload]
  );

  /**
   * Updates problem metadata (statement, difficulty, tags, status, snapshots, time limit)
   * and saves it through the normal autosave path.
   */
  const handleProblemMetaChange = useCallback((patch: ProblemMetaPatch) => {
    if ("statement" in patch) setStatement(patch.statement ?? "");
    if ("difficulty" in patch) setDifficulty(patch.difficulty ?? null);
    if ("tags" in patch) setTags(patch.tags ?? []);
    if ("status" in patch) setStatus(patch.status ?? "unsolved");
    if ("snapshots" in patch) setSnapshots(patch.snapshots ?? []);
    if ("timeLimitMs" in patch) setTimeLimitMs(patch.timeLimitMs ?? null);
    if (currentSolution && currentFile) {
      scheduleSave(currentSolution, currentFile, documentPayload(code, testCases, patch), 700);
    }
  }, [code, currentFile, currentSolution, documentPayload, scheduleSave, testCases]);

  /**
   * Runs the current problem.
   * - kind "tests" without `singleCaseIndex`: every non-empty case.
   * - kind "tests" with `singleCaseIndex`: just that case; its result is merged into the per-case status.
   * - kind "custom": once with the custom stdin.
   */
  const executeRun = useCallback(async (kind: RunKind, singleCaseIndex?: number) => {
    if (!currentSolution || !currentFile || runningRef.current) return;
    const solution = currentSolution;
    const file = currentFile;
    const fileKey = `${solution}/${file}`;

    const caseIndices = kind === "tests"
      ? singleCaseIndex !== undefined
        ? (testCases[singleCaseIndex] ? [singleCaseIndex] : [])
        : testCases.flatMap((testCase, index) => (isRunnableCase(testCase) ? [index] : []))
      : [];
    if (kind === "tests" && caseIndices.length === 0) return;
    const casesToRun = caseIndices.map((index) => testCases[index]);
    const isFullTestRun = kind === "tests" && singleCaseIndex === undefined;

    runningRef.current = true;
    const requestId = ++runRequestId.current;
    const runCodeVersion = codeVersionRef.current;
    const runCode = codeRef.current;
    const runStdin = scratchStdin;
    const mode: ExecutionMode = kind === "tests" ? "tests" : "stdin";
    const record: RunRecord = {
      id: requestId,
      kind,
      caseIndices,
      caseKeys: casesToRun.map(caseKey),
      stdin: runStdin,
      codeVersion: runCodeVersion,
    };

    setIsRunning(true);
    setRunningKind(kind);
    setRunningCaseIndex(singleCaseIndex ?? null);
    setShowOutput(true);
    setExecutionErrors([]);
    // Persist the last-used mode for backward compatibility with older clients.
    setExecutionMode(mode);

    try {
      const entry = documentPayload(runCode, testCases, { executionMode: mode });
      const revision = editRevision.current;
      clearTimeout(saveTimer.current);
      pendingSave.current = null;
      await saveDocument(solution, file, entry);
      if (revision === editRevision.current) setIsDirty(false);

      const result: RunOutput = await api.executeCode({
        languageId: entry.languageId,
        runtimeId: entry.runtimeId,
        executionMode: mode,
        code: entry.code,
        testCases: kind === "tests" ? casesToRun : undefined,
        stdin: kind === "custom" ? runStdin || undefined : undefined,
        timeLimitMs: timeLimitMs ?? undefined,
      });
      if (requestId !== runRequestId.current || currentFileKeyRef.current !== fileKey) return;

      setOutput(result);
      setLastRun(record);
      const compileErrors = result.compileErrorsList || [];
      setExecutionErrors(compileErrors);
      persistErrors(fileKey, compileErrors);

      // Merge per-case results (keyed by case content).
      let mergedResults = caseResults;
      if (kind === "tests" && result.testResults) {
        mergedResults = { ...caseResults };
        (result.testResults.details as CaseDetail[]).forEach((detail, i) => {
          const testCase = casesToRun[i];
          if (testCase) mergedResults[caseKey(testCase)] = { detail, codeVersion: runCodeVersion };
        });
        setCaseResults(mergedResults);
      }

      // Problem status.
      const previous = statusRef.current;
      let nextStatus: ProblemStatus = previous;
      if (kind === "custom") {
        if (previous === "unsolved") nextStatus = "attempted";
      } else {
        const passedAll = Boolean(
          result.testResults
            && result.testResults.total > 0
            && result.testResults.passed === result.testResults.total
            && !result.compileErrors
        );
        if (isFullTestRun) {
          nextStatus = passedAll ? "solved" : "attempted";
        } else if (!passedAll) {
          nextStatus = "attempted";
        } else {
          const everyCasePasses = testCases.every((testCase) => {
            if (!isRunnableCase(testCase)) return true;
            const stored = mergedResults[caseKey(testCase)];
            return stored?.codeVersion === runCodeVersion && stored.detail.passed;
          });
          nextStatus = everyCasePasses ? "solved" : previous === "solved" ? "solved" : "attempted";
        }
      }
      if (nextStatus !== previous) {
        setStatus(nextStatus);
        scheduleSave(solution, file, { ...latestDocument.current, status: nextStatus }, 300);
      }
    } catch (e: unknown) {
      if (requestId !== runRequestId.current || currentFileKeyRef.current !== fileKey) return;
      setOutput({
        stdout: "",
        stderr: e instanceof Error ? e.message : "Run failed.",
        exitCode: 1,
        compileErrors: "",
        compileErrorsList: [],
        timedOut: false,
        durationMs: 0,
      });
      setLastRun(record);
      setExecutionErrors([]);
      clearPersistedErrors(fileKey);
    } finally {
      if (requestId === runRequestId.current) {
        runningRef.current = false;
        setIsRunning(false);
        setRunningKind(null);
        setRunningCaseIndex(null);
      }
    }
  }, [caseResults, code, codeVersion, currentFile, currentSolution, documentPayload, saveDocument, scheduleSave, scratchStdin, testCases, timeLimitMs]);

  /** Primary Run (Ctrl+Enter): all test cases if any non-empty case exists, otherwise custom input. */
  const handleRun = useCallback(() => {
    void executeRun(runnableCaseCount > 0 ? "tests" : "custom");
  }, [executeRun, runnableCaseCount]);

  /** Secondary run (Ctrl+Shift+Enter): once with custom stdin. */
  const handleRunCustom = useCallback(() => {
    void executeRun("custom");
  }, [executeRun]);

  const handleRunCase = useCallback((index: number) => {
    setSelectedCaseIndex(index);
    void executeRun("tests", index);
  }, [executeRun]);

  const handleStdinChange = useCallback((value: string) => {
    setScratchStdin(value);
    if (currentSolution && currentFile) {
      scheduleSave(currentSolution, currentFile, documentPayload(code, testCases, { scratchStdin: value }), 700);
    }
  }, [code, currentFile, currentSolution, documentPayload, scheduleSave, testCases]);

  const handleSave = useCallback(async () => {
    if (currentSolution && currentFile) {
      clearTimeout(saveTimer.current);
      pendingSave.current = null;
      await saveDocument(currentSolution, currentFile, documentPayload());
      setIsDirty(false);
      editRevision.current += 1;
      await refreshSolutions();
    }
  }, [currentSolution, currentFile, refreshSolutions, saveDocument, documentPayload]);

  const handleSelectCase = useCallback((index: number) => {
    setSelectedCaseIndex(index);
    setShowTestCases(true);
    if (isNarrow) {
      setShowSidebar(false);
      setShowStatement(false);
    }
  }, [isNarrow]);

  /** Adds the last successful custom run (stdin → stdout) as a new test case. */
  const handleSaveRunAsCase = useCallback(() => {
    if (!lastRun || lastRun.kind !== "custom" || !output) return;
    const newCase: TestCase = { input: lastRun.stdin, expectedOutput: output.stdout };
    const next = [...testCases, newCase];
    handleTestCasesChange(next);
    setSelectedCaseIndex(next.length - 1);
    setSavedRunCase({ runId: lastRun.id, caseNumber: next.length });
    // The output matches by construction, so record it as a passing result for the current code.
    const detail: CaseDetail = {
      input: newCase.input,
      expected: newCase.expectedOutput,
      actual: output.stdout,
      passed: true,
      durationMs: output.durationMs ?? undefined,
      timedOut: false,
      exitCode: 0,
      stderr: output.stderr,
    };
    setCaseResults((previous) => ({ ...previous, [caseKey(newCase)]: { detail, codeVersion: lastRun.codeVersion } }));
    if (!isNarrow) setShowTestCases(true);
  }, [handleTestCasesChange, isNarrow, lastRun, output, testCases]);

  // ---- Problem statement, details and snapshots ----
  const handleStatementChange = useCallback((value: string) => {
    handleProblemMetaChange({ statement: value });
  }, [handleProblemMetaChange]);

  const handleMetaBarChange = useCallback((next: ProblemMeta) => {
    handleProblemMetaChange({ difficulty: next.difficulty, tags: next.tags, timeLimitMs: next.timeLimitMs });
  }, [handleProblemMetaChange]);

  /** Appends cases parsed from the statement, skipping exact duplicates, and opens the cases panel. */
  const handleExtractCases = useCallback((cases: TestCase[]) => {
    const existing = new Set(testCases.map(caseKey));
    const additions: TestCase[] = [];
    for (const testCase of cases) {
      const key = caseKey(testCase);
      if (existing.has(key)) continue;
      existing.add(key);
      additions.push(testCase);
    }
    if (additions.length > 0) {
      const next = [...testCases, ...additions];
      handleTestCasesChange(next);
      setSelectedCaseIndex(testCases.length);
    }
    setShowTestCases(true);
    if (isNarrow) {
      setShowSidebar(false);
      setShowStatement(false);
    }
  }, [handleTestCasesChange, isNarrow, testCases]);

  const handleCreateSnapshot = useCallback((label: string) => {
    const snapshot: Snapshot = {
      id: newSnapshotId(),
      label: label.trim() || `Snapshot ${snapshots.length + 1}`,
      code,
      createdAt: new Date().toISOString(),
    };
    handleProblemMetaChange({ snapshots: [snapshot, ...snapshots].slice(0, 20) });
  }, [code, handleProblemMetaChange, snapshots]);

  const handleRestoreSnapshot = useCallback((snapshot: Snapshot) => {
    handleCodeChange(snapshot.code);
  }, [handleCodeChange]);

  const handleDeleteSnapshot = useCallback((id: string) => {
    handleProblemMetaChange({ snapshots: snapshots.filter((snapshot) => snapshot.id !== id) });
  }, [handleProblemMetaChange, snapshots]);

  const handleResetTemplate = useCallback(() => {
    handleCodeChange(starterTemplate(languageId, executionMode, sourceName));
  }, [executionMode, handleCodeChange, languageId, sourceName]);

  // ---- Rename / export / import ----
  const handleRename = useCallback(async (newName: string) => {
    const target = renameTarget;
    if (!target) return;
    if (newName === target.name) {
      setRenameTarget(null);
      return;
    }
    await flushPendingSave();
    if (target.kind === "collection") {
      await api.renameSolution(target.name, newName);
      moveStorageKeys(`${ERRORS_STORAGE_PREFIX}${target.name}/`, `${ERRORS_STORAGE_PREFIX}${newName}/`);
      const files = solutions.find((solution) => solution.name === target.name)?.files ?? [];
      files.forEach((file) => moveTimer(`${target.name}/${file.name}`, `${newName}/${file.name}`));
      if (currentSolution === target.name) setCurrentSolution(newName);
      if (newFileTargetSolution === target.name) setNewFileTargetSolution(newName);
      setAutoExpandCollection(newName);
    } else {
      await api.renameFile(target.solution, target.name, newName);
      const fromKey = `${target.solution}/${target.name}`;
      const toKey = `${target.solution}/${newName}`;
      moveStorageKeys(ERRORS_STORAGE_PREFIX + fromKey, ERRORS_STORAGE_PREFIX + toKey, true);
      moveTimer(fromKey, toKey);
      if (currentSolution === target.solution && currentFile === target.name) setCurrentFile(newName);
    }
    setRenameTarget(null);
    await refreshSolutions();
  }, [currentFile, currentSolution, flushPendingSave, newFileTargetSolution, refreshSolutions, renameTarget, solutions]);

  const handleExportSolution = useCallback(async (name: string) => {
    downloadCollection(await api.exportSolution(name));
  }, []);

  const handleImport = useCallback(async (data: CollectionExport) => {
    const { name } = await api.importSolution(data);
    await refreshSolutions();
    setAutoExpandCollection(name);
    setShowSidebar(true);
  }, [refreshSolutions]);

  const handlePaletteExport = useCallback(async () => {
    if (!currentSolution) return;
    try {
      setActionError("");
      await handleExportSolution(currentSolution);
    } catch (error) {
      setActionError(`Export failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }, [currentSolution, handleExportSolution]);

  const handlePaletteImport = useCallback(async () => {
    try {
      setActionError("");
      const data = await pickCollectionFile();
      if (data) await handleImport(data);
    } catch (error) {
      setActionError(`Import failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }, [handleImport]);

  const handleDeleteSolution = useCallback(
    async (name: string) => {
      if (pendingSave.current?.solution === name) {
        clearTimeout(saveTimer.current);
        pendingSave.current = null;
      }
      await api.deleteSolution(name);
      clearPersistedErrorsForSolution(name);
      if (currentSolution === name) {
        setCurrentSolution(null);
        setCurrentFile(null);
        resetDocumentState();
      }
      await refreshSolutions();
    },
    [currentSolution, refreshSolutions, resetDocumentState]
  );

  const handleDeleteFile = useCallback(
    async (solution: string, file: string) => {
      if (pendingSave.current?.solution === solution && pendingSave.current.file === file) {
        clearTimeout(saveTimer.current);
        pendingSave.current = null;
      }
      await api.deleteFile(solution, file);
      clearPersistedErrors(`${solution}/${file}`);
      if (currentSolution === solution && currentFile === file) {
        setCurrentFile(null);
        resetDocumentState();
      }
      await refreshSolutions();
    },
    [currentSolution, currentFile, refreshSolutions, resetDocumentState]
  );

  const confirmDelete = useCallback(async () => {
    if (!pendingDelete || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      if (pendingDelete.kind === "collection") {
        await handleDeleteSolution(pendingDelete.name);
      } else {
        await handleDeleteFile(pendingDelete.solution, pendingDelete.name);
      }
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setIsDeleting(false);
    }
  }, [handleDeleteFile, handleDeleteSolution, isDeleting, pendingDelete]);

  const handleOpenNewFileModal = useCallback((solution?: string) => {
    setNewFileTargetSolution(solution || null);
    setNewFileModalOpen(true);
  }, []);

  const toggleSidebar = useCallback(() => {
    setShowSidebar((visible) => {
      const next = !visible;
      if (next && isNarrow) {
        setShowTestCases(false);
        setShowStatement(false);
      }
      return next;
    });
  }, [isNarrow]);

  const toggleStatement = useCallback(() => {
    setShowStatement((visible) => {
      const next = !visible;
      if (next && isNarrow) {
        setShowSidebar(false);
        setShowTestCases(false);
      }
      return next;
    });
  }, [isNarrow]);

  const toggleMeta = useCallback(() => {
    setShowMeta((visible) => {
      writePref(SHOW_META_PREF, !visible);
      return !visible;
    });
  }, []);

  const toggleTestCases = useCallback(() => {
    setShowTestCases((visible) => {
      const next = !visible;
      if (next && isNarrow) {
        setShowSidebar(false);
        setShowStatement(false);
      }
      return next;
    });
  }, [isNarrow]);

  useWorkspaceShortcuts({
    modalOpen: commandPaletteOpen || newSolutionModalOpen || newFileModalOpen || settingsModalOpen || pendingDelete !== null || renameTarget !== null,
    shortcutsOpen,
    onTogglePalette: () => setCommandPaletteOpen((open) => !open),
    onRun: handleRun,
    onRunCustom: handleRunCustom,
    onNewCollection: () => setNewSolutionModalOpen(true),
    onToggleSidebar: toggleSidebar,
    onToggleTests: toggleTestCases,
    onSave: () => void handleSave(),
    onToggleShortcuts: () => setShortcutsOpen((open) => !open),
  });

  const statusBadge = STATUS_BADGE[status];
  const statementVisible = showStatement && hasDocument;
  /** A statement that is empty or only the seeded "# Title" heading opens in edit mode. */
  const statementIsPlaceholder = /^\s*(#[^\n]*)?\s*$/.test(statement);
  const mainDefaultSize = Math.max(
    30,
    100 - (showSidebar ? 23 : 0) - (statementVisible ? 26 : 0) - (showTestCases && hasDocument ? 24 : 0)
  );
  const casesVisible = showTestCases && hasDocument;

  // On medium widths, opening the statement and the cases together would squeeze the editor,
  // so the library makes room. It only reacts to those panels opening, so the user can reopen it.
  useEffect(() => {
    if (isNarrow || !statementVisible || !casesVisible) return;
    if (window.innerWidth < 1680) setShowSidebar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statementVisible, casesVisible]);

  const renameKey = !renameTarget
    ? "none"
    : renameTarget.kind === "problem"
      ? `problem:${renameTarget.solution}/${renameTarget.name}`
      : `collection:${renameTarget.name}`;

  return (
    <Box h="100dvh" display="flex" flexDirection="column" bg="bg.app">
      <Header
        hasCollections={hasCollections}
        currentSolution={currentSolution}
        currentFile={currentFile}
        isRunning={isRunning}
        runnableCaseCount={runnableCaseCount}
        onRun={handleRun}
        onRunCustom={handleRunCustom}
        onToggleTests={toggleTestCases}
        showTestCases={showTestCases}
        showSidebar={showSidebar}
        onToggleSidebar={toggleSidebar}
        showOutput={showOutput}
        onToggleOutput={() => setShowOutput((visible) => !visible)}
        onOpenSettings={() => setSettingsModalOpen(true)}
      />

      {(loadError || openFileError || saveError || actionError || capabilitiesLoading) && (
        <Flex px={5} py={2} gap={3} alignItems="center" bg={loadError || openFileError || saveError || actionError ? "accent.red/10" : "bg.surface"} color={loadError || openFileError || saveError || actionError ? "accent.red" : "text.muted"} fontSize="xs" justify="space-between" role={loadError || openFileError || saveError || actionError ? "alert" : "status"}>
          <Text>{loadError || openFileError || (saveError ? `Save failed: ${saveError}` : actionError || "Loading runtime capabilities...")}</Text>
          {loadError && <Text as="button" fontWeight="700" onClick={refreshSolutions}>Retry</Text>}
          {!loadError && !openFileError && !saveError && actionError && (
            <IconButton aria-label="Dismiss message" title="Dismiss" size="2xs" variant="ghost" color="inherit" onClick={() => setActionError("")}>
              <X size={12} />
            </IconButton>
          )}
        </Flex>
      )}

      {!hasCollections ? (
        <Flex
          as="main"
          flex={1}
          minH={0}
          overflowY="auto"
          alignItems="center"
          justifyContent="center"
          px={{ base: 6, md: 10, lg: 16 }}
          py={{ base: 10, md: 14 }}
          bg="bg.app"
        >
          <Box w="full" maxW="5xl">
            <Flex
              alignItems={{ base: "flex-start", lg: "center" }}
              justifyContent="space-between"
              direction={{ base: "column", lg: "row" }}
              gap={{ base: 10, lg: 16 }}
            >
              <Box maxW="xl">
                <HStack gap={2.5} mb={5} color="accent.blue">
                  <Box w={8} h="1px" bg="accent.blue" />
                  <Text fontSize="xs" fontWeight="700" letterSpacing="0.14em" textTransform="uppercase">
                    Algorithm practice, organized
                  </Text>
                </HStack>
                <Text
                  as="h1"
                  maxW="lg"
                  fontSize={{ base: "3xl", md: "5xl" }}
                  lineHeight={{ base: "1.15", md: "1.06" }}
                  fontWeight="750"
                  letterSpacing="-0.045em"
                  color="text.primary"
                >
                  Build a workspace for deliberate coding practice.
                </Text>
                <Text mt={5} maxW="lg" fontSize={{ base: "sm", md: "md" }} lineHeight="1.8" color="text.muted">
                  Create a collection, add your first problem, and solve it with an editor, reusable test cases, diagnostics, and isolated execution.
                </Text>
                <HStack mt={8} gap={4} flexWrap="wrap">
                  <Button
                    colorPalette="blue"
                    h="48px"
                    minH="48px"
                    px={6}
                    borderRadius="md"
                    fontSize="sm"
                    fontWeight="700"
                    onClick={() => setNewSolutionModalOpen(true)}
                  >
                    <Plus size={17} />
                    Create first collection
                  </Button>
                  <HStack gap={2} color="text.muted">
                    <Kbd fontSize="xs">Ctrl+K</Kbd>
                    <Text fontSize="xs">Open command palette</Text>
                  </HStack>
                </HStack>
              </Box>

              <Box w="full" maxW={{ base: "full", lg: "sm" }}>
                <Text mb={4} fontSize="xs" fontWeight="700" letterSpacing="0.12em" textTransform="uppercase" color="text.muted">
                  Your first session
                </Text>
                {[
                  ["01", "Create a collection", "Organize problems by topic, course, or practice plan."],
                  ["02", "Add a problem", "Choose a language and runtime, then start from a starter template."],
                  ["03", "Solve and validate", "Run code, inspect diagnostics, and build test cases."],
                ].map(([number, title, detail], index) => (
                  <Flex
                    key={number}
                    gap={4}
                    py={4}
                    borderTop="1px solid"
                    borderBottom={index === 2 ? "1px solid" : undefined}
                    borderColor="border.subtle"
                  >
                    <Text pt={0.5} fontSize="xs" fontFamily="mono" fontWeight="700" color="accent.blue">
                      {number}
                    </Text>
                    <Box>
                      <Text fontSize="sm" fontWeight="700" color="text.primary">{title}</Text>
                      <Text mt={1} fontSize="xs" lineHeight="1.65" color="text.muted">{detail}</Text>
                    </Box>
                  </Flex>
                ))}
              </Box>
            </Flex>
          </Box>
        </Flex>
      ) : (
      <Group orientation="horizontal" style={{ flex: 1, overflow: "hidden" }}>
        {showSidebar && (
          <>
            <Panel id="sidebar" defaultSize={isNarrow ? "100%" : "23%"} minSize="280px" {...(!isNarrow ? { maxSize: "420px" } : {})}>
              <Box h="full">
                <FileExplorer
                  solutions={solutions}
                  currentSolution={currentSolution}
                  currentFile={currentFile}
                  openingFileKey={openingFileKey}
                  onOpenFile={openFile}
                  onNewSolution={() => setNewSolutionModalOpen(true)}
                  onNewFile={(solution) => handleOpenNewFileModal(solution)}
                  onDeleteSolution={(name) => {
                    setDeleteError("");
                    setPendingDelete({ kind: "collection", name });
                  }}
                  onDeleteFile={(solution, name) => {
                    setDeleteError("");
                    setPendingDelete({ kind: "problem", solution, name });
                  }}
                  onRenameSolution={(name) => setRenameTarget({ kind: "collection", name })}
                  onRenameFile={(solution, name) => setRenameTarget({ kind: "problem", solution, name })}
                  onExportSolution={handleExportSolution}
                  onImport={handleImport}
                  autoExpand={autoExpandCollection}
                />
              </Box>
            </Panel>
            {!isNarrow && <Separator
              className="resize-handle"
              style={{ width: 5 }}
            />}
          </>
        )}

        {statementVisible && (
          <>
            <Panel id="statement" defaultSize={isNarrow ? "100%" : "26%"} minSize="260px" {...(!isNarrow ? { maxSize: "50%" } : {})}>
              <Flex direction="column" h="full">
                {isNarrow && (
                  <Flex alignItems="center" justifyContent="flex-end" px={2} h="36px" flexShrink={0} bg="bg.panel" borderBottom="1px solid" borderColor="border.subtle">
                    <Button size="xs" variant="ghost" onClick={() => setShowStatement(false)}>
                      <X size={13} /> Close statement
                    </Button>
                  </Flex>
                )}
                <Box flex={1} minH={0}>
                <ProblemStatement
                  key={currentFileKey ?? "none"}
                  statement={statement}
                  onChange={handleStatementChange}
                  onExtractCases={handleExtractCases}
                  defaultEditing={statementIsPlaceholder}
                />
                </Box>
              </Flex>
            </Panel>
            {!isNarrow && <Separator className="resize-handle" style={{ width: 5 }} />}
          </>
        )}

        {!(isNarrow && (showTestCases || showSidebar || statementVisible)) && <Panel id="main" defaultSize={`${mainDefaultSize}%`} minSize="320px">
          <Group orientation="vertical">
            <Panel defaultSize={showOutput && hasDocument ? "65%" : "100%"} minSize="25%">
              <Flex direction="column" h="full">
                {currentSolution && currentFile && (
                  <Flex
                    alignItems="center"
                    justifyContent="space-between"
                    gap={3}
                    h="36px"
                    overflow="hidden"
                    minH="36px"
                    px={4}
                    flexShrink={0}
                    bg="bg.panel"
                    borderBottom="1px solid"
                    borderColor="border.subtle"
                  >
                    <HStack gap={2.5} minW={0}>
                      <Box
                        w={1.5}
                        h={1.5}
                        borderRadius="full"
                        flexShrink={0}
                        bg={isDirty ? "accent.yellow" : "accent.blue"}
                        title={isDirty ? "Unsaved changes" : "Saved"}
                        aria-hidden="true"
                      />
                      <Text fontSize="xs" fontFamily="mono" fontWeight="600" color="text.secondary" truncate>
                        {sourceName}
                      </Text>
                    </HStack>
                    <HStack gap={1} flexShrink={0}>
                      {statusBadge && (
                        <Text mr={1.5} fontSize="2xs" fontWeight="700" textTransform="uppercase" letterSpacing="0.08em" color={statusBadge.color} flexShrink={0}>
                          {statusBadge.label}
                        </Text>
                      )}
                      <PracticeTimer problemKey={currentFileKey} />
                      <Button
                        size="xs"
                        px={2}
                        variant={statementVisible ? "subtle" : "ghost"}
                        colorPalette={statementVisible ? "blue" : "gray"}
                        onClick={toggleStatement}
                        aria-pressed={statementVisible}
                        aria-label={statementVisible ? "Hide problem statement" : "Show problem statement"}
                        title={statementVisible ? "Hide problem statement" : "Show problem statement"}
                      >
                        <BookOpenText size={13} />
                        <Text as="span" display={{ base: "none", xl: "inline" }}>Statement</Text>
                      </Button>
                      <Button
                        size="xs"
                        px={2}
                        variant={showMeta ? "subtle" : "ghost"}
                        colorPalette={showMeta ? "blue" : "gray"}
                        onClick={toggleMeta}
                        aria-pressed={showMeta}
                        aria-label={showMeta ? "Hide problem details" : "Show problem details (difficulty, tags, time limit)"}
                        title="Difficulty, tags and time limit"
                      >
                        <SlidersHorizontal size={13} />
                        {difficulty ? (
                          <Text as="span" color={DIFFICULTY_COLOR[difficulty]} fontWeight="700" textTransform="capitalize">{difficulty}</Text>
                        ) : (
                          <Text as="span" display={{ base: "none", xl: "inline" }}>Details</Text>
                        )}
                      </Button>
                      <SnapshotsMenu
                        snapshots={snapshots}
                        onCreate={handleCreateSnapshot}
                        onRestore={handleRestoreSnapshot}
                        onDelete={handleDeleteSnapshot}
                        onResetTemplate={handleResetTemplate}
                        disabled={!hasDocument}
                      />
                    </HStack>
                  </Flex>
                )}
                {currentSolution && currentFile && showMeta && (
                  <ProblemMetaBar
                    value={{ difficulty, tags, timeLimitMs }}
                    onChange={handleMetaBarChange}
                    defaultTimeLimitMs={capabilities.limits?.defaultTimeLimitMs}
                    maxTimeLimitMs={capabilities.limits?.maxTimeLimitMs}
                  />
                )}
                <Box flex={1} overflow="hidden">
                  {currentSolution && currentFile ? (
                    <Editor
                      code={code}
                      onChange={handleCodeChange}
                      onRun={handleRun}
                      onRunCustom={handleRunCustom}
                      onSave={handleSave}
                      errors={errors}
                      language={language.monacoLanguage}
                      onNavigateReady={(navigate) => { diagnosticNavigator.current = navigate; }}
                    />
                  ) : (
                    <Flex
                      h="full"
                      alignItems="center"
                      justifyContent="center"
                      px={6}
                    >
                      <Box w="full" maxW="2xl">
                        <Text fontSize="xs" fontWeight="700" letterSpacing="0.12em" textTransform="uppercase" color="accent.blue" mb={3}>
                          Ready when you are
                        </Text>
                        <Text fontSize={{ base: "2xl", md: "3xl" }} mb={3} fontWeight="750" letterSpacing="-0.04em" color="text.primary">
                          Choose a problem and start coding
                        </Text>
                        <Text fontSize="sm" lineHeight="1.75" color="text.muted" maxW="lg">
                          Select a problem from the library. Your editor, test cases, diagnostics, and results will open around it.
                        </Text>

                        <HStack gap={3} mt={8} flexWrap="wrap">
                          {!showSidebar && (
                            <Button colorPalette="blue" onClick={() => setShowSidebar(true)}>
                              <FolderOpen size={16} /> Open library
                            </Button>
                          )}
                          {solutions[0] && (
                            <Button
                              colorPalette="blue"
                              h="40px"
                              px={4}
                              onClick={() => {
                                const target = solutions[0].name;
                                setShowSidebar(true);
                                setAutoExpandCollection(target);
                                handleOpenNewFileModal(target);
                              }}
                            >
                              <Plus size={16} /> New problem in {solutions[0].name}
                            </Button>
                          )}
                          <Button colorPalette="gray" variant="outline" h="40px" px={4} onClick={() => setNewSolutionModalOpen(true)}>
                            <FolderPlus size={16} /> New collection
                          </Button>
                          <HStack gap={2} ml={{ base: 0, md: 2 }}>
                            <Kbd fontSize="xs">Ctrl+K</Kbd>
                            <Text fontSize="xs" color="text.muted">command palette</Text>
                          </HStack>
                          <HStack gap={2}>
                            <Kbd fontSize="xs">?</Kbd>
                            <Text fontSize="xs" color="text.muted">shortcuts</Text>
                          </HStack>
                        </HStack>
                      </Box>
                    </Flex>
                  )}
                </Box>
              </Flex>
            </Panel>

            {showOutput && hasDocument && (
              <>
                <Separator className="resize-handle" style={{ height: 5 }} />
                <Panel defaultSize="35%" minSize="15%" maxSize="70%">
                  <OutputPanel
                    output={output}
                    run={lastRun}
                    isRunning={isRunning}
                    runningKind={runningKind}
                    staleReason={staleReason}
                    stdin={scratchStdin}
                    onStdinChange={handleStdinChange}
                    onRunCustom={handleRunCustom}
                    errors={errors}
                    onCollapse={() => setShowOutput(false)}
                    onNavigateDiagnostic={(line, column) => diagnosticNavigator.current?.(line, column)}
                    onSelectCase={handleSelectCase}
                    onSaveAsTestCase={canSaveRunAsCase ? handleSaveRunAsCase : undefined}
                    savedCaseNumber={savedRunCase && savedRunCase.runId === lastRun?.id ? savedRunCase.caseNumber : null}
                  />
                </Panel>
              </>
            )}
          </Group>
        </Panel>}

        {showTestCases && hasDocument && (
          <>
            {!isNarrow && <Separator
              className="resize-handle"
              style={{ width: 5 }}
            />}
            <Panel id="cases" defaultSize={isNarrow ? "100%" : "24%"} minSize="280px" {...(!isNarrow ? { maxSize: "440px" } : {})}>
              <Box h="full">
                <TestCasePanel
                  testCases={testCases}
                  isRunning={isRunning}
                  onChange={handleTestCasesChange}
                  selectedIndex={selectedCaseIndex}
                  onSelectIndex={setSelectedCaseIndex}
                  statuses={statuses}
                  details={caseDetails}
                  summary={caseSummary}
                  onRunCases={handleRun}
                  onRunCase={handleRunCase}
                  runningCaseIndex={runningCaseIndex}
                  onCollapse={() => setShowTestCases(false)}
                />
              </Box>
            </Panel>
          </>
        )}
      </Group>
      )}

      {hasCollections && (
        <StatusBar
          hasDocument={hasDocument}
          isDirty={isDirty}
          isSaving={isSaving}
          errorCount={errors.length}
          testCount={testCases.length}
          languageLabel={language.label}
          runtimeLabel={runtime?.label || runtimeId}
          saveError={saveError}
          caseSummary={caseSummary.hasResults ? caseSummary : null}
          lastRunDuration={formatDuration(output?.durationMs ?? undefined)}
          lastRunStale={Boolean(staleReason)}
        />
      )}

      <NewSolutionModal
        open={newSolutionModalOpen}
        onClose={() => setNewSolutionModalOpen(false)}
        onSubmit={createNewSolution}
      />

      <NewProblemModal
        open={newFileModalOpen}
        onClose={() => {
          setNewFileModalOpen(false);
          setNewFileTargetSolution(null);
        }}
        onSubmit={createNewFile}
        solutionName={newFileTargetSolution || currentSolution}
        languages={capabilities.languages}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        solutions={solutions}
        currentSolution={currentSolution}
        currentFile={currentFile}
        onOpenFile={openFile}
        onNewSolution={() => setNewSolutionModalOpen(true)}
        onNewFile={() => handleOpenNewFileModal()}
        onRun={handleRun}
        onToggleTests={toggleTestCases}
        onToggleSidebar={toggleSidebar}
        onSave={handleSave}
        onRunCustom={hasDocument ? handleRunCustom : undefined}
        onRenameProblem={currentSolution && currentFile ? () => setRenameTarget({ kind: "problem", solution: currentSolution, name: currentFile }) : undefined}
        onExportCollection={currentSolution ? () => void handlePaletteExport() : undefined}
        onImportCollection={() => void handlePaletteImport()}
        onShowShortcuts={() => setShortcutsOpen(true)}
        onToggleStatement={hasDocument ? toggleStatement : undefined}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        onSettingsChanged={refreshSolutions}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <RenameModal
        key={renameKey}
        open={renameTarget !== null}
        kind={renameTarget?.kind ?? "problem"}
        currentName={renameTarget?.name ?? ""}
        onClose={() => setRenameTarget(null)}
        onSubmit={handleRename}
      />

      <ConfirmDeleteModal
        open={pendingDelete !== null}
        kind={pendingDelete?.kind || "problem"}
        name={pendingDelete?.name || ""}
        collectionName={pendingDelete?.kind === "problem" ? pendingDelete.solution : undefined}
        loading={isDeleting}
        error={deleteError}
        onClose={() => {
          if (!isDeleting) {
            setDeleteError("");
            setPendingDelete(null);
          }
        }}
        onConfirm={() => void confirmDelete()}
      />
    </Box>
  );
}

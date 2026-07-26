import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { FileExplorer } from "./components/FileExplorer";
import { Editor } from "./components/Editor";
import { OutputPanel } from "./components/OutputPanel";
import { TestCasePanel } from "./components/TestCasePanel";
import { Header } from "./components/Header";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette } from "./components/CommandPalette";
import { ConfirmDeleteModal, NewSolutionModal, NewProblemModal } from "./components/Modals";
import type { NewProblemValues } from "./components/Modals";
import { SettingsModal } from "./components/SettingsModal";
import {
  Box,
  Button,
  Flex,
  HStack,
  Text,
  Kbd,
} from "@chakra-ui/react";
import { Braces, FolderOpen, Play, Plus } from "lucide-react";
import * as api from "./api";
import type { TestCase, ExecutionResult, LintError, SolutionFolder, LanguageId, ExecutionMode, RuntimeCapabilities, FileEntry } from "./api";
import { sourceFileName, starterTemplate } from "./languages";

const ERRORS_STORAGE_PREFIX = "compiler-diagnostics:";
type DocumentPayload = Pick<FileEntry, "schemaVersion" | "languageId" | "runtimeId" | "sourceFileName" | "executionMode" | "scratchStdin" | "code" | "testCases">;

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
  localStorage.removeItem(ERRORS_STORAGE_PREFIX + fileKey);
}

function clearPersistedErrorsForSolution(solution: string) {
  const prefix = ERRORS_STORAGE_PREFIX + solution + "/";
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(prefix)) keysToRemove.push(key);
  }
  keysToRemove.forEach((k) => localStorage.removeItem(k));
}

export default function App() {
  const [solutions, setSolutions] = useState<SolutionFolder[]>([]);
  const [currentSolution, setCurrentSolution] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [queuedFile, setQueuedFile] = useState<string | null>(null);
  const [code, setCode] = useState<string>("");
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [languageId, setLanguageId] = useState<LanguageId>("csharp");
  const [runtimeId, setRuntimeId] = useState("dotnet-8");
  const [sourceName, setSourceName] = useState("Main.cs");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("stdin");
  const [scratchStdin, setScratchStdin] = useState("");
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities>(api.LEGACY_CAPABILITIES);
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isNarrow, setIsNarrow] = useState(false);
  const [output, setOutput] = useState<ExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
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
    ...overrides,
  }), [code, executionMode, languageId, runtimeId, scratchStdin, sourceName, testCases]);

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
    (solution: string, file: string, document: ReturnType<typeof documentPayload>) => {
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

  const invalidateResults = useCallback(() => {
    setOutput(null);
    setExecutionErrors([]);
  }, []);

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
      setQueuedFile(fileKey);
      setCode(entry.code);
      setTestCases(entry.testCases || []);
      setLanguageId(entry.languageId);
      setRuntimeId(entry.runtimeId);
      setSourceName(entry.sourceFileName);
      setExecutionMode(entry.executionMode);
      setScratchStdin(entry.scratchStdin);
      setSaveError("");
      setIsDirty(false);
      editRevision.current += 1;
      setOutput(null);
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
  }, [flushPendingSave, isNarrow]);

  const createNewSolution = useCallback(async (name: string) => {
    if (!name?.trim()) return;
    await api.createSolution(name);
    await refreshSolutions();
    setNewSolutionModalOpen(false);
  }, [refreshSolutions]);

  const createNewFile = useCallback(async (values: NewProblemValues) => {
    if (!values.name?.trim()) return;
    const targetSolution = newFileTargetSolution || currentSolution;
    if (!targetSolution) return;

    const cleanName = values.name.trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanName) return;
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
    });
    await refreshSolutions();
    await openFile(targetSolution, cleanName);
    setNewFileModalOpen(false);
    setNewFileTargetSolution(null);
  }, [capabilities.languages, currentSolution, newFileTargetSolution, refreshSolutions, openFile]);

  const handleCodeChange = useCallback(
    (newCode: string) => {
      setCode(newCode);
      invalidateResults();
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
    [currentSolution, currentFile, currentFileKey, testCases, scheduleSave, documentPayload, languageId, runtimeId, invalidateResults]
  );

  const handleTestCasesChange = useCallback(
    (newTestCases: TestCase[]) => {
      setTestCases(newTestCases);
      invalidateResults();
      if (currentSolution && currentFile) {
        scheduleSave(currentSolution, currentFile, documentPayload(code, newTestCases), 700);
      }
    },
    [currentSolution, currentFile, code, scheduleSave, documentPayload, invalidateResults]
  );

  const handleRun = useCallback(async (forcedMode?: ExecutionMode) => {
    if (!queuedFile || runningRef.current) return;
    runningRef.current = true;
    const requestId = ++runRequestId.current;
    setIsRunning(true);
    setShowOutput(true);
    setOutput(null);
    setExecutionErrors([]);

    try {
      const separator = queuedFile.indexOf("/");
      const solution = queuedFile.slice(0, separator);
      const file = queuedFile.slice(separator + 1);
      const isCurrentFile = queuedFile === currentFileKey;
      const entry = isCurrentFile
        ? documentPayload(code, testCases, forcedMode ? { executionMode: forcedMode } : {})
        : await api.getFile(solution, file);

      if (isCurrentFile) {
        clearTimeout(saveTimer.current);
        pendingSave.current = null;
        await saveDocument(solution, file, entry);
        setIsDirty(false);
      }

      const result = await api.executeCode({
        languageId: entry.languageId,
        runtimeId: entry.runtimeId,
        executionMode: entry.executionMode,
        code: entry.code,
        testCases: entry.executionMode === "tests" ? entry.testCases : undefined,
        stdin: entry.executionMode === "stdin" ? entry.scratchStdin || undefined : undefined,
      });
      if (requestId !== runRequestId.current) return;
      setOutput(result);
      const compileErrors = result.compileErrorsList || [];
      setExecutionErrors(compileErrors);
      persistErrors(queuedFile, compileErrors);
    } catch (e: any) {
      if (requestId !== runRequestId.current) return;
      setOutput({
        stdout: "",
        stderr: e.message,
        exitCode: 1,
        compileErrors: "",
        compileErrorsList: [],
        timedOut: false,
      });
      setExecutionErrors([]);
      clearPersistedErrors(queuedFile);
    } finally {
      if (requestId === runRequestId.current) {
        runningRef.current = false;
        setIsRunning(false);
      }
    }
  }, [queuedFile, currentFileKey, saveDocument, documentPayload, code, testCases]);

  const handleExecutionModeChange = useCallback((mode: ExecutionMode) => {
    setExecutionMode(mode);
    invalidateResults();
    if (currentSolution && currentFile) {
      scheduleSave(currentSolution, currentFile, documentPayload(code, testCases, { executionMode: mode }), 300);
    }
  }, [code, currentFile, currentSolution, documentPayload, invalidateResults, scheduleSave, testCases]);

  const handleStdinChange = useCallback((value: string) => {
    setScratchStdin(value);
    invalidateResults();
    if (currentSolution && currentFile) {
      scheduleSave(currentSolution, currentFile, documentPayload(code, testCases, { scratchStdin: value }), 700);
    }
  }, [code, currentFile, currentSolution, documentPayload, invalidateResults, scheduleSave, testCases]);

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

  const handleDeleteSolution = useCallback(
    async (name: string) => {
      if (pendingSave.current?.solution === name) {
        clearTimeout(saveTimer.current);
        pendingSave.current = null;
      }
      await api.deleteSolution(name);
      clearPersistedErrorsForSolution(name);
      if (currentSolution === name) {
        setIsDirty(false);
        editRevision.current += 1;
        setCurrentSolution(null);
        setCurrentFile(null);
        setCode("");
        setTestCases([]);
        setOutput(null);
        setExecutionErrors([]);
        setLintErrors([]);
        setQueuedFile(null);
        setLanguageId("csharp");
        setRuntimeId("dotnet-8");
        setSourceName("Main.cs");
        setExecutionMode("stdin");
        setScratchStdin("");
      }
      if (queuedFile && queuedFile.startsWith(`${name}/`)) {
        setQueuedFile(null);
      }
      await refreshSolutions();
    },
    [currentSolution, queuedFile, refreshSolutions]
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
        setIsDirty(false);
        editRevision.current += 1;
        setCurrentFile(null);
        setCode("");
        setTestCases([]);
        setOutput(null);
        setExecutionErrors([]);
        setLintErrors([]);
        setLanguageId("csharp");
        setRuntimeId("dotnet-8");
        setSourceName("Main.cs");
        setExecutionMode("stdin");
        setScratchStdin("");
      }
      if (queuedFile === `${solution}/${file}`) {
        setQueuedFile(null);
      }
      await refreshSolutions();
    },
    [currentSolution, currentFile, queuedFile, refreshSolutions]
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
      if (next && isNarrow) setShowTestCases(false);
      return next;
    });
  }, [isNarrow]);

  const toggleTestCases = useCallback(() => {
    setShowTestCases((visible) => {
      const next = !visible;
      if (next && isNarrow) setShowSidebar(false);
      return next;
    });
  }, [isNarrow]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
        return;
      }

      const modalOpen = commandPaletteOpen || newSolutionModalOpen || newFileModalOpen || settingsModalOpen || pendingDelete !== null;
      if (modalOpen) return;

      const target = e.target as HTMLElement | null;
      const isFormControl = target?.matches("input, textarea, select, [contenteditable='true']");
      if (isFormControl && !(mod && e.key.toLowerCase() === "s")) return;

      if (mod && e.key === "Enter") {
        e.preventDefault();
        handleRun();
      }
      if (mod && e.key === "n") {
        e.preventDefault();
        setNewSolutionModalOpen(true);
      }
      if (mod && e.key === "b") {
        e.preventDefault();
        toggleSidebar();
      }
      if (mod && e.shiftKey && e.key === "T") {
        e.preventDefault();
        toggleTestCases();
      }
      if (mod && e.key === "s") {
        e.preventDefault();
        handleSave();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [commandPaletteOpen, handleRun, handleSave, newFileModalOpen, newSolutionModalOpen, pendingDelete, settingsModalOpen, toggleSidebar, toggleTestCases]);

  return (
    <Box h="100dvh" display="flex" flexDirection="column" bg="bg.app">
      <Header
        hasCollections={hasCollections}
        currentSolution={currentSolution}
        currentFile={currentFile}
        isRunning={isRunning}
        onRun={() => handleRun()}
        onToggleTests={toggleTestCases}
        showTestCases={showTestCases}
        showSidebar={showSidebar}
        onToggleSidebar={toggleSidebar}
        showOutput={showOutput}
        onToggleOutput={() => setShowOutput((visible) => !visible)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        testSummary={output?.testResults}
        languageLabel={language.label}
        runtimeLabel={runtime?.label || runtimeId}
      />

      {(loadError || openFileError || saveError || capabilitiesLoading) && (
        <Flex px={5} py={2} bg={loadError || openFileError || saveError ? "accent.red/10" : "bg.surface"} color={loadError || openFileError || saveError ? "accent.red" : "text.muted"} fontSize="xs" justify="space-between">
          <Text>{loadError || openFileError || (saveError ? `Save failed: ${saveError}` : "Loading runtime capabilities...")}</Text>
          {loadError && <Text as="button" fontWeight="700" onClick={refreshSolutions}>Retry</Text>}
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
                  ["02", "Add a problem", "Choose a language, runtime, and execution mode."],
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
            <Panel defaultSize={isNarrow ? "100%" : "23%"} minSize="280px" {...(!isNarrow ? { maxSize: "420px" } : {})}>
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
                />
              </Box>
            </Panel>
            {!isNarrow && <Separator
              className="resize-handle"
              style={{ width: 5 }}
            />}
          </>
        )}

        {!(isNarrow && (showTestCases || showSidebar)) && <Panel defaultSize={showTestCases ? "53%" : "77%"} minSize="320px">
          <Group orientation="vertical">
            <Panel defaultSize={showOutput && hasDocument ? "70%" : "100%"} minSize="30%">
              <Flex direction="column" h="full">
                {currentSolution && currentFile && (
                  <Flex
                    alignItems="center"
                    justifyContent="space-between"
                    h="52px"
                    minH="52px"
                    px={5}
                    flexShrink={0}
                    bg="bg.panel"
                    borderBottom="1px solid"
                    borderColor="border.subtle"
                  >
                     <HStack gap={3} minW={0}>
                       <Box w={2} h={2} borderRadius="full" bg={isDirty ? "accent.yellow" : "accent.blue"} boxShadow="0 0 0 3px rgba(59, 130, 246, 0.12)" />
                      <Text fontSize="sm" fontWeight="700" color="text.primary" truncate>
                         {sourceName}
                      </Text>
                       <Text fontSize="xs" color="text.muted" display={{ base: "none", md: "block" }}>
                          {currentFile} in {currentSolution}{isDirty ? " · Unsaved changes" : ""}
                      </Text>
                    </HStack>
                     <HStack gap={3} flexShrink={0}>
                       <Text fontSize="xs" fontFamily="mono" color="text.muted" display={{ base: "none", md: "block" }}>{language.label} / {runtime?.label || runtimeId}</Text>
                       <select className="ide-select ide-select--compact" aria-label="Execution mode" value={executionMode} onChange={(event) => handleExecutionModeChange(event.target.value as ExecutionMode)}>
                         <option value="stdin">Standard input</option>
                         <option value="tests">Test cases</option>
                       </select>
                     </HStack>
                  </Flex>
                )}
                <Box flex={1} overflow="hidden">
                  {currentSolution && currentFile ? (
                    <Editor
                      code={code}
                      onChange={handleCodeChange}
                       onRun={() => handleRun()}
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
                           <Button colorPalette="gray" variant="outline" h="40px" px={4} onClick={() => setNewSolutionModalOpen(true)}>
                             <Plus size={16} /> New collection
                           </Button>
                           <HStack gap={2} ml={{ base: 0, md: 2 }}>
                             <Kbd fontSize="xs">Ctrl+K</Kbd>
                             <Text fontSize="xs" color="text.muted">command palette</Text>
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
                <Panel defaultSize="30%" minSize="15%" maxSize="60%">
                  <OutputPanel
                    output={output}
                    isRunning={isRunning}
                    stdin={scratchStdin}
                    onStdinChange={handleStdinChange}
                    errors={errors}
                    onCollapse={() => setShowOutput(false)}
                    languageLabel={language.label}
                    runtimeLabel={runtime?.label || runtimeId}
                    onNavigateDiagnostic={(line, column) => diagnosticNavigator.current?.(line, column)}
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
            <Panel defaultSize={isNarrow ? "100%" : "24%"} minSize="280px" {...(!isNarrow ? { maxSize: "440px" } : {})}>
              <Box h="full">
                 <TestCasePanel
                   testCases={testCases}
                   isRunning={isRunning}
                  onChange={handleTestCasesChange}
                  onRunAll={() => {
                    handleExecutionModeChange("tests");
                    void handleRun("tests");
                  }}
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
        onRun={() => handleRun()}
        onToggleTests={toggleTestCases}
        onToggleSidebar={toggleSidebar}
        onSave={handleSave}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        onSettingsChanged={refreshSolutions}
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

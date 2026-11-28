import { useEffect } from "react";
import { CheckCircle2, Clock, Copy, FlaskConical, History, Loader2, PanelRightClose, Play, Plus, Trash2, XCircle } from "lucide-react";
import {
  Box,
  Flex,
  HStack,
  VStack,
  Text,
  IconButton,
  Button,
  Textarea,
} from "@chakra-ui/react";
import type { TestCase } from "../api";
import type { CaseDetail, CaseStatus, CaseSummary } from "../hooks/runResults";
import { formatDuration, isRunnableCase } from "../hooks/runResults";

interface TestCasePanelProps {
  testCases: TestCase[];
  onChange: (testCases: TestCase[]) => void;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  /** Result status per case, aligned with testCases. */
  statuses: CaseStatus[];
  /** Last known result detail per case (fresh or stale), aligned with testCases. */
  details: (CaseDetail | undefined)[];
  summary: CaseSummary;
  /** Runs every non-empty case (same handler as the primary Run). */
  onRunCases: () => void;
  /** Runs a single case by index. */
  onRunCase: (index: number) => void;
  /** Index of the case being run on its own, if any. */
  runningCaseIndex: number | null;
  onCollapse: () => void;
  isRunning?: boolean;
}

const STATUS_STYLE: Record<CaseStatus, { dot: string; label: string }> = {
  passed: { dot: "accent.green", label: "passed" },
  failed: { dot: "accent.red", label: "failed" },
  stale: { dot: "text.muted", label: "result out of date" },
  none: { dot: "border.strong", label: "not run" },
};

export function TestCasePanel({
  testCases,
  onChange,
  selectedIndex,
  onSelectIndex,
  statuses,
  details,
  summary,
  onRunCases,
  onRunCase,
  runningCaseIndex,
  onCollapse,
  isRunning = false,
}: TestCasePanelProps) {
  useEffect(() => {
    if (testCases.length === 0) {
      if (selectedIndex !== 0) onSelectIndex(0);
    } else if (selectedIndex >= testCases.length) {
      onSelectIndex(testCases.length - 1);
    }
  }, [onSelectIndex, selectedIndex, testCases.length]);

  const addTestCase = () => {
    const next = [...testCases, { input: "", expectedOutput: "" }];
    onChange(next);
    onSelectIndex(next.length - 1);
  };

  const updateTestCase = (field: "input" | "expectedOutput", value: string) => {
    const next = [...testCases];
    next[selectedIndex] = { ...next[selectedIndex], [field]: value };
    onChange(next);
  };

  const duplicateTestCase = () => {
    if (!testCases[selectedIndex]) return;
    const next = [
      ...testCases.slice(0, selectedIndex + 1),
      { ...testCases[selectedIndex] },
      ...testCases.slice(selectedIndex + 1),
    ];
    onChange(next);
    onSelectIndex(selectedIndex + 1);
  };

  const removeTestCase = () => {
    onChange(testCases.filter((_, index) => index !== selectedIndex));
  };

  const selected = testCases[selectedIndex];
  const selectedStatus = statuses[selectedIndex] ?? "none";
  const selectedDetail = details[selectedIndex];
  const runnableCount = testCases.filter(isRunnableCase).length;
  const summaryColor = summary.failed > 0 ? "accent.red" : summary.passed === summary.total ? "accent.green" : "text.muted";

  return (
    <Box h="100%" display="flex" flexDirection="column" overflow="hidden" bg="bg.panel">
      <Flex
        alignItems="center"
        justifyContent="space-between"
        gap={3}
        px={3}
        h="44px"
        minH="44px"
        flexShrink={0}
        borderBottom="1px solid"
        borderColor="border.subtle"
      >
        <HStack gap={2} minW={0} overflow="hidden">
          <Box flexShrink={0} display="flex"><FlaskConical size={16} /></Box>
          <Text fontSize="sm" fontWeight="700" color="text.primary">
            Cases
          </Text>
          <Box role="status" aria-live="polite" aria-atomic="true">
            {summary.hasResults ? (
              <Text fontSize="xs" fontWeight="700" fontFamily="mono" whiteSpace="nowrap" color={summaryColor} title="Cases passing against the current code">
                {summary.passed}/{summary.total} passed
              </Text>
            ) : (
              <Text fontSize="xs" color="text.muted">{testCases.length}</Text>
            )}
          </Box>
        </HStack>
        <HStack gap={1} flexShrink={0}>
          <IconButton aria-label="Collapse cases" title="Collapse cases" size="sm" variant="ghost" onClick={onCollapse}>
            <PanelRightClose size={15} />
          </IconButton>
          <IconButton aria-label="Add case" title="Add case" size="sm" variant="subtle" colorPalette="blue" onClick={addTestCase}>
            <Plus size={15} />
          </IconButton>
          <Button
            size="sm"
            px={3}
            colorPalette="blue"
            onClick={onRunCases}
            disabled={runnableCount === 0 || isRunning}
            aria-busy={isRunning}
            title={runnableCount === 0 ? "Add input or expected output to a case to run it" : `Run all ${runnableCount} case${runnableCount === 1 ? "" : "s"} (Ctrl+Enter)`}
          >
            {isRunning && runningCaseIndex === null ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
            {isRunning && runningCaseIndex === null ? "Running" : "Run cases"}
          </Button>
        </HStack>
      </Flex>

      {testCases.length === 0 ? (
        <Flex direction="column" alignItems="center" justifyContent="center" flex={1} px={7} textAlign="center">
          <FlaskConical size={30} color="currentColor" opacity={0.2} />
          <Text mt={3} fontSize="sm" fontWeight="700" color="text.secondary">
            Add a sample case
          </Text>
          <Text mt={1} fontSize="xs" lineHeight="1.6" color="text.muted">
            Each input is sent to the program as standard input. Its standard output is compared with the expected output.
          </Text>
          <Button mt={4} size="sm" variant="subtle" colorPalette="blue" onClick={addTestCase}>
            <Plus size={14} />
            Add first case
          </Button>
        </Flex>
      ) : (
        <>
          <HStack
            role="tablist"
            aria-label="Test cases"
            gap={1.5}
            px={3}
            py={2.5}
            flexShrink={0}
            overflowX="auto"
            borderBottom="1px solid"
            borderColor="border.subtle"
          >
            {testCases.map((testCase, index) => {
              const status = statuses[index] ?? "none";
              const style = STATUS_STYLE[status];
              const isSelected = selectedIndex === index;
              const empty = !isRunnableCase(testCase);
              return (
                <Button
                  key={index}
                  id={`test-case-tab-${index}`}
                  role="tab"
                  aria-controls={`test-case-panel-${index}`}
                  aria-selected={isSelected}
                  aria-label={`Test case ${index + 1}, ${empty ? "empty" : style.label}`}
                  title={`Case ${index + 1}: ${empty ? "empty" : style.label}`}
                  tabIndex={isSelected ? 0 : -1}
                  size="xs"
                  minW={9}
                  variant={isSelected ? "subtle" : "ghost"}
                  colorPalette={isSelected ? "blue" : "gray"}
                  borderBottom="2px solid"
                  borderColor={status === "passed" || status === "failed" ? style.dot : "transparent"}
                  onClick={() => onSelectIndex(index)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                      event.preventDefault();
                      const next = (index + (event.key === "ArrowRight" ? 1 : -1) + testCases.length) % testCases.length;
                      onSelectIndex(next);
                      document.getElementById(`test-case-tab-${next}`)?.focus();
                    }
                  }}
                  flexShrink={0}
                >
                  <Box
                    w={1.5}
                    h={1.5}
                    borderRadius="full"
                    bg={empty ? "transparent" : style.dot}
                    border={empty || status === "none" ? "1px solid" : undefined}
                    borderColor="text.muted"
                    opacity={status === "stale" ? 0.6 : 1}
                    aria-hidden="true"
                  />
                  {index + 1}
                </Button>
              );
            })}
          </HStack>

          {selected && (
            <Box
              id={`test-case-panel-${selectedIndex}`}
              role="tabpanel"
              aria-labelledby={`test-case-tab-${selectedIndex}`}
              tabIndex={0}
              flex={1}
              overflowY="auto"
              p={3}
            >
              <Flex alignItems="center" justifyContent="space-between" gap={3} mb={4}>
                <Box minW={0}>
                  <Text fontSize="sm" fontWeight="700" color="text.primary">
                    Case {selectedIndex + 1}
                  </Text>
                  <CaseStatusLine status={selectedStatus} detail={selectedDetail} empty={!isRunnableCase(selected)} />
                </Box>
                <HStack gap={1} flexShrink={0}>
                  <IconButton
                    aria-label={`Run case ${selectedIndex + 1}`}
                    title="Run this case only"
                    size="sm"
                    variant="subtle"
                    colorPalette="blue"
                    onClick={() => onRunCase(selectedIndex)}
                    disabled={isRunning || !isRunnableCase(selected)}
                    aria-busy={runningCaseIndex === selectedIndex}
                  >
                    {runningCaseIndex === selectedIndex ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} fill="currentColor" />}
                  </IconButton>
                  <IconButton
                    aria-label="Duplicate selected case"
                    title="Duplicate case"
                    size="sm"
                    variant="ghost"
                    onClick={duplicateTestCase}
                  >
                    <Copy size={14} />
                  </IconButton>
                  <IconButton
                    aria-label="Delete selected case"
                    title="Delete case"
                    size="sm"
                    variant="ghost"
                    colorPalette="red"
                    onClick={removeTestCase}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </HStack>
              </Flex>

              <VStack gap={4} align="stretch">
                <Box>
                  <Text id={`case-input-label-${selectedIndex}`} display="block" mb={1.5} fontSize="xs" fontWeight="700" color="text.secondary">
                    Input
                  </Text>
                  <Textarea
                    id={`case-input-${selectedIndex}`}
                    aria-labelledby={`case-input-label-${selectedIndex}`}
                    value={selected.input}
                    onChange={(event) => updateTestCase("input", event.target.value)}
                    placeholder="Example input"
                    minH="112px"
                    fontFamily="mono"
                    fontSize="sm"
                    resize="vertical"
                    spellCheck={false}
                  />
                </Box>
                <Box>
                  <Text id={`case-output-label-${selectedIndex}`} display="block" mb={1.5} fontSize="xs" fontWeight="700" color="text.secondary">
                    Expected output
                  </Text>
                  <Textarea
                    id={`case-output-${selectedIndex}`}
                    aria-labelledby={`case-output-label-${selectedIndex}`}
                    value={selected.expectedOutput}
                    onChange={(event) => updateTestCase("expectedOutput", event.target.value)}
                    placeholder="Expected result"
                    minH="112px"
                    fontFamily="mono"
                    fontSize="sm"
                    resize="vertical"
                    spellCheck={false}
                  />
                </Box>
                {selectedDetail && selectedStatus !== "none" && !selectedDetail.passed && (
                  <Box opacity={selectedStatus === "stale" ? 0.55 : 1}>
                    <Text display="block" mb={1.5} fontSize="xs" fontWeight="700" color="text.secondary">
                      Last received output
                    </Text>
                    <Box as="pre" m={0} p={2.5} maxH="160px" overflow="auto" borderRadius="sm" bg="accent.red/10" fontFamily="mono" fontSize="xs" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
                      {selectedDetail.actual || "(no output)"}
                    </Box>
                  </Box>
                )}
              </VStack>
            </Box>
          )}
        </>
      )}
    </Box>
  );
}

function CaseStatusLine({ status, detail, empty }: { status: CaseStatus; detail?: CaseDetail; empty: boolean }) {
  if (empty) {
    return <Text fontSize="xs" color="text.muted">Add input or expected output to run this case.</Text>;
  }
  if (status === "none" || !detail) {
    return <Text fontSize="xs" color="text.muted">Not run yet.</Text>;
  }
  const duration = formatDuration(detail.durationMs ?? undefined);
  if (status === "stale") {
    return (
      <HStack gap={1} color="text.muted">
        <History size={12} />
        <Text fontSize="xs">Last run {detail.passed ? "passed" : "failed"}; code changed since.</Text>
      </HStack>
    );
  }
  if (detail.timedOut) {
    return (
      <HStack gap={1} color="accent.red">
        <Clock size={12} />
        <Text fontSize="xs" fontWeight="600">Time limit exceeded</Text>
      </HStack>
    );
  }
  return (
    <HStack gap={1} color={detail.passed ? "accent.green" : "accent.red"}>
      {detail.passed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
      <Text fontSize="xs" fontWeight="600">
        {detail.passed ? "Passed" : typeof detail.exitCode === "number" && detail.exitCode !== 0 ? `Runtime error (exit ${detail.exitCode})` : "Wrong answer"}
        {duration ? ` in ${duration}` : ""}
      </Text>
    </HStack>
  );
}

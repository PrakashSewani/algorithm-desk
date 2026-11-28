import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  History,
  Info,
  Loader2,
  PanelBottomClose,
  Play,
  Plus,
  Terminal,
  XCircle,
} from "lucide-react";
import {
  Box,
  Flex,
  HStack,
  VStack,
  Text,
  Button,
  IconButton,
  Textarea,
} from "@chakra-ui/react";
import type { LintError } from "../api";
import type { CaseDetail, RunKind, RunOutput, RunRecord } from "../hooks/runResults";
import { formatDuration } from "../hooks/runResults";
import { useElementWidth } from "../hooks/useElementWidth";

interface OutputPanelProps {
  output: RunOutput | null;
  /** The run that produced `output`. */
  run: RunRecord | null;
  isRunning: boolean;
  /** Kind of run currently in flight, if any. */
  runningKind: RunKind | null;
  /** Non-null when `output` no longer reflects the current code / input. */
  staleReason: string | null;
  stdin: string;
  onStdinChange: (stdin: string) => void;
  onRunCustom: () => void;
  errors: LintError[];
  onCollapse: () => void;
  onNavigateDiagnostic?: (line: number, column?: number) => void;
  /** Select a case (real index into testCases) in the cases panel. */
  onSelectCase: (index: number) => void;
  /** Present when the last custom run can be saved as a test case. */
  onSaveAsTestCase?: () => void;
  /** 1-based number of the case the last custom run was saved as. */
  savedCaseNumber?: number | null;
}

type Tab = "results" | "io" | "diagnostics";
type CopyState = "idle" | "copied" | "failed";

const STACK_BELOW = 620;

export function OutputPanel({
  output,
  run,
  isRunning,
  runningKind,
  staleReason,
  stdin,
  onStdinChange,
  onRunCustom,
  errors,
  onCollapse,
  onNavigateDiagnostic,
  onSelectCase,
  onSaveAsTestCase,
  savedCaseNumber,
}: OutputPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("io");
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [containerRef, width] = useElementWidth<HTMLDivElement>();
  const stacked = width > 0 && width < STACK_BELOW;

  const hasTestView = run?.kind === "tests" || runningKind === "tests";

  useEffect(() => {
    if (runningKind) setActiveTab(runningKind === "tests" ? "results" : "io");
  }, [runningKind]);

  useEffect(() => {
    if (!output || isRunning) return;
    if (output.compileErrors) setActiveTab("diagnostics");
    else setActiveTab(run?.kind === "tests" ? "results" : "io");
  }, [output, isRunning, run?.kind]);

  useEffect(() => {
    if (activeTab === "results" && !hasTestView) setActiveTab("io");
  }, [activeTab, hasTestView]);

  useEffect(() => {
    if (copyState === "idle") return;
    const timeout = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timeout);
  }, [copyState]);

  const fullOutput = [output?.compileErrors, output?.stderr, output?.stdout].filter(Boolean).join("\n");
  const testResults = output?.testResults;
  const allTestsPassed = testResults ? testResults.passed === testResults.total : false;
  const duration = formatDuration(output?.durationMs ?? undefined);

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(fullOutput);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  const compactTabs = width > 0 && width < 560;
  const tabs = ([
    hasTestView ? ["results", compactTabs ? "Tests" : "Test results", FlaskConical] : null,
    ["io", compactTabs ? "I/O" : "Input & output", Terminal],
    ["diagnostics", `${compactTabs ? "Diag" : "Diagnostics"}${errors.length ? ` ${errors.length}` : ""}`, AlertCircle],
  ] as const).filter(Boolean) as ReadonlyArray<readonly [Tab, string, typeof Terminal]>;

  const showStale = Boolean(staleReason && output && !isRunning);

  return (
    <Box ref={containerRef} h="100%" display="flex" flexDirection="column" overflow="hidden" bg="bg.panel">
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
        <HStack gap={1} minW={0} overflowX="auto" role="tablist" aria-label="Execution details">
          {tabs.map(([tab, label, Icon]) => (
            <Button
              key={tab}
              id={`output-tab-${tab}`}
              role="tab"
              aria-controls={`output-panel-${tab}`}
              aria-selected={activeTab === tab}
              tabIndex={activeTab === tab ? 0 : -1}
              size="xs"
              px={2.5}
              flexShrink={0}
              variant={activeTab === tab ? "subtle" : "ghost"}
              colorPalette={activeTab === tab ? "blue" : "gray"}
              onClick={() => setActiveTab(tab)}
            >
              <Icon size={13} />
              {label}
            </Button>
          ))}
        </HStack>

        <HStack gap={2} flexShrink={0}>
          <Box role="status" aria-live="polite" aria-atomic="true">
            {isRunning ? (
              <HStack gap={2} color="accent.blue">
                <Loader2 size={13} className="animate-spin" />
                <Text fontSize="xs" fontWeight="700">Running</Text>
              </HStack>
            ) : output ? (
              <HStack gap={2.5} opacity={showStale ? 0.6 : 1}>
                {testResults && (
                  <Text fontSize="xs" fontWeight="700" fontFamily="mono" color={allTestsPassed ? "accent.green" : "accent.red"}>
                    {testResults.passed}/{testResults.total} passed
                  </Text>
                )}
                {duration && (
                  <HStack gap={1} color="text.muted" title="Total run time (excluding compile)">
                    <Clock size={12} />
                    <Text fontSize="xs" fontFamily="mono">{duration}</Text>
                  </HStack>
                )}
              </HStack>
            ) : null}
          </Box>
          {fullOutput && (
            <IconButton
              aria-label={copyState === "copied" ? "Execution output copied" : copyState === "failed" ? "Could not copy execution output" : "Copy execution output"}
              title={copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy output"}
              size="xs"
              variant="ghost"
              color={copyState === "copied" ? "accent.green" : copyState === "failed" ? "accent.red" : undefined}
              onClick={copyOutput}
            >
              {copyState === "copied" ? <Check size={13} /> : <Copy size={13} />}
            </IconButton>
          )}
          {copyState !== "idle" && (
            <Text fontSize="xs" color={copyState === "copied" ? "accent.green" : "accent.red"} role="status" aria-live="polite">
              {copyState === "copied" ? "Copied" : "Copy failed"}
            </Text>
          )}
          <IconButton aria-label="Collapse console" title="Collapse console" size="xs" variant="ghost" onClick={onCollapse}>
            <PanelBottomClose size={14} />
          </IconButton>
        </HStack>
      </Flex>

      <Box flex={1} minH={0} overflow="hidden" display="flex" flexDirection="column">
        {activeTab === "results" && (
          <Box id="output-panel-results" role="tabpanel" aria-labelledby="output-tab-results" tabIndex={0} flex={1} overflow="auto" p={4}>
            {showStale && <StaleBanner reason={staleReason!} />}
            {isRunning && runningKind === "tests" ? (
              <RunningNotice detail="Compiling and running your test cases in an isolated sandbox." />
            ) : !output || run?.kind !== "tests" ? (
              <EmptyNotice title="No test results yet" detail="Run the test cases to compare your output with the expected output." />
            ) : (
              <Box opacity={showStale ? 0.55 : 1} transition="opacity 0.15s">
                <TestResults output={output} run={run} stacked={stacked} onSelectCase={onSelectCase} />
              </Box>
            )}
          </Box>
        )}

        {activeTab === "io" && (
          <Flex
            id="output-panel-io"
            role="tabpanel"
            aria-labelledby="output-tab-io"
            flex={1}
            minH={0}
            direction={stacked ? "column" : "row"}
            overflow={stacked ? "auto" : "hidden"}
          >
            <Flex
              direction="column"
              flex={stacked ? "none" : "0 0 40%"}
              minW={0}
              minH={stacked ? "160px" : 0}
              p={3}
              borderRightWidth={stacked ? 0 : "1px"}
              borderBottomWidth={stacked ? "1px" : 0}
              borderColor="border.subtle"
            >
              <Flex alignItems="center" justifyContent="space-between" gap={2} mb={2}>
                <Box minW={0}>
                  <Text id="program-input-label" display="block" fontSize="xs" fontWeight="700" color="text.secondary">
                    Custom input
                  </Text>
                  <Text fontSize="2xs" color="text.muted" truncate>Piped to standard input on a custom run.</Text>
                </Box>
                <Button
                  size="xs"
                  variant="subtle"
                  colorPalette="blue"
                  onClick={onRunCustom}
                  disabled={isRunning}
                  title="Run with custom input (Ctrl+Shift+Enter)"
                  flexShrink={0}
                >
                  <Play size={12} fill="currentColor" />
                  Run
                </Button>
              </Flex>
              <Textarea
                id="program-input"
                aria-labelledby="program-input-label"
                value={stdin}
                onChange={(event) => onStdinChange(event.target.value)}
                placeholder="Enter stdin"
                flex={1}
                minH="96px"
                fontFamily="mono"
                fontSize="sm"
                resize="none"
                spellCheck={false}
              />
            </Flex>

            <Box flex={1} minW={0} minH={stacked ? "160px" : 0} overflow="auto" p={3}>
              <CustomOutput
                output={run?.kind === "custom" ? output : null}
                isRunning={isRunning && runningKind === "custom"}
                staleReason={showStale && run?.kind === "custom" ? staleReason : null}
                onSaveAsTestCase={onSaveAsTestCase}
                savedCaseNumber={savedCaseNumber}
                hasTestRun={run?.kind === "tests" && Boolean(output)}
                onShowTests={() => setActiveTab("results")}
              />
            </Box>
          </Flex>
        )}

        {activeTab === "diagnostics" && (
          <Box id="output-panel-diagnostics" role="tabpanel" aria-labelledby="output-tab-diagnostics" tabIndex={0} flex={1} overflow="auto" p={4}>
            {errors.length === 0 && !output?.compileErrors ? (
              <Flex direction="column" alignItems="center" justifyContent="center" minH="120px" textAlign="center">
                <Box color="accent.green" opacity={0.35}><CheckCircle2 size={25} /></Box>
                <Text mt={2} fontSize="sm" fontWeight="700" color="text.secondary">No diagnostics</Text>
                <Text mt={1} fontSize="xs" color="text.muted">Diagnostics will appear here as you work.</Text>
              </Flex>
            ) : (
              <VStack gap={2} align="stretch">
                {errors.map((error, index) => (
                  <Flex
                    as="button"
                    key={`${error.line}:${error.column}:${index}`}
                    alignItems="center"
                    gap={3}
                    w="full"
                    p={3}
                    textAlign="left"
                    borderRadius="md"
                    _hover={{ bg: "bg.surface" }}
                    onClick={() => onNavigateDiagnostic?.(error.line, error.column)}
                  >
                    <Box color={error.severity === "error" ? "accent.red" : "accent.yellow"} flexShrink={0}>
                      {error.severity === "error" ? <XCircle size={14} /> : <AlertTriangle size={14} />}
                    </Box>
                    <Text fontSize="xs" fontFamily="mono" color="text.muted">{error.line}:{error.column}</Text>
                    <Text fontSize="sm" color="text.primary" truncate>{error.message}</Text>
                  </Flex>
                ))}
                {output?.compileErrors && output.compileErrorsList.length === 0 && (
                  <Box as="pre" m={0} p={3} overflowX="auto" borderRadius="md" bg="accent.red/10" border="1px solid" borderColor="accent.red/30" fontFamily="mono" fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
                    {output.compileErrors}
                  </Box>
                )}
              </VStack>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}

function StaleBanner({ reason }: { reason: string }) {
  return (
    <HStack mb={3} gap={2} px={3} py={2} borderRadius="md" bg="bg.surface" border="1px dashed" borderColor="border.default" color="text.muted" role="status">
      <History size={13} />
      <Text fontSize="xs" fontWeight="600">{reason}. Run again to refresh these results.</Text>
    </HStack>
  );
}

function RunningNotice({ detail }: { detail: string }) {
  return (
    <Flex alignItems="center" gap={3} minH="80px">
      <Loader2 size={18} className="animate-spin" color="currentColor" />
      <Box>
        <Text fontSize="sm" fontWeight="700" color="text.primary">Compiling and running</Text>
        <Text fontSize="xs" color="text.muted">{detail}</Text>
      </Box>
    </Flex>
  );
}

function EmptyNotice({ title, detail }: { title: string; detail: string }) {
  return (
    <Flex direction="column" alignItems="center" justifyContent="center" minH="100px" h="full" textAlign="center">
      <Terminal size={22} color="currentColor" opacity={0.2} />
      <Text mt={2} fontSize="sm" fontWeight="700" color="text.secondary">{title}</Text>
      <Text mt={1} fontSize="xs" color="text.muted" maxW="sm">{detail}</Text>
    </Flex>
  );
}

function CustomOutput({
  output,
  isRunning,
  staleReason,
  onSaveAsTestCase,
  savedCaseNumber,
  hasTestRun,
  onShowTests,
}: {
  output: RunOutput | null;
  isRunning: boolean;
  staleReason: string | null;
  onSaveAsTestCase?: () => void;
  savedCaseNumber?: number | null;
  hasTestRun: boolean;
  onShowTests: () => void;
}) {
  if (isRunning) return <RunningNotice detail="Running your program with the custom input." />;
  if (!output) {
    return (
      <Flex direction="column" alignItems="center" justifyContent="center" h="full" minH="100px" textAlign="center" gap={2}>
        <EmptyNotice title="Ready to run" detail="Run with custom input (Ctrl+Shift+Enter) to see standard output here." />
        {hasTestRun && (
          <Button size="xs" variant="ghost" colorPalette="blue" onClick={onShowTests}>
            <FlaskConical size={12} /> View test results
          </Button>
        )}
      </Flex>
    );
  }

  return (
    <Box>
      {staleReason && <StaleBanner reason={staleReason} />}
      <VStack gap={3} align="stretch" opacity={staleReason ? 0.55 : 1} transition="opacity 0.15s">
        {output.timedOut && <ResultNotice tone="warning" title="Time limit exceeded" detail="The process was stopped because it ran longer than the time limit." />}
        {output.exitCode !== 0 && !output.compileErrors && !output.timedOut && (
          <ResultNotice tone="error" title={`Runtime error (exit code ${output.exitCode})`} detail="The program exited with an error." />
        )}
        {output.compileErrors && (
          <ResultNotice tone="error" title="Compilation failed" detail="See the Diagnostics tab for details." />
        )}
        {output.stdout && (
          <Box>
            <Text mb={1.5} fontSize="xs" fontWeight="700" color="text.secondary">Standard output</Text>
            <Box as="pre" m={0} p={3} borderRadius="md" bg="bg.app" border="1px solid" borderColor="border.subtle" fontFamily="mono" fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
              {output.stdout}
            </Box>
          </Box>
        )}
        {output.stderr && (
          <Box>
            <Text mb={1.5} fontSize="xs" fontWeight="700" color="accent.red">Standard error</Text>
            <Box as="pre" m={0} p={3} overflowX="auto" borderRadius="md" bg="accent.red/10" border="1px solid" borderColor="accent.red/30" fontFamily="mono" fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
              {output.stderr}
            </Box>
          </Box>
        )}
        {!output.stdout && !output.stderr && !output.compileErrors && !output.timedOut && output.exitCode === 0 && (
          <ResultNotice tone="success" title="Run completed" detail="The program finished without producing output." />
        )}
      </VStack>
      {(onSaveAsTestCase || savedCaseNumber) && (
        <HStack mt={3} gap={2}>
          {savedCaseNumber ? (
            <HStack gap={1.5} color="accent.green" role="status" aria-live="polite">
              <Check size={13} />
              <Text fontSize="xs" fontWeight="600">Saved as case {savedCaseNumber}</Text>
            </HStack>
          ) : (
            <Button size="xs" variant="outline" onClick={onSaveAsTestCase} title="Add this input and output as a new test case">
              <Plus size={12} /> Save as test case
            </Button>
          )}
        </HStack>
      )}
    </Box>
  );
}

function TestResults({
  output,
  run,
  stacked,
  onSelectCase,
}: {
  output: RunOutput;
  run: RunRecord;
  stacked: boolean;
  onSelectCase: (index: number) => void;
}) {
  const details = (output.testResults?.details || []) as CaseDetail[];

  return (
    <VStack gap={3} align="stretch">
      {output.compileErrors && (
        <ResultNotice tone="error" title="Compilation failed" detail="No cases were run. See the Diagnostics tab for details." />
      )}
      {!output.compileErrors && !output.testResults && (
        <ResultNotice
          tone="error"
          title={output.timedOut ? "Time limit exceeded" : "Run failed"}
          detail={output.stderr || "The test run did not produce results."}
        />
      )}
      {details.map((detail, i) => {
        const caseIndex = run.caseIndices[i] ?? i;
        return (
          <CaseResultCard
            key={`${caseIndex}:${i}`}
            detail={detail}
            caseNumber={caseIndex + 1}
            stacked={stacked}
            onSelect={() => onSelectCase(caseIndex)}
          />
        );
      })}
      {output.testResults && output.stderr && (
        <Box>
          <Text mb={1.5} fontSize="xs" fontWeight="700" color="accent.red">Standard error</Text>
          <Box as="pre" m={0} p={3} overflowX="auto" borderRadius="md" bg="accent.red/10" border="1px solid" borderColor="accent.red/30" fontFamily="mono" fontSize="xs" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
            {output.stderr}
          </Box>
        </Box>
      )}
    </VStack>
  );
}

function CaseResultCard({
  detail,
  caseNumber,
  stacked,
  onSelect,
}: {
  detail: CaseDetail;
  caseNumber: number;
  stacked: boolean;
  onSelect: () => void;
}) {
  const [expanded, setExpanded] = useState(!detail.passed);
  useEffect(() => setExpanded(!detail.passed), [detail]);

  const tone = detail.passed ? "accent.green" : "accent.red";
  const title = detail.timedOut
    ? "Time limit exceeded"
    : detail.passed
      ? "passed"
      : typeof detail.exitCode === "number" && detail.exitCode !== 0
        ? "runtime error"
        : "wrong answer";
  const duration = formatDuration(detail.durationMs ?? undefined);

  return (
    <Box borderRadius="md" bg={`${tone}/10`} border="1px solid" borderColor={`${tone}/30`}>
      <Flex alignItems="center" gap={2} px={3} py={2}>
        <Flex
          as="button"
          bg="transparent"
          border="none"
          p={0}
          cursor="pointer"
          flex={1}
          minW={0}
          alignItems="center"
          gap={2.5}
          textAlign="left"
          onClick={onSelect}
          title={`Show case ${caseNumber} in the cases panel`}
          aria-label={`Case ${caseNumber} ${detail.timedOut ? "exceeded the time limit" : detail.passed ? "passed" : "failed"}. Show it in the cases panel.`}
          _hover={{ "& .case-title": { textDecoration: "underline" } }}
        >
          <Box color={tone} flexShrink={0}>
            {detail.timedOut ? <Clock size={15} /> : detail.passed ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
          </Box>
          <Text className="case-title" fontSize="sm" fontWeight="700" color={tone} truncate>
            Case {caseNumber} {detail.timedOut ? "· Time limit exceeded" : title}
          </Text>
        </Flex>
        <HStack gap={3} flexShrink={0} color="text.muted" fontSize="xs" fontFamily="mono">
          {typeof detail.exitCode === "number" && detail.exitCode !== 0 && !detail.timedOut && (
            <Text color="accent.red">exit {detail.exitCode}</Text>
          )}
          {duration && <Text>{duration}</Text>}
          <Button size="2xs" variant="ghost" onClick={() => setExpanded((open) => !open)} aria-expanded={expanded}>
            {expanded ? "Hide" : "Details"}
          </Button>
        </HStack>
      </Flex>

      {expanded && (
        <Box px={3} pb={3}>
          <OutputDiff expected={detail.expected} received={detail.actual} stacked={stacked} passed={detail.passed} />
          {detail.stderr && (
            <Box mt={3}>
              <Text mb={1} fontSize="xs" fontWeight="700" color="accent.red">Standard error</Text>
              <Box as="pre" m={0} p={2.5} maxH="160px" overflow="auto" borderRadius="sm" bg="accent.red/10" fontFamily="mono" fontSize="xs" whiteSpace="pre-wrap" overflowWrap="anywhere" color="text.primary">
                {detail.stderr}
              </Box>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

function splitLines(text: string): string[] {
  const normalized = (text ?? "").replace(/\r\n/g, "\n");
  return normalized.length === 0 ? [] : normalized.split("\n");
}

function firstDifference(expected: string[], received: string[]): number {
  const length = Math.max(expected.length, received.length);
  for (let i = 0; i < length; i++) {
    if (expected[i] !== received[i]) return i;
  }
  return -1;
}

function differenceHint(expected: string, received: string): string | null {
  if (expected === received) return null;
  const normalizeEol = (s: string) => s.replace(/\r\n/g, "\n");
  const a = normalizeEol(expected);
  const b = normalizeEol(received);
  if (a === b) return "Outputs differ only in line endings (CRLF vs LF).";
  if (a.replace(/\n+$/, "") === b.replace(/\n+$/, "")) return "Outputs differ only by a trailing newline.";
  const trimLines = (s: string) => s.split("\n").map((line) => line.trimEnd()).join("\n").trim();
  if (trimLines(a) === trimLines(b)) return "Outputs differ only in trailing whitespace.";
  const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
  if (collapse(a) === collapse(b)) return "Outputs differ only in whitespace or line breaks.";
  if (collapse(a).toLowerCase() === collapse(b).toLowerCase()) return "Outputs differ only in letter case.";
  return null;
}

function OutputDiff({ expected, received, stacked, passed }: { expected: string; received: string; stacked: boolean; passed: boolean }) {
  const expectedLines = splitLines(expected);
  const receivedLines = splitLines(received);
  const diffAt = passed ? -1 : firstDifference(expectedLines, receivedLines);
  const hint = passed ? null : differenceHint(expected ?? "", received ?? "");

  return (
    <Box>
      {hint && (
        <HStack mb={2} gap={1.5} px={2.5} py={1.5} borderRadius="sm" bg="accent.yellow/10" color="accent.yellow">
          <Info size={13} />
          <Text fontSize="xs" fontWeight="600">{hint}</Text>
        </HStack>
      )}
      {diffAt >= 0 && !hint && (
        <Text mb={2} fontSize="xs" color="text.muted">First difference on line {diffAt + 1}.</Text>
      )}
      <Flex gap={2} direction={stacked ? "column" : "row"}>
        <DiffColumn label="Expected" lines={expectedLines} highlight={diffAt} tone="accent.green" />
        <DiffColumn label="Received" lines={receivedLines} highlight={diffAt} tone="accent.red" emptyLabel="(no output)" />
      </Flex>
    </Box>
  );
}

function DiffColumn({ label, lines, highlight, tone, emptyLabel = "(empty)" }: { label: string; lines: string[]; highlight: number; tone: string; emptyLabel?: string }) {
  return (
    <Box flex={1} minW={0}>
      <Text mb={1} fontSize="xs" fontWeight="700" color="text.muted">{label}</Text>
      <Box
        as="pre"
        m={0}
        py={1.5}
        maxH="220px"
        overflow="auto"
        borderRadius="sm"
        bg="bg.app"
        border="1px solid"
        borderColor="border.subtle"
        fontFamily="mono"
        fontSize="xs"
        color="text.primary"
      >
        {lines.length === 0 ? (
          <Text as="span" display="block" px={2.5} color="text.muted" fontStyle="italic">{emptyLabel}</Text>
        ) : (
          lines.map((line, index) => {
            const isDiff = index === highlight;
            return (
              <Flex
                key={index}
                bg={isDiff ? `${tone}/15` : undefined}
                borderLeft="2px solid"
                borderColor={isDiff ? tone : "transparent"}
                aria-label={isDiff ? `First differing line, line ${index + 1}` : undefined}
              >
                <Box as="span" w="3ch" flexShrink={0} mr={2} textAlign="right" color="text.muted" userSelect="none" aria-hidden="true">
                  {index + 1}
                </Box>
                <Box as="span" flex={1} minW={0} pr={2} whiteSpace="pre-wrap" overflowWrap="anywhere">
                  {line.length ? line : " "}
                </Box>
              </Flex>
            );
          })
        )}
        {highlight >= lines.length && highlight >= 0 && lines.length > 0 && (
          <Flex bg={`${tone}/15`} borderLeft="2px solid" borderColor={tone}>
            <Box as="span" w="3ch" flexShrink={0} mr={2} textAlign="right" color="text.muted" aria-hidden="true">{lines.length + 1}</Box>
            <Box as="span" color="text.muted" fontStyle="italic">(missing line)</Box>
          </Flex>
        )}
      </Box>
    </Box>
  );
}

function ResultNotice({ tone, title, detail }: { tone: "success" | "warning" | "error"; title: string; detail: string }) {
  const colors = {
    success: { accent: "accent.green", background: "accent.green/10", border: "accent.green/30" },
    warning: { accent: "accent.yellow", background: "accent.yellow/10", border: "accent.yellow/30" },
    error: { accent: "accent.red", background: "accent.red/10", border: "accent.red/30" },
  }[tone];

  return (
    <Box p={3} borderRadius="md" bg={colors.background} border="1px solid" borderColor={colors.border}>
      <Text fontSize="sm" fontWeight="700" color={colors.accent}>{title}</Text>
      <Text mt={1} fontSize="xs" whiteSpace="pre-wrap" color="text.secondary">{detail}</Text>
    </Box>
  );
}

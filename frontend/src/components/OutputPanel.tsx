import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Keyboard,
  Loader2,
  Terminal,
  PanelBottomClose,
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
import type { ExecutionResult, LintError } from "../api";

interface OutputPanelProps {
  output: ExecutionResult | null;
  isRunning: boolean;
  stdin: string;
  onStdinChange: (stdin: string) => void;
  errors: LintError[];
  onCollapse: () => void;
  runtimeLabel: string;
  languageLabel: string;
  onNavigateDiagnostic?: (line: number, column?: number) => void;
}

type Tab = "results" | "diagnostics" | "stdin";
type CopyState = "idle" | "copied" | "failed";

export function OutputPanel({ output, isRunning, stdin, onStdinChange, errors, onCollapse, runtimeLabel, languageLabel, onNavigateDiagnostic }: OutputPanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("results");
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    if (output?.compileErrors) setActiveTab("diagnostics");
    else if (output || isRunning) setActiveTab("results");
  }, [isRunning, output]);

  useEffect(() => {
    if (copyState === "idle") return;
    const timeout = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timeout);
  }, [copyState]);

  const fullOutput = [output?.compileErrors, output?.stderr, output?.stdout].filter(Boolean).join("\n");
  const allTestsPassed = output?.testResults
    ? output.testResults.passed === output.testResults.total
    : false;

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(fullOutput);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <Box h="100%" display="flex" flexDirection="column" overflow="hidden" bg="bg.panel">
      <Flex
        alignItems="center"
        justifyContent="space-between"
        gap={5}
        px={4}
        h="52px"
        minH="52px"
        flexShrink={0}
        borderBottom="1px solid"
        borderColor="border.subtle"
      >
        <HStack gap={2} minW={0} overflowX="auto" role="tablist" aria-label="Execution details">
          {([
            ["results", "Results", Terminal],
            ["diagnostics", `Diagnostics${errors.length ? ` ${errors.length}` : ""}`, AlertCircle],
            ["stdin", "Input", Keyboard],
          ] as const).map(([tab, label, Icon]) => (
            <Button
              key={tab}
              id={`output-tab-${tab}`}
              role="tab"
              aria-controls={`output-panel-${tab}`}
              aria-selected={activeTab === tab}
              tabIndex={activeTab === tab ? 0 : -1}
              size="sm"
              px={3.5}
              variant={activeTab === tab ? "subtle" : "ghost"}
              colorPalette={activeTab === tab ? "blue" : "gray"}
              onClick={() => setActiveTab(tab)}
            >
              <Icon size={14} />
              {label}
            </Button>
          ))}
        </HStack>

        <HStack gap={3} flexShrink={0}>
          {isRunning && (
            <HStack gap={2} color="accent.blue" role="status" aria-live="polite">
              <Loader2 size={13} className="animate-spin" />
              <Text fontSize="xs" fontWeight="700">Running</Text>
            </HStack>
          )}
          {!isRunning && output?.testResults && (
            <Text fontSize="xs" fontWeight="700" color={allTestsPassed ? "accent.green" : "accent.yellow"}>
              {output.testResults.passed}/{output.testResults.total} passed
            </Text>
          )}
          {fullOutput && (
            <IconButton
              aria-label={copyState === "copied" ? "Execution output copied" : copyState === "failed" ? "Could not copy execution output" : "Copy execution output"}
              title={copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy output"}
              size="sm"
              variant="ghost"
              color={copyState === "copied" ? "accent.green" : copyState === "failed" ? "accent.red" : undefined}
              onClick={copyOutput}
            >
              {copyState === "copied" ? <Check size={14} /> : <Copy size={14} />}
            </IconButton>
          )}
          {copyState !== "idle" && (
            <Text fontSize="xs" color={copyState === "copied" ? "accent.green" : "accent.red"} role="status" aria-live="polite">
              {copyState === "copied" ? "Copied" : "Copy failed"}
            </Text>
          )}
          <IconButton aria-label="Collapse console" title="Collapse console" size="sm" variant="ghost" onClick={onCollapse}>
            <PanelBottomClose size={15} />
          </IconButton>
        </HStack>
      </Flex>

      <Box flex={1} overflow="auto">
        {activeTab === "results" && (
          <Box id="output-panel-results" role="tabpanel" aria-labelledby="output-tab-results" tabIndex={0} p={5}>
            {isRunning ? (
              <Flex alignItems="center" gap={3} minH="100px">
                <Loader2 size={18} className="animate-spin" color="currentColor" />
                <Box>
                  <Text fontSize="sm" fontWeight="700" color="text.primary">Compiling and running</Text>
                  <Text fontSize="xs" color="text.muted">Executing {languageLabel} with {runtimeLabel} in an isolated sandbox.</Text>
                </Box>
              </Flex>
            ) : !output ? (
              <Flex direction="column" alignItems="center" justifyContent="center" minH="120px" textAlign="center">
                <Terminal size={25} color="currentColor" opacity={0.2} />
                <Text mt={2} fontSize="sm" fontWeight="700" color="text.secondary">Ready to run</Text>
                <Text mt={1} fontSize="xs" color="text.muted">Run the active problem to see results here.</Text>
              </Flex>
            ) : (
              <VStack gap={4} align="stretch">
                {output.timedOut && <ResultNotice tone="warning" title="Execution timed out" detail="The process exceeded the 30 second limit." />}
                {output.exitCode !== 0 && !output.compileErrors && (
                  <ResultNotice tone="error" title="Runtime error" detail="The program exited with an error." />
                )}
                {output.testResults?.details.map((detail, index) => (
                  <Flex
                    key={index}
                    alignItems="flex-start"
                    gap={3}
                    p={4}
                    borderRadius="md"
                    bg={detail.passed ? "accent.green/10" : "accent.red/10"}
                    border="1px solid"
                    borderColor={detail.passed ? "accent.green/30" : "accent.red/30"}
                  >
                    <Box color={detail.passed ? "accent.green" : "accent.red"} flexShrink={0}>
                      {detail.passed ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                    </Box>
                    <Box minW={0} flex={1}>
                      <Text fontSize="sm" fontWeight="700" color={detail.passed ? "accent.green" : "accent.red"}>
                        Case {index + 1} {detail.passed ? "passed" : "failed"}
                      </Text>
                      {!detail.passed && (
                        <VStack mt={3} gap={3} align="stretch" fontFamily="mono" fontSize="xs">
                          <Box>
                            <Text mb={1} color="text.muted">Expected</Text>
                            <Box as="pre" m={0} p={2.5} overflowX="auto" whiteSpace="pre-wrap" overflowWrap="anywhere" borderRadius="sm" bg="accent.green/10" color="accent.green">{detail.expected}</Box>
                          </Box>
                          <Box>
                            <Text mb={1} color="text.muted">Received</Text>
                            <Box as="pre" m={0} p={2.5} overflowX="auto" whiteSpace="pre-wrap" overflowWrap="anywhere" borderRadius="sm" bg="accent.red/10" color="accent.red">{detail.actual}</Box>
                          </Box>
                        </VStack>
                      )}
                    </Box>
                  </Flex>
                ))}
                {output.stdout && !output.testResults && (
                  <Box as="pre" p={3} borderRadius="md" bg="bg.app" border="1px solid" borderColor="border.subtle" fontFamily="mono" fontSize="sm" whiteSpace="pre-wrap" color="text.primary">
                    {output.stdout}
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
                {!output.stdout && !output.stderr && !output.testResults && !output.compileErrors && (
                  <ResultNotice tone="success" title="Run completed" detail="The program finished without producing output." />
                )}
              </VStack>
            )}
          </Box>
        )}

        {activeTab === "diagnostics" && (
          <Box id="output-panel-diagnostics" role="tabpanel" aria-labelledby="output-tab-diagnostics" tabIndex={0} p={4}>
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

        {activeTab === "stdin" && (
          <Box id="output-panel-stdin" role="tabpanel" aria-labelledby="output-tab-stdin" tabIndex={0} p={5}>
            <Text id="program-input-label" display="block" mb={1.5} fontSize="xs" fontWeight="700" color="text.secondary">
              Console input
            </Text>
            <Text mb={3} fontSize="xs" color="text.muted">This text is piped to the program's standard input when it runs.</Text>
            <Textarea
              id="program-input"
              aria-labelledby="program-input-label"
              value={stdin}
              onChange={(event) => onStdinChange(event.target.value)}
              placeholder="Enter stdin"
              minH="120px"
              fontFamily="mono"
              fontSize="sm"
              resize="vertical"
              spellCheck={false}
            />
          </Box>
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

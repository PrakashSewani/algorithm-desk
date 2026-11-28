import { CircleAlert, Clock, Cloud, FileCode2, FlaskConical } from "lucide-react";
import { Flex, HStack, Text } from "@chakra-ui/react";

interface StatusBarProps {
  hasDocument: boolean;
  isDirty: boolean;
  isSaving: boolean;
  errorCount: number;
  testCount: number;
  languageLabel: string;
  runtimeLabel: string;
  saveError?: string;
  /** Passing cases against the current code, when any case has a result. */
  caseSummary?: { passed: number; total: number; failed: number } | null;
  /** Formatted duration of the last run, e.g. "84 ms". */
  lastRunDuration?: string | null;
  /** True when the last run no longer reflects the current code / input. */
  lastRunStale?: boolean;
}

export function StatusBar({
  hasDocument,
  isDirty,
  isSaving,
  errorCount,
  testCount,
  languageLabel,
  runtimeLabel,
  saveError,
  caseSummary,
  lastRunDuration,
  lastRunStale = false,
}: StatusBarProps) {
  const saveLabel = !hasDocument
    ? "No problem open"
    : saveError
      ? "Save failed"
      : isSaving
        ? "Saving changes"
        : isDirty
          ? "Unsaved changes"
          : "Changes saved";

  const caseColor = !caseSummary
    ? "text.muted"
    : caseSummary.failed > 0
      ? "accent.red"
      : caseSummary.passed === caseSummary.total
        ? "accent.green"
        : "text.muted";

  return (
    <Flex
      alignItems="center"
      justifyContent="space-between"
      gap={4}
      px={{ base: 3, md: 5 }}
      h={7}
      flexShrink={0}
      userSelect="none"
      bg="bg.panel"
      borderTop="1px solid"
      borderColor="border.subtle"
    >
      <HStack gap={2.5} minW={0} color={saveError ? "accent.red" : isSaving || isDirty ? "accent.yellow" : "text.muted"} role="status" aria-live="polite" aria-atomic="true">
        {hasDocument ? <Cloud size={12} /> : <FileCode2 size={12} />}
        <Text fontSize="xs" truncate>{saveLabel}</Text>
      </HStack>

      {hasDocument && (
        <HStack gap={{ base: 3, md: 5 }} minW={0}>
          {lastRunDuration && (
            <HStack gap={1.5} color="text.muted" opacity={lastRunStale ? 0.6 : 1} title={lastRunStale ? "Last run time (out of date)" : "Last run time"}>
              <Clock size={12} />
              <Text fontSize="xs" fontFamily="mono">{lastRunDuration}</Text>
            </HStack>
          )}
          <HStack gap={2} color={errorCount > 0 ? "accent.red" : "text.muted"}>
            <CircleAlert size={12} />
            <Text fontSize="xs">{errorCount} diagnostic{errorCount === 1 ? "" : "s"}</Text>
          </HStack>
          <HStack gap={2} color={caseColor} display={{ base: "none", sm: "flex" }}>
            <FlaskConical size={12} />
            <Text fontSize="xs">
              {caseSummary
                ? `${caseSummary.passed}/${caseSummary.total} passed`
                : `${testCount} case${testCount === 1 ? "" : "s"}`}
            </Text>
          </HStack>
          <Text fontSize="xs" color="text.muted" fontFamily="mono" truncate display={{ base: "none", md: "block" }}>
            {languageLabel} · {runtimeLabel}
          </Text>
        </HStack>
      )}
    </Flex>
  );
}

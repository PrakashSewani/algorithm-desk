import { CircleAlert, Cloud, FileCode2, FlaskConical } from "lucide-react";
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
}

export function StatusBar({ hasDocument, isDirty, isSaving, errorCount, testCount, languageLabel, runtimeLabel, saveError }: StatusBarProps) {
  const saveLabel = !hasDocument
    ? "No problem open"
    : saveError
      ? "Save failed"
      : isSaving
        ? "Saving changes"
        : isDirty
          ? "Unsaved changes"
          : "Changes saved";

  return (
    <Flex
      alignItems="center"
      justifyContent="space-between"
      px={5}
      h={8}
      flexShrink={0}
      userSelect="none"
      bg="bg.panel"
      borderTop="1px solid"
      borderColor="border.subtle"
    >
      <HStack gap={2.5} color={saveError ? "accent.red" : isSaving || isDirty ? "accent.yellow" : "text.muted"} role="status" aria-live="polite" aria-atomic="true">
        {hasDocument ? <Cloud size={12} /> : <FileCode2 size={12} />}
        <Text fontSize="xs">{saveLabel}</Text>
      </HStack>

      {hasDocument && (
        <HStack gap={6}>
          <Text fontSize="xs" color="text.muted" display={{ base: "none", md: "block" }}>{languageLabel} / {runtimeLabel}</Text>
          <HStack gap={2} color={errorCount > 0 ? "accent.red" : "text.muted"}>
            <CircleAlert size={12} />
            <Text fontSize="xs">{errorCount} diagnostic{errorCount === 1 ? "" : "s"}</Text>
          </HStack>
          <HStack gap={2} color="text.muted" display={{ base: "none", sm: "flex" }}>
            <FlaskConical size={12} />
            <Text fontSize="xs">{testCount} case{testCount === 1 ? "" : "s"}</Text>
          </HStack>
        </HStack>
      )}
    </Flex>
  );
}

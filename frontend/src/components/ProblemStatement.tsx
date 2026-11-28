import { useEffect, useId, useRef, useState } from "react";
import { Box, Button, Flex, HStack, Text } from "@chakra-ui/react";
import { Eye, FileText, ListPlus, Pencil } from "lucide-react";
import type { TestCase } from "../api";
import { Markdown } from "../markdown";
import { extractCasesFromStatement } from "../statementCases";

export interface ProblemStatementProps {
  /** Markdown source. */
  statement: string;
  onChange: (statement: string) => void;
  /** Called with the cases parsed from Input:/Output: examples. Only called when at least one case was found. */
  onExtractCases: (cases: TestCase[]) => void;
  /** Start in edit mode (e.g. when the statement is empty). Defaults to `statement === ""`. */
  defaultEditing?: boolean;
  readOnly?: boolean;
}

const PLACEHOLDER = `# Two Sum

Given an array of integers \`nums\` and an integer \`target\`, return the indices of the two numbers that add up to \`target\`.

## Example 1

Input:
\`\`\`
4 9
2 7 11 15
\`\`\`
Output:
\`\`\`
0 1
\`\`\``;

export function ProblemStatement({ statement, onChange, onExtractCases, defaultEditing, readOnly = false }: ProblemStatementProps) {
  const [editing, setEditing] = useState(defaultEditing ?? (!readOnly && statement.trim() === ""));
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const editorId = useId();

  useEffect(() => {
    setFeedback(null);
  }, [statement]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const handleExtract = () => {
    const cases = extractCasesFromStatement(statement);
    if (cases.length === 0) {
      setFeedback({ text: "No Input:/Output: examples found.", tone: "warn" });
      return;
    }
    onExtractCases(cases);
    setFeedback({ text: `Extracted ${cases.length} case${cases.length === 1 ? "" : "s"}.`, tone: "ok" });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setEditing(false);
    }
  };

  return (
    <Flex direction="column" h="100%" minH={0} bg="bg.panel" aria-labelledby={titleId} role="region">
      <Flex alignItems="center" justifyContent="space-between" gap={2} px={3} h="38px" flexShrink={0} borderBottom="1px solid" borderColor="border.subtle">
        <HStack gap={1.5} minW={0}>
          <Box color="text.muted" aria-hidden="true"><FileText size={14} /></Box>
          <Text id={titleId} fontSize="xs" fontWeight="700" color="text.primary">Statement</Text>
        </HStack>
        <HStack gap={1}>
          <Button size="2xs" variant="ghost" color="text.muted" onClick={handleExtract} disabled={!statement.trim()} title="Create test cases from the Input:/Output: examples">
            <ListPlus size={13} />
            Extract cases
          </Button>
          {!readOnly && (
            <Button
              size="2xs"
              variant={editing ? "subtle" : "ghost"}
              color={editing ? "text.primary" : "text.muted"}
              onClick={() => setEditing((value) => !value)}
              aria-pressed={editing}
              title={editing ? "Show preview (Esc)" : "Edit statement"}
            >
              {editing ? <Eye size={13} /> : <Pencil size={13} />}
              {editing ? "Preview" : "Edit"}
            </Button>
          )}
        </HStack>
      </Flex>

      {feedback && (
        <Text role="status" px={3} py={1.5} fontSize="2xs" color={feedback.tone === "ok" ? "accent.green" : "accent.yellow"} borderBottom="1px solid" borderColor="border.subtle">
          {feedback.text}
        </Text>
      )}

      <Box flex={1} minH={0} overflowY="auto" p={3}>
        {editing && !readOnly ? (
          <>
            <label htmlFor={editorId} className="sr-only">Problem statement (Markdown)</label>
            <textarea
              id={editorId}
              ref={textareaRef}
              className="ad-textarea"
              value={statement}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={PLACEHOLDER}
              spellCheck
            />
            <Text mt={1.5} fontSize="2xs" color="text.muted">
              Markdown: # headings, **bold**, *italic*, `code`, ``` fenced blocks, - lists. Esc to preview.
            </Text>
          </>
        ) : statement.trim() ? (
          <Markdown source={statement} />
        ) : (
          <Flex direction="column" alignItems="center" justifyContent="center" h="full" minH="120px" textAlign="center" gap={2}>
            <Text fontSize="xs" color="text.muted">No statement yet.</Text>
            {!readOnly && (
              <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
                <Pencil size={12} />
                Write one
              </Button>
            )}
          </Flex>
        )}
      </Box>
    </Flex>
  );
}

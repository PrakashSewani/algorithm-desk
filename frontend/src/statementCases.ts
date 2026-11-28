import type { TestCase } from "./api";
import { isClosingFence } from "./markdown";

// Pulls example test cases out of a Markdown problem statement.
//
// Recognised shapes:
//   1. Labelled values — "Input: ...", "**Input:**", "- Output: `3`", with the value
//      either on the same line, on following lines, or in a fenced block below.
//   2. Example sections without labels — an "Example" heading (or a bold
//      "**Example 1:**" line) followed by two fenced blocks: input, then output.

const LABEL = /^[\s>]*(?:[-*+]\s+)?(?:\*\*|__)?\s*(input|output|explanation|constraints?|note)\s*(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*)$/i;
const OPEN_FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const EXAMPLE_HEADING = /^\s{0,3}(?:#{1,6}\s+|(?:\*\*|__))\s*(?:example|sample)\b/i;
const HEADING = /^\s{0,3}#{1,6}\s/;

function cleanValue(lines: string[]): string {
  // Trim blank edges, then unwrap a value that is entirely `inline code`.
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  const value = lines.slice(start, end).join("\n");
  const inline = value.trim().match(/^`([^`]*)`$/);
  return inline ? inline[1] : value.replace(/\s+$/, "");
}

function splitSections(lines: string[]): { isExample: boolean; lines: string[] }[] {
  const sections: { isExample: boolean; lines: string[] }[] = [{ isExample: false, lines: [] }];
  let inFence: string | null = null;
  for (const line of lines) {
    if (inFence) {
      if (isClosingFence(line, inFence)) inFence = null;
      sections[sections.length - 1].lines.push(line);
      continue;
    }
    const fence = line.match(OPEN_FENCE);
    if (fence) inFence = fence[1];
    else if (EXAMPLE_HEADING.test(line)) {
      sections.push({ isExample: true, lines: [] });
      continue;
    } else if (HEADING.test(line)) {
      sections.push({ isExample: false, lines: [line] });
      continue;
    }
    sections[sections.length - 1].lines.push(line);
  }
  return sections;
}

function labelledCases(lines: string[]): TestCase[] {
  const cases: TestCase[] = [];
  let current: "input" | "output" | null = null;
  let input: string[] | null = null;
  let output: string[] | null = null;
  let inFence: string | null = null;
  let fenceBelongsTo: "input" | "output" | null = null;

  const flush = () => {
    if (input && output) {
      const inputValue = cleanValue(input);
      const outputValue = cleanValue(output);
      if (inputValue || outputValue) cases.push({ input: inputValue, expectedOutput: outputValue });
    }
    input = null;
    output = null;
    current = null;
  };

  for (const line of lines) {
    if (inFence) {
      if (isClosingFence(line, inFence)) {
        inFence = null;
        // A fenced output block ends the value.
        if (fenceBelongsTo === "output") current = null;
        fenceBelongsTo = null;
        continue;
      }
      if (fenceBelongsTo === "input") input?.push(line);
      else if (fenceBelongsTo === "output") output?.push(line);
      continue;
    }

    const fence = line.match(OPEN_FENCE);
    if (fence) {
      inFence = fence[1];
      fenceBelongsTo = current;
      // A fence replaces any same-line value only if that value was empty.
      continue;
    }

    const label = line.match(LABEL);
    if (label) {
      const kind = label[1].toLowerCase();
      const rest = label[2].replace(/(?:\*\*|__)\s*$/, "");
      if (kind === "input") {
        flush();
        current = "input";
        input = rest ? [rest] : [];
      } else if (kind === "output") {
        if (input === null) {
          current = null;
          continue;
        }
        current = "output";
        output = rest ? [rest] : [];
      } else {
        // Explanation / Constraints / Note close the current example.
        flush();
      }
      continue;
    }

    if (HEADING.test(line)) {
      flush();
      continue;
    }

    if (!line.trim()) {
      if (current === "output" && output && output.some((item) => item.trim())) current = null;
      continue;
    }

    if (current === "input") input?.push(line.replace(/^\s*>\s?/, ""));
    else if (current === "output") output?.push(line.replace(/^\s*>\s?/, ""));
  }
  flush();
  return cases;
}

function fencedBlocks(lines: string[]): string[] {
  const blocks: string[] = [];
  let inFence: string | null = null;
  let body: string[] = [];
  for (const line of lines) {
    if (inFence) {
      if (isClosingFence(line, inFence)) {
        blocks.push(cleanValue(body));
        inFence = null;
        body = [];
      } else body.push(line);
      continue;
    }
    const fence = line.match(OPEN_FENCE);
    if (fence) inFence = fence[1];
  }
  return blocks;
}

export function extractCasesFromStatement(markdown: string): TestCase[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const cases: TestCase[] = [];
  for (const section of splitSections(lines)) {
    const labelled = labelledCases(section.lines);
    if (labelled.length) {
      cases.push(...labelled);
    } else if (section.isExample) {
      const blocks = fencedBlocks(section.lines);
      for (let i = 0; i + 1 < blocks.length; i += 2) cases.push({ input: blocks[i], expectedOutput: blocks[i + 1] });
    }
  }
  const seen = new Set<string>();
  return cases.filter((testCase) => {
    const key = `${testCase.input}\u0000${testCase.expectedOutput}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

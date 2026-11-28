import { useEffect, useId, useRef, useState } from "react";
import { Box, Flex, Text, chakra } from "@chakra-ui/react";
import { Clock, Tag, X } from "lucide-react";
import type { Difficulty } from "../api";

export interface ProblemMeta {
  difficulty: Difficulty | null;
  tags: string[];
  /** Per-case time limit in ms; null = server default. */
  timeLimitMs: number | null;
}

export interface ProblemMetaBarProps {
  value: ProblemMeta;
  onChange: (next: ProblemMeta) => void;
  /** Shown as the placeholder when timeLimitMs is null. */
  defaultTimeLimitMs?: number;
  /** Upper clamp for the time limit (server clamps to [100, 30000]). */
  maxTimeLimitMs?: number;
  disabled?: boolean;
}

const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 30;
const MIN_TIME_LIMIT = 100;

const DIFFICULTY_COLOR: Record<Difficulty, string> = {
  easy: "var(--chakra-colors-accent-green)",
  medium: "var(--chakra-colors-accent-yellow)",
  hard: "var(--chakra-colors-accent-red)",
};

export function ProblemMetaBar({ value, onChange, defaultTimeLimitMs, maxTimeLimitMs = 30000, disabled = false }: ProblemMetaBarProps) {
  const [tagDraft, setTagDraft] = useState("");
  const [tagMessage, setTagMessage] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState(value.timeLimitMs === null ? "" : String(value.timeLimitMs));
  const tagInputRef = useRef<HTMLInputElement>(null);
  const difficultyId = useId();
  const tagsId = useId();
  const limitId = useId();
  const tagHelpId = useId();

  useEffect(() => {
    setLimitDraft(value.timeLimitMs === null ? "" : String(value.timeLimitMs));
  }, [value.timeLimitMs]);

  const addTags = (raw: string) => {
    const next = [...value.tags];
    let message: string | null = null;
    for (const part of raw.split(",")) {
      const tag = part.trim().toLowerCase();
      if (!tag) continue;
      if (tag.length > MAX_TAG_LENGTH) {
        message = `Tags can be at most ${MAX_TAG_LENGTH} characters.`;
        continue;
      }
      if (next.includes(tag)) continue;
      if (next.length >= MAX_TAGS) {
        message = `At most ${MAX_TAGS} tags.`;
        break;
      }
      next.push(tag);
    }
    setTagMessage(message);
    if (next.length !== value.tags.length) onChange({ ...value, tags: next });
  };

  const removeTag = (tag: string) => {
    onChange({ ...value, tags: value.tags.filter((item) => item !== tag) });
    setTagMessage(null);
    tagInputRef.current?.focus();
  };

  const commitLimit = () => {
    const trimmed = limitDraft.trim();
    if (!trimmed) {
      if (value.timeLimitMs !== null) onChange({ ...value, timeLimitMs: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setLimitDraft(value.timeLimitMs === null ? "" : String(value.timeLimitMs));
      return;
    }
    const clamped = Math.min(maxTimeLimitMs, Math.max(MIN_TIME_LIMIT, Math.round(parsed)));
    setLimitDraft(String(clamped));
    if (clamped !== value.timeLimitMs) onChange({ ...value, timeLimitMs: clamped });
  };

  return (
    <Flex alignItems="center" gap={2} px={3} minH="34px" py={1} flexWrap="wrap" bg="bg.panel" borderBottom="1px solid" borderColor="border.subtle" role="group" aria-label="Problem details">
      <label htmlFor={difficultyId} className="sr-only">Difficulty</label>
      <select
        id={difficultyId}
        className="ide-select ide-select--compact"
        style={{ height: 26, minWidth: 104, color: value.difficulty ? DIFFICULTY_COLOR[value.difficulty] : undefined, fontWeight: value.difficulty ? 600 : undefined }}
        value={value.difficulty ?? ""}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, difficulty: (event.target.value || null) as Difficulty | null })}
      >
        <option value="">No difficulty</option>
        <option value="easy">Easy</option>
        <option value="medium">Medium</option>
        <option value="hard">Hard</option>
      </select>

      <Flex
        alignItems="center"
        gap={1}
        flex={1}
        minW="160px"
        minH="26px"
        px={1.5}
        flexWrap="wrap"
        borderRadius="6px"
        border="1px solid"
        borderColor="border.default"
        bg="bg.app"
        cursor="text"
        onClick={() => tagInputRef.current?.focus()}
        _focusWithin={{ borderColor: "accent.blue" }}
      >
        <Box color="text.muted" aria-hidden="true" display="flex"><Tag size={12} /></Box>
        {value.tags.map((tag) => (
          <Flex key={tag} as="span" alignItems="center" gap={0.5} pl={1.5} pr={0.5} h="18px" borderRadius="sm" bg="bg.elevated" fontSize="2xs" color="text.secondary">
            {tag}
            <chakra.button
              type="button"
              display="inline-flex"
              alignItems="center"
              justifyContent="center"
              w="14px"
              h="14px"
              borderRadius="sm"
              color="text.muted"
              _hover={{ color: "text.primary", bg: "bg.hover" }}
              aria-label={`Remove tag ${tag}`}
              disabled={disabled}
              onClick={(event: React.MouseEvent) => {
                event.stopPropagation();
                removeTag(tag);
              }}
            >
              <X size={10} />
            </chakra.button>
          </Flex>
        ))}
        <label htmlFor={tagsId} className="sr-only">Add tag</label>
        <input
          id={tagsId}
          ref={tagInputRef}
          type="text"
          value={tagDraft}
          disabled={disabled || value.tags.length >= MAX_TAGS}
          placeholder={value.tags.length ? "" : "Add tags"}
          aria-describedby={tagMessage ? tagHelpId : undefined}
          maxLength={MAX_TAG_LENGTH * 4}
          onChange={(event) => {
            const text = event.target.value;
            if (text.includes(",")) {
              addTags(text);
              setTagDraft("");
            } else setTagDraft(text);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addTags(tagDraft);
              setTagDraft("");
            } else if (event.key === "Backspace" && !tagDraft && value.tags.length) {
              event.preventDefault();
              onChange({ ...value, tags: value.tags.slice(0, -1) });
            }
          }}
          onBlur={() => {
            if (tagDraft.trim()) {
              addTags(tagDraft);
              setTagDraft("");
            }
          }}
          style={{ flex: 1, minWidth: 60, background: "transparent", border: 0, outline: "none", color: "inherit", fontSize: 12, height: 22 }}
        />
      </Flex>
      {tagMessage && <Text id={tagHelpId} role="status" fontSize="2xs" color="accent.yellow">{tagMessage}</Text>}

      <Flex alignItems="center" gap={1} title="Per-case time limit in milliseconds (blank = server default)">
        <Box color="text.muted" aria-hidden="true" display="flex"><Clock size={12} /></Box>
        <label htmlFor={limitId} className="sr-only">Time limit per case in milliseconds</label>
        <input
          id={limitId}
          type="number"
          inputMode="numeric"
          min={MIN_TIME_LIMIT}
          max={maxTimeLimitMs}
          step={100}
          value={limitDraft}
          disabled={disabled}
          placeholder={defaultTimeLimitMs ? String(defaultTimeLimitMs) : "default"}
          onChange={(event) => setLimitDraft(event.target.value)}
          onBlur={commitLimit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitLimit();
            }
          }}
          className="ide-select ide-select--compact"
          style={{ width: 84, height: 26, fontFamily: "var(--font-mono)" }}
        />
        <Text fontSize="2xs" color="text.muted" aria-hidden="true">ms</Text>
      </Flex>
    </Flex>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Flex, IconButton, Text } from "@chakra-ui/react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { readTimerElapsed, writeTimerElapsed } from "../prefs";

export interface PracticeTimerProps {
  /** Stable key for the open problem, e.g. "Collection/Problem". null hides the timer. */
  problemKey: string | null;
}

export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Start/pause/reset stopwatch per problem. Elapsed time is persisted per problem key.
 * Switching problems (or leaving the page) pauses the running timer and stores its time.
 */
export function PracticeTimer({ problemKey }: PracticeTimerProps) {
  const [baseElapsed, setBaseElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const stateRef = useRef({ key: problemKey, base: 0, startedAt: null as number | null });

  const currentElapsed = () => {
    const { base, startedAt: since } = stateRef.current;
    return base + (since === null ? 0 : Date.now() - since);
  };

  const persist = useCallback(() => {
    const { key } = stateRef.current;
    if (key) writeTimerElapsed(key, currentElapsed());
  }, []);

  // Load (and pause the previous problem's timer) whenever the problem changes.
  useEffect(() => {
    const base = problemKey ? readTimerElapsed(problemKey) : 0;
    stateRef.current = { key: problemKey, base, startedAt: null };
    setBaseElapsed(base);
    setStartedAt(null);
    return () => {
      persist();
    };
  }, [problemKey, persist]);

  useEffect(() => {
    if (startedAt === null) return;
    const interval = window.setInterval(() => setTick((value) => value + 1), 1000);
    const save = window.setInterval(persist, 15000);
    return () => {
      window.clearInterval(interval);
      window.clearInterval(save);
    };
  }, [startedAt, persist]);

  useEffect(() => {
    const onHide = () => persist();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onHide);
    };
  }, [persist]);

  if (!problemKey) return null;

  const running = startedAt !== null;
  const elapsed = baseElapsed + (running ? Date.now() - startedAt : 0);

  const toggle = () => {
    if (running) {
      const next = currentElapsed();
      stateRef.current = { ...stateRef.current, base: next, startedAt: null };
      setBaseElapsed(next);
      setStartedAt(null);
      writeTimerElapsed(problemKey, next);
    } else {
      const now = Date.now();
      stateRef.current = { ...stateRef.current, startedAt: now };
      setStartedAt(now);
    }
  };

  const reset = () => {
    stateRef.current = { ...stateRef.current, base: 0, startedAt: null };
    setBaseElapsed(0);
    setStartedAt(null);
    writeTimerElapsed(problemKey, 0);
  };

  return (
    <Flex
      alignItems="center"
      gap={0.5}
      h="28px"
      pl={2}
      pr={0.5}
      borderRadius="md"
      border="1px solid"
      borderColor={running ? "accent.blue/50" : "border.subtle"}
      bg="bg.surface"
      role="group"
      aria-label="Practice timer"
    >
      <Box color={running ? "accent.blue" : "text.muted"} display="flex" aria-hidden="true"><Timer size={13} /></Box>
      <Text
        fontSize="xs"
        fontFamily="mono"
        color={running ? "text.primary" : "text.secondary"}
        minW="42px"
        textAlign="center"
        role="timer"
        aria-live="off"
        aria-label={`Elapsed ${formatElapsed(elapsed)}`}
      >
        {formatElapsed(elapsed)}
      </Text>
      <IconButton aria-label={running ? "Pause timer" : "Start timer"} title={running ? "Pause" : "Start"} size="2xs" variant="ghost" color="text.muted" onClick={toggle}>
        {running ? <Pause size={12} /> : <Play size={12} />}
      </IconButton>
      <IconButton aria-label="Reset timer" title="Reset" size="2xs" variant="ghost" color="text.muted" onClick={reset} disabled={elapsed === 0 && !running}>
        <RotateCcw size={12} />
      </IconButton>
    </Flex>
  );
}

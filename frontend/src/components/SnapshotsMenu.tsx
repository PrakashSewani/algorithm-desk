import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import { Camera, History, RotateCcw, Trash2, Undo2 } from "lucide-react";
import type { Snapshot } from "../api";

export interface SnapshotsMenuProps {
  snapshots: Snapshot[];
  onCreate: (label: string) => void | Promise<void>;
  onRestore: (snapshot: Snapshot) => void;
  onDelete: (id: string) => void;
  onResetTemplate: () => void;
  disabled?: boolean;
}

export function formatRelativeTime(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const seconds = Math.round((now - time) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(time).toLocaleDateString();
}

type Pending = { kind: "restore"; snapshot: Snapshot } | { kind: "reset" } | null;

export function SnapshotsMenu({ snapshots, onCreate, onRestore, onDelete, onResetTemplate, disabled = false }: SnapshotsMenuProps) {
  return (
    <Popover style={{ position: "relative" }}>
      <PopoverButton as={Fragment}>
        <Button
          size="xs"
          variant="ghost"
          color="text.muted"
          disabled={disabled}
          title="Snapshots"
          aria-label={`Snapshots (${snapshots.length})`}
        >
          <History size={14} />
          <Text as="span" fontSize="2xs" fontFamily="mono">{snapshots.length}</Text>
        </Button>
      </PopoverButton>
      <PopoverPanel anchor="bottom end" className="ad-popover" focus>
        {({ close }) => (
          <SnapshotsPanel
            snapshots={snapshots}
            onCreate={onCreate}
            onRestore={(snapshot) => {
              onRestore(snapshot);
              close();
            }}
            onDelete={onDelete}
            onResetTemplate={() => {
              onResetTemplate();
              close();
            }}
          />
        )}
      </PopoverPanel>
    </Popover>
  );
}

function SnapshotsPanel({ snapshots, onCreate, onRestore, onDelete, onResetTemplate }: Omit<SnapshotsMenuProps, "disabled">) {
  const [labelDraft, setLabelDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const labelId = useId();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const drafting = labelDraft !== null;
  useEffect(() => {
    if (drafting) inputRef.current?.focus();
  }, [drafting]);

  const sorted = [...snapshots].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const save = async () => {
    if (saving || labelDraft === null) return;
    const label = labelDraft.trim() || `Snapshot ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    setSaving(true);
    setError(null);
    try {
      await onCreate(label.slice(0, 80));
      setLabelDraft(null);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not save the snapshot.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box role="dialog" aria-labelledby={titleId} onKeyDown={(event) => {
      if (event.key === "Escape" && (pending || labelDraft !== null)) {
        // First Esc cancels the inline step instead of closing the popover.
        event.stopPropagation();
        event.preventDefault();
        setPending(null);
        setLabelDraft(null);
      }
    }}>
      <Flex alignItems="center" justifyContent="space-between" px={3} py={2.5} borderBottom="1px solid" borderColor="border.subtle">
        <Text id={titleId} fontSize="xs" fontWeight="700" color="text.primary">Snapshots</Text>
        {labelDraft === null && (
          <Button size="2xs" variant="subtle" colorPalette="blue" onClick={() => { setLabelDraft(""); setPending(null); }}>
            <Camera size={12} />
            Save snapshot
          </Button>
        )}
      </Flex>

      {labelDraft !== null && (
        <Box as="form" px={3} py={2.5} borderBottom="1px solid" borderColor="border.subtle" onSubmit={(event: React.FormEvent) => { event.preventDefault(); void save(); }}>
          <label htmlFor={labelId}>
            <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" mb={1} color="text.muted">Label</Text>
          </label>
          <Flex gap={1.5}>
            <input
              id={labelId}
              ref={inputRef}
              className="ide-select ide-select--compact"
              style={{ flex: 1 }}
              value={labelDraft}
              maxLength={80}
              placeholder="e.g. Brute force O(n²)"
              onChange={(event) => setLabelDraft(event.target.value)}
              disabled={saving}
            />
            <Button size="xs" type="submit" colorPalette="green" loading={saving}>Save</Button>
            <Button size="xs" type="button" variant="ghost" onClick={() => setLabelDraft(null)} disabled={saving}>Cancel</Button>
          </Flex>
          {error && <Text role="alert" mt={1.5} fontSize="2xs" color="accent.red">{error}</Text>}
        </Box>
      )}

      <Box maxH="260px" overflowY="auto" py={1}>
        {sorted.length === 0 ? (
          <Text px={3} py={3} fontSize="xs" color="text.muted">No snapshots yet. Save one before trying a different approach.</Text>
        ) : (
          <Box as="ul" listStyleType="none" aria-label="Saved snapshots">
            {sorted.map((snapshot) => {
              const confirming = pending?.kind === "restore" && pending.snapshot.id === snapshot.id;
              return (
                <Box as="li" key={snapshot.id} px={3} py={1.5} _hover={{ bg: "bg.surface" }}>
                  <Flex alignItems="center" gap={2}>
                    <Box flex={1} minW={0}>
                      <Text fontSize="xs" fontWeight="600" color="text.primary" truncate title={snapshot.label}>{snapshot.label || "Untitled"}</Text>
                      <Text fontSize="2xs" color="text.muted" title={new Date(snapshot.createdAt).toLocaleString()}>
                        {formatRelativeTime(snapshot.createdAt, now)} · {snapshot.code.split("\n").length} lines
                      </Text>
                    </Box>
                    {!confirming && (
                      <>
                        <Button size="2xs" variant="ghost" color="text.secondary" onClick={() => setPending({ kind: "restore", snapshot })} aria-label={`Restore snapshot ${snapshot.label}`}>
                          <Undo2 size={12} />
                          Restore
                        </Button>
                        <Button size="2xs" variant="ghost" color="text.muted" _hover={{ color: "accent.red" }} onClick={() => onDelete(snapshot.id)} aria-label={`Delete snapshot ${snapshot.label}`} px={1}>
                          <Trash2 size={12} />
                        </Button>
                      </>
                    )}
                  </Flex>
                  {confirming && (
                    <Flex mt={1.5} alignItems="center" gap={1.5} role="alertdialog" aria-label="Confirm restore">
                      <Text flex={1} fontSize="2xs" color="accent.yellow">Replace the editor contents?</Text>
                      <Button size="2xs" colorPalette="yellow" autoFocus onClick={() => { setPending(null); onRestore(snapshot); }}>Restore</Button>
                      <Button size="2xs" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
                    </Flex>
                  )}
                </Box>
              );
            })}
          </Box>
        )}
      </Box>

      <Box px={3} py={2} borderTop="1px solid" borderColor="border.subtle">
        {pending?.kind === "reset" ? (
          <Flex alignItems="center" gap={1.5} role="alertdialog" aria-label="Confirm reset">
            <Text flex={1} fontSize="2xs" color="accent.red">Discard current code and load the starter template?</Text>
            <Button size="2xs" colorPalette="red" autoFocus onClick={() => { setPending(null); onResetTemplate(); }}>Reset</Button>
            <Button size="2xs" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
          </Flex>
        ) : (
          <Button size="2xs" variant="ghost" color="text.muted" _hover={{ color: "accent.red" }} onClick={() => { setPending({ kind: "reset" }); setLabelDraft(null); }}>
            <RotateCcw size={12} />
            Reset to starter template
          </Button>
        )}
      </Box>
    </Box>
  );
}

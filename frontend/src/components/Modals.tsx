import { useState, useEffect, useId, useRef } from "react";
import { Box, Flex, Text, Input, Button } from "@chakra-ui/react";
import { Dialog, DialogPanel } from "@headlessui/react";
import { IDENTIFIER_PATTERN, toIdentifier } from "../api";
import type { Difficulty, ExecutionMode, LanguageCapability, LanguageId } from "../api";
import { readNewProblemPrefs, writeNewProblemPrefs } from "../prefs";

interface ModalProps {
  open: boolean;
  onClose: () => void;
}

interface ConfirmDeleteModalProps extends ModalProps {
  kind: "collection" | "problem";
  name: string;
  collectionName?: string;
  loading?: boolean;
  error?: string;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  open,
  onClose,
  kind,
  name,
  collectionName,
  loading = false,
  error,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  const isCollection = kind === "collection";

  return (
    <Dialog open={open} onClose={() => { if (!loading) onClose(); }} initialFocus={cancelRef} role="alertdialog" aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-description">
      <Box position="fixed" inset={0} zIndex={60} bg="black/55" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={60} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "24rem" }}>
          <Box
            w="full"
            borderRadius="xl"
            p={6}
            bg="bg.elevated"
            border="1px solid"
            borderColor="red.500/40"
            boxShadow="lg"
          >
        <Text id="delete-dialog-title" fontSize="sm" fontWeight="bold" color="text.primary">
          Delete {isCollection ? "collection" : "problem"}?
        </Text>
        <Text id="delete-dialog-description" mt={2} fontSize="xs" lineHeight="1.7" color="text.muted">
          {isCollection
            ? <>This permanently deletes <Box as="span" fontWeight="700" color="text.primary">{name}</Box> and every problem inside it.</>
            : <>This permanently deletes <Box as="span" fontWeight="700" color="text.primary">{name}</Box>{collectionName ? ` from ${collectionName}` : ""}.</>}
          {" "}This action cannot be undone.
        </Text>
        {error && (
          <Box mt={4} px={3} py={2.5} borderRadius="md" bg="red.500/10" border="1px solid" borderColor="red.500/30">
            <Text fontSize="xs" color="accent.red">{error}</Text>
          </Box>
        )}
        <Flex justify="flex-end" gap={2} mt={6}>
          <Button ref={cancelRef} size="sm" variant="outline" onClick={onClose} disabled={loading} px={4}>
            Cancel
          </Button>
          <Button
            size="sm"
            colorPalette="red"
            onClick={onConfirm}
            loading={loading}
            loadingText="Deleting"
            px={4}
          >
            Delete permanently
          </Button>
        </Flex>
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

export type CreationCallback<T> = (values: T) => void | Promise<void>;

export function NewSolutionModal({ open, onClose, onSubmit }: ModalProps & { onSubmit: CreationCallback<string> }) {
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const nameId = useId();
  const errorId = useId();
  const previewId = useId();
  const validationId = useId();
  const identifier = toIdentifier(name);
  const validation = identifierError(name, "collection");
  const showValidation = touched && validation !== null;

  useEffect(() => {
    if (open) {
      setName("");
      setTouched(false);
      submittingRef.current = false;
      setSubmitting(false);
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (submittingRef.current || validation) {
      if (validation) inputRef.current?.focus();
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(identifier);
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Could not create the collection.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => { if (!submittingRef.current) onClose(); }} initialFocus={inputRef} aria-labelledby={titleId}>
      <Box position="fixed" inset={0} zIndex={50} bg="black/50" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={50} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "24rem" }}>
          <Box w="full" borderRadius="xl" p={6} bg="bg.elevated" border="1px solid" borderColor="border.default" boxShadow="lg" aria-labelledby={titleId}>
        <Text id={titleId} fontSize="sm" fontWeight="bold" mb={4} color="text.primary">
          New Collection
        </Text>
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor={nameId}>
            <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={1.5} color="text.muted">
              Collection Name
            </Text>
          </label>
          <Input
            id={nameId}
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
            onBlur={() => { if (name) setTouched(true); }}
            placeholder="e.g. Graph Algorithms, LeetCode Daily"
            size="sm"
            px={2}
            disabled={submitting}
            aria-invalid={showValidation || undefined}
            aria-describedby={[previewId, showValidation ? validationId : null, error ? errorId : null].filter(Boolean).join(" ")}
          />
          <Text id={previewId} mt={1.5} fontSize="2xs" color="text.muted">
            Saved as <Box as="span" fontFamily="mono" color="text.secondary">{identifier || "…"}</Box>
          </Text>
          {showValidation && <Text id={validationId} mt={1} fontSize="2xs" color="accent.red">{validation}</Text>}
          {error && <Text id={errorId} role="alert" mt={2} fontSize="2xs" color="accent.red">{error}</Text>}
          <Flex justify="flex-end" gap={2} mt={5}>
            <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={submitting} px={4}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              colorPalette="green"
              disabled={!name.trim() || submitting || (touched && validation !== null)}
              loading={submitting}
              loadingText="Creating"
              px={4}
            >
              Create
            </Button>
          </Flex>
        </form>
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

export interface NewProblemValues {
  /** Saved identifier (already passed through toIdentifier). */
  name: string;
  /** What the user typed, e.g. "Two Sum". */
  displayName: string;
  languageId: LanguageId;
  runtimeId: string;
  executionMode: ExecutionMode;
  useStarter: boolean;
  difficulty: Difficulty | null;
  tags: string[];
}

/** Validation message for the identifier derived from `display`, or null when it is valid. */
export function identifierError(display: string, noun: string): string | null {
  if (!display.trim()) return `Enter a ${noun} name.`;
  const identifier = toIdentifier(display);
  if (!identifier) return "Use at least one letter or number.";
  if (!IDENTIFIER_PATTERN.test(identifier)) return "Names must start with a letter or number and be at most 100 characters.";
  return null;
}

export function normalizeTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(",");
  const out: string[] = [];
  for (const part of parts) {
    const tag = part.trim().toLowerCase().slice(0, 30);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 10) break;
  }
  return out;
}

function pickRuntime(language: LanguageCapability | undefined, preferred?: string) {
  if (!language) return "";
  const preferredRuntime = preferred ? language.runtimes.find((item) => item.id === preferred && item.available) : undefined;
  return (preferredRuntime || language.runtimes.find((item) => item.available && item.isDefault) || language.runtimes.find((item) => item.available))?.id || "";
}

export function NewProblemModal({
  open,
  onClose,
  onSubmit,
  solutionName,
  languages,
}: ModalProps & { onSubmit: CreationCallback<NewProblemValues>; solutionName: string | null; languages: LanguageCapability[] }) {
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [languageId, setLanguageId] = useState<LanguageId>("csharp");
  const [runtimeId, setRuntimeId] = useState("");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("stdin");
  const [useStarter, setUseStarter] = useState(true);
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const [tagsText, setTagsText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const nameId = useId();
  const normalizedId = useId();
  const validationId = useId();
  const errorId = useId();
  const starterLabelId = useId();
  const tagsId = useId();
  const identifier = toIdentifier(name);
  const validation = identifierError(name, "problem");
  const showValidation = touched && validation !== null;

  useEffect(() => {
    if (!open) return;
    const prefs = readNewProblemPrefs();
    setName("");
    setTouched(false);
    const remembered = languages.find((item) => item.id === prefs.languageId && item.available);
    const language = remembered || languages.find((item) => item.available) || languages[0];
    if (language) setLanguageId(language.id);
    setRuntimeId(pickRuntime(language, remembered ? prefs.runtimeId : undefined));
    setExecutionMode(prefs.executionMode === "tests" ? "tests" : "stdin");
    setUseStarter(prefs.useStarter !== false);
    setDifficulty("");
    setTagsText("");
    submittingRef.current = false;
    setSubmitting(false);
    setError(null);
  }, [languages, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (submittingRef.current || validation || !runtimeId) {
      if (validation) inputRef.current?.focus();
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    writeNewProblemPrefs({ languageId, runtimeId, useStarter, executionMode });
    try {
      await onSubmit({
        name: identifier,
        displayName: name.trim(),
        languageId,
        runtimeId,
        executionMode,
        useStarter,
        difficulty: difficulty || null,
        tags: normalizeTags(tagsText),
      });
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Could not create the problem.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const describedBy = [normalizedId, showValidation ? validationId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <Dialog open={open} onClose={() => { if (!submittingRef.current) onClose(); }} initialFocus={inputRef} aria-labelledby={titleId}>
      <Box position="fixed" inset={0} zIndex={50} bg="black/50" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={50} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "32rem" }}>
          <Box w="full" borderRadius="xl" p={6} bg="bg.elevated" border="1px solid" borderColor="border.default" boxShadow="lg" aria-labelledby={titleId}>
        <Text id={titleId} fontSize="sm" fontWeight="bold" mb={1} color="text.primary">
          New Problem
        </Text>
        {solutionName && (
          <Text fontSize="xs" color="text.muted" mb={4}>
            in {solutionName}
          </Text>
        )}
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor={nameId}>
            <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={1.5} color="text.muted">
              Problem Name
            </Text>
          </label>
          <Input
            id={nameId}
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
            onBlur={() => { if (name) setTouched(true); }}
            placeholder="e.g. Two Sum, Merge Sort"
            size="sm"
            px={2}
            disabled={submitting}
            aria-invalid={showValidation || undefined}
            aria-describedby={describedBy}
          />
          <Text id={normalizedId} mt={1.5} fontSize="2xs" color="text.muted">
            Saved as <Box as="span" fontFamily="mono" color={identifier ? "text.secondary" : "text.muted"}>{identifier || "…"}</Box>
          </Text>
          {showValidation && <Text id={validationId} mt={1} fontSize="2xs" color="accent.red">{validation}</Text>}
          <Flex gap={3} mt={4} direction={{ base: "column", sm: "row" }}>
            <FieldSelect label="Language" value={languageId} disabled={submitting} onChange={(value) => {
              const nextLanguage = value as LanguageId;
              const capability = languages.find((item) => item.id === nextLanguage);
              setLanguageId(nextLanguage);
              setRuntimeId(pickRuntime(capability));
            }}>
              {languages.map((language) => <option key={language.id} value={language.id} disabled={!language.available}>{language.label}{language.available ? "" : " (unavailable)"}</option>)}
            </FieldSelect>
            <FieldSelect label="Runtime" value={runtimeId} disabled={submitting} onChange={setRuntimeId}>
              {(languages.find((item) => item.id === languageId)?.runtimes || []).map((runtime) => <option key={runtime.id} value={runtime.id} disabled={!runtime.available}>{runtime.label}{runtime.available ? "" : " (unavailable)"}</option>)}
            </FieldSelect>
          </Flex>
          <Flex gap={3} mt={4} direction={{ base: "column", sm: "row" }}>
            <FieldSelect label="Execution Mode" value={executionMode} disabled={submitting} onChange={(value) => setExecutionMode(value as ExecutionMode)}>
              <option value="stdin">Standard input</option>
              <option value="tests">Test cases</option>
            </FieldSelect>
            <Box flex={1}>
              <Text id={starterLabelId} fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" mb={1.5} color="text.muted">Starter</Text>
              <Button type="button" size="sm" variant={useStarter ? "subtle" : "outline"} w="full" onClick={() => setUseStarter((value) => !value)} disabled={submitting} aria-labelledby={starterLabelId} aria-pressed={useStarter}>
                {useStarter ? "Starter template" : "Blank document"}
              </Button>
            </Box>
          </Flex>
          <Flex gap={3} mt={4} direction={{ base: "column", sm: "row" }}>
            <FieldSelect label="Difficulty (optional)" value={difficulty} disabled={submitting} onChange={(value) => setDifficulty(value as Difficulty | "")}>
              <option value="">Not set</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </FieldSelect>
            <Box flex={1}>
              <label htmlFor={tagsId}>
                <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" mb={1.5} color="text.muted">Tags (optional)</Text>
              </label>
              <Input
                id={tagsId}
                type="text"
                value={tagsText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTagsText(e.target.value)}
                placeholder="arrays, hashing"
                size="sm"
                px={2}
                h="36px"
                disabled={submitting}
              />
            </Box>
          </Flex>
          {error && <Text id={errorId} role="alert" mt={4} fontSize="2xs" color="accent.red">{error}</Text>}
          <Flex justify="flex-end" gap={2} mt={5}>
            <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={submitting} px={4}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              colorPalette="green"
              disabled={!runtimeId || submitting || (touched && validation !== null)}
              loading={submitting}
              loadingText="Creating"
              px={4}
            >
              Create
            </Button>
          </Flex>
        </form>
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

interface RenameModalProps extends ModalProps {
  kind: "collection" | "problem";
  /** Current identifier. */
  currentName: string;
  /** Receives the new identifier (already passed through toIdentifier). Throw to show an error. */
  onSubmit: (newName: string) => void | Promise<void>;
  /** Optional externally-managed error (e.g. 409 conflict). */
  error?: string | null;
}

export function RenameModal({ open, onClose, kind, currentName, onSubmit, error: externalError }: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const nameId = useId();
  const previewId = useId();
  const validationId = useId();
  const errorId = useId();
  const noun = kind === "collection" ? "collection" : "problem";
  const identifier = toIdentifier(name);
  const validation = identifierError(name, noun);
  const unchanged = identifier === currentName;
  const showValidation = touched && validation !== null;
  const shownError = error || externalError || null;

  useEffect(() => {
    if (!open) return;
    setName(currentName);
    setTouched(false);
    setError(null);
    submittingRef.current = false;
    setSubmitting(false);
    requestAnimationFrame(() => inputRef.current?.select());
  }, [open, currentName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (submittingRef.current || validation) {
      if (validation) inputRef.current?.focus();
      return;
    }
    if (unchanged) {
      onClose();
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(identifier);
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : `Could not rename the ${noun}.`);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const describedBy = [previewId, showValidation ? validationId : null, shownError ? errorId : null].filter(Boolean).join(" ");

  return (
    <Dialog open={open} onClose={() => { if (!submittingRef.current) onClose(); }} initialFocus={inputRef} aria-labelledby={titleId}>
      <Box position="fixed" inset={0} zIndex={50} bg="black/50" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={50} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "24rem" }}>
          <Box w="full" borderRadius="xl" p={6} bg="bg.elevated" border="1px solid" borderColor="border.default" boxShadow="lg">
            <Text id={titleId} fontSize="sm" fontWeight="bold" mb={1} color="text.primary">
              Rename {noun}
            </Text>
            <Text fontSize="xs" color="text.muted" mb={4}>
              Currently <Box as="span" fontFamily="mono" color="text.secondary">{currentName}</Box>
            </Text>
            <form onSubmit={handleSubmit} noValidate>
              <label htmlFor={nameId}>
                <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={1.5} color="text.muted">
                  New name
                </Text>
              </label>
              <Input
                id={nameId}
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
                onBlur={() => setTouched(true)}
                size="sm"
                px={2}
                disabled={submitting}
                aria-invalid={showValidation || undefined}
                aria-describedby={describedBy}
              />
              <Text id={previewId} mt={1.5} fontSize="2xs" color="text.muted">
                Saved as <Box as="span" fontFamily="mono" color="text.secondary">{identifier || "…"}</Box>
              </Text>
              {showValidation && <Text id={validationId} mt={1} fontSize="2xs" color="accent.red">{validation}</Text>}
              {shownError && <Text id={errorId} role="alert" mt={3} fontSize="2xs" color="accent.red">{shownError}</Text>}
              <Flex justify="flex-end" gap={2} mt={5}>
                <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={submitting} px={4}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  type="submit"
                  colorPalette="blue"
                  disabled={submitting || unchanged || (touched && validation !== null)}
                  loading={submitting}
                  loadingText="Renaming"
                  px={4}
                >
                  Rename
                </Button>
              </Flex>
            </form>
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

function FieldSelect({ label, value, disabled, onChange, children }: { label: string; value: string; disabled?: boolean; onChange: (value: string) => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <Box flex={1}>
      <label htmlFor={id}>
        <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" mb={1.5} color="text.muted">{label}</Text>
      </label>
      <select id={id} className="ide-select" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </Box>
  );
}

import { useState, useEffect, useId, useRef } from "react";
import { Box, Flex, Text, Input, Button } from "@chakra-ui/react";
import { Dialog, DialogPanel } from "@headlessui/react";
import type { ExecutionMode, LanguageCapability, LanguageId } from "../api";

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const nameId = useId();
  const errorId = useId();

  useEffect(() => {
    if (open) {
      setName("");
      submittingRef.current = false;
      setSubmitting(false);
      setError(null);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || !name.trim()) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(name);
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
        <form onSubmit={handleSubmit}>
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
            placeholder="e.g. LeetCodeProblems, GraphAlgorithms"
            fontFamily="mono"
            size="sm"
            px={2}
            disabled={submitting}
            aria-describedby={error ? errorId : undefined}
          />
          {error && <Text id={errorId} role="alert" mt={2} fontSize="2xs" color="accent.red">{error}</Text>}
          <Flex justify="flex-end" gap={2} mt={5}>
            <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={submitting} px={4}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              colorPalette="green"
              disabled={!name.trim() || submitting}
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
  name: string;
  languageId: LanguageId;
  runtimeId: string;
  executionMode: ExecutionMode;
  useStarter: boolean;
}

export function NewProblemModal({
  open,
  onClose,
  onSubmit,
  solutionName,
  languages,
}: ModalProps & { onSubmit: CreationCallback<NewProblemValues>; solutionName: string | null; languages: LanguageCapability[] }) {
  const [name, setName] = useState("");
  const [languageId, setLanguageId] = useState<LanguageId>("csharp");
  const [runtimeId, setRuntimeId] = useState("");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("stdin");
  const [useStarter, setUseStarter] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const nameId = useId();
  const normalizedId = useId();
  const errorId = useId();
  const starterLabelId = useId();
  const normalizedName = name.trim().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    if (open) {
      setName("");
      const language = languages.find((item) => item.available) || languages[0];
      const runtime = language?.runtimes.find((item) => item.available && item.isDefault) || language?.runtimes.find((item) => item.available);
      if (language) setLanguageId(language.id);
      setRuntimeId(runtime?.id || "");
      setExecutionMode("stdin");
      setUseStarter(true);
      submittingRef.current = false;
      setSubmitting(false);
      setError(null);
    }
  }, [languages, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || !normalizedName || !runtimeId) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name: normalizedName, languageId, runtimeId, executionMode, useStarter });
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Could not create the problem.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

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
        <form onSubmit={handleSubmit}>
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
            placeholder="e.g. Two Sum, Merge Sort"
            fontFamily="mono"
            size="sm"
            px={2}
            disabled={submitting}
            aria-describedby={`${normalizedId}${error ? ` ${errorId}` : ""}`}
          />
          <Text id={normalizedId} mt={1.5} fontSize="2xs" color={normalizedName ? "text.muted" : "accent.red"}>
            Identifier: <Box as="span" fontFamily="mono">{normalizedName || "No valid identifier"}</Box>
          </Text>
          <Flex gap={3} mt={4} direction={{ base: "column", sm: "row" }}>
            <FieldSelect label="Language" value={languageId} disabled={submitting} onChange={(value) => {
              const nextLanguage = value as LanguageId;
              const capability = languages.find((item) => item.id === nextLanguage);
              const runtime = capability?.runtimes.find((item) => item.available && item.isDefault) || capability?.runtimes.find((item) => item.available);
              setLanguageId(nextLanguage);
              setRuntimeId(runtime?.id || "");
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
          {error && <Text id={errorId} role="alert" mt={4} fontSize="2xs" color="accent.red">{error}</Text>}
          <Flex justify="flex-end" gap={2} mt={5}>
            <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={submitting} px={4}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              colorPalette="green"
              disabled={!normalizedName || !runtimeId || submitting}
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

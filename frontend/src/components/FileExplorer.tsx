import { Fragment, useState, useCallback, useEffect, useMemo, useRef, useId } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  FolderPlus,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Box, Flex, HStack, Text, IconButton, Input, InputGroup } from "@chakra-ui/react";
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from "@headlessui/react";
import type { CollectionExport, Difficulty, FileListItem, ProblemStatus, SolutionFolder } from "../api";
import { LANGUAGE_LABELS } from "../languages";
import { parseCollectionFile } from "../collectionFiles";

export interface FileExplorerProps {
  solutions: SolutionFolder[];
  currentSolution: string | null;
  currentFile: string | null;
  openingFileKey?: string | null;
  onOpenFile: (solution: string, file: string) => void;
  onNewSolution: () => void;
  onNewFile: (solution: string) => void;
  onDeleteSolution: (name: string) => void;
  onDeleteFile: (solution: string, file: string) => void;
  onRenameSolution?: (name: string) => void;
  onRenameFile?: (solution: string, file: string) => void;
  onExportSolution?: (name: string) => void | Promise<void>;
  /** Receives a parsed, shape-checked collection export. Throw/reject to show an error. */
  onImport?: (data: CollectionExport) => void | Promise<void>;
  /** When this changes to a collection name, that collection is expanded and scrolled into view. */
  autoExpand?: string | null;
}

type StatusFilter = "all" | ProblemStatus;
type DifficultyFilter = "all" | Difficulty | "none";

type Row =
  | { kind: "collection"; key: string; solution: SolutionFolder; expanded: boolean; posinset: number; setsize: number }
  | { kind: "problem"; key: string; solution: SolutionFolder; file: FileListItem; posinset: number; setsize: number }
  | { kind: "empty"; key: string; solution: SolutionFolder };

const STATUS_LABEL: Record<ProblemStatus, string> = { unsolved: "Unsolved", attempted: "Attempted", solved: "Solved" };
const STATUS_COLOR: Record<ProblemStatus, string> = { unsolved: "text.muted", attempted: "accent.yellow", solved: "accent.green" };
const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Easy", medium: "Med", hard: "Hard" };
const DIFFICULTY_COLOR: Record<Difficulty, string> = { easy: "accent.green", medium: "accent.yellow", hard: "accent.red" };

function fileStatus(file: FileListItem): ProblemStatus {
  const status = (file as Partial<FileListItem>).status;
  return status === "solved" || status === "attempted" ? status : "unsolved";
}
function fileDifficulty(file: FileListItem): Difficulty | null {
  const difficulty = (file as Partial<FileListItem>).difficulty;
  return difficulty === "easy" || difficulty === "medium" || difficulty === "hard" ? difficulty : null;
}
function fileTags(file: FileListItem): string[] {
  const tags = (file as Partial<FileListItem>).tags;
  return Array.isArray(tags) ? tags : [];
}

const collectionKey = (name: string) => `c:${name}`;
const problemKey = (solution: string, file: string) => `p:${solution}/${file}`;

export function FileExplorer({
  solutions,
  currentSolution,
  currentFile,
  openingFileKey = null,
  onOpenFile,
  onNewSolution,
  onNewFile,
  onDeleteSolution,
  onDeleteFile,
  onRenameSolution,
  onRenameFile,
  onExportSolution,
  onImport,
  autoExpand = null,
}: FileExplorerProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>("all");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [importState, setImportState] = useState<{ busy: boolean; message: string | null; error: boolean }>({ busy: false, message: null, error: false });
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const menuButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typeahead = useRef({ text: "", at: 0 });
  const statusFilterId = useId();
  const difficultyFilterId = useId();

  const setExpanded = useCallback((name: string, expanded: boolean) => {
    setExpandedFolders((previous) => {
      if (previous.has(name) === expanded) return previous;
      const next = new Set(previous);
      if (expanded) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);

  const toggleFolder = useCallback((name: string) => {
    setExpandedFolders((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  useEffect(() => {
    if (currentSolution) setExpanded(currentSolution, true);
  }, [currentSolution, setExpanded]);

  useEffect(() => {
    if (!autoExpand) return;
    setExpanded(autoExpand, true);
    setFocusedKey(collectionKey(autoExpand));
    requestAnimationFrame(() => rowRefs.current.get(collectionKey(autoExpand))?.scrollIntoView({ block: "nearest" }));
  }, [autoExpand, setExpanded]);

  const query = search.trim().toLowerCase();
  const filtering = query !== "" || statusFilter !== "all" || difficultyFilter !== "all";

  const filteredSolutions = useMemo(() => {
    const fileMatchesFilters = (file: FileListItem) => {
      if (statusFilter !== "all" && fileStatus(file) !== statusFilter) return false;
      if (difficultyFilter !== "all") {
        const difficulty = fileDifficulty(file);
        if (difficultyFilter === "none" ? difficulty !== null : difficulty !== difficultyFilter) return false;
      }
      return true;
    };
    const fileMatchesQuery = (file: FileListItem) =>
      !query || file.name.toLowerCase().includes(query) || fileTags(file).some((tag) => tag.toLowerCase().includes(query));
    const facetFiltering = statusFilter !== "all" || difficultyFilter !== "all";

    return solutions.flatMap((solution) => {
      if (!filtering) return [solution];
      const nameMatch = query !== "" && solution.name.toLowerCase().includes(query);
      const files = solution.files.filter((file) => fileMatchesFilters(file) && (nameMatch || fileMatchesQuery(file)));
      if (files.length > 0) return [{ ...solution, files }];
      if (nameMatch && !facetFiltering) return [{ ...solution, files: [] }];
      return [];
    });
  }, [solutions, query, statusFilter, difficultyFilter, filtering]);

  const visibleProblemCount = filteredSolutions.reduce((total, solution) => total + solution.files.length, 0);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    filteredSolutions.forEach((solution, index) => {
      const expanded = filtering || expandedFolders.has(solution.name);
      out.push({ kind: "collection", key: collectionKey(solution.name), solution, expanded, posinset: index + 1, setsize: filteredSolutions.length });
      if (!expanded) return;
      if (solution.files.length === 0 && !filtering) {
        out.push({ kind: "empty", key: `e:${solution.name}`, solution });
        return;
      }
      solution.files.forEach((file, fileIndex) => {
        out.push({ kind: "problem", key: problemKey(solution.name, file.name), solution, file, posinset: fileIndex + 1, setsize: solution.files.length });
      });
    });
    return out;
  }, [filteredSolutions, expandedFolders, filtering]);

  const focusableRows = useMemo(() => rows.filter((row) => row.kind !== "empty"), [rows]);
  const activeKey = currentSolution && currentFile ? problemKey(currentSolution, currentFile) : null;
  const tabStopKey =
    (focusedKey && focusableRows.some((row) => row.key === focusedKey) && focusedKey) ||
    (activeKey && focusableRows.some((row) => row.key === activeKey) && activeKey) ||
    focusableRows[0]?.key ||
    null;

  const focusRow = useCallback((key: string | undefined) => {
    if (!key) return;
    setFocusedKey(key);
    rowRefs.current.get(key)?.focus();
  }, []);

  const activateRow = (row: Row) => {
    if (row.kind === "collection") {
      if (!filtering) toggleFolder(row.solution.name);
    } else if (row.kind === "problem") {
      const isOpening = openingFileKey === `${row.solution.name}/${row.file.name}`;
      if (!isOpening) onOpenFile(row.solution.name, row.file.name);
    }
  };

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, row: Row) => {
    if (event.target !== event.currentTarget) return;
    const index = focusableRows.findIndex((item) => item.key === row.key);
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusRow(focusableRows[Math.min(index + 1, focusableRows.length - 1)]?.key);
        return;
      case "ArrowUp":
        event.preventDefault();
        focusRow(focusableRows[Math.max(index - 1, 0)]?.key);
        return;
      case "Home":
        event.preventDefault();
        focusRow(focusableRows[0]?.key);
        return;
      case "End":
        event.preventDefault();
        focusRow(focusableRows[focusableRows.length - 1]?.key);
        return;
      case "ArrowRight":
        event.preventDefault();
        if (row.kind === "collection") {
          if (!row.expanded) setExpanded(row.solution.name, true);
          else {
            const next = focusableRows[index + 1];
            if (next?.kind === "problem" && next.solution.name === row.solution.name) focusRow(next.key);
          }
        }
        return;
      case "ArrowLeft":
        event.preventDefault();
        if (row.kind === "collection") {
          if (row.expanded && !filtering) setExpanded(row.solution.name, false);
        } else if (row.kind === "problem") {
          focusRow(collectionKey(row.solution.name));
        }
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        activateRow(row);
        return;
      case "F2":
        event.preventDefault();
        if (row.kind === "collection") onRenameSolution?.(row.solution.name);
        else if (row.kind === "problem") onRenameFile?.(row.solution.name, row.file.name);
        return;
      case "Delete":
        event.preventDefault();
        if (row.kind === "collection") onDeleteSolution(row.solution.name);
        else if (row.kind === "problem") onDeleteFile(row.solution.name, row.file.name);
        return;
      case "ContextMenu":
        event.preventDefault();
        menuButtonRefs.current.get(row.key)?.click();
        return;
      default:
        if (event.key === "F10" && event.shiftKey) {
          event.preventDefault();
          menuButtonRefs.current.get(row.key)?.click();
          return;
        }
        if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
          // Type-ahead: jump to the next row whose label starts with the typed text.
          const now = Date.now();
          const state = typeahead.current;
          state.text = now - state.at < 600 ? state.text + event.key.toLowerCase() : event.key.toLowerCase();
          state.at = now;
          const label = (item: Row) => (item.kind === "problem" ? item.file.name : item.solution.name).toLowerCase();
          const ordered = [...focusableRows.slice(index + 1), ...focusableRows.slice(0, index + 1)];
          const match = ordered.find((item) => label(item).startsWith(state.text));
          if (match) focusRow(match.key);
        }
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onImport) return;
    setImportState({ busy: true, message: null, error: false });
    try {
      const parsed = await parseCollectionFile(file);
      await onImport(parsed);
      setImportState({ busy: false, message: `Imported ${parsed.problems.length} problem${parsed.problems.length === 1 ? "" : "s"} from ${file.name}.`, error: false });
    } catch (importError) {
      setImportState({ busy: false, message: importError instanceof Error ? importError.message : "Import failed.", error: true });
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setDifficultyFilter("all");
  };

  return (
    <Box h="100%" display="flex" flexDirection="column" overflow="hidden" bg="bg.panel">
      <Box px={3} pt={3} pb={2.5} flexShrink={0} borderBottom="1px solid" borderColor="border.subtle">
        <Flex alignItems="center" justifyContent="space-between" gap={2} mb={2.5}>
          <Box minW={0}>
            <Text fontSize="sm" fontWeight="700" color="text.primary">
              Practice Library
            </Text>
            <Text fontSize="2xs" color="text.muted">
              {solutions.length} collection{solutions.length === 1 ? "" : "s"}
            </Text>
          </Box>
          <HStack gap={1}>
            {onImport && (
              <>
                <input ref={fileInputRef} type="file" accept=".json,application/json" hidden onChange={(event) => void handleImportFile(event)} />
                <IconButton
                  aria-label="Import collection"
                  title="Import collection (JSON)"
                  size="sm"
                  variant="ghost"
                  color="text.muted"
                  disabled={importState.busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {importState.busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                </IconButton>
              </>
            )}
            <IconButton aria-label="Create collection" title="Create collection" size="sm" variant="subtle" colorPalette="blue" onClick={onNewSolution}>
              <FolderPlus size={15} />
            </IconButton>
          </HStack>
        </Flex>

        {importState.message && (
          <Text role={importState.error ? "alert" : "status"} mb={2} fontSize="2xs" color={importState.error ? "accent.red" : "accent.green"}>
            {importState.message}
          </Text>
        )}

        {solutions.length > 0 && (
          <>
            <InputGroup startElement={<Search size={13} />}>
              <Input
                size="sm"
                placeholder="Search problems and tags"
                aria-label="Search collections, problems and tags"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && search) {
                    event.stopPropagation();
                    setSearch("");
                  } else if (event.key === "ArrowDown") {
                    event.preventDefault();
                    focusRow(focusableRows[0]?.key);
                  }
                }}
              />
            </InputGroup>
            <Flex gap={1.5} mt={2} alignItems="center">
              <label htmlFor={statusFilterId} className="sr-only">Filter by status</label>
              <select id={statusFilterId} className="ide-select ide-select--compact" style={{ flex: 1 }} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
                <option value="all">Any status</option>
                <option value="unsolved">Unsolved</option>
                <option value="attempted">Attempted</option>
                <option value="solved">Solved</option>
              </select>
              <label htmlFor={difficultyFilterId} className="sr-only">Filter by difficulty</label>
              <select id={difficultyFilterId} className="ide-select ide-select--compact" style={{ flex: 1 }} value={difficultyFilter} onChange={(event) => setDifficultyFilter(event.target.value as DifficultyFilter)}>
                <option value="all">Any difficulty</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="none">No difficulty</option>
              </select>
            </Flex>
          </>
        )}
        {filtering && (
          <Flex mt={2} alignItems="center" justifyContent="space-between" gap={2}>
            <Text fontSize="2xs" color="text.muted" aria-live="polite">
              {visibleProblemCount} problem{visibleProblemCount === 1 ? "" : "s"} in {filteredSolutions.length} collection{filteredSolutions.length === 1 ? "" : "s"}
            </Text>
            <Box as="button" fontSize="2xs" color="text.accent" onClick={clearFilters} _hover={{ textDecoration: "underline" }}>
              Clear
            </Box>
          </Flex>
        )}
      </Box>

      <Box flex={1} overflowY="auto" px={1.5} py={2}>
        {filteredSolutions.length === 0 ? (
          <Flex direction="column" alignItems="center" justifyContent="center" h="full" px={6}>
            <BookOpen size={28} color="currentColor" opacity={0.25} />
            <Text mt={3} fontSize="sm" fontWeight="600" color="text.secondary">
              {filtering ? "Nothing found" : "No collections yet"}
            </Text>
            <Text mt={1} fontSize="xs" textAlign="center" color="text.muted">
              {filtering
                ? "No problems match the current search and filters."
                : "Use the add button above to create your first collection, or import one."}
            </Text>
          </Flex>
        ) : (
          <Box role="tree" aria-label="Practice library" aria-multiselectable={false}>
            {rows.map((row) => {
              if (row.kind === "empty") {
                return (
                  <Flex key={row.key} alignItems="center" gap={2} pl="30px" pr={2} minH="28px">
                    <Text fontSize="xs" color="text.muted">No problems yet.</Text>
                    <Box as="button" fontSize="xs" color="text.accent" _hover={{ textDecoration: "underline" }} onClick={() => onNewFile(row.solution.name)}>
                      Add problem
                    </Box>
                  </Flex>
                );
              }

              const isTabStop = row.key === tabStopKey;
              const commonProps = {
                ref: (element: HTMLDivElement | null) => {
                  if (element) rowRefs.current.set(row.key, element);
                  else rowRefs.current.delete(row.key);
                },
                role: "treeitem",
                tabIndex: isTabStop ? 0 : -1,
                "aria-posinset": row.posinset,
                "aria-setsize": row.setsize,
                onFocus: (event: React.FocusEvent<HTMLDivElement>) => {
                  if (event.target === event.currentTarget) setFocusedKey(row.key);
                },
                onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => handleRowKeyDown(event, row),
                onClick: () => {
                  setFocusedKey(row.key);
                  activateRow(row);
                },
              };

              if (row.kind === "collection") {
                const solution = row.solution;
                const total = solutions.find((item) => item.name === solution.name)?.files ?? solution.files;
                const solved = total.filter((file) => fileStatus(file) === "solved").length;
                const isActiveCollection = currentSolution === solution.name;
                return (
                  <Flex
                    key={row.key}
                    {...commonProps}
                    className="library-row"
                    aria-level={1}
                    aria-expanded={row.expanded}
                    aria-label={`${solution.name}, ${solved} of ${total.length} solved`}
                    alignItems="center"
                    gap={1.5}
                    minH="30px"
                    pl={1.5}
                    pr={1}
                    mt={row.posinset === 1 ? 0 : 0.5}
                    borderRadius="md"
                    cursor="pointer"
                    userSelect="none"
                    color={isActiveCollection ? "text.primary" : "text.secondary"}
                    _hover={{ bg: "bg.surface" }}
                    _focusVisible={{ bg: "bg.surface", outline: "2px solid", outlineColor: "accent.blue", outlineOffset: "-2px" }}
                  >
                    <Box color="text.muted" flexShrink={0} aria-hidden="true">
                      {row.expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </Box>
                    <Text fontSize="sm" fontWeight="650" truncate flex={1} minW={0}>
                      {solution.name}
                    </Text>
                    <Text fontSize="2xs" fontFamily="mono" color={solved > 0 && solved === total.length ? "accent.green" : "text.muted"} flexShrink={0} aria-hidden="true">
                      {solved}/{total.length}
                    </Text>
                    <Box className="library-actions" opacity={0} display="flex" alignItems="center" flexShrink={0} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                      <IconButton
                        aria-label={`Add problem to ${solution.name}`}
                        title="Add problem"
                        size="2xs"
                        variant="ghost"
                        color="text.muted"
                        tabIndex={-1}
                        onClick={() => onNewFile(solution.name)}
                      >
                        <Plus size={13} />
                      </IconButton>
                      <RowMenu
                        label={`Actions for collection ${solution.name}`}
                        buttonRef={(element) => {
                          if (element) menuButtonRefs.current.set(row.key, element);
                          else menuButtonRefs.current.delete(row.key);
                        }}
                        items={[
                          { label: "Add problem", icon: <Plus size={13} />, onSelect: () => onNewFile(solution.name) },
                          ...(onRenameSolution ? [{ label: "Rename", icon: <Pencil size={13} />, hint: "F2", onSelect: () => onRenameSolution(solution.name) }] : []),
                          ...(onExportSolution ? [{ label: "Export", icon: <Download size={13} />, onSelect: () => void onExportSolution(solution.name) }] : []),
                          { label: "Delete", icon: <Trash2 size={13} />, hint: "Del", danger: true, separated: true, onSelect: () => onDeleteSolution(solution.name) },
                        ]}
                      />
                    </Box>
                  </Flex>
                );
              }

              const { solution, file } = row;
              const isActive = row.key === activeKey;
              const isOpening = openingFileKey === `${solution.name}/${file.name}`;
              const status = fileStatus(file);
              const difficulty = fileDifficulty(file);
              const tags = fileTags(file);
              return (
                <Flex
                  key={row.key}
                  {...commonProps}
                  className="library-row"
                  aria-level={2}
                  aria-selected={isActive}
                  aria-current={isActive ? "page" : undefined}
                  aria-busy={isOpening || undefined}
                  aria-label={`${file.name}, ${STATUS_LABEL[status]}${difficulty ? `, ${difficulty}` : ""}, ${LANGUAGE_LABELS[file.languageId] ?? file.languageId}${tags.length ? `, tags ${tags.join(", ")}` : ""}`}
                  title={tags.length ? `Tags: ${tags.join(", ")}` : undefined}
                  alignItems="center"
                  gap={2}
                  minH="28px"
                  pl="26px"
                  pr={1}
                  borderRadius="md"
                  cursor={isOpening ? "progress" : "pointer"}
                  userSelect="none"
                  bg={isActive ? "bg.elevated" : "transparent"}
                  color={isActive ? "text.primary" : "text.secondary"}
                  boxShadow={isActive ? "inset 2px 0 0 var(--chakra-colors-accent-blue)" : undefined}
                  _hover={{ bg: isActive ? "bg.elevated" : "bg.surface" }}
                  _focusVisible={{ outline: "2px solid", outlineColor: "accent.blue", outlineOffset: "-2px" }}
                >
                  <Flex w="10px" justifyContent="center" flexShrink={0} aria-hidden="true">
                    {isOpening ? (
                      <Loader2 size={11} className="animate-spin" />
                    ) : (
                      <Box
                        w="7px"
                        h="7px"
                        borderRadius="full"
                        bg={status === "unsolved" ? "transparent" : STATUS_COLOR[status]}
                        border="1.5px solid"
                        borderColor={STATUS_COLOR[status]}
                        title={STATUS_LABEL[status]}
                      />
                    )}
                  </Flex>
                  <Text fontSize="xs" fontWeight={isActive ? "650" : "500"} truncate flex={1} minW={0}>
                    {file.name}
                  </Text>
                  {difficulty && (
                    <Box
                      as="span"
                      aria-hidden="true"
                      flexShrink={0}
                      px={1.5}
                      lineHeight="16px"
                      borderRadius="sm"
                      fontSize="2xs"
                      fontWeight="700"
                      color={DIFFICULTY_COLOR[difficulty]}
                      bg="bg.surface"
                      border="1px solid"
                      borderColor="border.subtle"
                    >
                      {DIFFICULTY_LABEL[difficulty]}
                    </Box>
                  )}
                  <Text fontSize="2xs" fontWeight="700" color="text.muted" textTransform="uppercase" letterSpacing="wide" flexShrink={0} aria-hidden="true">
                    {LANGUAGE_LABELS[file.languageId] ?? file.languageId}
                  </Text>
                  <Box className="library-actions" opacity={0} display="flex" flexShrink={0} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                    <RowMenu
                      label={`Actions for problem ${file.name}`}
                      buttonRef={(element) => {
                        if (element) menuButtonRefs.current.set(row.key, element);
                        else menuButtonRefs.current.delete(row.key);
                      }}
                      items={[
                        ...(onRenameFile ? [{ label: "Rename", icon: <Pencil size={13} />, hint: "F2", onSelect: () => onRenameFile(solution.name, file.name) }] : []),
                        { label: "Delete", icon: <Trash2 size={13} />, hint: "Del", danger: true, separated: Boolean(onRenameFile), onSelect: () => onDeleteFile(solution.name, file.name) },
                      ]}
                    />
                  </Box>
                </Flex>
              );
            })}
          </Box>
        )}
      </Box>
    </Box>
  );
}

interface RowMenuItem {
  label: string;
  icon: React.ReactNode;
  hint?: string;
  danger?: boolean;
  separated?: boolean;
  onSelect: () => void;
}

function RowMenu({ label, items, buttonRef }: { label: string; items: RowMenuItem[]; buttonRef: (element: HTMLButtonElement | null) => void }) {
  return (
    <Menu>
      <MenuButton ref={buttonRef} className="ad-row-menu-button" aria-label={label} title="More actions" tabIndex={-1}>
        <MoreHorizontal size={14} />
      </MenuButton>
      <MenuItems anchor="bottom end" className="ad-menu" modal={false}>
        {items.map((item) => (
          <Fragment key={item.label}>
            {item.separated && <MenuSeparator className="ad-menu-separator" />}
            <MenuItem as="button" type="button" className={`ad-menu-item${item.danger ? " ad-menu-item--danger" : ""}`} onClick={item.onSelect}>
              <span className="ad-menu-icon" aria-hidden="true">{item.icon}</span>
              <span className="ad-menu-label">{item.label}</span>
              {item.hint && <span className="ad-menu-hint" aria-hidden="true">{item.hint}</span>}
            </MenuItem>
          </Fragment>
        ))}
      </MenuItems>
    </Menu>
  );
}

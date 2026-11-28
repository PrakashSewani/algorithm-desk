import { useState, useEffect, useRef, useCallback, Fragment } from "react";
import { Dialog, DialogPanel, Transition, TransitionChild } from "@headlessui/react";
import {
  Search,
  Play,
  Plus,
  FileCode,
  FlaskConical,
  PanelLeft,
  Save,
  FolderPlus,
  Folder,
  Sun,
  Moon,
  TerminalSquare,
  Pencil,
  Download,
  Upload,
  Keyboard,
  FileText,
} from "lucide-react";
import { Box, Flex, HStack, Text, Kbd } from "@chakra-ui/react";
import { useTheme } from "next-themes";
import type { SolutionFolder } from "../api";

interface Command {
  id: string;
  label: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
  disabled?: boolean;
  hint?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  solutions: SolutionFolder[];
  currentSolution: string | null;
  currentFile: string | null;
  onOpenFile: (solution: string, file: string) => void;
  onNewSolution: () => void;
  onNewFile: () => void;
  onRun: () => void;
  onToggleTests: () => void;
  onToggleSidebar: () => void;
  onSave: () => void;
  /** Optional commands — each is only listed when its handler is provided. */
  onRunCustom?: () => void;
  onRenameProblem?: () => void;
  onExportCollection?: () => void;
  onImportCollection?: () => void;
  onShowShortcuts?: () => void;
  onToggleStatement?: () => void;
}

export function CommandPalette({
  open,
  onClose,
  solutions,
  currentSolution,
  currentFile,
  onOpenFile,
  onNewSolution,
  onNewFile,
  onRun,
  onToggleTests,
  onToggleSidebar,
  onSave,
  onRunCustom,
  onRenameProblem,
  onExportCollection,
  onImportCollection,
  onShowShortcuts,
  onToggleStatement,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { theme, setTheme } = useTheme();

  const commands: Command[] = [
    { id: "run", label: "Run Code", icon: <Play size={14} />, shortcut: "Ctrl+Enter", disabled: !currentFile, hint: "Open a problem first", action: () => { onRun(); onClose(); } },
    { id: "new-solution", label: "New Collection", icon: <FolderPlus size={14} />, shortcut: "Ctrl+N", action: () => { onNewSolution(); onClose(); } },
    { id: "new-file", label: "New Problem", icon: <Plus size={14} />, disabled: !currentSolution, hint: "Select a collection first", action: () => { onNewFile(); onClose(); } },
    { id: "save", label: "Save Problem", icon: <Save size={14} />, shortcut: "Ctrl+S", disabled: !currentFile, hint: "Open a problem first", action: () => { onSave(); onClose(); } },
    { id: "toggle-theme", label: "Toggle Theme", icon: theme === "dark" ? <Sun size={14} /> : <Moon size={14} />, action: () => { setTheme(theme === "dark" ? "light" : "dark"); onClose(); } },
    { id: "toggle-tests", label: "Toggle Test Panel", icon: <FlaskConical size={14} />, shortcut: "Ctrl+Shift+T", action: () => { onToggleTests(); onClose(); } },
    { id: "toggle-sidebar", label: "Toggle Sidebar", icon: <PanelLeft size={14} />, shortcut: "Ctrl+B", action: () => { onToggleSidebar(); onClose(); } },
  ];

  const optional: (Command | null)[] = [
    onRunCustom ? { id: "run-custom", label: "Run with Custom Input", icon: <TerminalSquare size={14} />, shortcut: "Ctrl+Shift+Enter", disabled: !currentFile, hint: "Open a problem first", action: () => { onClose(); onRunCustom(); } } : null,
    onRenameProblem ? { id: "rename-problem", label: "Rename Problem", icon: <Pencil size={14} />, shortcut: "F2", disabled: !currentFile, hint: "Open a problem first", action: () => { onClose(); onRenameProblem(); } } : null,
    onToggleStatement ? { id: "toggle-statement", label: "Toggle Problem Statement", icon: <FileText size={14} />, disabled: !currentFile, hint: "Open a problem first", action: () => { onClose(); onToggleStatement(); } } : null,
    onExportCollection ? { id: "export-collection", label: currentSolution ? `Export Collection (${currentSolution})` : "Export Collection", icon: <Download size={14} />, disabled: !currentSolution, hint: "Select a collection first", action: () => { onClose(); onExportCollection(); } } : null,
    onImportCollection ? { id: "import-collection", label: "Import Collection", icon: <Upload size={14} />, action: () => { onClose(); onImportCollection(); } } : null,
    onShowShortcuts ? { id: "show-shortcuts", label: "Show Keyboard Shortcuts", icon: <Keyboard size={14} />, shortcut: "?", action: () => { onClose(); onShowShortcuts(); } } : null,
  ];
  commands.splice(1, 0, ...optional.filter((command): command is Command => command !== null));

  const fileCommands: Command[] = solutions.flatMap((sol) =>
    sol.files.map((f) => ({
      id: `file-${sol.name}-${f.name}`,
      label: `${sol.name} / ${f.name}`,
      icon: <FileCode size={14} />,
      action: () => { onOpenFile(sol.name, f.name); onClose(); },
    }))
  );

  const allCommands = [...commands, ...fileCommands];

  const filtered = allCommands.filter((cmd) =>
    cmd.label.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const executeCommand = useCallback(
    (index: number) => {
      if (filtered[index]) {
        if (filtered[index].disabled) return;
        filtered[index].action();
      }
    },
    [filtered]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeCommand(selectedIndex);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" style={{ position: "relative", zIndex: 50 }} onClose={onClose}>
        <TransitionChild
          as={Fragment}
          enter="ease-out duration-150"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-100"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <Box position="fixed" inset={0} bg="black/40" />
        </TransitionChild>

        <Box position="fixed" inset={0} overflowY="auto">
          <Flex minH="100%" alignItems="flex-start" justifyContent="center" pt="15vh" px={4}>
            <TransitionChild
              as={Fragment}
              enter="ease-out duration-150"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-100"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <DialogPanel>
                <Box
                  w="full"
                  maxW="lg"
                  borderRadius="xl"
                  overflow="hidden"
                    bg="bg.elevated"
                    border="1px solid"
                    borderColor="border.default"
                    boxShadow="0 18px 60px rgba(0,0,0,0.35)"
                >
                {/* Search input */}
                <Flex
                  alignItems="center"
                  gap={3}
                  px={4}
                  h={12}
                  borderBottom="1px solid"
                  borderColor="border.subtle"
                >
                  <Box color="text.muted"><Search size={15} /></Box>
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a command or search problems..."
                    aria-label="Search commands and problems"
                    style={{
                      flex: 1,
                      background: "transparent",
                      fontSize: "14px",
                      outline: "none",
                      color: "inherit",
                    }}
                  />
                  <Kbd fontSize="2xs">ESC</Kbd>
                </Flex>

                {/* Command list */}
                <Box maxH={64} overflowY="auto" py={1.5}>
                  {filtered.length === 0 ? (
                    <Flex px={4} py={6} justify="center">
                      <Text fontSize="xs" color="text.muted">
                        No matching commands
                      </Text>
                    </Flex>
                  ) : (
                    filtered.map((cmd, i) => (
                      <Flex
                        key={cmd.id}
                        alignItems="center"
                        gap={3}
                        px={4}
                        py={2.5}
                        cursor="pointer"
                        role="button"
                        tabIndex={cmd.disabled ? -1 : 0}
                        w="full"
                        textAlign="left"
                        aria-disabled={cmd.disabled || undefined}
                        opacity={cmd.disabled ? 0.5 : 1}
                        transition="all 100ms"
                        bg={i === selectedIndex ? "bg.hover" : "transparent"}
                        _hover={{ bg: "bg.hover" }}
                        onClick={() => executeCommand(i)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            executeCommand(i);
                          }
                        }}
                        onMouseEnter={() => setSelectedIndex(i)}
                      >
                        <Box color="text.muted">{cmd.icon}</Box>
                        <Text fontSize="xs" fontWeight="medium" flex={1} color="text.primary">
                          {cmd.label}
                        </Text>
                        {cmd.disabled && cmd.hint && <Text fontSize="2xs" color="text.muted">{cmd.hint}</Text>}
                        {cmd.shortcut && <Kbd fontSize="2xs">{cmd.shortcut}</Kbd>}
                      </Flex>
                    ))
                  )}
                </Box>
                </Box>
              </DialogPanel>
            </TransitionChild>
          </Flex>
        </Box>
      </Dialog>
    </Transition>
  );
}

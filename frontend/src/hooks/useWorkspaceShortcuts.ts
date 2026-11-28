import { useEffect, useRef } from "react";

export interface WorkspaceShortcutHandlers {
  /** True while any dialog (palette, settings, delete confirm, ...) is open. */
  modalOpen: boolean;
  /** True while the shortcuts help is open (it may be closed again with `?`). */
  shortcutsOpen: boolean;
  onTogglePalette: () => void;
  onRun: () => void;
  onRunCustom: () => void;
  onNewCollection: () => void;
  onToggleSidebar: () => void;
  onToggleTests: () => void;
  onSave: () => void;
  onToggleShortcuts: () => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.matches !== "function") return false;
  return element.matches("input, textarea, select, [contenteditable='true'], [contenteditable='']")
    || Boolean(element.closest?.(".monaco-editor"));
}

/**
 * Global keyboard shortcuts.
 *
 * Ctrl/Cmd+Enter (run) and Ctrl/Cmd+Shift+Enter (run with custom input) are handled in the
 * capture phase so they work from Monaco and from text areas without Monaco also handling them.
 */
export function useWorkspaceShortcuts(handlers: WorkspaceShortcutHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const handleRunKeys = (e: KeyboardEvent) => {
      const h = ref.current;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.key !== "Enter" || e.altKey) return;
      if (h.modalOpen || h.shortcutsOpen) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) h.onRunCustom();
      else h.onRun();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const h = ref.current;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === "k") {
        e.preventDefault();
        h.onTogglePalette();
        return;
      }

      if (h.modalOpen) return;

      const typing = isTypingTarget(e.target);

      if ((e.key === "?" || (e.key === "/" && e.shiftKey)) && !mod && !e.altKey && !typing) {
        e.preventDefault();
        h.onToggleShortcuts();
        return;
      }

      if (h.shortcutsOpen) return;
      if (typing && !(mod && key === "s")) return;

      if (mod && !e.shiftKey && key === "n") {
        e.preventDefault();
        h.onNewCollection();
      }
      if (mod && !e.shiftKey && key === "b") {
        e.preventDefault();
        h.onToggleSidebar();
      }
      if (mod && e.shiftKey && key === "t") {
        e.preventDefault();
        h.onToggleTests();
      }
      if (mod && !e.shiftKey && key === "s") {
        e.preventDefault();
        h.onSave();
      }
    };

    window.addEventListener("keydown", handleRunKeys, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleRunKeys, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}

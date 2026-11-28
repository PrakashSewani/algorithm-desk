import { useSyncExternalStore } from "react";
import { readPref, writePref } from "./prefs";

export interface EditorSettings {
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  fontSize: 14,
  tabSize: 4,
  wordWrap: true,
  minimap: true,
};

export const FONT_SIZE_OPTIONS = [12, 13, 14, 15, 16, 18, 20];
export const TAB_SIZE_OPTIONS = [2, 4, 8];

const STORAGE_KEY = "editor-settings";

function sanitize(value: unknown): EditorSettings {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof EditorSettings, unknown>>;
  const fontSize = typeof raw.fontSize === "number" && raw.fontSize >= 10 && raw.fontSize <= 32 ? Math.round(raw.fontSize) : DEFAULT_EDITOR_SETTINGS.fontSize;
  const tabSize = typeof raw.tabSize === "number" && raw.tabSize >= 1 && raw.tabSize <= 8 ? Math.round(raw.tabSize) : DEFAULT_EDITOR_SETTINGS.tabSize;
  return {
    fontSize,
    tabSize,
    wordWrap: typeof raw.wordWrap === "boolean" ? raw.wordWrap : DEFAULT_EDITOR_SETTINGS.wordWrap,
    minimap: typeof raw.minimap === "boolean" ? raw.minimap : DEFAULT_EDITOR_SETTINGS.minimap,
  };
}

let current: EditorSettings = sanitize(readPref<unknown>(STORAGE_KEY, null));
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getEditorSettings(): EditorSettings {
  return current;
}

export function updateEditorSettings(patch: Partial<EditorSettings>): void {
  current = sanitize({ ...current, ...patch });
  writePref(STORAGE_KEY, current);
  emit();
}

export function resetEditorSettings(): void {
  current = { ...DEFAULT_EDITOR_SETTINGS };
  writePref(STORAGE_KEY, current);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep multiple tabs in sync.
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key.endsWith(STORAGE_KEY)) {
      current = sanitize(readPref<unknown>(STORAGE_KEY, null));
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Live editor settings; re-renders whenever they change anywhere in the app. */
export function useEditorSettings(): EditorSettings {
  return useSyncExternalStore(subscribe, getEditorSettings, getEditorSettings);
}

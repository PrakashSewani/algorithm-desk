import { useRef, useEffect, useState, useMemo } from "react";
import MonacoEditor, { OnMount, OnChange } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTheme } from "next-themes";
import type { LintError } from "../api";
import { IDE_THEME, EDITOR_OPTIONS } from "../monacoConfig";
import { useEditorSettings } from "../editorSettings";

interface EditorProps {
  code: string;
  onChange: (code: string) => void;
  onRun: () => void;
  onSave: () => void;
  /** Ctrl/Cmd+Shift+Enter inside the editor. Optional. */
  onRunCustom?: () => void;
  errors: LintError[];
  language: string;
  onNavigateReady?: (navigate: (line: number, column?: number) => void) => void;
}

export function Editor({ code, onChange, onRun, onSave, onRunCustom, errors, language, onNavigateReady }: EditorProps) {
  const { resolvedTheme } = useTheme();
  const settings = useEditorSettings();
  const onRunCustomRef = useRef(onRunCustom);
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<any>(null);
  const onRunRef = useRef(onRun);
  const onSaveRef = useRef(onSave);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    onRunRef.current = onRun;
    onSaveRef.current = onSave;
    onRunCustomRef.current = onRunCustom;
  }, [onRun, onSave, onRunCustom]);

  const options = useMemo<editor.IStandaloneEditorConstructionOptions>(() => ({
    ...EDITOR_OPTIONS,
    fontSize: settings.fontSize,
    lineHeight: Math.round(settings.fontSize * 1.7),
    tabSize: settings.tabSize,
    wordWrap: settings.wordWrap ? "on" : "off",
    minimap: { ...EDITOR_OPTIONS.minimap, enabled: settings.minimap },
  }), [settings]);

  // tabSize is a model option; editor.updateOptions alone does not change it.
  useEffect(() => {
    editorRef.current?.getModel()?.updateOptions({ tabSize: settings.tabSize, indentSize: settings.tabSize, insertSpaces: true });
  }, [settings.tabSize, language]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    monaco.editor.defineTheme("ide-dark", IDE_THEME);
    monaco.editor.setTheme(resolvedTheme === "light" ? "vs" : "ide-dark");

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => onSaveRef.current());

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => onRunRef.current());

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => onRunCustomRef.current?.());

    editor.getModel()?.updateOptions({ tabSize: settings.tabSize, indentSize: settings.tabSize, insertSpaces: true });

    editor.focus();
    onNavigateReady?.((line, column = 1) => {
      editor.revealLineInCenter(line);
      editor.setPosition({ lineNumber: line, column });
      editor.focus();
    });
    setIsLoading(false);
  };

  const handleChange: OnChange = (value) => {
    onChange(value || "");
  };

  useEffect(() => {
    if (!monacoRef.current) return;
    monacoRef.current.editor.setTheme(resolvedTheme === "light" ? "vs" : "ide-dark");
  }, [resolvedTheme]);

  useEffect(() => {
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    if (!monaco || !editor) return;

    const model = editor.getModel();
    if (!model) return;

    const lineCount = model.getLineCount();

    try {
      const validErrors = errors.filter(
        (err) => err.line >= 1 && err.line <= lineCount
      );

      const markers = validErrors.map((err) => ({
        severity:
          err.severity === "error"
            ? monaco.MarkerSeverity.Error
            : monaco.MarkerSeverity.Warning,
        message: err.message,
        startLineNumber: err.line,
        startColumn: Math.min(err.column, model.getLineMaxColumn(err.line)),
        endLineNumber: err.line,
        endColumn: Math.min(err.column + 10, model.getLineMaxColumn(err.line)),
      }));

      monaco.editor.setModelMarkers(model, "document-diagnostics", markers);
    } catch {
      monaco.editor.setModelMarkers(model, "document-diagnostics", []);
    }
  }, [errors, code]);

  useEffect(() => {
    const handleNavigate = (e: CustomEvent) => {
      const editor = editorRef.current;
      if (!editor) return;
      const { line } = e.detail;
      if (typeof line === "number") {
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        editor.focus();
      }
    };

    window.addEventListener("navigate-to-line", handleNavigate as EventListener);
    return () => window.removeEventListener("navigate-to-line", handleNavigate as EventListener);
  }, []);

  return (
    <Box h="100%" w="100%" position="relative" bg="bg.app">
      {isLoading && (
        <Box
          position="absolute"
          inset={0}
          display="flex"
          alignItems="center"
          justifyContent="center"
          zIndex={10}
          bg="bg.app"
        >
          <Flex alignItems="center" gap={2}>
            <Box
              w={4}
              h={4}
              borderRadius="full"
              border="2px solid"
              className="animate-spin"
              style={{ borderColor: "#1f2937", borderTopColor: "#3b82f6" }}
            />
            <Text fontSize="xs" style={{ color: "#546478" }}>
              Loading editor...
            </Text>
          </Flex>
        </Box>
      )}
      <MonacoEditor
        height="100%"
        language={language}
        theme={resolvedTheme === "light" ? "vs" : "ide-dark"}
        value={code}
        onChange={handleChange}
        onMount={handleMount}
        options={options}
      />

    </Box>
  );
}

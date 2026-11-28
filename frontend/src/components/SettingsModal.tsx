import { useState, useEffect, useId, useRef } from "react";
import { Box, Flex, Text, Input, Button, HStack } from "@chakra-ui/react";
import { Dialog, DialogPanel } from "@headlessui/react";
import * as api from "../api";
import type { Settings } from "../api";
import {
  FONT_SIZE_OPTIONS,
  TAB_SIZE_OPTIONS,
  resetEditorSettings,
  updateEditorSettings,
  useEditorSettings,
} from "../editorSettings";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSettingsChanged: () => void;
}

export function SettingsModal({ open, onClose, onSettingsChanged }: SettingsModalProps) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [newPath, setNewPath] = useState("");
  const [mode, setMode] = useState<"new-only" | "all">("new-only");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const loadingRef = useRef(false);
  const titleId = useId();
  const pathId = useId();
  const migrationLegendId = useId();

  useEffect(() => {
    if (open) {
      setError(null);
      setSuccess(null);
      setMode("new-only");
      loadingRef.current = true;
      setLoading(true);
      api.getSettings().then((s) => {
        setSettings(s);
        setNewPath(s.storagePath);
        loadingRef.current = false;
        setLoading(false);
      }).catch((e) => {
        setError(e.message);
        loadingRef.current = false;
        setLoading(false);
      });
    }
  }, [open]);

  const hasChanges = settings && newPath.trim() && newPath.trim() !== settings.storagePath;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanges) return;

    loadingRef.current = true;
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (mode === "new-only") {
        await api.updateSettings(newPath.trim());
        setSuccess("Storage path updated. New projects will be saved to the new location.");
      } else {
        const result = await api.migrateProjects(newPath.trim(), "all");
        setSuccess(
          `Migration complete. ${result.moved} collection(s) moved to the new location.`
        );
      }
      onSettingsChanged();
      // Refresh settings display
      const updated = await api.getSettings();
      setSettings(updated);
    } catch (e: any) {
      setError(e.message);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => { if (!loadingRef.current) onClose(); }} initialFocus={inputRef} aria-labelledby={titleId}>
      <Box position="fixed" inset={0} zIndex={50} bg="black/50" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={50} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "28rem" }}>
          <Box w="full" maxH="90vh" overflowY="auto" borderRadius="xl" p={6} bg="bg.elevated" border="1px solid" borderColor="border.default" boxShadow="lg" aria-labelledby={titleId}>
        <Text id={titleId} fontSize="sm" fontWeight="bold" mb={4} color="text.primary">
          Settings
        </Text>

        <EditorSettingsSection />

        <Text fontSize="xs" fontWeight="bold" mb={3} color="text.primary">
          Project storage
        </Text>

        {loading && !settings ? (
          <Text fontSize="xs" color="text.muted">Loading...</Text>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Current path */}
            <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={1.5} color="text.muted">
              Current Location
            </Text>
            <Box
              px={3}
              py={2}
              mb={4}
              borderRadius="md"
              bg="bg.surface"
              border="1px solid"
              borderColor="border.subtle"
            >
              <Text fontSize="xs" fontFamily="mono" color="text.secondary">
                {settings?.storagePath || "..."}
              </Text>
            </Box>

            {/* New path input */}
            <label htmlFor={pathId}>
              <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={1.5} color="text.muted">
                New Location
              </Text>
            </label>
            <Input
              id={pathId}
              ref={inputRef}
              type="text"
              value={newPath}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewPath(e.target.value)}
              placeholder="/path/to/your/projects"
              fontFamily="mono"
              size="sm"
              px={2}
              mb={4}
              disabled={loading}
            />

            {/* Migration mode */}
            {hasChanges && (
              <fieldset disabled={loading} aria-labelledby={migrationLegendId} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend id={migrationLegendId}>
                  <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" display="block" mb={2} color="text.muted">
                    Migration
                  </Text>
                </legend>
                <Flex direction="column" gap={2} mb={4}>
                  <HStack
                    as="label"
                    gap={3}
                    px={3}
                    py={2.5}
                    borderRadius="md"
                    bg={mode === "new-only" ? "accent.blue/10" : "bg.surface"}
                    border="1px solid"
                    borderColor={mode === "new-only" ? "accent.blue" : "border.subtle"}
                    cursor="pointer"
                  >
                    <input
                      type="radio"
                      name="migration-mode"
                      checked={mode === "new-only"}
                      onChange={() => setMode("new-only")}
                    />
                    <Box>
                      <Text fontSize="xs" fontWeight="medium" color="text.primary">
                        New projects only
                      </Text>
                      <Text fontSize="2xs" color="text.muted">
                        Existing projects stay in the current location
                      </Text>
                    </Box>
                  </HStack>
                  <HStack
                    as="label"
                    gap={3}
                    px={3}
                    py={2.5}
                    borderRadius="md"
                    bg={mode === "all" ? "accent.blue/10" : "bg.surface"}
                    border="1px solid"
                    borderColor={mode === "all" ? "accent.blue" : "border.subtle"}
                    cursor="pointer"
                  >
                    <input
                      type="radio"
                      name="migration-mode"
                      checked={mode === "all"}
                      onChange={() => setMode("all")}
                    />
                    <Box>
                      <Text fontSize="xs" fontWeight="medium" color="text.primary">
                        Migrate all projects
                      </Text>
                      <Text fontSize="2xs" color="text.muted">
                        Move all existing collections to the new location
                      </Text>
                    </Box>
                  </HStack>
                </Flex>
              </fieldset>
            )}

            {/* Docker warning */}
            <Box
              px={3}
              py={2.5}
              mb={4}
              borderRadius="md"
              bg="yellow.500/10"
              border="1px solid"
              borderColor="yellow.500/30"
            >
              <Text fontSize="2xs" color="yellow.400">
                If running in Docker, ensure the new path is mounted as a volume in{" "}
                <Text as="span" fontFamily="mono">docker-compose.yml</Text>.
              </Text>
            </Box>

            {/* Error/Success feedback */}
            {error && (
              <Box
                px={3}
                py={2.5}
                mb={4}
                borderRadius="md"
                bg="red.500/10"
                border="1px solid"
                borderColor="red.500/30"
              >
                <Text role="alert" fontSize="2xs" color="red.400">{error}</Text>
              </Box>
            )}
            {success && (
              <Box
                px={3}
                py={2.5}
                mb={4}
                borderRadius="md"
                bg="green.500/10"
                border="1px solid"
                borderColor="green.500/30"
              >
                <Text role="status" fontSize="2xs" color="green.400">{success}</Text>
              </Box>
            )}

            {/* Actions */}
            <Flex justify="flex-end" gap={2} mt={5}>
              <Button size="sm" type="button" variant="outline" onClick={onClose} disabled={loading} px={4}>
                Close
              </Button>
              <Button
                size="sm"
                type="submit"
                colorPalette="green"
                disabled={!hasChanges || loading}
                loading={loading}
                px={4}
              >
                {mode === "all" ? "Migrate" : "Save"}
              </Button>
            </Flex>
          </form>
        )}
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

function EditorSettingsSection() {
  const settings = useEditorSettings();
  const fontSizeId = useId();
  const tabSizeId = useId();
  const labelProps = { fontSize: "2xs", fontWeight: "bold", textTransform: "uppercase", letterSpacing: "wider", mb: 1.5, color: "text.muted" } as const;

  return (
    <Box as="section" aria-label="Editor settings" mb={5} pb={5} borderBottom="1px solid" borderColor="border.subtle">
      <Flex alignItems="center" justifyContent="space-between" mb={3}>
        <Text fontSize="xs" fontWeight="bold" color="text.primary">Editor</Text>
        <Button size="2xs" variant="ghost" color="text.muted" onClick={resetEditorSettings}>Reset to defaults</Button>
      </Flex>
      <Flex gap={3}>
        <Box flex={1}>
          <label htmlFor={fontSizeId}><Text {...labelProps}>Font size</Text></label>
          <select id={fontSizeId} className="ide-select" value={settings.fontSize} onChange={(event) => updateEditorSettings({ fontSize: Number(event.target.value) })}>
            {FONT_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}px</option>)}
          </select>
        </Box>
        <Box flex={1}>
          <label htmlFor={tabSizeId}><Text {...labelProps}>Tab size</Text></label>
          <select id={tabSizeId} className="ide-select" value={settings.tabSize} onChange={(event) => updateEditorSettings({ tabSize: Number(event.target.value) })}>
            {TAB_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size} spaces</option>)}
          </select>
        </Box>
      </Flex>
      <Flex gap={3} mt={3}>
        <SettingToggle label="Word wrap" checked={settings.wordWrap} onChange={(wordWrap) => updateEditorSettings({ wordWrap })} />
        <SettingToggle label="Minimap" checked={settings.minimap} onChange={(minimap) => updateEditorSettings({ minimap })} />
      </Flex>
      <Text mt={2} fontSize="2xs" color="text.muted">Changes apply immediately and are saved in this browser.</Text>
    </Box>
  );
}

function SettingToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <HStack
      as="label"
      flex={1}
      gap={2.5}
      px={3}
      py={2}
      borderRadius="md"
      bg={checked ? "accent.blue/10" : "bg.surface"}
      border="1px solid"
      borderColor={checked ? "accent.blue" : "border.subtle"}
      cursor="pointer"
    >
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <Text fontSize="xs" fontWeight="medium" color="text.primary">{label}</Text>
    </HStack>
  );
}

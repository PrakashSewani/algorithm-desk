import { useId, useRef } from "react";
import { Box, Button, Flex, Kbd, Text } from "@chakra-ui/react";
import { Dialog, DialogPanel } from "@headlessui/react";

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export interface ShortcutEntry {
  keys: string[];
  label: string;
}

export const SHORTCUT_GROUPS: { title: string; items: ShortcutEntry[] }[] = [
  {
    title: "Run",
    items: [
      { keys: ["Ctrl", "Enter"], label: "Run code" },
      { keys: ["Ctrl", "Shift", "Enter"], label: "Run with custom input" },
    ],
  },
  {
    title: "Workspace",
    items: [
      { keys: ["Ctrl", "S"], label: "Save problem" },
      { keys: ["Ctrl", "K"], label: "Command palette" },
      { keys: ["Ctrl", "B"], label: "Toggle library" },
      { keys: ["Ctrl", "Shift", "T"], label: "Toggle test cases" },
      { keys: ["?"], label: "Show this help" },
    ],
  },
  {
    title: "Library",
    items: [
      { keys: ["↑", "↓"], label: "Move between rows" },
      { keys: ["←", "→"], label: "Collapse / expand collection" },
      { keys: ["Enter"], label: "Open problem" },
      { keys: ["F2"], label: "Rename" },
      { keys: ["Shift", "F10"], label: "Row actions menu" },
    ],
  },
];

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  return (
    <Dialog open={open} onClose={onClose} initialFocus={closeRef} aria-labelledby={titleId}>
      <Box position="fixed" inset={0} zIndex={50} bg="black/50" aria-hidden="true" />
      <Box position="fixed" inset={0} zIndex={50} display="flex" alignItems="center" justifyContent="center" p={4}>
        <DialogPanel style={{ width: "100%", maxWidth: "28rem" }}>
          <Box w="full" borderRadius="xl" p={6} bg="bg.elevated" border="1px solid" borderColor="border.default" boxShadow="lg" maxH="85vh" overflowY="auto">
            <Text id={titleId} fontSize="sm" fontWeight="bold" mb={4} color="text.primary">
              Keyboard shortcuts
            </Text>
            {SHORTCUT_GROUPS.map((group) => (
              <Box key={group.title} mb={4}>
                <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" mb={1.5} color="text.muted">
                  {group.title}
                </Text>
                <Box as="dl">
                  {group.items.map((item) => (
                    <Flex key={item.label} alignItems="center" justifyContent="space-between" gap={4} py={1.5} borderBottom="1px solid" borderColor="border.subtle">
                      <Text as="dt" fontSize="xs" color="text.secondary">{item.label}</Text>
                      <Flex as="dd" gap={1} flexShrink={0}>
                        {item.keys.map((key) => (
                          <Kbd key={key} fontSize="2xs">{isMac && key === "Ctrl" ? "⌘" : key}</Kbd>
                        ))}
                      </Flex>
                    </Flex>
                  ))}
                </Box>
              </Box>
            ))}
            <Flex justify="flex-end" mt={2}>
              <Button ref={closeRef} size="sm" variant="outline" onClick={onClose} px={4}>
                Close
              </Button>
            </Flex>
          </Box>
        </DialogPanel>
      </Box>
    </Dialog>
  );
}

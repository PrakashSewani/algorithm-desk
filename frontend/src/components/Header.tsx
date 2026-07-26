import {
  Braces,
  FlaskConical,
  Moon,
  PanelLeft,
  Play,
  Settings,
  Sun,
  TerminalSquare,
} from "lucide-react";
import { Box, Flex, HStack, Button, IconButton, Text } from "@chakra-ui/react";
import { useTheme } from "next-themes";

interface HeaderProps {
  hasCollections: boolean;
  currentSolution: string | null;
  currentFile: string | null;
  isRunning: boolean;
  onRun: () => void;
  onToggleTests: () => void;
  showTestCases: boolean;
  showSidebar: boolean;
  onToggleSidebar: () => void;
  showOutput: boolean;
  onToggleOutput: () => void;
  onOpenSettings: () => void;
  testSummary?: { passed: number; total: number };
  languageLabel: string;
  runtimeLabel: string;
}

export function Header({
  hasCollections,
  currentSolution,
  currentFile,
  isRunning,
  onRun,
  onToggleTests,
  showTestCases,
  showSidebar,
  onToggleSidebar,
  showOutput,
  onToggleOutput,
  onOpenSettings,
  testSummary,
  languageLabel,
  runtimeLabel,
}: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const hasFile = Boolean(currentSolution && currentFile);

  return (
    <Flex
      as="header"
      px={{ base: 2.5, sm: 4, md: 5 }}
      h="68px"
      alignItems="center"
      justifyContent="space-between"
      gap={{ base: 2, md: 5 }}
      flexShrink={0}
      bg="bg.panel"
      borderBottom="1px solid"
      borderColor="border.subtle"
    >
      <HStack gap={{ base: 2, sm: 3 }} minW={0} flex={1}>
        {hasCollections && (
          <IconButton
            aria-label={showSidebar ? "Hide practice library" : "Show practice library"}
            title={showSidebar ? "Hide practice library" : "Show practice library"}
            size="md"
            variant={showSidebar ? "subtle" : "ghost"}
            colorPalette={showSidebar ? "blue" : "gray"}
            flexShrink={0}
            onClick={onToggleSidebar}
          >
            <PanelLeft size={18} />
          </IconButton>
        )}

        <Box
          w={9}
          h={9}
          borderRadius="md"
          display={{ base: "none", lg: "flex" }}
          alignItems="center"
          justifyContent="center"
          bg="bg.elevated"
          color="text.accent"
          border="1px solid"
          borderColor="border.default"
          flexShrink={0}
          aria-hidden="true"
        >
          <Braces size={18} />
        </Box>

        <Box minW={0}>
          <Text fontSize="sm" fontWeight="700" letterSpacing="-0.02em" color="text.primary" truncate>
            {hasFile ? currentFile : "Algorithm Desk"}
          </Text>
          <Text fontSize="xs" color="text.muted" truncate display={{ base: "none", sm: "block" }}>
            {hasFile
              ? `${currentSolution} · ${languageLabel} / ${runtimeLabel}`
              : "Multilingual practice workspace"}
          </Text>
        </Box>
      </HStack>

      <Flex minW={0} maxW={{ base: "62%", md: "none" }} alignItems="center" gap={{ base: 1.5, md: 3 }}>
        <HStack
          as="nav"
          aria-label="Workspace controls"
          gap={{ base: 1, md: 3 }}
          minW={0}
          overflowX="auto"
          overscrollBehaviorX="contain"
          scrollbarWidth="none"
          css={{ "&::-webkit-scrollbar": { display: "none" } }}
        >
          {testSummary && (
            <HStack
              gap={2}
              px={3.5}
              h={9}
              borderRadius="md"
              bg={testSummary.passed === testSummary.total ? "accent.green/10" : "accent.yellow/10"}
              color={testSummary.passed === testSummary.total ? "accent.green" : "accent.yellow"}
              display={{ base: "none", md: "flex" }}
              flexShrink={0}
              aria-label={`${testSummary.passed} of ${testSummary.total} tests passed`}
            >
              <Box w={1.5} h={1.5} borderRadius="full" bg="currentColor" aria-hidden="true" />
              <Text fontSize="xs" fontWeight="700" fontFamily="mono">
                {testSummary.passed}/{testSummary.total} passed
              </Text>
            </HStack>
          )}

          {hasFile && (
            <Button
              aria-label={showTestCases ? "Hide test cases" : "Show test cases"}
              title={showTestCases ? "Hide test cases" : "Show test cases"}
              size="md"
              variant={showTestCases ? "subtle" : "ghost"}
              colorPalette={showTestCases ? "blue" : "gray"}
              onClick={onToggleTests}
              px={{ base: 3, md: 4 }}
              flexShrink={0}
            >
              <FlaskConical size={16} />
              <Text display={{ base: "none", md: "inline" }}>Cases</Text>
            </Button>
          )}

          {hasFile && (
            <IconButton
              aria-label={showOutput ? "Hide output console" : "Show output console"}
              title={showOutput ? "Hide output console" : "Show output console"}
              size="md"
              variant={showOutput ? "subtle" : "ghost"}
              colorPalette={showOutput ? "blue" : "gray"}
              flexShrink={0}
              onClick={onToggleOutput}
            >
              <TerminalSquare size={17} />
            </IconButton>
          )}

          <IconButton
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            size="md"
            variant="ghost"
            flexShrink={0}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </IconButton>

          <IconButton
            aria-label="Open workspace settings"
            title="Open workspace settings"
            size="md"
            variant="ghost"
            flexShrink={0}
            onClick={onOpenSettings}
          >
            <Settings size={17} />
          </IconButton>
        </HStack>

        {hasFile && (
          <Button
            aria-label={isRunning ? `Running ${languageLabel} solution` : `Run ${languageLabel} solution`}
            size="md"
            colorPalette="blue"
            onClick={onRun}
            loading={isRunning}
            loadingText="Running"
            minW={{ base: "46px", md: "108px" }}
            px={{ base: 3, md: 5 }}
            flexShrink={0}
            boxShadow="0 8px 24px rgba(59, 130, 246, 0.14)"
          >
            {!isRunning && <Play size={16} fill="currentColor" />}
            <Text display={{ base: "none", md: "inline" }}>Run {languageLabel}</Text>
          </Button>
        )}
      </Flex>
    </Flex>
  );
}

import {
  Braces,
  ChevronRight,
  FlaskConical,
  Keyboard,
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
  /** Number of non-empty test cases; the primary Run runs them when > 0. */
  runnableCaseCount: number;
  onRun: () => void;
  onRunCustom: () => void;
  onToggleTests: () => void;
  showTestCases: boolean;
  showSidebar: boolean;
  onToggleSidebar: () => void;
  showOutput: boolean;
  onToggleOutput: () => void;
  onOpenSettings: () => void;
}

export function Header({
  hasCollections,
  currentSolution,
  currentFile,
  isRunning,
  runnableCaseCount,
  onRun,
  onRunCustom,
  onToggleTests,
  showTestCases,
  showSidebar,
  onToggleSidebar,
  showOutput,
  onToggleOutput,
  onOpenSettings,
}: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const hasFile = Boolean(currentSolution && currentFile);
  const runsCases = runnableCaseCount > 0;
  const runLabel = runsCases ? "Run cases" : "Run";
  const runTitle = runsCases
    ? `Run all ${runnableCaseCount} test case${runnableCaseCount === 1 ? "" : "s"} (Ctrl+Enter)`
    : "Run with custom input (Ctrl+Enter)";

  return (
    <Flex
      as="header"
      px={{ base: 2, sm: 3, md: 4 }}
      h="52px"
      minH="52px"
      alignItems="center"
      justifyContent="space-between"
      gap={{ base: 2, md: 4 }}
      flexShrink={0}
      bg="bg.panel"
      borderBottom="1px solid"
      borderColor="border.subtle"
    >
      <HStack gap={{ base: 1.5, sm: 2.5 }} minW={0} flex={1}>
        {hasCollections && (
          <IconButton
            aria-label={showSidebar ? "Hide practice library" : "Show practice library"}
            title={showSidebar ? "Hide practice library (Ctrl+B)" : "Show practice library (Ctrl+B)"}
            size="sm"
            variant={showSidebar ? "subtle" : "ghost"}
            colorPalette={showSidebar ? "blue" : "gray"}
            flexShrink={0}
            onClick={onToggleSidebar}
          >
            <PanelLeft size={17} />
          </IconButton>
        )}

        {hasFile ? (
          <HStack as="nav" aria-label="Breadcrumb" gap={1} minW={0} fontSize="sm">
            <Text
              as="button"
              bg="transparent"
              border="none"
              p={0}
              cursor="pointer"
              color="text.muted"
              truncate
              maxW={{ base: "90px", sm: "200px" }}
              display={{ base: "none", sm: "block" }}
              _hover={{ color: "text.primary" }}
              onClick={() => { if (!showSidebar) onToggleSidebar(); }}
              title={`Show ${currentSolution} in the library`}
            >
              {currentSolution}
            </Text>
            <Box color="text.muted" flexShrink={0} display={{ base: "none", sm: "block" }} aria-hidden="true">
              <ChevronRight size={14} />
            </Box>
            <Text fontWeight="700" letterSpacing="-0.01em" color="text.primary" truncate aria-current="page">
              {currentFile}
            </Text>
          </HStack>
        ) : (
          <HStack gap={2} minW={0}>
            <Box color="text.accent" display={{ base: "none", sm: "block" }} aria-hidden="true">
              <Braces size={17} />
            </Box>
            <Text fontSize="sm" fontWeight="700" letterSpacing="-0.02em" color="text.primary" truncate>
              Algorithm Desk
            </Text>
          </HStack>
        )}
      </HStack>

      <Flex minW={0} alignItems="center" gap={{ base: 1, md: 2 }}>
        <HStack
          as="nav"
          aria-label="Workspace controls"
          gap={{ base: 0.5, md: 1 }}
          minW={0}
          overflowX="auto"
          overscrollBehaviorX="contain"
          scrollbarWidth="none"
          css={{ "&::-webkit-scrollbar": { display: "none" } }}
        >
          {hasFile && (
            <Button
              aria-label={showTestCases ? "Hide test cases" : "Show test cases"}
              title={showTestCases ? "Hide test cases (Ctrl+Shift+T)" : "Show test cases (Ctrl+Shift+T)"}
              size="sm"
              variant={showTestCases ? "subtle" : "ghost"}
              colorPalette={showTestCases ? "blue" : "gray"}
              onClick={onToggleTests}
              px={{ base: 2, md: 3 }}
              flexShrink={0}
            >
              <FlaskConical size={15} />
              <Text display={{ base: "none", md: "inline" }}>Cases</Text>
            </Button>
          )}

          {hasFile && (
            <IconButton
              aria-label={showOutput ? "Hide output console" : "Show output console"}
              title={showOutput ? "Hide output console" : "Show output console"}
              size="sm"
              variant={showOutput ? "subtle" : "ghost"}
              colorPalette={showOutput ? "blue" : "gray"}
              flexShrink={0}
              onClick={onToggleOutput}
            >
              <TerminalSquare size={16} />
            </IconButton>
          )}

          <IconButton
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            size="sm"
            variant="ghost"
            flexShrink={0}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </IconButton>

          <IconButton
            aria-label="Open workspace settings"
            title="Open workspace settings"
            size="sm"
            variant="ghost"
            flexShrink={0}
            onClick={onOpenSettings}
          >
            <Settings size={16} />
          </IconButton>
        </HStack>

        {hasFile && (
          <HStack gap={0} flexShrink={0} role="group" aria-label="Run">
            <Button
              aria-label={isRunning ? "Running solution" : runTitle}
              title={runTitle}
              size="sm"
              colorPalette="blue"
              onClick={onRun}
              loading={isRunning}
              loadingText={<Text as="span" display={{ base: "none", md: "inline" }}>Running</Text>}
              minW={{ base: "40px", md: "104px" }}
              px={{ base: 2.5, md: 4 }}
              borderEndRadius={0}
            >
              {!isRunning && <Play size={14} fill="currentColor" />}
              <Text as="span" display={{ base: "none", md: "inline" }}>{runLabel}</Text>
            </Button>
            <IconButton
              aria-label="Run with custom input"
              title="Run with custom input (Ctrl+Shift+Enter)"
              size="sm"
              colorPalette="blue"
              variant="subtle"
              onClick={onRunCustom}
              disabled={isRunning}
              borderStartRadius={0}
              borderStartWidth="1px"
              borderColor="accent.blue/40"
            >
              <Keyboard size={15} />
            </IconButton>
          </HStack>
        )}
      </Flex>
    </Flex>
  );
}

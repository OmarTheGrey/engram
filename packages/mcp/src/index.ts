// MCP server exposing governed read, write, explain, simulate (card E8.4) and,
// in its agent profile, every operation of the HTTP API (card E8.18); and
// the Claude Code and Codex PreToolUse hooks that block store bypasses (ADR 0022).

export type { AgentTool, Annotations, ToolContext, ToolResult } from "./agent/kit.ts";
// The kit card E8.20's extra tools are built with (ADR 0060 decision 12).
export {
  ANSWER_META,
  answered,
  answerFields,
  CONFIRM_TTL_MS,
  ConfirmTokens,
  canonical,
  DELEGATION_HEADER,
  errorResult,
  nextLine,
  type Outcome,
  withheld,
} from "./agent/kit.ts";
export {
  type AgentProfileOptions,
  type Authority,
  agentToolList,
  agentTools,
  toolsetsOf,
} from "./agent/profile.ts";
export {
  AGENT_TOOLS,
  ROUTE_TOOLS,
  ROUTES_LEFT_OUT,
  ROUTES_TO_CLI_TOOLS,
  TOOLSETS,
} from "./agent/tools.ts";
export {
  claudeCodeHook,
  codexHook,
  codexHookBypass,
  type HookDeny,
  type HookHarness,
  type HookOptions,
  type HookScope,
  harnessBypass,
  harnessHook,
  hookBypass,
  hookDeny,
  isCodexHookInput,
  isEngramToolCall,
  isHarnessInput,
  isHookInput,
  type PreToolUseInput,
  patchPaths,
  recordBlock,
  recording,
  unrecorded,
} from "./hook.ts";
export { INSTRUCTIONS_BUDGET, instructionsFor } from "./instructions.ts";
export type { McpPrompt, McpResource, McpResourceTemplate, Registry } from "./resources.ts";
export {
  createMcpServer,
  type McpOptions,
  SERVER_INFO,
  type ToolProfile,
  toolList,
} from "./server.ts";
export {
  type HttpListening,
  MCP_PATH,
  mcpHttpApp,
  serveHttp,
  serveStdio,
} from "./transports.ts";

// Card E8.20: the CLI's operations as MCP tools, for the server `engram mcp`
// launches (card E8.18's extraTools, wired in Phase B). ./context.ts has the
// rules every tool keeps; ./local.ts the operations on this machine;
// ./workspace.ts those that call a route; ./ingest.ts card TW21's two.
import { INGEST_TOOLS } from "./ingest.ts";
import { INSTALL } from "./install.ts";
import { LOCAL_TOOLS } from "./local.ts";
import { WORKSPACE_TOOLS } from "./workspace.ts";

export {
  type CliTool,
  checkArgs,
  type LaunchFlags,
  planTool,
  runTool,
  type ToolAnswer,
  type ToolContext,
  type ToolPlan,
  ToolRefusal,
} from "./context.ts";

/** Every CLI tool, each name once. */
export const CLI_TOOLS = [...WORKSPACE_TOOLS, ...INGEST_TOOLS, ...LOCAL_TOOLS, INSTALL] as const;

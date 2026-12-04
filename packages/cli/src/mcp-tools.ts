// The tools the CLI hands to the MCP server's agent profile (card E8.18,
// ADR 0060 decision 12): the CLI operations without a route (import, erase,
// keys, log verify, doctor, discover, installs) that card E8.20 builds as
// `AgentTool`s. packages/mcp cannot import packages/cli, so `engram mcp`
// passes these as `extraTools`, and its `--toolsets` check accepts their
// toolsets, so a card adding tools edits this registry, never mcp.ts.
//
// Card E8.20's tools (./tools/) are bound to the launch: its Io (the project,
// the home, the environment), its workspace flags and its --allow-path
// folders, which a tool's paths and its fallback log come from.
import type { AgentTool } from "@engram/mcp";
import { cliAgentTools, type McpLaunch } from "./tools/agent.ts";

export type { McpLaunch } from "./tools/agent.ts";

const tools: AgentTool[] = [];

/**
 * The tools `engram mcp` adds to the agent profile: card E8.20's CLI tools
 * bound to `launch`, then any registered here, in the order registered.
 */
export const mcpExtraTools = (launch?: McpLaunch): readonly AgentTool[] => [
  ...(launch === undefined ? [] : cliAgentTools(launch)),
  ...tools,
];

/** Adds `more` to the registry; returns a function that takes them out again (tests). */
export function registerMcpTools(...more: AgentTool[]): () => void {
  tools.push(...more);
  return () => {
    for (const t of more) {
      const i = tools.indexOf(t);
      if (i >= 0) tools.splice(i, 1);
    }
  };
}

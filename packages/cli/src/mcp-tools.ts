// The tools the CLI hands to the MCP server's agent profile (card E8.18,
// ADR 0060 decision 12): the CLI operations without a route (import, erase,
// keys, log verify, doctor, discover, installs) that card E8.20 builds as
// `AgentTool`s. packages/mcp cannot import packages/cli, so `engram mcp`
// passes these as `extraTools`, and its `--toolsets` check accepts their
// toolsets, so a card adding tools edits this registry, never mcp.ts.
import type { AgentTool } from "@engram/mcp";

const tools: AgentTool[] = [];

/** The tools `engram mcp` adds to the agent profile, in the order registered. */
export const mcpExtraTools = (): readonly AgentTool[] => tools;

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

// An MCP client on the Engram MCP server, in memory, for card E8.16's suites:
// this package's leak suites (the agent profile's since card E8.18) and the
// CLI's parity suite (which has no MCP SDK of its own and imports this file).
// Every call is the launch actor's, with source model, as `engram mcp --as`
// makes it; under the agent profile, governance acts are its with source user.

import type { Actor } from "@engram/core";
import type { EngramClient } from "@engram/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { answerFields } from "../src/agent/kit.ts";
import { createMcpServer } from "../src/server.ts";

/**
 * A tool caller as `actor` over `client`, every tool listed: the c7 profile
 * with memory_supersede, memory_why_not and card E8.8's approval tools, or
 * with `tools: "agent"` the agent profile (card E8.18), whose irreversible
 * acts are confirmed at once, so each probe reaches the plane: the plan's
 * answer and the act's are both returned for the scan.
 */
export async function mcpAgent(options: {
  client: EngramClient;
  actor: Actor;
  now: () => string;
  newId: () => string;
  tools?: "c7" | "agent";
}) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(
    options.tools === "agent"
      ? { ...options, tools: "agent" }
      : { ...options, supersede: true, whyNot: true, review: true },
  ).connect(serverSide);
  const mcp = new Client({ name: "leakage", version: "0" });
  await mcp.connect(clientSide);
  const once = async (name: string, args: Record<string, unknown>) => {
    const result = (await mcp.callTool({ name, arguments: args })) as {
      content: { type: string; text?: string }[];
      structuredContent?: { outcome?: unknown; confirm?: unknown };
    };
    // Every content block, and any structured content, so a scan reads all of it.
    const blocks = result.content.map((c) => c.text ?? JSON.stringify(c));
    const structured =
      answerFields(result) === undefined ? [] : [JSON.stringify(answerFields(result))];
    return { text: [...blocks, ...structured].join("\n"), structured: answerFields(result) };
  };
  return async (name: string, args: Record<string, unknown>) => {
    const first = await once(name, args);
    if (first.structured?.outcome !== "plan") return first.text;
    const act = await once(name, { ...args, confirm: first.structured.confirm });
    return `${first.text}\n${act.text}`;
  };
}

// One MCP session over stdio with the command a harness config names (card
// E8.19's e2e install case imports this, as it imports handshake.ts, so the
// SDK resolves from packages/mcp).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

/** Runs `use` on a connected client, then closes it. */
export async function stdioSession<T>(
  command: string,
  args: string[],
  cwd: string,
  env: Record<string, string>,
  use: (mcp: Client) => Promise<T>,
): Promise<T> {
  const transport = new StdioClientTransport({ command, args, cwd, env, stderr: "pipe" });
  const mcp = new Client({ name: "engram-e2e-session", version: "0" });
  await mcp.connect(transport);
  try {
    return await use(mcp);
  } finally {
    await mcp.close();
  }
}

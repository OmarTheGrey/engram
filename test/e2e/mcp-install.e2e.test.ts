// Layer 6 (docs/conventions/testing.md), card E8.19: `engram mcp install
// claude-code` into a temporary project with a temporary home, then exactly
// the command the installer wrote into `.mcp.json` launched as Claude Code
// launches it, and the MCP handshake run through it: initialize with the
// agent profile's instructions, list the tools, a write, a read, explain on
// that read; then memory_context (delegated authority, both sources), the
// skill resource and its prompts. No real home is touched.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { handshake } from "../../packages/mcp/test/handshake.ts";
import { stdioSession } from "../../packages/mcp/test/stdio-session.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const MAIN = join(REPO, "packages/cli/src/main.ts");
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("engram mcp install claude-code, then the installed command", () => {
  it("installs into a fresh project, and the entry it wrote serves the MCP handshake", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-e2e-install-"));
    const home = mkdtempSync(join(tmpdir(), "engram-e2e-install-home-"));
    dirs.push(dir, home);
    mkdirSync(join(dir, "memory"));
    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      HOME: home,
      USERPROFILE: home,
      CODEX_HOME: join(home, ".codex"),
      ENGRAM_OFFLINE: "1",
    };
    delete env.ENGRAM_DB_URL;
    delete env.ENGRAM_SERVER_URL;
    const installed = spawnSync(
      process.execPath,
      [MAIN, "mcp", "install", "claude-code", "--as", "person:dana", "--root", "memory"],
      { cwd: dir, env, encoding: "utf8", timeout: 120_000 },
    );
    expect(installed.status, installed.stderr).toBe(0);
    expect(installed.stdout).toContain(".mcp.json created");
    const entry = JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")).mcpServers.engram as {
      command: string;
      args: string[];
    };
    expect(existsSync(join(dir, ".claude", "skills", "engram", "SKILL.md"))).toBe(true);
    expect(existsSync(join(dir, ".claude", "rules", "engram.md"))).toBe(true);
    // The project server is approved by name, so Claude Code does not ask for it (second review, N9).
    const local = JSON.parse(readFileSync(join(dir, ".claude", "settings.local.json"), "utf8")) as {
      enabledMcpjsonServers?: string[];
    };
    expect(local.enabledMcpjsonServers).toEqual(["engram"]);
    // Exactly the command written, from the project, as the harness starts it.
    const content = "The install e2e release freeze starts on Friday.";
    const h = await handshake(entry.command, entry.args, dir, env, content);
    expect(h.server?.name).toBe("engram");
    // Card E8.19, phase B: a fresh install gives the agent profile under delegation.
    expect(h.instructions).toContain("Call memory_context first");
    expect(h.instructions).toContain("engram://skill");
    expect(h.tools).toEqual(
      expect.arrayContaining(["memory_context", "memory_write", "memory_read", "memory_approve"]),
    );
    expect(h.write.isError, h.write.text).toBe(false);
    expect(h.read).toContain(content);
    expect(h.explanations.length).toBeGreaterThan(0);
    // A second session through the same command: memory_context, the skill and its prompts.
    await stdioSession(entry.command, entry.args, dir, env, async (mcp) => {
      const context = (await mcp.callTool({ name: "memory_context", arguments: {} })) as {
        structuredContent?: Record<string, unknown>;
      };
      expect(context.structuredContent).toMatchObject({
        actor: { id: "person:dana" },
        authority: "delegated",
        sources: { content: "model", governance: "user" },
      });
      const skill = await mcp.readResource({ uri: "engram://skill" });
      expect((skill.contents[0] as { text: string }).text).toBe(
        readFileSync(join(dir, ".claude", "skills", "engram", "SKILL.md"), "utf8"),
      );
      const { prompts } = await mcp.listPrompts();
      expect(prompts.map((p) => p.name)).toContain("engram_orient");
    });
    // The log is the home's default, outside the project (decision D9).
    expect(existsSync(join(home, ".engram", "engram.db"))).toBe(true);
    expect(existsSync(join(dir, ".engram"))).toBe(false);
  }, 180_000);
});

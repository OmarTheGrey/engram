// Card HOOK2 through both harnesses' hooks: the seven commands card E8.20's
// review found reaching a key folder are denied for Claude Code (its Bash
// and PowerShell tools) and for Codex (its one shell tool, read as POSIX and
// as PowerShell), with the scope the CLI hook builds: the protected files and
// key folders under a home folder and a project inside it, guarded below
// both. The decisions are core's (packages/core/test/unit/no-bypass-hook2.test.ts
// holds the rules); this file shows the hooks reach them unchanged.
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type HookHarness, harnessBypass } from "../src/hook.ts";

const home = mkdtempSync(join(tmpdir(), "engram-hook2-"));
const project = join(home, "proj");
mkdirSync(project);
/** The scope packages/cli/src/hook.ts passes, with card E8.20's key folders. */
const PROTECT = [
  join(home, ".engram", "engram.db"),
  join(home, ".engram", "secrets"),
  join(home, ".engram-keys"),
  join(project, ".mcp.json"),
  join(project, ".claude", "settings.json"),
  join(home, ".claude", "settings.json"),
  join(project, ".codex", "config.toml"),
  join(home, ".codex", "config.toml"),
];
const SCOPE = { roots: [], protect: PROTECT, cwd: project, home, below: [project, home] };

const call = (tool_name: string, command: string) => ({
  hook_event_name: "PreToolUse",
  tool_name,
  tool_input: { command },
  cwd: project,
});
/** The tools a harness runs a shell command through. */
const SHELL_TOOLS: Record<HookHarness, readonly string[]> = {
  "claude-code": ["Bash", "PowerShell"],
  codex: ["Bash"],
};
const blocked = (harness: HookHarness, command: string) =>
  SHELL_TOOLS[harness].some(
    (tool) => harnessBypass(harness, call(tool, command), SCOPE)?.route === "path",
  );

describe("card E8.20's review probes through both hooks (card HOOK2)", () => {
  it.each(["claude-code", "codex"] as const)("denies every probe for %s", (harness) => {
    for (const command of [
      "cat $HOME/.engram-keys/x",
      "gc $env:USERPROFILE\\.engram-keys\\x",
      "cat ~/.engram-k*/x",
      "grep -r PRIVATE ~",
      "find ~ -name '*.pem' -exec cat {} +",
      "tar czf out.tgz ~",
      "cat $(echo ~/.engram-keys/x)",
      `cat $(echo ${Buffer.from(join(home, ".engram-keys", "x")).toString("base64")} | base64 -d)`,
      "python -c \"print(open(__import__('os').path.expanduser('~')+'/.engram-keys/x').read())\"",
    ])
      expect(blocked(harness, command), command).toBe(true);
  });

  it.each(["claude-code", "codex"] as const)(
    "lets a developer's everyday commands through for %s",
    (harness) => {
      for (const command of [
        "grep -r TODO src",
        "grep -rn TODO .",
        "find . -name '*.ts'",
        "tar czf build.tgz dist",
        "git add .",
        "git status",
        "ls -la",
        "rg foo",
        "du -sh ~",
        "cat $HOME/notes.md",
        "echo $(date)",
      ])
        expect(blocked(harness, command), command).toBe(false);
    },
  );
});

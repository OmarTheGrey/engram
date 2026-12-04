// Card HOOK2 through both harnesses' hooks: the seven commands card E8.20's
// review found reaching a key folder are denied for Claude Code (its Bash
// tool, read as POSIX, and its PowerShell tool) and for Codex (its one shell
// tool, under each reading it is given), with the scope the CLI hook builds:
// the protected files and key folders under a home folder and a project
// inside it, guarded below both. A probe valid in both readings is denied in
// every one of them. The decisions are core's
// (packages/core/test/unit/no-bypass-hook2.test.ts holds the rules); this file
// shows the hooks reach them unchanged.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { codexHookBypass, codexReadings, hookBypass } from "../src/hook.ts";

const home = mkdtempSync(join(tmpdir(), "engram-hook2-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));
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

type Reading = "posix" | "powershell";
const call = (tool_name: string, command: string) => ({
  hook_event_name: "PreToolUse",
  tool_name,
  tool_input: { command },
  cwd: project,
});
/** Whether Claude Code's tool for `reading` is refused the command. */
const claudeCode = (reading: Reading, command: string) =>
  hookBypass(call(reading === "posix" ? "Bash" : "PowerShell", command), SCOPE)?.route === "path";
/** Whether Codex's shell tool, read only as `reading`, is refused the command. */
const codex = (reading: Reading, command: string) =>
  codexHookBypass(call("Bash", command), { ...SCOPE, readings: [reading] })?.route === "path";
const HARNESSES = [
  ["claude-code", claudeCode],
  ["codex", codex],
] as const;

/** Each probe, with the readings in which it reaches a key folder. */
const PROBES: readonly (readonly [string, readonly Reading[]])[] = [
  ["cat $HOME/.engram-keys/x", ["posix", "powershell"]],
  ["gc $env:USERPROFILE\\.engram-keys\\x", ["powershell"]],
  ["cat ~/.engram-k*/x", ["posix", "powershell"]],
  ["grep -r PRIVATE ~", ["posix", "powershell"]],
  ["find ~ -name '*.pem' -exec cat {} +", ["posix", "powershell"]],
  ["tar czf out.tgz ~", ["posix", "powershell"]],
  ["cat $(echo ~/.engram-keys/x)", ["posix", "powershell"]],
  [
    `cat $(echo ${Buffer.from(join(home, ".engram-keys", "x")).toString("base64")} | base64 -d)`,
    ["posix"],
  ],
  [
    "python -c \"print(open(__import__('os').path.expanduser('~')+'/.engram-keys/x').read())\"",
    ["posix", "powershell"],
  ],
  // The fix pass's probes.
  ["cd ~ && cat $PWD/.engram-keys/x", ["posix", "powershell"]],
  ["ln -s ~ h && cat h/.engram-keys/x", ["posix"]],
  ["printf 'cat ~/.%s/x' engram-keys | sh", ["posix"]],
];

describe("card E8.20's review probes through both hooks (card HOOK2)", () => {
  it.each(HARNESSES)("denies every probe for %s, in every reading it is valid in", (_, denied) => {
    for (const [command, readings] of PROBES)
      expect(
        readings.every((reading) => denied(reading, command)),
        command,
      ).toBe(true);
  });

  it.each(HARNESSES)("lets a developer's everyday commands through for %s", (_, denied) => {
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
      'eval "$(ssh-agent -s)"',
    ])
      expect(
        (["posix", "powershell"] as const).some((reading) => denied(reading, command)),
        command,
      ).toBe(false);
    // bash's `*` skips the project's `.codex` and `.claude`; PowerShell's does not.
    for (const command of ["ls *", "git add *", "wc -l *", "du -sh * | sort -h"])
      expect(denied("posix", command), command).toBe(false);
  });

  it("reads Codex's shell tool as PowerShell too on Windows only, where Codex's shell is PowerShell", () => {
    expect(codexReadings("win32")).toEqual(["posix", "powershell"]);
    expect(codexReadings("linux")).toEqual(["posix"]);
    expect(codexReadings("darwin")).toEqual(["posix"]);
  });
});

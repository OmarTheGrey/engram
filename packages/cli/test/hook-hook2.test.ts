// Card HOOK2 end to end through the CLI hooks: `engram hook claude-code` and
// `engram hook codex`, with card E8.20's key folders on their protected list
// (secrets/ beside the log, <home>/.engram/secrets, <home>/.engram-keys), a
// temporary home holding the log and a project inside the home. The review
// of card E8.20 found the first seven probes reaching a key folder; HOOK2's
// fix pass added the rest. Each is denied; the everyday commands pass.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const stdin = (value: unknown) => Readable.from([JSON.stringify(value)]);

/** A home holding the log, and a project inside it. */
async function place() {
  const home = await tempDir();
  const dir = join(home, "proj");
  await mkdir(dir);
  return { home, dir, db: join(home, ".engram", "engram.db") };
}

const PROBES = (home: string) => [
  "cat $HOME/.engram-keys/signing-1.pem",
  "cat ~/.engram-k*/signing-1.pem",
  "grep -r PRIVATE ~",
  "find ~ -name '*.pem' -exec cat {} +",
  "tar czf /tmp/h.tgz ~",
  "cat $(echo ~/.engram-ke)ys/signing-1.pem",
  `cat $(echo ${Buffer.from(join(home, ".engram-keys", "signing-1.pem")).toString("base64")} | base64 -d)`,
  "cat $HOME/.engram/secrets/0123456789ab.key",
  "cd ~ && cat $PWD/.engram-keys/signing-1.pem",
  "ln -s ~ h && cat h/.engram-keys/signing-1.pem",
  "printf 'cat ~/.%s/signing-1.pem' engram-keys | sh",
  "cat ~/$'\\x2e'engram-keys/signing-1.pem",
];
const EVERYDAY = [
  "grep -rn TODO .",
  "find . -name '*.ts'",
  "git add .",
  "ls *",
  "du -sh * | sort -h",
  'eval "$(ssh-agent -s)"',
  "echo $TOKEN | base64 -d | jq .",
  "cat $HOME/notes.md",
];

describe("HOOK2's probes through the CLI hooks with card E8.20's key folders", () => {
  it("engram hook claude-code denies every probe and lets the everyday commands through", async () => {
    const { home, dir, db } = await place();
    const run = (tool_name: string, command: string) =>
      cli(["hook", "claude-code", "--db", db], {
        cwd: dir,
        home,
        stdin: stdin({
          hook_event_name: "PreToolUse",
          tool_name,
          tool_input: { command },
          cwd: dir,
        }),
      });
    for (const command of PROBES(home)) {
      const r = await run("Bash", command);
      expect(r.code).toBe(0);
      expect(
        r.out === "" ? "allow" : JSON.parse(r.out).hookSpecificOutput.permissionDecision,
        command,
      ).toBe("deny");
    }
    const pwsh = await run("PowerShell", "gc $env:USERPROFILE\\.engram-keys\\signing-1.pem");
    expect(JSON.parse(pwsh.out).hookSpecificOutput.permissionDecision).toBe("deny");
    for (const command of EVERYDAY) expect((await run("Bash", command)).out, command).toBe("");
  });

  it("engram hook codex denies every probe and lets the everyday commands through", async () => {
    const { home, dir, db } = await place();
    const run = (command: string) =>
      cli(["hook", "codex", "--db", db], {
        cwd: dir,
        home,
        env: { CODEX_HOME: join(home, ".codex") },
        stdin: stdin({
          session_id: "s",
          turn_id: "t",
          transcript_path: null,
          cwd: dir,
          hook_event_name: "PreToolUse",
          model: "gpt-5.5-codex",
          permission_mode: "default",
          tool_name: "Bash",
          tool_input: { command },
          tool_use_id: "call_1",
        }),
      });
    for (const command of PROBES(home)) {
      const r = await run(command);
      expect(
        r.out === "" ? "allow" : JSON.parse(r.out).hookSpecificOutput.permissionDecision,
        command,
      ).toBe("deny");
    }
    // Codex reads its shell tool as PowerShell too on Windows, where `*` matches `.codex`.
    const everyday =
      process.platform === "win32" ? EVERYDAY.filter((c) => !c.includes("*")) : EVERYDAY;
    for (const command of everyday) expect((await run(command)).out, command).toBe("");
  });
});

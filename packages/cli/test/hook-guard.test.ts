// The hook's watch (card GV65's review): whatever becomes of the process that
// decides, the one the harness started answers with a refusal, and ends, well
// inside the time its installed entry gives it. The deciding process is played
// here by one that is stuck in a disk call, one that dies, and one that is
// stuck after it has said a block; each is run as a process, since how one
// ends while another is stuck is what is tested.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { entrySeconds, watched } from "../src/hook-guard.ts";
import { unrecordedText } from "../src/hook-notes.ts";
import { tempDir } from "./helpers.ts";

const GUARD = new URL("../src/hook-guard.ts", import.meta.url).href;
const WINDOWS = process.platform === "win32";
/** The entry's timeout: two thirds of it is when the watch answers. */
const GIVEN = 9;

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
/** The deciding process the last run left, by the number it wrote. */
const leftBy = async (dir: string) => Number(await readFile(join(dir, "player.pid"), "utf8"));
const runs: string[] = [];
// One that has said a block is left to record it, and is stuck here: it is ended before its folder is removed.
afterEach(async () => {
  for (const dir of runs.splice(0)) {
    const pid = existsSync(join(dir, "player.pid")) ? await leftBy(dir) : undefined;
    if (pid !== undefined && alive(pid)) process.kill(pid, "SIGKILL");
    await rm(dir, { recursive: true, force: true, maxRetries: 60, retryDelay: 500 });
  }
}, 60_000);

/** A process that decides nothing: `stuck` before or after it says a block, or dead. */
const player = (dir: string) => `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const [mode] = process.argv.slice(3);
const how = process.env.HOW;
if (mode === "late") {
  writeFileSync(${JSON.stringify(join(dir, "late.json"))}, readFileSync(0));
  process.exit(0);
}
writeFileSync(${JSON.stringify(join(dir, "player.pid"))}, String(process.pid));
if (how === "dies") process.exit(3);
const block = "\\u0001" + JSON.stringify({ early: true }) + "\\n";
const lost = "\\u0002" + JSON.stringify({ store: "files", route: "path", as: "agent:x", why: "it ended", deny: { lost: true } });
if (how === "says it and dies") { process.stdout.write(block + lost + "\\n", () => process.exit(3)); await new Promise(() => {}); }
if (how === "dies as it says it") { process.stdout.write(block + lost.slice(0, 30), () => process.exit(3)); await new Promise(() => {}); }
if (how === "says all three") { process.stdout.write(block + lost + '\\n{"last":true}\\n', () => process.exit(0)); await new Promise(() => {}); }
if (how === "usage") { process.stderr.write("engram: unknown flag"); process.exit(2); }
if (how === "allows") { process.stdout.write("\\u0003\\n", () => process.exit(0)); await new Promise(() => {}); }
if (how === "says nothing") process.exit(0);
if (how === "says all three and stays") process.stdout.write(block + lost + '\\n{"last":true}\\n');
if (how === "says part of the third and stays") process.stdout.write(block + lost + '\\n{"last":');
if (how === "ends in its answer") { process.stdout.write(block + lost + '\\n{"last":', () => process.exit(0)); await new Promise(() => {}); }
if (how === "ends in its only answer") { process.stdout.write('{"last":', () => process.exit(0)); await new Promise(() => {}); }
if (how === "says first") process.stdout.write("\\u0001" + JSON.stringify({ early: true }) + "\\n");
if (how === "says both") { process.stdout.write("\\u0001{\\"early\\":true}\\n{\\"last\\":true}\\n"); process.exit(0); }
if (how === "loops") for (;;);
// A disk call that does not return for some 21 seconds on Windows, and never elsewhere.
if (how.endsWith("stays")) setInterval(() => {}, 1_000);
else setTimeout(() => ${
  WINDOWS
    ? 'existsSync("\\\\\\\\192.0.2.77\\\\a\\\\x")'
    : `readFileSync(${JSON.stringify(join(dir, "pipe"))})`
}, 200);
`;

async function watch(how: string) {
  const dir = await tempDir();
  runs.push(dir);
  await mkdir(join(dir, ".claude"));
  await writeFile(
    join(dir, ".claude", "settings.json"),
    JSON.stringify({
      hooks: {
        PreToolUse: [
          { hooks: [{ type: "command", command: "other", timeout: 1 }] },
          {
            hooks: [
              { type: "command", command: "engram", args: ["hook", "claude-code"], timeout: GIVEN },
            ],
          },
        ],
      },
    }),
  );
  if (!WINDOWS) execFileSync("mkfifo", [join(dir, "pipe")]);
  await writeFile(join(dir, "player.mjs"), player(dir));
  await writeFile(
    join(dir, "watch.mjs"),
    `import { watchHook } from ${JSON.stringify(GUARD)};
process.exit(await watchHook("claude-code", { args: ["hook", "claude-code", "--root", "mem"], self: [${JSON.stringify(
      join(dir, "player.mjs"),
    )}], stdin: process.stdin, stdout: process.stdout, stderr: process.stderr, cwd: process.cwd(), env: process.env }));`,
  );
  const started = performance.now();
  const child = spawn(
    process.execPath,
    [pathToFileURL(join(dir, "watch.mjs")).pathname.slice(WINDOWS ? 1 : 0)],
    {
      cwd: dir,
      env: { ...process.env, HOW: how, CLAUDE_PROJECT_DIR: dir, HOME: dir, USERPROFILE: dir },
      windowsHide: true,
    },
  );
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => {
    out += d;
  });
  child.stderr.setEncoding("utf8").on("data", (d: string) => {
    err += d;
  });
  child.stdin.end(JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" } }));
  // `close`, as a harness waits for it: the process has ended and nothing holds its output open.
  const code = await new Promise((done) => child.on("close", done));
  return { dir, code, out, err, ms: performance.now() - started };
}

/** Longer than two thirds of the entry's time, for a busy machine, and far less than the stuck call takes. */
const SOON = 16_000;

describe("the hook's watch", () => {
  it.each(["stuck in a disk call", "loops"])(
    "refuses a call in time when the process that decides is %s",
    async (how) => {
      const r = await watch(how);
      expect(r.code).toBe(0);
      const said = JSON.parse(r.out).hookSpecificOutput;
      expect(said).toMatchObject({ hookEventName: "PreToolUse", permissionDecision: "deny" });
      expect(said.permissionDecisionReason).toContain("could not be checked in the 6 s there are");
      expect(r.ms).toBeGreaterThan(5_000);
      expect(r.ms).toBeLessThan(SOON);
      // And the call is handed to a process that records it.
      const late = join(r.dir, "late.json");
      await expect.poll(() => existsSync(late), { timeout: 20_000 }).toBe(true);
      await expect
        .poll(async () => JSON.parse((await readFile(late, "utf8")) || "null"))
        .toMatchObject({
          tool_input: { command: "ls" },
        });
    },
    60_000,
  );

  it("refuses at once when it dies", async () => {
    const r = await watch("dies");
    expect(r.code).toBe(0);
    expect(r.out).toContain('"permissionDecision":"deny"');
    expect(r.out).toContain("ended without an answer");
    expect(r.ms).toBeLessThan(SOON);
  }, 60_000);

  it("gives the block it has said when it is stuck after it, and only the last answer when there are two", async () => {
    const stuck = await watch("says first");
    expect(stuck).toMatchObject({ code: 0, out: '{"early":true}\n' });
    // It is left to finish its record, not ended.
    expect(alive(await leftBy(stuck.dir))).toBe(true);
    expect(await watch("says both")).toMatchObject({ code: 0, out: '{"last":true}\n' });
    expect(await watch("says all three")).toMatchObject({ code: 0, out: '{"last":true}\n' });
  }, 60_000);

  it("refuses and leaves a line for doctor when it ends after its block with no record made", async () => {
    const r = await watch("says it and dies");
    expect(r).toMatchObject({ code: 0, out: '{"lost":true}\n' });
    expect(unrecordedText(r.dir)).toMatch(/^1 blocked call is not in the log, .*: it ended;/);
    // Cut short in what it says, the block it had said still stands.
    const cut = await watch("dies as it says it");
    expect(cut).toMatchObject({ code: 0, out: '{"early":true}\n' });
  }, 60_000);

  it("answers as soon as the record is said, and not before the whole of it is here", async () => {
    const r = await watch("says all three and stays");
    expect(r).toMatchObject({ code: 0, out: '{"last":true}\n' });
    // It is left to close the log and end, and its end is not waited for.
    expect(r.ms).toBeLessThan(5_000);
    expect(alive(await leftBy(r.dir))).toBe(true);
    const part = await watch("says part of the third and stays");
    expect(part).toMatchObject({ code: 0, out: '{"early":true}\n' });
  }, 60_000);

  it("passes on no answer that was cut short", async () => {
    expect(await watch("ends in its answer")).toMatchObject({ code: 0, out: '{"lost":true}\n' });
    const only = await watch("ends in its only answer");
    expect(only.code).toBe(0);
    expect(JSON.parse(only.out).hookSpecificOutput.permissionDecision).toBe("deny");
  }, 60_000);

  it("takes silence for no answer: a process that could not load the check may end so", async () => {
    const r = await watch("says nothing");
    expect(r.code).toBe(0);
    expect(r.out).toContain('"permissionDecision":"deny"');
    expect(r.out).toContain("ended without an answer");
  }, 60_000);

  it("adds nothing to a call that goes on, and passes a wrong flag on as it is", async () => {
    expect(await watch("allows")).toMatchObject({ code: 0, out: "", err: "" });
    expect(await watch("usage")).toMatchObject({ code: 2, out: "", err: "engram: unknown flag" });
  }, 60_000);

  it("watches the hook alone, and reads the time of its own entries", () => {
    expect(watched(["hook", "claude-code", "--root", "x"])).toBe("claude-code");
    expect(watched(["hook", "--root", "x", "codex"])).toBe("codex");
    for (const args of [["hook", "install", "codex"], ["hook", "decide", "codex"], ["read"], []])
      expect(watched(args)).toBeUndefined();
    const entry = (more: object) => ({ command: "engram", args: ["hook", "codex"], ...more });
    const settings = (...hooks: object[]) => ({ hooks: { PreToolUse: [{ hooks }] } });
    expect(
      entrySeconds(
        "codex",
        settings(entry({ timeout: 20 }), entry({}), { command: "x", timeout: 1 }),
      ),
    ).toEqual([20, 60]);
    for (const broken of [null, 1, {}, { hooks: { PreToolUse: [null, { hooks: 3 }] } }])
      expect(entrySeconds("codex", broken)).toEqual([]);
  });
});

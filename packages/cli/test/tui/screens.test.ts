// The docs' TUI screenshots (`make tui-screens`, packages/cli/scripts/tui-screens.ts):
// the script's frame capture, without Chromium, for four screens, against
// the committed .ansi files under docs/design/screens/, so a TUI change that
// moves them is caught here and the screenshots are regenerated with it.
// The capture writes nothing outside its temporary workspace: not the
// repository's tracked files, not the real ~/.engram. Card TW43 adds Ask a
// twin (twin-ask) to the four, and holds its two refusals, what sam kept and
// a person no one holds, to one frame but for the name.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  keyIdStandIns,
  OUT,
  REPO,
  SCREENS,
  shoot,
  TEMP_PREFIX,
  WORK,
  workFolder,
} from "../../scripts/tui-screens.ts";

const CHECKED = ["home", "read", "write-deny", "twin-ask"];

/** The real ~/.engram as names, sizes and times; empty when it does not exist. */
function realEngram(): string[] {
  const dir = join(homedir(), ".engram");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map((f) => {
    const s = statSync(join(dir, f));
    return `${f} ${s.size} ${s.mtimeMs}`;
  });
}

const gitStatus = () =>
  execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
    cwd: REPO,
    encoding: "utf8",
  });

describe("make tui-screens", () => {
  it("captures home, read, write deny and Ask a twin byte for byte as committed, writing only inside its workspace", async () => {
    const temp = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    const work = join(temp, "work");
    const before = { engram: realEngram(), git: gitStatus() };
    for (const name of CHECKED) {
      const spec = SCREENS.find((s) => s.name === name);
      if (spec === undefined) throw new Error(`no screen ${name}`);
      const shot = await shoot(spec, "dark", work);
      expect(shot.ansi, name).toBe(readFileSync(join(OUT, `${shot.file}.ansi`), "utf8"));
      // No folder of this machine is drawn.
      expect(shot.ansi).not.toContain(work);
    }
    expect(realEngram()).toEqual(before.engram);
    expect(gitStatus()).toBe(before.git);
    // Everything the sessions wrote is in the workspace: its log, store and home.
    expect(existsSync(join(work, "engram.db"))).toBe(true);
    expect(existsSync(join(work, "home", ".engram", "tui.json"))).toBe(false);
    rmSync(temp, { recursive: true, force: true });
  }, 60_000);

  it("card GV49: draws the doctor screen byte for byte alike on two fresh workspaces, its digest key id a stand-in and no folder of this checkout", async () => {
    const spec = SCREENS.find((s) => s.name === "doctor");
    if (spec === undefined) throw new Error("no screen doctor");
    const shots: string[] = [];
    for (const n of [1, 2]) {
      const temp = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
      const work = join(temp, "work");
      const shot = await shoot(spec, "dark", work);
      shots.push(shot.ansi);
      rmSync(temp, { recursive: true, force: true });
      expect(shot.ansi, `run ${n}`).toMatch(/digest key {6}keyed: key [0-9a-f]{8},/);
      expect(shot.ansi).not.toContain(work);
      expect(shot.ansi).not.toContain(REPO);
    }
    // Each fresh log draws its own key; the stand-in is the same.
    expect(shots[1]).toBe(shots[0]);
    expect(shots[0]).toContain(`key ${keyIdStandIns("key 00000000").slice(4)},`);
  }, 120_000);

  // Card GV36: the picture was taken after the session had closed, so a screen
  // whose close takes a moment (a server to stop) was drawn as the empty
  // screen the interface leaves behind, while its text had passed the check.
  it("draws the frame its text was checked on, also when the session takes a moment to close", async () => {
    const spec = SCREENS.find((s) => s.name === "serve");
    if (spec === undefined) throw new Error("no screen serve");
    const temp = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    const shot = await shoot(
      {
        ...spec,
        // As the screen's own keys, on a port the system picks.
        drive: async (d) => {
          await d.press("h", " ", " ");
          await d.focus("port");
          await d.press("\x15");
          await d.type("0");
          await d.press("\x13");
          await d.waitFor("listening");
        },
      },
      "dark",
      join(temp, "work"),
    );
    expect(shot.text).toContain("listening");
    for (const drawn of [shot.ansi, shot.html]) {
      expect(drawn).toContain("listening");
      expect(drawn).toContain("running");
    }
    rmSync(temp, { recursive: true, force: true });
  }, 60_000);

  it("takes a work folder only under .engram/tui-screens/ or a temp folder of its own prefix, which it empties (N-2)", async () => {
    expect(workFolder(WORK)).toBe(WORK);
    for (const ok of [
      join(tmpdir(), `${TEMP_PREFIX}abc`),
      join(tmpdir(), `${TEMP_PREFIX}abc`, "work"),
      join(REPO, ".engram", "tui-screens", "other"),
    ])
      expect(workFolder(ok), ok).toBe(ok);
    for (const bad of [
      REPO,
      join(REPO, "docs"),
      join(REPO, ".engram"),
      join(REPO, ".engram", "tui-screens"),
      join(REPO, ".engram", "runs"),
      join(REPO, ".engram", "upstream"),
      join(REPO, ".engram", "tui-screens", "..", "runs"),
      join(tmpdir(), "engram-screens-work"),
      join(tmpdir(), "claude", `${TEMP_PREFIX}x`),
      join(REPO, ".engram", "..", "docs"),
      join(REPO, ".engramx", "work"),
      tmpdir(),
      homedir(),
      join(homedir(), ".engram"),
    ])
      expect(() => workFolder(bad), bad).toThrow(/is not under/);
    // The capture refuses one too, before it removes or makes anything.
    const spec = SCREENS.find((s) => s.name === "home");
    if (spec === undefined) throw new Error("no screen home");
    const outside = join(REPO, "tui-screens-no-such-work");
    await expect(shoot(spec, "dark", outside)).rejects.toThrow(/is not under/);
    expect(existsSync(outside)).toBe(false);
  });

  it("draws the refusal alike for what sam kept and a person no one holds, but for the name (card TW43)", async () => {
    const temp = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    const work = join(temp, "work");
    const frame = async (name: string, person: string) => {
      const spec = SCREENS.find((s) => s.name === name);
      if (spec === undefined) throw new Error(`no screen ${name}`);
      const shot = await shoot(spec, "dark", work);
      expect(shot.ansi).toBe(readFileSync(join(OUT, `${shot.file}.ansi`), "utf8"));
      return shot.ansi
        .replaceAll(`person:${person}`, "<person>")
        .replace(new RegExp(String.raw`\b${person}\b`, "g"), "<name>");
    };
    const kept = await frame("twin-ask-refused", "sam");
    expect(kept).toContain("Ask the person");
    expect(await frame("twin-ask-unknown", "kit")).toBe(kept);
    rmSync(temp, { recursive: true, force: true });
  }, 60_000);
});

// Card GV59e2: a command of the terminal interface runs beside its keys.
// While one works a key is read, drawn and acted on; esc leaves it
// (docs/design/tui.md 10.2); an answer that comes late is said and replaces
// nothing; and only the lines a key changed are drawn. Counted, not timed: the
// commands are the test's hand, but for the thread itself, whose answers are
// held to the same command run in place.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Io } from "../../src/run.ts";
import {
  backgroundRunner,
  type CommandThread,
  type RunResult,
  runCommand,
} from "../../src/tui/runner.ts";
import type { WriteScreen } from "../../src/tui/screens/write.ts";
import { NOW, REPO, tempDir, testId } from "../helpers.ts";
import { byHand, startHarness, turn } from "./harness.ts";

const ESC = String.fromCharCode(27);
const USABLE = { owner: "dana", db: "engram.db", root: "mem" };

async function folders() {
  const cwd = await tempDir();
  const home = join(cwd, "home");
  mkdirSync(home);
  mkdirSync(join(cwd, "mem"));
  return { cwd, home };
}

describe("a key while a command runs", () => {
  it("types on while a write is checked, and the answer to older words is dropped", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: USABLE, run: hand.run });
    h.app.openCommand(h.commandNamed("write"));
    await h.focusField("content");
    await h.type("The queue drains");
    const screen = h.app.top() as WriteScreen;
    void screen.check(h.app);
    expect(hand.asked).toHaveLength(1);
    // The check has not answered, and the next words are in the field already.
    await h.type(" at noon");
    expect((await h.frame()).join("\n")).toContain("The queue drains at noon");
    void screen.check(h.app);
    const [older, newer] = hand.asked;
    const said = (decision: string): Partial<RunResult> => ({
      calls: [
        {
          method: "POST",
          path: "/api/v1/items/check",
          status: 200,
          body: { decision, reason: `as ${decision}`, policy_id: "p" },
        },
      ],
    });
    newer?.answer(said("allow"));
    await turn();
    older?.answer(said("deny"));
    await turn();
    expect(screen.previewAnswer()?.decision).toBe("allow");
    await h.quit();
  });

  it("esc leaves the command; its late answer is said and replaces nothing", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: USABLE, run: hand.run });
    const spec = h.commandNamed("policy history");
    const acted = h.app.act(spec, ["policy", "history"], {});
    await turn();
    expect((await h.frameNow())[22]).toMatch(/^\$ engram policy history +working/);
    h.term.send(ESC);
    expect(await acted).toBeUndefined();
    expect((await h.frame())[23]).toContain("the call is still finishing");
    // The person goes on, and is somewhere else when the answer comes.
    h.app.openCommand(h.commandNamed("write"));
    await h.focusField("content");
    await h.type("typed meanwhile");
    const results = h.app.results.length;
    hand.asked[0]?.answer({ code: 1, out: "late" });
    await turn();
    const after = await h.frame();
    expect(h.app.top().kind).toBe("write");
    expect(after.join("\n")).toContain("typed meanwhile");
    expect(after.join("\n")).not.toContain("late\n");
    expect(after[23]).toContain(
      "finished: engram policy history   exit 1   ctrl+y shows its answer",
    );
    // It is in the session's commands all the same, and in nothing a screen reads.
    expect(h.app.ran.map((r) => r.code)).toEqual([1]);
    expect(h.app.results.length).toBe(results);
    await h.quit();
  });

  it("says how far a long command is on its busy line, and nothing of one that was left", async () => {
    const hand = byHand();
    const fire: (() => void)[] = [];
    const h = await startHarness({
      ...(await folders()),
      env: { COLORFGBG: "15;0" },
      given: USABLE,
      run: hand.run,
      timers: {
        later: (fn) => {
          fire.push(fn);
          return { cancel: () => undefined };
        },
        repeat: () => ({ cancel: () => undefined }),
      },
    });
    const acted = h.app.act(h.commandNamed("log verify"), ["log", "verify"], {});
    await turn();
    fire.at(-1)?.();
    hand.asked[0]?.say("engram log verify: 40,000 of 100,000 entries\n");
    expect((await h.frameNow())[21]).toContain(
      "running engram log verify: engram log verify: 40,000 of 100,000 entries",
    );
    h.term.send(ESC);
    await acted;
    hand.asked[0]?.say("engram log verify: 90,000 of 100,000 entries\n");
    expect((await h.frame()).join("\n")).not.toContain("90,000");
    hand.asked[0]?.answer();
    await h.quit();
  });
});

describe("the thread commands run on", () => {
  const io = async (): Promise<Io> => {
    const { cwd, home } = await folders();
    return {
      ...{ out: () => undefined, err: () => undefined, cwd, home, now: () => NOW },
      ...{ newId: () => testId(1), env: { ENGRAM_OFFLINE: "1" } },
      ...{ nodeVersion: process.versions.node, repo: REPO },
    };
  };
  const loaded = async (o: Io) => {
    const beside = backgroundRunner();
    beside.start();
    // Until it is loaded a command runs here; the first that is counted there ran there.
    for (let i = 0; i < 400; i++) {
      const asked = beside.run(["policy", "--policy", "strict"], o);
      const there = beside.running() === 1;
      await asked;
      if (there) return beside;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error("the thread never loaded");
  };

  it("answers as the same command run in place does, and leaves this thread to the keys", async () => {
    const o = await io();
    const beside = await loaded(o);
    const as = ["--as", "person:dana", "--member", "person:dana", "--db", "engram.db"];
    const write = [
      ...["write", "--scope", "person:dana", "--content", "The queue drains at noon."],
      ...[...as, "--root", "mem", "--owner", "dana"],
    ];
    let turns = 0;
    let done = false;
    const wrote = beside.run(write, o).finally(() => {
      done = true;
    });
    while (!done) {
      turns++;
      await new Promise((r) => setImmediate(r));
    }
    expect(await wrote).toMatchObject({ code: 0, err: "" });
    // The write's own calls hold a thread for as long as they take: here the loop went on.
    expect(turns).toBeGreaterThan(20);
    for (const argv of [
      ["events", ...as],
      ["events", ...as, "--json"],
      ["policy", "--policy", "medium"],
      ["write", ...as],
      ["nonsense"],
    ]) {
      const there = await beside.run(argv, o);
      expect(there, argv.join(" ")).toEqual(await runCommand(argv, o));
    }
  }, 60_000);

  it("that dies says so and where to look, and the next command runs here", async () => {
    const o = await io();
    const heard: Record<string, (x: never) => void> = {};
    const refs: string[] = [];
    const fake: CommandThread = {
      postMessage: () => undefined,
      on: (event: string, f: (x: never) => void) => {
        heard[event] = f;
        refs.push("on");
      },
      ref: () => refs.push("ref"),
      unref: () => refs.push("unref"),
      terminate: () => refs.push("terminate"),
    };
    const beside = backgroundRunner(() => fake);
    beside.start();
    heard.message?.({ ready: true } as never);
    const asked = beside.run(["write", "--content", "x"], o);
    const looked = beside.run(["log", "verify"], o);
    const filed = beside.run(["log", "checkpoint", "--out", "c.txt"], o);
    expect(beside.running()).toBe(3);
    heard.exit?.(1 as never);
    const died = (command: string, then: string) => ({
      ...{ code: 1, out: "", lost: true },
      err: `engram ${command}: it stopped before it answered (its thread ended); ${then}\n`,
    });
    expect(await asked).toMatchObject(
      died(
        "write",
        "each change it was to make is in the log, or was not made at all: engram events shows which",
      ),
    );
    expect(await looked).toMatchObject(died("log", "it changes nothing, so it can be run again"));
    expect((await filed).err).not.toContain("changes nothing");
    // It held the process only while a command was under way: let go of after the
    // listeners, each of which takes hold of it (a session then never ended).
    expect(refs).toEqual(["on", "on", "on", "unref", "ref", "ref", "ref", "unref"]);
    expect(await beside.run(["policy", "--policy", "medium"], o)).toMatchObject({ code: 0 });
    expect(beside.running()).toBe(0);
  });

  it("is ended by a quit: at once when idle, after its last answer when not", async () => {
    const o = await io();
    const ended: string[] = [];
    const make = () => {
      let tell: (a: never) => void = () => undefined;
      const beside = backgroundRunner(() => ({
        postMessage: () => undefined,
        on: (event: string, f: (x: never) => void) => {
          if (event === "message") tell = f;
        },
        ref: () => undefined,
        unref: () => undefined,
        terminate: () => ended.push("ended"),
      }));
      beside.start();
      tell({ ready: true } as never);
      return { beside, tell };
    };
    make().beside.stop();
    expect(ended).toEqual(["ended"]);
    const { beside, tell } = make();
    const asked = beside.run(["write", "x"], o);
    beside.stop();
    expect(ended).toHaveLength(1);
    const result = { argv: ["write", "x"], code: 0, out: "stored", err: "", calls: [] };
    tell({ id: 1, result } as never);
    expect(await asked).toEqual(result);
    expect(ended).toHaveLength(2);
  });
});

/** The rows a stretch of output writes on: pi-tui goes to a row before it writes one. */
const rowsWritten = (output: string) =>
  new Set([...output.matchAll(new RegExp(`${ESC}\\[(\\d+);\\d+H`, "g"))].map((m) => Number(m[1])));

describe("what a key draws", () => {
  it.each([
    [80, 24],
    [120, 36],
    [200, 50],
  ])("only the lines it changed, at %i by %i", async (columns, rows) => {
    const h = await startHarness({ ...(await folders()), given: USABLE, columns, rows });
    await h.frame();
    const press = async (key: string) => {
      const before = await h.seen();
      const from = h.term.output.length;
      await h.press(key);
      h.tui.renderNow(false);
      const after = await h.seen();
      const changed = after.flatMap((l, i) => (l === before[i] ? [] : [i + 1]));
      return { changed, drawn: [...rowsWritten(h.term.output.slice(from))] };
    };
    for (const key of [`${ESC}[B`, `${ESC}[B`, `${ESC}[A`, ";", "r", ESC, "?", ESC]) {
      const { changed, drawn } = await press(key);
      expect(changed.length, JSON.stringify(key)).toBeGreaterThan(0);
      // The row the cursor is put back on is gone to and not written.
      expect(
        drawn.filter((r) => !changed.includes(r)).length,
        `${JSON.stringify(key)} drew ${drawn.join(" ")} for ${changed.join(" ")}`,
      ).toBeLessThanOrEqual(1);
    }
    // Planted: the whole screen drawn again for a key.
    const from = h.term.output.length;
    h.tui.renderNow(true);
    expect(h.term.output.slice(from).length).toBeGreaterThan(columns * (rows - 10));
    await h.quit();
  });
});

// Card GV59e2's fix pass: what the person does while a command runs
// (docs/design/tui.md 10.2). Every key acts at once; one that would start a
// second command is turned away in words; and the answer, when it comes, takes
// away nothing that was typed or gone to meanwhile. The commands answer by the
// test's hand, over real answers where a screen needs one.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Runner, runCommand } from "../../src/tui/runner.ts";
import type { EventsScreen } from "../../src/tui/screens/events.ts";
import { FormScreen } from "../../src/tui/screens/form.ts";
import { LoopScreen } from "../../src/tui/screens/loop.ts";
import type { ReadScreen } from "../../src/tui/screens/read.ts";
import { contentRow } from "../../src/tui/screens/rich.ts";
import { tempDir } from "../helpers.ts";
import { byHand, type Harness, startHarness, turn } from "./harness.ts";

const ESC = String.fromCharCode(27);
const [DOWN, TAB, ENTER] = [`${ESC}[B`, "\t", "\r"];
const [LATE, SUBMIT] = ["\x19", "\x13"];

async function folders() {
  const cwd = await tempDir();
  const home = join(cwd, "home");
  mkdirSync(home);
  mkdirSync(join(cwd, "mem"));
  return { cwd, home };
}
const GIVEN = { owner: "dana", db: "engram.db", root: "mem" };

/** Keys sent while a command is held, each taken up before the next. */
const keys = async (h: Harness, ...sent: string[]) => {
  for (const k of sent) {
    h.term.send(k);
    await turn();
  }
};
const typed = (h: Harness, text: string) => keys(h, ...text);
/** Tabs to a stop, without waiting for the command that is held. */
const tabTo = async (h: Harness, id: string) => {
  for (let i = 0; i < 30 && h.focused() !== id; i++) await keys(h, TAB);
  expect(h.focused()).toBe(id);
};
const shown = async (h: Harness) => (await h.frameNow()).join("\n");
const hint = async (h: Harness) => (await h.frameNow()).at(-1) ?? "";

/** Runs commands in place until `hold`, then by hand: `answer` gives the oldest one its own, real answer. */
function held() {
  const hand = byHand();
  let holding = false;
  let io: Parameters<Runner>[1] | undefined;
  const run: Runner = (argv, o, say) => {
    io = o;
    return holding ? hand.run(argv, o, say) : runCommand(argv, o);
  };
  return {
    run,
    asked: hand.asked,
    hold: () => {
      holding = true;
    },
    answer: async (n = 0) => {
      const a = hand.asked[n];
      if (a === undefined || io === undefined) throw new Error("nothing was asked");
      a.answer(await runCommand(a.argv, io));
      await turn();
    },
  };
}

/** A read screen over two memories, read once, so its lanes are there. */
async function reading() {
  const hand = held();
  const f = await folders();
  const h = await startHarness({ ...f, given: GIVEN, run: hand.run });
  for (const content of ["The queue drains at noon.", "The queue is called ingest."])
    await runCommand(
      [
        ...["write", "--scope", "person:dana", "--content", content],
        ...["--owner", "dana", "--db", "engram.db", "--root", "mem"],
      ],
      h.io,
    );
  h.app.openCommand(h.commandNamed("read"));
  await h.focusField("pos:query");
  await h.type("queue");
  await h.press(ENTER);
  // The first read with a store folder asks.
  await h.press("y");
  const screen = h.app.top() as ReadScreen;
  expect(h.focused()).toBe("lanes");
  expect(screen.answer()?.items).toHaveLength(2);
  await h.focusField("pos:query");
  hand.hold();
  return { h, hand, screen };
}

describe("while a read runs", () => {
  it("types, tabs, moves, opens the help and closes it; esc then leaves the read", async () => {
    const { h, hand, screen } = await reading();
    await keys(h, ENTER);
    expect(hand.asked).toHaveLength(1);
    expect(await shown(h)).toMatch(/\$ engram read queue .* +working/);
    await typed(h, " at noon");
    expect(await shown(h)).toContain("queue at noon");
    await keys(h, TAB);
    expect(h.focused()).toBe("at");
    await keys(h, TAB);
    expect(h.focused()).toBe("lanes");
    const first = screen.selectedItem()?.id;
    await keys(h, DOWN);
    expect(screen.selectedItem()?.id).not.toBe(first);
    await keys(h, "?");
    expect(h.overlay()).toBe("help");
    // Over the help esc closes it, and the read goes on.
    await keys(h, ESC);
    expect(h.overlay()).toBeUndefined();
    expect(await shown(h)).toContain("working");
    await keys(h, ESC);
    expect(await shown(h)).not.toContain("working");
    expect(await hint(h)).toContain("the call is still finishing; a line here says when it has");
    await hand.answer();
    expect(await hint(h)).toContain("finished: engram read   exit 0   ctrl+y shows its answer");
    // It took nothing: the words, the place, the older answer.
    expect(h.focused()).toBe("lanes");
    expect(await shown(h)).toContain("queue at noon");
    await keys(h, LATE);
    expect(h.app.top().kind).toBe("result");
    expect(await shown(h)).toContain("The queue drains at noon.");
    await h.quit();
  });

  it("the answer is taken up beside what was typed meanwhile, and moves no focus", async () => {
    const { h, hand, screen } = await reading();
    const before = screen.result;
    await keys(h, ENTER);
    await typed(h, " at noon");
    await hand.answer();
    expect(screen.result).not.toBe(before);
    expect(h.focused()).toBe("pos:query");
    expect(await hint(h)).toContain("finished: engram read   exit 0");
    // The command row is the form as it stands, not the run it no longer matches.
    expect((await h.frameNow()).at(-2)).toContain('"queue at noon"');
    await typed(h, "!");
    expect(await shown(h)).toContain("queue at noon!");
    // With nothing done meanwhile the answer is gone to, as ever.
    await keys(h, ENTER);
    await hand.answer(1);
    expect(h.focused()).toBe("result");
    await h.quit();
  });

  it("a key that would start a second command is turned away in words, and is no act of the person's", async () => {
    const { h, hand } = await reading();
    await keys(h, ENTER, ENTER);
    expect(hand.asked).toHaveLength(1);
    expect(await hint(h)).toContain(
      "engram read still runs, nothing else was started   esc goes on without it",
    );
    await hand.answer();
    // Two enters in a row: the answer is gone to all the same, and said no apart.
    expect(h.focused()).toBe("lanes");
    expect(await hint(h)).not.toContain("finished");
    await h.quit();
  });

  it("another screen leaves it, and what it answers is no part of that screen", async () => {
    const { h, hand } = await reading();
    await keys(h, ENTER);
    h.app.openCommand(h.commandNamed("write"));
    await turn();
    expect(await hint(h)).toContain("the call is still finishing");
    await h.focusField("content");
    await typed(h, "typed elsewhere");
    await hand.answer();
    expect(h.app.top().kind).toBe("write");
    expect(h.focused()).toBe("content");
    expect(await shown(h)).toContain("typed elsewhere");
    expect(await hint(h)).toContain("finished: engram read");
    await h.quit();
  });
});

describe("an answer that comes late", () => {
  it("of a command that records nothing says it is done and is opened, not looked for in the log", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    await keys(h, LATE);
    expect(await hint(h)).toContain("no answer came late");
    h.app.openCommand(h.commandNamed("log verify"));
    await keys(h, SUBMIT, ESC);
    expect(await hint(h)).not.toContain("in the log");
    hand.asked[0]?.answer({ code: 3, out: "UNSIGNED: every check holds\n" });
    await turn();
    expect(await hint(h)).toContain(
      "finished: engram log verify   exit 3   ctrl+y shows its answer",
    );
    await keys(h, TAB, LATE);
    expect(h.app.top().kind).toBe("result");
    expect(await shown(h)).toContain("UNSIGNED: every check holds");
    await h.quit();
  });

  it("of a thread that died says that it stopped before it answered", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    h.app.openCommand(h.commandNamed("log verify"));
    await keys(h, SUBMIT, ESC);
    hand.asked[0]?.answer({ code: 1, err: "engram log: it stopped\n", lost: true });
    await turn();
    expect(await hint(h)).toContain(
      "stopped before it answered: engram log verify   ctrl+y says more",
    );
    await h.quit();
  });

  it("does not open over a form typed into meanwhile", async () => {
    const hand = byHand();
    // With no store folder nothing is asked first.
    const h = await startHarness({
      ...(await folders()),
      given: { owner: "dana", db: "engram.db" },
      run: hand.run,
    });
    const open = async () => {
      h.app.push(new FormScreen(h.commandNamed("scopes"), h.app));
      await turn();
      await keys(h, SUBMIT);
    };
    await open();
    hand.asked[0]?.answer({ out: "scopes\n" });
    await turn();
    expect(h.app.top().kind).toBe("result");
    await open();
    await keys(h, TAB);
    hand.asked[1]?.answer({ out: "scopes\n" });
    await turn();
    expect(h.app.top().kind).toBe("form");
    expect(await hint(h)).toContain("finished: engram scopes");
    await keys(h, LATE);
    expect(h.app.top().kind).toBe("result");
    await h.quit();
  });
});

/** A memory written beside the screens, by the plain command. */
const wrote = (h: Harness, ...what: string[]) =>
  runCommand(["write", ...what, "--owner", "dana", "--db", "engram.db", "--root", "mem"], h.io);

describe("the events screen's follow", () => {
  it("drops the answer of a poll begun before the list was read again", async () => {
    const hand = held();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    await wrote(h, "--content", "The queue drains at noon.");
    h.app.openCommand(h.commandNamed("events"));
    await h.app.settled();
    const screen = h.app.top() as EventsScreen;
    const before = screen.events().length;
    await wrote(h, "--content", "The queue is called ingest.");
    hand.hold();
    const polled = (screen as unknown as { poll(ctx: unknown): Promise<void> }).poll(h.app);
    await keys(h, "r");
    expect(hand.asked.map((a) => a.argv.includes("--after"))).toEqual([true, false]);
    await hand.answer(1);
    await hand.answer(0);
    await polled;
    const ids = screen.events().map((e) => e.id);
    expect(ids.length).toBeGreaterThan(before);
    expect(new Set(ids).size).toBe(ids.length);
    await h.quit();
  });
});

describe("a fact in a row", () => {
  it("is said as its facet, its key and its value, and never as the JSON it is stored as", async () => {
    const h = await startHarness({ ...(await folders()), given: GIVEN });
    await wrote(
      h,
      ...["--facet", "expertise", "--key", "releases", "--content", "release engineering"],
    );
    h.app.openCommand(h.commandNamed("read"));
    await h.focusField("pos:query");
    await h.type("release");
    await h.press(ENTER, "y");
    const frame = await h.text();
    expect(frame).toContain("expertise.releases: release engineering");
    expect(frame).not.toContain('{"facet"');
    await h.quit();
  });
  it("is shown as it is when it is anything else", () => {
    const list = { facet: "expertise", key: "tools", value: ["pnpm", "uv"] };
    expect(contentRow(JSON.stringify(list))).toBe("expertise.tools: pnpm; uv");
    for (const other of [
      '{"facet":"expertise","key":"tools"}',
      '{"facet":"expertise","key":"tools","value":"uv","more":1}',
      '{"facet": broken',
      "two words",
    ])
      expect(contentRow(other)).toBe(other);
  });
});

describe("an act while its fields are typed on", () => {
  it("empties only the fields it took its words from as they were", async () => {
    const hand = held();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    h.app.openCommand(h.commandNamed("withhold list"));
    await h.app.settled();
    hand.hold();
    await h.focusField("facet");
    await typed(h, "expertise");
    await h.focusField("withhold");
    await keys(h, ENTER, "y");
    expect(hand.asked[0]?.argv.slice(0, 2)).toEqual(["withhold", "set"]);
    await keys(h, `${ESC}[Z`);
    expect(h.focused()).toBe("for");
    await typed(h, "2h");
    await hand.answer(0);
    // The list again, as the act's own last step: its one withhold is there.
    await hand.answer(1);
    expect(h.focused()).toBe("for");
    const frame = await shown(h);
    expect(frame).toMatch(/\[ 2h/);
    expect(frame).not.toMatch(/\[ expertise/);
    expect(frame).toContain("expertise");
    await h.quit();
  });

  it("keeps a grant added to the change while the one before it runs", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    h.app.openCommand(h.commandNamed("grants"), {}, ["01940000-0000-7000-8000-000000000001"]);
    await turn();
    await h.focusField("to");
    await typed(h, "person:sam");
    await keys(h, SUBMIT, "y");
    expect(hand.asked.at(-1)?.argv[0]).toBe("grants");
    const n = hand.asked.length;
    await typed(h, "person:eve");
    // A second change is not begun, and the grant typed for it is not lost.
    await keys(h, SUBMIT);
    expect(hand.asked).toHaveLength(n);
    expect(await shown(h)).toContain("person:eve");
    await tabTo(h, "apply");
    await keys(h, ENTER);
    hand.asked.at(-1)?.answer();
    await turn();
    expect(await shown(h)).toContain("person:eve");
    expect(await shown(h)).not.toContain("person:sam");
    await h.quit();
  });

  it("leaves the interview at the question whose answer was typed on while it was saved", async () => {
    const hand = held();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    h.app.openCommand(h.commandNamed("twin interview"));
    // The list first, which asks as a read with a store folder does.
    await h.press(ENTER, "y");
    const question = (await h.frame()).find((l) => l.includes("?"));
    await typed(h, "Release");
    hand.hold();
    await keys(h, ENTER, "y");
    expect(hand.asked[0]?.argv).toContain("Release");
    await typed(h, " engineering");
    await hand.answer();
    expect(await shown(h)).toContain("[ Release engineering");
    expect(await shown(h)).toContain(String(question).trim());
    // Saved as it stands now, it goes on to the next one.
    await keys(h, ENTER);
    await hand.answer(1);
    expect(await shown(h)).not.toContain("[ Release");
    expect(await shown(h)).not.toContain(String(question).trim());
    await h.quit();
  });

  it("skips the first loop's step once, whenever it was left", async () => {
    const hand = byHand();
    const h = await startHarness({ ...(await folders()), given: GIVEN, run: hand.run });
    h.app.push(new LoopScreen());
    await turn();
    await keys(h, ENTER);
    expect(hand.asked).toHaveLength(1);
    await keys(h, "\x0e");
    await typed(h, "noon");
    hand.asked[0]?.answer({ out: "stored\n" });
    await turn();
    // The read step, with the words typed for it, and not the one after it.
    expect((await h.frameNow()).at(-2)).toMatch(/engram read \S*noon/);
    await h.quit();
  });
});

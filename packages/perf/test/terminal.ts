// The terminal interface's entries, pressed in this process (card GV59a): the
// real app on the CLI tests' own headless terminal, on the prepared world,
// each entry's steps taken and its one key, step or click sent, and what is
// drawn compared with what was. Nothing here is timed.
import { uuidv7 } from "@engram/cli";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Harness, startHarness } from "../../cli/test/tui/harness.ts";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { couldNot, failure, typed } from "../src/run/refusals.ts";
import { readSources } from "../src/sources.ts";
import { fill, type World } from "../src/world.ts";
import { clock, gained, removeWorlds, worlds } from "./world.ts";

/**
 * The tests of the `i`th of `n` parts of the terminal's entries: each is
 * pressed on the screen it names, and changes what is drawn unless its entry
 * says why it does not. A part a file, so that they run beside each other.
 */
export async function terminalTests(i: number, n: number): Promise<void> {
  const { entries } = build(await readSources());
  const mine = entries.filter((e) => e.run.by === "keys").filter((_e, at) => at % n === i - 1);
  const { on, start, spoil } = worlds();
  beforeAll(start, 120_000);
  afterAll(removeWorlds);
  describe(`part ${i} of ${n} of the terminal's keys, buttons, wheel, clicks and resizes`, () => {
    it.each(mine.map((e) => [e.id, e] as const))("%s", async (_id, entry) => {
      const got = await press(await on(entry), entry);
      if (Object.keys(got.appended).some((op) => op !== "read" && op !== "lint")) spoil();
      const where = /^(?:key|view|type|wheel|resize) ([a-z-]+)/.exec(entry.name)?.[1];
      // Under 80 columns or 24 rows every screen draws the same notice in its own place.
      if (where !== undefined && where !== "too-small") expect(got.on, got.was).toBe(where);
      const shown = `${got.was}\n\n${got.now}`;
      expect(got.changed, shown).toBe(entry.answer.changes === true);
      // A refusal changes the screen too: the harness would refuse it, and so does this.
      if (entry.run.by !== "keys" || entry.answer.changes !== true) return;
      expect(failure(got.was, got.now, entry.answer.fails), shown).toBeUndefined();
      expect(entry.run.group !== "type" && typed(got.was, got.now, entry.run.press), shown).toBe(
        false,
      );
      expect(couldNot(got.said), got.said).toBe(false);
    });
  });
}

/** What an entry's press did: whether what is drawn changed, and what the log gained. */
export interface Pressed {
  /** The screen or the overlay the key was pressed on. */
  on: string;
  changed: boolean;
  /** The screen before and after, as text. */
  was: string;
  now: string;
  /** Its last line, when the press left something there. */
  said: string;
  appended: Record<string, number>;
}

/** What is drawn, its colours and emphasis with it: a selection that moves changes no letter. */
async function drawn(h: Harness): Promise<string> {
  return JSON.stringify([await h.text(), await h.cells()]);
}

/** One step of an entry: typed text, a field to go to, a resize, or bytes as a terminal sends them. */
async function step(h: Harness, what: string): Promise<void> {
  const [, kind, rest = ""] = /^(type|focus|size|see) ([\s\S]*)$/.exec(what) ?? [];
  if (kind === "type") await h.type(rest);
  else if (kind === "focus") await h.focusField(rest);
  else if (kind === "see") {
    for (let i = 0; i < 100 && !(await h.text()).includes(rest); i++)
      await new Promise((r) => setTimeout(r, 50));
    if (!(await h.text()).includes(rest))
      throw new Error(`the screen never showed "${rest}":\n${await h.text()}`);
  } else if (kind === "size") {
    const [columns, rows] = rest.split("x").map(Number);
    await h.resize(columns as number, rows as number);
  } else await h.press(what);
}

/** Starts the interface as an entry's line says, takes its steps, and presses. */
export async function press(w: World, entry: Entry): Promise<Pressed> {
  if (entry.run.by !== "keys") throw new Error(`${entry.id} is no key`);
  const h = await opened(w, entry);
  try {
    const was = await drawn(h);
    const text = await h.text();
    const on = h.overlay() ?? h.screen();
    const { press: key } = fill(entry.run, w.values);
    const { appended } = await gained(w, entry, () => step(h, key));
    const now = await drawn(h);
    const said = (h.app as unknown as { message?: string }).message ?? "";
    return { on, changed: was !== now, was: text, now: await h.text(), said, appended };
  } finally {
    await h.quit();
  }
}

/** The interface on an entry's screen, its steps taken. */
async function opened(w: World, entry: Entry): Promise<Harness> {
  if (entry.run.by !== "keys") throw new Error(`${entry.id} is no key`);
  const { argv, before } = fill(entry.run, w.values);
  const flag = (name: string) => {
    const at = argv.indexOf(`--${name}`);
    return at < 0 ? undefined : (argv[at + 1] as string);
  };
  const given = Object.fromEntries(
    ["db", "policy", "root", "owner"].flatMap((f) =>
      flag(f) === undefined ? [] : [[f, flag(f) as string]],
    ),
  );
  const screen = flag("screen");
  const h = await startHarness({
    ...{ columns: 120, rows: 36, cwd: w.dir, home: String(w.values.home), env: w.env, given },
    options: { mouse: true, noSaved: true, ...(screen === undefined ? {} : { screen }) },
    newId: () => uuidv7(),
  });
  // The harness's clock stands still in the past, where the world's items are not valid yet.
  h.io.now = clock;
  try {
    for (const one of before) await step(h, one);
    return h;
  } catch (e) {
    await h.quit();
    throw e;
  }
}

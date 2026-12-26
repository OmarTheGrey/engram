// Card TUI-W: every command of the registry is reachable in the TUI without
// typing its name. The palette lists each offered command by its title and
// opens its screen; Home holds its final set (docs/design/tui.md 8.1); and
// each command Home leaves out is reached from a screen, driven here as a
// person drives it, by a key or a button. A command added with `home: false`
// and no path below fails the last test until its screen reaches it.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type CommandSpec, command, type Values } from "../../src/registry.ts";
import { offered, openLine } from "../../src/tui/overlays.ts";
import type { RunResult } from "../../src/tui/runner.ts";
import { HomeScreen, LETTERS } from "../../src/tui/screens/home.ts";
import { cli, tempDir, testId } from "../helpers.ts";
import { type Harness, startHarness } from "./harness.ts";

const ESC = "\x1b";
const ENTER = "\r";
const TAB = "\t";
const SAVE = "\x13";

/** Home's final set, in its order (card TUI-W's decision, docs/design/tui.md 8.1). */
const HOME_SET = [
  "read",
  "read --item",
  "write",
  "check",
  "promote",
  "supersede",
  "grants",
  "review list",
  "explain",
  "who-can-read",
  "scopes",
  "retain",
  "lint",
  "simulate",
  "policy",
  "events",
  "log verify",
  "export",
  "import",
  // Card TW21.
  "ingest scan",
  "ingest stage",
  "serve",
  "mcp",
  "hook claude-code",
  "key list",
  "doctor",
  "discover",
];

/** What a drive reached: each command opened or run, as the router saw it. */
interface Seen {
  opened: string[];
  acted: { name: string; argv: readonly string[] }[];
}

/**
 * Records every command the app opens or runs. The steps on the way run as
 * they do for a person; a run of `target` itself is answered "cancelled", so
 * a destructive command reached here changes nothing.
 */
function watch(h: Harness, target: string): Seen {
  const seen: Seen = { opened: [], acted: [] };
  const app = h.app as unknown as {
    openCommand(spec: CommandSpec, values?: Values, positionals?: readonly string[]): void;
    act(
      spec: CommandSpec,
      argv: readonly string[],
      ...rest: unknown[]
    ): Promise<RunResult | undefined>;
  };
  const open = app.openCommand.bind(app);
  const act = app.act.bind(app);
  app.openCommand = (spec, values, positionals) => {
    seen.opened.push(spec.name);
    open(spec, values, positionals);
  };
  app.act = async (spec, argv, ...rest) => {
    seen.acted.push({ name: spec.name, argv });
    return spec.name === target ? undefined : act(spec, argv, ...rest);
  };
  return seen;
}

/** The registry entry of the screen on top. */
const topSpec = (h: Harness) => h.app.top().spec?.(h.app)?.name;

/** A started TUI on a usable workspace, with a store folder, in a temporary folder. */
async function usable(extra: Parameters<typeof startHarness>[0] = {}): Promise<Harness> {
  const cwd = extra.cwd ?? (await tempDir());
  mkdirSync(join(cwd, "mem"), { recursive: true });
  return startHarness({
    cwd,
    home: cwd,
    columns: 120,
    rows: 40,
    given: { owner: "dana", db: "engram.db", root: "mem" },
    ...extra,
  });
}

/** Tabs to a button or field and presses enter on it. */
async function pressOn(h: Harness, id: string): Promise<void> {
  await h.focusField(id);
  await h.press(ENTER);
}

/** The approval queue with one held team write, as card E8.8's test seeds it. */
async function queued(): Promise<Harness> {
  const dir = await tempDir();
  const medium = loadPreset("medium");
  writeFileSync(
    join(dir, "routed.yaml"),
    JSON.stringify({
      ...medium,
      id: "fixture.review",
      write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
      approval: { routes: [{ scope: "team", approvers: ["role:lead"], expires_after: 3600 }] },
    }),
  );
  mkdirSync(join(dir, "mem"), { recursive: true });
  const ws = ["--db", join(dir, "engram.db"), "--root", join(dir, "mem")];
  const w = await cli([
    ...["write", "--id", testId(9001), "--scope", "team:platform", "--content", "Team fact."],
    ...["--as", "person:omar", "--member", "team:platform", "--owner", "omar"],
    ...[...ws, "--policy", join(dir, "routed.yaml")],
  ]);
  expect(w.code, w.err).toBe(0);
  return usable({
    cwd: dir,
    given: {
      owner: "omar",
      db: "engram.db",
      root: "mem",
      policy: "routed.yaml",
      as: "person:ada",
      member: ["team:platform", "role:lead"],
    },
  });
}

/**
 * Card TW18: the approval queue with one answer of dana's twin held for her
 * review: a policy whose approval block routes person scopes to their owner,
 * a note granted to sam, sam's asks marked review-first, sam's ask, and her
 * twin's answer to it, held.
 */
async function heldQueue(): Promise<Harness> {
  const dir = await tempDir();
  const medium = loadPreset("medium");
  writeFileSync(
    join(dir, "routed.json"),
    JSON.stringify({
      ...medium,
      id: "fixture.holds",
      approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 604800 }] },
    }),
  );
  writeFileSync(
    join(dir, "grant.json"),
    JSON.stringify({
      grants: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2027-12-31T00:00:00Z" },
      ],
    }),
  );
  mkdirSync(join(dir, "mem"), { recursive: true });
  const db = ["--db", join(dir, "engram.db"), "--policy", join(dir, "routed.json")];
  const dana = [...db, "--root", join(dir, "mem"), "--owner", "dana"];
  const as = (who: string) => ["--as", who, "--member", who];
  const w = await cli([
    ...["write", "--id", testId(9101), "--content", "The runbook is in the wiki."],
    ...[...dana, "--file", join(dir, "grant.json")],
  ]);
  expect(w.code, w.err).toBe(0);
  const mark = await cli([
    ...["twin", "hold", "mark", "--asker", "person:sam"],
    ...[...dana, ...as("person:dana")],
  ]);
  expect(mark.code, mark.err).toBe(0);
  const ask = await cli([
    ...["twin", "ask", "dana", "Where", "is", "the", "runbook?"],
    ...[...db, ...as("person:sam"), "--json"],
  ]);
  expect(ask.code, ask.err).toBe(0);
  const readId = JSON.parse(ask.out).evidence.read_id as string;
  await cli([
    ...["twin", "answer", readId, "--reply", `The wiki [${testId(9101)}].`, "--model", "m/x"],
    ...dana,
    ...as("person:dana"),
  ]);
  return usable({
    cwd: dir,
    given: {
      owner: "dana",
      db: "engram.db",
      root: "mem",
      policy: "routed.json",
      member: ["person:dana"],
    },
  });
}

/** The commands reached from the queue with a held answer in it (card TW18). */
const ON_HELD_QUEUE = new Set(["twin held release", "twin held edit", "twin held decline"]);

/**
 * How each command Home leaves out is reached from a screen: the screen it
 * starts on and the keys or buttons that reach it. `check` says the command
 * was reached (opened as a screen, or run through the router's confirmation).
 */
const PATHS: Readonly<
  Record<string, { from: string; drive: (h: Harness, seen: Seen) => Promise<void> }>
> = {
  "explain --absent": {
    from: "the item page, n once it is read",
    drive: async (h) => {
      const cwd = h.io.cwd;
      const w = await cli(
        ["write", "--id", testId(1), "--content", "A fact.", "--owner", "dana", "--root", "mem"],
        { cwd, home: cwd },
      );
      expect(w.code, w.err).toBe(0);
      h.app.openCommand(command("read --item") as CommandSpec, {}, [testId(1)]);
      // The read asks first (it adopts the store folder), once it is on screen.
      await h.text();
      if (h.overlay() === "confirm") await h.press("y");
      await h.press("n");
    },
  },
  "review approve": {
    from: "the approval queue, a",
    drive: async (h) => {
      await h.press("Q");
      await h.press("a");
    },
  },
  "review reject": {
    from: "the approval queue, Reject with the reason typed",
    drive: async (h) => {
      await h.press("Q");
      await h.focusField("refusal");
      await h.type("not a team fact");
      await pressOn(h, "reject");
    },
  },
  // Card TW40: what is not recorded, reached from the policy screen.
  "consent list": {
    from: "the policy screen, What is not recorded",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:consent");
    },
  },
  "consent declare": {
    from: "what is not recorded, d with a topic typed",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:consent");
      await h.focusField("topic");
      await h.type("salary");
      await h.focusField("declare");
      await h.press("d");
    },
  },
  "consent withdraw": {
    from: "what is not recorded, x on a declared opt-out",
    drive: async (h) => {
      const cwd = h.io.cwd;
      const d = await cli(
        ["consent", "declare", "--topic", "salary", "--owner", "dana", "--db", "engram.db"],
        { cwd, home: cwd },
      );
      expect(d.code, d.err).toBe(0);
      await h.press("y");
      await pressOn(h, "button:consent");
      await h.focusField("declared");
      await h.press("x");
    },
  },
  "consent seen": {
    from: "what is not recorded, e on a declared opt-out",
    drive: async (h) => {
      const cwd = h.io.cwd;
      const d = await cli(
        ["consent", "declare", "--topic", "salary", "--owner", "dana", "--db", "engram.db"],
        { cwd, home: cwd },
      );
      expect(d.code, d.err).toBe(0);
      await h.press("y");
      await pressOn(h, "button:consent");
      await h.focusField("declared");
      await h.press("e");
    },
  },
  // Card TW11: what is held back, reached from the policy screen.
  "withhold list": {
    from: "the policy screen, What is held back",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:withholds");
    },
  },
  "withhold set": {
    from: "what is held back, w with a facet typed",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:withholds");
      await h.focusField("facet");
      await h.type("expertise");
      await h.focusField("withhold");
      await h.press("w");
    },
  },
  "withhold release": {
    from: "what is held back, x on a listed withhold",
    drive: async (h) => {
      const cwd = h.io.cwd;
      const d = await cli(
        ["withhold", "set", "--facet", "expertise", "--owner", "dana", "--db", "engram.db"],
        { cwd, home: cwd },
      );
      expect(d.code, d.err).toBe(0);
      await h.press("y");
      await pressOn(h, "button:withholds");
      await h.focusField("held");
      await h.press("x");
    },
  },
  pause: {
    from: "what is held back, p",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:withholds");
      await h.focusField("pause");
      await h.press("p");
    },
  },
  resume: {
    from: "what is held back, u",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:withholds");
      await h.focusField("resume");
      await h.press("u");
    },
  },
  // Card TW62: the profile screen's Notices and Mark a notice seen buttons.
  "notices list": {
    from: "the profile screen's Notices button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:notices");
    },
  },
  "notices seen": {
    from: "the profile screen's Mark a notice seen button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:notice-seen");
    },
  },
  "policy test": {
    from: "the policy screen, Test cases",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:policy-test");
    },
  },
  "policy diff": {
    from: "the policy screen, Diff against a ceiling",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:policy-diff");
    },
  },
  // Card GV32b.
  "policy history": {
    from: "the policy screen, Changes recorded",
    drive: async (h) => {
      await h.press("y");
      await pressOn(h, "button:policy-history");
    },
  },
  "export --subject": {
    from: "the export screen, Subject access export",
    drive: async (h) => {
      await h.press("x");
      await pressOn(h, "button:subject-export");
    },
  },
  erase: {
    from: "the export screen, Erase a person",
    drive: async (h) => {
      await h.press("x");
      await pressOn(h, "button:erase");
    },
  },
  "hook codex": {
    from: "the hook setup screen, its Harness row",
    drive: async (h) => {
      await h.press("b");
      await h.focusField("choice:harness");
      await h.press(" ");
    },
  },
  "mcp install": {
    from: "the MCP screen, Install into a harness",
    drive: async (h) => {
      await h.press("m");
      await pressOn(h, "button:install");
    },
  },
  "hook install": {
    from: "the hook setup screen, Install",
    drive: async (h) => {
      await h.press("b");
      await pressOn(h, "button:install");
    },
  },
  // Card GV23: the running server's guard statistics, from the serve screen.
  "guard stats": {
    from: "the serve screen, G off its text fields",
    drive: async (h) => {
      h.app.openCommand(command("serve") as CommandSpec, {});
      await h.text();
      await h.focusField("button:start");
      await h.press("G");
    },
  },
  // Card GV36: the gateway, from the serve screen.
  gateway: {
    from: "the serve screen, W off its text fields",
    drive: async (h) => {
      h.app.openCommand(command("serve") as CommandSpec, {});
      await h.text();
      await h.focusField("button:start");
      await h.press("W");
    },
  },
  "key create": {
    from: "the keys screen, n off its key file field",
    drive: async (h) => {
      await h.press("a", TAB, "n");
    },
  },
  "key revoke": {
    from: "the keys screen, R on a listed key",
    drive: async (h) => {
      const made = await cli([
        ...["key", "create", "--keys", join(h.io.cwd, "keys.json"), "--as", "person:dana"],
        ...["--source", "user", "--expires", "2027-01-01T00:00:00Z"],
      ]);
      expect(made.code, made.err).toBe(0);
      await h.press("a");
      await h.type("keys.json");
      await h.press(SAVE);
      for (let i = 0; i < 40 && !(h.focused() ?? "").startsWith("key:"); i++) await h.press(TAB);
      await h.press("R");
    },
  },
  "grants --facet": {
    from: "the grants screen, Grant a facet",
    drive: async (h) => {
      await h.press("g");
      await pressOn(h, "facet");
    },
  },
  // Card GV1: the guard, on the read screen's question.
  guard: {
    from: "the read screen, G",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("G");
    },
  },
  "twin profile": {
    from: "the read screen, T on a selected item (and the Who can read screen's button)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      // The read moves the focus to its lanes or its result, off the query field.
      await h.text();
      await h.press("T");
    },
  },
  "twin interview": {
    from: "the profile screen's Interview button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:interview");
    },
  },
  "twin confirm": {
    from: "the profile screen's Confirm a guess button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:confirm");
    },
  },
  // Card TW14: the profile screen's Who was told button.
  "twin disclosures": {
    from: "the profile screen's Who was told button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:told");
    },
  },
  // Card TW13: the profile screen's Ask button.
  "twin ask": {
    from: "the profile screen's Ask button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:ask");
    },
  },
  // Card TW17: the profile screen's Answer an ask button.
  "twin answer": {
    from: "the profile screen's Answer an ask button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:answer");
    },
  },
  // Card TW16: the profile screen's Ask the person and Your questions buttons.
  "twin ask-person": {
    from: "the profile screen's Ask the person button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:ask-person");
    },
  },
  "twin asks": {
    from: "the profile screen's Your questions button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:asks");
    },
  },
  // Card TW19: the profile screen's Voice button.
  "twin voice": {
    from: "the profile screen's Voice button (reached by T on the read screen)",
    drive: async (h) => {
      await h.press("r", SAVE);
      if (h.overlay() === "confirm") await h.press("y");
      await h.text();
      await h.press("T");
      await pressOn(h, "button:voice");
    },
  },
  // Card TW16: the approval queue's Answer, with the answer typed.
  "review answer": {
    from: "the approval queue, Answer with the answer typed",
    drive: async (h) => {
      await h.press("Q");
      await h.focusField("refusal");
      await h.type("the answer, in my words");
      await pressOn(h, "answer");
    },
  },
  // Card TW18: the profile screen's row of buttons, each opening its command's form.
  ...Object.fromEntries(
    (
      [
        ["twin held list", "button:held", "Held answers"],
        ["twin delivered", "button:delivered", "Released to you"],
        ["twin hold list", "button:hold", "Review-first"],
        ["twin hold mark", "button:hold-mark", "Mark"],
        ["twin hold unmark", "button:hold-unmark", "Clear a mark"],
      ] as const
    ).map(([name, button, label]) => [
      name,
      {
        from: `the profile screen's ${label} button (reached by T on the read screen)`,
        drive: async (h: Harness) => {
          await h.press("r", SAVE);
          if (h.overlay() === "confirm") await h.press("y");
          await h.text();
          await h.press("T");
          await pressOn(h, button);
        },
      },
    ]),
  ),
  // Card TW18: the approval queue with a held answer: Release, Edit with the words typed,
  // and Reject, which declines a held answer.
  "twin held release": {
    from: "the approval queue on a held answer, Release",
    drive: async (h) => {
      await h.press("Q");
      await pressOn(h, "release");
    },
  },
  "twin held edit": {
    from: "the approval queue on a held answer, Edit with the words typed",
    drive: async (h) => {
      await h.press("Q");
      await h.focusField("refusal");
      await h.type("In my words: the wiki.");
      await pressOn(h, "edit");
    },
  },
  "twin held decline": {
    from: "the approval queue on a held answer, Reject with the reason typed",
    drive: async (h) => {
      await h.press("Q");
      await h.focusField("refusal");
      await h.type("not for sam yet");
      await pressOn(h, "reject");
    },
  },
  "log checkpoint": {
    from: "the log verify screen, Checkpoint the log",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:checkpoint");
    },
  },
  // Card GV18.
  "log rollup": {
    from: "the log verify screen, Roll up read events",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:rollup");
    },
  },
  "log seal": {
    from: "the log verify screen, Seal a segment",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:seal");
    },
  },
  // Card GV19.
  "log rebuild": {
    from: "the log verify screen, Rebuild the projection",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:rebuild");
    },
  },
  "audit export": {
    from: "the log verify screen, Export an audit report",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:audit-export");
    },
  },
  "audit verify": {
    from: "the log verify screen, Verify an audit report",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:audit-verify");
    },
  },
  "audit ropa": {
    from: "the log verify screen, Record of processing",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:audit-ropa");
    },
  },
  "verify-receipt": {
    from: "the log verify screen, Verify an erasure receipt",
    drive: async (h) => {
      await h.press("f");
      await pressOn(h, "button:verify-receipt");
    },
  },
  // Card OKP (#214): the doctor screen's two buttons (card TUI-W's step 7).
  "operator-key create": {
    from: "the doctor screen, Create an operator key",
    drive: async (h) => {
      await h.press("d");
      await pressOn(h, "button:operator-key-create");
    },
  },
  "operator-key rotate": {
    from: "the doctor screen, Rotate the operator key",
    drive: async (h) => {
      await h.press("d");
      await pressOn(h, "button:operator-key-rotate");
    },
  },
};

/**
 * The paths of a card in flight, skipped only while the registry lacks their
 * command. Empty since card OKP merged (card TUI-W's step 7): no path skips.
 */
const PENDING: ReadonlySet<string> = new Set<string>();

/** Whether a drive reached `name`: opened, run, or the screen now on top (or its command line). */
function reached(h: Harness, seen: Seen, name: string): boolean {
  if (seen.opened.includes(name) || seen.acted.some((a) => a.name === name)) return true;
  if (topSpec(h) === name) return true;
  const argv = h.app.top().command?.(h.app)?.argv ?? [];
  return argv.slice(0, name.split(" ").length).join(" ") === name;
}

describe("card TUI-W: every command is reachable without typing its name", () => {
  it("Home holds its final set, each with one letter, in Home's order", () => {
    expect(new HomeScreen().commands().map((s) => s.name)).toEqual(HOME_SET);
    for (const name of HOME_SET) expect(LETTERS[name], name).toMatch(/^.$/);
  });

  it("the palette lists every offered command by its title and opens it", async () => {
    const h = await usable();
    for (const spec of offered()) {
      await h.press(";");
      await h.type(spec.title);
      const frame = (await h.frame()).join("\n");
      expect(frame, spec.name).toContain(`engram ${spec.usage}`);
      await h.press(ENTER);
      expect(h.overlay(), spec.name).toBeUndefined();
      expect(topSpec(h), spec.name).toBe(spec.name);
      h.app.home();
    }
    await h.quit();
  });

  it("opens every offered command from a typed command line (Open as typed, Run again)", async () => {
    // Card TUI-W's review, TUI-W-2: a two-word command whose handler takes no positionals
    // (log checkpoint, audit export) is parsed from after its name, as run parses it.
    const h = await usable();
    for (const spec of offered()) {
      const words = spec.name.split(" ");
      // A name that is a flag (read --item) takes its value, as the command line would.
      const line = words.some((w) => w.startsWith("--")) ? [...words, testId(1)] : words;
      expect(() => openLine(h.app, line), spec.name).not.toThrow();
      expect(topSpec(h), spec.name).toBe(spec.name);
      h.app.home();
    }
    await h.quit();
  });

  it("opens log checkpoint and audit verify typed in the palette, filled from their flags", async () => {
    const h = await usable();
    for (const [typed, name, flag, value] of [
      ["log checkpoint --db other.db", "log checkpoint", "db", "other.db"],
      ["audit verify --report report.json", "audit verify", "report", "report.json"],
    ] as const) {
      await h.press(";");
      await h.type(typed);
      expect(await h.text(), typed).toContain("Open as typed");
      await h.press(ENTER);
      expect(h.overlay(), typed).toBeUndefined();
      expect(topSpec(h), typed).toBe(name);
      const form = (h.app.top() as unknown as { form: { get(id: string): unknown } }).form;
      expect(form.get(flag), typed).toBe(value);
      h.app.home();
    }
    await h.quit();
  });

  it("names a path from a screen for every command Home leaves out", () => {
    const left = offered()
      .filter((s) => s.home === false)
      .map((s) => s.name);
    for (const name of left) expect(Object.keys(PATHS), name).toContain(name);
    // Nothing on Home needs a path, and the set is exactly what Home leaves out.
    for (const name of HOME_SET) expect(Object.keys(PATHS)).not.toContain(name);
    expect(left.length + HOME_SET.length).toBe(offered().length);
    // Every path names a registry command, but a pending card's while it is in flight:
    // a misspelt or renamed key fails here rather than skipping (card TUI-W's review, TUI-W-5).
    for (const name of Object.keys(PATHS))
      if (!PENDING.has(name)) expect(command(name), name).toBeDefined();
  });

  for (const [name, path] of Object.entries(PATHS))
    it.skipIf(PENDING.has(name) && command(name) === undefined)(
      `reaches ${name} from ${path.from}`,
      async () => {
        const h = name.startsWith("review ")
          ? await queued()
          : ON_HELD_QUEUE.has(name)
            ? await heldQueue()
            : await usable();
        const seen = watch(h, name);
        await path.drive(h, seen);
        expect(reached(h, seen, name), JSON.stringify({ seen, top: topSpec(h) })).toBe(true);
        await h.press(ESC);
        await h.quit();
      },
    );
});

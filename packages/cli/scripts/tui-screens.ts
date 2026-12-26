// TUI screenshots for the docs (`make tui-screens`): the real App driven
// through the FakeTerminal at 120x36, as a person types, on a seeded
// workspace in a temporary folder, each frame read back from
// @xterm/headless. Every frame is written three ways under
// docs/design/screens/: <name>.ansi (the frame as SGR runs, byte-stable),
// <name>.html (one span per cell run, the TUI's own palette) and <name>.png
// (Chromium through the pinned playwright). The workspace is built from
// fixtures/workspaces/inspector/ (copied, never changed): its policy and its
// writes, each one plain `engram write` in process with a fixed clock and
// ids from a counter. HOME, the log and the store are the temporary
// folder's; tui.json is never read or written (noSaved).
//
//   node packages/cli/scripts/tui-screens.ts [--out <dir>] [--work <dir>] [--only a,b] [--no-png]
// --work must be a folder under .engram/tui-screens/, or under an engram-tui-screens-* folder in
// the OS temp folder (workFolder); anything else is refused, since the folder is emptied and removed.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { createEngramClient } from "@engram/sdk";
import { createApp, createKey, openCredentials, openWorkspace } from "@engram/server";
import xterm from "@xterm/headless";
import { agentClient } from "../../mcp/test/agent-helpers.ts";
import type { Values } from "../src/registry.ts";
import { type Io, run } from "../src/run.ts";
import { type App, startTui, type TuiOptions } from "../src/tui/app.ts";
import { visibleWidth } from "../src/tui/layout.ts";
import { tuiCommand } from "../src/tui/main.ts";
import type { RunResult } from "../src/tui/runner.ts";
import type { SurfaceScreen } from "../src/tui/screens/surface.ts";
import type { Launch } from "../src/tui/snippets.ts";
import { FakeTerminal } from "../src/tui/term.ts";
import { BACKGROUNDS } from "../src/tui/theme.ts";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const FIXTURE = join(REPO, "fixtures", "workspaces", "inspector");
const SIM_WORKLOAD = join(REPO, "fixtures", "workloads", "e8-9-two-presets.json");
export const OUT = join(REPO, "docs", "design", "screens");
export const WORK = join(REPO, ".engram", "tui-screens", "work");

/** The workload's clock: every frame is drawn at this time. */
const NOW = "2026-10-29T12:00:00.000Z";
const ENTER = "\r";
const TAB = "\t";
const CTRL_S = "\x13";
const RIGHT = "\x1b[C";
const SPACE = " ";
const BACKSPACE = "";

/** The command the MCP and hook snippets name, fixed so no path of this machine is drawn. */
const LAUNCH: Launch = { command: "engram", prefix: [], note: undefined };

export type Variant = "dark" | "light" | "high-contrast" | "ascii" | "80col";

interface Step {
  op: "write" | "read";
  as: string;
  at: string;
  item?: { id: string; scope: string; content: string; valid_from: string; class?: string };
}
interface Workload {
  actors: Record<string, { id: string; memberships: string[] }>;
  steps: Step[];
}

/** A counter of ids, as every CLI test draws them: the same log on every run. */
function counter(prefix: string, start: number) {
  let n = start;
  return () => `${prefix}${String(++n).padStart(12, "0")}`;
}

function baseIo(work: string, newId: () => string, sink?: (s: string) => void): Io {
  return {
    out: (s) => sink?.(s),
    err: (s) => sink?.(s),
    cwd: work,
    home: join(work, "home"),
    now: () => NOW,
    newId,
    env: { LANG: "C.UTF-8" },
    nodeVersion: process.versions.node,
    repo: REPO,
  };
}

/** The workspace flags every command of the session takes. */
export const GIVEN: Values = {
  owner: "dana",
  db: "engram.db",
  root: "mem",
  policy: "policy.yaml",
  member: ["person:dana", "team:core"],
};

/** The prefix a temporary work folder's name starts with: one this script's runs make, nothing else in the temp folder. */
export const TEMP_PREFIX = "engram-tui-screens-";

/**
 * `given` resolved, when it is a folder under the repository's
 * .engram/tui-screens/ (not that folder itself), or under the OS temp folder
 * inside a folder whose name starts with TEMP_PREFIX. The work folder is
 * emptied before the run and removed after it, so a mistyped --work must
 * never name anything else: not .engram/runs with its paid cassettes, not
 * .engram/upstream, not another tool's temporary folder (final-review
 * verification N-2, narrowed after its second verification). Anything else
 * is refused.
 */
export function workFolder(given: string): string {
  const work = resolve(given);
  const inside = (root: string) => {
    const rel = relative(resolve(root), work);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel) ? rel : undefined;
  };
  const screens = inside(join(REPO, ".engram", "tui-screens"));
  const temp = inside(tmpdir());
  const tempOk = temp !== undefined && (temp.split(/[\\/]/)[0] ?? "").startsWith(TEMP_PREFIX);
  if (screens === undefined && !tempOk)
    throw new Error(
      `tui-screens: --work ${given} is not under ${join(REPO, ".engram", "tui-screens")} or a ${TEMP_PREFIX}* folder in ${tmpdir()}; it is emptied and removed, so nothing else is taken`,
    );
  return work;
}

/**
 * The seeded workspace in `work` (emptied first): the inspector fixture's
 * policy and writes, each one in-process `engram write`, so the log and the
 * files store are what the CLI itself would leave; and a simulate workload.
 */
export async function buildWorkspace(work: string): Promise<void> {
  rmSync(workFolder(work), { recursive: true, force: true });
  mkdirSync(join(work, "home"), { recursive: true });
  mkdirSync(join(work, "mem"));
  copyFileSync(join(FIXTURE, "policy.yaml"), join(work, "policy.yaml"));
  copyFileSync(SIM_WORKLOAD, join(work, "workload.json"));
  const w = JSON.parse(readFileSync(join(FIXTURE, "workload.json"), "utf8")) as Workload;
  const newId = counter("01960000-0000-7000-8000-", 0);
  for (const step of w.steps) {
    if (step.op !== "write" || step.item === undefined) continue;
    // The fixture's one hostile write is the inspector's escaping test, not a screen.
    if (step.item.content.includes("<script>")) continue;
    const actor = w.actors[step.as];
    if (actor === undefined) throw new Error(`no actor ${step.as}`);
    const argv = [
      ...["write", "--id", step.item.id, "--content", step.item.content],
      ...["--scope", step.item.scope, "--valid-from", step.item.valid_from],
      ...["--db", "engram.db", "--root", "mem", "--owner", "dana", "--policy", "policy.yaml"],
      ...["--as", actor.id, ...actor.memberships.flatMap((m) => ["--member", m])],
      ...["--test-clock", "--at", step.at],
    ];
    let said = "";
    const code = await run(
      argv,
      baseIo(work, newId, (s) => (said += s)),
    );
    // A denied fixture write is part of the log (exit 1); anything else is a broken seed.
    if (code !== 0 && !said.includes("deny")) throw new Error(`seed write failed: ${said}`);
  }
}

/** The item dana writes with her own API key, which her agent then grants (card TW4). */
const KEYED_ITEM = "01960000-0000-7000-8000-000000009001";

/**
 * Whose act it was (card TW4's review, finding 5): on top of the CLI's own
 * writes (unattested, dana's by their source), real attested acts on the
 * same log: a write with dana's API key over the HTTP API, then her agent
 * over stdio as `engram mcp` makes it (the agent profile in process): a
 * content write (no row, the model's) and a grant under delegated authority
 * (attested `delegated`, an allowed governance act). Only the Events screen
 * is drawn on it, so the other screens keep their frames.
 */
export async function seedWhoseAct(work: string): Promise<void> {
  const newId = counter("01960000-0000-7000-8000-", 9100);
  const workspace = openWorkspace({
    root: join(work, "mem"),
    owner: "dana",
    db: join(work, "engram.db"),
    policy: join(work, "policy.yaml"),
    cwd: work,
    home: join(work, "home"),
    env: {},
    newId,
  });
  workspace.open();
  try {
    const dana = {
      id: "person:dana",
      level: "person" as const,
      memberships: ["person:dana", "team:core"],
      source: "user" as const,
    };
    const keys = join(work, "keys.json");
    const { key } = createKey(keys, { actor: dana, expires: "2026-11-28T12:00:00.000Z", now: NOW });
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("tui-screens: no credentials");
    const base = "http://127.0.0.1:7313";
    const served = createApp(workspace, {
      port: 7313,
      now: () => NOW,
      auth: { mode: "credentials", credentials, resource: base },
    });
    const written = await served.fetch(
      new Request(`${base}/api/v1/items`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          actor: { id: dana.id, level: dana.level, memberships: dana.memberships },
          item: {
            id: KEYED_ITEM,
            class: "semantic",
            scope: "person:dana",
            owner: dana.id,
            content: "Dana is on call the week of 2 November.",
            provenance: {
              kind: "user",
              ref: "tui-screens",
              hash: `sha256:${"0".repeat(64)}`,
              actor: dana.id,
            },
            confidence: 0.9,
            valid_from: "2026-10-01T00:00:00.000Z",
            valid_to: null,
            ttl: null,
            grants: [],
            version: 1,
            lineage: [],
            status: "active",
            store_ref: null,
            schema_version: 1,
          },
        }),
      }),
    );
    if (written.status !== 200) throw new Error(`tui-screens: keyed write ${written.status}`);
    const inProcess = createApp(workspace, { port: 7313, now: () => NOW });
    const client = createEngramClient({ baseUrl: base, fetch: async (r) => inProcess.fetch(r) });
    const agent = await agentClient({ client, newId } as never, {
      id: dana.id,
      level: dana.level,
      memberships: dana.memberships,
    });
    const content = await agent.call("memory_write", {
      scope: "person:dana",
      content: "Dana asked for the release notes in bullet points.",
      ref: "session:demo",
    });
    if (content.isError) throw new Error(`tui-screens: agent write ${content.text}`);
    const granted = await agent.act("memory_grants", {
      item_id: KEYED_ITEM,
      add: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2026-11-28T00:00:00.000Z" },
      ],
    });
    if (granted.isError) throw new Error(`tui-screens: agent grant ${granted.text}`);
    await agent.mcp.close();
  } finally {
    workspace.close();
  }
}

const OPTIONS: TuiOptions = {
  noColor: false,
  highContrast: false,
  ascii: false,
  reducedMotion: true,
  mouse: false,
  quiet: true,
  noSaved: true,
};

/** Timers that never fire: no busy line or debounced preview lands mid-frame. */
const STILL = {
  later: () => ({ cancel: () => undefined }),
  repeat: () => ({ cancel: () => undefined }),
};

export interface Driver {
  app: App;
  /** The headless terminal the frames are read from; current after text(). */
  xt: xterm.Terminal;
  /** The workspace folder, which a frame names as DEMO. */
  work: string;
  press(...keys: string[]): Promise<void>;
  type(text: string): Promise<void>;
  focus(id: string): Promise<void>;
  waitFor(text: string, ms?: number): Promise<void>;
  text(): Promise<string>;
}

/** The terminal sizes and theme of a variant. */
function variantOf(v: Variant) {
  return {
    columns: v === "80col" ? 80 : 120,
    rows: v === "80col" ? 24 : 36,
    env: { COLORFGBG: v === "light" ? "0;15" : "15;0", COLORTERM: "truecolor" },
    options: { ...OPTIONS, highContrast: v === "high-contrast", ascii: v === "ascii" },
  };
}

/**
 * One TUI session on `work` in variant `v`, opened and left for the caller to
 * drive; close() quits it. The recording (`tui-video.ts`) drives it too.
 */
export async function openSession(
  work: string,
  v: Variant,
): Promise<{ d: Driver; close: () => Promise<void> }> {
  const { columns, rows, env, options } = variantOf(v);
  const xt = new xterm.Terminal({ cols: columns, rows, allowProposedApi: true, scrollback: 0 });
  const term = new FakeTerminal({
    columns,
    rows,
    write: (d) => xt.write(d),
    resize: (c, r) => xt.resize(c, r),
  });
  const io: Io = {
    ...baseIo(work, counter("01960000-0000-7000-8000-", 5000)),
    // Card GV49: doctor looks for a local model in the workspace, drawn as
    // ~/demo/models, not in this checkout's .engram/models, a path of this
    // machine and worktree.
    env: { LANG: "C.UTF-8", ENGRAM_LOCAL_MODELS: join(work, "models"), ...env },
  };
  const { app, tui } = startTui({
    terminal: term,
    io,
    given: GIVEN,
    options,
    platform: "linux",
    native: () => undefined,
    timers: STILL,
  });
  shortenPaths(app, work);
  const flush = () => new Promise<void>((r) => xt.write("", r));
  const frameText = async () => {
    await app.settled();
    tui.renderNow(true);
    await flush();
    const buf = xt.buffer.active;
    const out: string[] = [];
    for (let i = 0; i < xt.rows; i++)
      out.push(buf.getLine(buf.viewportY + i)?.translateToString(true) ?? "");
    return out.join("\n");
  };
  const d: Driver = {
    app,
    xt,
    work,
    async press(...ks) {
      for (const k of ks) {
        term.send(k);
        await app.settled();
      }
    },
    async type(text) {
      for (const ch of [...text]) {
        term.send(ch);
        await app.settled();
      }
    },
    async focus(id) {
      for (let i = 0; i < 60 && app.top().focused?.() !== id; i++) await d.press(TAB);
      if (app.top().focused?.() !== id)
        throw new Error(`no field ${id}; focused ${app.top().focused?.()}`);
    },
    async waitFor(text, ms = 20_000) {
      const until = Date.now() + ms;
      let shown = "";
      while (Date.now() < until) {
        shown = await frameText();
        if (shown.includes(text)) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`the screen never showed ${JSON.stringify(text)}:\n${shown}`);
    },
    text: frameText,
  };
  await app.settled();
  return {
    d,
    close: async () => {
      app.quit();
      await app.done;
    },
  };
}

/**
 * One TUI session on `work`, driven by `keys`; what `take` makes of the frame it
 * ends on, taken before the session closes, since quitting clears the terminal.
 */
async function session<T>(
  work: string,
  v: Variant,
  keys: (d: Driver) => Promise<void>,
  take: (xt: xterm.Terminal, text: string) => T,
): Promise<T> {
  const { d, close } = await openSession(work, v);
  try {
    await keys(d);
    await d.text();
    return take(d.xt, await d.text());
  } finally {
    await close();
  }
}

/** What a screen shows in place of the workspace folder, as the design's mockups write it. */
export const DEMO = "~/demo";

/** `text` with the workspace folder's absolute path written as ~/demo, its separators as /. */
export function shorten(text: string, work: string): string {
  // As printed, with / separators, and inside JSON (each backslash doubled).
  const forms = [work.replaceAll("\\", "\\\\"), work, work.replaceAll("\\", "/")];
  let out = text;
  for (const w of forms) {
    let i = out.indexOf(w);
    while (i >= 0) {
      let j = i + w.length;
      while (j < out.length && !/[\s"',;)]/.test(out[j] as string)) j++;
      const rest = out.slice(i + w.length, j).replace(/\\+/g, "/");
      out = `${out.slice(0, i)}${DEMO}${rest}${out.slice(j)}`;
      i = out.indexOf(w, i + DEMO.length);
    }
  }
  return out;
}

/**
 * The App's command results with the workspace folder shortened (DEMO), so a
 * frame names no folder of this machine: every result goes through runNow
 * or peek, and only its printed text is changed, never the call it made.
 */
function shortenPaths(app: App, work: string) {
  const fix = (r: RunResult): RunResult => ({
    ...r,
    out: shorten(r.out, work),
    err: shorten(r.err, work),
    ...(r.other === undefined ? {} : { other: shorten(r.other, work) }),
  });
  const runNow = app.runNow.bind(app);
  const peek = app.peek.bind(app);
  app.runNow = async (argv) => {
    const r = fix(await runNow(argv));
    app.results[app.results.length - 1] = r;
    return r;
  };
  app.peek = async (argv) => fix(await peek(argv));
}

/** Reads with the store folder: the first read of a session asks, and y goes on. */
async function readAll(d: Driver) {
  await d.press("r", CTRL_S);
  if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
}

/** The note sam shares with dana (card TW43), on top of the seeded workspace. */
const SAMS_NOTE = "01960000-0000-7000-8000-000000009301";

/**
 * Card TW43: sam's note shared with dana, written by sam through the plane
 * (as sam's own terminal or agent would write it), so dana, the colleague,
 * has something of sam's to be given beside his team note.
 */
export async function seedColleague(work: string): Promise<void> {
  let n = 0;
  const workspace = openWorkspace({
    root: "mem",
    owner: "dana",
    db: "engram.db",
    policy: "policy.yaml",
    cwd: work,
    home: join(work, "home"),
    env: {},
    newId: () => `01960000-0000-7000-8000-${String(9_300 + ++n).padStart(12, "0")}`,
  });
  workspace.open();
  const w = await workspace.plane.write(
    { id: "person:sam", level: "person", memberships: ["person:sam", "team:core"], source: "user" },
    {
      id: SAMS_NOTE,
      class: "semantic",
      scope: "person:sam",
      owner: "person:sam",
      content: "Sam keeps the deploy rota in the team wiki.",
      provenance: {
        kind: "user",
        ref: "fixture/tw43",
        hash: `sha256:${"0".repeat(64)}`,
        actor: "person:sam",
      },
      confidence: 0.9,
      valid_from: "2026-10-01T00:00:00Z",
      valid_to: null,
      ttl: null,
      grants: [
        { to: "person:dana", class: "semantic", mode: "read", expires: "2026-12-31T00:00:00Z" },
      ],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    },
    NOW,
  );
  workspace.close();
  if (w.event.decision !== "allow")
    throw new Error(`twin ask shot: sam's note was not written: ${w.event.reason}`);
}

/**
 * Card TW43: the profile screen's Ask button for `person` opens Ask a twin
 * (`engram twin ask`, its own screen), where the question is typed and run.
 */
async function askTwin(d: Driver, person: string, question: string) {
  await readAll(d);
  await d.press("T");
  // The read screen's T fills the person in; replace it with the one asked of.
  await d.focus("person");
  for (let i = 0; i < 40; i++) await d.press(BACKSPACE);
  await d.type(person);
  await d.focus("button:ask");
  await d.press(ENTER);
  await d.focus("pos:question");
  await d.type(question);
  await d.press(CTRL_S);
  if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
}

export interface ScreenSpec {
  name: string;
  /** The keys, as the index names them. */
  keys: string;
  shows: string;
  variants: Variant[];
  /** Text the frame must hold, so a screen never comes out blank or half drawn. */
  expect: string[];
  drive: (d: Driver) => Promise<void>;
  /** More of the log, on top of the seeded workspace, for this screen alone. */
  seed?: (work: string) => Promise<void>;
  /**
   * Card GV49: what this screen draws that a fresh workspace draws anew each
   * run (a key id node:crypto drew), written as stand-ins (keyIdStandIns).
   */
  standIns?: (text: string) => string;
}

const ALL: Variant[] = ["dark", "light", "high-contrast", "ascii", "80col"];

export const SCREENS: ScreenSpec[] = [
  {
    name: "home",
    keys: "(start)",
    shows:
      "Home: the registry's commands in six groups with their access letters, the selected command's summary, what it changes and its exit codes, and the command row it would run.",
    variants: ALL,
    expect: ["Home", "Memory"],
    drive: async () => undefined,
  },
  {
    name: "read",
    keys: "r, ctrl+s, y (the first read with a store folder asks)",
    shows:
      "Read results: the read's id and decision, the counts, the scope lanes and the selected item's explanation (score components and the rule that admitted it).",
    variants: ALL,
    expect: ["allow", "Person scope"],
    drive: readAll,
  },
  {
    name: "explain",
    keys: "r, ctrl+s, y, e",
    shows: "Explain: what the read returned and filtered, item by item, with each rank and score.",
    variants: ["dark"],
    expect: ["Returned"],
    drive: async (d) => {
      await readAll(d);
      await d.press("e");
    },
  },
  {
    name: "item",
    keys: "r, ctrl+s, y, e, enter",
    shows:
      "The item page: the item's current state, its provenance tree, its versions and the events naming it.",
    variants: ["dark"],
    expect: ["Provenance", "Events naming this item"],
    drive: async (d) => {
      await readAll(d);
      await d.press("e", ENTER);
    },
  },
  {
    name: "profile",
    keys: "r, ctrl+s, y, T (on the read screen), ctrl+s",
    shows:
      "The twin profile (cards TW6 and TW10): what the person's twin holds, read as them, the facts by facet with each one's standing apart and counted and each line's source and readers, the notes with no facet, and what waits for the person.",
    variants: ["dark"],
    expect: ["Your twin", "expertise", "notes, no facet"],
    drive: async (d) => {
      // Two facts of dana's own, written as `engram write --facet --key` writes them.
      const ws = [
        "--db",
        "engram.db",
        "--root",
        "mem",
        "--owner",
        "dana",
        "--policy",
        "policy.yaml",
      ];
      for (const [facet, key, value] of [
        ["expertise", "work_skills", "release engineering; Postgres"],
        ["preferences", "code_review", "numbered comments, one thread per issue"],
      ] as const) {
        const r = await d.app.runNow([
          "write",
          "--facet",
          facet,
          "--key",
          key,
          "--content",
          value,
          ...ws,
        ]);
        if (r.code !== 0) throw new Error(`profile shot: the fact was not written: ${r.err}`);
      }
      await readAll(d);
      await d.press("T", CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
    },
  },
  {
    name: "twin",
    keys: "r, ctrl+s, y, T, ctrl+s, tab to the lines, j j j, m, y, k, e, type, enter, y, k, w, y, j j j",
    shows:
      "The twin profile screen (card TW10): the person's twin by facet, each line with its source and who can read it; on the selected line e corrects (a keyed write), x retires, m confirms a guess and w withholds, each its plain command, asked first and decided by the plane, the profile read again after. Here dana confirmed one of her twin's two guesses as her own, corrected a preference and withheld a fact; the other guess stays guessed, and sam still reads the fact she granted him.",
    variants: ["dark"],
    expect: [
      "Your twin",
      "meetings: afternoons",
      "withheld",
      "guessed",
      "read by person:sam: 1 line",
      "after_hours: no calls after 18:00",
      "m confirm",
      "withhold: allow",
    ],
    drive: async (d) => {
      const ws = [
        "--db",
        "engram.db",
        "--root",
        "mem",
        "--owner",
        "dana",
        "--policy",
        "policy.yaml",
      ];
      // Three facts of dana's own, written as `engram write --facet --key` writes them, since
      // the first of the month: a correction now ends each at its own start (card TW7).
      const facts = [
        ["01960000-0000-7000-8000-000000000901", "expertise", "domains", "release engineering"],
        [
          "01960000-0000-7000-8000-000000000902",
          "people",
          "works_with",
          "Lee, on the release train",
        ],
        ["01960000-0000-7000-8000-000000000903", "preferences", "meetings", "mornings"],
      ] as const;
      for (const [id, facet, key, value] of facts) {
        const r = await d.app.runNow([
          "write",
          "--id",
          id,
          "--facet",
          facet,
          "--key",
          key,
          "--content",
          value,
          "--valid-from",
          "2026-10-01T00:00:00Z",
          ...ws,
        ]);
        if (r.code !== 0) throw new Error(`twin shot: the fact was not written: ${r.err}`);
      }
      // One shared with sam, as `engram grants` shares it.
      const g = await d.app.runNow([
        "grants",
        facts[0][0],
        "--add",
        "person:sam,class=semantic,expires=2026-12-31",
        ...ws,
      ]);
      if (g.code !== 0) throw new Error(`twin shot: the grant was not made: ${g.out}${g.err}`);
      // Two guesses dana's agent wrote (source model), through the plane as an agent's write is.
      let n = 0;
      const agent = openWorkspace({
        root: "mem",
        owner: "dana",
        db: "engram.db",
        policy: "policy.yaml",
        cwd: d.work,
        home: join(d.work, "home"),
        env: {},
        newId: () => `01960000-0000-7000-8000-${String(9_100 + ++n).padStart(12, "0")}`,
      });
      agent.open();
      for (const [id, facet, key, value] of [
        ["01960000-0000-7000-8000-000000000904", "tone", "register", "plain and brief"],
        [
          "01960000-0000-7000-8000-000000000905",
          "boundaries",
          "after_hours",
          "no calls after 18:00",
        ],
      ] as const) {
        const w = await agent.plane.write(
          { id: "person:dana", level: "person", memberships: ["person:dana"], source: "model" },
          {
            id,
            class: "semantic",
            scope: "person:dana",
            owner: "person:dana",
            content: { facet, key, value },
            provenance: {
              kind: "model",
              ref: "session/1",
              hash: `sha256:${"0".repeat(64)}`,
              actor: "person:dana",
            },
            confidence: 0.7,
            valid_from: "2026-10-01T00:00:00Z",
            valid_to: null,
            ttl: null,
            grants: [],
            version: 1,
            lineage: [],
            status: "active",
            store_ref: null,
            schema_version: 1,
          },
          NOW,
        );
        if (w.event.decision !== "allow")
          throw new Error(`twin shot: the guess was not written: ${w.event.reason}`);
      }
      agent.close();
      await readAll(d);
      await d.press("T", CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      // The first guess, fourth: confirmed as her own.
      await d.focus("lines");
      await d.press("j", "j", "j", "m");
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      // The preference, third: corrected to afternoons.
      await d.focus("lines");
      await d.press("k", "e");
      await d.type("afternoons");
      await d.press(ENTER);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      // The fact she works with, second: withheld from every reader but dana.
      await d.focus("lines");
      await d.press("k", "w");
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      // Down to the guess that stays a guess, selected: m would confirm it.
      await d.press("j", "j", "j");
    },
  },
  {
    name: "twin-ask",
    keys: "r, ctrl+s, y, T, Person person:sam, the Ask button, enter, Question, ctrl+s",
    shows:
      "Ask a twin, the colleague's side (cards TW13 and TW43): dana asks sam's twin, read as dana, never as sam. Card TW15's label first, then each cited item with its trust (whose words it is), kind, validity and the membership or grant that admitted it, under the disclosure line, and the answer's stamp; no responder answered, so no prose is shown.",
    variants: ["dark"],
    expect: [
      "An AI twin of sam gathered this from what sam shared with you. sam has not reviewed it.",
      "person:sam's twin, asked as person:dana: 2 items of evidence",
      "by person:sam's grant to person:dana",
      "by membership of team:core",
      "stamp engram.twin.stamp/1",
    ],
    seed: seedColleague,
    drive: async (d) => {
      await askTwin(d, "person:sam", "deploy");
    },
  },
  {
    name: "twin-ask-refused",
    keys: "r, ctrl+s, y, T, Person person:sam, the Ask button, enter, Question, ctrl+s",
    shows:
      "Ask a twin, refused (cards TW13 and TW43): dana asks about what sam kept. One refusal under card TW15's refusal label, the same words and layout whether nothing was shared, nothing matches or there is no such person (twin-ask-unknown), and Ask the person, which sends the question to sam (card TW16).",
    variants: ["dark"],
    expect: ["An AI system sent this reply about sam.", "does not say whether", "Ask the person"],
    seed: seedColleague,
    drive: async (d) => {
      await askTwin(d, "person:sam", "dentist appointment");
    },
  },
  {
    name: "twin-ask-unknown",
    keys: "r, ctrl+s, y, T, Person person:kit, the Ask button, enter, Question, ctrl+s",
    shows:
      "Ask a twin of a person no one holds (card TW43): the same frame as twin-ask-refused, but for the name.",
    variants: ["dark"],
    expect: ["An AI system sent this reply about kit.", "does not say whether", "Ask the person"],
    seed: seedColleague,
    drive: async (d) => {
      await askTwin(d, "person:kit", "dentist appointment");
    },
  },
  {
    name: "interview",
    keys: "r, ctrl+s, y, T, the Interview button, enter, y, type, enter, y, enter, enter, type a line, enter, type a line, enter, enter",
    shows:
      "The twin interview (card TW9): thirteen questions about your work, one at a time; each typed answer is written as your own fact, and the profile it builds grows below, by facet, with the finish line.",
    variants: ["dark"],
    expect: [
      "Twin interview of person:dana",
      "Your twin so far",
      "nothing is shared until you grant it",
    ],
    drive: async (d) => {
      await readAll(d);
      await d.press("T");
      await d.focus("button:interview");
      await d.press(ENTER, ENTER);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      await d.type("Release manager; I own the release train and the change calendar.");
      await d.press(ENTER);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      // Empty answers skip the team and the title; the skills are a list, a line at a time.
      await d.press(ENTER, ENTER);
      await d.type("release engineering");
      await d.press(ENTER);
      await d.type("Postgres upgrades");
      await d.press(ENTER, ENTER);
    },
  },
  {
    name: "voice",
    keys: "r, ctrl+s, y, T, ctrl+s, the Voice button, enter, l, y, Draft, Model, b",
    shows:
      "Your voice (card TW19 and its review): the voice a draft uses, your own here, each of its lines with the style measured on your samples and its bound, and the lock; l locked it, asked first as its plain command, and b labelled a draft typed below: the AI label first, the style mark below the bound, and its gaps, which features differ from your samples and by how much.",
    variants: ["dark"],
    expect: [
      "Your voice",
      "your own voice",
      "lock: locked, last changed by you",
      "An AI twin of dana drafted this on dana's behalf.",
      "style gaps:",
    ],
    drive: async (d) => {
      // Dana's own voice, written as `engram twin voice write` writes it, from five samples.
      const samples = [
        "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nDana",
        "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nDana",
        "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nDana",
        "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nDana",
        "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nDana",
      ];
      const flags: string[] = [];
      for (const [i, text] of samples.entries()) {
        const file = join(d.work, `s${i + 1}.txt`);
        writeFileSync(file, text);
        flags.push("--sample", file);
      }
      const profile = join(d.work, "voice.json");
      writeFileSync(
        profile,
        JSON.stringify({
          greetings: { team: "Hi {first}," },
          sign_off: "Thanks,\nDana",
          length: "short",
          habits: ["Keeps emails short, two or three sentences at most."],
          exemplars: [{ text: "I'll have the numbers to you by Thursday.", sample: "s1" }],
        }),
      );
      const ws = [
        "--db",
        "engram.db",
        "--root",
        "mem",
        "--owner",
        "dana",
        "--policy",
        "policy.yaml",
      ];
      const r = await d.app.runNow(["twin", "voice", "write", "--file", profile, ...flags, ...ws]);
      if (r.code !== 0) throw new Error(`voice shot: the voice was not written: ${r.err}`);
      await readAll(d);
      await d.press("T", CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      await d.focus("button:voice");
      await d.press(ENTER);
      await d.focus("lock");
      await d.press("l");
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
      await d.focus("draft");
      await d.type("HEY SAM!!! LOL the numbers are coming soon... maybe Thursday??");
      await d.focus("model");
      await d.type("scripted/voice");
      await d.focus("label");
      await d.press("b");
    },
  },
  {
    name: "write-allow",
    keys: "w, type the content, tab to Check, enter, ctrl+s, y",
    shows:
      "A write the gate allows: the decision first, the reason and the policy id verbatim, the event it recorded.",
    variants: ["dark"],
    expect: ["allow", "exit 0"],
    drive: async (d) => {
      await d.press("w");
      await d.type("The deploy key rotates every 90 days.");
      await d.press(CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
    },
  },
  {
    name: "write-deny",
    keys: "w, type the content, Scope team:core, Class episodic, ctrl+s, y",
    shows:
      "A write the gate denies: the reason and the policy id verbatim, and that nothing was stored; the decision is an event in the log.",
    variants: ALL,
    expect: ["deny", "exit 1", "policy"],
    drive: async (d) => {
      await d.press("w");
      await d.type("Dana met the auditors this morning.");
      await d.focus("scope");
      await d.type("team:core");
      await d.focus("class");
      await d.press(RIGHT); // episodic
      await d.press(CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
    },
  },
  {
    name: "doctor",
    keys: "d, ctrl+s",
    shows:
      "Doctor: every check (log, policy, store, adapters, provider keys by name, pins, Node), failures first, each with what it means.",
    variants: ["dark"],
    expect: ["exit"],
    drive: async (d) => {
      await d.press("d", CTRL_S);
      await d.waitFor("exit");
    },
    standIns: keyIdStandIns,
  },
  {
    name: "grants",
    keys: "r, ctrl+s, y, g, To person:sam, Expires 2026-12-01, ctrl+s, y",
    shows:
      "Grants: the selected item's grants as its owner sees them, one added as a governed change, and u to undo it.",
    variants: ["dark"],
    expect: ["person:sam", "allow"],
    drive: async (d) => {
      await readAll(d);
      await d.press("g");
      await d.focus("to");
      await d.type("person:sam");
      await d.focus("expires");
      await d.type("2026-12-01");
      await d.press(CTRL_S);
      if (d.app.overlayOnTop()?.kind === "confirm") await d.press("y");
    },
  },
  {
    name: "events",
    keys: "e",
    shows:
      "Events: the log as the actor may see it, each decision with its reason and policy id and whose act it was (your key, your agent, you or an agent unverified), filters and find.",
    variants: ["dark"],
    expect: ["events", "your key", "your agent", "agent, unverified", "you, unverified"],
    seed: seedWhoseAct,
    drive: (d) => d.press("e"),
  },
  {
    name: "simulate",
    keys: "s, Workload workload.json, Candidate strict, ctrl+s",
    shows:
      "Simulate: a recorded workload replayed under the policy and a candidate on scratch logs, the totals side by side with bars, and the steps whose decision changed.",
    variants: ["dark"],
    expect: ["workload", "strict"],
    drive: async (d) => {
      await d.press("s");
      await d.type("workload.json");
      await d.focus("candidate");
      await d.type("strict");
      await d.press(CTRL_S);
    },
  },
  {
    name: "mcp",
    keys: "m",
    shows:
      "MCP: the configuration for Claude Code (.mcp.json) and Codex (config.toml) that runs engram mcp over this workspace, and Try it.",
    variants: ["dark"],
    expect: [".mcp.json"],
    drive: async (d) => {
      await d.press("m");
      const screen = d.app.top() as unknown as SurfaceScreen & {
        setLaunch(l: Launch): void;
        snippetArgs(ctx?: unknown): string[];
      };
      screen.setLaunch(LAUNCH);
      // The snippet writes every path absolute (8.15): shown as DEMO, as for every other path.
      const args = screen.snippetArgs.bind(screen);
      screen.snippetArgs = (ctx) => args(ctx).map((a) => shorten(a, d.work));
    },
  },
  {
    name: "serve",
    keys: "h, space, space (No authentication), Port 7391, ctrl+s",
    shows:
      "Serve: who may call the server (keys, a token issuer, or no authentication on loopback), then the running server's start line and the inspector's URL.",
    variants: ["dark"],
    expect: ["listening"],
    drive: async (d) => {
      await d.press("h", SPACE, SPACE);
      await d.focus("port");
      await d.press("\x15");
      await d.type("7391");
      await d.press(CTRL_S);
      await d.waitFor("listening");
      // The start line names the log and the store absolute: shown as DEMO.
      const screen = d.app.top() as unknown as { running?: { out: string } };
      if (screen.running !== undefined) screen.running.out = shorten(screen.running.out, d.work);
    },
  },
  {
    name: "help",
    keys: "?",
    shows: "Help: every key the screen binds, from the key table, and where each acts.",
    variants: ["dark"],
    expect: ["help"],
    drive: (d) => d.press("?"),
  },
  {
    name: "palette",
    keys: "; then type prom",
    shows:
      "The command palette: a fuzzy search over every command, its flags and help line, and the TUI's own actions.",
    variants: ["dark"],
    expect: ["Promote"],
    drive: async (d) => {
      await d.press(";");
      await d.type("prom");
    },
  },
  {
    name: "actor",
    keys: "; then type switch actor, enter",
    shows:
      "The actor switcher: the workspace panel with Acting as focused, each flag with where its value came from.",
    variants: ["dark"],
    expect: ["Acting as"],
    drive: async (d) => {
      await d.press(";");
      await d.type("switch actor");
      await d.press(ENTER);
      await d.type("person:sam");
    },
  },
];

/** The xterm cell's colour as #rrggbb, or undefined for the default. */
function colour(cell: xterm.IBufferCell, which: "fg" | "bg"): string | undefined {
  const isDefault = which === "fg" ? cell.isFgDefault() : cell.isBgDefault();
  if (isDefault) return undefined;
  const rgb = which === "fg" ? cell.isFgRGB() : cell.isBgRGB();
  const n = which === "fg" ? cell.getFgColor() : cell.getBgColor();
  if (rgb) return `#${n.toString(16).padStart(6, "0")}`;
  return ANSI16[n] ?? `p${n}`;
}

/** The 16 colours a palette index names (the TUI's indexed palette uses 1 to 4 only). */
const ANSI16 = [
  "#000000",
  "#cd3131",
  "#0dbc79",
  "#e5e510",
  "#2472c8",
  "#bc3fbc",
  "#11a8cd",
  "#e5e5e5",
  "#666666",
  "#f14c4c",
  "#23d18b",
  "#f5f543",
  "#3b8eea",
  "#d670d6",
  "#29b8db",
  "#ffffff",
];

interface Run {
  text: string;
  fg: string | undefined;
  bg: string | undefined;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

/** Each row of the terminal as runs of cells with one style. */
export function runsOf(xt: xterm.Terminal): Run[][] {
  const buf = xt.buffer.active;
  const cell = buf.getNullCell();
  const rows: Run[][] = [];
  for (let y = 0; y < xt.rows; y++) {
    const line = buf.getLine(buf.viewportY + y);
    const runs: Run[] = [];
    for (let x = 0; x < xt.cols; x++) {
      line?.getCell(x, cell);
      if (line === undefined) break;
      if (cell.getWidth() === 0) continue; // the second half of a wide character
      const r: Run = {
        text: cell.getChars() || " ",
        fg: colour(cell, "fg"),
        bg: colour(cell, "bg"),
        bold: cell.isBold() !== 0,
        dim: cell.isDim() !== 0,
        italic: cell.isItalic() !== 0,
        underline: cell.isUnderline() !== 0,
        inverse: cell.isInverse() !== 0,
      };
      const last = runs.at(-1);
      if (
        last !== undefined &&
        last.fg === r.fg &&
        last.bg === r.bg &&
        last.bold === r.bold &&
        last.dim === r.dim &&
        last.italic === r.italic &&
        last.underline === r.underline &&
        last.inverse === r.inverse
      )
        last.text += r.text;
      else runs.push(r);
    }
    rows.push(runs);
  }
  return rows;
}

const hexRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}`;
};

/** The frame as text with SGR runs: `cat` shows it in a truecolor terminal; byte-stable. */
export function ansiOf(xt: xterm.Terminal): string {
  const lines = runsOf(xt).map((runs) => {
    let s = "";
    for (const r of runs) {
      const sgr = [
        r.bold ? "1" : "",
        r.dim ? "2" : "",
        r.italic ? "3" : "",
        r.underline ? "4" : "",
        r.inverse ? "7" : "",
        r.fg ? `38;2;${hexRgb(r.fg)}` : "",
        r.bg ? `48;2;${hexRgb(r.bg)}` : "",
      ].filter((p) => p !== "");
      s += sgr.length === 0 ? r.text : `\x1b[${sgr.join(";")}m${r.text}\x1b[0m`;
    }
    return s.replace(/ +$/, "");
  });
  return `${lines.join("\n")}\n`;
}

/** The page colours of a variant: the backgrounds theme.ts measures its hues against. */
function pageColours(v: Variant) {
  return v === "light"
    ? { bg: BACKGROUNDS.light, fg: "#1e1e1e" }
    : { bg: BACKGROUNDS.dark, fg: "#d4d4d4" };
}

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The frame as a self-contained page: one span per run, the terminal's palette. */
export function htmlOf(xt: xterm.Terminal, v: Variant, title: string): string {
  const page = pageColours(v);
  const rows = runsOf(xt).map((runs) =>
    runs
      .map((r) => {
        let fg = r.fg ?? page.fg;
        let bg = r.bg ?? page.bg;
        if (r.inverse) [fg, bg] = [bg, fg];
        const style = [
          fg === page.fg ? "" : `color:${fg}`,
          bg === page.bg ? "" : `background:${bg}`,
          r.bold ? "font-weight:bold" : "",
          r.dim ? "opacity:.6" : "",
          r.italic ? "font-style:italic" : "",
          r.underline ? "text-decoration:underline" : "",
        ].filter((p) => p !== "");
        // A full block is drawn as a filled cell: fonts leave gaps around the glyph.
        const body = esc(r.text).replace(
          /█+/g,
          (m) => `<span class="b" style="background:${fg}">${" ".repeat(m.length)}</span>`,
        );
        return style.length === 0 ? body : `<span style="${style.join(";")}">${body}</span>`;
      })
      .join(""),
  );
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    `<title>${esc(title)}</title>`,
    "<style>",
    `html,body{margin:0;background:${page.bg}}`,
    `pre{margin:0;padding:12px;display:inline-block;color:${page.fg};background:${page.bg};`,
    "font:14px/normal 'Cascadia Mono','Cascadia Code',Consolas,'DejaVu Sans Mono','Liberation Mono',Menlo,monospace;",
    "font-variant-ligatures:none}",
    "</style></head><body>",
    `<pre id="frame">${rows.join("\n")}</pre>`,
    "</body></html>",
    "",
  ].join("\n");
}

export interface Shot {
  file: string;
  ansi: string;
  html: string;
  text: string;
  columns: number;
}

const fileName = (name: string, v: Variant) => (v === "dark" ? name : `${name}-${v}`);

/** The frame of one screen in one variant, on a fresh copy of the seeded workspace. */
export async function shoot(spec: ScreenSpec, v: Variant, work: string): Promise<Shot> {
  await buildWorkspace(work);
  await spec.seed?.(work);
  const file = fileName(spec.name, v);
  const stable = spec.standIns ?? ((s: string) => s);
  return session(work, v, spec.drive, (xt, text) => {
    for (const want of spec.expect)
      if (!text.includes(want))
        throw new Error(`${spec.name} (${v}) does not show ${JSON.stringify(want)}:\n${text}`);
    return {
      file,
      ansi: stable(ansiOf(xt)),
      html: stable(htmlOf(xt, v, `engram tui: ${file}`)),
      text: stable(text),
      columns: xt.cols,
    };
  });
}

/**
 * The text with each key id doctor names (`key <8 hex>`, the log's digest
 * key id, drawn from node:crypto when a fresh workspace first opens its log)
 * written as a stand-in: the first eight hex digits of the sha256 of
 * `engram tui-screens key <n>`, n its order of first appearance (card GV49;
 * as tui-video.ts writes the chain's digests). Nothing else is changed.
 */
export function keyIdStandIns(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/\bkey ([0-9a-f]{8})\b/g, (_whole, hex: string) => {
    let s = seen.get(hex);
    if (s === undefined) {
      s = createHash("sha256")
        .update(`engram tui-screens key ${seen.size + 1}`)
        .digest("hex")
        .slice(0, 8);
      seen.set(hex, s);
    }
    return `key ${s}`;
  });
}

/** Line mode (8.31): a scripted session's transcript, one write, drawn as the terminal shows it. */
export async function lineShot(work: string): Promise<Shot> {
  await buildWorkspace(work);
  const typed = [
    "write",
    "The deploy key rotates every 90 days.",
    ...["", "", "", "", "", "", ""],
    "yes",
    "quit",
  ];
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  const stdout = Object.assign(
    { written: "", write: () => true, on: () => stdout },
    { isTTY: true },
  );
  let transcript = "";
  const io: Io = {
    ...baseIo(work, counter("01960000-0000-7000-8000-", 7000), (s) => {
      transcript += s;
    }),
    stdin: stdin as unknown as NodeJS.ReadableStream,
    stdout: stdout as unknown as NodeJS.WritableStream,
  };
  stdin.write(typed.map((l) => `${l}\n`).join(""));
  const args = ["--line", "--no-saved", ...flagsOf(GIVEN)];
  await tuiCommand(args, io, {
    echo: (line) => {
      transcript += line === "" ? ">\n" : `> ${line}\n`;
    },
    launch: LAUNCH,
    platform: "linux",
  });
  const lines = shorten(transcript, work).replace(/\n$/, "").split("\n");
  // Every line as the terminal wraps it at 120 columns, so the whole transcript is in the frame.
  const rows = Math.max(
    36,
    lines.reduce((n, l) => n + Math.max(1, Math.ceil(visibleWidth(l) / 120)), 0),
  );
  const xt = new xterm.Terminal({ cols: 120, rows, allowProposedApi: true, scrollback: 0 });
  await new Promise<void>((r) => xt.write(lines.join("\r\n"), r));
  return {
    file: "line",
    ansi: ansiOf(xt),
    html: htmlOf(xt, "dark", "engram tui: line"),
    text: transcript,
    columns: 120,
  };
}

function flagsOf(values: Values): string[] {
  return Object.entries(values).flatMap(([k, v]) =>
    Array.isArray(v) ? v.flatMap((x) => [`--${k}`, String(x)]) : [`--${k}`, String(v)],
  );
}

/** Every shot the index lists, in its order. */
export async function shootAll(work: string, only?: Set<string>): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (const spec of SCREENS) {
    if (only !== undefined && !only.has(spec.name)) continue;
    for (const v of spec.variants) shots.push(await shoot(spec, v, work));
  }
  if (only === undefined || only.has("line")) shots.push(await lineShot(work));
  return shots;
}

const VARIANT_WORDS: Record<Variant, string> = {
  dark: "120x36, dark",
  light: "120x36, light",
  "high-contrast": "120x36, --high-contrast",
  ascii: "120x36, --ascii",
  "80col": "80x24, dark",
};

/** docs/design/screens/index.md: each screen, the keys that reach it and what it shows. */
export function indexText(): string {
  const out = [
    "# engram tui screenshots",
    "",
    "Written by `make tui-screens` (`packages/cli/scripts/tui-screens.ts`); do not edit by hand.",
    "Each screen is the real TUI driven through the FakeTerminal, as a person types, on a",
    "workspace seeded in `.engram/tui-screens/work/` from `fixtures/workspaces/inspector/`",
    "(its policy and its writes, each one plain `engram write` with a fixed clock and counted ids).",
    "The workspace flags are `--owner dana --db engram.db --root mem --policy policy.yaml",
    "--member person:dana --member team:core`; the clock is 2026-10-29T12:00:00Z.",
    "Every screen is a fresh session on a fresh copy of that workspace.",
    "The workspace folder's absolute path is shown as `~/demo` (in printed results, the Serve",
    "start line and the MCP snippet), so no frame names a folder of the machine that made it;",
    "the MCP snippet names `engram` as its command; Serve really listens, on 127.0.0.1:7391.",
    "",
    "Beside each PNG: `.ansi` (the frame as SGR runs, `cat` it in a truecolor terminal) and",
    "`.html` (the frame as a page, the palette of `packages/cli/src/tui/theme.ts`). The `.ansi`",
    "files are the byte-stable ones; `packages/cli/test/tui/screens.test.ts` checks a few.",
    "",
    "| screen | file | size and theme | keys | what it shows |",
    "|---|---|---|---|---|",
  ];
  for (const spec of SCREENS)
    for (const v of spec.variants) {
      const f = fileName(spec.name, v);
      out.push(
        `| ${spec.name} | [${f}.png](${f}.png) | ${VARIANT_WORDS[v]} | ${spec.keys} | ${spec.shows} |`,
      );
    }
  out.push(
    "| line | [line.png](line.png) | 120 columns, the whole transcript | `engram tui --line`, then write, the content, enter on each default, yes, quit | Line mode (8.31): sequential prompts in full sentences, the gate's preview as engram check prints it, the question, write's own output, and the session's commands on quit. |",
    "",
  );
  return out.join("\n");
}

/** Screenshots each page with Chromium, the frame only. */
async function pngs(out: string, shots: Shot[]): Promise<void> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const s of shots) {
      await page.goto(`file:///${join(out, `${s.file}.html`).replaceAll("\\", "/")}`);
      await page.evaluate("document.fonts.ready");
      await page.locator("#frame").screenshot({ path: join(out, `${s.file}.png`) });
    }
  } finally {
    await browser.close();
  }
}

async function main(argv: string[]) {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const out = resolve(arg("--out") ?? OUT);
  const work = workFolder(arg("--work") ?? WORK);
  const onlyArg = arg("--only");
  const only = onlyArg === undefined ? undefined : new Set(onlyArg.split(","));
  mkdirSync(out, { recursive: true });
  const shots = await shootAll(work, only);
  for (const s of shots) {
    writeFileSync(join(out, `${s.file}.ansi`), s.ansi, "utf8");
    writeFileSync(join(out, `${s.file}.html`), s.html, "utf8");
  }
  if (only === undefined) writeFileSync(join(out, "index.md"), indexText(), "utf8");
  if (!argv.includes("--no-png")) await pngs(out, shots);
  rmSync(workFolder(work), { recursive: true, force: true });
  process.stdout.write(`tui-screens: ${shots.length} screens into ${relative(REPO, out) || "."}\n`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main(process.argv.slice(2));

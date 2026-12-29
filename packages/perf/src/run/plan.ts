// Which entries a run times, where, and how many times (card GV59b).
//
// `reduced` is the baseline that gates the fixes: the middle size, SQLite with
// the files store, and Postgres too, without it, for what opens a log; enough
// samples for a percentile where a class is waited on most. What it leaves out is `LEFT`,
// said in the table. `full` is every size, both backends and both stores.
import { BACKENDS, type Backend, type BudgetClass, type Size, type StoreKind } from "../budgets.ts";
import type { Entry } from "../entry.ts";
import { type Cell, uses } from "./bench.ts";
import { cellKey, type Place } from "./samples.ts";

export type PlanName = "reduced" | "full";

/** How many samples a class is given: `want`, or what `seconds` allow and `least` at any rate. */
type Share = Pick<Cell, "want" | "least" | "seconds">;
const SHARES: Readonly<Record<BudgetClass, Share>> = {
  // A percentile past the 95th needs a hundred, one every tenth of a second (admission control).
  guard: { want: 100, least: 100, seconds: 15 },
  gateway: { want: 40, least: 20, seconds: 10 },
  hook: { want: 20, least: 5, seconds: 60 },
  start: { want: 20, least: 5, seconds: 25 },
  "tui-first": { want: 20, least: 5, seconds: 25 },
  command: { want: 20, least: 5, seconds: 25 },
  served: { want: 40, least: 5, seconds: 5 },
  "console-first": { want: 20, least: 5, seconds: 15 },
  "console-page": { want: 20, least: 5, seconds: 15 },
  "console-key": { want: 5, least: 5, seconds: 0 },
  "tui-key": { want: 20, least: 5, seconds: 15 },
  whole: { want: 5, least: 3, seconds: 20 },
  developer: { want: 1, least: 1, seconds: 0 },
};

/** What is asked again on Postgres, and what uses something up, is given fewer: each costs a world. */
const FEWER: Share = { want: 3, least: 3, seconds: 0 };
const fewer = (s: Share): Share => ({
  want: Math.min(s.want, 20),
  least: Math.min(s.least, 3),
  // A served call takes milliseconds, so its twenty cost nothing; a process is taken three times.
  seconds: s === SHARES.served ? 3 : 0,
});

function shareOf(e: Entry, place: Place, plan: PlanName): Share {
  if (e.frozen !== null && plan === "reduced") return { want: 1, least: 1, seconds: 0 };
  if (uses(e)) return FEWER;
  const share = SHARES[e.class];
  if (e.run.by === "request" && e.run.first === true) return FEWER;
  // The median and the worst of a guard on the second backend: its tail is the level's own harness's.
  return place.backend === "postgres" && e.class !== "guard" ? fewer(share) : share;
}

/** What the reduced plan says it leaves out. */
export const LEFT = [
  "the small and the large size",
  "SQLite with no store beside its log, and Postgres with one, for what is timed with the other",
  "the store's files under a key of the terminal, a control of the console, a frozen product, and a tool or a call that asks a route timed with them",
  "the terminal's keys but one an action, at the screen that took longest, with typing, moving and scrolling at every group's",
  "the console and the terminal on Postgres, and the tools and the commands that act there, whose routes are timed on it",
  "the frozen products' entries on Postgres, and more than one sample of each on SQLite",
  "the Makefile's targets",
  "Linux",
] as const;

/**
 * The store an entry is timed with in the reduced plan. Reading the store's
 * files is a part of every read, seconds of it at the middle size: it is in
 * each command, hook, route, Plane method, store operation, task and page,
 * and on the other surfaces in the few entries `WITH_FILES` names. The rest
 * is timed with no store, so that what is its own is seen: the other tools
 * and calls, which ask the same routes, the drawing of a key or a control,
 * the frozen products, and Postgres. What is refused with no store has one.
 */
export function storeOf(e: Entry, backend: Backend = "sqlite"): StoreKind | null {
  const files =
    backend === "sqlite" &&
    e.frozen === null &&
    (["cli", "hook", "http", "store", "plane", "task", "process"].includes(e.surface)
      ? !["jwt", "noninterference", "export", "store"].includes(e.server?.name ?? "") &&
        !(e.run.by === "lifecycle" && e.run.phase === "stop")
      : WITH_FILES.test(e.id));
  if (!files && e.stores.includes("none")) return "none";
  return e.stores.includes("files") ? "files" : (e.stores[0] ?? null);
}
/** On the other surfaces, what waits for the files or is asked most: its neighbours ask the same routes. */
const WITH_FILES =
  /^mcp\/(agent|c7|http)\/(memory_read|memory_guard|memory_write|tools\/list|initialize)$|^kit\/recall|^ai-sdk\/middleware|^pi\/(load|before_agent_start)|^console\/(page |first (overview|workspace)$)/;

/** The entries that are timed one a group: `worst` picks the screen. */
export const KEY_GROUPS = (entries: readonly Entry[]) => {
  const groups = new Map<string, Entry[]>();
  for (const e of entries)
    if (e.run.by === "keys") groups.set(e.run.group, [...(groups.get(e.run.group) ?? []), e]);
  return groups;
};

/** Whether the harness runs an entry at all, by the plan. */
const timed = (e: Entry, plan: PlanName) =>
  e.run.by !== "none" && (e.run.by !== "make" || plan === "full");

/** An entry as it is right at a place: a Postgres log's pages cannot be read for what was erased, and a receipt over one says so. */
function there(e: Entry, place: Place): Entry {
  if (place.backend !== "postgres" || !/verify.receipt$/.test(e.id)) return e;
  const run = e.run.by === "process" ? { ...e.run, exit: 3 } : e.run;
  return { ...e, run, answer: { says: "verify.receipt: unchecked" } };
}

/** The cells of one entry at one place, or everywhere it is measured. */
export function cellOf(e: Entry, place: Place, plan: PlanName, detail = true): Cell {
  const one = shareOf(e, place, plan);
  const exact = (e.class === "guard" && one.want === 100) || EXACT.has(e.id);
  // What is sent together gives a sample each: so many rounds of it, not so many samples.
  const each = e.run.by === "request" ? (e.run.together ?? 1) : 1;
  const share = { ...one, want: Math.ceil(one.want / each), least: Math.ceil(one.least / each) };
  return {
    ...place,
    ...{ key: cellKey(e.id, place), entry: there(e, place), detail: detail && e.frozen === null },
    ...share,
    ...(exact ? { exact, least: share.want } : {}),
  };
}

/** What is waited on most, given every sample whatever the first ones say: the tail is wanted too. */
const EXACT = new Set([
  ...["hook/claude-code", "hook/codex", "process/serve#start", "process/mcp#start"],
  ...["cli/--help", "cli/guard", "cli/write", "process/tui#start"],
  ...["cli/read", "http/POST /read", "mcp/agent/memory_read"],
]);

/** The place an entry is timed at by a plan that names one size and one backend. */
export const placeOf = (e: Entry, size: Size, backend: Backend): Place => ({
  size: e.sizes.length === 0 ? null : size,
  backend: e.backends.length === 0 ? null : backend,
  store: storeOf(e, backend),
});

/** What says nothing of Postgres that a route timed on it does not: a tool that asks the route, and an act by a command. */
const askedElsewhere = (e: Entry) =>
  (e.surface === "mcp" && !WITH_FILES.test(e.id)) || (e.surface === "cli" && uses(e));

/** The reduced baseline. `worst` answers a group of keys with the entries to time. */
export function reduced(
  entries: readonly Entry[],
  worst: (group: string, of: readonly Entry[]) => readonly Entry[],
  size: Size = "middle",
): Cell[] {
  const out: Cell[] = [];
  const keys = new Set<Entry>();
  const govern = entries.filter((e) => e.frozen === null);
  for (const [group, of] of KEY_GROUPS(govern)) for (const e of worst(group, of)) keys.add(e);
  for (const e of entries) {
    if (!timed(e, "reduced")) continue;
    if (e.run.by === "keys" && !keys.has(e)) continue;
    out.push(cellOf(e, placeOf(e, size, "sqlite"), "reduced"));
  }
  for (const e of govern) {
    if (!timed(e, "reduced") || !e.backends.includes("postgres")) continue;
    if (e.run.by === "keys" || e.run.by === "page") continue;
    if (e.run.by === "lifecycle" && e.name.startsWith("tui")) continue;
    if (askedElsewhere(e)) continue;
    out.push(cellOf(e, placeOf(e, size, "postgres"), "reduced"));
  }
  return out;
}

/** Each key of the terminal and each page and control of the console at its one place: every example of a screen, none standing for its group. */
export const every = (entries: readonly Entry[], size: Size): Cell[] =>
  entries
    .filter((e) => e.run.by === "keys" || e.run.by === "page")
    .map((e) => cellOf(e, placeOf(e, size, "sqlite"), "reduced"));

/** The same cells asked once each and looked at no further: whether every one of them can be timed. */
export const quick = (cells: readonly Cell[]): Cell[] =>
  cells.map((c) => ({ ...c, want: 1, least: 1, seconds: 0, detail: false, exact: true }));

/** The full baseline: every entry at every size, on every backend, with and without a store. */
export function full(entries: readonly Entry[]): Cell[] {
  const orNone = <T>(xs: readonly T[]): readonly (T | null)[] => (xs.length === 0 ? [null] : xs);
  return entries
    .filter((e) => timed(e, "full"))
    .flatMap((e) =>
      orNone(e.sizes).flatMap((size) =>
        orNone(e.backends).flatMap((backend) =>
          orNone(e.stores).map((store) => cellOf(e, { size, backend, store }, "full")),
        ),
      ),
    );
}

/** What is run together: the cells one server, one session or one kind of process answers. */
export interface Part {
  name: string;
  size: Size;
  backend: Backend;
  kind: "warm" | "spent" | "keys" | "one";
  cells: Cell[];
}

/** At most this many cells answer together, so that a part ends in minutes and a stopped run loses little; more where each sample of the part costs a world. */
const TOGETHER = { one: 1, warm: 12, spent: 20, keys: 3 } as const;

/** Cells in the order they are run: world by world, host by host, each part resumable by itself. */
export function parts(cells: readonly Cell[], otherwise: Size = "middle"): Part[] {
  const out: Part[] = [];
  const open = new Map<string, Part>();
  const at = (c: Cell) => ({ size: c.size ?? otherwise, backend: c.backend ?? BACKENDS[0] });
  for (const c of cells) {
    const { run } = c.entry;
    const { size, backend } = at(c);
    const shared = (run.by === "request" && run.first !== true) || run.by === "mcp";
    const kind = shared ? (uses(c.entry) ? "spent" : "warm") : run.by === "keys" ? "keys" : "one";
    const host =
      run.by === "mcp"
        ? JSON.stringify([c.entry.server?.argv, run.argv, run.transport, c.entry.env])
        : JSON.stringify(c.entry.server?.argv);
    const key =
      kind === "one"
        ? c.key
        : JSON.stringify([
            size,
            backend,
            c.store,
            kind,
            host,
            c.entry.log,
            c.entry.frozen !== null,
          ]);
    let part = open.get(key);
    if (part === undefined || part.cells.length >= TOGETHER[kind]) {
      part = { name: `${c.entry.surface} on ${backend} ${size}`, size, backend, kind, cells: [] };
      open.set(key, part);
      out.push(part);
    }
    part.cells.push(c);
  }
  // What decides the work first, so that a run stopped early has it: Govern on SQLite, on Postgres, the frozen.
  const order = (p: Part) =>
    p.cells[0]?.entry.frozen !== null ? 2 : p.backend === "sqlite" ? 0 : 1;
  return out
    .map((p, i) => ({ p, i }))
    .sort((a, b) => order(a.p) - order(b.p) || a.i - b.i)
    .map((x) => x.p);
}

/** A sample's time in ms where nothing has timed the entry: by how it is run. */
export const GUESS: Readonly<Record<Entry["run"]["by"], number>> = {
  ...{ process: 2000, request: 100, mcp: 100, keys: 50, page: 1000, lifecycle: 2500, call: 100 },
  ...{ make: 60_000, none: 0 },
};

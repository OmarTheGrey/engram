// Card GV8: timing parity. A guard's work, and so its time, does not depend
// on the items outside the asker's reach. Exact and deterministic: over pairs
// of logs that differ only in hidden items, on SQLite and embedded Postgres,
// the guard runs the same statements, reads the same rows, parses the same
// bodies and computes the same hashes (counted by an instrumented Db, the
// bench's count.ts, and by counting core's own parse and hash functions), and
// answers alike: its items, explanations, `filtered` and the reason its asker
// is shown. The read event's `out_of_reach` count, which the log keeps and
// the asker is never shown (card RD2), differs by the hidden items, and costs
// the same to compute (card GV3's counter).
//
// The pair. Both logs hold one shared history: the asker's own items, items
// in the teams it belongs to, items another person granted it (live, ended,
// for another class), one of them withheld by its owner when the case says
// so, and an item of the asker's whose lineage names an id the hidden part
// may hold. Log B then adds k hidden items (k at random) by others: in
// another person's scope, in a team the asker is not in, in the granting
// person's own scope without a grant to the asker (a partly reached person
// scope), granted live or expired to someone else, active, candidate or
// retired, all holding the question's words; and, when the shared history
// already marked the log as holding a withhold (a stated bit, below), item
// withholds and a pause by their owners. The asker's calls then run on both,
// with ids from one source of their own and at one time after every write.
//
// What is measured: an asker's first guard and its next, a plain read with
// text, a read by id of an item in reach, and, on a plane built with the text
// index (card GV5) or the core pipeline, the same; the retrieval path, the
// store's search and the cap at random. Without the index the first is on a
// cold principal snapshot (card GV4) and the next on a warm one; then one more
// hidden write lands in both logs, after which the asker's snapshot misses in
// both: the miss costs the same whatever k was. A guard on the index keeps no
// snapshot (card GV59d1, ADR 0076), so its three guards cost alike. What only
// such a guard is held to, items kept from the asker inside the scopes it
// reads or by grants to it, sealed ones among them, and its round trips, is
// hidden-work.test.ts.
//
// What is not claimed, stated rather than tested (docs/tasks/GV8.md): a guard
// given an external retriever's candidates (card GV40) and a read by id of a
// hidden id, whose row is read before its reach is judged; a store's own
// search, which scans what the store holds (the fake's work is not counted,
// only the plane's); the database's own work (a B-tree's depth grows with
// its table); two single bits a read's statements carry, each of the log as a
// whole and never of an item: whether any reach-changing event appended since
// the asker's last resolve on this handle (card GV4's epoch; a miss costs the
// asker's own reach, whatever is hidden; not a guard's on the text index), and whether the log ever held a
// withhold or pause (card TW11's mark, after which a read seeks the withhold
// rows of the persons in its reach; the hidden part adds withholds only to a
// log already marked); and, once marked, a person's own withhold state: of a
// person the asker reaches only through grants, every facet withhold and the
// pause are read whatever they cover, so rows read move with their number (at
// most WITHHOLD_LIMIT; the stated arm below bounds it to exactly that), and
// whether that person holds any row in force adds, on a read by id or a guard
// over candidates, a count over that person's items in the asker's reach (a
// second stated arm, card GV54's, holds the first such row to exactly that).
// Neither holds of a guard on the text index, which reads no withhold (card
// GV59d1): the stated arms hold it to no row more. So
// the hidden part's withholds are item withholds of items out of reach and a
// pause by a person out of reach (card GV8's review). The twin's narrowed
// read (within.owner) reads its person's pause row whether or not the asker
// reaches anything of theirs.
//
// Card GV10's arm: items above the asker's clearance. Under a policy with
// clearance, log B adds items the asker reaches (in a team it belongs to, or
// granted to it live) whose label is above its clearance (sensitive, or in a
// category its clearance does not name), with or without a purpose: the
// guard, the read and the read by id run the same statements, read the same
// rows, parse the same bodies and compute the same hashes, and answer alike,
// on every retrieval path. The reach's statements carry the clearance
// condition (items.ts clearCond), so such rows are never returned; on the
// text index their partitions are never asked.
//
// Card GV34's arm: a guard naming an audience (person:li in random teams,
// the granting dana, or both), under the plain policy or GV10's with a
// purpose or none, on the same pairs, the hidden part's grants naming
// person:li: the audience is judged only of items in the asker's reach, so
// the guard's work and answer do not depend on the hidden items either, those
// a member is granted included (the statement that seeks a member's grants
// returns no row for one; the index entries it visits to drop it are the
// database's own work, not claimed, as plane/guard.ts states). The asker's
// guard over a retriever's candidates runs in the arm too, over ids both logs
// hold. Its vacuity guards: runs where the audience kept an item from the
// guard, runs where the guard still returned something, and runs whose
// hidden part granted person:li an item.
//
// Guards against vacuity: runs with each retrieval path, runs whose guard
// returned something, runs with a withhold in force in reach, runs with a
// hidden withhold, and runs where the lineage id is held hidden in B.
// ENGRAM_TIMING_PARITY_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { countingDb, type QueryCounts } from "../../bench/count.ts";
import type { Actor } from "../../src/actor.ts";
import { forwardPrefetch } from "../../src/db/db.ts";
import type { GuardResult } from "../../src/plane/guard.ts";
import { createPlane, type Plane, type ReadResult } from "../../src/plane.ts";
import type { Grant, MemoryItem, Policy } from "../../src/schema.ts";
import { type Backend, byKeptPlans, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";

// Core's own CPU work on the read path: each stored item body parsed and
// opened (crypto/sealed.ts parseItem) and each strict content hash computed
// (content-hash.ts strictContentHash), counted around the real functions.
const work = vi.hoisted(() => ({ parsed: 0, hashed: 0 }));
vi.mock("../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
  };
});
vi.mock("../../src/content-hash.ts", async (original) => {
  const m = await original<typeof import("../../src/content-hash.ts")>();
  return {
    ...m,
    strictContentHash: (...a: Parameters<typeof m.strictContentHash>) => {
      work.hashed++;
      return m.strictContentHash(...a);
    },
  };
});

const RUNS = Number(process.env.ENGRAM_TIMING_PARITY_RUNS ?? 60);
const T_SHARED = "2026-12-01T00:00:00Z";
const T_HIDDEN = "2026-12-10T00:00:00Z";
const AT = "2026-12-20T10:00:00Z";
const LIVE = "2027-06-01T00:00:00Z";
const ENDED = "2026-12-05T00:00:00Z";
const WORDS = ["freeze", "deploy", "budget", "runbook"] as const;

const hex = (n: number, w: number) => n.toString(16).padStart(w, "0");
const uuid = (space: number, n: number) => `0199${hex(space, 4)}-0000-7000-8000-${hex(n, 12)}`;
/** The shared history's ids, items and events. */
const sharedId = (n: number) => uuid(1, n);
/** The hidden part's ids, items and events. */
const hiddenId = (n: number) => uuid(2, n);
/** The asker's calls' event ids. */
const askId = (n: number) => uuid(3, n);
/** The last hidden write, in both logs. */
const lastId = (n: number) => uuid(4, n);
/** The id the lineage names: the hidden part's first item, when it is held. */
const LINEAGE_ID = hiddenId(0);

const SAM = "person:sam";
const DANA = "person:dana";

const rule = (scope: Policy["write"][number]["scope"]) => ({
  scope,
  allowed_sources: ["user" as const],
  confidence_floor: 0.1,
  forbidden_classes: [],
  requires_review: false,
});
const POLICY: Policy = {
  id: "gv8-parity",
  version: 1,
  write: [rule("person"), rule("role"), rule("team"), rule("org")],
  read: {
    matrix: [{ reader: "person", may_read: ["person", "role", "team", "org"] }],
    honour_grants: true,
  },
  retention: [],
  promotion: {
    episodic_to_semantic: { confirmations: 3, or_review: true },
    procedural: { replay_k: 4, replay_n: 5 },
  },
  lints: { enabled: [], thresholds: {} },
  schema_version: 1,
};

type Status = MemoryItem["status"];
type SharedKind = "own" | "team:x" | "team:y" | "granted-live" | "granted-ended" | "granted-class";
type HiddenScope = "person:zed" | "team:z" | "person:dana" | "team:y";
type HiddenGrant = "none" | "other-live" | "other-ended";

interface SharedSeed {
  kind: SharedKind;
  status: Status;
  words: string[];
}
interface HiddenSeed {
  scope: HiddenScope;
  grant: HiddenGrant;
  status: Status;
  words: string[];
  /** Withheld by its owner (a person scope's own item), when the log is marked. */
  withheld: boolean;
}
interface Case {
  teams: ("team:x" | "team:y")[];
  shared: SharedSeed[];
  /** The shared history's withhold: none (the log unmarked), set and released, or in force on a granted item. */
  mark: "none" | "released" | "live";
  hidden: HiddenSeed[];
  /** Whether the hidden part holds the item the lineage names. */
  lineageHeld: boolean;
  /** A pause by person:zed in the hidden part, when the log is marked. */
  pause: boolean;
  question: string[];
  k: number;
  search: boolean;
  retrieval: "default" | "core" | "index";
}

const arbWords = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 });
const arbStatus = fc.constantFrom<Status>("active", "active", "active", "candidate", "retired");

const arbCase: fc.Arbitrary<Case> = fc.record({
  teams: fc.subarray(["team:x", "team:y"] as ("team:x" | "team:y")[]),
  shared: fc.array(
    fc.record({
      kind: fc.constantFrom<SharedKind>(
        "own",
        "team:x",
        "team:y",
        "granted-live",
        "granted-live",
        "granted-ended",
        "granted-class",
      ),
      status: arbStatus,
      words: arbWords,
    }),
    { minLength: 1, maxLength: 10 },
  ),
  mark: fc.constantFrom<Case["mark"]>("none", "released", "live"),
  hidden: fc.array(
    fc.record({
      scope: fc.constantFrom<HiddenScope>("person:zed", "team:z", "person:dana", "team:y"),
      grant: fc.constantFrom<HiddenGrant>("none", "other-live", "other-ended"),
      status: arbStatus,
      words: arbWords,
      withheld: fc.boolean(),
    }),
    { minLength: 1, maxLength: 24 },
  ),
  lineageHeld: fc.boolean(),
  pause: fc.boolean(),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  k: fc.integer({ min: 1, max: 12 }),
  search: fc.boolean(),
  retrieval: fc.constantFrom<Case["retrieval"]>("default", "core", "index"),
});

const person = (id: string, more: string[] = []): Actor => ({
  id,
  level: "person",
  memberships: [id, ...more],
  source: "user",
});

function itemOf(
  id: string,
  scope: string,
  owner: string,
  over: { status: Status; words: string[]; grants?: Grant[]; lineage?: string[] },
): MemoryItem {
  return {
    id,
    class: "semantic",
    scope,
    owner,
    content: `note ${id.slice(-4)}: ${over.words.join(" ")}`,
    provenance: { kind: "user", ref: "gv8/parity", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: over.grants ?? [],
    version: 1,
    lineage: over.lineage ?? [],
    status: over.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

const grantTo = (to: string, expires: string, cls: MemoryItem["class"] = "semantic"): Grant => ({
  to,
  class: cls,
  mode: "read",
  expires,
});

/** One log of the pair: its plane, its counting handle and the id source its plane draws from. */
interface Log {
  plane: Plane;
  counter: ReturnType<typeof countingDb>;
  ids: { next: () => string };
}

function openLog(backend: Backend, c: Case, policy: Policy = POLICY): Log {
  const raw = backend.migrated();
  const counter = countingDb(raw);
  const ids = { next: (): string => "" };
  const plane = createPlane({
    // Its reads sent ahead as a served guard's are: each is counted where the
    // plane asks for it, as without.
    db: { ...counter.db, ...forwardPrefetch(raw) },
    adapter: createFakeAdapter({ search: c.search }),
    policy,
    newId: () => ids.next(),
    ...(c.retrieval === "default" ? {} : { retrieval: { pipeline: c.retrieval } }),
  });
  return { plane, counter, ids };
}

const source = (of: (n: number) => string, from = 0) => {
  let n = from;
  return () => of(n++);
};

/** The shared history, written alike on both logs; the granted items' ids. */
async function shared(log: Log, c: Case): Promise<string[]> {
  log.ids.next = source(sharedId, 1000);
  const { plane } = log;
  let n = 1;
  const granted: string[] = [];
  for (const s of c.shared) {
    const id = sharedId(n++);
    if (s.kind === "own") await plane.write(person(SAM), itemOf(id, SAM, SAM, s), T_SHARED);
    else if (s.kind === "team:x" || s.kind === "team:y")
      await plane.write(person(DANA, [s.kind]), itemOf(id, s.kind, DANA, s), T_SHARED);
    else {
      const grants = [
        s.kind === "granted-live"
          ? grantTo(SAM, LIVE)
          : s.kind === "granted-ended"
            ? grantTo(SAM, ENDED)
            : grantTo(SAM, LIVE, "procedural"),
      ];
      await plane.write(person(DANA), itemOf(id, DANA, DANA, { ...s, grants }), T_SHARED);
      granted.push(id);
    }
  }
  // An item of the asker's own whose lineage names an id the hidden part may hold.
  await plane.write(
    person(SAM),
    itemOf(sharedId(n++), SAM, SAM, {
      status: "active",
      words: [...c.question],
      lineage: [LINEAGE_ID],
    }),
    T_SHARED,
  );
  // The withhold mark: a granted item withheld by its owner, in force or released.
  if (c.mark !== "none") {
    const target = sharedId(n++);
    await plane.write(
      person(DANA),
      itemOf(target, DANA, DANA, {
        status: "active",
        words: [...c.question],
        grants: [grantTo(SAM, LIVE)],
      }),
      T_SHARED,
    );
    const set = await plane.withhold(person(DANA), { item_id: target }, T_SHARED);
    expect(set.decision).toBe("allow");
    if (c.mark === "released") {
      const lifted = await plane.release(person(DANA), set.withhold?.id as string, T_SHARED);
      expect(lifted.decision).toBe("allow");
    }
  }
  return granted;
}

const ownerOfHidden = (scope: HiddenScope): Actor =>
  scope === "person:zed"
    ? person("person:zed")
    : scope === "person:dana"
      ? person(DANA)
      : person("person:yan", [scope]);

/** The hidden part, log B only; its grants name `grantee`, who is not the asker. */
async function hidden(log: Log, c: Case, grantee = "person:yan"): Promise<number> {
  log.ids.next = source(hiddenId, 1000);
  const { plane } = log;
  const marked = c.mark !== "none";
  let withholds = 0;
  for (const [j, h] of c.hidden.entries()) {
    // The first hidden item is the lineage's id when the case holds it.
    const id = j === 0 && c.lineageHeld ? LINEAGE_ID : hiddenId(j + 1);
    // A team the asker is in is not hidden: such a seed goes to team:z.
    const scope: HiddenScope =
      h.scope === "team:y" && c.teams.includes("team:y") ? "team:z" : h.scope;
    const owner = ownerOfHidden(scope);
    const grants =
      h.grant === "other-live"
        ? [grantTo(grantee, LIVE)]
        : h.grant === "other-ended"
          ? [grantTo(grantee, ENDED)]
          : [];
    const w = await plane.write(owner, itemOf(id, scope, owner.id, { ...h, grants }), T_HIDDEN);
    expect(w.event.decision).toBe("allow");
    if (marked && h.withheld && scope.startsWith("person:")) {
      const set = await plane.withhold(owner, { item_id: id }, T_HIDDEN);
      expect(set.decision).toBe("allow");
      withholds++;
    }
  }
  if (marked && c.pause) {
    expect((await plane.pause(person("person:zed"), T_HIDDEN)).decision).toBe("allow");
    withholds++;
  }
  return withholds;
}

interface Measure {
  counts: QueryCounts;
  parsed: number;
  hashed: number;
}

async function measured<T>(log: Log, fn: () => Promise<T>): Promise<{ value: T; m: Measure }> {
  log.counter.reset();
  work.parsed = 0;
  work.hashed = 0;
  const value = await fn();
  return {
    value,
    m: { counts: log.counter.counts(), parsed: work.parsed, hashed: work.hashed },
  };
}

/** What the asker is shown of a guard or a read: everything but the event's seq, which counts every event. */
function shown(r: GuardResult | ReadResult) {
  // A guard its deadline cut at the lock has no event (card GV7); these guards have none.
  if (r.event === null) throw new Error("timing parity: a guard with no event");
  const { seq: _seq, ...event } = r.event;
  return {
    items: r.items,
    explanations: r.explanations,
    filtered: r.filtered,
    event,
    ...("decision_id" in r ? { decision_id: r.decision_id, complete: r.complete } : {}),
  };
}

interface Seen {
  runs: number;
  returned: number;
  withheldInReach: number;
  hiddenWithholds: number;
  lineageHeld: number;
  paths: Record<Case["retrieval"], number>;
}

/** The asker's calls on one log, each measured; the same ids and time on both. */
async function asked(
  log: Log,
  c: Case,
  sam: Actor,
  visible: string,
  purpose?: string,
  audience?: readonly Actor[],
) {
  log.ids.next = source(askId, 1000);
  const { plane } = log;
  const question = c.question.join(" ");
  const out: { name: string; shown: unknown; m: Measure }[] = [];
  const why = purpose === undefined ? {} : { purpose };
  // Card GV34: the guards name the audience when the arm gives one.
  const heard = audience === undefined ? {} : { audience };
  const guard = () => plane.guard(sam, { question, k: c.k, at: AT, ...why, ...heard });
  for (const name of ["guard (cold)", "guard (warm)"]) {
    const { value, m } = await measured(log, guard);
    out.push({ name, shown: shown(value), m });
  }
  // Card GV34: a guard over candidates both logs hold, whose count of what is
  // reached comes from the projection's counts and the grant index.
  if (audience !== undefined) {
    const candidates = [visible, ...c.shared.map((_, n) => sharedId(n + 1))];
    const { value, m } = await measured(log, () =>
      plane.guard(sam, { question, candidates, k: c.k, at: AT, ...why, ...heard }),
    );
    out.push({ name: "guard over candidates", shown: shown(value), m });
  }
  {
    const { value, m } = await measured(log, () =>
      plane.read(sam, { text: question, at: AT, ...why }),
    );
    out.push({ name: "read", shown: shown(value), m });
  }
  {
    const { value, m } = await measured(log, () =>
      plane.readById(sam, visible, { at: AT, ...why }),
    );
    out.push({ name: "read by id", shown: shown(value), m });
  }
  // One more hidden write, in both logs: the asker's snapshot misses in both.
  log.ids.next = source(lastId, 1000);
  await plane.write(
    person("person:zed"),
    itemOf(lastId(1), "person:zed", "person:zed", { status: "active", words: [...c.question] }),
    T_HIDDEN,
  );
  log.ids.next = source(askId, 2000);
  {
    const { value, m } = await measured(log, guard);
    out.push({ name: "guard (after a hidden write)", shown: shown(value), m });
  }
  return out;
}

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  const a = openLog(backend, c);
  const b = openLog(backend, c);
  await shared(a, c);
  await shared(b, c);
  const withholds = await hidden(b, c);
  const sam = person(SAM, c.teams);
  // An item in reach in both logs: the asker's own lineage item, always written.
  const visible = sharedId(c.shared.length + 1);
  const left = await asked(a, c, sam, visible);
  const right = await asked(b, c, sam, visible);
  for (const [i, l] of left.entries()) {
    const r = right[i];
    if (r === undefined) throw new Error("the logs ran different calls");
    expect(r.shown, `${l.name}: what the asker is shown`).toEqual(l.shown);
    expect(r.m, `${l.name}: the work done`).toEqual(l.m);
  }
  seen.runs++;
  const first = left[0]?.shown as { items: unknown[] } | undefined;
  if ((first?.items.length ?? 0) > 0) seen.returned++;
  if (c.mark === "live") seen.withheldInReach++;
  if (withholds > 0) seen.hiddenWithholds++;
  if (c.lineageHeld) seen.lineageHeld++;
  seen.paths[c.retrieval]++;
}

/** Twin facets no item of the pair names: its notes are plain text, never a record with a facet. */
const FACETS = ["employment", "tone", "boundaries", "identity", "preferences"] as const;

/**
 * The stated channel's bound (card GV8's review): of a person the asker
 * reaches only through grants, every facet withhold is read on every read
 * once the log is marked, whatever it covers, since a granted item's facet
 * lies in its content. Both logs hold one facet withhold by that person,
 * covering nothing granted; log B holds `facets.length - 1` more. What the
 * asker is shown, the statements, prepares, transactions, bodies parsed and
 * hashes are equal, and rows read differ by exactly that number on every
 * call but a guard's on the text index, which reads none of them (card
 * GV59d1). Whether the person holds any row in force at all is the other half
 * of the channel: firstFacet, below.
 */
async function channel(backend: Backend, c: Case, facets: readonly string[]): Promise<number> {
  const marked: Case = c.mark === "none" ? { ...c, mark: "released" } : c;
  const a = openLog(backend, marked);
  const b = openLog(backend, marked);
  await shared(a, marked);
  await shared(b, marked);
  for (const [log, held] of [
    [a, facets.slice(0, 1)],
    [b, facets],
  ] as const) {
    log.ids.next = source(hiddenId, 1000);
    for (const facet of held)
      expect((await log.plane.withhold(person(DANA), { facet }, T_HIDDEN)).decision).toBe("allow");
  }
  const sam = person(SAM, marked.teams);
  const visible = sharedId(marked.shared.length + 1);
  const left = await asked(a, marked, sam, visible);
  const right = await asked(b, marked, sam, visible);
  for (const [i, l] of left.entries()) {
    const r = right[i];
    if (r === undefined) throw new Error("the logs ran different calls");
    expect(r.shown, `${l.name}: what the asker is shown`).toEqual(l.shown);
    const onIndex = c.retrieval === "index" && l.name.startsWith("guard");
    const extra = onIndex ? 0 : facets.length - 1;
    expect(r.m, `${l.name}: the work done, but the person's facet rows`).toEqual({
      ...l.m,
      counts: { ...l.m.counts, rows: l.m.counts.rows + extra },
    });
  }
  return facets.length - 1;
}

/**
 * The other half of the stated channel (card GV54, item 3): whether that person
 * holds a facet withhold at all. Log A holds none and log B holds `facets`, by
 * the same person. What the asker is shown is equal. A guard on the text index
 * does the same work. Any other call does this much more in B, asserted
 * exactly:
 *
 * - when the log held no withhold before (the mark of the log as a whole, stated
 *   in the head of this file), the one statement that seeks the withholds;
 * - when the asker reaches anything of the person's, through a grant, a row for
 *   each facet withhold;
 * - and then, on a read by id, when the person had no withhold in force, the
 *   count of what the asker reaches of theirs (items.ts reachedUnwithheld): one
 *   statement, and a row read and parsed for each item the person granted it.
 *
 * So the asker may learn from the work of its own call that a person who granted
 * it something withholds some facet, and how many items that person granted it,
 * which it knows; never anything of an item it does not reach. Returns which of
 * the three were met.
 */
async function firstFacet(backend: Backend, c: Case, facets: readonly string[]) {
  const a = openLog(backend, c);
  const b = openLog(backend, c);
  const granted = (await shared(a, c)).length + (c.mark === "none" ? 0 : 1);
  await shared(b, c);
  b.ids.next = source(hiddenId, 1000);
  for (const facet of facets)
    expect((await b.plane.withhold(person(DANA), { facet }, T_HIDDEN)).decision).toBe("allow");
  const sam = person(SAM, c.teams);
  const visible = sharedId(c.shared.length + 1);
  const left = await asked(a, c, sam, visible);
  const right = await asked(b, c, sam, visible);
  const first = c.mark === "none" ? 1 : 0;
  const rows = granted > 0 ? facets.length : 0;
  for (const [i, l] of left.entries()) {
    const r = right[i];
    if (r === undefined) throw new Error("the logs ran different calls");
    expect(r.shown, `${l.name}: what the asker is shown`).toEqual(l.shown);
    const onIndex = c.retrieval === "index" && l.name.startsWith("guard");
    const counted = l.name === "read by id" && granted > 0 && c.mark !== "live";
    const statements = onIndex ? 0 : first + (counted ? 1 : 0);
    const items = counted ? granted : 0;
    expect(r.m, `${l.name}: the work done, but for the person's first facet rows`).toEqual({
      parsed: l.m.parsed + items,
      hashed: l.m.hashed,
      counts: {
        ...l.m.counts,
        prepares: l.m.counts.prepares + statements,
        statements: l.m.counts.statements + statements,
        rows: l.m.counts.rows + (onIndex ? 0 : rows + items),
      },
    });
  }
  return { unmarked: first === 1, reached: granted > 0, counted: granted > 0 && c.mark !== "live" };
}

/**
 * Card GV10's policy: POLICY with clearance. A person reader reaches
 * `general` and `pay` at private, and nothing in `health`; for `payroll` it
 * reaches `pay` at sensitive and nothing else.
 */
const CLEARED: Policy = {
  ...POLICY,
  id: "gv10-parity",
  purposes: { list: ["payroll"] },
  sensitivity: {
    categories: ["general", "pay", "health"],
    clearance: [
      { reader: "person", reach: { general: "private", pay: "private" } },
      { reader: "person", purpose: "payroll", reach: { pay: "sensitive" } },
    ],
  },
};

/** An item above the asker's clearance, for the read's purpose or none. */
interface AboveSeed {
  where: "team" | "granted";
  label: "sensitive" | "health" | "travel";
  status: Status;
  words: string[];
}
const arbAbove: fc.Arbitrary<AboveSeed[]> = fc.array(
  fc.record({
    where: fc.constantFrom<AboveSeed["where"]>("team", "granted"),
    label: fc.constantFrom<AboveSeed["label"]>("sensitive", "health", "travel"),
    status: arbStatus,
    words: arbWords,
  }),
  { minLength: 1, maxLength: 12 },
);

/** Log B's items above the asker's clearance, in reach: a team it is in, or granted to it live. */
async function aboveClearance(log: Log, c: Case, seeds: AboveSeed[], purpose?: string) {
  log.ids.next = source(hiddenId, 1000);
  const team = c.teams[0];
  let n = 0;
  for (const [j, s] of seeds.entries()) {
    const where = s.where === "team" && team !== undefined ? "team" : "granted";
    // Above clearance for the read's purpose: for payroll, anything not in
    // pay; for none, sensitive anything, or health, or an undeclared category.
    const label =
      purpose === "payroll"
        ? { sensitivity: "normal" as const, category: s.label === "travel" ? "travel" : "health" }
        : s.label === "sensitive"
          ? { sensitivity: "sensitive" as const, category: "general" }
          : { category: s.label };
    const id = hiddenId(j + 1);
    const base =
      where === "team"
        ? itemOf(id, team as string, DANA, s)
        : itemOf(id, DANA, DANA, { ...s, grants: [grantTo(SAM, LIVE)] });
    const it = { ...base, ...label, schema_version: 2 } as MemoryItem;
    const writer = where === "team" ? person(DANA, [team as string]) : person(DANA);
    const w = await log.plane.write(writer, it, T_HIDDEN);
    expect(w.event.decision, w.event.reason).toBe("allow");
    n++;
  }
  return n;
}

async function runAbove(
  backend: Backend,
  c: Case,
  seeds: AboveSeed[],
  purpose: string | undefined,
): Promise<number> {
  const a = openLog(backend, c, CLEARED);
  const b = openLog(backend, c, CLEARED);
  await shared(a, c);
  await shared(b, c);
  const added = await aboveClearance(b, c, seeds, purpose);
  const sam = person(SAM, c.teams);
  const visible = sharedId(c.shared.length + 1);
  const left = await asked(a, c, sam, visible, purpose);
  const right = await asked(b, c, sam, visible, purpose);
  for (const [i, l] of left.entries()) {
    const r = right[i];
    if (r === undefined) throw new Error("the logs ran different calls");
    expect(r.shown, `${l.name}: what the asker is shown`).toEqual(l.shown);
    expect(r.m, `${l.name}: the work done`).toEqual(l.m);
  }
  return added;
}

/**
 * Card GV34's arm: a guard naming an audience. Its members: person:li (a
 * person in a random subset of the teams), dana (in both teams, and owner of
 * the granted items, so never lowering them) or both. Under POLICY, or under CLEARED with a
 * purpose or none, the pair of logs differing only in hidden items (out of
 * the asker's reach) answers the guard alike and does the same work: the
 * audience is judged only of items in the asker's reach, so card GV8's claim
 * holds of the audience path. Returns whether the audience kept from the
 * guard an item the asker alone is given (log A, after the comparison).
 */
async function runHeard(
  backend: Backend,
  c: Case,
  audience: readonly Actor[],
  cleared: boolean,
  purpose: string | undefined,
): Promise<{ excluded: boolean; returned: boolean }> {
  const policy = cleared ? CLEARED : POLICY;
  const why = cleared ? purpose : undefined;
  const a = openLog(backend, c, policy);
  const b = openLog(backend, c, policy);
  await shared(a, c);
  await shared(b, c);
  await hidden(b, c, "person:li");
  const sam = person(SAM, c.teams);
  const visible = sharedId(c.shared.length + 1);
  const left = await asked(a, c, sam, visible, why, audience);
  const right = await asked(b, c, sam, visible, why, audience);
  for (const [i, l] of left.entries()) {
    const r = right[i];
    if (r === undefined) throw new Error("the logs ran different calls");
    expect(r.shown, `${l.name}: what the asker is shown`).toEqual(l.shown);
    expect(r.m, `${l.name}: the work done`).toEqual(l.m);
  }
  const question = c.question.join(" ");
  const pur = why === undefined ? {} : { purpose: why };
  const alone = await a.plane.guard(sam, { question, k: 100, at: AT, ...pur });
  const withThem = await a.plane.guard(sam, { question, k: 100, at: AT, ...pur, audience });
  return {
    excluded: withThem.items.length < alone.items.length,
    returned: withThem.items.length > 0,
  };
}

const arbAudience: fc.Arbitrary<Actor[]> = fc
  .record({
    // Mostly in both teams, so the guard often still returns something.
    li: fc.constantFrom<string[] | undefined>(
      ["team:x", "team:y"],
      ["team:x", "team:y"],
      ["team:x"],
      ["team:y"],
      [],
      undefined,
    ),
    dana: fc.boolean(),
  })
  .map(({ li, dana }) => [
    ...(li === undefined ? [] : [person("person:li", li)]),
    ...(dana || li === undefined ? [person(DANA, ["team:x", "team:y"])] : []),
  ]);

// Card GV59d5: on Postgres as a served guard runs, its reads by plans the session keeps.
byKeptPlans();

forEachBackend((backend: Backend) => {
  describe("timing parity with an audience (card GV34)", () => {
    test("a guard naming an audience does work and answers independent of items out of its asker's reach", async () => {
      let excluded = 0;
      let returned = 0;
      let grantedLi = 0;
      const paths = { default: 0, core: 0, index: 0 };
      await fc.assert(
        fc.asyncProperty(
          arbCase,
          arbAudience,
          fc.boolean(),
          fc.constantFrom<string | undefined>(undefined, "payroll"),
          async (c, audience, cleared, purpose) => {
            const r = await runHeard(backend, c, audience, cleared, purpose);
            if (r.excluded) excluded++;
            if (r.returned) returned++;
            if (
              audience.some((a) => a.id === "person:li") &&
              c.hidden.some((h) => h.grant === "other-live")
            )
              grantedLi++;
            paths[c.retrieval]++;
          },
        ),
        {
          numRuns: Math.max(8, Math.floor(backend.runs(RUNS) / 2)),
          seed: seedFor(`gv34-timing-parity-${backend.name}`),
        },
      );
      expect(excluded, "runs where the audience kept an item from the guard").toBeGreaterThan(0);
      expect(returned, "runs whose guard with an audience returned something").toBeGreaterThan(0);
      expect(grantedLi, "runs whose hidden part granted a member an item").toBeGreaterThan(0);
      for (const path of ["default", "core", "index"] as const)
        expect(paths[path], `runs on the ${path} path`).toBeGreaterThan(0);
    }, 600_000);
  });
});

forEachBackend((backend: Backend) => {
  describe("timing parity above clearance (card GV10)", () => {
    test("a guard's statements, rows, bodies parsed and hashes do not depend on items above its asker's clearance", async () => {
      let added = 0;
      const paths = { default: 0, core: 0, index: 0 };
      await fc.assert(
        fc.asyncProperty(
          arbCase,
          arbAbove,
          fc.constantFrom<string | undefined>(undefined, "payroll"),
          async (c, seeds, purpose) => {
            added += await runAbove(backend, c, seeds, purpose);
            paths[c.retrieval]++;
          },
        ),
        {
          numRuns: Math.max(4, Math.floor(backend.runs(RUNS) / 2)),
          seed: seedFor(`gv10-timing-parity-${backend.name}`),
        },
      );
      expect(added, "items above clearance written").toBeGreaterThan(0);
      for (const path of ["default", "core", "index"] as const)
        expect(paths[path], `runs on the ${path} path`).toBeGreaterThan(0);
    }, 600_000);
  });
});

forEachBackend((backend: Backend) => {
  describe("timing parity (card GV8)", () => {
    test("stated: a person reached only through grants has its facet withholds read, their number and no more", async () => {
      let more = 0;
      await fc.assert(
        fc.asyncProperty(
          arbCase,
          fc.uniqueArray(fc.constantFrom(...FACETS), { minLength: 1, maxLength: FACETS.length }),
          async (c, facets) => {
            if ((await channel(backend, c, facets)) > 0) more++;
          },
        ),
        {
          numRuns: Math.max(3, Math.floor(backend.runs(RUNS) / 4)),
          seed: seedFor(`gv8-timing-parity-channel-${backend.name}`),
        },
      );
      expect(more, "runs where log B holds more facet rows than log A").toBeGreaterThan(0);
    }, 600_000);

    test("stated: a person's first facet withhold costs an asker who reaches them only through grants what is named, and a guard on the text index nothing", async () => {
      const met = { unmarked: 0, reached: 0, counted: 0, index: 0 };
      await fc.assert(
        fc.asyncProperty(
          arbCase,
          fc.uniqueArray(fc.constantFrom(...FACETS), { minLength: 1, maxLength: FACETS.length }),
          async (c, facets) => {
            const r = await firstFacet(backend, c, facets);
            for (const k of ["unmarked", "reached", "counted"] as const) if (r[k]) met[k]++;
            if (c.retrieval === "index" && r.reached) met.index++;
          },
        ),
        {
          numRuns: Math.max(6, Math.floor(backend.runs(RUNS) / 4)),
          seed: seedFor(`gv54-timing-parity-first-facet-${backend.name}`),
        },
      );
      for (const [what, n] of Object.entries(met))
        expect(n, `runs that met it: ${what}`).toBeGreaterThan(0);
    }, 600_000);

    test("a guard's statements, rows, bodies parsed and hashes do not depend on items out of its asker's reach", async () => {
      const seen: Seen = {
        runs: 0,
        returned: 0,
        withheldInReach: 0,
        hiddenWithholds: 0,
        lineageHeld: 0,
        paths: { default: 0, core: 0, index: 0 },
      };
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        {
          numRuns: backend.runs(RUNS),
          seed: seedFor(`gv8-timing-parity-${backend.name}`),
        },
      );
      expect(seen.runs).toBeGreaterThan(0);
      expect(seen.returned, "runs whose guard returned something").toBeGreaterThan(0);
      expect(seen.withheldInReach, "runs with a withhold in force in reach").toBeGreaterThan(0);
      expect(seen.hiddenWithholds, "runs with a hidden withhold").toBeGreaterThan(0);
      expect(seen.lineageHeld, "runs whose lineage id is held hidden").toBeGreaterThan(0);
      for (const path of ["default", "core", "index"] as const)
        expect(seen.paths[path], `runs on the ${path} path`).toBeGreaterThan(0);
    }, 600_000);
  });
});

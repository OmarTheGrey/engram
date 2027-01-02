// Card GV3's acceptance test: the indexed projection decides, explains and
// records every read and write byte for byte as the unindexed scans did, and
// its columns, grant index, counts and head are the projection of the log.
//
// Two logs run every step in lockstep, with the same ids, clock and keys: A
// on the plane as built (the indexes), B with the unindexed reads registered
// (test/helpers/projection.ts UNINDEXED: a scan of the projection filtered by
// the rule, the retired content from every item, the read counts from every
// read event, the head from every event; the second read under the lock
// reads the projection whole). After every step both logs hold the same
// events, byte for byte, and the same explanation rows; then every reader
// reads (with text, unnarrowed, narrowed to an owner, and by the id of each
// item the step named and of one never held), on both, and the logs
// are compared again; and A's reachable set, out-of-reach count, retired
// content, retention inputs and head equal the scans, and its side state is
// what the log says it must be. The steps cover every kind of event that
// changes the projection: a write, an update, a promotion in place and one
// that widens, a retirement by ttl, an eviction, a grant change (exact and
// a pattern), an adoption, a withhold, a pause and a resume, a consent
// opt-out, a twin slot's close, a supersession's close, the relearning rule
// and an offboarding with a handover, under redaction and under shred. A
// seeded random sequence of the same operations follows, and after it a
// rebuild must give exactly the incremental projection. Then the migration:
// a log of the previous version opens and decides as before, and 10,000
// items are filled from their bodies a batch at a time.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Adapter } from "../../../src/adapter.ts";
import { contentHash as contentHashOf } from "../../../src/content-hash.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db, Statement } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { allEvents, currentItems, rebuild } from "../../../src/events.ts";
import {
  activeCount,
  projectedTotal,
  reachableCount,
  reachableItems,
  scopeRetention,
} from "../../../src/items.ts";
import { canonical } from "../../../src/plane/commit.ts";
import { logHead, withholdMarked } from "../../../src/plane/read.ts";
import { retiredContent } from "../../../src/plane/write.ts";
import {
  adoptStoreItems,
  createPlane,
  offboard,
  type Plane,
  type PlaneDeps,
} from "../../../src/plane.ts";
import { reachable } from "../../../src/policy/evaluate.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem, Policy } from "../../../src/schema.ts";
import { acceptedClosures, planSupersession } from "../../../src/supersede.ts";
import { addSeconds } from "../../../src/time.ts";
import { writeFact } from "../../../src/twin/slots.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { seedFor } from "../../generators.ts";
import {
  expectedSideState,
  headScan,
  retiredScan,
  sideState,
  UNINDEXED,
  usageScan,
  useProjectionReads,
} from "../../helpers/projection.ts";

/** The ids a log made before migration 14 takes: 14 and every later one. */
const SINCE_14 = MIGRATIONS.filter((m) => m.id >= 14).map((m) => m.id);

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

type Mode = "redact" | "shred";

/** The twin profile with budgets a run meets and a ttl a clock advance passes. */
function policyFor(mode: Mode): Policy {
  return {
    ...TWIN,
    id: "profile.twin.gv3",
    retention: TWIN.retention.map((r) =>
      r.scope === "person" && r.class === "semantic"
        ? { ...r, budget: 3, eviction: "recency" as const }
        : r.scope === "person" && r.class === "episodic"
          ? { ...r, budget: 2, ttl: 30 * 86_400 }
          : r.scope === "role" && r.class === "semantic"
            ? { ...r, budget: 2 }
            : r,
    ),
    ...(mode === "shred" ? { erasure: { mode: "shred" as const } } : {}),
  };
}

const PERSON = "person:dana";
const ROLE = "role:release";
const TEAM = "team:platform";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: [PERSON, ROLE, TEAM],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", ROLE],
  source: "user",
};
const KIM: Actor = {
  id: "person:kim",
  level: "person",
  memberships: ["person:kim", TEAM],
  source: "user",
};
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", PERSON, ROLE, "person:lee", TEAM],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
/** Reached by the pattern grant `person:s*` only. */
const SUE: Actor = {
  id: "person:sue",
  level: "person",
  memberships: ["person:sue"],
  source: "user",
};
const TEAMMATE: Actor = { id: "team:bot", level: "team", memberships: [TEAM], source: "user" };
const READERS = [DANA, AGENT, LEE, KIM, HR, SAM, SUE, TEAMMATE];

const START = "2026-11-01T09:00:00Z";
const LATER = "2027-01-15T00:00:00Z";
const uuid = (n: number) => `01930000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function item(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope: PERSON,
    owner: DANA.id,
    content: `fact number ${n} about the release`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

const grantTo = (to: string): Grant => ({
  to,
  class: "semantic",
  mode: "read",
  expires: "2027-01-01T00:00:00Z",
});

interface World {
  db: Db;
  deps: PlaneDeps;
  plane: Plane;
  adapter: Adapter;
  policy: Policy;
  /** The digest key the projection's digests are keyed under. */
  key: string;
  /** Run once while the next read awaits the store's search, after its snapshot and before its lock. */
  duringSearch?: () => Promise<unknown>;
}

/** A log on `db` under `mode`, its digest key made from fixed bytes; `oracle` runs it over the scans. */
function world(db: Db, mode: Mode, oracle: boolean): World {
  migrate(db);
  const policy = policyFor(mode);
  const provider = mode === "shred" ? fakeKeyProvider({ seed: "gv3" }) : undefined;
  const ring = keepDigestKey(db, {
    newKey: () => new Uint8Array(32).fill(7),
    ...(provider ? { provider } : {}),
  });
  if (oracle) useProjectionReads(db, UNINDEXED);
  let n = 0;
  const adapter = createFakeAdapter();
  // A store whose search lets a change commit while a read awaits it: a
  // writer or an offboarding on another handle of the same log.
  const search = adapter.search?.bind(adapter);
  let w: World | undefined;
  if (search)
    adapter.search = async (query, scopes) => {
      const hits = await search(query, scopes);
      const hook = w?.duringSearch;
      if (w && hook) {
        w.duringSearch = undefined;
        await hook();
      }
      return hits;
    };
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    newId: () => uuid(500_000 + ++n),
    digest: ring,
    ...(provider ? { keyProvider: provider } : {}),
  };
  w = { db, deps, plane: createPlane(deps), adapter, policy, key: ring.current.id };
  return w;
}

/** What a step returned, comparable across the two logs. */
const shown = (x: unknown) => canonical(x === undefined ? null : x);

/** Every event and explanation row of a log, as stored. */
function logOf(db: Db) {
  return {
    events: db
      .prepare(
        "SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events ORDER BY seq",
      )
      .all()
      .map((r) => ({ ...r, seq: Number(r.seq) })),
    explanations: db
      .prepare("SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank")
      .all()
      .map((r) => ({ ...r, rank: Number(r.rank) })),
  };
}

/** The ids readers ask for by id after a step: every item its events named, and one the log never held. */
function namedSince(db: Db, seq: number): string[] {
  const ids = new Set(
    allEvents(db)
      .filter((e) => e.seq > seq)
      .flatMap((e) => (e.item_id === null ? [] : [e.item_id])),
  );
  return [...ids, uuid(999_999)].sort();
}

/** Every reader reads A and B alike: with text, unnarrowed, narrowed to Dana's items, by each of `ids`, and guarded over them all (card GV40). */
async function readAll(a: World, b: World, at: string, ids: readonly string[]): Promise<void> {
  for (const reader of READERS) {
    const queries: [string, (w: World) => Promise<unknown>][] = [
      ["text", (w) => w.plane.read(reader, { text: "fact release", at })],
      ["all", (w) => w.plane.read(reader, { at })],
      [
        "within",
        (w) =>
          w.plane.read(reader, {
            at,
            within: {
              owner: DANA.id,
              origins: true,
              held: true,
              ...(reader.id === DANA.id ? {} : { logOwner: true }),
            },
          }),
      ],
      // Card GV40: a guard over every id at once, as an external retriever names them.
      [
        `candidates`,
        (w) =>
          w.plane.guard(reader, {
            question: "fact",
            candidates: [...ids].reverse().slice(0, 200),
            k: 100,
            at,
          }),
      ],
      ...ids.map(
        (id) =>
          [`id ${id}`, (w: World) => w.plane.readById(reader, id, { at })] as [
            string,
            (w: World) => Promise<unknown>,
          ],
      ),
    ];
    for (const [what, q] of queries) {
      const ra = await q(a).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
      const rb = await q(b).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
      expect(ra, `${reader.id} ${what}`).toBe(rb);
    }
  }
}

/** A's indexed reads equal the scans, and A's side state is what its log says. */
function checkIndexed(w: World, at: string, where: string): void {
  const { db, policy } = w;
  const items = currentItems(db);
  for (const reader of [...READERS, HR]) {
    const scan = items.filter((i) => reachable(policy, reader, i)).map((i) => i.id);
    expect(
      reachableItems(db, policy, reader).map((i) => i.id),
      `${where}: reach of ${reader.id}`,
    ).toEqual(scan);
    expect(reachableCount(db, policy, reader), `${where}: count of ${reader.id}`).toBe(scan.length);
  }
  expect(projectedTotal(db), `${where}: items in all`).toBe(items.length);
  const scopes = [...new Set(items.map((i) => i.scope))];
  const usage = usageScan(db);
  for (const scope of scopes) {
    // The retired content: every content the log ever held, looked up by index.
    const scanned = retiredScan(db, scope);
    const looked = retiredContent(db, scope);
    const contents = new Set(
      allEvents(db)
        .flatMap((e) => (e.item ? [e.item.content] : []))
        .map((c) => JSON.stringify(c)),
    );
    for (const c of contents) {
      const hash = contentHashOf(JSON.parse(c) as MemoryItem["content"]);
      expect(looked.get(hash), `${where}: retired ${scope} ${c}`).toBe(scanned.get(hash));
    }
    expect([...looked].sort(), `${where}: retired map of ${scope}`).toEqual([...scanned].sort());
    for (const cls of ["semantic", "episodic", "procedural"] as const) {
      const r = scopeRetention(db, scope, cls) as NonNullable<ReturnType<typeof scopeRetention>>;
      const own = items.filter((i) => i.scope === scope && i.class === cls);
      expect(
        r.items.map((i) => i.id),
        `${where}: retention items ${scope} ${cls}`,
      ).toEqual(own.map((i) => i.id));
      for (const i of own) {
        expect(r.usage.lastChanged.get(i.id), `${where}: seq ${i.id}`).toBe(
          usage.lastChanged.get(i.id),
        );
        expect(r.usage.reads.get(i.id) ?? 0, `${where}: reads ${i.id}`).toBe(
          usage.reads.get(i.id) ?? 0,
        );
      }
      expect(activeCount(db, scope, cls), `${where}: active ${scope} ${cls}`).toBe(
        own.filter((i) => i.status === "active").length,
      );
    }
  }
  const head = headScan(db);
  expect(logHead(db), `${where}: head`).toBe(head.max);
  expect(withholdMarked(db), `${where}: withheld`).toBe(head.withheld);
  expect(sideState(db), `${where}: side state`).toEqual(expectedSideState(db, w.key));
  void at;
}

/** One step on both logs; both must return alike and log alike. */
async function both(
  a: World,
  b: World,
  what: string,
  step: (w: World) => Promise<unknown>,
  at: string,
  reads = true,
): Promise<unknown> {
  const seq = allEvents(a.db).at(-1)?.seq ?? -1;
  const ra = await step(a).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
  const rb = await step(b).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
  expect(ra, `${what}: result`).toBe(rb);
  expect(logOf(a.db), `${what}: log`).toEqual(logOf(b.db));
  checkIndexed(a, at, what);
  if (reads) {
    await readAll(a, b, at, namedSince(a.db, seq));
    expect(logOf(a.db), `${what}: log after the reads`).toEqual(logOf(b.db));
    checkIndexed(a, at, `${what}, after the reads`);
  }
  return ra;
}

/** Kinds of event a run met, allowed, by op and rule. */
function kinds(db: Db): Set<string> {
  return new Set(
    allEvents(db)
      .filter((e) => e.decision === "allow")
      .map((e) => `${e.op} ${e.policy_id}`),
  );
}

const hours = (h: number) => addSeconds(START, h * 3600) as string;

/** The scripted run: every kind of event the card names, in order. */
async function scripted(a: World, b: World, mode: Mode): Promise<void> {
  const at1 = hours(1);
  // Writes; the fourth semantic item in Dana's scope evicts one (budget 3).
  for (const n of [1, 2, 3, 4])
    await both(
      a,
      b,
      `write ${n}`,
      (w) => w.plane.write(DANA, item(n), hours(n)),
      hours(n),
      n === 4,
    );
  // Episodic items: one with its own ttl, one under the rule's.
  await both(
    a,
    b,
    "write episodic",
    (w) =>
      w.plane.write(
        DANA,
        item(5, { class: "episodic", ttl: 3600, content: "an episode of the release" }),
        at1,
      ),
    at1,
    false,
  );
  await both(
    a,
    b,
    "write episodic 2",
    (w) => w.plane.write(DANA, item(6, { class: "episodic", content: "another episode" }), at1),
    at1,
  );
  // Role items, by Dana and by Lee.
  await both(
    a,
    b,
    "role write",
    (w) => w.plane.write(DANA, item(7, { scope: ROLE }), hours(5)),
    hours(5),
    false,
  );
  await both(
    a,
    b,
    "role write by lee",
    (w) =>
      w.plane.write(
        LEE,
        item(8, {
          scope: ROLE,
          owner: LEE.id,
          provenance: {
            kind: "user",
            ref: "doc/2",
            hash: `sha256:${"1".repeat(64)}`,
            actor: LEE.id,
          },
        }),
        hours(5),
      ),
    hours(5),
  );
  // A rewrite of item 4 (an update of its content).
  await both(
    a,
    b,
    "rewrite",
    (w) =>
      w.plane.write(DANA, item(4, { version: 2, content: "fact number 4, revised" }), hours(6)),
    hours(6),
  );
  // Grant changes: to Sam exactly and to a pattern, then one removed.
  await both(
    a,
    b,
    "grant",
    (w) =>
      w.plane.changeGrants(
        DANA,
        uuid(4),
        { add: [grantTo(SAM.id), grantTo("person:s*")] },
        hours(7),
      ),
    hours(7),
  );
  await both(
    a,
    b,
    "grant on a role item",
    (w) => w.plane.changeGrants(DANA, uuid(7), { add: [grantTo(SAM.id)] }, hours(7)),
    hours(7),
  );
  await both(
    a,
    b,
    "grant removed",
    (w) => w.plane.changeGrants(DANA, uuid(4), { remove: [grantTo(SAM.id)] }, hours(8)),
    hours(8),
  );
  // A team write lands as a candidate; Kim promotes it in place.
  await both(
    a,
    b,
    "team candidate",
    (w) => w.plane.write(DANA, item(9, { scope: TEAM }), hours(9)),
    hours(9),
    false,
  );
  await both(
    a,
    b,
    "promote in place",
    (w) => w.plane.promote(KIM, uuid(9), TEAM, hours(9), { review: true }),
    hours(9),
  );
  // HR widens Dana's item 3 to the team: a new version, its source retired.
  await both(
    a,
    b,
    "promote widening",
    (w) => w.plane.promote(HR, uuid(3), TEAM, hours(10), { review: true }),
    hours(10),
  );
  // A month on: Dana's sweep retires both episodes by ttl.
  const month = addSeconds(START, 31 * 86_400) as string;
  await both(a, b, "retain", (w) => w.plane.retain(DANA, PERSON, month), month);
  // A record the store holds that the log never saw: adopted.
  await both(
    a,
    b,
    "adopt",
    async (w) => {
      await w.adapter.write(item(10, { content: "a fact written in the store" }));
      return adoptStoreItems(w.deps, DANA, PERSON, month);
    },
    month,
  );
  // A withhold, a pause and a resume.
  await both(
    a,
    b,
    "withhold",
    (w) => w.plane.withhold(DANA, { item_id: uuid(4), until: LATER }, month),
    month,
  );
  await both(a, b, "pause", (w) => w.plane.pause(DANA, month), month);
  await both(a, b, "resume", (w) => w.plane.resume(DANA, month), month);
  // A consent opt-out, and a write it refuses.
  await both(
    a,
    b,
    "consent",
    (w) => w.plane.declareConsent(DANA, { scope: PERSON, topic: "salary" }, month),
    month,
    false,
  );
  await both(
    a,
    b,
    "write refused by consent",
    (w) => w.plane.write(DANA, item(11, { content: "my salary is a secret" }), month),
    month,
  );
  // A twin slot: a second value closes the first.
  await both(
    a,
    b,
    "fact",
    (w) =>
      writeFact(
        w.deps,
        DANA,
        { fact: { facet: "preferences", key: "editor", value: "vim" } },
        month,
      ),
    month,
    false,
  );
  await both(
    a,
    b,
    "fact closes",
    (w) =>
      writeFact(
        w.deps,
        DANA,
        { fact: { facet: "preferences", key: "editor", value: "emacs" } },
        addSeconds(month, 60) as string,
      ),
    addSeconds(month, 60) as string,
  );
  // A supersession: a new version naming item 12, its close accepted.
  const sup = addSeconds(month, 120) as string;
  await both(
    a,
    b,
    "version 1",
    (w) =>
      w.plane.write(
        DANA,
        item(12, {
          scope: ROLE,
          content: "the desk is in room 1",
          valid_from: "2026-10-02T00:00:00Z",
        }),
        sup,
      ),
    sup,
    false,
  );
  await both(
    a,
    b,
    "version 2",
    (w) =>
      w.plane.write(
        DANA,
        item(13, {
          scope: ROLE,
          content: "the desk is in room 2",
          valid_from: "2026-11-15T00:00:00Z",
          lineage: [uuid(12)],
        }),
        sup,
      ),
    sup,
    false,
  );
  await both(
    a,
    b,
    "supersession close",
    async (w) => {
      const plan = planSupersession(w.db, w.policy, DANA, uuid(13), sup);
      const out = [];
      for (const closed of acceptedClosures(
        w.db,
        plan,
        plan.proposals.map((p) => p.item_id),
      ))
        out.push(await w.plane.write(DANA, closed, sup));
      return { plan, out };
    },
    sup,
  );
  // The relearning rule: the agent restates content a budget evicted.
  const evicted = allEvents(a.db).find((e) => e.op === "evict" && e.decision === "allow");
  expect(evicted, "an eviction happened").toBeDefined();
  await both(
    a,
    b,
    "relearning",
    (w) =>
      w.plane.write(
        AGENT,
        item(14, {
          content: item(Number(evicted?.item_id?.slice(-6))).content,
          provenance: {
            kind: "model",
            ref: "m/1",
            hash: `sha256:${"2".repeat(64)}`,
            actor: DANA.id,
          },
        }),
        sup,
      ),
    sup,
  );
  // The offboarding: the role handed to Lee, Dana's scope erased.
  const off = addSeconds(month, 600) as string;
  await both(
    a,
    b,
    "offboard",
    (w) =>
      offboard(w.deps, HR, { person: PERSON, roles: [{ scope: ROLE, successor: LEE.id }] }, off),
    off,
  );
  await both(a, b, "write after erasure", (w) => w.plane.write(AGENT, item(15), off), off);
  // Every kind of event the card names, allowed at least once.
  const met = [...kinds(a.db)].join("\n");
  for (const kind of [
    /^write /m,
    /^update engram\/grant/m,
    /^promote /m,
    /^retire engram\/retention\/item-ttl/m,
    /^retire profile\.twin\.gv3\/retention/m,
    /^evict /m,
    /^retire .*promotion\/superseded/m,
    /^update engram\/offboard\/handover/m,
    /^retire engram\/offboard\/erase/m,
    /^gate engram\/withhold\/set/m,
    /^gate engram\/withhold\/pause/m,
  ])
    expect(met, `${mode}: ${kind}`).toMatch(kind);
  expect(
    allEvents(a.db).some((e) => e.reason.includes("adopt")),
    "an adoption",
  ).toBe(true);
}

const SCRIPT =
  "every read, by-id read, narrowed read and write decides, explains and records byte for byte as the unindexed path, after every kind of event";
const RANDOM =
  "after random operations the indexed reads equal the scans, and rebuild() gives exactly the incremental projection";

forEachBackend((backend: Backend) => {
  for (const mode of ["redact", "shred"] as const)
    test(`${SCRIPT} (${mode})`, async () => {
      const a = world(backend.migrated(), mode, false);
      const b = world(backend.migrated(), mode, true);
      await scripted(a, b, mode);
      // A rebuild gives exactly the incremental projection.
      const before = sideState(a.db);
      const items = canonical(currentItems(a.db));
      rebuild(a.db);
      expect(sideState(a.db)).toEqual(before);
      expect(canonical(currentItems(a.db))).toBe(items);
      a.db.close();
      b.db.close();
    }, 600_000);

  test(RANDOM, async () => {
    type Op =
      | {
          k: "write";
          who: number;
          n: number;
          scope: number;
          cls: number;
          text: number;
          ttl: boolean;
        }
      | { k: "grant"; n: number; to: number; remove: boolean }
      | { k: "promote"; n: number }
      | { k: "retain"; scope: number }
      | { k: "read"; who: number; text: number }
      | { k: "byId"; who: number; n: number }
      | { k: "withhold"; n: number }
      | { k: "pause"; resume: boolean }
      | { k: "adopt"; n: number }
      | { k: "advance"; days: number }
      | { k: "offboard" };
    const nat = (max: number) => fc.integer({ min: 0, max });
    const op: fc.Arbitrary<Op> = fc.oneof(
      {
        weight: 6,
        arbitrary: fc.record({
          k: fc.constant("write" as const),
          who: nat(3),
          n: nat(11),
          scope: nat(2),
          cls: nat(1),
          text: nat(4),
          ttl: fc.boolean(),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          k: fc.constant("grant" as const),
          n: nat(11),
          to: nat(2),
          remove: fc.boolean(),
        }),
      },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("promote" as const), n: nat(11) }) },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("retain" as const), scope: nat(2) }) },
      {
        weight: 3,
        arbitrary: fc.record({
          k: fc.constant("read" as const),
          who: nat(READERS.length - 1),
          text: nat(4),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          k: fc.constant("byId" as const),
          who: nat(READERS.length - 1),
          n: nat(12),
        }),
      },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("withhold" as const), n: nat(11) }) },
      {
        weight: 1,
        arbitrary: fc.record({ k: fc.constant("pause" as const), resume: fc.boolean() }),
      },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("adopt" as const), n: nat(3) }) },
      {
        weight: 1,
        arbitrary: fc.record({
          k: fc.constant("advance" as const),
          days: fc.integer({ min: 1, max: 40 }),
        }),
      },
      { weight: 1, arbitrary: fc.constant({ k: "offboard" as const }) },
    );
    const writers = [DANA, AGENT, LEE, KIM];
    const scopes = [PERSON, ROLE, TEAM];
    const words = ["fact release", "alpha", "beta gamma", "release notes", "alpha"];
    await fc.assert(
      fc.asyncProperty(
        fc.array(op, { minLength: 1, maxLength: 24 }),
        fc.constantFrom<Mode>("redact", "shred"),
        async (ops, mode) => {
          const a = world(backend.migrated(), mode, false);
          const b = world(backend.migrated(), mode, true);
          let at = START;
          try {
            for (const [i, o] of ops.entries()) {
              const where = `op ${i} ${JSON.stringify(o)}`;
              const step = async (w: World): Promise<unknown> => {
                switch (o.k) {
                  case "write": {
                    const who = writers[o.who] as Actor;
                    const scope = scopes[o.scope] as string;
                    return w.plane.write(
                      who,
                      item(20 + o.n, {
                        scope,
                        owner: who.id,
                        class: o.cls === 0 ? "semantic" : "episodic",
                        content: `${words[o.text]} ${o.n % 4}`,
                        ttl: o.ttl ? 86_400 : null,
                        provenance: {
                          kind: who.source ?? "user",
                          ref: "doc/r",
                          hash: `sha256:${"3".repeat(64)}`,
                          actor: who.id,
                        },
                      }),
                      at,
                    );
                  }
                  case "grant": {
                    const g = grantTo([SAM.id, "person:s*", LEE.id][o.to] as string);
                    return w.plane.changeGrants(
                      DANA,
                      uuid(20 + o.n),
                      o.remove ? { remove: [g] } : { add: [g] },
                      at,
                    );
                  }
                  case "promote":
                    return w.plane.promote(HR, uuid(20 + o.n), TEAM, at, { review: true });
                  case "retain":
                    return w.plane.retain(HR, scopes[o.scope] as string, at);
                  case "read":
                    return w.plane.read(READERS[o.who] as Actor, { text: words[o.text], at });
                  case "byId":
                    return w.plane.readById(READERS[o.who] as Actor, uuid(20 + o.n), { at });
                  case "withhold":
                    return w.plane.withhold(DANA, { item_id: uuid(20 + o.n), until: LATER }, at);
                  case "pause":
                    return o.resume ? w.plane.resume(DANA, at) : w.plane.pause(DANA, at);
                  case "adopt":
                    await w.adapter.write(item(40 + o.n, { content: `stored ${o.n}` }));
                    return adoptStoreItems(w.deps, DANA, PERSON, at);
                  case "advance":
                    return null;
                  case "offboard":
                    return offboard(
                      w.deps,
                      HR,
                      { person: PERSON, roles: [{ scope: ROLE, successor: LEE.id }] },
                      at,
                    );
                }
              };
              if (o.k === "advance") at = addSeconds(at, o.days * 86_400) as string;
              const ra = await step(a).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
              const rb = await step(b).then(shown, (e: Error) => `threw ${e.name}: ${e.message}`);
              expect(ra, `${where}: result`).toBe(rb);
              expect(logOf(a.db), `${where}: log`).toEqual(logOf(b.db));
              checkIndexed(a, at, where);
            }
            const before = sideState(a.db);
            rebuild(a.db);
            expect(sideState(a.db), "a rebuild after the run").toEqual(before);
          } finally {
            a.db.close();
            b.db.close();
          }
        },
      ),
      { numRuns: backend.runs(20), seed: seedFor(`${RANDOM} ${backend.name}`) },
    );
  }, 600_000);

  test("a change committed while a read awaits the store's search is read again under the lock: the read decides as the unindexed one, which reads the projection whole", async () => {
    const at = hours(2);
    const cases: [string, Actor, (w: World) => Promise<unknown>][] = [
      [
        "a new item",
        DANA,
        (w) => w.plane.write(DANA, item(5, { content: "fact release new" }), at),
      ],
      [
        "a rewrite",
        DANA,
        (w) => w.plane.write(DANA, item(2, { version: 2, content: "now beta only" }), at),
      ],
      ["a retirement", DANA, (w) => w.plane.retain(DANA, PERSON, LATER)],
      ["a grant", SAM, (w) => w.plane.changeGrants(DANA, uuid(1), { add: [grantTo(SAM.id)] }, at)],
      // Review of card GV3, finding 1: Kim reaches the team; item 1 is
      // outside Kim's reach at the snapshot and granted to Kim during the
      // search. The read before the card judged it by the whole projection
      // it read first, where it held the content it holds now: no candidate.
      [
        "a grant to an item outside the snapshot",
        KIM,
        (w) => w.plane.changeGrants(DANA, uuid(1), { add: [grantTo(KIM.id)] }, at),
      ],
      // And one rewritten as it is granted: its content changed, so the
      // plane matches it over its content now.
      [
        "a rewrite granting an item outside the snapshot",
        KIM,
        (w) =>
          w.plane.write(
            DANA,
            item(2, { version: 2, content: "fact release rewritten", grants: [grantTo(KIM.id)] }),
            at,
          ),
      ],
      [
        "a grant removed",
        SUE,
        (w) => w.plane.changeGrants(DANA, uuid(3), { remove: [grantTo("person:s*")] }, at),
      ],
      ["a withhold", HR, (w) => w.plane.withhold(DANA, { item_id: uuid(1), until: LATER }, at)],
      [
        "an erasure",
        HR,
        (w) =>
          offboard(w.deps, HR, { person: PERSON, roles: [{ scope: ROLE, successor: LEE.id }] }, at),
      ],
    ];
    for (const [what, reader, change] of cases) {
      const pair = [
        world(backend.migrated(), "redact", false),
        world(backend.migrated(), "redact", true),
      ];
      for (const w of pair) {
        await w.plane.write(DANA, item(1), hours(1));
        await w.plane.write(DANA, item(2), hours(1));
        await w.plane.write(DANA, item(3, { grants: [grantTo("person:s*")], ttl: 60 }), hours(1));
        await w.plane.write(DANA, item(7, { scope: ROLE }), hours(1));
        w.duringSearch = () => change(w);
      }
      const [a, b] = pair as [World, World];
      const ra = shown(await a.plane.read(reader, { text: "fact release", at }));
      const rb = shown(await b.plane.read(reader, { text: "fact release", at }));
      expect(a.duringSearch, `${what}: the change ran during the search`).toBeUndefined();
      expect(ra, `${what}: the read`).toBe(rb);
      expect(logOf(a.db), `${what}: the log`).toEqual(logOf(b.db));
      checkIndexed(a, at, what);
      a.db.close();
      b.db.close();
    }
  }, 300_000);

  test("a log of the previous version opens, is filled from its bodies, and decides as before", async () => {
    // The previous version's log: what the plane wrote before migration 14,
    // the events and the item projection's own columns, on a log migrated to 13.
    const a = world(backend.migrated(), "redact", false);
    for (const n of [1, 2, 3, 4]) await a.plane.write(DANA, item(n), hours(n));
    await a.plane.changeGrants(
      DANA,
      uuid(2),
      { add: [grantTo(SAM.id), grantTo("person:s*")] },
      hours(5),
    );
    await a.plane.read(DANA, { text: "fact", at: hours(6) });
    await a.plane.read(SAM, { at: hours(6) });
    await a.plane.retain(DANA, PERSON, hours(7));
    const old = backend.open();
    migrate(
      old,
      MIGRATIONS.filter((m) => m.id < 14),
    );
    const copy = (sql: string, rows: Record<string, unknown>[]) => {
      const s = old.prepare(sql);
      for (const r of rows) s.run(...(Object.values(r) as (string | number | null)[]));
    };
    copy(
      "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      a.db
        .prepare(
          "SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events ORDER BY seq",
        )
        .all(),
    );
    copy(
      "INSERT INTO items (id, status, body, store_adapter, store_key, seq) VALUES (?, ?, ?, ?, ?, ?)",
      a.db
        .prepare("SELECT id, status, body, store_adapter, store_key, seq FROM items ORDER BY id")
        .all(),
    );
    copy(
      "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)",
      a.db
        .prepare("SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank")
        .all(),
    );
    copy(
      "INSERT INTO digest_keys (pos, id, key, kek, alg, wrapped) VALUES (?, ?, ?, ?, ?, ?)",
      a.db.prepare("SELECT pos, id, key, kek, alg, wrapped FROM digest_keys ORDER BY pos").all(),
    );
    // Migration 14 and every later one (card GV4 added 15, the reach epoch;
    // card GV5 16, the text index; card GV9 17, the label's columns).
    expect(migrate(old)).toEqual(SINCE_14);
    expect(sideState(old)).toEqual(sideState(a.db));
    expect(sideState(old)).toEqual(expectedSideState(old, a.key));
    // And it decides as before: the same calls on both append the same events.
    let n = 0;
    const deps = { ...a.deps, db: old, newId: () => uuid(700_000 + ++n) };
    let m = 0;
    const planeA = createPlane({ ...a.deps, newId: () => uuid(700_000 + ++m) });
    const planeOld = createPlane(deps);
    for (const reader of READERS) {
      const at = hours(8);
      expect(shown(await planeOld.read(reader, { text: "fact", at }))).toBe(
        shown(await planeA.read(reader, { text: "fact", at })),
      );
      expect(shown(await planeOld.readById(reader, uuid(2), { at }))).toBe(
        shown(await planeA.readById(reader, uuid(2), { at })),
      );
    }
    expect(shown(await planeOld.write(DANA, item(5), hours(9)))).toBe(
      shown(await planeA.write(DANA, item(5), hours(9))),
    );
    expect(logOf(old)).toEqual(logOf(a.db));
    old.close();
    a.db.close();
  }, 300_000);

  test("migration 14 fills the columns and counts of 10,000 items from their bodies, a batch at a time", () => {
    const db = backend.open();
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id < 14),
    );
    const N = 10_000;
    const insertItem = db.prepare("INSERT INTO items (id, status, body, seq) VALUES (?, ?, ?, ?)");
    const insertEvent = db.prepare(
      "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    db.transaction(() => {
      for (let i = 0; i < N; i++) {
        const it = item(i, {
          scope: `team:t${i % 7}`,
          owner: `person:p${i % 13}`,
          class: i % 3 === 0 ? "episodic" : "semantic",
          status: i % 10 === 0 ? "retired" : "active",
          ttl: i % 5 === 0 ? 3600 : null,
          grants: i % 4 === 0 ? [grantTo(`person:g${i % 3}`)] : [],
        });
        const ts = `2026-10-01T00:00:${String(i % 60).padStart(2, "0")}Z`;
        const body = {
          id: uuid(1_000_000 + i),
          ts,
          op: "write",
          item_id: it.id,
          actor: it.owner,
          scope_from: null,
          scope_to: it.scope,
          decision: "allow",
          reason: "fixture",
          policy_id: "p/write",
          item: it,
          seq: i,
          schema_version: 1,
        };
        insertEvent.run(
          i,
          body.id,
          "write",
          it.id,
          it.owner,
          null,
          it.scope,
          "allow",
          JSON.stringify(body),
        );
        insertItem.run(it.id, it.status, JSON.stringify(it), i);
      }
      const read = {
        id: uuid(2_000_000),
        ts: "2026-10-02T00:00:00Z",
        op: "read",
        item_id: null,
        actor: "person:p1",
        scope_from: null,
        scope_to: null,
        decision: "allow",
        reason: "fixture",
        policy_id: "p/read",
        item_ids: [uuid(1), uuid(2), uuid(1)],
        seq: N,
        schema_version: 1,
      };
      insertEvent.run(
        N,
        read.id,
        "read",
        null,
        read.actor,
        null,
        null,
        "allow",
        JSON.stringify(read),
      );
    });
    // The migration reads no more than a batch of rows at a time.
    let widest = 0;
    const watched: Db = {
      dialect: db.dialect,
      exec: (sql) => db.exec(sql),
      transaction: (fn) => db.transaction(fn),
      close: () => db.close(),
      prepare(sql): Statement {
        const s = db.prepare(sql);
        return {
          run: (...p) => s.run(...p),
          get: (...p) => s.get(...p),
          all: (...p) => {
            const rows = s.all(...p);
            widest = Math.max(widest, rows.length);
            return rows;
          },
        };
      },
    };
    expect(migrate(watched)).toEqual(SINCE_14);
    expect(widest).toBeLessThanOrEqual(500);
    expect(sideState(db)).toEqual(expectedSideState(db, null));
    expect(sideState(db).reads).toEqual([
      { item_id: uuid(1), n: 2 },
      { item_id: uuid(2), n: 1 },
    ]);
    expect(sideState(db).head?.items).toBe(N);
    db.close();
  }, 300_000);
});

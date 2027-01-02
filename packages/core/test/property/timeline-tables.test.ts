// Card GV59d4 (ADR 0080): a page of the events an actor may see, and their
// counts, read from the timeline's tables, say what the whole log says. Over
// generated logs (helpers/whole-log.ts's acts, and here also labels a clearance
// stops, refused acts on hidden items, moves into a scope others do not read,
// membership changes, rollups, rebuilds, an older writer's appends, tables
// emptied and filled again in batches that stop half way) and every actor of
// them, on SQLite and embedded Postgres, each answer is compared with
// visibleEvents over allEvents, and the counts with a recount of it.
//
// And what they cost, counted: an answer's statements and rows do not grow with
// other scopes' events, and are equal on a pair of logs of which one holds items
// kept from the asker (the method of GV59d1's hidden-work.test.ts); and a write
// takes no more round trips on Postgres than one that left the tables alone.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { countingDb } from "../../bench/count.ts";
import { type Actor, InvalidCallError } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { allEvents, appendEvent, currentItems, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { viewAt } from "../../src/plane/findings.ts";
import {
  parseGovernanceRecord,
  policyHistory,
  recordMembershipsNow,
} from "../../src/plane/governance.ts";
import { offboard } from "../../src/plane/offboard.ts";
import {
  countShown,
  guardTallies,
  type TimelineQuery,
  timeline,
} from "../../src/plane/timeline.ts";
import {
  catchUpEveryActor,
  catchUpTimeline,
  clearTimeline,
  fillTimeline,
  timelineGap,
} from "../../src/plane/timeline-table.ts";
import { tallyGuards } from "../../src/plane/withheld-counts.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { visibleEvents } from "../../src/visible.ts";
import { backendDb, forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { namedBefore, writtenBefore } from "../helpers/older-log.ts";
import {
  arbOp,
  at,
  DANA,
  EVE,
  N,
  type Op,
  POLICY,
  planeOn,
  READERS,
  run,
  SAM,
  SCOPES,
  ZED,
} from "../helpers/whole-log.ts";
import { id, item } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_TIMELINE_RUNS ?? 60);
/** A log's answers are asked for some forty ways by every actor. */
const SLOW = 180_000;
const ACTORS = [...new Map(READERS.map((a) => [a.id, a])).values()];

type TimelineAsk = TimelineQuery & { counts?: boolean };

type More =
  | { op: "label"; n: number; scope: string; stopped: boolean }
  | { op: "act"; by: Actor; n: number; what: "write" | "promote" | "grant"; to: string }
  | { op: "changed"; subject: string; by: string }
  | { op: "roll" }
  | { op: "rebuild" }
  | { op: "older"; act: Op }
  | { op: "empty"; batch: number; stop: number }
  | { op: "asked"; by: Actor };

const index = fc.integer({ min: 1, max: N });
const anyScope = fc.constantFrom(...SCOPES, "team:z");
const arbMore: fc.Arbitrary<More> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("label" as const),
      n: index,
      scope: anyScope,
      stopped: fc.boolean(),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("act" as const),
      by: fc.constantFrom(...ACTORS),
      n: index,
      what: fc.constantFrom("write" as const, "promote" as const, "grant" as const),
      to: anyScope,
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("changed" as const),
      subject: fc.constantFrom(DANA.id, SAM.id),
      by: fc.constantFrom(DANA.id, SAM.id, "process:engram"),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("roll" as const) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("rebuild" as const) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("older" as const), act: arbOp }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("empty" as const),
      batch: fc.integer({ min: 1, max: 4 }),
      stop: fc.integer({ min: 0, max: 4 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ op: fc.constant("asked" as const), by: fc.constantFrom(...ACTORS) }),
  },
);
const isMore = (o: Op | More): o is More =>
  ["label", "act", "changed", "roll", "rebuild", "older", "empty", "asked"].includes(o.op);
const arbLog = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: arbOp as fc.Arbitrary<Op | More> },
    { weight: 2, arbitrary: arbMore as fc.Arbitrary<Op | More> },
  ),
  { minLength: 8, maxLength: 45 },
);

/** Runs a log of both kinds of act, one minute apart; the time after it. */
async function grow(
  deps: PlaneDeps,
  plane: ReturnType<typeof createPlane>,
  ops: readonly (Op | More)[],
) {
  const { db } = deps;
  let clock = 0;
  let left = false;
  let configured = 0;
  const base = async (o: Op) => {
    if (o.op === "leave" && left) return;
    if (o.op === "withhold" && left) return;
    if (o.op === "leave") left = currentItems(db).some((i) => i.scope === DANA.id);
    await run(deps, plane, [o], clock);
  };
  for (const o of ops) {
    clock++;
    const now = at(clock);
    if (!isMore(o)) {
      await base(o);
      continue;
    }
    const held = "n" in o ? currentItems(db).find((i) => i.id === id(o.n)) : undefined;
    if (o.op === "label")
      await plane.write(
        o.scope === "team:z" ? ZED : DANA,
        item(o.n, {
          scope: o.scope,
          owner: o.scope === "team:z" ? ZED.id : DANA.id,
          content: "words labelled",
          version: (held?.version ?? 0) + 1,
          schema_version: 2,
          category: "general",
          sensitivity: o.stopped ? "sensitive" : "normal",
        } as Partial<MemoryItem>),
        now,
      );
    else if (o.op === "act" && o.what === "write")
      await plane.write(
        o.by,
        item(o.n, {
          scope: o.to,
          owner: o.by.id,
          content: "words of another",
          version: (held?.version ?? 0) + 1,
        }),
        now,
      );
    else if (o.op === "act" && o.what === "promote")
      await plane.promote(o.by, id(o.n), o.to, now, { review: true }).catch(() => undefined);
    else if (o.op === "act")
      await plane
        .changeGrants(
          o.by,
          id(o.n),
          { add: [{ to: EVE.id, class: "semantic", mode: "read", expires: at(90_000) }] },
          now,
        )
        .catch(() => undefined);
    else if (o.op === "changed")
      recordMembershipsNow(db, {
        configured: new Map([
          [
            o.subject,
            [{ level: "person", memberships: [`team:n${++configured}`], source: "user" }],
          ],
        ]),
        recorder: o.by,
        policy: POLICY,
        files: ["key file"],
        at: now,
        newId: deps.newId,
      } as never);
    else if (o.op === "roll")
      rollupReads(db, {
        at: now,
        signer: fixedSigner(),
        verify: ed25519Check,
        write: () => undefined,
      });
    else if (o.op === "rebuild") rebuild(db);
    else if (o.op === "older") {
      // A writer that does not know the tables leaves the mark where it was.
      const mark = markOf(db);
      setMark(db, "");
      await base(o.act);
      // On an empty log there is no mark to leave: its first event begins the tables.
      if (mark !== undefined) setMark(db, mark);
    } else if (o.op === "empty") {
      clearTimeline(db);
      let left_ = o.stop;
      catchUpTimeline(db, { batch: o.batch, between: () => left_-- > 0 });
      left_ = o.stop;
      catchUpEveryActor(db, { batch: o.batch, between: () => left_-- > 0 });
    } else if (o.op === "asked") timeline(deps, o.by, now, { counts: true, limit: 1 });
  }
  return at(clock + 1);
}

/** The event the tables say they hold, on the head row; undefined for a log with none. */
const markOf = (db: Db): string | undefined => {
  const row = db.prepare("SELECT timeline FROM projection_head WHERE k = 0").get();
  return row === undefined ? undefined : String(row.timeline);
};
const setMark = (db: Db, id_: string) =>
  db.prepare("UPDATE projection_head SET timeline = ? WHERE k = 0").run(id_);

/** `db`, with some of what it does done otherwise. */
const altered = (db: Db, by: Partial<Record<keyof Db, unknown>>): Db =>
  new Proxy(db, {
    get: (on, name) => {
      if (Object.hasOwn(by, name)) return by[name as keyof Db];
      const value = Reflect.get(on, name) as unknown;
      return typeof value === "function" ? value.bind(on) : value;
    },
  });

/** The log through a handle that does not fill what it finds behind, noting the statements asked of it. */
const asking = (db: Db, asked: string[]): Db =>
  altered(db, {
    prepare: (sql: string) => {
      asked.push(sql);
      return db.prepare(sql);
    },
    transaction: () => {
      throw new Error("this handle may not write");
    },
  });

/**
 * The log through the statements of an Engram older than the tables, which a
 * process open since before the migration still runs: it knows none of them,
 * nor the head row's column.
 */
const olderHandle = (db: Db): Db =>
  altered(db, {
    prepare: (sql: string) => {
      if (/INSERT INTO timeline_/.test(sql)) return { run: () => ({ changes: 0 }) };
      if (!/INSERT INTO projection_head/.test(sql)) return db.prepare(sql);
      const old = sql
        .replace(", timeline)", ")")
        .replace(", ?)", ")")
        .replace(", timeline = excluded.timeline", "");
      expect(old).not.toContain("timeline");
      const put = db.prepare(old);
      return { run: (...cells: never[]) => put.run(...cells.slice(0, -1)) };
    },
  });

/** What policyHistory says of a log, from every event of it. */
function historyOf(events: readonly MemoryEvent[], viewer: Actor) {
  return expect.objectContaining({
    changes: events.flatMap((e) => {
      const change = /^engram\/(policy|membership)\/change$/.test(e.policy_id)
        ? parseGovernanceRecord(e.reason)
        : null;
      return change?.kind === "membership" && change.subject === viewer.id
        ? [expect.objectContaining({ seq: e.seq, change })]
        : [];
    }),
  });
}

/** The page a query names of a whole timeline, by the rules in words. */
function sliced(all: readonly MemoryEvent[], q: TimelineQuery): MemoryEvent[] {
  const f = q.filter ?? {};
  const seqOf = (i: string) => (all.find((e) => e.id === i) as MemoryEvent).seq;
  const kept = all.filter(
    (e) =>
      e.seq > Math.max(q.after ?? -1, q.after_id === undefined ? -1 : seqOf(q.after_id)) &&
      e.seq < Math.min(q.before ?? 1e9, q.before_id === undefined ? 1e9 : seqOf(q.before_id)) &&
      (f.scope === undefined || [e.scope_from, e.scope_to].includes(f.scope)) &&
      (f.op === undefined || e.op === f.op) &&
      (f.actor === undefined || e.actor === f.actor) &&
      (f.item_id === undefined || e.item_id === f.item_id) &&
      (f.decisions === undefined || f.decisions.includes(e.decision)) &&
      (q.event_ids === undefined || q.event_ids.includes(e.id)) &&
      (q.seqs === undefined || q.seqs.includes(e.seq)),
  );
  if (q.order === "newest") kept.reverse();
  return kept;
}

forEachBackend((backend) => {
  /** A log that keeps its chain, so it can be rolled up. */
  function fresh(first?: number) {
    const db = backend.migrated();
    keepChain(db, seededKeeper(1));
    return { db, ...planeOn(db, first) };
  }

  describe("the timeline's tables", () => {
    const name = "every page and every count is the whole log's";
    test(
      name,
      async () => {
        const seen = { moved: 0, dropped: 0, changes: 0, guards: 0, denied: 0, stubs: 0, own: 0 };
        await fc.assert(
          fc.asyncProperty(arbLog, fc.nat(), async (ops, pick) => {
            const { db, deps, plane } = fresh();
            const now = await grow(deps, plane, ops);
            const events = allEvents(db);
            const view = viewAt(db, POLICY, now);
            for (const [k, actor] of ACTORS.entries()) {
              const all = visibleEvents(actor, events, view);
              const page = timeline(deps, actor, now, { counts: true });
              expect(page.entries.map((e) => e.shown)).toEqual(all);
              expect(page.more).toBe(false);
              for (const e of page.entries)
                expect(e.stored.reason).toBe(events[e.stored.seq]?.reason);
              expect(page.counts, actor.id).toEqual(countShown(all));
              expect(page.counts?.total).toBe(all.length);
              const some = all[pick % Math.max(1, all.length)];
              const other = all[(pick + 7 * k) % Math.max(1, all.length)];
              const queries: TimelineQuery[] = [
                { order: "newest" },
                { filter: { decisions: ["deny", "ask"] } },
                { filter: { decisions: ["deny", "allow"], op: "write" }, order: "newest" },
                ...[...SCOPES, "team:z"].map((scope) => ({ filter: { scope } })),
                ...ACTORS.map((a) => ({ filter: { actor: a.id } })),
                ...["read", "write", "update", "lint"].map((op) => ({ filter: { op } })),
                ...Array.from({ length: N }, (_, n) => ({ filter: { item_id: id(n + 1) } })),
                { event_ids: events.filter((e) => (e.seq + pick) % 3 === 0).map((e) => e.id) },
                { seqs: events.map((e) => e.seq).filter((s) => (s + pick) % 4 === 0) },
                ...(some === undefined || other === undefined
                  ? []
                  : [
                      { after: some.seq, order: "newest" as const },
                      { before: some.seq, filter: { op: other.op } },
                      { after_id: some.id },
                      { before_id: some.id, order: "newest" as const },
                      { after: some.seq, before_id: other.id, filter: { actor: other.actor } },
                    ]),
              ];
              for (const [i, q] of queries.entries()) {
                const whole = sliced(all, q);
                const limit = [1, 3, 50][(i + pick) % 3] as number;
                const got = timeline(deps, actor, now, { ...q, limit });
                expect(
                  got.entries.map((e) => e.shown),
                  JSON.stringify(q),
                ).toEqual(whole.slice(0, limit));
                expect(got.more).toBe(whole.length > limit);
              }
              // An id it may not see is refused as one the log never held.
              const shown = new Set(all.map((e) => e.id));
              const hidden = events.find((e) => !shown.has(e.id));
              for (const unseen of [hidden?.id ?? id(999_999), id(999_999)])
                expect(() => timeline(deps, actor, now, { after_id: unseen, limit: 1 })).toThrow(
                  `after_id ${JSON.stringify(unseen)} is not an event you may see`,
                );
              seen.moved += all.filter((e) => e.policy_id === "engram/timeline/moved-out").length;
              seen.denied += all.filter((e) => e.decision === "deny").length;
              seen.changes += all.filter((e) => e.policy_id === "engram/membership/change").length;
              seen.own += all.filter((e) => e.scope_from === null && e.scope_to === null).length;
              const unheld = visibleEvents(actor, events, { ...view, withheld: () => false });
              seen.dropped += unheld.length - all.length;
            }
            expect(guardTallies(db)).toEqual(tallyGuards(events));
            for (const g of tallyGuards(events).values()) seen.guards += g.guards;
            seen.stubs += events.filter(
              (e) => e.op === "read" && e.reason.includes("rolled"),
            ).length;
            // What the tables hold is what a rebuild of them holds.
            const tables = () =>
              ["timeline_lanes", "timeline_apart", "timeline_totals"].map((t) =>
                db
                  .prepare(`SELECT * FROM ${t}`)
                  .all()
                  .map((r) => JSON.stringify(r))
                  .sort(),
              );
            catchUpEveryActor(db);
            const kept = tables();
            // A total that came to nothing names nobody.
            expect(kept[2]?.filter((r) => Number(JSON.parse(r).n) === 0)).toEqual([]);
            rebuild(db);
            expect(timelineGap(db).ready).toBe(events.length === 0);
            fillTimeline(db);
            catchUpEveryActor(db);
            expect(tables()).toEqual(kept);
            db.close();
          }),
          { numRuns: backend.runs(RUNS), seed: seedFor(name) },
        );
        if (backend.name === "sqlite")
          for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
      },
      SLOW,
    );
  });

  describe("while the tables of an older log are being filled", () => {
    /** The log through a handle whose process ends before a batch is committed. */
    const dying = (db: Db): Db =>
      altered(db, {
        transaction: (fn: () => unknown) =>
          db.transaction(() => {
            fn();
            throw new Error("ended here");
          }),
      });

    /** What a log may have had done to it by hand, or by an Engram older than the tables. */
    type Damage =
      | { was: "edited"; at: number; into: string }
      | { was: "gap"; at: number; by: number }
      | { was: "beheaded"; by: number }
      | { was: "remade" }
      | { was: "rolled" }
      | { was: "left" };
    const place = fc.nat({ max: 60 });
    const arbDamage: fc.Arbitrary<Damage> = fc.oneof(
      fc.record({
        was: fc.constant("edited" as const),
        at: place,
        into: fc.constantFrom("null", "{}", "[]", "7", "no JSON", '{"op":"write"}', "scope"),
      }),
      fc.record({
        was: fc.constant("gap" as const),
        at: place,
        by: fc.constantFrom(1, 11, 30_000),
      }),
      fc.record({ was: fc.constant("beheaded" as const), by: fc.integer({ min: 1, max: 6 }) }),
      fc.record({ was: fc.constant("remade" as const) }),
      fc.record({ was: fc.constant("rolled" as const) }),
      fc.record({ was: fc.constant("left" as const) }),
    );
    /** Every answer of the log in one, or what refused it: an event that is none may fail the whole log's answer. */
    const orRefused = <T>(answer: () => T): T | "refused" => {
      try {
        return answer();
      } catch {
        return "refused";
      }
    };
    const damaged = "every total is the whole log's after each thing done to the log";
    test(
      damaged,
      async () => {
        const seen: Record<string, number> = {};
        let answered = 0;
        await fc.assert(
          fc.asyncProperty(
            arbLog,
            fc.array(arbDamage, { minLength: 1, maxLength: 5 }),
            fc.integer({ min: 1, max: 9 }),
            async (ops, damages, batch) => {
              const { db, deps, plane } = fresh();
              const now = await grow(deps, plane, ops);
              let edited = false;
              const same = (what: string, on: Db) => {
                for (const actor of ACTORS) {
                  const all = orRefused(() =>
                    visibleEvents(actor, allEvents(db), viewAt(db, POLICY, now)),
                  );
                  const told = orRefused(() =>
                    timeline({ db: on, policy: POLICY }, actor, now, { counts: true }),
                  );
                  if (all === "refused" || told === "refused") {
                    expect([what, told === "refused", edited]).toEqual([what, true, true]);
                    continue;
                  }
                  expect(
                    told.entries.map((x) => x.shown),
                    `${what}, ${actor.id}`,
                  ).toEqual(all);
                  expect(told.counts, `${what}, ${actor.id}`).toEqual(countShown(all));
                  answered++;
                }
                const tallies = orRefused(() => tallyGuards(allEvents(db)));
                if (tallies !== "refused") expect(guardTallies(on), what).toEqual(tallies);
              };
              for (const d of damages) {
                const seqs = db
                  .prepare("SELECT seq FROM events ORDER BY seq")
                  .all()
                  .map((r) => Number(r.seq));
                // The rows that name an event by its key, which these acts by hand move or take away.
                if (d.was === "gap" || d.was === "beheaded")
                  db.exec("DELETE FROM explanations; DELETE FROM event_attestations");
                const at_ = "at" in d ? (seqs[d.at % seqs.length] as number) : 0;
                // An edit is what a log written before the tables may hold: they are filled from it.
                if (d.was === "edited") {
                  edited = true;
                  const sql =
                    d.into === "scope"
                      ? // Its body says another scope than its row does.
                        `UPDATE events SET body = replace(body, '"scope_to":"team:x"', '"scope_to":"team:z"') WHERE seq = ?`
                      : `UPDATE events SET body = '${d.into}' WHERE seq = ?`;
                  db.prepare(sql).run(at_);
                  clearTimeline(db);
                } else if (d.was === "gap") {
                  // Events written further on, as after a restore that lost a run of them.
                  db.prepare("UPDATE events SET seq = -seq WHERE seq > ?").run(at_);
                  db.prepare("UPDATE events SET seq = -seq + ? WHERE seq < 0").run(d.by);
                  for (const r of db.prepare("SELECT seq, body FROM events WHERE seq > ?").all(at_))
                    if (String(r.body).startsWith('{"'))
                      db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
                        JSON.stringify({ ...JSON.parse(String(r.body)), seq: Number(r.seq) }),
                        Number(r.seq),
                      );
                  db.prepare(
                    "UPDATE projection_head SET seq = (SELECT max(seq) FROM events)",
                  ).run();
                  clearTimeline(db);
                } else if (d.was === "beheaded") {
                  if (seqs.length <= d.by + 1) continue;
                  db.prepare("DELETE FROM events WHERE seq < ?").run(seqs[d.by] as number);
                  clearTimeline(db);
                } else if (d.was === "remade") setMark(db, "");
                else if (d.was === "rolled") {
                  if (edited) continue;
                  try {
                    rollupReads(db, {
                      ...{ at: now, signer: fixedSigner(), verify: ed25519Check },
                      write: () => undefined,
                    });
                  } catch {
                    // a log with events missing is not cut
                    continue;
                  }
                } else {
                  if (edited || !currentItems(db).some((i) => i.scope === DANA.id)) continue;
                  try {
                    await offboard(deps, DANA, { person: DANA.id, roles: [] }, now);
                  } catch {
                    continue;
                  }
                }
                seen[d.was] = (seen[d.was] ?? 0) + 1;
                same(`${d.was}, before a fill`, asking(db, []));
                // Each fill ends, and an answer after it is the same.
                const ready = fillTimeline(db, { batch });
                const gap = timelineGap(db);
                expect(ready || gap.unsure, JSON.stringify(gap)).toBe(true);
                expect(gap.ready).toBe(!gap.unsure);
                expect(
                  db.prepare("SELECT count(*) AS n FROM timeline_totals WHERE n = 0").get(),
                ).toEqual({ n: 0 });
                same(`${d.was}, after a fill`, asking(db, []));
              }
              db.close();
            },
          ),
          { numRuns: backend.runs(RUNS), seed: seedFor(damaged) },
        );
        expect(answered).toBeGreaterThan(0);
        if (backend.name === "sqlite")
          for (const was of ["edited", "gap", "beheaded", "remade", "rolled", "left"])
            expect(seen[was], was).toBeGreaterThan(0);
      },
      SLOW,
    );

    test("an event whose body says another scope, or another maker, than its row is found by none of its tables", async () => {
      // A page is found by the row's columns and counted by what the body says: each answer must stay the whole log's.
      for (const [from, into] of [
        ['"scope_to":"team:x"', '"scope_to":"team:z"'],
        [`"actor":"${DANA.id}"`, `"actor":"${SAM.id}"`],
        ['"op":"read"', '"op":"lint"'],
        ['"decision":"allow"', '"decision":"deny"'],
      ] as const) {
        const { db, deps, plane } = fresh();
        for (const n of [1, 2, 3])
          await plane.write(DANA, item(n, { scope: "team:x", owner: DANA.id }), at(n));
        await plane.read(DANA, { at: at(4) });
        expect(timelineGap(db).ready).toBe(true);
        const edited = db
          .prepare("SELECT seq, body FROM events ORDER BY seq")
          .all()
          .filter((r) => String(r.body).includes(from))[from.includes("read") ? 0 : 1] as never as {
          seq: number;
          body: string;
        };
        db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
          edited.body.replace(from, into),
          edited.seq,
        );
        clearTimeline(db);
        expect(fillTimeline(db), into).toBe(false);
        expect(timelineGap(db), into).toMatchObject({ unsure: true, ready: false });
        for (const actor of ACTORS) {
          const all = visibleEvents(actor, allEvents(db), viewAt(db, POLICY, at(60)));
          const told = timeline(deps, actor, at(60), { counts: true });
          expect(
            told.entries.map((e) => e.shown),
            `${into}, ${actor.id}`,
          ).toEqual(all);
          expect(told.counts, `${into}, ${actor.id}`).toEqual(countShown(all));
        }
        db.close();
      }
    });

    const name = "every answer is the same before, during and after, whatever stops it";
    test(
      name,
      async () => {
        const seen = { during: 0, erased: 0, ready: 0, cut: 0 };
        await fc.assert(
          fc.asyncProperty(
            arbLog,
            fc.integer({ min: 1, max: 9 }),
            fc.nat({ max: 12 }),
            // How far the injected timer moves at each look: not at all, a little, or past any time given.
            fc.array(fc.constantFrom(0, 1, 6, 40, 500), { minLength: 1, maxLength: 6 }),
            async (ops, batch, leaves, jumps) => {
              const { db, deps, plane } = fresh();
              let now = await grow(deps, plane, ops);
              clearTimeline(db);
              let looks = 0;
              let time = 0;
              const timer = () => {
                time += jumps[looks++ % jumps.length] as number;
                return time;
              };
              const same = () => {
                const { ready } = timelineGap(db);
                const events = allEvents(db);
                const view = viewAt(db, POLICY, now);
                const asked: string[] = [];
                const on = { db: asking(db, asked), policy: POLICY };
                for (const actor of ACTORS) {
                  const all = visibleEvents(actor, events, view);
                  const told = timeline(on, actor, now, { counts: true });
                  expect(told.entries.map((e) => e.shown)).toEqual(all);
                  expect(told.counts).toEqual(countShown(all));
                  const page = timeline(on, actor, now, { limit: 2, order: "newest" });
                  expect(page.entries.map((e) => e.shown)).toEqual(all.slice(-2).reverse());
                  expect(policyHistory(on.db, actor)).toEqual(historyOf(events, actor));
                }
                expect(guardTallies(on.db)).toEqual(tallyGuards(events));
                // Until they are ready no answer reads them, so none is made of both.
                const read = asked.filter((s) => /timeline_(lanes|apart|totals)/.test(s));
                if (!ready) expect(read).toEqual([]);
                else expect(read.length).toBeGreaterThan(0);
                if (!ready) seen.during++;
              };
              for (let k = 0; !timelineGap(db).ready && k < 200; k++) {
                same();
                const before = timelineGap(db);
                expect(() => fillTimeline(dying(db), { batch })).toThrow("ended here");
                expect(timelineGap(db)).toEqual(before);
                // One that began with the log's first event would be ready already.
                if (k % 2 === 0) fillTimeline(db, { batch, within: 0 });
                else {
                  // An asking that may fill them, for as long as the timer says it may.
                  const asker = ACTORS[k % ACTORS.length] as Actor;
                  const all = visibleEvents(asker, allEvents(db), viewAt(db, POLICY, now));
                  const told = timeline({ db, policy: POLICY, timer }, asker, now, {
                    counts: true,
                  });
                  expect(told.entries.map((e) => e.shown)).toEqual(all);
                  expect(told.counts).toEqual(countShown(all));
                  if (!timelineGap(db).ready) seen.cut++;
                }
                if (k === leaves && currentItems(db).some((i) => i.scope === DANA.id)) {
                  await run(deps, plane, [{ op: "leave" }], 60_000);
                  now = at(60_010);
                  seen.erased++;
                }
              }
              expect(timelineGap(db).ready).toBe(true);
              seen.ready++;
              same();
              db.close();
            },
          ),
          { numRuns: backend.runs(Math.ceil(RUNS / 3)), seed: seedFor(name) },
        );
        if (backend.name === "sqlite")
          for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
      },
      SLOW,
    );
  });

  /** An answer's counted work, and what it said without the seqs, which others' events move. */
  function costOf(log: Db, actor: Actor, now: string, queries: readonly TimelineAsk[]) {
    const counter = countingDb(log);
    return queries.map((q) => {
      counter.reset();
      const { entries, more, counts } = timeline({ db: counter.db, policy: POLICY }, actor, now, q);
      const { statements, rows } = counter.counts();
      const said = entries.map(({ shown: { seq: _, ...e } }) => e);
      return { q: JSON.stringify(q), said, more, counts, statements, rows };
    });
  }
  const ASKS: TimelineAsk[] = [
    { limit: 5 },
    { limit: 5, order: "newest" },
    { limit: 1, counts: true },
    { limit: 50, filter: { scope: "team:x" } },
    { limit: 50, filter: { scope: "team:nobody" } },
    { limit: 50, filter: { op: "write" }, order: "newest" },
    { limit: 50, filter: { op: "evict" } },
    { limit: 50, filter: { actor: DANA.id } },
    { limit: 50, filter: { decisions: ["deny", "ask"] } },
    { limit: 50, filter: { item_id: id(1) } },
    // Ids the log holds for others, on one log of a pair, and never held on the other.
    ...[50, 51, 52, 53, 54].map((n) => ({ limit: 50, filter: { item_id: id(n) } })),
  ];

  describe("what one answer reads", () => {
    const write = async (
      plane: ReturnType<typeof createPlane>,
      by: Actor,
      n: number,
      over: Omit<Partial<MemoryItem>, "class">,
      minute: number,
      decision = "allow",
    ) => {
      const w = await plane.write(
        by,
        item(n, { owner: by.id, ...over } as Partial<MemoryItem>),
        at(minute),
      );
      expect(w.event.decision, w.event.reason).toBe(decision);
      return w.event.id;
    };
    /** What both logs of a pair hold. */
    async function shared() {
      const log = fresh();
      const { plane } = log;
      expect(timelineGap(log.db).ready).toBe(true);
      await write(plane, DANA, 1, { scope: "team:x", content: "one" }, 1);
      // A log that began with the tables is answered from them, with nothing to fill first.
      expect(timelineGap(log.db)).toMatchObject({ scoped: 0, ready: true });
      await write(plane, DANA, 2, { scope: "team:x", content: "two" }, 2);
      await write(plane, DANA, 3, { scope: "person:dana", content: "three" }, 3);
      await write(plane, DANA, 2, { scope: "team:y", content: "two, moved", version: 2 }, 4);
      await write(plane, SAM, 4, { scope: "team:y", content: "refused" }, 5, "deny");
      await plane.read(SAM, { at: at(6) });
      await plane.guard(SAM, { question: "one", at: at(7) });
      return log;
    }

    test("does not grow with the events of scopes its asker does not read", async () => {
      const works = [];
      for (const rounds of [2, 60]) {
        const { db, plane } = await shared();
        for (let k = 0; k < rounds; k++) {
          await write(
            plane,
            ZED,
            1000 + k,
            { scope: "team:z", content: `elsewhere ${k}` },
            100 + k,
          );
          await plane.read(ZED, { at: at(100 + k) });
        }
        works.push(costOf(db, SAM, at(400), ASKS));
      }
      expect(works[1]).toEqual(works[0]);
    });

    test("nor with how many of its own have been counted", async () => {
      const works = [];
      for (const rounds of [30, 90]) {
        const { db, plane, deps } = await shared();
        for (let k = 0; k < rounds; k++) await plane.read(SAM, { at: at(100) });
        catchUpEveryActor(db);
        const [page, counts] = costOf(db, SAM, at(1400), [
          { limit: 5 },
          { limit: 1, counts: true },
        ]);
        expect(counts?.counts).toEqual(
          countShown(visibleEvents(SAM, allEvents(db), viewAt(db, deps.policy, at(1400)))),
        );
        works.push([page?.statements, page?.rows, counts?.statements, counts?.rows]);
      }
      expect(works[1]).toEqual(works[0]);
    });

    test("is the same whether something is kept from its asker or was never there", async () => {
      for (const asker of [SAM, EVE]) {
        const works = [];
        let hiddenEvent = id(999_998);
        for (const hides of [false, true]) {
          const { db, plane, deps } = await shared();
          if (hides) {
            const live = [
              {
                to: EVE.id,
                class: "semantic" as const,
                mode: "read" as const,
                expires: at(90_000),
              },
            ];
            hiddenEvent = await write(
              plane,
              DANA,
              50,
              { scope: "person:dana", content: "kept", grants: live },
              20,
            );
            await write(
              plane,
              DANA,
              51,
              { scope: "person:dana", content: { facet: "tone", key: "k", value: "kept" } },
              21,
            );
            const stopped = {
              sensitivity: "sensitive",
              category: "general",
              schema_version: 2,
            } as Partial<MemoryItem>;
            await write(plane, DANA, 52, { scope: "team:x", content: "kept", ...stopped }, 22);
            // Moved out of a scope sam reads, and refused there, while kept.
            await write(plane, DANA, 53, { scope: "team:x", content: "kept", ...stopped }, 23);
            await write(
              plane,
              DANA,
              53,
              { scope: "team:y", content: "kept", version: 2, ...stopped },
              24,
            );
            await plane.promote(ZED, id(52), "team:z", at(25), { review: true });
            for (const what of [{ item_id: id(50) }, { facet: "tone" as never }])
              expect((await plane.withhold(DANA, what, at(26))).decision).toBe("allow");
            const shown = visibleEvents(asker, allEvents(db), viewAt(db, deps.policy, at(400)));
            for (const n of [50, 51, 52, 53])
              expect(shown.filter((e) => e.item_id === id(n))).toEqual([]);
          }
          works.push(
            costOf(db, asker, at(400), [
              ...ASKS,
              { limit: 50, event_ids: [hides ? hiddenEvent : id(999_998)] },
            ]).map(({ q: _, ...w }) => w),
          );
        }
        expect(works[1], asker.id).toEqual(works[0]);
        expect(works[1]?.at(-1)?.said).toEqual([]);
      }
    });
  });

  describe("another handle of the log", () => {
    test("shares a fill, and neither handle answers from what the other undid", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      const theirs = { db: other, policy: POLICY };
      await run(deps, plane, [
        { op: "write", n: 1, scope: "person:dana", lineage: [], ref: 0, words: 1, facet: true },
        { op: "write", n: 2, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
        { op: "write", n: 2, scope: "team:y", lineage: [], ref: 0, words: 1, facet: false },
        ...Array.from({ length: 12 }, () => ({ op: "read" as const, by: SAM })),
      ]);
      clearTimeline(db);
      // Each takes a batch in turn: a second pass over an event would count it twice.
      catchUpTimeline(db, {
        batch: 1,
        between: () => {
          catchUpTimeline(other, { batch: 1, between: () => false });
          return true;
        },
      });
      catchUpEveryActor(db, {
        batch: 2,
        between: () => {
          catchUpEveryActor(other, { batch: 1, between: () => false });
          return true;
        },
      });
      const same = (what: string) => {
        const view = viewAt(db, POLICY, at(500));
        for (const actor of ACTORS) {
          const all = visibleEvents(actor, allEvents(db), view);
          const told = timeline(theirs, actor, at(500), { counts: true });
          expect(
            told.entries.map((e) => e.shown),
            `${what}, ${actor.id}`,
          ).toEqual(all);
          expect(told.counts, `${what}, ${actor.id}`).toEqual(countShown(all));
        }
        return timeline(theirs, SAM, at(500), { filter: { item_id: id(1) } }).entries.length;
      };
      expect(same("filled")).toBeGreaterThan(0);
      expect((await plane.withhold(DANA, { item_id: id(1) }, at(30))).decision).toBe("allow");
      expect(same("withheld")).toBe(0);
      const held = (await plane.withholds(DANA, at(31))).withholds.map((w) => w.id);
      for (const w of held) await plane.release(DANA, w, at(32));
      expect(same("released")).toBeGreaterThan(0);
      await run(deps, plane, [{ op: "leave" }], 40);
      same("erased");
    });

    test("one of an older Engram, open since before the migration, leaves no answer short", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      const old = planeOn(olderHandle(other), 900_000);
      const view = () => viewAt(db, POLICY, at(500));
      const same = (what: string, on: Db) => {
        for (const actor of ACTORS) {
          const all = visibleEvents(actor, allEvents(db), view());
          const told = timeline({ db: on, policy: POLICY }, actor, at(500), { counts: true });
          expect(
            told.entries.map((e) => e.shown),
            `${what}, ${actor.id}`,
          ).toEqual(all);
          expect(told.counts, `${what}, ${actor.id}`).toEqual(countShown(all));
        }
        expect(guardTallies(on), what).toEqual(tallyGuards(allEvents(db)));
      };
      const move = (n: number, scope: string): Op => ({
        ...{ op: "write", n, scope, lineage: [], ref: 0, words: 1, facet: false },
      });
      const acts: Op[] = [
        move(1, "team:x"),
        // Moved out of a scope its members are told of, by either.
        move(1, "team:y"),
        { op: "read", by: SAM },
        move(1, "team:x"),
        { op: "lint", scope: "team:x", by: DANA },
        move(2, "person:dana"),
      ];
      let minute = 0;
      for (const [k, act] of [...acts, ...acts].entries()) {
        const by = k % 3 === 2 ? { deps, plane } : old;
        const before = timelineGap(db);
        await run(by.deps, by.plane, [act], ++minute * 3);
        const gap = timelineGap(db);
        // Its appends move the head and never the mark, so the tables say they are behind.
        if (by === old) {
          expect(gap).toMatchObject({ ready: false });
          expect(gap.scoped).toBeGreaterThan(before.scoped);
        } else if (before.scoped > 0) {
          // Nor does an append of this one hide what they lack.
          expect(gap.scoped).toBeGreaterThan(before.scoped);
        }
        // Asked by a handle that cannot catch up, and by one that does.
        same(`act ${k}, behind`, asking(db, []));
        expect(timelineGap(db)).toEqual(gap);
        if (k % 2 === 1) {
          same(`act ${k}, caught up`, db);
          expect(timelineGap(db)).toMatchObject({ scoped: 0, ready: true });
        }
      }
    });

    test("one whose log lost its last events and has others in their places counts none of them", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      const old = planeOn(olderHandle(other), 900_000);
      const write = (n: number, s: string): Op => ({
        ...{ op: "write", n, scope: s, lineage: [], ref: 0, words: 1, facet: false },
      });
      const same = (what: string, on: Db) => {
        const view = viewAt(db, POLICY, at(500));
        for (const actor of ACTORS) {
          const all = visibleEvents(actor, allEvents(db), view);
          const told = timeline({ db: on, policy: POLICY }, actor, at(500), { counts: true });
          expect(
            told.entries.map((e) => e.shown),
            `${what}, ${actor.id}`,
          ).toEqual(all);
          expect(told.counts, `${what}, ${actor.id}`).toEqual(countShown(all));
        }
      };
      for (const by of [old, { deps, plane }]) {
        await run(deps, plane, [write(1, "team:x"), write(2, "team:y"), write(3, "team:x")]);
        catchUpEveryActor(db);
        const length = allEvents(db).length;
        // Taken away by hand, as nothing of Engram's does; then as many written again.
        db.prepare("DELETE FROM events WHERE seq >= ?").run(length - 2);
        await run(by.deps, by.plane, [write(4, "team:x"), write(5, "team:x")], 60);
        expect(allEvents(db)).toHaveLength(length);
        expect(timelineGap(db).ready).toBe(false);
        same("before they are filled again", asking(db, []));
        same("filled again", db);
        expect(timelineGap(db)).toMatchObject({ scoped: 0, ready: true });
      }
    });

    test("a rollup by an older Engram, which tells the totals nothing, is met by a fill", async () => {
      const db = backend.migrated();
      keepChain(db, seededKeeper(1));
      const { deps, plane } = planeOn(db);
      await run(deps, plane, [
        { op: "write", n: 1, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
      ]);
      for (let k = 0; k < 4; k++) await plane.guard(SAM, { question: "words", at: at(5 + k) });
      catchUpEveryActor(db);
      const guards = () => [...guardTallies(db).values()].reduce((n, g) => n + g.guards, 0);
      expect(guards()).toBe(4);
      const kept = db.prepare("SELECT * FROM timeline_totals").all();
      const marks = db.prepare("SELECT * FROM timeline_marks").all();
      rollupReads(db, {
        ...{ at: at(20), signer: fixedSigner(), verify: ed25519Check },
        write: () => undefined,
      });
      // As the older one leaves them.
      db.exec("DELETE FROM timeline_totals; DELETE FROM timeline_marks");
      for (const [table, rows] of [
        ["timeline_totals", kept],
        ["timeline_marks", marks],
      ] as const)
        for (const r of rows)
          db.prepare(
            `INSERT INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r)
              .map(() => "?")
              .join(", ")})`,
          ).run(...(Object.values(r) as never[]));
      expect(timelineGap(db).ready).toBe(false);
      expect(guardTallies(db)).toEqual(tallyGuards(allEvents(db)));
      // Nor is it hidden by a rollup that does tell them of its own: the one before is still not counted.
      for (let k = 0; k < 3; k++) await plane.guard(SAM, { question: "words", at: at(30 + k) });
      rollupReads(db, {
        ...{ at: at(40), signer: fixedSigner(), verify: ed25519Check },
        write: () => undefined,
      });
      expect(Number(db.prepare("SELECT max(n) AS n FROM rollups").get()?.n)).toBe(2);
      expect(timelineGap(db).ready).toBe(false);
      expect(guardTallies(db)).toEqual(tallyGuards(allEvents(db)));
      expect(fillTimeline(db)).toBe(true);
      expect(guardTallies(db)).toEqual(tallyGuards(allEvents(db)));
      expect(guards()).toBeLessThan(4);
    });

    test("a rebuild by another process falls between no answer's mark and what it reads", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      await run(deps, plane, [
        ...[1, 2, 3].map(
          (n): Op => ({
            ...{ op: "write", n, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
          }),
        ),
        { op: "read", by: SAM },
      ]);
      catchUpEveryActor(db);
      const all = visibleEvents(SAM, allEvents(db), viewAt(db, POLICY, at(500)));
      // The tables are emptied by the other handle as soon as the mark has been read in the answer's view.
      let emptied = 0;
      let marks = 0;
      const raced = altered(db, {
        prepare: (sql: string) => {
          const s = db.prepare(sql);
          if (!/FROM timeline_marks/.test(sql) || !/projection_head/.test(sql)) return s;
          return {
            ...s,
            get: (...p: never[]) => {
              const row = s.get(...p);
              if (++marks % 2 === 0) {
                clearTimeline(other);
                emptied++;
              }
              return row;
            },
          };
        },
      });
      const told = timeline({ db: raced, policy: POLICY }, SAM, at(500), { counts: true });
      expect(emptied).toBe(1);
      expect(told.entries.map((e) => e.shown)).toEqual(all);
      expect(told.counts).toEqual(countShown(all));
      expect(timelineGap(db).ready).toBe(false);
    });

    // Found in two other cards' runs (2027-01-02): a busy machine cut an asking's fill short, and a test took it for done.
    test("an asking whose time runs out leaves the rest to the next, and each answer is the whole log's", async () => {
      const db = backend.migrated();
      const { deps, plane } = planeOn(db);
      await run(deps, plane, [
        { op: "write", n: 1, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
        { op: "write", n: 1, scope: "team:y", lineage: [], ref: 0, words: 1, facet: false },
        ...Array.from({ length: 230 }, () => ({ op: "read" as const, by: SAM })),
      ]);
      clearTimeline(db);
      const all = visibleEvents(SAM, allEvents(db), viewAt(db, POLICY, at(500)));
      // Each look at the timer is so much later: of the 200 ms an asking has, four looks are most.
      let now = 0;
      const timer = () => {
        now += 60;
        return now;
      };
      const gaps = [timelineGap(db)];
      for (let asked = 0; !gaps.at(-1)?.ready && asked < 100; asked++) {
        const told = timeline({ db, policy: POLICY, timer }, SAM, at(500), { counts: true });
        expect(told.entries.map((e) => e.shown)).toEqual(all);
        expect(told.counts).toEqual(countShown(all));
        const gap = timelineGap(db);
        // It is said to be still being made exactly where it is, and each asking goes on from the last.
        expect(told.preparing).toBe(gap.ready ? undefined : true);
        const last = gaps.at(-1) as typeof gap;
        expect(gap.scoped + gap.own).toBeLessThan(last.scoped + last.own);
        gaps.push(gap);
      }
      expect(gaps.length).toBeGreaterThan(4);
      // The state those runs met: every scope's half filled, and some of its makers' own.
      expect(gaps.some((g) => g.scoped === 0 && g.own > 0 && !g.ready)).toBe(true);
      expect(gaps.at(-1)).toMatchObject({ scoped: 0, own: 0, ready: true });
    });

    test("an append of another at any statement of an answer is in all of it or in none", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      const first = (n: number, scope: string): Op => ({
        ...{ op: "write", n, scope, lineage: [], ref: 0, words: 1, facet: false },
      });
      await run(deps, plane, [first(1, "team:x"), first(2, "team:y"), { op: "read", by: SAM }]);
      expect(fillTimeline(db)).toBe(true);
      // What another process commits while an answer is made, at once: a write into a scope sam
      // reads, a move out of it and back, and a read of sam's own.
      let made = 0;
      const act = () => {
        const n = made++;
        const scope = [undefined, "team:x", "team:y", "team:x"][n % 4];
        const event = {
          ...{
            id: id(900_000 + n),
            ts: at(600 + n),
            decision: "allow" as const,
            reason: "another's",
          },
          ...{ scope_from: null, policy_id: "test/other", schema_version: 1 as const },
        };
        if (scope === undefined)
          appendEvent(other, {
            ...event,
            op: "read",
            actor: SAM.id,
            item_id: null,
            scope_to: null,
          });
        else {
          const it = item(3, { scope, owner: DANA.id, version: n + 1 });
          appendEvent(other, {
            ...{ ...event, op: "write", actor: DANA.id, item_id: it.id, scope_to: scope, item: it },
          });
        }
      };
      const inside = { before: 0, after: 0 };
      for (const q of [{ counts: true }, { limit: 2, order: "newest" as const, counts: true }]) {
        const whole = () => {
          const all = visibleEvents(SAM, allEvents(db), viewAt(db, POLICY, at(9000)));
          const page = sliced(all, q).slice(0, "limit" in q ? q.limit : all.length);
          return JSON.stringify({ events: page, counts: countShown(all) });
        };
        const told = (on: Db) => {
          const { entries, counts } = timeline({ db: on, policy: POLICY }, SAM, at(9000), q);
          return JSON.stringify({ events: entries.map((e) => e.shown), counts });
        };
        // Beside the first statement of the answer, then the second, until it makes no more; each of the four acts there.
        for (let beside = 1, acted = true; acted; beside++)
          for (let kind = 0; kind < 4; kind++) {
            const before = whole();
            let asked = 0;
            acted = false;
            const step = () => {
              if (++asked !== beside) return;
              acted = true;
              act();
            };
            const on = altered(db, {
              prepare: (sql: string) => {
                const s = db.prepare(sql);
                return {
                  run: (...p: never[]) => s.run(...p),
                  get: (...p: never[]) => {
                    step();
                    return s.get(...p);
                  },
                  all: (...p: never[]) => {
                    step();
                    return s.all(...p);
                  },
                };
              },
            });
            const got = told(on);
            if (!acted) break;
            const after = whole();
            expect(after).not.toBe(before);
            expect([before, after], `statement ${beside}, act ${kind}`).toContain(got);
            inside[got === before ? "before" : "after"]++;
            // Nor is any of it taken for one the tables hold: what is asked next is the log's.
            expect(told(db)).toBe(after);
          }
      }
      // It fell before an answer's view of the log, and within it.
      expect(inside.before).toBeGreaterThan(8);
      expect(inside.after).toBeGreaterThan(3);
    });

    test("one that may not write says the same, and writes nothing", async () => {
      const [db, other] = backend.migratedPair();
      const { deps, plane } = planeOn(db);
      const ops: Op[] = [
        { op: "write", n: 1, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
        { op: "write", n: 1, scope: "team:y", lineage: [], ref: 0, words: 1, facet: false },
        ...Array.from({ length: 230 }, () => ({ op: "read" as const, by: SAM })),
      ];
      await run(deps, plane, ops);
      other.exec(
        other.dialect === "postgres"
          ? "SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY"
          : "PRAGMA query_only = 1",
      );
      const all = visibleEvents(SAM, allEvents(db), viewAt(db, POLICY, at(500)));
      const held = () =>
        ["events", "timeline_lanes", "timeline_totals", "timeline_marks"].map((t) =>
          Number(db.prepare(`SELECT count(*) AS n FROM ${t}`).get()?.n),
        );
      // First with only sam's own reads uncounted, then with nothing filled at all.
      for (const empty of [false, true]) {
        if (empty) clearTimeline(db);
        const before = held();
        const told = timeline({ db: other, policy: POLICY }, SAM, at(500), { counts: true });
        expect(told.entries.map((e) => e.shown)).toEqual(all);
        expect(told.counts).toEqual(countShown(all));
        const page = timeline({ db: other, policy: POLICY }, SAM, at(500), {
          limit: 3,
          order: "newest",
        });
        expect(page.entries.map((e) => e.shown)).toEqual(all.slice(-3).reverse());
        expect(guardTallies(other)).toEqual(tallyGuards(allEvents(db)));
        expect(held()).toEqual(before);
      }
      // One that may, asked, fills them and appends no event.
      const events = allEvents(db).length;
      timeline({ db, policy: POLICY }, SAM, at(500), { counts: true });
      expect(allEvents(db)).toHaveLength(events);
      expect(timelineGap(db)).toMatchObject({ scoped: 0, own: 0, ready: true });
    });
  });

  test("a log whose content is sealed says the same, before and after it is cut and erased", async () => {
    const db = backend.migrated();
    keepChain(db, seededKeeper(1));
    const policy: Policy = { ...POLICY, erasure: { mode: "shred" } } as Policy;
    let ids = 700_000;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter({ search: false }),
      policy,
      newId: () => id(++ids),
      keyProvider: fakeKeyProvider({ seed: "timeline" }),
    };
    const plane = createPlane(deps);
    for (const [n, content] of [
      "plain words",
      { facet: "tone", key: "k", value: "kept words" },
      { facet: "people", key: "k", value: "told words" },
    ].entries())
      await plane.write(
        DANA,
        item(n + 1, { scope: "person:dana", owner: DANA.id, content } as Partial<MemoryItem>),
        at(n + 1),
      );
    await plane.write(DANA, item(4, { scope: "team:x", owner: DANA.id }), at(4));
    for (let k = 0; k < 4; k++) await plane.guard(SAM, { question: "words", at: at(5 + k) });
    const same = (what: string) => {
      const view = viewAt(db, policy, at(500));
      const out = ACTORS.map((actor) => {
        const all = visibleEvents(actor, allEvents(db), view);
        const told = timeline(deps, actor, at(500), { counts: true });
        expect(
          told.entries.map((e) => e.shown),
          `${what}, ${actor.id}`,
        ).toEqual(all);
        expect(told.counts, `${what}, ${actor.id}`).toEqual(countShown(all));
        return all.length;
      });
      return out[ACTORS.findIndex((a) => a.id === SAM.id)] as number;
    };
    const open = same("sealed");
    expect((await plane.withhold(DANA, { facet: "tone" }, at(20))).decision).toBe("allow");
    // The facet is told only by opening the sealed content: one event fewer.
    expect(same("a facet withheld")).toBe(open - 1);
    const cut = { at: at(30), signer: fixedSigner(), verify: ed25519Check, write: () => undefined };
    rollupReads(db, cut);
    same("rolled up");
    sealSegment(db, { ...cut, policy });
    same("in a segment");
    rebuild(db);
    same("rebuilt from the cut's snapshot");
    await offboard(deps, DANA, { person: DANA.id, roles: [] }, at(40));
    same("erased");
    expect(guardTallies(db)).toEqual(tallyGuards(allEvents(db)));
  });

  test("ids and words a database does not keep as they are change no answer", async () => {
    const db = backend.migrated();
    const { deps, plane } = planeOn(db);
    const who = (id_: string): Actor => ({
      id: id_,
      level: "person",
      memberships: [id_, "team:x"],
      source: "user",
    });
    // One value to a database, as only an older log holds them (card GV72), each acting under a stand-in until then.
    const names: Record<string, string> = {
      "person:a-lone-in": "person:a\ud83d",
      "person:a-mark-in": "person:a\ufffd",
      // Postgres holds no text with a NUL, so none such ever acted there.
      ...(backend.name === "sqlite" ? { "person:a-nul-in": "person:a\u0000b" } : {}),
    };
    // Or one whose stored form is another's.
    const asks = ["person:a~~b", "person:a\\b"].map(who);
    const odd = [...Object.keys(names).map(who), ...asks];
    const label = { sensitivity: "sensitive", category: "pay", schema_version: 2 };
    let deep: unknown = "words";
    for (let k = 0; k < 1200; k++) deep = { d: deep };
    let minute = 0;
    const put = async (by: Actor, n: number, over: Record<string, unknown>) => {
      const w = await plane.write(
        by,
        item(n, { owner: by.id, scope: "team:x", ...over } as Partial<MemoryItem>),
        at(++minute),
      );
      return w.event.decision;
    };
    for (const [k, by] of odd.entries()) {
      expect(await put(by, 100 + k, { content: "its own" })).toBe("allow");
      expect(await put(by, 200 + k, { content: "its own, above others", ...label })).toBe("allow");
      expect(await put(by, 300 + k, { scope: "team:nowhere" })).toBe("deny");
      await plane.read(by, { at: at(++minute) }).catch(() => undefined);
    }
    // Words, and an item nested deeper than SQLite reads, moved away and erased.
    for (const [k, content] of ["half \ud83d", "\u0000", "\\u0000 ~", { deep }].entries()) {
      // Content nested so deep only an older log holds.
      for (const over of [
        { content, scope: "team:x" },
        { content, scope: "person:dana", version: 2 },
      ])
        if (typeof content === "object")
          writtenBefore(
            db,
            deps.newId,
            item(400 + k, { owner: DANA.id, ...over } as unknown as Partial<MemoryItem>),
            DANA.id,
            at(++minute),
          );
        else expect(await put(DANA, 400 + k, over)).toBe("allow");
    }
    // Rules a stored form changes, and one another's becomes.
    for (const [k, rule] of ["r/a\\b", "r/a~~b", "r/\ud83d", "r/\u0000", 'r/"q"'].entries())
      appendEvent(db, {
        id: id(900 + k),
        ts: at(++minute),
        op: "lint",
        item_id: id(400),
        actor: DANA.id,
        scope_from: null,
        scope_to: "team:x",
        decision: "allow",
        reason: "found",
        policy_id: rule,
        schema_version: 1,
      });
    for (const by of odd.filter((a) => a.id === "person:a-lone-in" || a === asks[0]))
      recordMembershipsNow(db, {
        configured: new Map([
          [by.id, [{ level: "person", memberships: ["team:n"], source: "user" }]],
        ]),
        recorder: "process:engram",
        policy: POLICY,
        files: ["key file"],
        at: at(++minute),
        newId: deps.newId,
      } as never);
    namedBefore(db, names);
    // None of them asks any more.
    for (const name of Object.values(names))
      expect(() => timeline(deps, who(name), at(minute + 1))).toThrow(InvalidCallError);
    const same = (what: string) => {
      const now = at(minute + 1);
      const events = allEvents(db);
      const view = viewAt(db, POLICY, now);
      let long = 0;
      for (const actor of [...ACTORS, ...asks]) {
        const all = visibleEvents(actor, events, view);
        const told = timeline(deps, actor, now, { counts: true });
        const label = `${what}, ${JSON.stringify(actor.id)}`;
        expect(
          told.entries.map((e) => e.shown),
          label,
        ).toEqual(all);
        expect(told.counts, label).toEqual(countShown(all));
        for (const by of [...Object.values(names), ...asks.map((a) => a.id), DANA.id, "person:a"])
          for (const limit of [1, 50]) {
            const filter = { actor: by };
            const got = timeline(deps, actor, now, { limit, filter });
            expect(
              got.entries.map((e) => e.shown),
              `${label} by ${JSON.stringify(by)}`,
            ).toEqual(sliced(all, { filter }).slice(0, limit));
          }
        expect(policyHistory(db, actor)).toEqual(historyOf(events, actor));
        long += all.length;
      }
      return long;
    };
    expect(same("as written")).toBeGreaterThan(0);
    expect((await plane.withhold(DANA, { item_id: id(403) }, at(++minute))).decision).toBe("allow");
    same("one withheld");
    // Filled from the events, it says the same.
    rebuild(db);
    same("rebuilt");
    await offboard(deps, DANA, { person: DANA.id, roles: [] }, at(++minute));
    same("erased");
  });

  test("a write takes no round trip more than one that leaves the tables alone", async () => {
    const db = backend.migrated();
    if (postgresWire(backendDb(db)) === undefined) return;
    const { plane } = planeOn(db);
    const trips = async (n: number, scope: string, reached: boolean) => {
      const head = db.prepare("SELECT event_id FROM projection_head WHERE k = 0").get();
      setMark(db, reached ? String(head?.event_id ?? "") : "");
      const from = postgresWire(backendDb(db))?.roundTrips ?? 0;
      const w = await plane.write(DANA, item(n, { scope, owner: DANA.id }), at(n));
      const took = (postgresWire(backendDb(db))?.roundTrips ?? 0) - from;
      return { took, decision: w.event.decision };
    };
    await trips(1, "team:x", true);
    for (const [n, scope, decision] of [
      [10, "team:x", "allow"],
      [20, "team:z", "deny"],
    ] as const) {
      const without = await trips(n, scope, false);
      const counted = await trips(n + 1, scope, true);
      expect(counted).toEqual({ took: without.took, decision });
      expect(timelineGap(db).scoped).toBe(0);
    }
  });
});

// Card GV59d4: the answers that read the whole log or every item to say
// something small, now read by the indexes, say what they said. Over generated
// logs (writes, rewrites, moves, promotions, grants, retirements, lints with
// their run record, pair findings, withholds, a pause, reads, a twin's answers
// with each field of their records changed since, characters Postgres' JSON does
// not take, and an offboarding) and four askers, on SQLite and embedded
// Postgres, each is compared with the code before, which is still here: `openFindings` over
// `allEvents` and `viewAt`, or a copy kept below under its card.
//
// And what they cost, counted: the statements and the rows of one answer are
// equal on a log and on the same log with many times the items and events of
// scopes its asker does not read; and equal on a pair of logs of which one
// holds items kept from the asker, by a withhold of the item or its facet or by
// clearance, in a scope it does read (the method of GV59d1's
// hidden-work.test.ts), for a member of the withholding person's scope too.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { countingDb } from "../../bench/count.ts";
import type { Actor } from "../../src/actor.ts";
import { InvalidCallError } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { allEvents, appendEvent, currentItems } from "../../src/events.ts";
import { labelledCounts } from "../../src/items.ts";
import { type LintContext, lintScope } from "../../src/lint/det.ts";
import { proposeSupersession } from "../../src/lint/supersession.ts";
import { readAttestations } from "../../src/log/chain.ts";
import { disclosures, disclosuresShownTo } from "../../src/plane/disclosures.ts";
import { readOutcomes } from "../../src/plane/explain-absent.ts";
import {
  findingNow,
  findingsOf,
  listFindings,
  openFindings,
  viewAt,
} from "../../src/plane/findings.ts";
import { listConflicts, listSources, sourceLineage, sourcesOf } from "../../src/plane/knowledge.ts";
import { asking, keptFrom } from "../../src/plane/reached.ts";
import { accessTime } from "../../src/plane/read.ts";
import { readByIdTarget, readGuard } from "../../src/plane/read-reason.ts";
import { guardTallies } from "../../src/plane/timeline.ts";
import { withholdLookup } from "../../src/plane/withheld.ts";
import { tallyGuards, withheldCounts } from "../../src/plane/withheld-counts.ts";
import { insertWithhold } from "../../src/plane/withhold-table.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import { evaluateRead, readableAt, readableScope } from "../../src/policy/evaluate.ts";
import type { Explanation, MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { planSupersession, resolveSupersessionHead } from "../../src/supersede.ts";
import { disclosedItem, itemVisibleTo, visibleEvents } from "../../src/visible.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { namedBefore, writtenBefore } from "../helpers/older-log.ts";
import {
  AGENT,
  ASKERS,
  arbOp,
  at,
  DANA,
  EVE,
  LINTS,
  N,
  type Op,
  POLICY,
  person,
  planeOn,
  READERS,
  run,
  SAM,
  SCOPES,
  ZED,
} from "../helpers/whole-log.ts";
import { id, item } from "../unit/plane/helpers.ts";

const RUNS = 120;
/** Every answer is asked for by the code before too, which reads the whole log for each. */
const SLOW = 240_000;

// The code before, copied where it is gone from the source.

/** plane/scopes.ts listScopes' list. */
function scopesBefore(db: Db, actor: Actor, requested: string) {
  const when = accessTime(db, requested);
  const readable = [...new Set(actor.memberships)].filter((s) => readableScope(POLICY, actor, s));
  const granted = new Set<string>();
  const withheld = withholdLookup(db, when, POLICY);
  for (const i of currentItems(db)) {
    if (readable.includes(i.scope)) continue;
    const d = evaluateRead(POLICY, actor, i, when, requested);
    if (d.admitted && d.check === "grant" && !withheld(actor, i)) granted.add(i.scope);
  }
  return [
    ...readable.map((s) => ({ scope: s, via: "membership" })),
    ...[...granted].map((s) => ({ scope: s, via: "grant" })),
  ].sort((a, b) => (a.scope < b.scope ? -1 : a.scope > b.scope ? 1 : 0));
}

/** supersede.ts planSupersession. */
function planBefore(db: Db, actor: Actor, itemId: string, when: string) {
  const withheld = withholdLookup(db, when, POLICY);
  const readable = new Map(
    currentItems(db)
      .filter((i) => evaluateRead(POLICY, actor, i, when).admitted && !withheld(actor, i))
      .map((i) => [i.id, i]),
  );
  const start = readable.get(itemId);
  if (start === undefined)
    return { item_id: itemId, head: { ok: false, error: "unknown_id", chain: [] }, proposals: [] };
  const head = resolveSupersessionHead({ items: [...readable.values()], startId: itemId });
  if (!head.ok) return { item_id: itemId, head, proposals: [] };
  const seen = new Set([itemId]);
  const queue = [...start.lineage];
  const ancestors: MemoryItem[] = [];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (seen.has(next)) continue;
    seen.add(next);
    const ancestor = readable.get(next);
    if (ancestor === undefined) continue;
    ancestors.push(ancestor);
    queue.push(...ancestor.lineage);
  }
  return { item_id: itemId, head, proposals: proposeSupersession(start, ancestors) };
}

/** plane/lint.ts lintContext, over every item and the whole log. */
function contextBefore(db: Db, actor: Actor, when: string): LintContext {
  const withheld = withholdLookup(db, when, POLICY);
  const held = (i: MemoryItem) => withheld(actor, i);
  const canAccess = (i: MemoryItem) => readableAt(POLICY, actor, i, when) && !held(i);
  const retiredBy = new Map<string, { op: string; policy_id: string }>();
  for (const e of allEvents(db))
    if ((e.op === "retire" || e.op === "evict") && e.decision === "allow" && e.item_id !== null)
      retiredBy.set(e.item_id, { op: e.op, policy_id: e.policy_id });
  return {
    policy: POLICY,
    at: when,
    items: new Map(currentItems(db).map((i) => [i.id, i])),
    retiredBy,
    canReach: (i) => evaluateRead(POLICY, actor, i, when).admitted && !held(i),
    dated: (i) => {
      if (i.status !== "active" || held(i)) return false;
      const { check } = evaluateRead(POLICY, actor, i, when);
      return check === "outside-validity" || (check === "expired" && canAccess(i));
    },
  };
}

/** plane/disclosures.ts disclosures, over every event, explanation row, attestation and item. */
function toldBefore(db: Db, actor: Actor, now: string, one?: string) {
  const rows = new Map<string, Explanation[]>();
  for (const r of db
    .prepare("SELECT read_id, body FROM explanations ORDER BY read_id, rank")
    .all()) {
    const read = String(r.read_id);
    rows.set(read, [...(rows.get(read) ?? []), JSON.parse(String(r.body)) as Explanation]);
  }
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  return disclosuresShownTo(
    actor,
    allEvents(db),
    { policy: POLICY, at: accessTime(db, now), current: (i) => items.get(i) },
    rows,
    readAttestations(db),
    one === undefined ? {} : { item_id: one },
  );
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** plane/knowledge.ts lineageOf, each event asked of each item. */
function lineageBefore(
  viewer: Actor,
  ref: string,
  items: readonly MemoryItem[],
  events: readonly MemoryEvent[],
): ReturnType<typeof sourceLineage> {
  const derived = items
    .filter((i) => i.provenance.ref === ref)
    .sort((a, b) => byText(a.valid_from, b.valid_from) || byText(a.id, b.id));
  const reads = events.filter((e) => e.op === "read" && e.actor === viewer.id);
  return {
    ref,
    hashes: [...new Set(derived.map((i) => i.provenance.hash))].sort(byText),
    items: derived.map((item) => ({
      item,
      versions: events.flatMap((e) =>
        e.decision === "allow" && e.item?.id === item.id
          ? [
              {
                event_id: e.id,
                seq: e.seq,
                ts: e.ts,
                op: e.op,
                actor: e.actor,
                version: e.item.version,
                status: e.item.status,
                ref: e.item.provenance.ref,
                hash: e.item.provenance.hash,
                valid_from: e.item.valid_from,
                valid_to: e.item.valid_to,
              },
            ]
          : [],
      ),
      supersedes: [...item.lineage],
      superseded_by: items
        .filter((i) => i.id !== item.id && i.lineage.includes(item.id))
        .map((i) => i.id)
        .sort(byText),
      reads: reads.flatMap((e) => {
        const rank = (e.item_ids ?? []).indexOf(item.id);
        return rank < 0
          ? []
          : [
              {
                event_id: e.id,
                seq: e.seq,
                ts: e.ts,
                rank: rank + 1,
                by_id: readByIdTarget(e) !== null,
              },
            ];
      }),
    })),
  };
}

/** plane/knowledge.ts shownItems. */
const shownBefore = (db: Db, actor: Actor, view: ReturnType<typeof viewAt>) =>
  currentItems(db)
    .filter((i) => itemVisibleTo(actor, i, view))
    .map((i) => disclosedItem(actor, i, view));

forEachBackend((backend) => {
  describe("the answers of the code before", () => {
    const name = "findings, conflicts, sources, lineage, scopes, plans, lints and counts";
    test(
      name,
      async () => {
        const seen = {
          ...{ open: 0, conflicts: 0, lineage: 0, granted: 0, proposals: 0, linted: 0 },
          ...{ read: 0, ask: 0, answer: 0, byPrefix: 0, guards: 0 },
          ...{ amended: 0, kept: 0, ended: 0, odd: 0, purposes: 0 },
        };
        await fc.assert(
          fc.asyncProperty(fc.array(arbOp, { minLength: 12, maxLength: 48 }), async (ops) => {
            const db = backend.open();
            migrate(db);
            const { deps, plane } = planeOn(db);
            const now = await run(deps, plane, ops);
            const events = allEvents(db);
            const all = findingsOf(events);
            for (const f of all) expect(findingNow(db, f.id)?.finding).toEqual(f);
            for (const actor of READERS) {
              const told = disclosures(deps, actor, now);
              expect(told, actor.id).toEqual(toldBefore(db, actor, now));
              for (const e of told.entries) {
                seen[e.kind]++;
                if (e.reader === AGENT.id) seen.byPrefix++;
              }
            }
            for (let n = 1; n <= N; n++)
              expect(disclosures(deps, DANA, now, { item_id: id(n) })).toEqual(
                toldBefore(db, DANA, now, id(n)),
              );
            for (const actor of ASKERS) {
              const view = viewAt(db, POLICY, now);
              const open = openFindings(actor, events, view);
              expect(listFindings(deps, actor, now), actor.id).toEqual(open);
              const conflicts = listConflicts(deps, actor, now);
              expect(conflicts.map((c) => c.finding)).toEqual(
                open.filter((f) => f.lint_id === "contradiction"),
              );
              for (const c of conflicts) {
                const other = view.current(c.other.item_id);
                expect(c.other.item).toEqual(
                  other !== undefined && itemVisibleTo(actor, other, view)
                    ? disclosedItem(actor, other, view)
                    : null,
                );
              }
              const shown = shownBefore(db, actor, view);
              expect(listSources(deps, actor, now)).toEqual(sourcesOf(shown));
              const visible = visibleEvents(actor, events, view);
              for (const ref of ["docs/one.md", id(1), "docs/never.md"]) {
                const lineage = sourceLineage(deps, actor, ref, now);
                expect(lineage).toEqual(lineageBefore(actor, ref, shown, visible));
                seen.lineage += lineage.items.filter((i) => i.versions.length > 1).length;
              }
              const when = accessTime(db, now);
              for (let n = 1; n <= N; n++) {
                const plan = planSupersession(db, POLICY, actor, id(n), when);
                expect(plan).toEqual(planBefore(db, actor, id(n), when));
                seen.proposals += plan.proposals.length;
              }
              seen.open += open.length;
              seen.conflicts += conflicts.length;
            }
            expect(
              withheldCounts({
                guards: guardTallies(db),
                policy: POLICY,
                items: labelledCounts(db),
              }),
            ).toEqual(withheldCounts({ events, policy: POLICY, items: currentItems(db) }));
            // What is kept of every version an event carries, one now elsewhere among them.
            for (const actor of READERS) {
              const when = accessTime(db, now);
              const kept = keptFrom(asking({ db, policy: POLICY, actor, at: when }));
              const before = withholdLookup(db, when, POLICY);
              for (const e of events)
                if (e.item) {
                  expect(kept(actor, e.item), `${actor.id} ${e.id}`).toBe(before(actor, e.item));
                  if (before(actor, e.item)) seen.kept++;
                }
            }
            // Why not each item, plainly and for a purpose, by the stages over every item.
            for (const actor of ASKERS)
              for (const purpose of [undefined, "payroll"]) {
                const query = {
                  at: now,
                  text: "words",
                  ...(purpose === undefined ? {} : { purpose }),
                };
                const when = accessTime(db, now);
                const withheld = withholdLookup(db, when, POLICY, purpose);
                const stages = await readOutcomes(deps, actor, query, when, now);
                for (const i of currentItems(db)) {
                  const told = await plane.explainAbsent(actor, i.id, query);
                  const may =
                    !withheld(actor, i) &&
                    (readableScope(POLICY, actor, i.scope) ||
                      evaluateRead(POLICY, actor, i, when, now).admitted);
                  const stage = stages.get(i.id);
                  expect(
                    [told.answered, told.stage, told.policy_id],
                    `${actor.id} ${i.id}`,
                  ).toEqual(
                    may
                      ? [true, stage?.stage === "returned" ? null : stage?.stage, stage?.policy_id]
                      : [false, null, null],
                  );
                  if (may && purpose !== undefined && withholdLookup(db, when, POLICY)(actor, i))
                    seen.purposes++;
                }
              }
            seen.amended += events.filter((e) => e.reason === "allowed; changed since").length;
            seen.ended += ops.filter((o) => o.op === "withhold" && (o.minutes ?? 9) < 4).length;
            seen.odd += currentItems(db).filter((i) =>
              /\\u0000|\\ud/.test(JSON.stringify(i)),
            ).length;
            expect(guardTallies(db)).toEqual(tallyGuards(events));
            seen.guards += events.filter((e) => readGuard(e) !== null).length;
            for (const actor of [DANA, ZED])
              for (const linted of SCOPES.filter((s) => readableScope(POLICY, actor, s))) {
                const was = lintScope(contextBefore(db, actor, now), linted, LINTS);
                const { findings } = await plane.lint(actor, now, linted);
                expect(
                  findings.map(({ lint_id, item_id, severity, message, evidence }) => ({
                    lint_id,
                    item_id,
                    severity,
                    message,
                    evidence,
                  })),
                ).toEqual(was);
                seen.linted += was.length;
              }
            for (const actor of ASKERS) {
              const was = scopesBefore(db, actor, now);
              expect((await plane.listScopes(actor, now)).scopes).toEqual(was);
              seen.granted += was.filter((s) => s.via === "grant").length;
            }
            db.close();
          }),
          { numRuns: backend.runs(RUNS), seed: seedFor(name) },
        );
        // Postgres has a fifth of the runs, too few to draw every kind.
        if (backend.name === "sqlite")
          for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
      },
      SLOW,
    );
  });

  let asks = 0;
  /** The counted work of each answer to `actor`. */
  async function workOf(log: Db, actor: Actor, now: string) {
    const counter = countingDb(log);
    // Ids of its own, since the log was written through another plane.
    const { deps, plane } = planeOn(counter.db, 900_000 + 1000 * asks++);
    const asked: [string, () => unknown][] = [
      ["findings", () => listFindings(deps, actor, now)],
      ["conflicts", () => listConflicts(deps, actor, now)],
      ["sources", () => listSources(deps, actor, now)],
      ["lineage", () => sourceLineage(deps, actor, "docs/one.md", now)],
      ["plan", () => planSupersession(counter.db, POLICY, actor, id(1), accessTime(log, now))],
      ["why not", () => plane.explainAbsent(actor, id(1), { at: now, text: "words" })],
      ["scopes", () => plane.listScopes(actor, now)],
      ["told", () => disclosures(deps, actor, now)],
    ];
    const out: Record<string, { answer: unknown; statements: number; rows: number }> = {};
    for (const [what, ask] of asked) {
      counter.reset();
      const answer = await ask();
      const { statements, rows } = counter.counts();
      // The scope list's own event: its id and seq differ between two logs by design.
      const told = what === "scopes" ? (answer as { scopes: unknown }).scopes : answer;
      out[what] = { answer: told, statements, rows };
    }
    return out;
  }

  /** What every log of a pair holds: items sam may read, linted, one granted to eve. */
  async function shared(backend_: Backend) {
    const db = backend_.open();
    migrate(db);
    const { deps, plane } = planeOn(db);
    const ops: Op[] = [
      { op: "write", n: 1, scope: "team:x", lineage: [2], ref: 0, words: 1, facet: false },
      { op: "write", n: 2, scope: "team:x", lineage: [], ref: 0, words: 1, facet: false },
      { op: "write", n: 3, scope: "person:dana", lineage: [], ref: 0, words: 2, facet: false },
      { op: "grant", n: 3, to: EVE.id, live: true },
      { op: "pair", n: 1, other: 2 },
      { op: "lint", scope: "team:x", by: DANA },
      { op: "lint", scope: "person:dana", by: DANA },
      { op: "read", by: SAM },
    ];
    await run(deps, plane, ops);
    return { db, plane };
  }

  test("a lint names the rule that retired an item last, not one before its rewrite", async () => {
    const db = backend.open();
    migrate(db);
    const { deps, plane } = planeOn(db);
    const target = { n: 1, scope: "team:x", lineage: [], ref: 0, facet: false };
    await run(deps, plane, [
      { op: "write", ...target, words: 1 },
      { op: "retire", n: 1, rule: "promotion/superseded" },
      { op: "write", ...target, words: 2 },
      { op: "retire", n: 1, rule: "two" },
      { op: "write", n: 2, scope: "team:x", lineage: [1], ref: 0, words: 0, facet: false },
    ]);
    const { findings } = await plane.lint(ZED, at(50), "team:x");
    // Superseded by a promotion, a lineage may name it; retired by any other rule, it is gone.
    expect(findings.map((f) => f.lint_id)).toContain("orphan");
  });

  test("a finding one's own lint made stays told, by id alone, once its item is withheld", async () => {
    const db = backend.open();
    migrate(db);
    const { deps, plane } = planeOn(db);
    await run(deps, plane, [
      { op: "write", n: 4, scope: "person:dana", lineage: [7], ref: 0, words: 1, facet: false },
      { op: "lint", scope: "person:dana", by: SAM },
      { op: "withhold", what: "item", n: 4 },
    ]);
    const told = listFindings(deps, SAM, at(50));
    expect(told).toEqual(openFindings(SAM, allEvents(db), viewAt(db, POLICY, at(50))));
    expect(told).toMatchObject([{ item_id: id(4), lint_id: "orphan", item: null }]);
    // The owner lints again: the code before told sam none, since a finding sam may not see took its place.
    await plane.lint(DANA, at(51), DANA.id);
    const now = listFindings(deps, SAM, at(52));
    expect(now.map((f) => [f.id, f.item])).toEqual(told.map((f) => [f.id, null]));
    expect(openFindings(SAM, allEvents(db), viewAt(db, POLICY, at(52)))).toEqual([]);
  });

  /** A value nested so deep. */
  const deep = (n: number): unknown => (n === 0 ? "words" : [deep(n - 1)]);

  /** Every answer refuses to be asked by such a one, before it reads (card GV72). */
  const refused = async (deps: PlaneDeps, plane: ReturnType<typeof createPlane>, who: Actor) => {
    for (const ask of [
      async () => listSources(deps, who, at(20)),
      async () => listFindings(deps, who, at(20)),
      async () => disclosures(deps, who, at(20)),
      async () => plane.listScopes(who, at(20)),
      async () => plane.explainAbsent(who, id(1), { at: at(20) }),
      async () => plane.guard(who, { question: "words", at: at(20) }),
    ])
      await expect(ask(), String(ask)).rejects.toThrow(InvalidCallError);
  };

  test("an item holding what a database's JSON does not take, and one an older log names so, are answered for", async () => {
    // Half of a surrogate pair, a NUL, and a content nested deeper than SQLite's own reader goes.
    for (const odd of ["\ud83d", "\u0000", "deep"]) {
      const db = backend.open();
      migrate(db);
      const { deps, plane } = planeOn(db);
      const write = (n: number, over: object) =>
        plane.write(DANA, item(n, { owner: DANA.id, ...over } as Partial<MemoryItem>), at(n));
      await write(1, { scope: DANA.id, content: `words ${odd}` });
      if (odd === "deep")
        // Content nested so deep, and a person named so, only an older log holds (card GV72).
        writtenBefore(
          db,
          deps.newId,
          item(2, {
            ...{ owner: DANA.id, scope: DANA.id },
            content: { facet: "tone", key: "k", value: deep(1100) },
          } as Partial<MemoryItem>),
          DANA.id,
          at(2),
        );
      else
        await write(2, {
          scope: DANA.id,
          content: { facet: "tone", key: "k", value: `words ${odd}` },
        });
      await write(3, { scope: DANA.id, content: "words", lineage: [id(1)] });
      await write(4, { scope: "team:x", content: `words ${odd}` });
      const grant = { to: EVE.id, class: "semantic" as const, mode: "read" as const };
      await plane.changeGrants(DANA, id(1), { add: [{ ...grant, expires: at(90_000) }] }, at(6));
      await plane.read(EVE, { at: at(7) });
      // An id with half a character or a NUL: a column keeps the replacement mark, the event the id itself.
      const stand: Actor = { ...EVE, id: "person:e-stand-in-ve" };
      const asker: Actor = { ...EVE, id: `person:e${odd}ve` };
      // Postgres holds no text with a NUL, so none such ever asked there: refused before anything was written.
      const asks = odd !== "\u0000" || backend.name === "sqlite";
      // A grant to that very name, and a read through it: its owner is told by whom.
      if (asks) {
        await plane.guard(stand, { question: "words", at: at(8) });
        const add = [{ ...grant, to: stand.id, expires: at(90_000) }];
        const given = await plane.changeGrants(DANA, id(1), { add }, at(9));
        expect(given.decision, given.event.reason).toBe("allow");
        await plane.read(stand, { at: at(10) });
      }
      expect((await plane.withhold(DANA, { facet: "tone" }, at(11))).decision).toBe("allow");
      namedBefore(db, { [stand.id]: asker.id });
      if (odd !== "deep") await refused(deps, plane, asker);
      const events = allEvents(db);
      for (const actor of [...ASKERS, ...(odd === "deep" ? [asker] : [])]) {
        const view = viewAt(db, POLICY, at(20));
        const shown = shownBefore(db, actor, view);
        expect(listSources(deps, actor, at(20)), actor.id).toEqual(sourcesOf(shown));
        expect(listFindings(deps, actor, at(20))).toEqual(openFindings(actor, events, view));
        expect(disclosures(deps, actor, at(20))).toEqual(toldBefore(db, actor, at(20)));
        expect(planSupersession(db, POLICY, actor, id(3), at(20))).toEqual(
          planBefore(db, actor, id(3), at(20)),
        );
        expect((await plane.listScopes(actor, at(20))).scopes).toEqual(
          scopesBefore(db, actor, at(20)),
        );
        expect((await plane.explainAbsent(actor, id(2), { at: at(20) })).answered).toBe(
          actor.id === DANA.id,
        );
      }
      expect(disclosures(deps, DANA, at(20)).entries.map((e) => e.reader)).toEqual([
        EVE.id,
        ...(asks ? [asker.id] : []),
      ]);
      expect(guardTallies(db)).toEqual(tallyGuards(events));
      db.close();
    }
  });

  /** A guard on the text index. */
  const byIndex = (deps: PlaneDeps) => createPlane({ ...deps, retrieval: { pipeline: "index" } });

  test("what two people a database takes for one left in an older log is told of each as its own", async () => {
    // A lone surrogate is kept as U+FFFD, so these two are one in SQL. Neither acts any more (card GV72).
    const names = ["person:a\ud83d", "person:a\ufffd"] as const;
    const [holder, other] = ["person:a-one-in", "person:a-two-in"].map(
      (who): Actor => ({ ...DANA, id: who, memberships: ["team:x", DANA.id] }),
    ) as [Actor, Actor];
    for (const [one, two] of [names, [names[1], names[0]]] as const) {
      const db = backend.open();
      migrate(db);
      const { deps, plane } = planeOn(db);
      const write = async (by: Actor, n: number, over: object) => {
        const w = await plane.write(
          by,
          item(n, { owner: by.id, content: `words ${n}`, ...over } as Partial<MemoryItem>),
          at(n),
        );
        expect(w.event.decision, w.event.reason).toBe("allow");
      };
      const grant = { class: "semantic" as const, mode: "read" as const, expires: at(90_000) };
      // The holder's own, above what either may see of another's; one granted to it; one of each other's to read.
      const label = { schema_version: 2, category: "pay", sensitivity: "sensitive" };
      await write(holder, 1, { scope: "team:x", ...label });
      await write(DANA, 2, { scope: "team:y", grants: [{ ...grant, to: holder.id }] });
      await write(DANA, 3, { scope: "team:x", lineage: [id(1), id(2)] });
      // A finding of the holder's own lint, on an item withheld since.
      await write(DANA, 4, { scope: DANA.id, lineage: [id(9)] });
      await plane.lint(holder, at(5), DANA.id);
      expect((await plane.withhold(DANA, { item_id: id(4) }, at(6))).decision).toBe("allow");
      await write(other, 5, { scope: "team:x", lineage: [id(1)] });
      for (const by of [holder, other])
        await byIndex(deps).guard(
          { ...by, memberships: ["team:x"] },
          { question: "words", at: at(7) },
        );
      namedBefore(db, { [holder.id]: one, [other.id]: two });
      const own = (a: Actor): Actor => ({ ...a, memberships: [...a.memberships, a.id] });
      for (const who of [one, two])
        for (const as of [{ ...holder, id: who }, own({ ...holder, id: who })])
          await refused(deps, plane, as);
      const events = allEvents(db);
      expect(new Set(events.map((e) => e.actor))).toEqual(new Set([one, two, DANA.id]));
      const when = accessTime(db, at(20));
      for (const asker of [DANA, SAM, { ...DANA, memberships: [DANA.id, "team:x", "team:y"] }]) {
        const view = viewAt(db, POLICY, at(20));
        const shown = shownBefore(db, asker, view);
        const what = `${backend.name} ${JSON.stringify(asker.id)}`;
        expect(listSources(deps, asker, at(20)), what).toEqual(sourcesOf(shown));
        expect(listFindings(deps, asker, at(20)), what).toEqual(openFindings(asker, events, view));
        expect(disclosures(deps, asker, at(20)), what).toEqual(toldBefore(db, asker, at(20)));
        expect((await plane.listScopes(asker, at(20))).scopes, what).toEqual(
          scopesBefore(db, asker, at(20)),
        );
        for (const n of [1, 2, 3, 4, 5]) {
          expect(planSupersession(db, POLICY, asker, id(n), when), what).toEqual(
            planBefore(db, asker, id(n), when),
          );
          const item_ = currentItems(db).find((i) => i.id === id(n)) as MemoryItem;
          const may =
            !withholdLookup(db, when, POLICY)(asker, item_) &&
            (readableScope(POLICY, asker, item_.scope) ||
              evaluateRead(POLICY, asker, item_, when).admitted);
          expect((await plane.explainAbsent(asker, id(n), { at: at(20) })).answered, what).toBe(
            may,
          );
        }
      }
      db.close();
    }
  });

  test("an owner is told of two readers a database takes for one, each by their own id", async () => {
    const names = ["person:a\ud83d", "person:a\ufffd"] as const;
    const stands = ["person:a-one-in", "person:a-two-in"] as const;
    const db = backend.open();
    migrate(db);
    const { deps, plane } = planeOn(db);
    const grants = stands.map((to) => ({
      ...{ to, class: "semantic" as const, mode: "read" as const },
      expires: at(90_000),
    }));
    const w = await plane.write(
      DANA,
      item(1, { scope: "team:x", owner: DANA.id, content: "words", grants }),
      at(1),
    );
    expect(w.event.decision, w.event.reason).toBe("allow");
    for (const [k, who] of stands.entries())
      await byIndex(deps).guard(
        { ...DANA, id: who, memberships: [who] },
        { question: "words", at: at(2 + k) },
      );
    namedBefore(db, { [stands[0]]: names[0], [stands[1]]: names[1] });
    const told = disclosures(deps, DANA, at(5));
    expect(told).toEqual(toldBefore(db, DANA, at(5)));
    expect(new Set(told.entries.map((e) => e.reader))).toEqual(new Set(names));
    db.close();
  });

  test("a grant that ended, or is of another class, adds nothing an asker could count", async () => {
    const works = [];
    const ends = { to: SAM.id, class: "semantic" as const, mode: "read" as const, expires: at(30) };
    const other = {
      to: SAM.id,
      class: "episodic" as const,
      mode: "read" as const,
      expires: at(90_000),
    };
    for (const grants of [[], [ends], [other]]) {
      const { db, plane } = await shared(backend);
      for (let n = 60; n < 80; n++) {
        const w = await plane.write(
          DANA,
          item(n, { scope: "team:y", owner: DANA.id, content: "words elsewhere", grants }),
          at(20),
        );
        expect(w.event.decision, w.event.reason).toBe("allow");
      }
      works.push(await workOf(db, SAM, at(400)));
    }
    expect(works[1]).toEqual(works[0]);
    expect(works[2]).toEqual(works[0]);
  });

  describe("what one answer reads", () => {
    test("does not grow with the items and events of scopes its asker does not read", async () => {
      const works = [];
      for (const rounds of [2, 60]) {
        const { db, plane } = await shared(backend);
        for (let k = 0; k < rounds; k++) {
          const n = 1000 + k;
          const w = await plane.write(
            ZED,
            item(n, { scope: "team:z", owner: ZED.id, content: `words elsewhere ${k % 3}` }),
            at(100 + k),
          );
          expect(w.event.decision, w.event.reason).toBe("allow");
          await plane.read(ZED, { at: at(100 + k) });
        }
        // An owner is told of eve's reads of dana's item 3, and of no other read of hers.
        works.push(await workOf(db, DANA, at(400)));
        await plane.lint(ZED, at(300), "team:z", { recordRun: true });
        works.push(await workOf(db, SAM, at(400)));
      }
      expect(works.slice(2)).toEqual(works.slice(0, 2));
    });

    test("tells an owner nothing of a reader's other reads", async () => {
      const works = [];
      for (const others of [0, 40]) {
        const { db, plane } = await shared(backend);
        await plane.read(EVE, { at: at(50) });
        const w = await plane.write(
          person("eve", ["team:z"]),
          item(60, { scope: "team:z", owner: EVE.id, content: "words of eve's own" }),
          at(51),
        );
        expect(w.event.decision, w.event.reason).toBe("allow");
        for (let k = 0; k < others; k++) await plane.readById(EVE, id(60), { at: at(60 + k) });
        works.push((await workOf(db, DANA, at(400))).told);
      }
      expect(works[0]?.answer).toMatchObject({ entries: [{ kind: "read", reader: EVE.id }] });
      expect(works[1]).toEqual(works[0]);
    });

    /** What a log's statements returned, in characters, and how long the asking took. */
    function sized(log: Db) {
      let chars = 0;
      const add = <R extends Record<string, unknown> | undefined>(r: R): R => {
        for (const v of Object.values(r ?? {})) chars += String(v ?? "").length;
        return r;
      };
      const db: Db = {
        ...log,
        prepare: (sql) => {
          const s = log.prepare(sql);
          return {
            run: (...p) => s.run(...p),
            get: (...p) => add(s.get(...p)),
            all: (...p) => s.all(...p).map((r) => add(r)),
          };
        },
      };
      return {
        db,
        of: (ask: () => unknown) => {
          chars = 0;
          const from = performance.now();
          ask();
          return { chars, ms: performance.now() - from };
        },
      };
    }

    test(
      "does not grow with how much an owner keeps back, in what comes out or in time",
      () => {
        const ITEMS = backend.name === "sqlite" ? 2000 : 800;
        // In a team, where nothing of dana's is withheld, and in her own scope, which sam reads too.
        for (const scope of ["team:x", "person:dana"]) {
          const works = [];
          for (const holds of [0, 1000]) {
            const log = backend.open();
            migrate(log);
            log.transaction(() => {
              for (let k = 1; k <= ITEMS; k++)
                appendEvent(log, {
                  id: id(5_000_000 + k),
                  ts: at(1),
                  op: "write",
                  item_id: id(k),
                  actor: DANA.id,
                  scope_from: null,
                  scope_to: scope,
                  decision: "allow",
                  reason: "seeded",
                  policy_id: "seed",
                  item: item(k, { scope, owner: DANA.id, content: `note ${k}` }),
                  schema_version: 1,
                });
              for (let w = 0; w < holds; w++)
                insertWithhold(log, {
                  id: id(7_000_000 + w),
                  person: DANA.id,
                  // Items no longer held, and a facet no item here names: each keeps nothing back.
                  ...(w % 10 === 0
                    ? { target: "facet" as const, facet: "tone" }
                    : { target: "item" as const, item_id: id(6_000_000 + w) }),
                  level: "private",
                  set_by: DANA.id,
                  set_at: at(1),
                  set_seq: 0,
                  agent: false,
                });
              log.prepare("UPDATE projection_head SET withheld = 1 WHERE k = 0").run();
            });
            const { db, of } = sized(log);
            const deps = { db, policy: POLICY };
            const asks = {
              sources: () => listSources(deps, SAM, at(400)),
              plan: () => planSupersession(db, POLICY, SAM, id(1), at(400)),
              findings: () => listFindings(deps, SAM, at(400)),
            };
            works.push(Object.entries(asks).map(([what, ask]) => ({ what, ...of(ask) })));
            log.close();
          }
          for (const [n, was] of (works[0] ?? []).entries()) {
            const now = works[1]?.[n];
            // What an owner's facets are is one fixed mark a kind, never a row or a word for each.
            expect(Math.abs((now?.chars ?? 0) - was.chars), `${scope} ${was.what}`).toBeLessThan(
              64,
            );
            expect(now?.ms, `${scope} ${was.what}`).toBeLessThan(3 * was.ms + 250);
          }
        }
      },
      SLOW,
    );

    test("is the same whether something is kept from its asker or was never there", async () => {
      for (const asker of [SAM, EVE]) {
        const works = [];
        for (const hides of [false, true]) {
          const { db, plane } = await shared(backend);
          if (hides) {
            const kept: [number, Partial<MemoryItem>][] = [
              [50, { scope: "person:dana", content: "words kept" }],
              [51, { scope: "person:dana", content: { facet: "tone", key: "k", value: "words" } }],
              [
                52,
                {
                  scope: "team:x",
                  content: "words kept",
                  sensitivity: "sensitive",
                  category: "general",
                  schema_version: 2,
                },
              ] as [number, Partial<MemoryItem>],
            ];
            for (const [n, over] of kept) {
              const w = await plane.write(
                DANA,
                item(n, {
                  owner: DANA.id,
                  lineage: [id(1)],
                  provenance: {
                    kind: "user",
                    ref: "docs/one.md",
                    hash: `sha256:${"0".repeat(64)}`,
                    actor: DANA.id,
                  },
                  grants: [{ to: EVE.id, class: "semantic", mode: "read", expires: at(90_000) }],
                  ...over,
                } as Partial<MemoryItem>),
                at(200 + n),
              );
              expect(w.event.decision, w.event.reason).toBe("allow");
            }
            for (const what of [{ item_id: id(50) }, { facet: "tone" as never }])
              expect((await plane.withhold(DANA, what, at(300))).decision).toBe("allow");
            await plane.lint(DANA, at(301), "person:dana");
          }
          works.push(await workOf(db, asker, at(400)));
        }
        expect(works[1], asker.id).toEqual(works[0]);
      }
    });
  });
});

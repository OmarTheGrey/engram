// Card GV59d4: how the database finds what the console's and the agent's
// smaller answers read, as guard-plans.test.ts asks of the guard's path. A
// count of rows returned cannot see a scan that returns little; the plan
// does. Every statement those answers run is planned with its own parameters,
// on SQLite and on embedded Postgres, before and after the backend gathers
// statistics, and none may walk the events, the items, the grants, the
// explanations or the withholds from end to end, but the ones SCANS names,
// each with why.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db, Param } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { disclosures } from "../../../src/plane/disclosures.ts";
import { findingNow, listFindings } from "../../../src/plane/findings.ts";
import { listConflicts, listSources, sourceLineage } from "../../../src/plane/knowledge.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { timeline } from "../../../src/plane/timeline.ts";
import { insertWithhold } from "../../../src/plane/withhold-table.ts";
import { createPlane } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { planSupersession } from "../../../src/supersede.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { id, item, testPolicy } from "./helpers.ts";

const AT = "2026-11-02T09:00:00Z";
const TEAMS = 40;
const PER_TEAM = 40;
const PERSONS = 60;
const PER_PERSON = 10;
/** Every item is read once, by the holder its grant names. */
const READS = TEAMS * PER_TEAM + PERSONS * PER_PERSON;
const POLICY = testPolicy({ lints: { enabled: ["duplicate", "orphan"], thresholds: {} } });
const READER: Actor = {
  id: "person:p3",
  level: "person",
  memberships: ["person:p3", "team:t3"],
  source: "user",
};

/** The statements that read a table whole, and why each may. */
const SCANS: readonly [RegExp, string][] = [
  [
    /FROM events e WHERE e\.op = 'read' AND e\.actor <> .* AND (instr|strpos)\(e\.body/,
    "the asks of a person's twin (a frozen product) are told apart by their reasons' last words, which no index holds; the timeline's lanes do not tell them either (ADR 0080)",
  ],
  [
    /SELECT DISTINCT person FROM withholds WHERE target = 'facet'/,
    "the people who withhold a facet, whose sealed items are the ones to open (plane/timeline.ts openedHeld): a row for each withhold in force, never an item",
  ],
];

/** The tables no statement here may walk from end to end. */
const TABLES = [
  ...["events", "items", "item_grants", "explanations", "withholds"],
  ...["timeline_lanes", "timeline_apart", "timeline_totals"],
];

/** Each statement run through the handle, with the parameters it was last given. */
function recording(db: Db): { db: Db; ran: Map<string, readonly Param[]> } {
  const ran = new Map<string, readonly Param[]>();
  return {
    ran,
    db: {
      ...db,
      prepare: (sql) => {
        const s = db.prepare(sql);
        const note = (p: readonly Param[]) => {
          if (/^\s*(SELECT|WITH)/.test(sql)) ran.set(sql, p);
        };
        return {
          run: (...p) => s.run(...p),
          get: (...p) => {
            note(p);
            return s.get(...p);
          },
          all: (...p) => {
            note(p);
            return s.all(...p);
          },
        };
      },
    },
  };
}

/** The tables a plan walks from end to end. */
function walked(db: Db, sql: string, params: readonly Param[]): string[] {
  if (db.dialect === "postgres")
    return db
      .prepare(`EXPLAIN ${sql}`)
      .all(...params)
      .map((r) => String(Object.values(r)[0]))
      .flatMap((line) => {
        const m =
          /Seq Scan on (events|items|item_grants|explanations|withholds|timeline_(?:lanes|apart|totals))\b/.exec(
            line,
          );
        return m === null ? [] : [m[1] as string];
      });
  // SQLite names a table by its alias in the plan.
  const names = new Map<string, string>();
  for (const m of sql.matchAll(
    /\b(events|items|item_grants|explanations|withholds|timeline_(?:lanes|apart|totals))(?: AS)? ([a-z]\w{0,2})\b/g,
  ))
    if (!["ON", "IS", "OR", "AS"].includes(m[2]?.toUpperCase() ?? ""))
      names.set(m[2] as string, m[1] as string);
  return db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...params)
    .flatMap((r, _, all) => {
      const m = /^SCAN (\w+)/.exec(String(r.detail));
      // A subquery read under the name of a table, not the table.
      const made = all.some((o) => o.parent === r.parent && o.detail === `CO-ROUTINE ${m?.[1]}`);
      if (made) return [];
      const name = m === null ? undefined : (names.get(m[1] as string) ?? m[1]);
      return name !== undefined && TABLES.includes(name) ? [name] : [];
    });
}

async function seeded(backend: Backend): Promise<Db> {
  const db = backend.open();
  migrate(db);
  let seq = 0;
  const append = (e: Partial<Parameters<typeof appendEvent>[1]>) =>
    appendEvent(db, {
      id: id(5_000_000 + seq++),
      ts: "2026-11-01T09:00:00Z",
      item_id: null,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: "seeded",
      policy_id: "seed",
      schema_version: 1,
      ...e,
    } as Parameters<typeof appendEvent>[1]);
  db.transaction(() => {
    let n = 1;
    const write = (scope: string, owner: string) => {
      const k = n++;
      const it = item(k, {
        scope,
        owner,
        content: `note ${k}`,
        lineage: k % 9 === 0 ? [id(k - 1)] : [],
        grants: [
          {
            to: `person:h${k % 300}`,
            class: "semantic",
            mode: "read",
            expires: "2027-06-01T00:00:00Z",
          },
        ],
      } as Partial<MemoryItem>);
      append({ op: "write", item_id: it.id, actor: owner, scope_to: scope, item: it });
      // Refused elsewhere, and moved there and back: rows of the timeline's lanes and totals.
      if (k % 4 === 0)
        append({
          op: "write",
          item_id: it.id,
          actor: `person:h${k % 300}`,
          scope_to: `team:t${(k + 7) % TEAMS}`,
          decision: "deny",
          policy_id: `seed/refused/${k % 50}`,
        });
      if (k % 6 === 0)
        append({
          op: "lint",
          item_id: it.id,
          actor: owner,
          scope_to: scope,
          reason: `contradiction (warn): x; evidence: contradicts ${id(k - 1)}; quote`,
          policy_id: "test/lint/contradiction",
        });
    };
    for (let t = 0; t < TEAMS; t++)
      for (let k = 0; k < PER_TEAM; k++) write(`team:t${t}`, `person:p${k % 30}`);
    for (let p = 0; p < PERSONS; p++)
      for (let k = 0; k < PER_PERSON; k++) write(`person:p${p}`, `person:p${p}`);
    for (let p = 0; p < 1000; p++)
      insertWithhold(db, {
        id: id(7_000_000 + p),
        person: `person:w${p}`,
        target: "pause",
        level: "private",
        set_by: `person:w${p}`,
        set_at: "2026-11-01T09:00:00Z",
        set_seq: 0,
        agent: false,
      });
    for (let r = 0; r < READS; r++) {
      const read = append({
        op: "read",
        actor: `person:h${(r + 1) % 300}`,
        item_ids: [id(1 + r)],
      });
      db.prepare("INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)").run(
        read.id,
        1,
        id(1 + r),
        JSON.stringify({
          item_id: id(1 + r),
          policy_id: "test/read/grants",
          grants_used: [`grants[0]:person:h${(r + 1) % 300}`],
        }),
      );
    }
  });
  return db;
}

forEachBackend((backend) => {
  test("each statement of the smaller answers is planned as a seek, before and after statistics", async () => {
    const inner = await seeded(backend);
    const { db, ran } = recording(inner);
    let n = 0;
    const deps = {
      db,
      adapter: createFakeAdapter({ search: false }),
      policy: POLICY,
      newId: () => id(8_000_000 + ++n),
    };
    const plane = createPlane(deps);
    const answers = async () => {
      const findings = listFindings(deps, READER, AT);
      expect(findings.length).toBeGreaterThan(5);
      findingNow(db, findings[0]?.id as string);
      expect(listConflicts(deps, READER, AT).length).toBeGreaterThan(5);
      listSources(deps, READER, AT);
      expect(sourceLineage(deps, READER, "doc/1", AT).items.length).toBeGreaterThan(5);
      planSupersession(db, POLICY, READER, id(9), accessTime(db, AT));
      await plane.explainAbsent(READER, id(121), { at: AT, text: "note" });
      await plane.lint(READER, AT, "team:t3");
      await plane.listScopes(READER, AT);
      expect(disclosures(deps, READER, AT).entries.length).toBeGreaterThan(5);
      // A page of the timeline by each way it is asked for, and its counts.
      const page = timeline(deps, READER, AT, { limit: 20, counts: true, order: "newest" });
      expect(page.entries).toHaveLength(20);
      expect(page.counts?.hours).toBeDefined();
      for (const filter of [
        { scope: "team:t3" },
        { scope: "team:t4" },
        { op: "lint", actor: "person:p3" },
        { decisions: ["deny", "ask"] },
        { item_id: id(121) },
      ])
        timeline(deps, READER, AT, { limit: 20, filter });
      const some = page.entries.map((e) => e.shown);
      timeline(deps, READER, AT, { event_ids: some.map((e) => e.id) });
      timeline(deps, READER, AT, {
        seqs: some.map((e) => e.seq),
        before_id: some[3]?.id as string,
      });
    };
    const scans: string[] = [];
    for (const when of ["before statistics", "after"]) {
      // This log's own tables: on Postgres a bare ANALYZE takes in every other test's schema.
      if (when === "after") for (const table of TABLES) inner.exec(`ANALYZE ${table}`);
      ran.clear();
      await answers();
      expect(ran.size).toBeGreaterThan(15);
      for (const [sql, params] of ran) {
        const text = sql.replace(/\s+/g, " ").trim();
        if (SCANS.some(([allowed]) => allowed.test(text))) continue;
        for (const table of walked(inner, sql, params)) scans.push(`${when}: ${table}: ${text}`);
      }
    }
    expect(scans).toEqual([]);
  }, 120_000);
});

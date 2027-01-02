// What the policy history reads (GV54 item 15, closed by card GV59d4's lanes):
// the recorded changes its viewer is shown and no other gate event, however
// many the log holds. Counted, on SQLite and embedded Postgres.
import { expect, test } from "vitest";
import type { Db, Param } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import {
  DEFAULT_AUDIT_SCOPE,
  MEMBERSHIP_CHANGE_ID,
  POLICY_CHANGE_ID,
  policyHistory,
  recordMembershipsNow,
  recordPolicyNow,
} from "../../../src/plane/governance.ts";
import { fillTimeline } from "../../../src/plane/timeline-table.ts";
import type { MemoryEvent } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, id, testPolicy } from "./helpers.ts";

const auditor = { id: "person:aud", memberships: [DEFAULT_AUDIT_SCOPE] };
const MEMBER = { id: "person:b", memberships: ["team:y"] };

/** A log of three recorded changes, two of memberships, among `others` gate events that name their rule in words. */
function governed(db: Db, others: number) {
  migrate(db);
  let n = 0;
  const newId = () => id(++n);
  const gates = (count: number) =>
    db.transaction(() => {
      for (let i = 0; i < count; i++)
        appendEvent(db, {
          ...{ id: newId(), ts: AT, op: "gate", item_id: null, actor: "person:omar" },
          ...{ scope_from: null, scope_to: null, decision: "deny", policy_id: "engram/other" },
          reason: `names ${POLICY_CHANGE_ID} in its words, as a gate event of any rule may`,
          schema_version: 1,
        });
    });
  const by = { recorder: "person:omar", at: AT, newId };
  const policy = (name: string) => recordPolicyNow(db, { policy: testPolicy({ id: name }), ...by });
  const members = (actors: readonly string[], scope: string) =>
    recordMembershipsNow(db, {
      configured: new Map(
        actors.map((a) => [a, [{ level: "person", memberships: [scope], source: "user" }]]),
      ),
      ...{ policy: testPolicy(), files: ["key file"], ...by },
    });
  policy("first");
  members(["person:a"], "team:x");
  gates(others / 2);
  policy("second");
  members(["person:a", MEMBER.id], "team:y");
  gates(others / 2);
}

/** `db`, keeping each statement asked, its parameters and how many rows it gave. */
function counted(db: Db) {
  const asked: { sql: string; params: Param[]; rows: number }[] = [];
  const prepare: Db["prepare"] = (sql) => {
    const s = db.prepare(sql);
    return {
      run: (...p) => s.run(...p),
      get: (...p) => {
        const row = s.get(...p);
        asked.push({ sql, params: p, rows: row === undefined ? 0 : 1 });
        return row;
      },
      all: (...p) => {
        const rows = s.all(...p);
        asked.push({ sql, params: p, rows: rows.length });
        return rows;
      },
    };
  };
  return { handle: Object.assign(Object.create(db) as Db, { prepare }), asked };
}

forEachBackend((backend) => {
  test("the policy history reads as many rows over 5,000 other gate events as over 100, and goes over none of them", () => {
    const cost = (others: number) => {
      const db = backend.open();
      governed(db, others);
      expect(fillTimeline(db)).toBe(true);
      const recorded = db
        .prepare("SELECT body FROM events ORDER BY seq")
        .all()
        .map((r) => JSON.parse(String(r.body)) as MemoryEvent)
        .filter((e) => [POLICY_CHANGE_ID, MEMBERSHIP_CHANGE_ID].includes(e.policy_id));
      const answers = [auditor, MEMBER].map((viewer) => {
        const { handle, asked } = counted(db);
        const seqs = policyHistory(handle, viewer).changes.map((c) => c.seq);
        return { seqs, asked };
      });
      expect(answers[0]?.seqs).toEqual(recorded.map((e) => e.seq));
      // The one change that is this member's own.
      expect(answers[1]?.seqs).toEqual([recorded.at(-1)?.seq]);
      // Planned as on a large table: Postgres reads a small one whole otherwise.
      if (db.dialect === "postgres") db.exec("SET enable_seqscan = off");
      return answers.map(({ asked }) =>
        asked.map(({ sql, params, rows }) => {
          const plan = db
            .prepare(`${db.dialect === "sqlite" ? "EXPLAIN QUERY PLAN" : "EXPLAIN"} ${sql}`)
            .all(...params)
            .map((r) => String(r.detail ?? r["QUERY PLAN"]))
            .join("\n");
          expect(plan, sql).not.toMatch(/SCAN (?:e|events|l|timeline_lanes)\b|Seq Scan on events/);
          return [sql, rows];
        }),
      );
    };
    const few = cost(100);
    expect(cost(5_000)).toEqual(few);
    for (const asked of few)
      expect(asked.reduce((n, [, rows]) => n + Number(rows), 0)).toBeLessThan(12);
  }, 60_000);
});

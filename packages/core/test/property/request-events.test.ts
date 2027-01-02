// Card GV59d2 (ADR 0078), from its review: what request-events.ts gives the
// queue is enough, whatever the log holds. The oracle is the queue of every
// event (approvals.ts approvalQueue, itself held to the code before the
// card). For every set of scopes, the requests read for them are that queue's
// in them, field for field, closed ones by the very event that closed them,
// and the pending ones when only those are asked for; for every item, its
// requests are that queue's of it.
//
// The events are appended as they are drawn, not made by the plane, so the
// log holds what a plane would seldom write in a row: moves and rewrites
// under any version, promotions in place, of items naming another as their
// source among them, which close nothing of the other's (card GV73), and into
// a new version with the retirement of its source that is appended with one,
// refusals and expiries into any target, evictions, erasures, asks,
// and times that run back. On SQLite and embedded Postgres.
//
// ENGRAM_REQUEST_EVENTS_RUNS sets the run count (Postgres: backend.runs of it).
import fc from "fast-check";
import { expect, test } from "vitest";
import { allEvents, appendEvent } from "../../src/events.ts";
import { approvalQueue } from "../../src/plane/approvals.ts";
import { requestsIn, requestsOn } from "../../src/plane/request-events.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import * as before from "../helpers/approvals-before/approvals.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_REQUEST_EVENTS_RUNS ?? 400);
const SCOPES = ["team:a", "team:b", "person:dana", "org"] as const;
const POLICY: Policy = {
  ...testPolicy(),
  approval: {
    routes: [
      { scope: "team", approvers: ["person:x"], expires_after: 100 },
      { scope: "org", approvers: ["person:x"], expires_after: 1_000 },
    ],
  },
};
const ops = [
  ...["write", "write", "write", "move", "move", "promote", "widen"],
  ...["deny", "deny", "retire", "erase", "evict", "ask", "ask"],
] as const;
const arbStep = fc.record({
  op: fc.constantFrom(...ops),
  n: fc.constantFrom(1, 1, 1, 2, 3),
  scope: fc.integer({ min: 0, max: SCOPES.length - 1 }),
  candidate: fc.boolean(),
  bump: fc.constantFrom(0, 0, 1, 1, -1),
  from: fc.integer({ min: 0, max: 3 }),
  rule: fc.integer({ min: 0, max: 2 }),
  dt: fc.constantFrom(0, 0, 60, -50, 2_000),
});
type Step = typeof arbStep extends fc.Arbitrary<infer T> ? T : never;

/** Appends `steps` and gives the time of the last. */
function play(db: Parameters<typeof appendEvent>[0], steps: readonly Step[]): number {
  const now = new Map<number, MemoryItem>();
  let [seq, fresh, t] = [0, 0, Date.parse("2026-10-25T12:00:00Z")];
  const append = (e: Partial<MemoryEvent> & Pick<MemoryEvent, "op" | "item_id" | "decision">) =>
    appendEvent(db, {
      ...{ id: id(500_000 + ++seq), ts: new Date(t).toISOString(), actor: "person:p" },
      ...{ scope_from: null, scope_to: null, reason: "drawn", policy_id: "drawn" },
      schema_version: 1,
      ...e,
    } as MemoryEvent);
  for (const s of steps) {
    t += s.dt * 1_000;
    const was = now.get(s.n);
    const scope = SCOPES[s.scope] as string;
    if (s.op === "write" || (s.op === "move" && was !== undefined)) {
      const next = item(s.n, {
        scope: s.op === "move" ? scope : (was?.scope ?? scope),
        owner: "person:dana",
        status: s.candidate ? "candidate" : "active",
        version: Math.max(1, (was?.version ?? 1) + s.bump),
        lineage: s.from > 0 && s.from !== s.n ? [id(s.from)] : [],
      });
      now.set(s.n, next);
      const op = s.rule > 0 ? "write" : "update";
      append({ op, item_id: next.id, scope_to: next.scope, decision: "allow", item: next });
      continue;
    }
    if (was === undefined) continue;
    const at = { item_id: was.id, scope_from: was.scope };
    const gone = () => now.set(s.n, { ...was, status: "retired" } as MemoryItem);
    switch (s.op) {
      case "promote": {
        const next = { ...was, status: "active", version: was.version + 1 } as MemoryItem;
        now.set(s.n, next);
        append({ op: "promote", ...at, scope_to: was.scope, decision: "allow", item: next });
        break;
      }
      case "widen": {
        const next = {
          ...{ ...was, id: id(1_000 + ++fresh), scope, status: "active" },
          ...{ version: was.version + 1, lineage: [was.id, ...was.lineage] },
        } as MemoryItem;
        const to = { scope_from: was.scope, scope_to: scope, decision: "allow" as const };
        append({ op: "promote", item_id: next.id, ...to, item: next });
        append({
          ...{ op: "retire", item_id: was.id, ...to, policy_id: "test/promotion/superseded" },
          reason: `superseded by ${next.id}, its promotion to a semantic item in ${scope}`,
        });
        gone();
        break;
      }
      case "deny": {
        const rules = ["engram/approval/expired", "engram/approval/refused", "another/rule"];
        const policy_id = rules[s.rule] as string;
        const scope_to = s.candidate ? was.scope : scope;
        append({ op: "promote", ...at, scope_to, decision: "deny", policy_id });
        break;
      }
      case "retire":
        append({
          op: "retire",
          ...at,
          scope_to: s.candidate ? null : was.scope,
          decision: "allow",
        });
        gone();
        break;
      case "evict":
        append({ op: "evict", ...at, decision: "allow" });
        gone();
        break;
      case "erase":
        append({ op: "retire", ...at, decision: "allow", policy_id: "engram/offboard/erase" });
        now.delete(s.n);
        break;
      case "ask":
        append({ op: "gate", ...at, scope_to: scope, decision: "ask" });
        break;
    }
  }
  return t;
}

const NAME =
  "the requests read for some scopes, or an item, are the queue of every event's in them";
forEachBackend((backend) => {
  test(NAME, () => {
    // What was drawn: requests, those closed, and those whose item lies outside the scopes asked for.
    const seen = { requests: 0, closed: 0, elsewhere: 0, named: 0, made: 0 };
    fc.assert(
      fc.property(fc.array(arbStep, { minLength: 3, maxLength: 14 }), (steps) => {
        const db = backend.migrated();
        try {
          const at = new Date(play(db, steps) + 500_000).toISOString();
          const log = allEvents(db);
          const every = approvalQueue(POLICY, log, at);
          expect(every).toEqual(before.approvalQueue(POLICY, log, at));
          const lies = new Map(
            db
              .prepare("SELECT id, scope FROM items")
              .all()
              .map((r) => [String(r.id), String(r.scope)]),
          );
          for (let mask = 1; mask < 2 ** SCOPES.length; mask++) {
            const scopes = SCOPES.filter((_, i) => (mask & (1 << i)) !== 0) as readonly string[];
            const want = every.filter((r) => scopes.includes(r.scope));
            expect(requestsIn(db, POLICY, { scopes }, at).requests, `${scopes}`).toEqual(want);
            const waiting = requestsIn(db, POLICY, { scopes, standing: true }, at).requests;
            expect(
              waiting.filter((r) => r.state === "pending"),
              `waiting in ${scopes}`,
            ).toEqual(want.filter((r) => r.state === "pending"));
            seen.elsewhere += want.filter(
              (r) => !scopes.includes(lies.get(r.item_id) ?? ""),
            ).length;
          }
          for (const n of [1, 2, 3])
            expect(requestsOn(db, POLICY, [id(n)], at)).toEqual(
              every.filter((r) => r.item_id === id(n)),
            );
          // A request is closed by an event of its own item, or by the promotion
          // that its item's retirement comes straight after.
          const at2 = new Map(log.map((e, i) => [e.id, i]));
          for (const r of every) {
            const i = at2.get(r.closed_by ?? "");
            if (i === undefined || log[i]?.item_id === r.item_id) continue;
            expect(log[i + 1]).toMatchObject({ op: "retire", item_id: r.item_id });
            seen.made++;
          }
          seen.named += log.filter(
            (e) =>
              e.op === "promote" &&
              e.scope_from === e.scope_to &&
              every.some((r) => r.item_id === e.item?.lineage[0] && r.state === "pending"),
          ).length;
          seen.requests += every.length;
          seen.closed += every.filter((r) => r.state !== "pending").length;
        } finally {
          db.close();
        }
      }),
      { numRuns: backend.runs(RUNS), seed: seedFor(NAME) },
    );
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
  }, 900_000);
});

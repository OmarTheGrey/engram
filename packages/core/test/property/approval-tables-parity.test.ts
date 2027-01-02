// Card GV59d2 (ADR 0078): the approval queue's tables change no decision, event
// or answer. The same generated history, offboardings whose store fails among
// it, on a log that keeps the tables, on one whose Engram does not know them,
// which answers by going over the log, and on one that gets them half way and
// is filled a few events at a time between the acts.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { keepDigestKey } from "../../src/crypto/digest-key.ts";
import type { Db } from "../../src/db/db.ts";
import { forwardPrefetch, forwardSnapshot } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { allEvents, appendEvent, currentItems, rebuild } from "../../src/events.ts";
import { itemById } from "../../src/items.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { approvalsReady } from "../../src/plane/approval-events.ts";
import { fillApprovals } from "../../src/plane/approval-fill.ts";
import { Evidence } from "../../src/plane/evidence.ts";
import { offboard } from "../../src/plane/offboard.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = 60;

/** An Engram that does not know the tables. */
function older(db: Db, on: () => boolean = () => true): Db {
  return {
    dialect: db.dialect,
    exec: (s) => db.exec(s),
    prepare: (s) => {
      if (on() && /name = 'approval_events'/.test(s))
        return {
          get: () => ({ n: 0 }),
          all: () => [{ n: 0 }],
          run: () => ({ changes: 0 }),
        } as never;
      return db.prepare(s);
    },
    transaction: (f, o) => db.transaction(f, o),
    ...forwardSnapshot(db),
    ...forwardPrefetch(db),
    close: () => db.close(),
  };
}

const policyOf = (shred: boolean): Policy => {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({
      ...r,
      confidence_floor: 0.1,
      forbidden_classes: [],
      requires_review: r.scope !== "team",
    })),
    promotion: { ...base.promotion, episodic_to_semantic: { confirmations: 2, or_review: true } },
    approval: {
      routes: [
        { scope: "person", approvers: ["owner"], expires_after: 86_400 },
        { scope: "team", approvers: ["person:omar", "person:bob"], expires_after: 86_400 },
        { scope: "org", approvers: ["person:omar"], expires_after: 172_800 },
      ],
    },
    ...(shred ? { erasure: { mode: "shred" } } : {}),
  } as Policy;
};
const actor = (n: string) => ({
  id: `person:${n}`,
  level: "person" as const,
  memberships: [`person:${n}`, "team:platform", "team:other", "role:lead", "org"],
  source: "user" as const,
});
const SCOPES = ["team:platform", "team:other", "role:lead", "person:self", "org"];
const CONTENTS = [
  "the window is Tuesday",
  "The  window is Tuesday ",
  "the\uFEFFwindow is Tuesday",
  "two approvals",
  "\ud83d half",
];
const PEOPLE = ["ada", "bob", "dana", "omar"];
const at = (d: number) => new Date(Date.parse(AT) + d * 1000).toISOString();

const n = fc.integer({ min: 1, max: 6 });
const w4 = fc.nat(3);
const s5 = fc.nat(4);
type Op =
  | {
      k: "write";
      n: number;
      w: number;
      s: number;
      c: number;
      bump: boolean;
      cls: number;
      conf: number;
      from: number;
    }
  | { k: "promote"; n: number; w: number; s: number; review: boolean }
  | { k: "refuse"; n: number; w: number }
  | { k: "expire"; w: number; s: number }
  | { k: "offboard"; w: number; to: number; fail: boolean }
  | { k: "evict"; n: number }
  | { k: "later"; s: number }
  | { k: "read"; w: number };
const c = <T>(x: T) => fc.constant(x);
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 14,
    arbitrary: fc.record({
      k: c("write" as const),
      n,
      w: w4,
      s: fc.constantFrom(0, 0, 0, 1, 2, 3, 3, 3, 4),
      c: fc.constantFrom(0, 0, 0, 1, 2, 3, 4),
      bump: fc.boolean(),
      cls: fc.nat(2),
      conf: fc.constantFrom(0.05, 0.9, 0.9, 0.9),
      from: n,
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({ k: c("promote" as const), n, w: w4, s: s5, review: fc.boolean() }),
  },
  { weight: 2, arbitrary: fc.record({ k: c("refuse" as const), n, w: w4 }) },
  { weight: 1, arbitrary: fc.record({ k: c("expire" as const), w: w4, s: s5 }) },
  {
    weight: 2,
    arbitrary: fc.record({ k: c("offboard" as const), w: w4, to: w4, fail: fc.boolean() }),
  },
  { weight: 1, arbitrary: fc.record({ k: c("evict" as const), n }) },
  { weight: 1, arbitrary: fc.record({ k: c("later" as const), s: fc.constantFrom(3600, 90_000) }) },
  { weight: 1, arbitrary: fc.record({ k: c("read" as const), w: w4 }) },
);

function world(db: Db, shred: boolean, keyed: boolean) {
  migrate(db);
  if (keyed) keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) });
  let next = 0;
  const state = { fail: false, now: 0 };
  const inner = createFakeAdapter();
  const adapter = Object.assign(Object.create(inner), {
    delete: async (r: never) => {
      if (state.fail) throw new Error("store down");
      return inner.delete(r);
    },
    deleteIf: async (...a: Parameters<NonNullable<typeof inner.deleteIf>>) => {
      if (state.fail) throw new Error("the store is down");
      return (inner as Required<typeof inner>).deleteIf(...a);
    },
  }) as typeof inner;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: policyOf(shred),
    newId: () => id(900_000 + ++next),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "rv" }) } : {}),
  };
  return { db, deps, plane: createPlane(deps), state };
}
type W = ReturnType<typeof world>;

async function step(w: W, o: Op): Promise<unknown> {
  const { db, plane, deps, state } = w;
  const now = at(state.now);
  const who = actor(PEOPLE["w" in o ? o.w : 0] as string);
  const scopeOf = (s: number) => (SCOPES[s] === "person:self" ? who.id : (SCOPES[s] as string));
  try {
    switch (o.k) {
      case "later":
        state.now += o.s;
        return null;
      case "write": {
        const was = itemById(db, id(o.n));
        const by = was ? actor(was.owner.slice(7)) : who;
        const scope = SCOPES[o.s] === "person:self" ? by.id : (SCOPES[o.s] as string);
        return await plane.write(
          by,
          {
            ...item(o.n),
            scope,
            owner: was?.owner ?? by.id,
            class: o.cls === 1 ? "episodic" : "semantic",
            content: CONTENTS[o.c],
            confidence: o.conf,
            version: was ? was.version + (o.bump ? 1 : 0) : 1,
            lineage: o.from >= o.n ? [] : [id(o.from)],
            provenance: { ...item(o.n).provenance, actor: by.id },
          } as MemoryItem,
          now,
        );
      }
      case "promote": {
        const was = itemById(db, id(o.n));
        const to = o.s <= 1 && was ? was.scope : scopeOf(o.s);
        return await plane.promote(who, id(o.n), to, now, { review: o.review });
      }
      case "refuse":
        return await plane.refuse(who, id(o.n), "no", now);
      case "expire":
        return await plane.expireRequests(who, scopeOf(o.s), now);
      case "read":
        return await plane.read(who, { text: "window", at: now });
      case "evict": {
        const was = itemById(db, id(o.n));
        if (was?.status !== "active") return null;
        return appendEvent(db, {
          id: deps.newId(),
          ts: now,
          op: "evict",
          item_id: was.id,
          actor: "person:omar",
          scope_from: was.scope,
          scope_to: null,
          decision: "allow",
          reason: "over budget",
          policy_id: "test/retention",
          schema_version: 1,
        });
      }
      case "offboard": {
        state.fail = o.fail;
        const roles =
          o.to === o.w ? [] : [{ scope: "role:lead", successor: `person:${PEOPLE[o.to]}` }];
        return await offboard(deps, who, { person: who.id, roles }, now);
      }
    }
  } catch (e) {
    return `threw ${(e as Error).message}`;
  } finally {
    state.fail = false;
  }
}

async function asked(w: W) {
  const out: Record<string, unknown> = {};
  const now = at(w.state.now);
  for (const p of PEOPLE) {
    out[p] = await w.plane.approvals(actor(p), now);
    out[`${p} one`] = await w.plane.approvals(actor(p), now, [id(1), id(2), id(3)]);
  }
  for (const i of currentItems(w.db)) {
    const ev = new Evidence(w.deps, now);
    out[`c ${i.id}`] = ev
      .confirmations(i)
      .filter((x) => x.status === "active" || x.item_id === i.id);
    for (const s of SCOPES)
      out[`d ${i.id} ${s}`] = [ev.duplicate(i, s, "semantic"), ev.duplicate(i, s, "episodic")];
  }
  return JSON.stringify(out, null, 1);
}

forEachBackend((backend) => {
  for (const shred of [false, true])
    describe(`shred ${shred}`, () => {
      const name = `the same decisions and answers with the tables as without, before, during and after their fill${shred ? ", under shred" : ""}`;
      test(name, async () => {
        const seen = { conf: 0, partial: 0, midway: 0, offb: 0, asks: 0, former: 0 };
        await fc.assert(
          fc.asyncProperty(
            fc.array(arbOp, { minLength: 8, maxLength: 34 }),
            fc.boolean(),
            fc.integer({ min: 0, max: 12 }),
            fc.integer({ min: 1, max: 6 }),
            fc.array(fc.nat(2), { minLength: 40, maxLength: 40 }),
            async (ops, keyed, cut, size, pages) => {
              const live = world(backend.migrated(), shred, keyed);
              const step1 = world(older(backend.migrated()), shred, keyed);
              let old = true;
              const half = world(
                older(backend.migrated(), () => old),
                shred,
                keyed,
              );
              try {
                for (const [i, o] of ops.entries()) {
                  if (i === cut) old = false;
                  const r: string[] = [];
                  for (const w of [live, step1, half])
                    r.push(`${JSON.stringify(await step(w, o))}`);
                  expect(r[0], `op ${i} ${JSON.stringify(o)}`).toBe(r[1]);
                  expect(r[2], `half, op ${i} ${JSON.stringify(o)}`).toBe(r[1]);
                  if (!old) {
                    fillApprovals(half.db, { pages: pages[i] as number, rows: size });
                    if (!approvalsReady(half.db)) seen.midway++;
                  }
                  if (r[1]?.includes("kept after a store failure")) seen.partial++;
                  if (o.k === "offboard" && r[1]?.includes("items erased")) seen.offb++;
                  if (/[23456] confirmations/.test(r[1] as string)) seen.conf++;
                  const want = await asked(step1);
                  if (want.includes('"pending"')) seen.asks++;
                  expect(await asked(live), `asked after ${i} ${JSON.stringify(o)}`).toBe(want);
                  expect(await asked(half), `half asked after ${i}`).toBe(want);
                  expect(approvalsReady(live.db)).toBe(true);
                }
                seen.former += Number(
                  live.db.prepare("SELECT count(*) AS n FROM former_contents").get()?.n,
                );
                expect(JSON.stringify(allEvents(live.db))).toBe(
                  JSON.stringify(allEvents(step1.db)),
                );
                old = false;
                expect(fillApprovals(half.db, { rows: size }).done).toBe(true);
                expect(verifyProjection(live.db).first).toBeNull();
                expect(verifyProjection(half.db).first).toBeNull();
                const want = await asked(step1);
                expect(await asked(half)).toBe(want);
                rebuild(live.db);
                expect(await asked(live)).toBe(want);
              } finally {
                live.db.close();
                step1.db.close();
                half.db.close();
              }
            },
          ),
          {
            numRuns: backend.runs(RUNS),
            seed: seedFor(name),
            endOnFailure: true,
          },
        );
        // Postgres draws fewer histories, and a promotion by confirmations is the rarest thing in one.
        for (const [what, count] of Object.entries(seen))
          if (backend.name === "sqlite" || what !== "conf") expect(count, what).toBeGreaterThan(0);
      }, 900_000);
    });
});

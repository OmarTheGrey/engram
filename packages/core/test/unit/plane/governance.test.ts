// Acceptance for card GV32b (ADR 0073, decisions 13 and 17): the governors
// governed, the behaviour. On SQLite and embedded Postgres:
//
// - Opening under a changed policy appends one `gate` event
//   (`engram/policy/change`) naming the old and new sha256, the policy's id
//   and version and the actor who started the process, and replaces the
//   head; opening under the same policy appends none. A log with no head
//   takes the policy as its baseline, with no event.
// - A membership reread appends one event per changed actor
//   (`engram/membership/change`) naming the actor, what was added and what
//   was removed, and none when nothing changed; an actor no file names any
//   more is recorded with everything removed.
// - Under the plane option `governance: { record: true }` every event a call
//   appends carries the policy's sha256 and is version 3; without it every
//   event is byte for byte as before.
// - The hash chain detects an edited governance event and an edited
//   `policy_sha256`.
// - A membership change moves the reach epoch (card GV4), so a principal
//   snapshot taken before it is not served again.
// - policyHistory shows every change to an auditor and each actor's own
//   membership changes to that actor, nothing else.
// - A rolled-up read's stub keeps `policy_sha256` (card GV18), the text
//   index stands across a policy change (card GV10), and an item given at
//   version 3 is stored at the version that holds it (card GV32's review).
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { policySha256 } from "../../../src/audit/ropa.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents } from "../../../src/events.ts";
import { keepChain, stubMark } from "../../../src/log/chain.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import {
  type ConfiguredMemberships,
  type CredentialGrant,
  DEFAULT_AUDIT_SCOPE,
  MEMBERSHIP_CHANGE_ID,
  POLICY_CHANGE_ID,
  PROCESS_PRINCIPAL,
  parseGovernanceRecord,
  policyHistory,
  recordMemberships,
  recordMembershipsNow,
  recordPolicy,
  recordPolicyNow,
} from "../../../src/plane/governance.ts";
import { principalStats, reachEpoch, resolvePrincipal } from "../../../src/plane/principal.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryEvent, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { ed25519Check, fixedSigner, seededKeeper, setBodyAt } from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const LATER = "2026-10-26T12:00:00Z";

const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:platform"],
  source: "user",
};
const auditor: Actor = {
  id: "person:aud",
  level: "person",
  memberships: ["person:aud", DEFAULT_AUDIT_SCOPE],
  source: "user",
};

const grant = (
  memberships: string[],
  source: CredentialGrant["source"] = "user",
  level: CredentialGrant["level"] = "person",
): CredentialGrant => ({ level, memberships, source });

const ids = (start: number) => {
  let n = start;
  return () => id(++n);
};

function logOn(db: Db, seed = 32): Db {
  migrate(db);
  keepChain(db, seededKeeper(seed));
  return db;
}

const headRow = (db: Db, kind: string, subject: string) =>
  db
    .prepare("SELECT digest, state, seq FROM governance_heads WHERE kind = ? AND subject = ?")
    .get(kind, subject);

/** A plane over `db`, governed or not, with seeded ids. */
function planeOn(db: Db, policy: Policy, governed: boolean, seed: number) {
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: ids(seed),
    ...(governed ? { governance: { record: true as const } } : {}),
  };
  return { plane: createPlane(deps), deps };
}

/** The same operations on a plane: writes, a read, a grant change, a refused write. */
async function workload(plane: ReturnType<typeof createPlane>) {
  await plane.write(omar, item(1, { content: "alpha fact" }), AT);
  await plane.write(
    omar,
    item(2, { content: "labelled alpha", sensitivity: "private", schema_version: 2 }),
    AT,
  );
  await plane.write(omar, item(3, { scope: "team:elsewhere", content: "refused" }), AT);
  await plane.read(dana, { text: "alpha", at: AT });
  await plane.changeGrants(omar, id(1), { add: [{ to: "person:sam", mode: "read" }] }, AT);
}

forEachBackend((backend) => {
  describe("the policy recorded at open", () => {
    test("a log with no head takes the policy as its baseline, with no event", () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const r = recordPolicyNow(db, { policy, recorder: omar.id, at: AT, newId: ids(100) });
      expect(r).toEqual({ event: null, baseline: true, sha256: policySha256(policy) });
      expect(allEvents(db)).toHaveLength(0);
      const head = headRow(db, "policy", "policy");
      expect(String(head?.digest)).toBe(policySha256(policy));
      expect(Number(head?.seq)).toBe(-1);
    });

    test("opening under a changed policy appends one event; under the same one none", async () => {
      const db = logOn(backend.migrated());
      const first = testPolicy();
      const second = testPolicy({ id: "test-wider", version: 2 });
      recordPolicyNow(db, { policy: first, recorder: omar.id, at: AT, newId: ids(100) });
      expect(
        recordPolicyNow(db, { policy: first, recorder: omar.id, at: AT, newId: ids(110) }).event,
      ).toBeNull();
      const changed = await recordPolicy(db, {
        policy: second,
        recorder: PROCESS_PRINCIPAL,
        at: LATER,
        newId: ids(120),
      });
      const event = changed.event as MemoryEvent;
      expect(event).not.toBeNull();
      expect(allEvents(db)).toHaveLength(1);
      expect(event.op).toBe("gate");
      expect(event.decision).toBe("allow");
      expect(event.policy_id).toBe(POLICY_CHANGE_ID);
      expect(event.actor).toBe(PROCESS_PRINCIPAL);
      expect(event.item_id).toBeNull();
      expect(event.scope_from).toBeNull();
      expect(event.scope_to).toBeNull();
      expect(event.policy_sha256).toBe(policySha256(second));
      expect(event.schema_version).toBe(3);
      expect(event.reason).toContain(policySha256(first));
      expect(event.reason).toContain(policySha256(second));
      expect(event.reason).toContain("test-wider v2");
      expect(parseGovernanceRecord(event.reason)).toEqual({
        kind: "policy",
        from: policySha256(first),
        to: policySha256(second),
        policy_id: "test-wider",
        policy_version: 2,
      });
      const head = headRow(db, "policy", "policy");
      expect(String(head?.digest)).toBe(policySha256(second));
      expect(Number(head?.seq)).toBe(event.seq);
      expect(
        recordPolicyNow(db, { policy: second, recorder: omar.id, at: LATER, newId: ids(130) })
          .event,
      ).toBeNull();
      expect(allEvents(db)).toHaveLength(1);
      // Back to the first: a change again, from the second.
      const back = recordPolicyNow(db, {
        policy: first,
        recorder: omar.id,
        at: LATER,
        newId: ids(140),
      });
      expect(parseGovernanceRecord(back.event?.reason ?? "")).toMatchObject({
        from: policySha256(second),
        to: policySha256(first),
      });
      expect(verifyChain(db).first_break).toBeNull();
    });

    test("the text index stands across a policy change (card GV10)", async () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const { plane } = planeOn(db, policy, true, 200);
      recordPolicyNow(db, { policy, recorder: omar.id, at: AT, newId: ids(150) });
      await plane.write(omar, item(1, { content: "alpha fact" }), AT);
      const rows = () =>
        db
          .prepare("SELECT item_id, scope, sealed FROM item_text_rows ORDER BY item_id")
          .all()
          .map((r) => JSON.stringify(r));
      const before = rows();
      expect(before.length).toBeGreaterThan(0);
      const changed = recordPolicyNow(db, {
        policy: testPolicy({ id: "other" }),
        recorder: omar.id,
        at: LATER,
        newId: ids(160),
      });
      expect(changed.event?.reason).toContain("the text index stands");
      expect(rows()).toEqual(before);
    });
  });

  describe("memberships recorded at a reread", () => {
    const configured = (entries: Record<string, CredentialGrant[]>): ConfiguredMemberships =>
      new Map(Object.entries(entries));

    test("the first reread is the baseline; one event per changed actor after; none when unchanged", async () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const base = configured({
        [omar.id]: [grant(["person:omar"])],
        [dana.id]: [grant(["person:dana", "team:platform"])],
      });
      const r0 = recordMembershipsNow(db, {
        configured: base,
        recorder: PROCESS_PRINCIPAL,
        policy,
        files: ["key file"],
        at: AT,
        newId: ids(300),
      });
      expect(r0).toEqual({ events: [], baseline: true });
      expect(allEvents(db)).toHaveLength(0);
      expect(
        recordMembershipsNow(db, {
          configured: base,
          recorder: PROCESS_PRINCIPAL,
          policy,
          files: ["key file"],
          at: AT,
          newId: ids(310),
        }).events,
      ).toEqual([]);
      // Omar gains team:platform, dana is unchanged (her grants reordered), sam is new.
      const r1 = await recordMemberships(db, {
        configured: configured({
          [omar.id]: [grant(["team:platform", "person:omar"])],
          [dana.id]: [grant(["team:platform", "person:dana", "person:dana"])],
          "agent:sam": [grant(["person:omar"], "model", "role")],
        }),
        recorder: omar.id,
        policy,
        files: ["key file", "subjects file"],
        at: LATER,
        newId: ids(320),
      });
      expect(r1.baseline).toBe(false);
      expect(r1.events.map((e) => parseGovernanceRecord(e.reason))).toEqual([
        {
          kind: "membership",
          subject: "agent:sam",
          added: ["person:omar"],
          removed: [],
          levels: { from: [], to: ["role"] },
          sources: { from: [], to: ["model"] },
          files: ["key file", "subjects file"],
        },
        {
          kind: "membership",
          subject: omar.id,
          added: ["team:platform"],
          removed: [],
          levels: { from: ["person"], to: ["person"] },
          sources: { from: ["user"], to: ["user"] },
          files: ["key file", "subjects file"],
        },
      ]);
      for (const e of r1.events) {
        expect(e.op).toBe("gate");
        expect(e.policy_id).toBe(MEMBERSHIP_CHANGE_ID);
        expect(e.actor).toBe(omar.id);
        expect(e.policy_sha256).toBe(policySha256(policy));
        expect(e.schema_version).toBe(3);
      }
      expect(r1.events[1]?.reason).toContain(
        `the memberships configured for ${omar.id} changed at a reread of the key file, subjects file: added team:platform; removed nothing; recorded by ${omar.id}`,
      );
      // Dana leaves every file: recorded with everything removed; again, nothing.
      const without = configured({
        [omar.id]: [grant(["team:platform", "person:omar"])],
        "agent:sam": [grant(["person:omar"], "model", "role")],
      });
      const r2 = recordMembershipsNow(db, {
        configured: without,
        recorder: omar.id,
        policy,
        files: ["key file"],
        at: LATER,
        newId: ids(330),
      });
      expect(r2.events.map((e) => parseGovernanceRecord(e.reason))).toEqual([
        expect.objectContaining({
          subject: dana.id,
          added: [],
          removed: ["person:dana", "team:platform"],
          levels: { from: ["person"], to: [] },
        }),
      ]);
      expect(
        recordMembershipsNow(db, {
          configured: without,
          recorder: omar.id,
          policy,
          files: ["key file"],
          at: LATER,
          newId: ids(340),
        }).events,
      ).toEqual([]);
      // A source change alone (a model key beside a user key) is a change.
      const r3 = recordMembershipsNow(db, {
        configured: configured({
          [omar.id]: [grant(["team:platform", "person:omar"]), grant(["person:omar"], "model")],
          "agent:sam": [grant(["person:omar"], "model", "role")],
        }),
        recorder: omar.id,
        policy,
        files: ["key file"],
        at: LATER,
        newId: ids(350),
      });
      expect(r3.events).toHaveLength(1);
      expect(r3.events[0]?.reason).toContain("source user to model, user");
      expect(verifyChain(db).first_break).toBeNull();
    });

    test("a baseline of no one is taken once: the first actor added after it is recorded", () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const reread = (who: Record<string, CredentialGrant[]>, seed: number) =>
        recordMembershipsNow(db, {
          configured: configured(who),
          recorder: PROCESS_PRINCIPAL,
          policy,
          files: ["key file"],
          at: AT,
          newId: ids(seed),
        });
      expect(reread({}, 360)).toEqual({ events: [], baseline: true });
      expect(reread({}, 365)).toEqual({ events: [], baseline: false });
      const added = reread({ [omar.id]: [grant(["person:omar"])] }, 370);
      expect(added.baseline).toBe(false);
      expect(added.events.map((e) => parseGovernanceRecord(e.reason))).toEqual([
        expect.objectContaining({ subject: omar.id, added: ["person:omar"], removed: [] }),
      ]);
    });

    test("each head is found by its primary key, never a scan of the table", () => {
      const db = logOn(backend.migrated());
      // Planned as on a large table: Postgres reads a table of one page whole otherwise.
      if (db.dialect === "postgres") db.exec("SET enable_seqscan = off");
      const plan = (sql: string, params: string[]) =>
        db
          .prepare(`${db.dialect === "sqlite" ? "EXPLAIN QUERY PLAN" : "EXPLAIN"} ${sql}`)
          .all(...params)
          .map((r) => String(r.detail ?? r["QUERY PLAN"]))
          .join("\n");
      const one = plan(
        "SELECT digest, state, seq FROM governance_heads WHERE kind = ? AND subject = ?",
        ["policy", "policy"],
      );
      const range = plan("SELECT subject, digest, state FROM governance_heads WHERE kind = ?", [
        "membership",
      ]);
      const sqlite = db.dialect === "sqlite";
      expect(one).toMatch(
        sqlite
          ? /SEARCH governance_heads .*\(kind=\? AND subject=\?\)/
          : /Index Cond: .*kind.*subject/,
      );
      expect(range).toMatch(
        sqlite ? /SEARCH governance_heads .*\(kind=\?\)/ : /Index Cond: .*kind/,
      );
    });

    test("a membership change moves the reach epoch: a snapshot taken before it is not served again (card GV4)", async () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const { plane } = planeOn(db, policy, true, 400);
      await plane.write(omar, item(1), AT);
      recordMembershipsNow(db, {
        configured: new Map([[omar.id, [grant(["person:omar"])]]]),
        recorder: omar.id,
        policy,
        files: ["key file"],
        at: AT,
        newId: ids(410),
      });
      resolvePrincipal(db, policy, omar);
      resolvePrincipal(db, policy, omar);
      const warm = principalStats(db);
      expect(warm.hits).toBe(1);
      const r = recordMembershipsNow(db, {
        configured: new Map([[omar.id, [grant(["person:omar", "team:platform"])]]]),
        recorder: omar.id,
        policy,
        files: ["key file"],
        at: LATER,
        newId: ids(420),
      });
      const event = r.events[0] as MemoryEvent;
      expect(reachEpoch(db)).toBe(event.seq);
      resolvePrincipal(db, policy, omar);
      expect(principalStats(db).hits).toBe(warm.hits);
    });
  });

  describe("the policy's sha256 on every decision event under the option", () => {
    test("governed events name the policy at version 3; ungoverned ones are byte for byte as before", async () => {
      const policy = testPolicy();
      const plain = logOn(backend.migrated(), 7);
      const governed = logOn(backend.migrated(), 7);
      await workload(planeOn(plain, policy, false, 500).plane);
      await workload(planeOn(governed, policy, true, 500).plane);
      const a = allEvents(plain);
      const b = allEvents(governed);
      expect(b).toHaveLength(a.length);
      expect(a.length).toBeGreaterThanOrEqual(5);
      for (const [i, e] of a.entries()) {
        expect(e).not.toHaveProperty("policy_sha256");
        expect(e.schema_version).toBeLessThan(3);
        const g = b[i] as MemoryEvent;
        expect(g.policy_sha256).toBe(policySha256(policy));
        expect(g.schema_version).toBe(3);
        // Every other field the same (the item at its own version).
        const { policy_sha256: _p, schema_version: _v, ...rest } = g;
        const { schema_version: _w, ...plainRest } = e;
        expect(rest).toEqual(plainRest);
      }
      expect(a.map((e) => e.decision)).toContain("deny");
      // The ungoverned log's stored bodies hold no policy_sha256 key.
      for (const row of plain.prepare("SELECT body FROM events").all())
        expect(String(row.body)).not.toContain("policy_sha256");
      expect(verifyChain(governed).first_break).toBeNull();
    });

    test("a plane without the option called inside a governed plane's call borrows no stamp", async () => {
      const db = logOn(backend.migrated());
      const scratch = logOn(backend.migrated(), 8);
      const policy = testPolicy();
      const inner = planeOn(scratch, testPolicy({ id: "scratch" }), false, 600).plane;
      const outer = planeOn(db, policy, true, 650);
      // A governed call whose adapter write runs the ungoverned plane's write.
      const adapter = createFakeAdapter();
      const nested = createPlane({
        ...outer.deps,
        adapter: {
          ...adapter,
          write: async (it) => {
            await inner.write(omar, item(9), AT);
            return adapter.write(it);
          },
        },
      });
      await nested.write(omar, item(1), AT);
      expect(allEvents(db)[0]?.policy_sha256).toBe(policySha256(policy));
      expect(allEvents(scratch)[0]).not.toHaveProperty("policy_sha256");
    });
  });

  describe("the hash chain over governance", () => {
    test("an edited governance event and an edited policy_sha256 are detected", async () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const { plane } = planeOn(db, policy, true, 700);
      recordPolicyNow(db, { policy, recorder: omar.id, at: AT, newId: ids(710) });
      await plane.write(omar, item(1), AT);
      const change = recordPolicyNow(db, {
        policy: testPolicy({ id: "next" }),
        recorder: omar.id,
        at: LATER,
        newId: ids(720),
      }).event as MemoryEvent;
      expect(verifyChain(db).first_break).toBeNull();
      const write = allEvents(db)[0] as MemoryEvent;
      // An edited reason of the governance event.
      setBodyAt(db, change.seq, { ...change, reason: change.reason.replace("next", "nexu") });
      expect(verifyChain(db).first_break).not.toBeNull();
      setBodyAt(db, change.seq, change);
      expect(verifyChain(db).first_break).toBeNull();
      // An edited policy_sha256 of a decision event.
      setBodyAt(db, write.seq, { ...write, policy_sha256: "1".repeat(64) });
      expect(verifyChain(db).first_break).not.toBeNull();
      setBodyAt(db, write.seq, write);
      expect(verifyChain(db).first_break).toBeNull();
    });

    test("a rolled-up read's stub keeps policy_sha256 (card GV18)", async () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const { plane } = planeOn(db, policy, true, 800);
      await plane.write(omar, item(1, { content: "alpha fact" }), AT);
      const read = await plane.read(omar, { text: "alpha", at: AT });
      const cut = rollupReads(db, {
        at: AT,
        signer: fixedSigner(),
        verify: ed25519Check,
        write: () => undefined,
      });
      expect(cut.n).toBe(1);
      const stub = allEvents(db).find((e) => e.id === read.event.id) as MemoryEvent;
      expect(stubMark(stub)).not.toBeNull();
      expect(stub.policy_sha256).toBe(policySha256(policy));
      expect(stub.schema_version).toBe(3);
      expect(verifyChain(db).first_break).toBeNull();
    });
  });

  describe("the history", () => {
    test("an auditor sees every change; an actor its own membership changes; anyone else nothing", () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      recordPolicyNow(db, { policy, recorder: omar.id, at: AT, newId: ids(900) });
      recordMembershipsNow(db, {
        configured: new Map([[omar.id, [grant(["person:omar"])]]]),
        recorder: omar.id,
        policy,
        files: ["key file"],
        at: AT,
        newId: ids(910),
      });
      const next = testPolicy({ id: "next" });
      const p = recordPolicyNow(db, {
        policy: next,
        recorder: omar.id,
        at: LATER,
        newId: ids(920),
      });
      const m = recordMembershipsNow(db, {
        configured: new Map([
          [omar.id, [grant(["person:omar", "team:platform"])]],
          [dana.id, [grant(["person:dana"])]],
        ]),
        recorder: omar.id,
        policy: next,
        files: ["key file"],
        at: LATER,
        newId: ids(930),
      });
      expect(m.events).toHaveLength(2);
      const all = policyHistory(db, auditor);
      expect(all.auditor).toBe(true);
      expect(all.audit_scope).toBe(DEFAULT_AUDIT_SCOPE);
      expect(all.policy).toEqual({ sha256: policySha256(next), seq: p.event?.seq });
      expect(all.changes.map((c) => [c.change.kind, c.seq])).toEqual([
        ["policy", p.event?.seq],
        ["membership", m.events[0]?.seq],
        ["membership", m.events[1]?.seq],
      ]);
      expect(all.changes[0]?.recorded_by).toBe(omar.id);
      expect(all.changes[0]?.policy_sha256).toBe(policySha256(next));
      const mine = policyHistory(db, dana);
      expect(mine.auditor).toBe(false);
      expect(mine.policy).toBeNull();
      expect(mine.changes.map((c) => c.change)).toEqual([
        expect.objectContaining({ kind: "membership", subject: dana.id, added: ["person:dana"] }),
      ]);
      const stranger: Actor = { ...dana, id: "person:lee", memberships: ["person:lee"] };
      expect(policyHistory(db, stranger).changes).toEqual([]);
      // Another audit scope named by the opener.
      expect(policyHistory(db, auditor, { auditScope: "team:audit" }).auditor).toBe(false);
      // The history appends nothing.
      expect(allEvents(db)).toHaveLength(3);
    });

    test("a record is read back whatever its actor id holds", () => {
      const db = logOn(backend.migrated());
      const policy = testPolicy();
      const odd = 'agent:x"}] [record {"kind":"policy"}]';
      recordMembershipsNow(db, {
        configured: new Map([["person:base", [grant(["person:base"])]]]),
        recorder: odd,
        policy,
        files: ["key file"],
        at: AT,
        newId: ids(950),
      });
      const r = recordMembershipsNow(db, {
        configured: new Map([
          ["person:base", [grant(["person:base"])]],
          [odd, [grant(["person:base"])]],
        ]),
        recorder: odd,
        policy,
        files: ["key file"],
        at: AT,
        newId: ids(960),
      });
      expect(parseGovernanceRecord(r.events[0]?.reason ?? "")).toMatchObject({
        kind: "membership",
        subject: odd,
      });
    });
  });

  describe("an item given at version 3", () => {
    test("is stored at the version that holds it (card GV32's final review)", async () => {
      const db = logOn(backend.migrated());
      const { plane } = planeOn(db, testPolicy(), false, 1000);
      const w = await plane.write(omar, item(1, { schema_version: 3 as never }), AT);
      expect(w.event.decision).toBe("allow");
      expect(w.item?.schema_version).toBe(1);
      expect(w.event.schema_version).toBe(1);
      const labelled = await plane.write(
        omar,
        item(2, { sensitivity: "private", schema_version: 3 as never }),
        AT,
      );
      expect(labelled.item?.schema_version).toBe(2);
      expect(labelled.event.schema_version).toBe(2);
      // At 1 or 2 a caller's version is kept (card GV9).
      const kept = await plane.write(omar, item(3, { schema_version: 2 }), AT);
      expect(kept.item?.schema_version).toBe(2);
    });
  });
});

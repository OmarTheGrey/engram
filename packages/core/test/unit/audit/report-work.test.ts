// Card GV59d4: what an audit statement costs, and that its bytes did not move.
// The code before read a served log three times for one statement (the route
// verified it, the statement verified it again, then every body was read,
// opened, written out and parsed twice), and replayed the oracle over every
// event for the policy's hash alone. Here: the statement equals the one built
// as the code before built it, kept in `before` below; each event's body is
// read once; and a verification taken in steps gives the same statement, or
// gives way to a whole one wherever it cannot say.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test, vi } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import {
  AuditChainError,
  type AuditExportOptions,
  AuditSteps,
  auditPredicate,
  auditStatement,
  auditStatementOf,
  signAuditStatement,
  statementBytes,
  verifyAuditReport,
} from "../../../src/audit/report.ts";
import { parseEvent } from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { dogfoodReport, parseEventRows } from "../../../src/dogfood.ts";
import { keepChain, readGenesis, readHead } from "../../../src/log/chain.ts";
import { verifyChain, writeCheckpoint } from "../../../src/log/verify.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { createPlane } from "../../../src/plane.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { bodyAt, ed25519Check, fixedSigner, seededKeeper, setBodyAt } from "../../helpers/chain.ts";
import { id, item, testPolicy } from "../plane/helpers.ts";

const oracle = vi.hoisted(() => ({ runs: 0 }));
vi.mock("../../../src/dogfood.ts", async (original) => {
  const m = await original<typeof import("../../../src/dogfood.ts")>();
  return {
    ...m,
    dogfoodReport: (...a: Parameters<typeof m.dogfoodReport>) => {
      oracle.runs++;
      return m.dogfoodReport(...a);
    },
  };
});

const signer = fixedSigner();
const pinned = { verify: ed25519Check, pin: signer.key };
const WINDOW = { from: "2026-01-01T00:00:00Z", to: "2027-01-01T00:00:00Z" };
const ISSUED = "2026-12-01T00:00:00Z";
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:platform"],
  source: "user",
};
const eve: Actor = { id: "person:eve", level: "person", memberships: ["person:eve"] };
const at = (minute: number) =>
  new Date(Date.parse("2026-11-01T00:00:00Z") + minute * 60_000).toISOString();

/** A log of two events before its chain and `n` rounds after: an allowed write, a write under the floor, a read. */
async function logOf(db: Db, n: number, shred = false) {
  migrate(db);
  const policy = shred ? testPolicy({ erasure: { mode: "shred" } }) : testPolicy();
  let ids = 0;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(700_000 + ++ids),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d4-audit" }) } : {}),
  };
  const plane = createPlane(deps);
  await plane.write(dana, item(1, { owner: dana.id }), at(0));
  await plane.read(dana, { at: at(1) });
  keepChain(db, seededKeeper(594));
  for (let k = 1; k <= n; k++) {
    const mine = { scope: dana.id, owner: dana.id };
    await plane.write(dana, item(10 * k, k % 2 === 0 ? mine : { owner: dana.id }), at(4 * k));
    await plane.write(dana, item(10 * k + 1, { ...mine, confidence: 0.1 }), at(4 * k + 1));
    await plane.read(dana, { at: at(4 * k + 2) });
  }
  return { plane, policy, deps };
}

/** The statement as the code before built it. */
function before(db: Db, o: AuditExportOptions) {
  expect(verifyChain(db, pinned).first_break).toBeNull();
  const genesis = readGenesis(db);
  const head = readHead(db);
  if (genesis === undefined || head === undefined) throw new Error("the log keeps no chain");
  const rows = db.prepare("SELECT seq, body FROM events WHERE seq <= ? ORDER BY seq").all(head.seq);
  const { events, bad } = parseEventRows(
    rows.map((r) => ({ seq: r.seq, body: JSON.stringify(parseEvent(db, r.body)) })),
  );
  expect(bad).toEqual([]);
  const row = db
    .prepare(
      "SELECT n, size, root, head, at, key, signature FROM chain_checkpoints ORDER BY n DESC LIMIT 1",
    )
    .get();
  const predicate = auditPredicate({
    policy: o.policy,
    from: o.from,
    to: o.to,
    at: o.at,
    ...(o.viewer === undefined ? {} : { viewer: o.viewer }),
    ...(o.declared === undefined ? {} : { declared: o.declared }),
    events,
    start: genesis.start,
    log: genesis.log,
    head,
    checkpoint:
      row === undefined
        ? null
        : {
            n: Number(row.n),
            size: Number(row.size),
            root: String(row.root),
            head: String(row.head),
            at: String(row.at),
            signed: row.signature !== null && row.signature !== undefined,
            key: row.key === null || row.key === undefined ? null : String(row.key),
          },
  });
  const judged = dogfoodReport(events, o.policy, o.declared ?? []);
  return auditStatementOf({ ...predicate, policy_sha256: judged.report.policy_sha256 });
}

/** `db`, counting the event bodies its statements return. */
function countingBodies(db: Db): { db: Db; bodies: () => number } {
  let bodies = 0;
  const reads = (sql: string) => /\bbody\b[^()]*FROM events\b/.test(sql);
  return {
    bodies: () => bodies,
    db: {
      ...db,
      prepare: (sql) => {
        const s = db.prepare(sql);
        return {
          run: (...p) => s.run(...p),
          get: (...p) => {
            const row = s.get(...p);
            if (row !== undefined && reads(sql)) bodies++;
            return row;
          },
          all: (...p) => {
            const rows = s.all(...p);
            if (reads(sql)) bodies += rows.length;
            return rows;
          },
        };
      },
    },
  };
}

/** The statement with its verification taken a page at a time. */
function stepped(db: Db, o: AuditExportOptions) {
  const steps = new AuditSteps(db, pinned);
  for (let s = steps.step(() => true); !s.done; s = steps.step(() => true))
    expect(s.read).toBeLessThanOrEqual(s.of);
  return auditStatement(db, { ...o, steps });
}

const text = (s: ReturnType<typeof auditStatement>) => statementBytes(s).toString("utf8");

forEachBackend((backend) => {
  describe("an audit statement", () => {
    const askers: [string, Partial<AuditExportOptions>][] = [
      ["the operator", {}],
      ["the operator with an actor declared", { declared: [dana] }],
      ["a member", { viewer: dana }],
      ["an outsider", { viewer: eve }],
    ];
    for (const shred of [false, true])
      for (const [who, asked] of askers)
        test(`for ${who}${shred ? ", under shred" : ""}: the bytes of the code before, whole and in steps`, async () => {
          const db = backend.migrated();
          const { policy } = await logOf(db, 12, shred);
          writeCheckpoint(db, at(400), signer, pinned);
          const o: AuditExportOptions = { ...WINDOW, at: ISSUED, policy, ...pinned, ...asked };
          const was = text(before(db, o));
          expect(text(auditStatement(db, o))).toBe(was);
          expect(text(stepped(db, o))).toBe(was);
        });

    test("reads each event's body once, and asks no oracle nobody was declared to", async () => {
      for (const n of [5, 25]) {
        const inner = backend.migrated();
        const { policy } = await logOf(inner, n);
        const events = Number(inner.prepare("SELECT count(*) AS n FROM events").get()?.n);
        const { db, bodies } = countingBodies(inner);
        const o = { ...WINDOW, at: ISSUED, policy, ...pinned };
        oracle.runs = 0;
        auditStatement(db, { ...o, viewer: dana });
        expect(bodies()).toBe(events);
        expect(oracle.runs).toBe(0);
        auditStatement(db, { ...o, declared: [dana] });
        expect(oracle.runs).toBe(1);
      }
    });

    // Card GV59d6: the check of a report, which verified the chain and then read every event again.
    test("is checked against the log with each event's body read once, those since the report too", async () => {
      for (const n of [5, 25]) {
        const inner = backend.migrated();
        const { policy, plane } = await logOf(inner, n);
        const o = { ...WINDOW, at: ISSUED, policy, ...pinned };
        const reports = [{}, { viewer: dana }, { declared: [dana] }].map((asked) => ({
          asked,
          envelope: signAuditStatement(auditStatement(inner, { ...o, ...asked }), signer),
        }));
        for (const grown of [false, true]) {
          if (grown) await plane.read(dana, { at: at(9000) });
          const events = Number(inner.prepare("SELECT count(*) AS n FROM events").get()?.n);
          for (const { asked, envelope } of reports) {
            const { db, bodies } = countingBodies(inner);
            const v = verifyAuditReport(db, envelope, { policy, ...pinned, ...asked });
            expect(v.verdict, JSON.stringify(v.checks)).toBe("OK");
            expect(bodies(), JSON.stringify(asked)).toBe(events);
          }
        }
      }
    });

    test("over a log that does not verify is refused by its break, in steps as whole", async () => {
      const db = backend.migrated();
      const { policy } = await logOf(db, 6);
      setBodyAt(db, 5, { ...bodyAt(db, 5), reason: "edited" });
      const o = { ...WINDOW, at: ISSUED, policy, ...pinned };
      const refusal = (fn: () => unknown): unknown => {
        try {
          fn();
        } catch (e) {
          if (e instanceof AuditChainError) return [e.check, e.detail, e.message];
          throw e;
        }
        return "no refusal";
      };
      const whole = refusal(() => auditStatement(db, o));
      expect(whole).toEqual(["links", expect.any(String), expect.stringMatching(/not verify/)]);
      expect(refusal(() => stepped(db, o))).toEqual(whole);
    });
  });

  describe("a verification taken in steps", () => {
    // Enough entries for several pages (db/pages.ts), so something can happen between two.
    const ROUNDS = 200;
    const SLOW = 120_000;

    test("ends with the checks that end a walk: a head moved after the last page is caught", async () => {
      const db = backend.migrated();
      const { policy } = await logOf(db, 6);
      const steps = new AuditSteps(db, pinned);
      while (!steps.step(() => true).done);
      db.prepare("UPDATE chain_head SET size = size + 1 WHERE id = 0").run();
      expect(() => auditStatement(db, { ...WINDOW, at: ISSUED, policy, ...pinned, steps })).toThrow(
        AuditChainError,
      );
    });

    test(
      "covers what is written, checkpointed and erased while it runs, and tells no false break",
      async () => {
        const db = backend.migrated();
        const { policy, plane, deps } = await logOf(db, ROUNDS);
        const o = { ...WINDOW, at: ISSUED, policy, ...pinned };
        const steps = new AuditSteps(db, pinned);
        const first = steps.step(() => true);
        expect(first.done).toBe(false);
        expect(first.read).toBeLessThan(first.of);
        await plane.write(dana, item(90_001, { owner: dana.id }), at(9000));
        writeCheckpoint(db, at(9001), signer, pinned);
        const gone = await offboard(deps, dana, { person: dana.id, roles: [] }, at(9002));
        expect(gone.decision, gone.reason).toBe("allow");
        while (!steps.step(() => true).done);
        expect(text(auditStatement(db, { ...o, steps }))).toBe(text(auditStatement(db, o)));
      },
      SLOW,
    );

    test(
      "reads the events again when an erasure rewrote one it had counted",
      async () => {
        const db = backend.migrated();
        const { policy, plane, deps } = await logOf(db, 1);
        const fact = { facet: "tone", key: "k", value: "brief" };
        const kept = item(90_001, { scope: dana.id, owner: dana.id, content: fact });
        expect((await plane.write(dana, kept, at(8000))).event.decision).toBe("allow");
        for (let k = 0; k < 1100; k++) await plane.read(dana, { at: at(8001) });
        const o = { ...WINDOW, at: ISSUED, policy, ...pinned };
        const steps = new AuditSteps(db, pinned);
        let now = steps.step(() => true);
        while (now.counted === 0) now = steps.step(() => true);
        expect(now.done).toBe(false);
        // The fact was counted with its facet. Dana leaves, which takes its words, and withholds that facet anew.
        const gone = await offboard(deps, dana, { person: dana.id, roles: [] }, at(9002));
        expect(gone.decision, gone.reason).toBe("allow");
        const held = await plane.withhold(dana, { facet: "tone" }, at(9003));
        expect(held.decision, held.event.reason).toBe("allow");
        while (!steps.step(() => true).done);
        const member = { ...eve, memberships: [eve.id, dana.id] };
        expect(text(auditStatement(db, { ...o, viewer: member, steps }))).toBe(
          text(auditStatement(db, { ...o, viewer: member })),
        );
      },
      SLOW,
    );

    test(
      "names a break made on an entry it had not reached",
      async () => {
        const db = backend.migrated();
        const { policy } = await logOf(db, ROUNDS);
        const steps = new AuditSteps(db, pinned);
        expect(steps.step(() => true).done).toBe(false);
        const last = Number(db.prepare("SELECT max(seq) AS s FROM events").get()?.s);
        setBodyAt(db, last, { ...bodyAt(db, last), reason: "edited" });
        while (!steps.step(() => true).done);
        expect(() =>
          auditStatement(db, { ...WINDOW, at: ISSUED, policy, ...pinned, steps }),
        ).toThrow(AuditChainError);
      },
      SLOW,
    );
  });
});

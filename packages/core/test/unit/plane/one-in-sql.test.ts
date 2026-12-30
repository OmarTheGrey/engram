// Card GV72 (from card GV59d1's one-in-sql.test.ts): an older log may name two
// people a database cannot tell apart. Either driver writes half of a
// surrogate pair as U+FFFD, so `person:a\ud83d` and `person:a\ufffd` are one
// value in SQL, and SQLite's JSON reader ends `person:a\u0000b` at `person:a`,
// who is anyone. They are two in the log's own text, which judges last.
//
// Each pair is laid down as an older plane recorded it: what each owns, was
// granted, asked another person and is marked by. Then, in both directions, on
// each backend, in the clear and sealed:
//
// 1. Neither acts any more, in any call but the two that let them leave: every
//    other is refused before the log is touched, and the next caller is answered.
// 2. Each takes their own memory with them (Plane.export), never the other's.
// 3. An offboarding of one hands over their items in a role, erases the
//    question they asked and the mark that names them, says so in its report
//    and in a receipt that verifies, and leaves the other whole; then the other.
// 4. A name the log does not hold is refused by both, and only a member of the
//    name offboards it.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { envelopeText } from "../../../src/audit/dsse.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db, Param } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents, appendEvent, rebuild } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { ASK_OPEN_ID, ASK_REF } from "../../../src/plane/ask-mark.ts";
import { insertReviewMark, reviewMarkRows } from "../../../src/plane/hold-table.ts";
import { type DeletionReport, offboard } from "../../../src/plane/offboard.ts";
import { type Actor, createPlane, InvalidCallError, type PlaneDeps } from "../../../src/plane.ts";
import {
  erasureReceipt,
  receiptHash,
  signErasureReceipt,
  verifyErasureReceipt,
} from "../../../src/receipt.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { idProblem } from "../../../src/text.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider, seededBytes } from "../../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { writtenBefore } from "../../helpers/older-log.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const actor = (who: string, more: string[] = []): Actor => ({
  id: who,
  level: "person",
  memberships: [who, ...more],
  source: "user",
});
const LONE = "person:a\ud83d";
const MARK = "person:a\ufffd";
const NUL = "person:a\u0000b";
const CUT = "person:a";
const W = "person:w";
const WRITER = actor(W, ["team:x", "team:far", "role:lead"]);
const signer = fixedSigner();
const uuid = (n: number) => id(800_000 + n);
const LATER = "2026-10-26T12:00:00Z";

/** The log an older plane left of `one` and `two`: for each, items 1n to 5n and a mark. */
async function olderLog(backend: Backend, one: string, two: string, shred: boolean) {
  const db = backend.open();
  migrate(db);
  keepChain(db, seededKeeper(72));
  const digest = keepDigestKey(db, { newKey: () => seededBytes("digest gv72")(32) });
  const policy = testPolicy({
    sensitivity: {
      categories: ["general", "pay"],
      clearance: [{ reader: "person", reach: { general: "private", pay: "normal" } }],
    },
    approval: { routes: [{ scope: "person", approvers: ["owner"] }] },
    ...(shred ? { erasure: { mode: "shred" } } : {}),
  } as Partial<Policy>);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search: false, history: false }),
    policy,
    newId: () => uuid(++n),
    digest,
    retrieval: { pipeline: "index" },
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "keys gv72" }) } : {}),
  };
  const plane = createPlane(deps);
  // The asked person's own memory: under shred it makes their key.
  const own = item(100, { scope: W, owner: W, content: "amber of w" } as Partial<MemoryItem>);
  expect((await plane.write(WRITER, own, AT)).event.decision).toBe("allow");
  for (const [k, who] of [
    [10, one],
    [20, two],
  ] as const) {
    const put = (i: number, over: Record<string, unknown>) =>
      writtenBefore(db, deps.newId, item(k + i, over as Partial<MemoryItem>), W);
    const label = { sensitivity: "sensitive", category: "pay", schema_version: 2 };
    // Granted to them, where they are no member.
    const to = { to: who, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" };
    put(1, { owner: W, scope: "team:far", content: "amber granted", grants: [to] });
    // Theirs, above the clearance anyone else has of it; and theirs in a role.
    put(2, { owner: who, scope: "team:x", content: "amber owned", ...label });
    put(3, { owner: who, scope: "role:lead", content: "amber in the role" });
    // What they asked another person.
    const question = item(k + 4, {
      owner: W,
      scope: W,
      content: `amber asked by ${k}`,
      status: "candidate",
      provenance: {
        kind: "external",
        ref: ASK_REF,
        hash: `sha256:${"0".repeat(64)}`,
        actor: who,
      },
    } as Partial<MemoryItem>);
    appendEvent(db, {
      id: deps.newId(),
      ts: AT,
      op: "write",
      item_id: question.id,
      actor: who,
      scope_from: null,
      scope_to: W,
      decision: "allow",
      reason: `${who} asked ${W} a question`,
      policy_id: ASK_OPEN_ID,
      item: question,
      schema_version: 1,
    });
    // A mark of the asked person on their asks (hold.ts markReviewFirst's words).
    const mark = uuid(9000 + k);
    const set = appendEvent(db, {
      id: deps.newId(),
      ts: AT,
      op: "gate",
      item_id: null,
      actor: W,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: `${W} marked answers to ${who} review-first (mark ${mark}): from now on`,
      policy_id: "engram/hold/mark",
      schema_version: 1,
    });
    insertReviewMark(db, {
      id: mark,
      person: W,
      target: "asker",
      facet: null,
      asker: who,
      set_by: W,
      set_at: AT,
      set_seq: set.seq,
      agent: false,
    });
  }
  return { db, deps, plane, digest, policy };
}
type Log = Awaited<ReturnType<typeof olderLog>>;

/** The receipt of an offboarding, signed and read again. */
async function receiptOf(log: Log, report: DeletionReport, person: string) {
  const store = { name: log.deps.adapter.name, adapter: log.deps.adapter, identity: "fake:gv72" };
  const statement = erasureReceipt(log.db, {
    begin: (report.events[0] as { seq: number }).seq,
    report: (report.events.at(-1) as { seq: number }).seq,
    at: AT,
    policy: log.policy,
    digest: log.digest,
    adapter: log.deps.adapter,
    storeIdentity: store.identity,
    wrapped: [],
    verify: ed25519Check,
    trusted: [signer.key],
  });
  expect(statement.predicate.subject).toBe(receiptHash(log.digest.current, "subject", person));
  const text = envelopeText(signErasureReceipt(statement, signer));
  const verified = await verifyErasureReceipt(log.db, JSON.parse(text), {
    policy: log.policy,
    trusted: [signer.key],
    verify: ed25519Check,
    stores: [store],
    ...(log.deps.keyProvider ? { keyProvider: log.deps.keyProvider } : {}),
  });
  return { statement, verified };
}

forEachBackend((backend) => {
  describe(`two people an older log holds that are one in SQL, on ${backend.name}`, () => {
    const pairs = [
      ["half of a pair, and U+FFFD", LONE, MARK],
      ["U+FFFD, and half of a pair", MARK, LONE],
      // Postgres never held such an actor: its columns take no U+0000.
      ...(backend.name === "sqlite" ? [["U+0000, and the name before it", NUL, CUT]] : []),
    ] as [string, string, string][];
    for (const [name, one, two] of pairs)
      for (const shred of [false, true]) {
        const how = shred ? ", sealed" : "";

        test(`${name}${how}: neither acts, and the next caller is answered`, async () => {
          const { db, deps, plane } = await olderLog(backend, one, two, shred);
          // What an older read of theirs returned stays unread by the other.
          const read = appendEvent(db, {
            id: uuid(9999),
            ts: AT,
            op: "read",
            item_id: null,
            actor: one,
            scope_from: null,
            scope_to: null,
            decision: "allow",
            reason: "returned 1 of 1",
            policy_id: "test/read/person",
            item_ids: [id(12)],
            schema_version: 1,
          });
          const length = allEvents(db).length;
          for (const who of [one, two]) {
            await expect(plane.explain(actor(who), read.id)).rejects.toThrow(/names no read event/);
            if (idProblem(who) === null) continue;
            const odd = actor(who, ["team:x"]);
            for (const call of [
              () => plane.read(odd, { text: "amber", at: AT }),
              () => plane.readById(odd, id(12), { at: AT }),
              () => plane.guard(odd, { question: "amber", at: AT }),
              () => plane.guard(WRITER, { question: "amber", at: AT, audience: [odd] }),
              () => plane.viewAs(WRITER, { actor: odd, question: "amber", at: AT }),
              () => plane.listScopes(odd, AT),
              () => plane.approvals(odd, AT),
              () => plane.asks(odd, AT),
              () => plane.promote(odd, id(13), "team:x", AT),
              () => plane.changeGrants(odd, id(12), { remove: [] }, AT),
              () => plane.consent(odd, who, AT),
              () => plane.withholds(odd, AT),
              () => plane.askPerson(odd, W, "amber?", AT),
            ])
              await expect(call()).rejects.toThrow(InvalidCallError);
          }
          expect(allEvents(db)).toHaveLength(length);
          expect(verifyChain(db, { verify: ed25519Check }).first_break).toBeNull();
          // A sound look-alike is given what is theirs and nothing of the other's.
          if (idProblem(two) === null)
            for (const p of [plane, createPlane({ ...deps, retrieval: undefined })]) {
              const alike = actor(two, ["team:x"]);
              const given = [
                await p.guard(alike, { question: "amber", at: AT }),
                await p.read(alike, { text: "amber", at: AT }),
                await p.guard(alike, {
                  question: "amber",
                  at: AT,
                  candidates: [11, 12, 21, 22].map(id),
                }),
              ];
              for (const g of given)
                expect(g.items.map((i) => i.id).sort()).toEqual([id(21), id(22)]);
              for (const k of [11, 12, 14])
                expect((await p.readById(alike, id(k), { at: AT })).items).toEqual([]);
            }
          const { items } = await plane.read(WRITER, { text: "amber", at: AT });
          expect(items.map((i) => i.id).sort()).toEqual([11, 13, 21, 23, 100].map(id));
        }, 60_000);

        test(`${name}${how}: each takes their own memory with them`, async () => {
          const { db, plane } = await olderLog(backend, one, two, shred);
          for (const [who, mine] of [
            [one, [12, 13]],
            [two, [22, 23]],
          ] as const) {
            const out = await plane.export(actor(who, ["team:x", "role:lead"]), AT);
            expect(out.rows.map((r) => r.item.id).sort()).toEqual(mine.map(id));
            expect(out.rows.every((r) => r.item.owner === who)).toBe(true);
            expect(out.event.actor).toBe(who);
          }
          const length = allEvents(db).length;
          await expect(plane.export(actor("person:b\ud83d"), AT)).rejects.toThrow(InvalidCallError);
          // Another membership of the kind is still refused.
          await expect(plane.export(actor(one, ["team:\ud83d"]), AT)).rejects.toThrow(
            InvalidCallError,
          );
          expect(allEvents(db)).toHaveLength(length);
        }, 60_000);

        // The key provider is the log's own handle's, so in the clear alone.
        if (!shred)
          test(`${name}: an offboarding that made no report is completed, and says what it had erased`, async () => {
            const log = await olderLog(backend, one, two, shred);
            const admin = { ...actor("person:admin"), memberships: [one] };
            // Its report's own append fails once, after the erasure has committed.
            let fail = true;
            const db: Db = Object.assign(Object.create(log.db) as Db, {
              prepare(sql: string) {
                const s = log.db.prepare(sql);
                if (!sql.startsWith("INSERT INTO events (seq, id,")) return s;
                return {
                  get: (...p: Param[]) => s.get(...p),
                  all: (...p: Param[]) => s.all(...p),
                  run(...p: Param[]) {
                    if (fail && String(p[8]).includes(`"reason":"offboarded person:`)) {
                      fail = false;
                      throw new Error("disk full");
                    }
                    return s.run(...p);
                  },
                };
              },
            });

            keepChain(db, seededKeeper(73));
            const deps = { ...log.deps, db };
            await expect(offboard(deps, admin, { person: one, roles: [] }, AT)).rejects.toThrow(
              /1 item of .* is erased, and that stands/,
            );
            const done = await offboard(log.deps, admin, { person: one, roles: [] }, LATER);
            expect(done.reason).toMatch(
              /completes the offboarding begun at .*, which had made no report and had erased 1 item /,
            );
            const { statement, verified } = await receiptOf(log, done, one);
            expect(statement.predicate.earlier?.map((e) => e.results.items_erased)).toEqual([1]);
            expect(verified.checks.filter((c) => c.status === "fail")).toEqual([]);
            expect(itemById(log.db, id(24))?.content).toBe("amber asked by 20");
          }, 60_000);

        test(`${name}${how}: an offboarding takes one and leaves the other whole`, async () => {
          const log = await olderLog(backend, one, two, shred);
          const { db, deps } = log;
          const roles = [{ scope: "role:lead", successor: "person:s" }];
          const admin = (person: string) => ({
            ...actor("person:admin", [person, "role:lead"]),
            memberships: [person, "role:lead"],
          });
          // Not by one who is no member of the name, nor of one the log never held.
          const stranger = { ...actor("person:admin"), memberships: ["role:lead"] };
          const denied = await offboard(deps, stranger, { person: one, roles }, AT);
          expect(denied.decision).toBe("deny");
          await expect(
            offboard(deps, admin("person:b\ud83d"), { person: "person:b\ud83d", roles }, AT),
          ).rejects.toThrow(InvalidCallError);
          await expect(
            offboard(
              deps,
              admin(one),
              { person: one, roles: [{ ...roles[0], successor: LONE }] } as never,
              AT,
            ),
          ).rejects.toThrow(/the successor/);

          for (const [who, k, left] of [
            [one, 10, 20],
            [two, 20, undefined],
          ] as const) {
            const report = await offboard(deps, admin(who), { person: who, roles }, AT);
            expect(report.decision, report.reason).toBe("allow");
            expect(report.person).toBe(who);
            expect(report.handover).toEqual([{ ...roles[0], items: [id(k + 3)] }]);
            expect(report.erased.items).toEqual([id(k + 4)]);
            expect(report.erased.side_table_rows).toMatchObject({ review_marks: 1 });
            expect(itemById(db, id(k + 3))?.owner).toBe("person:s");
            expect(itemById(db, id(k + 4))).toBeUndefined();
            expect(JSON.stringify(allEvents(db))).not.toContain(`amber asked by ${k}`);
            // What they own in a shared scope is the scope's, and named by them still.
            expect(itemById(db, id(k + 2))?.owner).toBe(who);
            const marks = reviewMarkRows(db, W).map((m) => m.id);
            expect(marks).toEqual(left === undefined ? [] : [uuid(9000 + left)]);
            if (left !== undefined) {
              expect(itemById(db, id(left + 3))?.owner).toBe(two);
              expect(itemById(db, id(left + 4))?.content).toBe(`amber asked by ${left}`);
            }
            const { statement, verified } = await receiptOf(log, report, who);
            expect(statement.predicate.results).toMatchObject({ items_erased: 1, handed_over: 1 });
            expect(verified.checks.filter((c) => c.status === "fail")).toEqual([]);
            // Under shred it says that no key of theirs was shredded: there was none.
            const said = JSON.stringify(statement.predicate.cannot_prove);
            const keyless = shred && idProblem(who) !== null;
            expect(said.includes("had no person scope and so no data key")).toBe(keyless);
            expect(said).not.toContain("the data key was kept");
            expect(statement.predicate.shred?.state).toBe(
              shred && !keyless ? "shredded" : undefined,
            );
          }
          // Run again, each names what the one before it had erased.
          const again = await offboard(deps, admin(one), { person: one, roles: [] }, LATER);
          const second = await receiptOf(log, again, one);
          expect(second.statement.predicate.earlier?.map((e) => e.results.items_erased)).toEqual([
            1,
          ]);
          expect(second.verified.checks.filter((c) => c.status === "fail")).toEqual([]);
          // The projection is the log's, before and after a replay.
          expect(verifyProjection(db)).toMatchObject({ verdict: "OK" });
          rebuild(db);
          expect(verifyProjection(db)).toMatchObject({ verdict: "OK" });
          expect(itemById(db, id(100))?.content).toBe("amber of w");
        }, 60_000);
      }
  });
});

// Card GV69: an offboarding that has erased always ends with its report. A
// person who was asked a question (card TW16: an item the log alone holds,
// with no store ref) and whose store refused a delete, or no longer held a
// record, was erased and then the report failed on the question. Here that
// fault, in its three shapes; what a second run says over a log it was left
// in; each later step that could lose the report (the sweep's listing, its
// put-back, the log itself); and the receipt each of them can have.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { type Adapter, NotDeletableError, type StoreRef } from "../../../src/adapter.ts";
import { envelopeText } from "../../../src/audit/dsse.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import { type Db, DbConnectionLostError } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { logUnavailableWords } from "../../../src/db/unavailable.ts";
import { allEvents } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { erasureOpen } from "../../../src/plane/commit.ts";
import {
  type DeletionReport,
  OFFBOARD_REPORT_ID,
  offboard,
  UnreportedErasureError,
} from "../../../src/plane/offboard.ts";
import { adoptStoreItems, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import { STORE_FAILURE_ID } from "../../../src/policy/evaluate.ts";
import {
  erasureReceipt,
  RECEIPT_FORMAT,
  RECEIPT_FORMAT_2,
  type ReceiptStatement,
  signErasureReceipt,
  verifyErasureReceipt,
  wrappedKeyDigests,
} from "../../../src/receipt.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider, seededBytes } from "../../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { id, item, testPolicy } from "./helpers.ts";

const ALICE = "person:alice";
const BOB = "person:bob";
const CANARY = "CANARY-gv69-77ab";
const STORE_ID = "fake:store-gv69";
const at = (h: number) => `2026-12-28T${String(h).padStart(2, "0")}:00:00.000Z`;
const actor = (name: string): Actor => ({
  id: name,
  level: "person",
  memberships: [name, "team:core"],
  source: "user",
});
const alice = actor(ALICE);
const bob = actor(BOB);
const signer = fixedSigner();

/** A store whose faults a test sets: what it refuses for good, what it no longer has, what fails. */
function faulty() {
  const inner = createFakeAdapter({ history: false });
  const faults = {
    refuses: new Set<string>(),
    moved: new Set<string>(),
    /** Read fails, by key. */
    unreadable: new Set<string>(),
    list: null as ((scope: string) => Promise<void>) | null,
    write: null as (() => Promise<void>) | null,
    deleted: null as ((key: string) => Promise<void>) | null,
  };
  const adapter: Adapter = {
    ...inner,
    read: async (ref: StoreRef) => {
      if (faults.unreadable.has(ref.key)) throw new Error("EIO: i/o error, read");
      return faults.moved.has(ref.key) ? undefined : inner.read(ref);
    },
    write: async (i: MemoryItem) => {
      await faults.write?.();
      return inner.write(i);
    },
    delete: async (ref: StoreRef) => {
      if (faults.refuses.has(ref.key))
        throw new NotDeletableError("the record is read-only (0444)");
      await inner.delete(ref);
      await faults.deleted?.(ref.key);
    },
    deleteIf: async (ref: StoreRef, expected: string) => {
      if (faults.refuses.has(ref.key))
        throw new NotDeletableError("the record is read-only (0444)");
      const done = await (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, expected);
      await faults.deleted?.(ref.key);
      return done;
    },
    list: async (scope: string) => {
      await faults.list?.(scope);
      return (await inner.list(scope)).filter(
        (i) => !(i.store_ref && faults.moved.has(i.store_ref.key)),
      );
    },
  };
  return { adapter, inner, faults };
}

/** The handle, whose transactions fail as a locked log's do once `locked` is set. */
function lockable(db: Db) {
  const state = { locked: false };
  const handle: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    transaction: (fn, options) => {
      if (state.locked) throw new Error("database is locked");
      return db.transaction(fn, options);
    },
    close: () => db.close(),
  };
  return { handle, state };
}

interface Env {
  db: Db;
  lock: { locked: boolean };
  deps: PlaneDeps;
  plane: ReturnType<typeof createPlane>;
  store: ReturnType<typeof faulty>;
  policy: Policy;
  question: string;
}

/** Three memories of alice's, a team note that stays, and bob's question, which the log alone holds. */
async function asked(base: Db, mode: "redact" | "shred" = "redact"): Promise<Env> {
  const { handle: db, state: lock } = lockable(base);
  migrate(db);
  keepChain(db, seededKeeper(69));
  const digest = keepDigestKey(db, { newKey: () => seededBytes("digest gv69")(32) });
  const plain = testPolicy();
  const policy = {
    ...plain,
    // Adoption may take a record of the person's back once it changed.
    write: plain.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
    approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 604_800 }] },
    ...(mode === "shred" ? { erasure: { mode } } : {}),
  } as Policy;
  const store = faulty();
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: store.adapter,
    policy,
    newId: () => id(690_000 + ++n),
    digest,
    ...(mode === "shred" ? { keyProvider: fakeKeyProvider({ seed: "keys gv69" }) } : {}),
  };
  const plane = createPlane(deps);
  for (const k of [1, 2, 3]) {
    const mine = item(k, { scope: ALICE, owner: ALICE, content: `${CANARY} ${k}` });
    expect((await plane.write(alice, mine, at(k))).event.decision).toBe("allow");
  }
  await plane.write(
    alice,
    item(4, { scope: "team:core", owner: ALICE, content: "The team ships on Tuesdays." }),
    at(4),
  );
  const ask = await plane.askPerson(bob, ALICE, `${CANARY} when is the freeze?`, at(5));
  expect(ask.decision, ask.event.reason).toBe("allow");
  const question = ask.event.item_id as string;
  expect(itemById(db, question)?.store_ref ?? null).toBeNull();
  return { db, lock, deps, plane, store, policy, question };
}

const leave = (env: Env, h: number) =>
  offboard(env.deps, alice, { person: ALICE, roles: [] }, at(h));

const verify = (env: Env, text: string) =>
  verifyErasureReceipt(env.db, JSON.parse(text), {
    policy: env.policy,
    trusted: [signer.key],
    verify: ed25519Check,
    stores: [{ name: env.store.adapter.name, adapter: env.store.adapter, identity: STORE_ID }],
    ...(env.deps.keyProvider ? { keyProvider: env.deps.keyProvider } : {}),
  });

/** The receipt of `report`, signed, and its verification with the store reread. */
async function receiptOf(
  env: Env,
  report: DeletionReport,
  wrapped: ReturnType<typeof wrappedKeyDigests> = [],
) {
  const statement = erasureReceipt(env.db, {
    begin: (report.events[0] as { seq: number }).seq,
    report: (report.events.at(-1) as { seq: number }).seq,
    at: at(12),
    policy: env.policy,
    digest: env.deps.digest as NonNullable<PlaneDeps["digest"]>,
    adapter: env.store.adapter,
    storeIdentity: STORE_ID,
    wrapped,
    verify: ed25519Check,
    trusted: [signer.key],
  });
  const text = envelopeText(signErasureReceipt(statement, signer));
  return { statement, text, verified: await verify(env, text) };
}

type Verified = Awaited<ReturnType<typeof verify>>;
const check = (v: Verified, name: string) => v.checks.find((c) => c.name === name);
const failures = (v: Verified) => v.checks.filter((c) => c.status === "fail");
const reports = (db: Db) => allEvents(db).filter((e) => e.policy_id === OFFBOARD_REPORT_ID);

interface Shape {
  name: string;
  refuses: readonly number[];
  moved: readonly number[];
}
const REFUSED: Shape = { name: "a record the store refuses to delete", refuses: [1], moved: [] };
const MISSING: Shape = { name: "a record the store no longer has", refuses: [], moved: [2] };
const BOTH: Shape = { name: "both", refuses: [1], moved: [2] };

const faultIn = (env: Env, shape: Shape) => {
  for (const k of shape.refuses) env.store.faults.refuses.add(id(k));
  for (const k of shape.moved) env.store.faults.moved.add(id(k));
};

/**
 * The log as the fault left it: everything erased, and nothing after the
 * erasing transaction. The log's connection lost at the sweep's first listing
 * stops an offboarding at the same place.
 */
async function hit(env: Env, h: number) {
  env.store.faults.list = async () => {
    throw new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432");
  };
  await expect(leave(env, h)).rejects.toThrow(DbConnectionLostError);
  env.store.faults.list = null;
  expect(itemById(env.db, id(1))).toBeUndefined();
  expect(reports(env.db)).toHaveLength(0);
}

forEachBackend((backend) => {
  describe("the fault: a question among what is erased, and a record not deleted", () => {
    for (const shape of [REFUSED, MISSING, BOTH])
      test(`${shape.name}: the report is made, names it, and has its receipt`, async () => {
        const env = await asked(backend.migrated());
        faultIn(env, shape);
        const report = await leave(env, 6);
        expect(report.decision).toBe("allow");
        expect(report.erased.items).toEqual([id(1), id(2), id(3), env.question].sort());
        expect(report.erased.left_in_store.map((l) => l.items)).toEqual(
          shape.refuses.map((k) => [id(k)]),
        );
        expect(report.erased.not_found_in_store.map((l) => l.items)).toEqual(
          shape.moved.map((k) => [id(k)]),
        );
        expect(report.events.at(-1)?.policy_id).toBe(OFFBOARD_REPORT_ID);
        expect(reports(env.db)).toHaveLength(1);
        expect(erasureOpen(env.db, ALICE)).toBe(false);
        const { statement, verified } = await receiptOf(env, report);
        expect(statement.predicate.results).toMatchObject({
          items_erased: 4,
          store: {
            no_record: 1,
            left_in_store: shape.refuses.length,
            not_found: shape.moved.length,
            deleted: 3 - shape.refuses.length - shape.moved.length,
          },
        });
        expect("earlier" in statement.predicate).toBe(false);
        expect(statement.predicate.format).toBe(RECEIPT_FORMAT);
        expect(failures(verified)).toEqual([]);
        expect(check(verified, "store:fake")?.status).toBe("unchecked");
        expect(verifyChain(env.db).first_break).toBeNull();
      });

    test("a question the leaver asked another person, beside a record the store refuses", async () => {
      const env = await asked(backend.migrated());
      const mine = await env.plane.askPerson(alice, BOB, `${CANARY} who is on call?`, at(5));
      faultIn(env, BOTH);
      const report = await leave(env, 6);
      expect(report.erased.items).toContain(mine.event.item_id);
      expect(report.erased.left_in_store.map((l) => l.items)).toEqual([[id(1)]]);
      expect(failures((await receiptOf(env, report)).verified)).toEqual([]);
    });
  });

  describe("a second run over a log the fault was met in", () => {
    for (const shape of [REFUSED, MISSING, BOTH])
      test(`${shape.name}: it says what the first erased and what is still there, and has a receipt of both`, async () => {
        const env = await asked(backend.migrated());
        faultIn(env, shape);
        await hit(env, 6);
        const report = await leave(env, 7);
        expect(report.erased.items).toEqual([]);
        expect(report.erased.left_in_store.map((l) => l.items)).toEqual(
          shape.refuses.map((k) => [id(k)]),
        );
        expect(report.erased.not_found_in_store.map((l) => l.items)).toEqual(
          shape.moved.map((k) => [id(k)]),
        );
        expect(report.reason).toContain(
          `completes the offboarding begun at ${at(6)}, which had made no report and had erased 4 items`,
        );
        const said = report.not_reached.join("\n");
        if (shape.refuses.length > 0) {
          expect(report.erased.left_in_store[0]?.error).toContain("the record is read-only (0444)");
          expect(report.reason).toContain("1 erased earlier still in the store");
          expect(said).toContain(
            "an earlier offboarding of person:alice erased is still in the store",
          );
        }
        if (shape.moved.length > 0) expect(said).toContain("not proven deleted");
        expect(erasureOpen(env.db, ALICE)).toBe(false);
        const { statement, text, verified } = await receiptOf(env, report);
        expect(statement.predicate.results.items_erased).toBe(0);
        expect(statement.predicate.format).toBe(RECEIPT_FORMAT_2);
        expect(statement.predicate.earlier).toHaveLength(1);
        expect(statement.predicate.earlier?.[0]).toMatchObject({
          at: at(6),
          report_seq: null,
          results: {
            items_erased: 4,
            store: {
              no_record: 1,
              left_in_store: shape.refuses.length,
              not_found: shape.moved.length,
            },
          },
        });
        expect(statement.predicate.earlier?.[0]?.manifest?.erase).toBe(4);
        expect(JSON.stringify(statement)).not.toContain(CANARY);
        expect(text.length).toBeGreaterThan(0);
        expect(failures(verified)).toEqual([]);
        expect(verified.verdict).toBe("unchecked");
        const detail = check(verified, "store:fake")?.detail ?? "";
        if (shape.refuses.length > 0) expect(detail).toContain("1 record left in the store");
        if (shape.moved.length > 0) expect(detail).toContain("not proven deleted");
        expect(verifyChain(env.db).first_break).toBeNull();
      });

    test("once the person deleted the record in the store, a run says it is not there, and never that it was proven", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, REFUSED);
      await hit(env, 6);
      await env.store.inner.delete({ adapter: "fake", key: id(1) });
      const report = await leave(env, 7);
      expect(report.erased.left_in_store).toEqual([]);
      expect(report.erased.not_found_in_store.map((l) => l.items)).toEqual([[id(1)]]);
      expect(report.reason).not.toContain("still in the store");
    });

    test("earlier offboardings that did report: a later run still says what is there, and completes nothing", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, REFUSED);
      await leave(env, 6);
      await leave(env, 7);
      const third = await leave(env, 8);
      expect(third.erased.left_in_store.map((l) => l.items)).toEqual([[id(1)]]);
      expect(third.reason).not.toContain("completes the offboarding");
      const { statement, verified } = await receiptOf(env, third);
      expect(statement.predicate.earlier?.map((e) => e.results.items_erased)).toEqual([4, 0]);
      expect(statement.predicate.earlier?.every((e) => e.report_seq !== null)).toBe(true);
      expect(failures(verified)).toEqual([]);
    });

    test("a record found nowhere at the erasure and back since is named as there; adoption's delete ends it", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, MISSING);
      await hit(env, 6);
      env.store.faults.moved.clear();
      const report = await leave(env, 7);
      expect(report.erased.left_in_store.map((l) => l.items)).toEqual([[id(2)]]);
      expect(report.erased.left_in_store[0]?.error).toContain("it is there now");
      await adoptStoreItems(env.deps, alice, ALICE, at(8));
      expect(await env.store.inner.read({ adapter: "fake", key: id(2) })).toBeUndefined();
      const after = await leave(env, 9);
      expect(after.erased.left_in_store).toEqual([]);
      expect(after.erased.not_found_in_store).toEqual([]);
    });

    test("a record the person changed and the plane adopted since is the person's: erased again, once", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, REFUSED);
      const first = await leave(env, 6);
      expect(first.erased.left_in_store).toHaveLength(1);
      await env.store.inner.write(
        item(1, { scope: ALICE, owner: ALICE, content: "Something else.", version: 2 }),
      );
      const adopted = await adoptStoreItems(env.deps, alice, ALICE, at(7));
      expect(adopted.denials).toEqual([]);
      expect(itemById(env.db, id(1))?.content).toBe("Something else.");
      env.store.faults.refuses.clear();
      const second = await leave(env, 8);
      expect(second.erased.items).toEqual([id(1)]);
      expect(second.erased.left_in_store).toEqual([]);
      const { verified } = await receiptOf(env, second);
      expect(failures(verified)).toEqual([]);
      expect(check(verified, "store:fake")?.status).toBe("ok");
    });

    for (const seen of ["the sweep could not delete it", "the store could not be listed"])
      test(`a deleted record restored before the second run, where ${seen}: its receipt is unchecked, never invalid`, async () => {
        const env = await asked(backend.migrated());
        const backup = (await env.store.inner.read({ adapter: "fake", key: id(1) })) as MemoryItem;
        const first = await leave(env, 6);
        expect(first.erased.store_refs).toHaveLength(3);
        await env.store.inner.write(backup);
        const listing = seen.includes("listed");
        if (listing)
          env.store.faults.list = async () => {
            throw new Error("the store is unavailable");
          };
        else env.store.faults.refuses.add(id(1));
        const second = await leave(env, 7);
        env.store.faults.list = null;
        const { verified } = await receiptOf(env, second);
        expect(failures(verified)).toEqual([]);
        expect(verified.verdict).toBe("unchecked");
        expect(check(verified, "store:fake")?.detail).toContain("1 record left in the store");
        // Restored after a run that found nothing against it, it is evidence.
        await env.store.inner.delete({ adapter: "fake", key: id(1) });
        env.store.faults.refuses.clear();
        const third = await receiptOf(env, await leave(env, 8));
        expect(failures(third.verified)).toEqual([]);
        await env.store.inner.write(backup);
        expect(failures(await verify(env, third.text)).map((c) => c.name)).toEqual(["store:fake"]);
      });

    test("a store that cannot read what was left: said so, and never that the record is there", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, BOTH);
      await hit(env, 6);
      env.store.faults.unreadable.add(id(1)).add(id(2));
      const report = await leave(env, 7);
      expect(report.erased.left_in_store.map((l) => l.items)).toEqual([[id(1)], [id(2)]]);
      for (const l of report.erased.left_in_store) {
        expect(l.error).toContain("could not read it now (EIO");
        expect(l.error).not.toContain("is there now");
      }
      expect(report.reason).toContain("2 erased earlier the store could not read");
      expect(report.reason).not.toContain("still in the store");
    });

    test("other content the person put at the ref since is not called the erased record", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, REFUSED);
      await hit(env, 6);
      await env.store.inner.write(
        item(1, { scope: ALICE, owner: ALICE, content: "A new note.", version: 2 }),
      );
      const report = await leave(env, 7);
      expect(report.erased.left_in_store).toEqual([]);
      expect(report.erased.not_found_in_store).toEqual([]);
      expect(report.not_reached.join("\n")).toContain("1 store ref of an item");
      expect(report.not_reached.join("\n")).toContain("other content now");
    });

    test("two people offboarded by one actor at one time: each receipt counts its own", async () => {
      const env = await asked(backend.migrated());
      await env.plane.write(bob, item(50, { scope: BOB, owner: BOB, content: "Bob's." }), at(5));
      const hr: Actor = { ...actor("person:hr"), memberships: [ALICE, BOB, "role:lead"] };
      const lead: Actor = { ...bob, memberships: [BOB, "role:lead"] };
      const desk = item(51, { scope: "role:lead", owner: BOB, content: "The desk." });
      expect((await env.plane.write(lead, desk, at(5))).event.decision).toBe("allow");
      const roles = [{ scope: "role:lead", successor: "person:sam" }];
      // Alice's stops before its report, so its events run on past Bob's.
      env.store.faults.list = async () => {
        throw new DbConnectionLostError("lost");
      };
      await expect(offboard(env.deps, hr, { person: ALICE, roles: [] }, at(6))).rejects.toThrow();
      env.store.faults.list = null;
      await env.store.inner.write(item(9, { scope: BOB, owner: BOB, content: "Never written." }));
      const gone = await offboard(env.deps, hr, { person: BOB, roles }, at(6));
      expect(gone.handover[0]?.items).toEqual([id(51)]);
      const again = await offboard(env.deps, hr, { person: ALICE, roles: [] }, at(7));
      const { statement, verified } = await receiptOf(env, again);
      expect(statement.predicate.earlier?.[0]?.results).toMatchObject({
        items_erased: 4,
        handed_over: 0,
        swept: { deleted: 0, refused: 0 },
      });
      expect(failures(verified)).toEqual([]);
      const bobs = await receiptOf(env, gone);
      expect(bobs.statement.predicate.results).toMatchObject({
        handed_over: 1,
        swept: { deleted: 1, refused: 0 },
      });
    });

    test("a later run over another store: what was left in the first is said unread, and its receipt is unchecked", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, REFUSED);
      await hit(env, 6);
      const first = env.store.adapter;
      env.store.adapter = { ...createFakeAdapter({ history: false }), name: "other" };
      env.deps.adapter = env.store.adapter;
      const report = await leave(env, 7);
      expect(report.erased.left_in_store).toEqual([]);
      expect(report.not_reached.join("\n")).toContain(
        "1 item an earlier offboarding of person:alice erased had a record left in another store than other",
      );
      const { verified } = await receiptOf(env, report);
      expect(failures(verified)).toEqual([]);
      expect(check(verified, "targets")).toMatchObject({ status: "unchecked" });
      expect(check(verified, "targets")?.detail).toContain(first.name);
    });

    test("under shred, the second run shreds, and its receipt holds the key's digest", async () => {
      const env = await asked(backend.migrated(), "shred");
      faultIn(env, BOTH);
      await hit(env, 6);
      const wrapped = wrappedKeyDigests(env.db, ALICE);
      expect(wrapped).toHaveLength(1);
      const report = await leave(env, 7);
      expect(report.shredded?.versions).toEqual([1]);
      expect(report.erased.left_in_store.map((l) => l.items)).toEqual([[id(1)]]);
      const { statement, verified } = await receiptOf(env, report, wrapped);
      expect(statement.predicate.shred?.keys[0]?.wrapped?.sha256).toBe(wrapped[0]?.sha256);
      expect(failures(verified)).toEqual([]);
      // A run after it holds no digest of the key shredded before: said, never valid.
      const third = await receiptOf(env, await leave(env, 8));
      expect(third.statement.predicate.shred?.state).toBe("earlier");
      expect(check(third.verified, "bytes")?.status).toBe("unchecked");
    });

    test("a receipt issued before the card, naming no earlier offboarding, still verifies, with a note", async () => {
      const env = await asked(backend.migrated());
      await hit(env, 6);
      const { statement } = await receiptOf(env, await leave(env, 7));
      const before = structuredClone(statement) as ReceiptStatement;
      delete before.predicate.earlier;
      before.predicate.format = RECEIPT_FORMAT;
      const v = await verify(env, envelopeText(signErasureReceipt(before, signer)));
      expect(failures(v)).toEqual([]);
      expect(v.notes.join("\n")).toContain("1 earlier offboarding");
      // One it does name must be the log's.
      const forged = structuredClone(statement) as ReceiptStatement;
      const named = forged.predicate.earlier?.[0];
      if (named === undefined) throw new Error("the receipt names no earlier offboarding");
      named.results.items_erased = 3;
      const w = await verify(env, envelopeText(signErasureReceipt(forged, signer)));
      expect(failures(w).map((c) => c.name)).toEqual(["record"]);
      expect(failures(w)[0]?.detail).toContain("earlier");
    });
  });

  describe("every later step that could lose the report", () => {
    test("a store that cannot be listed: the report is made and says what was not swept; a second run sweeps", async () => {
      const env = await asked(backend.migrated());
      await env.store.inner.write(
        item(9, { scope: ALICE, owner: ALICE, content: "Never committed." }),
      );
      env.store.faults.list = async (scope) => {
        if (scope === ALICE) throw new Error("EACCES: permission denied, scandir");
      };
      const report = await leave(env, 6);
      expect(report.decision).toBe("allow");
      expect(report.erased.items).toHaveLength(4);
      expect(report.reason).toContain("1 scope not swept");
      expect(report.unfinished).toEqual(["1 scope not swept"]);
      expect(report.not_reached.join("\n")).toMatch(/could not be listed.*person:alice.*EACCES/);
      const deny = report.events.find((e) => e.policy_id === STORE_FAILURE_ID);
      expect(deny).toMatchObject({
        op: "retire",
        item_id: null,
        decision: "deny",
        scope_from: ALICE,
      });
      env.store.faults.list = null;
      const { statement, verified } = await receiptOf(env, report);
      expect(statement.predicate.results).toMatchObject({ kept_back: 0, not_swept: 1 });
      expect(statement.predicate.format).toBe(RECEIPT_FORMAT_2);
      expect(check(verified, "complete")).toMatchObject({ status: "unchecked" });
      expect(check(verified, "complete")?.detail).toContain("1 scope not swept");
      expect(failures(verified)).toEqual([]);
      const second = await leave(env, 7);
      expect(second.reason).toContain("1 left records swept");
      expect(await env.store.inner.read({ adapter: "fake", key: id(9) })).toBeUndefined();
    });

    test("a store that lists nothing: one event for every scope, in the person scope, naming none; the report names the caller's own", async () => {
      const env = await asked(backend.migrated());
      for (let k = 0; k < 40; k++) {
        const who = actor(`person:p${k}`);
        const mine = item(100 + k, { scope: who.id, owner: who.id, content: `Note ${k}.` });
        expect((await env.plane.write(who, mine, at(5))).event.decision).toBe("allow");
      }
      env.store.faults.list = async (scope) => {
        throw Object.assign(new Error(`EACCES: permission denied, scandir '/srv/mem/${scope}'`), {
          code: "EACCES",
        });
      };
      const report = await leave(env, 6);
      const denies = report.events.filter((e) => e.policy_id === STORE_FAILURE_ID);
      expect(denies).toHaveLength(1);
      expect(denies[0]).toMatchObject({ item_id: null, scope_from: ALICE, scope_to: null });
      expect(denies[0]?.reason).toContain("could not list 42 scopes (EACCES)");
      for (const e of report.events) expect(e.reason).not.toMatch(/srv|team:core|person:p[0-9]/);
      const said = report.not_reached.join("\n");
      expect(said).toContain("person:alice (EACCES: permission denied");
      expect(said).toContain("team:core (EACCES");
      expect(said).toContain("40 scopes person:alice is not a member of (EACCES)");
      expect(JSON.stringify(report)).not.toMatch(/person:p[0-9]/);
      const { statement, verified } = await receiptOf(env, report);
      expect(statement.predicate.results.not_swept).toBe(42);
      expect(failures(verified)).toEqual([]);
    });

    test("a put-back the store fails in a scope the caller is no member of is counted, never named", async () => {
      const [mine, theirs] = backend.migratedPair();
      const env = await asked(mine);
      keepChain(theirs, seededKeeper(70));
      const secret: Actor = { ...bob, memberships: [BOB, "team:secret"] };
      const held = { scope: "team:secret", owner: BOB };
      await env.plane.write(secret, item(8, { ...held, content: "The launch." }), at(5));
      await env.store.inner.write(item(9, { ...held, content: "Traced.", lineage: [id(1)] }));
      env.store.faults.deleted = async (key) => {
        if (key !== id(9)) return;
        env.store.faults.deleted = null;
        const other = createPlane({ ...env.deps, db: theirs });
        await other.write(secret, item(9, { ...held, content: "Bob's own note." }), at(6));
        env.store.faults.write = async () => {
          throw new Error(`ENOSPC: no space left on device, write '/srv/mem/${id(9)}.md'`);
        };
      };
      const report = await leave(env, 6);
      env.store.faults.write = null;
      expect(report.unfinished).toEqual(["1 store record not put back"]);
      expect(report.not_reached.join("\n")).toContain(
        "1 store record in scopes person:alice is not a member of",
      );
      const { events, ...answer } = report;
      expect(JSON.stringify(answer)).not.toMatch(/team:secret|srv/);
      expect(JSON.stringify(answer)).not.toContain(id(9));
      const deny = events.find((e) => e.policy_id === STORE_FAILURE_ID);
      expect(JSON.stringify(deny)).not.toMatch(/team:secret|srv/);
      expect(JSON.stringify(deny)).not.toContain(id(9));
    });

    test("a put-back the store fails: the report is made and names the item the store lost", async () => {
      const [mine, theirs] = backend.migratedPair();
      const env = await asked(mine);
      keepChain(theirs, seededKeeper(70));
      await env.store.inner.write(
        item(9, { scope: "team:core", owner: BOB, content: "Traced.", lineage: [id(1)] }),
      );
      // Another handle commits item 9 while the sweep is deleting its record.
      env.store.faults.deleted = async (key) => {
        if (key !== id(9)) return;
        env.store.faults.deleted = null;
        const w = await createPlane({ ...env.deps, db: theirs }).write(
          bob,
          item(9, { scope: "team:core", owner: BOB, content: "Bob's own note." }),
          at(6),
        );
        expect(w.event.decision, w.event.reason).toBe("allow");
        env.store.faults.write = async () => {
          throw new Error("ENOSPC: no space left on device");
        };
      };
      const report = await leave(env, 6);
      env.store.faults.write = null;
      expect(report.decision).toBe("allow");
      expect(report.events.at(-1)?.policy_id).toBe(OFFBOARD_REPORT_ID);
      const deny = report.events.find((e) => e.policy_id === STORE_FAILURE_ID);
      expect(deny).toMatchObject({ item_id: null, decision: "deny", scope_from: ALICE });
      expect(deny?.reason).toContain("took 1 store record that another handle changed");
      expect(report.unfinished).toEqual(["1 store record not put back"]);
      expect(report.not_reached.join("\n")).toContain("ENOSPC");
      expect(report.not_reached.join("\n")).toMatch(/could not be put back.*may no longer hold it/);
      expect((await receiptOf(env, report)).statement.predicate.results.kept_back).toBe(0);
    });

    test("a log that takes no more: the error says what stands and what to do, and the run after it completes", async () => {
      const env = await asked(backend.migrated());
      faultIn(env, BOTH);
      env.store.faults.list = async () => {
        env.lock.locked = true;
      };
      const failed = await leave(env, 6).catch((e: unknown) => e);
      env.lock.locked = false;
      env.store.faults.list = null;
      expect(failed).toBeInstanceOf(UnreportedErasureError);
      const e = failed as UnreportedErasureError;
      expect(e.account).toContain("4 items of person:alice are erased, and that stands");
      expect(e.account).toContain("1 store record left in the store");
      expect(e.account).toContain("1 found nowhere");
      expect(e.account).toContain("offboard person:alice again");
      expect(e.account).not.toContain("locked");
      expect(e.message).toContain("database is locked");
      expect((await leave(env, 7)).reason).toContain("completes the offboarding begun at");
    });

    test("a checkpoint the database refuses after the report: the report is answered and says so", async () => {
      const env = await asked(backend.migrated(), "shred");
      const prepare = env.db.prepare;
      env.db.prepare = (sql) => {
        if (/wal_checkpoint/.test(sql)) throw new Error("disk I/O error");
        return prepare(sql);
      };
      const report = await leave(env, 6);
      env.db.prepare = prepare;
      expect(report.decision).toBe("allow");
      expect(report.shredded?.versions).toEqual([1]);
      const said = report.not_reached.join("\n").includes("could not be truncated after the shred");
      expect(said).toBe(env.db.dialect === "sqlite");
    });

    test("a connection lost at the report's own commit: whether it was made is said to be unknown", async () => {
      const env = await asked(backend.migrated());
      env.store.faults.list = async () => {
        throw new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432", true);
      };
      const e = (await leave(env, 6).catch((x: unknown) => x)) as DbConnectionLostError;
      expect(logUnavailableWords(e)).toContain("whether the report was made is not known");
      expect(logUnavailableWords(e)).not.toContain("stays frozen");
    });

    test("a lost connection keeps its own error, which says the erasure stands", async () => {
      const env = await asked(backend.migrated());
      env.store.faults.list = async () => {
        throw new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432");
      };
      const e = (await leave(env, 6).catch((x: unknown) => x)) as DbConnectionLostError;
      expect(e).toBeInstanceOf(DbConnectionLostError);
      const words = logUnavailableWords(e);
      expect(words).toContain("4 items of person:alice are erased, and that stands");
      expect(words).not.toMatch(/ECONN|10\.0\.0\.5/);
      expect(logUnavailableWords(e, { ids: false })).not.toContain("person:alice");
    });
  });

  for (const mode of ["redact", "shred"] as const)
    test(`an unlisted scope's never-committed record, after the report: adopted under redaction only (${mode})`, async () => {
      const env = await asked(backend.migrated(), mode);
      await env.store.inner.write(
        item(9, { scope: ALICE, owner: ALICE, content: "Never committed." }),
      );
      env.store.faults.list = async () => {
        throw new Error("the store is unavailable");
      };
      await leave(env, 6);
      env.store.faults.list = null;
      const adopting = adoptStoreItems(env.deps, alice, ALICE, at(7));
      if (mode === "redact") {
        await adopting;
        expect(itemById(env.db, id(9))?.content).toBe("Never committed.");
      } else {
        expect((await adopting).denials.map((d) => d.policy_id)).toEqual([
          "engram/erasure/shredded",
        ]);
        expect(itemById(env.db, id(9))).toBeUndefined();
      }
    });

  test("a log that met no fault: the report's words and the receipt's fields are as before the card", async () => {
    const env = await asked(backend.migrated());
    const report = await leave(env, 6);
    expect(report.reason).toBe(
      "offboarded person:alice: 4 items erased, 0 handed over in 0 role scopes",
    );
    expect(report.erased.left_in_store).toEqual([]);
    expect(report.erased.not_found_in_store).toEqual([]);
    const { statement } = await receiptOf(env, report);
    expect(Object.keys(statement.predicate.results)).not.toContain("not_swept");
    expect(statement.predicate.earlier).toBeUndefined();
  });
});

// The signed erasure receipt (card E9.14): a content-free in-toto Statement
// of one offboarding, in E9.15's DSSE envelope, and its verification against
// the log and the stores, answering valid, invalid or unchecked. The
// acceptance: the tamper cases (an edited receipt, a flipped hash, a swapped
// key, a truncated tail) are all detected. Around it: no content or name in
// the bytes (AGENTS.md rule 12), deterministic bytes for a log, a clock and a
// key, the per-store limits ADR 0051 names, the residue a reread finds, and
// inspeximus's header and pinning cases, ported (docs/absorbed.md).
//
// The review fix pass (review-e9-14): the store a receipt names is bound by
// its identity and checked against the log's live records (E9.14-1); every
// check that lowers the verdict has a test that fails without it (E9.14-4);
// under redaction a log's own bytes are checked too (E9.14-5), so valid is
// reached here only on a SQLite file after reclaimSqlite; the sealed flag is
// checked (E9.14-9) and a rotation's keys are trusted together (E9.14-6).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import type { Actor } from "../../src/actor.ts";
import { type Adapter, NotDeletableError, type StoreRef } from "../../src/adapter.ts";
import {
  envelopeText,
  IN_TOTO_PAYLOAD_TYPE,
  payloadBytes,
  signEnvelope,
} from "../../src/audit/dsse.ts";
import { headAt } from "../../src/audit/report.ts";
import { keepDigestKey, rotateDigestKey } from "../../src/crypto/digest-key.ts";
import type { KeyProvider } from "../../src/crypto/keys.ts";
import { markSealingStore } from "../../src/crypto/sealed.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { chainCanonical, keepChain, readGenesis } from "../../src/log/chain.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { reclaimSqlite, sqliteSlack } from "../../src/log/sqlite-bytes.ts";
import { writeCheckpoint } from "../../src/log/verify.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import {
  erasureReceipt,
  RECEIPT_EXIT,
  RECEIPT_PREDICATE_TYPE,
  type ReceiptStatement,
  type ReceiptVerification,
  type ReceiptVerifyOptions,
  receiptBytes,
  receiptHash,
  receiptLimits,
  signErasureReceipt,
  verifyErasureReceipt,
  wrappedKeyDigests,
  wrappedKeysIn,
} from "../../src/receipt.ts";
import type { Policy } from "../../src/schema.ts";
import { forEachBackend, sqliteBackend } from "../db/backends.ts";
import { fakeKeyProvider, seededBytes } from "../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { id, item, testPolicy } from "./plane/helpers.ts";

const ALICE = "person:alice";
const BOB = "person:bob";
const ROLE = "role:lead";
const CANARY = "CANARY-e914-5c1d";
const at = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
const ISSUED = "2026-12-02T08:00:00.000Z";
/** The store's identity as a surface gives it (the CLI: kind and canonical root). */
const STORE_ID = "fake:store-914";

const alice: Actor = {
  id: ALICE,
  level: "person",
  memberships: [ALICE, ROLE, "team:core"],
  source: "user",
};

const signer = fixedSigner();
const other = fixedSigner("another operator");

const shredPolicy = (): Policy => ({ ...testPolicy(), erasure: { mode: "shred" } }) as Policy;

interface Fixture {
  db: Db;
  deps: PlaneDeps;
  adapter: Adapter;
  policy: Policy;
  provider: KeyProvider | undefined;
  statement: ReceiptStatement;
  text: string;
  /** The offboarding's begin and report seqs. */
  seqs: { begin: number; report: number };
  /** What the verifier is given by default: the policy, the operator's key, the store and its identity. */
  options: ReceiptVerifyOptions;
}

interface Setup {
  mode?: "redact" | "shred";
  adapter?: Adapter;
  /** The adapter the receipt is issued against, when not the plane's (a sealing mark). */
  issuedAgainst?: Adapter;
  /** Before the offboarding: more writes, a store fault, a checkpoint. */
  before?: (plane: ReturnType<typeof createPlane>, deps: PlaneDeps) => Promise<void>;
  /** The keys the issuer trusts the log's checkpoints under. */
  trusted?: string[];
  /** Offboard twice at the same time, the receipt for the second (an earlier shred). */
  twice?: true;
  /** Issue without a store identity. */
  noIdentity?: true;
  /** The policy, when not the mode's own. */
  policy?: Policy;
  /** Writes before the chain begins (card GV50, item 10): unchained events, then keepChain. */
  preChain?: (plane: ReturnType<typeof createPlane>, deps: PlaneDeps) => Promise<void>;
}

/** The fixture: a chained, keyed log; alice's person items, a team item and a role item; her offboarding; its receipt. */
async function receipted(db: Db, setup: Setup = {}): Promise<Fixture> {
  migrate(db);
  if (setup.preChain === undefined) keepChain(db, seededKeeper(914));
  const digest = keepDigestKey(db, { newKey: () => seededBytes("digest 914")(32) });
  const policy = setup.policy ?? (setup.mode === "shred" ? shredPolicy() : testPolicy());
  const provider = setup.mode === "shred" ? fakeKeyProvider({ seed: "keys 914" }) : undefined;
  const adapter = setup.adapter ?? createFakeAdapter({ history: false });
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    newId: () => id(914_000 + ++n),
    digest,
    ...(provider ? { keyProvider: provider } : {}),
  };
  const plane = createPlane(deps);
  if (setup.preChain !== undefined) {
    await setup.preChain(plane, deps);
    keepChain(db, seededKeeper(914));
  }
  const mine = (k: number) => item(k, { scope: ALICE, owner: ALICE, content: `${CANARY} ${k}` });
  await plane.write(alice, mine(1), at(1));
  await plane.write(alice, mine(2), at(2));
  await plane.write(alice, mine(3), at(3));
  await plane.write(
    alice,
    item(4, { scope: "team:core", owner: ALICE, content: `${CANARY} team` }),
    at(4),
  );
  await plane.write(
    alice,
    item(5, { scope: ROLE, owner: ALICE, content: "the role's note" }),
    at(4),
  );
  await setup.before?.(plane, deps);
  const wrapped = wrappedKeyDigests(db, ALICE);
  let report = await offboard(
    deps,
    alice,
    { person: ALICE, roles: [{ scope: ROLE, successor: BOB }] },
    at(6),
  );
  expect(report.decision).toBe("allow");
  if (setup.twice) report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(6));
  const seqs = {
    begin: (report.events[0] as { seq: number }).seq,
    report: (report.events.at(-1) as { seq: number }).seq,
  };
  const statement = erasureReceipt(db, {
    ...seqs,
    at: ISSUED,
    policy,
    digest,
    adapter: setup.issuedAgainst ?? adapter,
    ...(setup.noIdentity ? {} : { storeIdentity: STORE_ID }),
    wrapped,
    verify: ed25519Check,
    trusted: setup.trusted ?? [signer.key],
  });
  const text = envelopeText(signErasureReceipt(statement, signer));
  return {
    db,
    deps,
    adapter,
    policy,
    provider,
    statement,
    text,
    seqs,
    options: {
      policy,
      trusted: [signer.key],
      verify: ed25519Check,
      stores: [{ name: adapter.name, adapter, identity: STORE_ID }],
      ...(provider ? { keyProvider: provider } : {}),
    },
  };
}

const reparse = (text: string) => JSON.parse(text) as unknown;
const payload = (text: string) =>
  JSON.parse(
    payloadBytes(reparse(text) as Parameters<typeof payloadBytes>[0]).toString("utf8"),
  ) as ReceiptStatement;
/** The statement changed and signed again (by the operator, unless another key is named). */
const resigned = (s: ReceiptStatement, change: (s: ReceiptStatement) => void, by = signer) => {
  const copy = structuredClone(s);
  change(copy);
  return reparse(envelopeText(signErasureReceipt(copy, by)));
};
const failedAt = (v: { checks: { name: string; status: string }[] }) =>
  v.checks.find((c) => c.status === "fail")?.name ?? null;
const uncheckedAt = (v: { checks: { name: string; status: string }[] }) =>
  v.checks.filter((c) => c.status === "unchecked").map((c) => c.name);
const detailOf = (v: ReceiptVerification, name: string) =>
  v.checks.find((c) => c.name === name)?.detail ?? "";
/**
 * The verdict the checks but `bytes` give: on a memory or Postgres log the
 * bytes check is unchecked by design (E9.14-5), so a test about another check
 * reads the rest with this, and the bytes tests below read the whole.
 */
const apartFromBytes = (v: ReceiptVerification) => {
  const rest = v.checks.filter((c) => c.name !== "bytes");
  if (rest.some((c) => c.status === "fail")) return "invalid";
  return rest.some((c) => c.status === "unchecked") ? "unchecked" : "valid";
};

/**
 * Truncates the log's tail as someone with database access and the code, but
 * no key, does (packages/core/test/property/chain.test.ts, "tail truncated,
 * head rewritten"): the chain's rows from `keep`, the events after the last
 * one kept, and the head row rewritten, so the shorter chain verifies.
 */
function truncateTail(db: Db, keep: number) {
  const row = db.prepare("SELECT hash FROM chain WHERE pos = ?").get(keep - 1);
  const last = db.prepare("SELECT max(seq) AS s FROM chain WHERE pos < ?").get(keep)?.s;
  const s = last === null || last === undefined ? -1 : Number(last);
  db.prepare("DELETE FROM chain WHERE pos >= ?").run(keep);
  db.prepare("DELETE FROM events WHERE seq > ?").run(s);
  db.prepare("DELETE FROM chain_salts WHERE seq > ?").run(s);
  db.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
    keep,
    String(row?.hash),
    s,
  );
}

/** A projection row put back for an erased item, copied from a live one's columns. */
function reinsertItem(db: Db, from: string, as: string) {
  const row = db.prepare("SELECT * FROM items WHERE id = ?").get(from) as Record<string, unknown>;
  const cols = Object.keys(row);
  db.prepare(
    `INSERT INTO items (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
  ).run(...cols.map((c) => (c === "id" ? as : (row[c] as string | number | null))));
}

/** A store that has moved for one record: its read finds nothing there, the record stays. */
function movedFor(key: string): Adapter {
  const inner = createFakeAdapter({ history: false });
  return { ...inner, read: async (ref) => (ref.key === key ? undefined : inner.read(ref)) };
}

/** A store whose delete of one record fails, transiently (a store failure: the item is kept back). */
function failingFor(key: string): Adapter {
  const inner = createFakeAdapter({ history: false });
  return {
    ...inner,
    delete: async (ref: StoreRef) => {
      if (ref.key === key) throw new Error("the store timed out");
      return inner.delete(ref);
    },
    deleteIf: async (ref: StoreRef, expected: string) => {
      if (ref.key === key) throw new Error("the store timed out");
      return (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, expected);
    },
  };
}

forEachBackend((backend) => {
  describe("the acceptance: every tamper case is detected", () => {
    // Found by card GV32b's gates: a question the leaver asked another person
    // (card TW16) is erased with the leaver from the asked person's scope, and
    // the receipt counted erase events of the person scope only, so an
    // offboarding that erased one had no receipt at all, after the erasure.
    test("an offboarding that erases a question the leaver asked another person has its receipt, which counts it", async () => {
      const policy = {
        ...testPolicy(),
        approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 604_800 }] },
      } as Policy;
      const f = await receipted(backend.migrated(), {
        policy,
        before: async (plane) => {
          const ask = await plane.askPerson(alice, BOB, `${CANARY} when is the freeze?`, at(5));
          expect(ask.decision, ask.event.reason).toBe("allow");
        },
      });
      const plain = await receipted(sqliteBackend.migrated(), { policy });
      expect(f.statement.predicate.results.items_erased).toBe(
        plain.statement.predicate.results.items_erased + 1,
      );
      expect(f.statement.predicate.manifest.erase).toBe(f.statement.predicate.results.items_erased);
      expect(f.statement.predicate.results.store.no_record).toBe(1);
      expect(f.text).not.toContain(CANARY);
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(apartFromBytes(v), JSON.stringify(v.checks)).toBe("valid");
    });
    test("the receipt as issued: every check agrees, and only the log's bytes are left unread", async () => {
      const f = await receipted(backend.migrated());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.checks.map((c) => [c.name, c.status])).toEqual([
        ["envelope", "ok"],
        ["signature", "ok"],
        ["statement", "ok"],
        ["chain", "ok"],
        ["head", "ok"],
        ["offboarding", "ok"],
        ["subject", "ok"],
        ["record", "ok"],
        ["targets", "ok"],
        ["complete", "ok"],
        ["log", "ok"],
        ["store:fake", "ok"],
        // A memory or Postgres log: under redaction never valid (E9.14-5).
        ["bytes", "unchecked"],
      ]);
      expect(detailOf(v, "bytes")).toContain("research/results/h3-erasure-residue.json");
      expect(v.verdict).toBe("unchecked");
      expect(apartFromBytes(v)).toBe("valid");
      expect(RECEIPT_EXIT[v.verdict]).toBe(3);
    });

    test("an edited receipt fails at its signature", async () => {
      const f = await receipted(backend.migrated());
      const s = payload(f.text);
      s.predicate.results.items_erased += 1;
      const env = reparse(f.text) as { payload: string };
      env.payload = receiptBytes(s).toString("base64");
      const v = await verifyErasureReceipt(f.db, env, f.options);
      expect(v.verdict).toBe("invalid");
      expect(failedAt(v)).toBe("signature");
    });

    test("a flipped hash fails: in the receipt, re-signed by the operator, at the record; in the log, at the chain", async () => {
      const f = await receipted(backend.migrated());
      const flip = (h: string) => (h[0] === "0" ? "1" : "0") + h.slice(1);
      const lying = resigned(f.statement, (s) => {
        s.predicate.manifest.merkle_root = flip(s.predicate.manifest.merkle_root);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);

      const row = f.db.prepare("SELECT pos, hash FROM chain WHERE kind = 'manifest'").get();
      f.db
        .prepare("UPDATE chain SET hash = ? WHERE pos = ?")
        .run(flip(String(row?.hash)), Number(row?.pos));
      const w = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "chain"]);
    });

    test("a swapped key fails at the signature: the receipt re-signed under another key, or another key trusted", async () => {
      const f = await receipted(backend.migrated());
      const theirs = resigned(f.statement, () => {}, other);
      const v = await verifyErasureReceipt(f.db, theirs, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "signature"]);
      const w = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        trusted: [other.key],
      });
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "signature"]);
      // The keyid is a hint (DSSE): naming another key changes nothing.
      const hinted = reparse(f.text) as { signatures: { keyid: string }[] };
      (hinted.signatures[0] as { keyid: string }).keyid = other.key;
      const h = await verifyErasureReceipt(f.db, hinted, f.options);
      expect(apartFromBytes(h)).toBe("valid");
    });

    test("a truncated tail fails: the log cut below the receipt's head, or a store target dropped and re-signed", async () => {
      // The report cut off: the chain left verifies, and the receipt's head is beyond it.
      const truncated = await receipted(backend.migrated());
      truncateTail(truncated.db, truncated.statement.predicate.log.head.size - 1);
      const v = await verifyErasureReceipt(
        truncated.db,
        reparse(truncated.text),
        truncated.options,
      );
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "head"]);
      // Cut through the offboarding's manifest: its redactions are no longer accounted for.
      const deeper = await receipted(backend.migrated());
      truncateTail(deeper.db, deeper.statement.predicate.log.head.size - 2);
      const d = await verifyErasureReceipt(deeper.db, reparse(deeper.text), deeper.options);
      expect([d.verdict, failedAt(d)]).toEqual(["invalid", "chain"]);

      const f = await receipted(backend.migrated());
      const dropped = resigned(f.statement, (s) => {
        s.predicate.targets = s.predicate.targets.filter((t) => t.kind !== "store");
        s.predicate.cannot_prove = s.predicate.cannot_prove.filter((c) => c.target !== "fake");
      });
      const w = await verifyErasureReceipt(f.db, dropped, f.options);
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "targets"]);
    });
  });

  describe("E9.14-1: the store reread is the store erased from", () => {
    test("another store of the same kind (another identity) is unchecked, never valid and never invalid (E914V-2)", async () => {
      const f = await receipted(backend.migrated());
      // Even holding an erased record: another identity is no evidence against the receipt.
      await f.adapter.write(item(1, { scope: ALICE, owner: ALICE, content: "a backup" }));
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: f.adapter, identity: "fake:another-root" }],
      });
      expect([v.verdict, failedAt(v)]).toEqual(["unchecked", null]);
      expect(detailOf(v, "store:fake")).toBe(
        "the store given has another identity than the store the receipt was issued against: another store, or this store moved or renamed; give the store's root as it was when erased from to check it",
      );
    });

    test("an empty store given under the right identity holds none of the log's live records: unchecked, never valid", async () => {
      const f = await receipted(backend.migrated());
      const empty = createFakeAdapter({ history: false });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: empty, identity: STORE_ID }],
      });
      expect(apartFromBytes(v)).toBe("unchecked");
      expect(uncheckedAt(v)).toContain("store:fake");
      expect(detailOf(v, "store:fake")).toContain(
        "2 of 2 records the log still names are not in the store given",
      );
    });

    test("no identity given, a receipt that binds none, or a missing root are unchecked", async () => {
      const f = await receipted(backend.migrated());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: f.adapter }],
      });
      expect(uncheckedAt(v)).toContain("store:fake");
      expect(detailOf(v, "store:fake")).toContain("identity was not given");
      const g = await receipted(backend.migrated(), { noIdentity: true });
      expect(g.statement.predicate.targets.find((t) => t.kind === "store")).toMatchObject({
        identity: null,
      });
      const w = await verifyErasureReceipt(g.db, reparse(g.text), g.options);
      expect(detailOf(w, "store:fake")).toContain("binds no store identity");
      const x = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", problem: "the store root given does not exist" }],
      });
      expect([apartFromBytes(x), detailOf(x, "store:fake")]).toEqual([
        "unchecked",
        "the store root given does not exist",
      ]);
    });

    test("a store with no live record of the log cannot be told from an empty one: unchecked", async () => {
      const f = await receipted(backend.migrated(), {
        before: async (_plane, deps) => {
          // The team and role records leave the store, as if written elsewhere.
          for (const k of [4, 5]) await deps.adapter.delete({ adapter: "fake", key: id(k) });
          deps.db.prepare("DELETE FROM items WHERE id IN (?, ?)").run(id(4), id(5));
        },
      });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(detailOf(v, "store:fake")).toContain("names no live record in this store");
      expect(uncheckedAt(v)).toContain("store:fake");
    });
  });

  describe("what the verifier cannot prove gives unchecked, never valid", () => {
    test("no trusted key: the signature is not checked", async () => {
      const f = await receipted(backend.migrated());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), { ...f.options, trusted: [] });
      expect(v.verdict).toBe("unchecked");
      expect(uncheckedAt(v)).toEqual(["signature", "bytes"]);
      expect(RECEIPT_EXIT[v.verdict]).toBe(3);
    });

    test("a store the receipt names and the verifier was not given, or cannot read, is unchecked; its error's words are not echoed", async () => {
      const f = await receipted(backend.migrated());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), { ...f.options, stores: [] });
      expect([v.verdict, uncheckedAt(v)]).toEqual(["unchecked", ["store:fake", "bytes"]]);
      const broken: Adapter = {
        ...f.adapter,
        read: () => Promise.reject(new Error(`the store is down at /secret/${id(1)}`)),
        list: () => Promise.reject(new Error("the store is down")),
      };
      const w = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: broken, identity: STORE_ID }],
      });
      expect(w.verdict).toBe("unchecked");
      expect(detailOf(w, "store:fake")).toBe("the store could not be reread (Error)");
    });

    test("a store with a history of its own (Letta's git) still holds the erased versions: unchecked, named", async () => {
      const f = await receipted(backend.migrated(), {
        adapter: createFakeAdapter({ history: true }),
      });
      expect(f.statement.predicate.cannot_prove).toContainEqual({
        target: "fake",
        what: expect.stringContaining("history of its own"),
      });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.verdict).toBe("unchecked");
      const store = v.checks.find((c) => c.name === "store:fake");
      expect(store?.status).toBe("unchecked");
      expect(store?.detail).toContain("3 erased records");
    });

    test("a record left in a store that refuses the delete stays named until the person deletes it there", async () => {
      const inner = createFakeAdapter({ history: false });
      const refusing: Adapter = {
        ...inner,
        delete: async (ref: StoreRef) => {
          if (ref.key === id(2))
            throw new NotDeletableError(`${ref.key} is read-only to the plane`);
          return inner.delete(ref);
        },
        deleteIf: async (ref: StoreRef, expected: string) => {
          if (ref.key === id(2))
            throw new NotDeletableError(`${ref.key} is read-only to the plane`);
          return (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, expected);
        },
      };
      const f = await receipted(backend.migrated(), { adapter: refusing });
      expect(f.statement.predicate.results.store).toMatchObject({ deleted: 2, left_in_store: 1 });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(apartFromBytes(v)).toBe("unchecked");
      expect(detailOf(v, "store:fake")).toContain("1 record left in the store");
      await inner.delete({ adapter: "fake", key: id(2) });
      const w = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(apartFromBytes(w)).toBe("valid");
    });

    test("an item kept back by a store failure, or one not handed over, leaves the erasure incomplete: unchecked", async () => {
      const f = await receipted(backend.migrated(), { adapter: failingFor(id(2)) });
      expect(f.statement.predicate.results).toMatchObject({ items_erased: 2, kept_back: 1 });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.checks.find((c) => c.name === "complete")).toMatchObject({
        status: "unchecked",
        detail: "1 item kept back by a store failure, not erased; offboarding again completes it",
      });
      expect(apartFromBytes(v)).toBe("unchecked");
    });

    test("a record in the person scope that the log does not account for is unchecked", async () => {
      const f = await receipted(backend.migrated());
      await f.adapter.write(item(77, { scope: ALICE, owner: ALICE, content: "by hand" }));
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(detailOf(v, "store:fake")).toContain(
        "1 record in the erased person scope that the log does not account for",
      );
      expect(apartFromBytes(v)).toBe("unchecked");
    });

    test("a ref the erasure found empty is not proven deleted: unchecked", async () => {
      const f = await receipted(backend.migrated(), { adapter: movedFor(id(3)) });
      expect(f.statement.predicate.results.store).toMatchObject({ deleted: 2, not_found: 1 });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(detailOf(v, "store:fake")).toContain(
        "1 ref the erasure found empty is not proven deleted",
      );
      expect(apartFromBytes(v)).toBe("unchecked");
    });
  });

  describe("a reread that contradicts the receipt is invalid", () => {
    test("an erased record written back into the store", async () => {
      const f = await receipted(backend.migrated());
      await f.adapter.write(item(1, { scope: ALICE, owner: ALICE, content: "back" }));
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "store:fake"]);
    });

    test("an erased item put back in the projection, or an explanation row of one", async () => {
      const f = await receipted(backend.migrated());
      reinsertItem(f.db, id(4), id(1));
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([v.verdict, failedAt(v), detailOf(v, "log")]).toEqual([
        "invalid",
        "log",
        "1 erased item back in the projection",
      ]);
      const g = await receipted(backend.migrated());
      const begin = g.db.prepare("SELECT id FROM events WHERE seq = ?").get(g.seqs.begin);
      g.db
        .prepare("INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, 99, ?, ?)")
        .run(String(begin?.id), id(2), "{}");
      const w = await verifyErasureReceipt(g.db, reparse(g.text), g.options);
      expect([w.verdict, failedAt(w), detailOf(w, "log")]).toEqual([
        "invalid",
        "log",
        "1 explanation row of erased items",
      ]);
    });

    test("a store whose history or sealing differs from the receipt's", async () => {
      const f = await receipted(backend.migrated());
      const withHistory = createFakeAdapter({ history: true });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: withHistory, identity: STORE_ID }],
      });
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "targets"]);
      expect(detailOf(v, "targets")).toContain("keeps history of its own");
      // A receipt stating a sealed store over one Engram does not seal (E9.14-9), and the reverse.
      const g = await receipted(backend.migrated(), {
        issuedAgainst: markSealingStore({ ...createFakeAdapter({ history: false }) }),
      });
      expect(g.statement.predicate.targets.find((t) => t.kind === "store")).toMatchObject({
        sealed: true,
      });
      const w = await verifyErasureReceipt(g.db, reparse(g.text), g.options);
      expect([w.verdict, failedAt(w), detailOf(w, "targets")]).toEqual([
        "invalid",
        "targets",
        "the store fake is not sealed by Engram, which the receipt states otherwise",
      ]);
      const x = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [{ name: "fake", adapter: markSealingStore({ ...f.adapter }), identity: STORE_ID }],
      });
      expect([x.verdict, failedAt(x)]).toEqual(["invalid", "targets"]);
    });

    test("another policy given to verify", async () => {
      const f = await receipted(backend.migrated());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        policy: { ...f.policy, version: 2 },
      });
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });

    test("a limit dropped from what it cannot prove, re-signed by the operator", async () => {
      const f = await receipted(backend.migrated());
      const lying = resigned(f.statement, (s) => {
        s.predicate.cannot_prove = s.predicate.cannot_prove.slice(1);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });

    test("the subject repointed at another person, re-signed by the operator (inspeximus: every header field is bound)", async () => {
      const f = await receipted(backend.migrated());
      const keyring = keepDigestKey(f.db, { newKey: () => new Uint8Array(32) });
      const lying = resigned(f.statement, (s) => {
        s.predicate.subject = receiptHash(keyring.current, "subject", BOB);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "subject"]);
    });

    test("a flipped count re-signed by the operator (inspeximus: a flipped verdict still fails)", async () => {
      const f = await receipted(backend.migrated());
      const lying = resigned(f.statement, (s) => {
        s.predicate.results.store.deleted -= 1;
        s.predicate.results.store.left_in_store += 1;
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });
  });

  describe("each structural check stops a receipt at its own step (E9.14-4)", () => {
    test("a head whose hash is rewritten and re-signed fails at the head", async () => {
      const f = await receipted(backend.migrated());
      const lying = resigned(f.statement, (s) => {
        const h = s.predicate.log.head.hash;
        s.predicate.log.head.hash = (h[0] === "0" ? "1" : "0") + h.slice(1);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([failedAt(v), detailOf(v, "head")]).toEqual([
        "head",
        expect.stringContaining("is not the receipt's head"),
      ]);
    });

    test("a head moved before the report, re-signed, fails at the offboarding", async () => {
      const f = await receipted(backend.migrated());
      const genesis = readGenesis(f.db) as { start: number };
      const earlier = headAt(f.db, f.statement.predicate.log.head.size - 1, genesis.start);
      const lying = resigned(f.statement, (s) => {
        s.predicate.log.head = earlier as typeof s.predicate.log.head;
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([failedAt(v), detailOf(v, "offboarding")]).toEqual([
        "offboarding",
        expect.stringContaining("is after the receipt's head"),
      ]);
    });

    test("another log's id, re-signed, fails at the chain", async () => {
      const f = await receipted(backend.migrated());
      const lying = resigned(f.statement, (s) => {
        s.predicate.log.id = "ab".repeat(16);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([failedAt(v), detailOf(v, "chain")]).toEqual([
        "chain",
        expect.stringContaining("not this log"),
      ]);
    });

    test("a log target of another backend, its limits rewritten to match and re-signed, fails at the targets", async () => {
      const f = await receipted(backend.migrated());
      const lying = resigned(f.statement, (s) => {
        const p = s.predicate;
        for (const t of p.targets)
          if (t.kind === "log") t.backend = backend.name === "sqlite" ? "postgres" : "sqlite";
        p.cannot_prove = receiptLimits(p.targets, p.erasure_mode, p.shred);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([failedAt(v), detailOf(v, "targets")]).toEqual([
        "targets",
        expect.stringContaining("does not name this log"),
      ]);
    });

    test("a payload not in canonical form, though signed, fails at the statement", async () => {
      const f = await receipted(backend.migrated());
      const pretty = Buffer.from(JSON.stringify(f.statement, null, 2), "utf8");
      const env = signEnvelope(IN_TOTO_PAYLOAD_TYPE, pretty, signer);
      const v = await verifyErasureReceipt(f.db, reparse(envelopeText(env)), f.options);
      expect([failedAt(v), detailOf(v, "statement")]).toEqual([
        "statement",
        "the payload is not in the canonical form the plane issues",
      ]);
    });

    test("another payload type, signed under it, fails at the envelope", async () => {
      const f = await receipted(backend.migrated());
      const env = signEnvelope("application/json", receiptBytes(f.statement), signer);
      const v = await verifyErasureReceipt(f.db, reparse(envelopeText(env)), f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "envelope"]);
    });

    test("a begin mark its report does not close, re-signed, fails at the offboarding", async () => {
      // Two offboardings by one actor at one time: the second's report closes only its own begin.
      const f = await receipted(backend.migrated(), { twice: true });
      const first = f.db
        .prepare(
          "SELECT seq FROM events WHERE seq < ? AND body LIKE '%engram/offboard/begin%' ORDER BY seq DESC LIMIT 1",
        )
        .get(f.seqs.begin);
      const lying = resigned(f.statement, (s) => {
        s.predicate.log.begin_seq = Number(first?.seq);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([failedAt(v), detailOf(v, "offboarding")]).toEqual([
        "offboarding",
        expect.stringContaining("is not the report of the offboarding begun"),
      ]);
    });
  });

  // The second review of card GV49's fix pass: a person who set a facet
  // withhold leaves facet commitments in her erase events, a keyed residue
  // the receipt names among what it cannot prove; anyone else's does not.
  describe("the facet commitments an offboarding keeps (card GV49)", () => {
    for (const mode of ["redact", "shred"] as const)
      test(`a person who set a facet withhold: the receipt names the commitments, and verifies as before${mode === "shred" ? ", under shred" : ""}`, async () => {
        const f = await receipted(backend.migrated(), {
          ...(mode === "shred" ? { mode } : {}),
          before: async (plane) => {
            const c = await plane.withhold(alice, { facet: "expertise" }, at(5));
            expect(c.decision, c.event.reason).toBe("allow");
          },
        });
        const named = f.statement.predicate.cannot_prove.filter((l) =>
          l.what.includes("facet withhold"),
        );
        expect(named).toHaveLength(1);
        expect(named[0]?.what).toContain("ADR 0010's amendment of 2026-12-23");
        const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
        expect(v.checks.filter((c) => c.status === "fail")).toEqual([]);
      });

    test("a person who never set one: no such limit", async () => {
      const f = await receipted(backend.migrated());
      expect(
        f.statement.predicate.cannot_prove.some((l) => l.what.includes("facet withhold")),
      ).toBe(false);
    });
  });

  describe("under shred (ADR 0051)", () => {
    test("the receipt names the shredded key by version and operator key, and the key's row is a tombstone", async () => {
      const f = await receipted(backend.migrated(), { mode: "shred" });
      const p = f.statement.predicate;
      expect(p.erasure_mode).toBe("shred");
      expect(p.shred?.state).toBe("shredded");
      expect(p.shred?.keys.map((k) => [k.version, k.kek])).toEqual([[1, "kek-1"]]);
      expect(p.shred?.keys[0]?.wrapped?.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(p.cannot_prove).toContainEqual({
        target: "log",
        what: expect.stringContaining("operator key kek-1"),
      });
      // A log on a memory database: its pages cannot be read, so the key's copies are unchecked.
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.verdict).toBe("unchecked");
      expect(uncheckedAt(v)).toEqual(["bytes"]);
    });

    test("a copy of the wrapped key in the log's bytes is named: unchecked", async () => {
      let hex = "";
      const f = await receipted(backend.migrated(), {
        mode: "shred",
        before: async (_plane, deps) => {
          hex = String(
            deps.db.prepare("SELECT wrapped FROM data_keys WHERE scope = ?").get(ALICE)?.wrapped,
          );
        },
      });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        bytes: [{ name: "db-wal", bytes: new TextEncoder().encode(`..${hex}..`) }],
      });
      expect(v.checks.find((c) => c.name === "bytes")).toMatchObject({
        status: "unchecked",
        detail: expect.stringContaining("db-wal still holds the wrapped data key of version 1"),
      });
      const w = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        bytes: [{ name: "db-wal", bytes: new TextEncoder().encode("nothing here") }],
      });
      expect(w.checks.find((c) => c.name === "bytes")?.status).toBe("ok");
    });

    test("the key's state at the report: shredded at an earlier offboarding, or kept while an item is kept back", async () => {
      const f = await receipted(backend.migrated(), { mode: "shred", twice: true });
      expect(f.statement.predicate.shred).toEqual({ state: "earlier", keys: [] });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.checks.find((c) => c.name === "keys")?.status).toBe("ok");
      const g = await receipted(backend.migrated(), { mode: "shred", adapter: failingFor(id(2)) });
      expect(g.statement.predicate.shred).toEqual({ state: "kept", keys: [] });
      expect(g.statement.predicate.cannot_prove).toContainEqual({
        target: "log",
        what: expect.stringContaining("the data key was kept"),
      });
    });

    test("a shredded key's row restored as live is invalid", async () => {
      const f = await receipted(backend.migrated(), { mode: "shred" });
      f.db
        .prepare("UPDATE data_keys SET wrapped = ?, shredded_at = NULL WHERE scope = ?")
        .run("ab".repeat(60), ALICE);
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "keys"]);
    });

    test("a shredded version's tombstone deleted, or a new live key of the subject added, is invalid", async () => {
      const f = await receipted(backend.migrated(), { mode: "shred" });
      f.db.prepare("DELETE FROM data_keys WHERE scope = ? AND version = 1").run(ALICE);
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      // The kek the receipt names is read from the tombstone, so the record differs first.
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);

      const g = await receipted(backend.migrated(), { mode: "shred" });
      g.db
        .prepare(
          "INSERT INTO data_keys (scope, version, kek, alg, wrapped, created_at, shredded_at) VALUES (?, 2, 'kek-1', 'aes-256-gcm', ?, ?, NULL)",
        )
        .run(ALICE, "cd".repeat(60), at(7));
      const w = await verifyErasureReceipt(g.db, reparse(g.text), g.options);
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "keys"]);
      expect(w.checks.find((c) => c.name === "keys")?.detail).toContain("1 live data key");

      const h = await receipted(backend.migrated(), { mode: "shred" });
      h.db.prepare("UPDATE data_keys SET kek = 'kek-other' WHERE scope = ?").run(ALICE);
      const x = await verifyErasureReceipt(h.db, reparse(h.text), h.options);
      expect([x.verdict, failedAt(x)]).toEqual(["invalid", "record"]);

      // A tombstone whose shred time is wiped is no longer one, though it holds no key.
      const j = await receipted(backend.migrated(), { mode: "shred" });
      j.db.prepare("UPDATE data_keys SET shredded_at = NULL WHERE scope = ?").run(ALICE);
      const y = await verifyErasureReceipt(j.db, reparse(j.text), j.options);
      expect([y.verdict, failedAt(y)]).toEqual(["invalid", "keys"]);
      expect(y.checks.find((c) => c.name === "keys")?.detail).toContain("not a tombstone");
    });
  });

  // GV9 review, round 4: the verifier rebuilds what a receipt cannot prove
  // from the log and compares it with the receipt, so a limit's words are
  // part of every receipt already issued. An offboarding that erased no
  // labelled item keeps the three limits the code before card GV9 wrote, byte
  // for byte (pinned below as that code wrote them), and such a receipt still
  // verifies; one that erased a labelled item adds one limit naming the
  // label, the way card TW40 adds its line only when the person declared.
  describe("labels (card GV9): what a receipt cannot prove", () => {
    const BEFORE_GV9 = {
      redact:
        "under redaction the database's file and write-ahead log keep the redacted content in unreclaimed bytes (free pages, freed cells, the WAL) until PRAGMA secure_delete = ON, VACUUM and PRAGMA wal_checkpoint(TRUNCATE) (measured in most cases, research/results/h3-erasure-residue.json): a verifier answers unchecked until a SQLite log's bytes show none, and always for a Postgres log; any copy or backup of the log taken before the erasure keeps it",
      shred:
        "provenance refs and hashes, the content hashes erase events keep, and content written before erasure.mode was shred are not sealed: their copies in free pages, the write-ahead log or a backup are reached by nothing",
      sealed:
        "copies of its records taken before the erasure are sealed under the shredded key and do not open",
    };
    /** The limit as the code before card GV9 wrote it, for one this code wrote. */
    const asBefore = (what: string) =>
      what.startsWith("under redaction the database's file")
        ? BEFORE_GV9.redact
        : what.includes("are not sealed: their copies in free pages")
          ? BEFORE_GV9.shred
          : what.startsWith("copies of its records taken before the erasure") &&
              what.includes("shredded key")
            ? BEFORE_GV9.sealed
            : what;
    const sealingStore = () => markSealingStore({ ...createFakeAdapter({ history: false }) });
    const cases: { name: string; setup: () => Setup; pinned: (keyof typeof BEFORE_GV9)[] }[] = [
      { name: "redaction", setup: () => ({}), pinned: ["redact"] },
      { name: "shred", setup: () => ({ mode: "shred" }), pinned: ["shred"] },
      {
        name: "shred over a sealing store",
        setup: () => ({ mode: "shred", issuedAgainst: sealingStore() }),
        pinned: ["shred", "sealed"],
      },
    ];
    /** Alice's labelled item in her person scope, written before the offboarding. */
    const labelled = async (plane: ReturnType<typeof createPlane>) => {
      const own = item(6, {
        scope: ALICE,
        owner: ALICE,
        content: `${CANARY} health`,
        schema_version: 2,
        sensitivity: "sensitive",
        category: "health",
      } as Parameters<typeof item>[1]);
      expect((await plane.write(alice, own, at(5))).event.decision).toBe("allow");
    };

    for (const c of cases)
      test(`${c.name}: no labelled item erased, the limits the code before card GV9 wrote, and its receipt verifies`, async () => {
        const f = await receipted(backend.migrated(), c.setup());
        const whats = f.statement.predicate.cannot_prove.map((l) => l.what);
        for (const k of c.pinned) expect(whats).toContain(BEFORE_GV9[k]);
        expect(whats.filter((w) => /label/.test(w))).toEqual([]);
        // A receipt as the code before card GV9 issued it, signed by the operator.
        const before = resigned(f.statement, (s) => {
          s.predicate.cannot_prove = s.predicate.cannot_prove.map((l) => ({
            ...l,
            what: asBefore(l.what),
          }));
        });
        const v = await verifyErasureReceipt(f.db, before, f.options);
        if (c.setup().issuedAgainst === undefined)
          expect(apartFromBytes(v), JSON.stringify(v.checks)).toBe("valid");
        else expect(v.checks.find((x) => x.name === "record")?.status).toBe("ok");
      });

    // Card GV50, item 10 (GV9's final review, point 4): the sealing store's case is pinned too.
    for (const c of cases)
      test(`${c.name}: a labelled item erased adds one limit naming the label, and the receipt verifies`, async () => {
        const plain = await receipted(backend.migrated(), c.setup());
        const f = await receipted(backend.migrated(), {
          ...c.setup(),
          before: async (plane) => labelled(plane),
        });
        const whats = f.statement.predicate.cannot_prove.map((l) => l.what);
        const added = whats.filter(
          (w) => !plain.statement.predicate.cannot_prove.some((l) => l.what === w),
        );
        expect(added).toHaveLength(1);
        expect(added[0]).toMatch(/labels \(sensitivity and category, card GV9\)/);
        for (const k of c.pinned) expect(whats).toContain(BEFORE_GV9[k]);
        const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
        if (c.setup().issuedAgainst === undefined)
          expect(apartFromBytes(v), JSON.stringify(v.checks)).toBe("valid");
        else expect(v.checks.find((x) => x.name === "record")?.status).toBe("ok");
        // Dropping the label's limit, re-signed by the operator, fails at the record.
        const lying = resigned(f.statement, (s) => {
          s.predicate.cannot_prove = s.predicate.cannot_prove.filter((l) => l.what !== added[0]);
        });
        const w = await verifyErasureReceipt(f.db, lying, f.options);
        expect([w.verdict, failedAt(w)]).toEqual(["invalid", "record"]);
      });

    // Card GV50, item 10 (GV9's final review, point 1): a labelled item
    // written before the chain began has no chain entry committing to its
    // label, and the erasure takes the label from its body; its redacted body
    // keeps schema version 2, so the limit is still stated, under redaction
    // and under shred, and the receipt still verifies. An unlabelled write
    // before the chain adds no limit.
    for (const c of cases)
      test(`${c.name}: a labelled item written before the chain began still states the label's limit`, async () => {
        const plain = await receipted(backend.migrated(), c.setup());
        const unlabelledFirst = await receipted(backend.migrated(), {
          ...c.setup(),
          preChain: async (plane) => {
            const own = item(7, { scope: ALICE, owner: ALICE, content: `${CANARY} early` });
            expect((await plane.write(alice, own, at(0))).event.decision).toBe("allow");
          },
        });
        expect(unlabelledFirst.statement.predicate.cannot_prove.map((l) => l.what)).toEqual(
          plain.statement.predicate.cannot_prove.map((l) => l.what),
        );
        const f = await receipted(backend.migrated(), {
          ...c.setup(),
          preChain: async (plane) => labelled(plane),
        });
        expect(readGenesis(f.db)?.start).toBeGreaterThan(0);
        const whats = f.statement.predicate.cannot_prove.map((l) => l.what);
        const added = whats.filter(
          (w) => !plain.statement.predicate.cannot_prove.some((l) => l.what === w),
        );
        expect(added).toHaveLength(1);
        expect(added[0]).toMatch(/labels \(sensitivity and category, card GV9\)/);
        const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
        if (c.setup().issuedAgainst === undefined)
          expect(apartFromBytes(v), JSON.stringify(v.checks)).toBe("valid");
        else expect(v.checks.find((x) => x.name === "record")?.status).toBe("ok");
      });
  });

  test("E9.14-6: checkpoints signed under a rotation's old key verify when both keys are trusted", async () => {
    const f = await receipted(backend.migrated(), {
      before: async (_plane, deps) => {
        writeCheckpoint(deps.db, at(5), other, { verify: ed25519Check, pin: other.key });
      },
      trusted: [other.key, signer.key],
    });
    const only = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
    expect([only.verdict, failedAt(only)]).toEqual(["invalid", "chain"]);
    const both = await verifyErasureReceipt(f.db, reparse(f.text), {
      ...f.options,
      trusted: [signer.key, other.key],
    });
    expect(apartFromBytes(both)).toBe("valid");
  });
});

/** A SQLite log in a file of its own folder, with its bytes as the CLI reads them. */
function fileLog() {
  const path = join(tempFolder("engram-e914-"), "log.sqlite");
  const db = openSqlite(path);
  const bytes = () =>
    [
      { name: "db-file", path },
      { name: "db-wal", path: `${path}-wal` },
    ]
      .filter((x) => existsSync(x.path))
      .map((x) => ({ name: x.name, bytes: new Uint8Array(readFileSync(x.path)) }));
  return { path, db, bytes };
}

describe("E9.14-5: the log's own bytes (SQLite)", () => {
  test("under redaction, before the log is reclaimed, its bytes keep slack where the erased content lies: unchecked", async () => {
    const log = fileLog();
    try {
      const f = await receipted(log.db);
      const bytes = log.bytes();
      const all = Buffer.concat(bytes.map((b) => Buffer.from(b.bytes))).toString("latin1");
      expect(all).toContain(`${CANARY} 1`);
      const v = await verifyErasureReceipt(log.db, reparse(f.text), { ...f.options, bytes });
      expect(v.checks.find((c) => c.name === "bytes")).toMatchObject({
        status: "unchecked",
        detail: expect.stringContaining("research/results/h3-erasure-residue.json"),
      });
      expect(v.verdict).toBe("unchecked");
    } finally {
      log.db.close();
    }
  });

  test("under redaction, after secure_delete, VACUUM and a truncating checkpoint, no slack and no canary: valid", async () => {
    const log = fileLog();
    try {
      const f = await receipted(log.db);
      expect(reclaimSqlite(log.db)).toEqual({ truncated: true });
      const bytes = log.bytes();
      const all = Buffer.concat(bytes.map((b) => Buffer.from(b.bytes))).toString("latin1");
      // The erased items' content is gone; the team item's, still live, is not erased.
      for (const k of [1, 2, 3]) expect(all).not.toContain(`${CANARY} ${k}`);
      const v = await verifyErasureReceipt(log.db, reparse(f.text), { ...f.options, bytes });
      expect(v.checks.find((c) => c.name === "bytes")?.status).toBe("ok");
      expect(v.verdict).toBe("valid");
      expect(RECEIPT_EXIT[v.verdict]).toBe(0);
    } finally {
      log.db.close();
    }
  });

  test("under shred, the file and its write-ahead log hold no wrapped key: valid", async () => {
    const log = fileLog();
    try {
      const f = await receipted(log.db, { mode: "shred" });
      const v = await verifyErasureReceipt(log.db, reparse(f.text), {
        ...f.options,
        bytes: log.bytes(),
      });
      expect(v.checks.find((c) => c.name === "bytes")).toMatchObject({ status: "ok" });
      expect(v.verdict).toBe("valid");
    } finally {
      log.db.close();
    }
  });

  test("sqliteSlack reads a SQLite file only, and counts a write-ahead log's bytes", () => {
    expect(sqliteSlack(new TextEncoder().encode("not a database"))).toMatchObject({
      clean: false,
      unreadable: "the file is not a SQLite database",
    });
    const log = fileLog();
    try {
      migrate(log.db);
      reclaimSqlite(log.db);
      const [file] = log.bytes();
      expect(sqliteSlack((file as { bytes: Uint8Array }).bytes).clean).toBe(true);
      expect(sqliteSlack((file as { bytes: Uint8Array }).bytes, new Uint8Array(8))).toMatchObject({
        clean: false,
        wal_bytes: 8,
      });
    } finally {
      log.db.close();
    }
  });

  test("a wrapped key found in the bytes is named, never hidden", () => {
    const hex = "0a1b2c3d".repeat(15);
    const digest = createHash("sha256").update(hex).digest("hex");
    const blob = new TextEncoder().encode(`xx${hex}yy`);
    expect(wrappedKeysIn(blob, [{ sha256: digest, hex_length: hex.length }])).toEqual([digest]);
    expect(wrappedKeysIn(blob, [{ sha256: "0".repeat(64), hex_length: hex.length }])).toEqual([]);
    // A longer hex run around it still finds it at any offset.
    const longer = new TextEncoder().encode(`ff${hex}00`);
    expect(wrappedKeysIn(longer, [{ sha256: digest, hex_length: hex.length }])).toEqual([digest]);
  });

  test("E9.14-7: a log opened read only changes none of its bytes, a write-ahead log left behind included", async () => {
    const log = fileLog();
    const f = await receipted(log.db);
    // A write-ahead log left by a process that stopped: copy the files while the writer holds them.
    const copy = join(tempFolder("engram-e914-ro-"), "log.sqlite");
    copyFileSync(log.path, copy);
    copyFileSync(`${log.path}-wal`, `${copy}-wal`);
    log.db.close();
    const hash = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
    const before = [hash(copy), hash(`${copy}-wal`)];
    for (let run = 0; run < 2; run++) {
      const ro = openSqlite(copy, { readOnly: true });
      const v = await verifyErasureReceipt(ro, reparse(f.text), f.options);
      expect(apartFromBytes(v)).toBe("valid");
      expect(() => ro.exec("CREATE TABLE x (y)")).toThrow();
      ro.close();
      expect([hash(copy), hash(`${copy}-wal`)]).toEqual(before);
    }
  });
});

describe("content-free and deterministic", () => {
  test("no content, item id, actor, person or store identity in the receipt's bytes (AGENTS.md rule 12)", async () => {
    const f = await receipted(sqliteBackend.migrated(), { mode: "shred" });
    const decoded = payloadBytes(reparse(f.text) as Parameters<typeof payloadBytes>[0]).toString(
      "utf8",
    );
    for (const text of [f.text, decoded]) {
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain("alice");
      expect(text).not.toContain("bob");
      expect(text).not.toContain(ROLE);
      expect(text).not.toContain("store-914");
      for (let k = 1; k <= 5; k++) expect(text).not.toContain(id(k));
    }
    expect(f.statement.predicateType).toBe(RECEIPT_PREDICATE_TYPE);
    expect(f.statement.predicate.subject).toMatch(/^hmac-sha256:[0-9a-f]{8}:[0-9a-f]{64}$/);
    expect(f.statement.predicate.notes.join(" ")).toContain("who left when");
  });

  test("the same log, clock and key give the same bytes", async () => {
    const a = await receipted(sqliteBackend.migrated());
    const b = await receipted(sqliteBackend.migrated());
    // The chain's genesis id is drawn from the keeper's seed, so two logs built alike agree.
    expect(a.text).toBe(b.text);
  });

  test("the counts: three erased and deleted, one handed over, every redacted event in the manifest", async () => {
    const f = await receipted(sqliteBackend.migrated());
    const p = f.statement.predicate;
    expect(p.results).toEqual({
      items_erased: 3,
      kept_back: 0,
      handed_over: 1,
      not_handed_over: 0,
      store: { deleted: 3, no_record: 0, shared_ref: 0, left_in_store: 0, not_found: 0 },
      swept: { deleted: 0, refused: 0 },
      content_hashes_kept: 0,
    });
    expect(p.manifest.erase).toBe(3);
    expect(p.manifest.redacted).toBe(3);
    expect(p.manifest.merkle_root).toMatch(/^[0-9a-f]{64}$/);
    expect(p.erasure_mode).toBe("redact");
    expect(p.shred).toBeNull();
    expect(p.cannot_prove.find((c) => c.target === "log")?.what).toContain(
      "research/results/h3-erasure-residue.json",
    );
    // Card E9.14's verification, E914V-4: the bytes check's gap, stated.
    expect(p.cannot_prove).toContainEqual({
      target: "log",
      what: expect.stringContaining("not its overflow, freelist-trunk or pointer-map pages"),
    });
  });

  test("a subject keyed under an earlier digest key still verifies after the key is rotated", async () => {
    const f = await receipted(sqliteBackend.migrated());
    rotateDigestKey(f.db, { newKey: () => seededBytes("rotated")(32) });
    const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
    expect(apartFromBytes(v)).toBe("valid");
  });

  test("rollup files written before the erasure are named as not reached, by the receipt and its verification; a rollup after it changes nothing (GV18's review)", async () => {
    const rolled = (db: Db, when: string) =>
      rollupReads(db, { at: when, signer, verify: ed25519Check, write: () => undefined });
    const f = await receipted(sqliteBackend.migrated(), {
      before: async (plane, deps) => {
        // Alice's read returns her items; its explanation rows go to the file.
        await plane.read(alice, { at: at(5), text: CANARY });
        expect(rolled(deps.db, at(5)).explanations).toBeGreaterThan(0);
      },
    });
    const limit = f.statement.predicate.cannot_prove.find((c) => c.what.includes("rollup"));
    expect(limit).toEqual({
      target: "log",
      what: expect.stringContaining("1 rollup file written before the erasure"),
    });
    const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
    expect(apartFromBytes(v)).toBe("valid");
    expect(v.cannot_prove).toContainEqual(limit);
    // A rollup made after the erasure holds none of the erased rows: the
    // receipt recomputes the same and still verifies.
    const bob: Actor = { ...alice, id: BOB, memberships: [BOB, ROLE, "team:core"] };
    await createPlane(f.deps).read(bob, { at: at(7) });
    expect(rolled(f.db, at(7)).n).toBe(2);
    expect(apartFromBytes(await verifyErasureReceipt(f.db, reparse(f.text), f.options))).toBe(
      "valid",
    );
  });

  test("the rollup count rests on the chain: rows deleted from the unchained rollups table drop nothing (GV18's second review)", async () => {
    const f = await receipted(sqliteBackend.migrated(), {
      before: async (plane, deps) => {
        await plane.read(alice, { at: at(5), text: CANARY });
        rollupReads(deps.db, { at: at(5), signer, verify: ed25519Check, write: () => undefined });
        // Someone with write access to the database removes the side table's record.
        deps.db.prepare("DELETE FROM rollups").run();
      },
    });
    const limit = f.statement.predicate.cannot_prove.find((c) => c.what.includes("rollup"));
    expect(limit?.what).toContain("1 rollup file written before the erasure");
    const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
    expect(apartFromBytes(v)).toBe("valid");
    expect(v.cannot_prove).toContainEqual(limit);
  });

  test("a log never rolled up names no rollup file among what the receipt cannot prove (GV18's review)", async () => {
    const f = await receipted(sqliteBackend.migrated());
    expect(f.statement.predicate.cannot_prove.some((c) => c.what.includes("rollup"))).toBe(false);
  });
});

describe("refusals", () => {
  test("no receipt over a log that does not verify, or for an event that is no offboarding's report", async () => {
    const f = await receipted(sqliteBackend.migrated());
    const digest = keepDigestKey(f.db, { newKey: () => new Uint8Array(32) });
    const base = {
      at: ISSUED,
      policy: f.policy,
      digest,
      adapter: f.adapter,
      verify: ed25519Check,
    };
    expect(() => erasureReceipt(f.db, { ...base, begin: 1, report: 2 })).toThrow(/offboarding/);
    f.db.prepare("UPDATE chain SET hash = ? WHERE pos = 1").run("0".repeat(64));
    const p = f.statement.predicate.log;
    expect(() =>
      erasureReceipt(f.db, { ...base, begin: p.begin_seq, report: p.report_seq }),
    ).toThrow(/does not verify/);
  });

  test("garbage is not a receipt, and an audit report is not one either", async () => {
    const f = await receipted(sqliteBackend.migrated());
    const v = await verifyErasureReceipt(f.db, { payload: 1 }, f.options);
    expect([v.verdict, failedAt(v)]).toEqual(["invalid", "envelope"]);
    const s = payload(f.text) as unknown as Record<string, unknown>;
    s.predicateType = "urn:engram:audit-report:v1";
    const w = await verifyErasureReceipt(
      f.db,
      reparse(envelopeText(signErasureReceipt(s as unknown as ReceiptStatement, signer))),
      f.options,
    );
    expect([w.verdict, failedAt(w)]).toEqual(["invalid", "statement"]);
    expect(chainCanonical(1)).toBe("1");
  });
});

// The proof of concept's record (research/scripts/erasure_receipt.py): every
// case's verdict, the check it stops at and the checks it leaves unchecked,
// written to ENGRAM_RECEIPT_OUT/records.json when that folder is named. Every
// case runs on a SQLite file, reclaimed after its change (secure_delete,
// VACUUM, a truncating checkpoint) unless it says otherwise, and its file and
// write-ahead log are read as the CLI reads them.
type Make = (f: Fixture) => Promise<{ envelope: unknown; options: ReceiptVerifyOptions }>;
interface Case {
  name: string;
  setup?: Setup;
  /** Leave the log unreclaimed after the change. */
  noReclaim?: true;
  /** Give the verifier no bytes of the log (a Postgres log's pages). */
  noBytes?: true;
  expect: { verdict: string; failed: string | null; unchecked: string[] };
  make: Make;
}
const asIs: Make = async (f) => ({ envelope: reparse(f.text), options: f.options });
const withStore = (
  f: Fixture,
  store: Partial<NonNullable<ReceiptVerifyOptions["stores"]>[number]>,
) => ({
  envelope: reparse(f.text),
  options: { ...f.options, stores: [{ name: "fake", ...store }] },
});

const CASES: Case[] = [
  {
    name: "as issued, under redaction, the log reclaimed",
    expect: { verdict: "valid", failed: null, unchecked: [] },
    make: asIs,
  },
  {
    name: "as issued, under shred, the log's file and write-ahead log read",
    setup: { mode: "shred" },
    expect: { verdict: "valid", failed: null, unchecked: [] },
    make: asIs,
  },
  {
    name: "a later write after the receipt",
    expect: { verdict: "valid", failed: null, unchecked: [] },
    make: async (f) => {
      await createPlane(f.deps).write(
        alice,
        item(9, { scope: "team:core", owner: ALICE }),
        "2026-12-03T00:00:00.000Z",
      );
      return asIs(f);
    },
  },
  {
    name: "no trusted key given",
    expect: { verdict: "unchecked", failed: null, unchecked: ["signature"] },
    make: async (f) => ({ envelope: reparse(f.text), options: { ...f.options, trusted: [] } }),
  },
  {
    name: "the store not given to the verifier",
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: async (f) => ({ envelope: reparse(f.text), options: { ...f.options, stores: [] } }),
  },
  {
    name: "an empty store given in place of the store erased from",
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: async (f) =>
      withStore(f, { adapter: createFakeAdapter({ history: false }), identity: STORE_ID }),
  },
  {
    name: "a store root that does not exist",
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: async (f) => withStore(f, { problem: "the store root given does not exist" }),
  },
  {
    name: "a store that keeps a history of its own",
    setup: { adapter: createFakeAdapter({ history: true }) },
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: asIs,
  },
  {
    name: "a record left in a store that refuses the delete",
    setup: {
      adapter: (() => {
        const inner = createFakeAdapter({ history: false });
        return {
          ...inner,
          delete: async (ref: StoreRef) => {
            if (ref.key === id(2)) throw new NotDeletableError("read-only to the plane");
            return inner.delete(ref);
          },
          deleteIf: async (ref: StoreRef, expected: string) => {
            if (ref.key === id(2)) throw new NotDeletableError("read-only to the plane");
            return (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, expected);
          },
        };
      })(),
    },
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: asIs,
  },
  {
    name: "a ref the erasure found empty",
    setup: { adapter: movedFor(id(3)) },
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: asIs,
  },
  {
    name: "a record in the person scope the log does not account for",
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: async (f) => {
      await f.adapter.write(item(77, { scope: ALICE, owner: ALICE, content: "by hand" }));
      return asIs(f);
    },
  },
  {
    name: "an item kept back by a store failure",
    setup: { adapter: failingFor(id(2)) },
    expect: { verdict: "unchecked", failed: null, unchecked: ["complete"] },
    make: asIs,
  },
  {
    name: "under redaction, the log not reclaimed",
    noReclaim: true,
    expect: { verdict: "unchecked", failed: null, unchecked: ["bytes"] },
    make: asIs,
  },
  {
    name: "under redaction, the log's pages not read",
    noBytes: true,
    expect: { verdict: "unchecked", failed: null, unchecked: ["bytes"] },
    make: asIs,
  },
  {
    name: "under shred, the log's pages not read",
    setup: { mode: "shred" },
    noBytes: true,
    expect: { verdict: "unchecked", failed: null, unchecked: ["bytes"] },
    make: asIs,
  },
  {
    name: "an edited receipt, not re-signed",
    expect: { verdict: "invalid", failed: "signature", unchecked: [] },
    make: async (f) => {
      const s = payload(f.text);
      s.predicate.results.items_erased += 1;
      const env = reparse(f.text) as { payload: string };
      env.payload = receiptBytes(s).toString("base64");
      return { envelope: env, options: f.options };
    },
  },
  {
    name: "a flipped hash in the receipt, re-signed with the operator's key",
    expect: { verdict: "invalid", failed: "record", unchecked: [] },
    make: async (f) => ({
      envelope: resigned(f.statement, (s) => {
        const r = s.predicate.manifest.merkle_root;
        s.predicate.manifest.merkle_root = (r[0] === "0" ? "1" : "0") + r.slice(1);
      }),
      options: f.options,
    }),
  },
  {
    name: "a flipped hash in the log's chain",
    expect: { verdict: "invalid", failed: "chain", unchecked: [] },
    make: async (f) => {
      const row = f.db.prepare("SELECT pos, hash FROM chain WHERE kind = 'manifest'").get();
      const h = String(row?.hash);
      f.db
        .prepare("UPDATE chain SET hash = ? WHERE pos = ?")
        .run((h[0] === "0" ? "1" : "0") + h.slice(1), Number(row?.pos));
      return asIs(f);
    },
  },
  {
    name: "the receipt re-signed under another key",
    expect: { verdict: "invalid", failed: "signature", unchecked: [] },
    make: async (f) => ({ envelope: resigned(f.statement, () => {}, other), options: f.options }),
  },
  {
    name: "another key trusted in place of the operator's",
    expect: { verdict: "invalid", failed: "signature", unchecked: [] },
    make: async (f) => ({
      envelope: reparse(f.text),
      options: { ...f.options, trusted: [other.key] },
    }),
  },
  {
    name: "the log's tail truncated below the receipt's head",
    expect: { verdict: "invalid", failed: "head", unchecked: [] },
    make: async (f) => {
      truncateTail(f.db, f.statement.predicate.log.head.size - 1);
      return asIs(f);
    },
  },
  {
    name: "the log's tail truncated through the offboarding's manifest",
    expect: { verdict: "invalid", failed: "chain", unchecked: [] },
    make: async (f) => {
      truncateTail(f.db, f.statement.predicate.log.head.size - 2);
      return asIs(f);
    },
  },
  {
    name: "a store target dropped from the receipt, re-signed with the operator's key",
    expect: { verdict: "invalid", failed: "targets", unchecked: [] },
    make: async (f) => ({
      envelope: resigned(f.statement, (s) => {
        s.predicate.targets = s.predicate.targets.filter((t) => t.kind !== "store");
        s.predicate.cannot_prove = s.predicate.cannot_prove.filter((c) => c.target !== "fake");
      }),
      options: f.options,
    }),
  },
  {
    name: "a store stated sealed that Engram does not seal, re-signed with the operator's key",
    expect: { verdict: "invalid", failed: "targets", unchecked: [] },
    make: async (f) => ({
      envelope: resigned(f.statement, (s) => {
        const p = s.predicate;
        for (const t of p.targets) if (t.kind === "store") t.sealed = true;
        p.cannot_prove = receiptLimits(p.targets, p.erasure_mode, p.shred);
      }),
      options: f.options,
    }),
  },
  {
    name: "a limit dropped from what it cannot prove, re-signed with the operator's key",
    expect: { verdict: "invalid", failed: "record", unchecked: [] },
    make: async (f) => ({
      envelope: resigned(f.statement, (s) => {
        s.predicate.cannot_prove = s.predicate.cannot_prove.slice(1);
      }),
      options: f.options,
    }),
  },
  {
    name: "another store of the same kind given to verify",
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: async (f) => withStore(f, { adapter: f.adapter, identity: "fake:another-root" }),
  },
  {
    name: "an erased record written back into the store",
    expect: { verdict: "invalid", failed: "store:fake", unchecked: [] },
    make: async (f) => {
      await f.adapter.write(item(1, { scope: ALICE, owner: ALICE, content: "back" }));
      return asIs(f);
    },
  },
  {
    name: "an erased item put back in the projection",
    expect: { verdict: "invalid", failed: "log", unchecked: [] },
    make: async (f) => {
      reinsertItem(f.db, id(4), id(1));
      return asIs(f);
    },
  },
  {
    name: "a shredded key's row restored as live",
    setup: { mode: "shred" },
    expect: { verdict: "invalid", failed: "keys", unchecked: [] },
    make: async (f) => {
      f.db
        .prepare("UPDATE data_keys SET wrapped = ?, shredded_at = NULL WHERE scope = ?")
        .run("ab".repeat(60), ALICE);
      return asIs(f);
    },
  },
  {
    name: "another policy given to verify",
    expect: { verdict: "invalid", failed: "record", unchecked: [] },
    make: async (f) => ({
      envelope: reparse(f.text),
      options: { ...f.options, policy: { ...f.policy, version: 2 } },
    }),
  },
];

describe("the proof of concept's cases", () => {
  test("every case gives its verdict and stops at its check, recorded when ENGRAM_RECEIPT_OUT is set", async () => {
    const rows: Record<string, unknown>[] = [];
    let first: Fixture | undefined;
    for (const c of CASES) {
      const log = fileLog();
      try {
        const f = await receipted(log.db, c.setup);
        first ??= f;
        const { envelope, options } = await c.make(f);
        if (!c.noReclaim) reclaimSqlite(log.db);
        const v = await verifyErasureReceipt(
          log.db,
          envelope,
          c.noBytes ? options : { ...options, bytes: log.bytes() },
        );
        const got = { verdict: v.verdict, failed: failedAt(v), unchecked: uncheckedAt(v) };
        expect(got, c.name).toEqual(c.expect);
        rows.push({
          case: c.name,
          expected: c.expect,
          verdict: v.verdict,
          failed_at: got.failed,
          unchecked: got.unchecked,
          checks_ok: v.checks.filter((x) => x.status === "ok").length,
        });
      } finally {
        log.db.close();
      }
    }
    const out = process.env.ENGRAM_RECEIPT_OUT;
    if (out === undefined || out === "" || first === undefined) return;
    mkdirSync(out, { recursive: true });
    const p = first.statement.predicate;
    const record = {
      envelope_sha256: createHash("sha256").update(first.text).digest("hex"),
      envelope_bytes: Buffer.byteLength(first.text, "utf8"),
      receipt: {
        results: p.results,
        manifest: { redacted: p.manifest.redacted, erase: p.manifest.erase },
        targets: p.targets,
        cannot_prove: p.cannot_prove.length,
      },
      cases: rows,
    };
    writeFileSync(join(out, "records.json"), `${JSON.stringify(record, null, 2)}\n`);
  });
});

// The signed erasure receipt (card E9.14): a content-free in-toto Statement
// of one offboarding, in E9.15's DSSE envelope, and its verification against
// the log and the stores, answering valid, invalid or unchecked. The
// acceptance: the tamper cases (an edited receipt, a flipped hash, a swapped
// key, a truncated tail) are all detected. Around it: no content or name in
// the bytes (AGENTS.md rule 12), deterministic bytes for a log, a clock and a
// key, the per-store limits ADR 0051 names, the residue a reread finds, and
// inspeximus's header and pinning cases, ported (docs/absorbed.md).
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { type Adapter, NotDeletableError, type StoreRef } from "../../src/adapter.ts";
import { envelopeText, payloadBytes } from "../../src/audit/dsse.ts";
import { keepDigestKey, rotateDigestKey } from "../../src/crypto/digest-key.ts";
import type { KeyProvider } from "../../src/crypto/keys.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { keepChain } from "../../src/log/chain.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import {
  erasureReceipt,
  RECEIPT_EXIT,
  RECEIPT_PREDICATE_TYPE,
  type ReceiptStatement,
  type ReceiptVerifyOptions,
  receiptBytes,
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
  /** What the verifier is given by default: the policy, the operator's key, the store. */
  options: ReceiptVerifyOptions;
}

interface Setup {
  mode?: "redact" | "shred";
  adapter?: Adapter;
  /** Before the offboarding: more writes, a store fault. */
  before?: (plane: ReturnType<typeof createPlane>, deps: PlaneDeps) => Promise<void>;
}

/** The fixture: a chained, keyed log; alice's person items, a team item and a role item; her offboarding; its receipt. */
async function receipted(db: Db, setup: Setup = {}): Promise<Fixture> {
  migrate(db);
  keepChain(db, seededKeeper(914));
  const digest = keepDigestKey(db, { newKey: () => seededBytes("digest 914")(32) });
  const policy = setup.mode === "shred" ? shredPolicy() : testPolicy();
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
  const report = await offboard(
    deps,
    alice,
    { person: ALICE, roles: [{ scope: ROLE, successor: BOB }] },
    at(6),
  );
  expect(report.decision).toBe("allow");
  const statement = erasureReceipt(db, {
    begin: (report.events[0] as { seq: number }).seq,
    report: (report.events.at(-1) as { seq: number }).seq,
    at: ISSUED,
    policy,
    digest,
    adapter,
    wrapped,
    verify: ed25519Check,
    pin: signer.key,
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
    options: {
      policy,
      trusted: [signer.key],
      verify: ed25519Check,
      stores: [adapter],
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

forEachBackend((backend) => {
  describe("the acceptance: every tamper case is detected", () => {
    test("the receipt as issued verifies valid", async () => {
      const f = await receipted(backend.open());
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
      ]);
      expect(v.verdict).toBe("valid");
      expect(RECEIPT_EXIT[v.verdict]).toBe(0);
    });

    test("an edited receipt fails at its signature", async () => {
      const f = await receipted(backend.open());
      const s = payload(f.text);
      s.predicate.results.items_erased += 1;
      const env = reparse(f.text) as { payload: string };
      env.payload = receiptBytes(s).toString("base64");
      const v = await verifyErasureReceipt(f.db, env, f.options);
      expect(v.verdict).toBe("invalid");
      expect(failedAt(v)).toBe("signature");
    });

    test("a flipped hash fails: in the receipt, re-signed by the operator, at the record; in the log, at the chain", async () => {
      const f = await receipted(backend.open());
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
      const f = await receipted(backend.open());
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
      expect(h.verdict).toBe("valid");
    });

    test("a truncated tail fails: the log cut below the receipt's head, or a store target dropped and re-signed", async () => {
      // The report cut off: the chain left verifies, and the receipt's head is beyond it.
      const truncated = await receipted(backend.open());
      truncateTail(truncated.db, truncated.statement.predicate.log.head.size - 1);
      const v = await verifyErasureReceipt(
        truncated.db,
        reparse(truncated.text),
        truncated.options,
      );
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "head"]);
      // Cut through the offboarding's manifest: its redactions are no longer accounted for.
      const deeper = await receipted(backend.open());
      truncateTail(deeper.db, deeper.statement.predicate.log.head.size - 2);
      const d = await verifyErasureReceipt(deeper.db, reparse(deeper.text), deeper.options);
      expect([d.verdict, failedAt(d)]).toEqual(["invalid", "chain"]);

      const f = await receipted(backend.open());
      const dropped = resigned(f.statement, (s) => {
        s.predicate.targets = s.predicate.targets.filter((t) => t.kind !== "store");
        s.predicate.cannot_prove = s.predicate.cannot_prove.filter((c) => c.target !== "fake");
      });
      const w = await verifyErasureReceipt(f.db, dropped, f.options);
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "targets"]);
    });
  });

  describe("what the verifier cannot prove gives unchecked, never valid", () => {
    test("no trusted key: the signature is not checked", async () => {
      const f = await receipted(backend.open());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), { ...f.options, trusted: [] });
      expect(v.verdict).toBe("unchecked");
      expect(uncheckedAt(v)).toEqual(["signature"]);
      expect(RECEIPT_EXIT[v.verdict]).toBe(3);
    });

    test("a store the receipt names and the verifier was not given, or cannot read, is unchecked", async () => {
      const f = await receipted(backend.open());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), { ...f.options, stores: [] });
      expect([v.verdict, uncheckedAt(v)]).toEqual(["unchecked", ["store:fake"]]);
      const broken: Adapter = {
        ...f.adapter,
        read: () => Promise.reject(new Error("the store is down")),
        list: () => Promise.reject(new Error("the store is down")),
      };
      const w = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        stores: [broken],
      });
      expect(w.verdict).toBe("unchecked");
      expect(w.checks.find((c) => c.name === "store:fake")?.detail).toContain("the store is down");
    });

    test("a store with a history of its own (Letta's git) still holds the erased versions: unchecked, named", async () => {
      const f = await receipted(backend.open(), { adapter: createFakeAdapter({ history: true }) });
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
      };
      const f = await receipted(backend.open(), { adapter: refusing });
      expect(f.statement.predicate.results.store).toMatchObject({ deleted: 2, left_in_store: 1 });
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(v.verdict).toBe("unchecked");
      expect(v.checks.find((c) => c.name === "store:fake")?.detail).toContain(
        "1 record left in the store",
      );
      await inner.delete({ adapter: "fake", key: id(2) });
      const w = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect(w.verdict).toBe("valid");
    });
  });

  describe("a reread that contradicts the receipt is invalid", () => {
    test("an erased record written back into the store", async () => {
      const f = await receipted(backend.open());
      await f.adapter.write(item(1, { scope: ALICE, owner: ALICE, content: "back" }));
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "store:fake"]);
    });

    test("another policy given to verify", async () => {
      const f = await receipted(backend.open());
      const v = await verifyErasureReceipt(f.db, reparse(f.text), {
        ...f.options,
        policy: { ...f.policy, version: 2 },
      });
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });

    test("a limit dropped from what it cannot prove, re-signed by the operator", async () => {
      const f = await receipted(backend.open());
      const lying = resigned(f.statement, (s) => {
        s.predicate.cannot_prove = s.predicate.cannot_prove.slice(1);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });

    test("the subject repointed at another person, re-signed by the operator (inspeximus: every header field is bound)", async () => {
      const f = await receipted(backend.open());
      const keyring = keepDigestKey(f.db, { newKey: () => new Uint8Array(32) });
      const { receiptHash } = await import("../../src/receipt.ts");
      const lying = resigned(f.statement, (s) => {
        s.predicate.subject = receiptHash(keyring.current, "subject", BOB);
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "subject"]);
    });

    test("a flipped count re-signed by the operator (inspeximus: a flipped verdict still fails)", async () => {
      const f = await receipted(backend.open());
      const lying = resigned(f.statement, (s) => {
        s.predicate.results.store.deleted -= 1;
        s.predicate.results.store.left_in_store += 1;
      });
      const v = await verifyErasureReceipt(f.db, lying, f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);
    });
  });

  describe("under shred (ADR 0051)", () => {
    test("the receipt names the shredded key by version and operator key, and the key's row is a tombstone", async () => {
      const f = await receipted(backend.open(), { mode: "shred" });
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

    test("a shredded key's row restored as live is invalid", async () => {
      const f = await receipted(backend.open(), { mode: "shred" });
      f.db
        .prepare("UPDATE data_keys SET wrapped = ?, shredded_at = NULL WHERE scope = ?")
        .run("ab".repeat(60), ALICE);
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "keys"]);
    });

    test("a shredded version's tombstone deleted, or a new live key of the subject added, is invalid", async () => {
      const f = await receipted(backend.open(), { mode: "shred" });
      f.db.prepare("DELETE FROM data_keys WHERE scope = ? AND version = 1").run(ALICE);
      const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
      // The kek the receipt names is read from the tombstone, so the record differs first.
      expect([v.verdict, failedAt(v)]).toEqual(["invalid", "record"]);

      const g = await receipted(backend.open(), { mode: "shred" });
      g.db
        .prepare(
          "INSERT INTO data_keys (scope, version, kek, alg, wrapped, created_at, shredded_at) VALUES (?, 2, 'kek-1', 'aes-256-gcm', ?, ?, NULL)",
        )
        .run(ALICE, "cd".repeat(60), at(7));
      const w = await verifyErasureReceipt(g.db, reparse(g.text), g.options);
      expect([w.verdict, failedAt(w)]).toEqual(["invalid", "keys"]);
      expect(w.checks.find((c) => c.name === "keys")?.detail).toContain("1 live data key");

      const h = await receipted(backend.open(), { mode: "shred" });
      h.db.prepare("UPDATE data_keys SET kek = 'kek-other' WHERE scope = ?").run(ALICE);
      const x = await verifyErasureReceipt(h.db, reparse(h.text), h.options);
      expect([x.verdict, failedAt(x)]).toEqual(["invalid", "record"]);

      // A tombstone whose shred time is wiped is no longer one, though it holds no key.
      const j = await receipted(backend.open(), { mode: "shred" });
      j.db.prepare("UPDATE data_keys SET shredded_at = NULL WHERE scope = ?").run(ALICE);
      const y = await verifyErasureReceipt(j.db, reparse(j.text), j.options);
      expect([y.verdict, failedAt(y)]).toEqual(["invalid", "keys"]);
      expect(y.checks.find((c) => c.name === "keys")?.detail).toContain("not a tombstone");
    });
  });
});

describe("the log's own bytes (SQLite)", () => {
  test("after a shredding offboarding the file and its write-ahead log hold no wrapped key: valid", async () => {
    const folder = mkdtempSync(join(tmpdir(), "engram-e914-"));
    const path = join(folder, "log.sqlite");
    const db = openSqlite(path);
    try {
      const f = await receipted(db, { mode: "shred" });
      const bytes = [path, `${path}-wal`].map((p) => ({
        name: p.endsWith("-wal") ? "db-wal" : "db-file",
        bytes: new Uint8Array(readFileSync(p)),
      }));
      const v = await verifyErasureReceipt(db, reparse(f.text), { ...f.options, bytes });
      expect(v.checks.find((c) => c.name === "bytes")).toMatchObject({ status: "ok" });
      expect(v.verdict).toBe("valid");
    } finally {
      db.close();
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
});

describe("content-free and deterministic", () => {
  test("no content, item id, actor or person in the receipt's bytes (AGENTS.md rule 12)", async () => {
    const f = await receipted(sqliteBackend.open(), { mode: "shred" });
    const decoded = payloadBytes(reparse(f.text) as Parameters<typeof payloadBytes>[0]).toString(
      "utf8",
    );
    for (const text of [f.text, decoded]) {
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain("alice");
      expect(text).not.toContain("bob");
      expect(text).not.toContain(ROLE);
      for (let k = 1; k <= 5; k++) expect(text).not.toContain(id(k));
    }
    expect(f.statement.predicateType).toBe(RECEIPT_PREDICATE_TYPE);
    expect(f.statement.predicate.subject).toMatch(/^hmac-sha256:[0-9a-f]{8}:[0-9a-f]{64}$/);
  });

  test("the same log, clock and key give the same bytes", async () => {
    const a = await receipted(sqliteBackend.open());
    const b = await receipted(sqliteBackend.open());
    // The chain's genesis id is drawn from the keeper's seed, so two logs built alike agree.
    expect(a.text).toBe(b.text);
  });

  test("the counts: three erased and deleted, one handed over, every redacted event in the manifest", async () => {
    const f = await receipted(sqliteBackend.open());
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
  });

  test("a subject keyed under an earlier digest key still verifies after the key is rotated", async () => {
    const f = await receipted(sqliteBackend.open());
    rotateDigestKey(f.db, { newKey: () => seededBytes("rotated")(32) });
    const v = await verifyErasureReceipt(f.db, reparse(f.text), f.options);
    expect(v.verdict).toBe("valid");
  });
});

describe("refusals", () => {
  test("no receipt over a log that does not verify, or for an event that is no offboarding's report", async () => {
    const f = await receipted(sqliteBackend.open());
    const digest = keepDigestKey(f.db, { newKey: () => new Uint8Array(32) });
    const base = {
      at: ISSUED,
      policy: f.policy,
      digest,
      adapter: f.adapter,
      verify: ed25519Check,
      pin: signer.key,
    };
    expect(() => erasureReceipt(f.db, { ...base, begin: 1, report: 2 })).toThrow(/offboarding/);
    f.db.prepare("UPDATE chain SET hash = ? WHERE pos = 1").run("0".repeat(64));
    const p = f.statement.predicate.log;
    expect(() =>
      erasureReceipt(f.db, { ...base, begin: p.begin_seq, report: p.report_seq }),
    ).toThrow(/does not verify/);
  });

  test("garbage is not a receipt, and an audit report is not one either", async () => {
    const f = await receipted(sqliteBackend.open());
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
  });
});

// The proof of concept's record (research/scripts/erasure_receipt.py): every
// case's verdict and the check it stops at, written to
// ENGRAM_RECEIPT_OUT/records.json when that folder is named.
type Make = (f: Fixture) => Promise<{ envelope: unknown; options: ReceiptVerifyOptions }>;
interface Case {
  name: string;
  setup?: Setup;
  file?: true;
  expect: { verdict: string; failed: string | null; unchecked: string[] };
  make: Make;
}
const asIs: Make = async (f) => ({ envelope: reparse(f.text), options: f.options });

const CASES: Case[] = [
  {
    name: "as issued, under redaction",
    expect: { verdict: "valid", failed: null, unchecked: [] },
    make: asIs,
  },
  {
    name: "as issued, under shred, the log's file and write-ahead log read",
    setup: { mode: "shred" },
    file: true,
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
    name: "a store that keeps a history of its own",
    setup: { adapter: createFakeAdapter({ history: true }) },
    expect: { verdict: "unchecked", failed: null, unchecked: ["store:fake"] },
    make: asIs,
  },
  {
    name: "under shred, the log's pages not read",
    setup: { mode: "shred" },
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
    name: "an erased record written back into the store",
    expect: { verdict: "invalid", failed: "store:fake", unchecked: [] },
    make: async (f) => {
      await f.adapter.write(item(1, { scope: ALICE, owner: ALICE, content: "back" }));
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
    const folder = mkdtempSync(join(tmpdir(), "engram-e914-cases-"));
    let k = 0;
    for (const c of CASES) {
      const path = join(folder, `log-${++k}.sqlite`);
      const db = c.file ? openSqlite(path) : sqliteBackend.open();
      try {
        const f = await receipted(db, c.setup);
        first ??= f;
        const { envelope, options } = await c.make(f);
        const withBytes = c.file
          ? {
              ...options,
              bytes: [path, `${path}-wal`].map((p) => ({
                name: p.endsWith("-wal") ? "db-wal" : "db-file",
                bytes: new Uint8Array(readFileSync(p)),
              })),
            }
          : options;
        const v = await verifyErasureReceipt(f.db, envelope, withBytes);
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
        if (c.file) db.close();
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

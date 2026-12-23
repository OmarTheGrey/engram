// The review's attacks on the chain (card E1.6 review fix pass, findings
// E1.6-2 to E1.6-7 and E1.6-10), ported from the reviewer's harness, each
// with the verdict and the check the fix pass requires. Each attack works as
// someone with database access and the code, but without the operator's key:
// rows edited, entries appended and hashes recomputed (forgeAppend, rehash).
import { createHash } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents, appendEvent, ERASURE_ID, type EventInput } from "../../../src/events.ts";
import {
  CHAIN_SEED,
  chainCanonical,
  chainLink,
  commitments,
  eventRecord,
  keepChain,
  leafHash,
  manifestDigest,
  nodeHash,
  readHead,
  stubMark,
  stubOf,
} from "../../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  type RollupFile,
  verifyCutFiles,
} from "../../../src/log/cut.ts";
import { EMPTY_ROOT } from "../../../src/log/merkle.ts";
import { redacted, redactedLintReason } from "../../../src/log/redact.ts";
import { CUT_RULES, type CutRefused, rollupReads } from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import {
  checkpointNote,
  parseNote,
  verifyChain,
  walkChain,
  writeCheckpoint,
} from "../../../src/log/verify.ts";
import { createPlane, offboard } from "../../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

let e = 0;
const event = (over: Partial<EventInput> = {}): EventInput => ({
  id: id(700_000 + ++e),
  ts: AT,
  op: "write",
  item_id: id(1),
  actor: "person:dana",
  scope_from: null,
  scope_to: "person:dana",
  decision: "allow",
  reason: "allowed",
  policy_id: "p/write",
  item: item(1, { scope: "person:dana", owner: "person:dana", content: "the secret" }),
  schema_version: 1,
  ...over,
});

/** Appends a chain entry as the writer does, with no key. */
function forgeAppend(db: Db, kind: string, seq: number | null, data: string, record: string) {
  const head = readHead(db) as { size: number; hash: string; seq: number };
  const hash = chainLink(head.hash, leafHash(record));
  db.prepare("INSERT INTO chain (pos, kind, seq, data, hash) VALUES (?, ?, ?, ?, ?)").run(
    head.size,
    kind,
    seq,
    data,
    hash,
  );
  db.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
    head.size + 1,
    hash,
    seq ?? head.seq,
  );
}

/** Recomputes every chain hash from position `from` on, and the head: a rewrite with no key. */
function rehash(db: Db, from: number) {
  const rows = db.prepare("SELECT pos, kind, seq, data FROM chain ORDER BY pos").all();
  let prev = String(db.prepare("SELECT hash FROM chain WHERE pos = ?").get(from - 1)?.hash);
  for (const r of rows) {
    const pos = Number(r.pos);
    if (pos < from) continue;
    const record =
      r.kind === "event"
        ? eventRecord(body(db, Number(r.seq)), JSON.parse(String(r.data)))
        : String(r.data);
    prev = chainLink(prev, leafHash(record));
    db.prepare("UPDATE chain SET hash = ? WHERE pos = ?").run(prev, pos);
  }
  db.prepare("UPDATE chain_head SET hash = ? WHERE id = 0").run(prev);
}

const setBody = (db: Db, seq: number, ev: MemoryEvent) =>
  db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(JSON.stringify(ev), seq);
const body = (db: Db, seq: number) =>
  JSON.parse(
    String(db.prepare("SELECT body FROM events WHERE seq = ?").get(seq)?.body),
  ) as MemoryEvent;
const manifest = (redactedSeqs: number[], erase: number[]) =>
  chainCanonical({ kind: "manifest", redacted: redactedSeqs, erase });

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};

describe("chain links have their own prefix (E1.6-10)", () => {
  test("a link is SHA-256(0x02 || previous || leaf), not an RFC 6962 interior node", () => {
    const a = "aa".repeat(32);
    const b = "bb".repeat(32);
    const expected = createHash("sha256")
      .update(Buffer.concat([Buffer.from([2]), Buffer.from(a, "hex"), Buffer.from(b, "hex")]))
      .digest("hex");
    expect(chainLink(a, b)).toBe(expected);
    expect(chainLink(a, b)).not.toBe(nodeHash(a, b));
  });
});

describe("the note parser is strict (E1.6-10)", () => {
  const root = "11".repeat(32);
  const head = "22".repeat(32);
  const note = checkpointNote("ab".repeat(32), 3, root, head, AT);
  test("accepts what checkpointNote writes", () => {
    expect(parseNote(note)).toMatchObject({ size: 3, root, head });
  });
  test("refuses a size with a leading zero", () => {
    expect(parseNote(note.replace("\n3\n", "\n03\n"))).toBeNull();
  });
  test("refuses non-canonical base64 and a hash of the wrong length", () => {
    const b64 = Buffer.from(root, "hex").toString("base64");
    // The last character's unused bits set: decodes to the same bytes, not canonical.
    const loose = `${b64.slice(0, -2)}${String.fromCharCode(b64.charCodeAt(b64.length - 2) + 1)}=`;
    expect(Buffer.from(loose, "base64").toString("hex")).toBe(root);
    expect(parseNote(note.replace(b64, loose))).toBeNull();
    expect(parseNote(note.replace(b64, Buffer.from("short").toString("base64")))).toBeNull();
  });
});

forEachBackend((backend) => {
  const open = () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(42));
    return db;
  };
  const signer = fixedSigner();
  const pinned = { verify: ed25519Check, pin: signer.publicKey };

  describe("manifests reusing a real erasure (E1.6-12)", () => {
    /** A real offboarding of Dana, and a lint event about a surviving team item. */
    async function offboarded() {
      const db = open();
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(994_000 + ++n),
      };
      await createPlane(deps).write(
        DANA,
        item(1, { scope: "person:dana", owner: "person:dana", content: "x" }),
        AT,
      );
      const lint = appendEvent(
        db,
        event({
          op: "lint",
          item_id: id(2),
          item: undefined,
          scope_to: "team:core",
          reason: "duplicate (info): two team notes hold one content; evidence: sha256:ab",
        }),
      );
      expect(
        (await offboard(deps, DANA, { person: "person:dana", roles: [] }, "2026-10-26T00:00:00Z"))
          .decision,
      ).toBe("allow");
      expect(verifyChain(db).first_break).toBeNull();
      const erase = allEvents(db).find((x) => x.policy_id === ERASURE_ID) as MemoryEvent;
      const real = String(db.prepare("SELECT data FROM chain WHERE kind = 'manifest'").get()?.data);
      return { db, lint, erase, real };
    }

    test("a surviving lint event's evidence blanked, its salt deleted, a manifest reusing the real erase event", async () => {
      const { db, lint, erase } = await offboarded();
      setBody(db, lint.seq, { ...lint, reason: redactedLintReason(lint.reason) });
      db.prepare("DELETE FROM chain_salts WHERE seq = ?").run(lint.seq);
      const m = manifest([lint.seq], [erase.seq]);
      forgeAppend(db, "manifest", null, m, m);
      const r = verifyChain(db, pinned);
      expect(r.verdict).toBe("FAILED");
      expect(r.first_break?.check).toBe("links");
      expect(r.first_break?.detail).toMatch(/not the entries chained just before it/);
      expect(() => writeCheckpoint(db, AT, signer, pinned)).toThrow(/does not verify/);
    });

    test("a duplicate of a real manifest", async () => {
      const { db, real } = await offboarded();
      forgeAppend(db, "manifest", null, real, real);
      const r = verifyChain(db);
      expect(r.verdict).toBe("FAILED");
      expect(r.first_break?.check).toBe("links");
    });

    test("an erase event named by a second manifest", async () => {
      const { db, erase } = await offboarded();
      const m = manifest([], [erase.seq]);
      forgeAppend(db, "manifest", null, m, m);
      const r = verifyChain(db);
      expect(r.first_break?.check).toBe("links");
    });
  });

  describe("forged redactions (E1.6-3)", () => {
    test("A1: a blanked event, its salt deleted and a manifest with no erase event appended", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      writeCheckpoint(db, AT, signer);
      const b = body(db, 0);
      setBody(db, 0, { ...b, item: redacted(b.item as MemoryItem) });
      db.prepare("DELETE FROM chain_salts WHERE seq = 0").run();
      const m = manifest([0], []);
      forgeAppend(db, "manifest", null, m, m);
      const r = verifyChain(db, pinned);
      expect(r.verdict).toBe("FAILED");
      expect(r.first_break?.check).toBe("links");
      expect(r.first_break?.detail).toMatch(/no erase event/);
      expect(() => writeCheckpoint(db, AT, signer)).toThrow(/does not verify/);
    });

    test("a manifest whose erase events erased another item does not cover this one", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(
        db,
        event({ item_id: id(2), item: item(2, { scope: "person:dana", owner: "person:dana" }) }),
      );
      const erase = appendEvent(
        db,
        event({
          op: "retire",
          item_id: id(2),
          item: undefined,
          scope_from: "person:dana",
          scope_to: null,
          policy_id: ERASURE_ID,
        }),
      );
      const b = body(db, 0);
      setBody(db, 0, { ...b, item: redacted(b.item as MemoryItem) });
      db.prepare("DELETE FROM chain_salts WHERE seq = 0").run();
      const m = manifest([0], [erase.seq]);
      forgeAppend(db, "manifest", null, m, m);
      const r = verifyChain(db);
      expect(r.first_break?.check).toBe("links");
      expect(r.first_break?.detail).toMatch(/not among .* erase events/);
    });

    test("a manifest placed before the events it names covers none of them", () => {
      const db = open();
      appendEvent(
        db,
        event({ item_id: id(2), item: item(2, { scope: "person:dana", owner: "person:dana" }) }),
      );
      const erase = appendEvent(
        db,
        event({
          op: "retire",
          item_id: id(1),
          item: undefined,
          scope_from: "person:dana",
          scope_to: null,
          policy_id: ERASURE_ID,
        }),
      );
      // Names seq 2 before it exists, with a valid erase event for item 1.
      const m = manifest([2], [erase.seq]);
      forgeAppend(db, "manifest", null, m, m);
      appendEvent(db, event());
      const b = body(db, 2);
      setBody(db, 2, { ...b, item: redacted(b.item as MemoryItem) });
      db.prepare("DELETE FROM chain_salts WHERE seq = 2").run();
      const r = verifyChain(db);
      expect(r.first_break).toMatchObject({ check: "commitments", seq: 2 });
      expect(r.first_break?.detail).toMatch(/no chained manifest names it/);
    });

    test("a manifest naming as an erase event what is not one", () => {
      const db = open();
      appendEvent(db, event());
      const m = manifest([], [0]);
      forgeAppend(db, "manifest", null, m, m);
      const r = verifyChain(db);
      expect(r.first_break).toMatchObject({ check: "links", seq: 0 });
      expect(r.first_break?.detail).toMatch(/as an erase event/);
    });

    test("A11: an erased event rewritten after its erasure", async () => {
      const db = open();
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(990_000 + ++n),
      };
      const plane = createPlane(deps);
      await plane.write(
        DANA,
        item(1, { scope: "person:dana", owner: "person:dana", content: "x" }),
        AT,
      );
      expect(
        (await offboard(deps, DANA, { person: "person:dana", roles: [] }, "2026-10-26T00:00:00Z"))
          .decision,
      ).toBe("allow");
      const ok = verifyChain(db);
      expect(ok.first_break).toBeNull();
      expect(ok.counts.erased).toBe(1);
      const seq = allEvents(db).find((x) => x.item?.content === "[erased]")?.seq as number;
      const b = body(db, seq);
      setBody(db, seq, {
        ...b,
        item: { ...(b.item as MemoryItem), content: "planted" } as MemoryItem,
      });
      const r = verifyChain(db);
      expect(r.first_break).toMatchObject({ check: "commitments", seq });
      expect(r.first_break?.detail).toMatch(/no longer hold the redaction marker/);
    });

    test("an erased event whose salt was kept, and a stray salt", async () => {
      const db = open();
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(993_000 + ++n),
      };
      await createPlane(deps).write(
        DANA,
        item(1, { scope: "person:dana", owner: "person:dana" }),
        AT,
      );
      await offboard(deps, DANA, { person: "person:dana", roles: [] }, "2026-10-26T00:00:00Z");
      db.prepare("INSERT INTO chain_salts (seq, salt) VALUES (0, ?)").run("00".repeat(32));
      expect(verifyChain(db).first_break?.detail).toMatch(/erased but its salt was kept/);
      db.prepare("DELETE FROM chain_salts WHERE seq = 0").run();
      db.prepare("INSERT INTO chain_salts (seq, salt) VALUES (999, ?)").run("00".repeat(32));
      expect(verifyChain(db).first_break?.detail).toMatch(/a salt is stored for seq 999/);
    });
  });

  describe("checkpoints (E1.6-2)", () => {
    test("A16: no checkpoint is signed over a history a stored checkpoint contradicts", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      writeCheckpoint(db, AT, signer);
      const b = body(db, 0);
      setBody(db, 0, { ...b, policy_id: "forged" });
      rehash(db, 1);
      expect(verifyChain(db, pinned).first_break?.check).toBe("checkpoints");
      expect(() => writeCheckpoint(db, "2026-10-25T14:00:00Z", signer, pinned)).toThrow(
        /does not verify/,
      );
    });

    test("A16b: with the old checkpoint row deleted, the held one refuses the signature", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      const held = writeCheckpoint(db, AT, signer);
      const b = body(db, 0);
      setBody(db, 0, { ...b, policy_id: "forged" });
      rehash(db, 1);
      db.prepare("DELETE FROM chain_checkpoints").run();
      expect(() =>
        writeCheckpoint(db, "2026-10-25T15:00:00Z", signer, { ...pinned, held: [held] }),
      ).toThrow(/does not verify/);
      expect(Number(db.prepare("SELECT count(*) AS n FROM chain_checkpoints").get()?.n)).toBe(0);
    });

    test("a signer whose key is not the pinned one is refused", () => {
      const db = open();
      appendEvent(db, event());
      expect(() => writeCheckpoint(db, AT, fixedSigner("mallory"), pinned)).toThrow(/pinned/);
    });

    test("a checkpoint's columns edited away from its note", () => {
      const db = open();
      appendEvent(db, event());
      writeCheckpoint(db, AT, signer);
      db.prepare("UPDATE chain_checkpoints SET at = '2026-10-25T13:00:00Z'").run();
      expect(verifyChain(db, pinned).first_break?.detail).toMatch(/columns differ from its note/);
    });

    test("head and genesis rewritten together: a signed checkpoint still holds the old log", () => {
      const db = open();
      appendEvent(db, event());
      writeCheckpoint(db, AT, signer);
      // A new genesis with another log id, and every link after it recomputed.
      const g = chainCanonical({ kind: "genesis", version: 1, log: "cd".repeat(32), start: 0 });
      db.prepare("UPDATE chain SET data = ?, hash = ? WHERE pos = 0").run(
        g,
        chainLink(CHAIN_SEED, leafHash(g)),
      );
      rehash(db, 1);
      const r = verifyChain(db, pinned);
      expect(r.first_break?.check).toBe("checkpoints");
      expect(r.first_break?.detail).toMatch(/not this log/);
      // With no checkpoint at all, the rebuilt chain is UNSIGNED, never OK.
      db.prepare("DELETE FROM chain_checkpoints").run();
      expect(verifyChain(db, pinned).verdict).toBe("UNSIGNED");
    });
  });

  describe("the verdict rule (E1.6-4, narrowed by card E1.6c): OK only when a pinned signed checkpoint kept outside the log covers the whole chain", () => {
    test("OK when it does", () => {
      const db = open();
      appendEvent(db, event());
      const kept = writeCheckpoint(db, AT, signer);
      expect(verifyChain(db, { ...pinned, held: [kept] }).verdict).toBe("OK");
    });

    test("A2: an entry after the latest checkpoint, even a rewritten one, is UNSIGNED", () => {
      const db = open();
      appendEvent(db, event());
      // Kept outside too, so the test turns on the entries after it (E1.6c-3).
      const first = writeCheckpoint(db, AT, signer);
      appendEvent(db, event());
      const b = body(db, 1);
      setBody(db, 1, { ...b, reason: "rewritten" });
      rehash(db, 2);
      const r = verifyChain(db, { ...pinned, held: [first] });
      expect(r.verdict).toBe("UNSIGNED");
      expect(r.notes.join(" ")).toMatch(/1 chain entries after the latest signed checkpoint/);
      expect(r.notes.join(" ")).toMatch(/never one at the head alone/);
    });

    test("A3: the newest checkpoint row deleted after an edit between the two is UNSIGNED", () => {
      const db = open();
      appendEvent(db, event());
      // Kept outside too, so the test turns on the edit behind the deleted one (E1.6c-3).
      const first = writeCheckpoint(db, AT, signer);
      const kept = { ...pinned, held: [first] };
      appendEvent(db, event());
      appendEvent(db, event());
      writeCheckpoint(db, "2026-10-25T13:00:00Z", signer);
      const b = body(db, 1);
      setBody(db, 1, { ...b, policy_id: "forged" });
      rehash(db, 2);
      expect(verifyChain(db, kept).verdict).toBe("FAILED");
      db.prepare("DELETE FROM chain_checkpoints WHERE n = 1").run();
      expect(verifyChain(db, kept).verdict).toBe("UNSIGNED");
    });

    test("A4: a history re-signed with another key is UNSIGNED unpinned, FAILED pinned", () => {
      const db = open();
      appendEvent(db, event());
      writeCheckpoint(db, AT, signer);
      const b = body(db, 0);
      setBody(db, 0, { ...b, policy_id: "forged" });
      rehash(db, 1);
      db.prepare("DELETE FROM chain_checkpoints").run();
      writeCheckpoint(db, AT, fixedSigner("mallory"));
      const unpinned = verifyChain(db, { verify: ed25519Check });
      expect(unpinned.verdict).toBe("UNSIGNED");
      expect(unpinned.notes.join(" ")).toMatch(/no public key is pinned/);
      expect(verifyChain(db, pinned).verdict).toBe("FAILED");
    });

    test("no checkpoint at all is UNSIGNED, and the note says what that cannot detect (E1.6-7)", () => {
      const db = open();
      appendEvent(db, event());
      const r = verifyChain(db, pinned);
      expect(r.verdict).toBe("UNSIGNED");
      expect(r.notes.join(" ")).toMatch(/anyone with database access can cut the tail or rewrite/);
    });
  });

  describe("card E1.6c: OK only when a checkpoint kept outside the log covers the head (finding RDV-2)", () => {
    /**
     * Cuts the log back to `size` chain entries as someone with database
     * access can: the later entries, events and salts deleted, every stored
     * checkpoint beyond the cut dropped, and the head row reset to the cut.
     */
    function cutBackTo(db: Db, size: number) {
      const last = db.prepare("SELECT hash FROM chain WHERE pos = ?").get(size - 1);
      const lastSeq = Number(
        db.prepare("SELECT max(seq) AS seq FROM chain WHERE pos < ? AND kind = 'event'").get(size)
          ?.seq,
      );
      db.prepare("DELETE FROM chain WHERE pos >= ?").run(size);
      db.prepare("DELETE FROM chain_salts WHERE seq > ?").run(lastSeq);
      db.prepare("DELETE FROM events WHERE seq > ?").run(lastSeq);
      db.prepare("DELETE FROM chain_checkpoints WHERE size > ?").run(size);
      db.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
        size,
        String(last?.hash),
        lastSeq,
      );
    }

    test("a tail cut back to a signed checkpoint stored in the log is UNSIGNED under the pinned key, and FAILED against the later one kept outside", () => {
      const db = open();
      appendEvent(db, event());
      const first = writeCheckpoint(db, AT, signer);
      appendEvent(db, event());
      appendEvent(db, event());
      const kept = writeCheckpoint(db, "2026-10-25T13:00:00Z", signer);
      expect(verifyChain(db, { ...pinned, held: [kept] }).verdict).toBe("OK");

      cutBackTo(db, first.size);
      const r = verifyChain(db, pinned);
      expect(r.first_break).toBeNull();
      expect(r.verdict).toBe("UNSIGNED");
      expect(r.notes.join(" ")).toMatch(
        /a tail cut back to a checkpoint stored in the log cannot be detected without one kept outside it/,
      );
      const against = verifyChain(db, { ...pinned, held: [kept] });
      expect(against.verdict).toBe("FAILED");
      expect(against.first_break?.check).toBe("held");
      expect(against.first_break?.detail).toMatch(/its tail was cut/);
    });

    test("the stated trust assumption (E1.6c-1): a stored checkpoint copied out of the log after a cut and given as held makes OK", () => {
      // The verifier cannot tell a checkpoint kept outside from one read out
      // of the database: OK is only as good as where the held checkpoint came
      // from, which AGENTS.md, the help, the ADR and the ledger state.
      const db = open();
      appendEvent(db, event());
      const first = writeCheckpoint(db, AT, signer);
      appendEvent(db, event());
      writeCheckpoint(db, "2026-10-25T13:00:00Z", signer);
      cutBackTo(db, first.size);
      const row = db.prepare("SELECT note, key, signature FROM chain_checkpoints ORDER BY n").get();
      const copied = {
        note: String(row?.note),
        key: String(row?.key),
        signature: String(row?.signature),
      };
      expect(verifyChain(db, { ...pinned, held: [copied] }).verdict).toBe("OK");
    });

    test("on a cut log the note's next step refuses: log checkpoint given the later checkpoint kept outside signs nothing (E1.6c-2)", () => {
      const db = open();
      appendEvent(db, event());
      const first = writeCheckpoint(db, AT, signer);
      appendEvent(db, event());
      const kept = writeCheckpoint(db, "2026-10-25T13:00:00Z", signer);
      cutBackTo(db, first.size);
      const r = verifyChain(db, pinned);
      expect(r.verdict).toBe("UNSIGNED");
      expect(r.notes.join(" ")).toMatch(
        /give that one to log checkpoint --checkpoint too, which refuses a log cut or rewritten behind it/,
      );
      const before = db.prepare("SELECT count(*) AS n FROM chain_checkpoints").get()?.n;
      expect(() =>
        writeCheckpoint(db, "2026-10-26T13:00:00Z", signer, { ...pinned, held: [kept] }),
      ).toThrow(/does not verify .*its tail was cut/);
      expect(db.prepare("SELECT count(*) AS n FROM chain_checkpoints").get()?.n).toBe(before);
    });

    test("a signed checkpoint stored in the log at the head is UNSIGNED without one kept outside", () => {
      const db = open();
      appendEvent(db, event());
      const cp = writeCheckpoint(db, AT, signer);
      const stored = verifyChain(db, pinned);
      expect(stored.verdict).toBe("UNSIGNED");
      expect(stored.notes.join(" ")).toMatch(/stored in the log covers the head/);
      expect(verifyChain(db, { ...pinned, held: [cp] }).verdict).toBe("OK");
    });

    test("a held checkpoint counts only signed under the pinned key, and only at the head", () => {
      const db = open();
      appendEvent(db, event());
      const unsigned = writeCheckpoint(db, AT);
      expect(verifyChain(db, { ...pinned, held: [unsigned] }).verdict).toBe("UNSIGNED");
      const behind = writeCheckpoint(db, AT, signer);
      appendEvent(db, event());
      const head = writeCheckpoint(db, "2026-10-25T13:00:00Z", signer);
      const r = verifyChain(db, { ...pinned, held: [behind] });
      expect(r.verdict).toBe("UNSIGNED");
      expect(r.notes.join(" ")).toMatch(
        /1 chain entries after the latest checkpoint kept outside the log/,
      );
      // No key pinned: UNSIGNED whatever is held.
      expect(verifyChain(db, { verify: ed25519Check, held: [head] }).verdict).toBe("UNSIGNED");
      expect(verifyChain(db, { ...pinned, held: [behind, head] }).verdict).toBe("OK");
    });
  });

  describe("tampers each named by the check that catches them (E1.6-5)", () => {
    test("A5: a committed field edited with its commitment recomputed from the stored salt", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      const b = body(db, 0);
      const forged = {
        ...b,
        item: { ...(b.item as MemoryItem), content: "forged" },
      } as MemoryEvent;
      setBody(db, 0, forged);
      const salt = Buffer.from(
        String(db.prepare("SELECT salt FROM chain_salts WHERE seq = 0").get()?.salt),
        "hex",
      );
      db.prepare("UPDATE chain SET data = ? WHERE seq = 0").run(
        chainCanonical(commitments(forged, salt)),
      );
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", pos: 1 });
      // Rehashed, with no checkpoint held: the honest limit, UNSIGNED (E1.6-7).
      rehash(db, 1);
      expect(verifyChain(db, pinned).verdict).toBe("UNSIGNED");
    });

    test("A6: every salt deleted", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      db.prepare("DELETE FROM chain_salts").run();
      expect(verifyChain(db).first_break).toMatchObject({ check: "commitments", seq: 0 });
    });

    test("A7: an unchained event inserted", () => {
      const db = open();
      appendEvent(db, event());
      const b = body(db, 0);
      db.prepare(
        "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (1, 'x', ?, ?, ?, ?, ?, ?, ?)",
      ).run(
        b.op,
        b.item_id,
        b.actor,
        b.scope_from,
        b.scope_to,
        b.decision,
        JSON.stringify({ ...b, seq: 1, id: "x" }),
      );
      expect(verifyChain(db).first_break).toMatchObject({ check: "anchor", seq: 1 });
    });

    test("A13: a column-only edit", () => {
      const db = open();
      appendEvent(db, event());
      db.prepare("UPDATE events SET actor = 'person:mallory' WHERE seq = 0").run();
      const r = verifyChain(db);
      expect(r.first_break).toMatchObject({ check: "links", seq: 0 });
      expect(r.first_break?.detail).toMatch(/actor column/);
    });

    test("the head's last seq moved", () => {
      const db = open();
      appendEvent(db, event());
      db.prepare("UPDATE chain_head SET seq = 5 WHERE id = 0").run();
      expect(verifyChain(db).first_break?.check).toBe("anchor");
    });

    test("a genesis respelled non-canonically", () => {
      const db = open();
      const row = db.prepare("SELECT data FROM chain WHERE pos = 0").get();
      const loose = ` ${String(row?.data)}`;
      db.prepare("UPDATE chain SET data = ? WHERE pos = 0").run(loose);
      expect(verifyChain(db).first_break?.check).toBe("genesis");
    });
  });

  describe("crafted rows fail, never throw (E1.6-6)", () => {
    test("A10: a manifest whose erase list is a number", () => {
      const db = open();
      appendEvent(db, event());
      const m = '{"erase":5,"kind":"manifest","redacted":[]}';
      forgeAppend(db, "manifest", null, m, m);
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", pos: 2 });
    });

    test("a manifest naming seqs that are not integers", () => {
      const db = open();
      appendEvent(db, event());
      const m = '{"erase":[],"kind":"manifest","redacted":["x"]}';
      forgeAppend(db, "manifest", null, m, m);
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", pos: 2 });
    });

    test("an event body that is null, or an array", () => {
      const db = open();
      appendEvent(db, event());
      appendEvent(db, event());
      db.prepare("UPDATE events SET body = 'null' WHERE seq = 0").run();
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", seq: 0 });
      db.prepare("UPDATE events SET body = '[]' WHERE seq = 0").run();
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", seq: 0 });
    });

    test("commitments that are null, and a genesis that is null", () => {
      const db = open();
      appendEvent(db, event());
      db.prepare("UPDATE chain SET data = 'null' WHERE pos = 1").run();
      expect(verifyChain(db).first_break).toMatchObject({ check: "links", pos: 1 });
      db.prepare("UPDATE chain SET data = 'null' WHERE pos = 0").run();
      expect(verifyChain(db).first_break?.check).toBe("genesis");
    });

    test("a lint event whose reason is not a string", () => {
      const db = open();
      appendEvent(db, event({ op: "lint", item: undefined, reason: "orphan (warn): evidence" }));
      const b = body(db, 0);
      db.prepare("UPDATE events SET body = ? WHERE seq = 0").run(
        JSON.stringify({ ...b, reason: 7 }),
      );
      expect(verifyChain(db).verdict).toBe("FAILED");
      // and a lint redaction needs an erase event beside it
      const db2 = open();
      appendEvent(db2, event({ op: "lint", item: undefined, reason: "orphan (warn): evidence" }));
      const l = body(db2, 0);
      setBody(db2, 0, { ...l, reason: redactedLintReason(l.reason) });
      db2.prepare("DELETE FROM chain_salts WHERE seq = 0").run();
      const m = manifest([0], []);
      forgeAppend(db2, "manifest", null, m, m);
      expect(verifyChain(db2).first_break?.check).toBe("links");
    });
  });

  // Card GV18: the cuts, attacked as someone with database access and the
  // code but no key: the live log's stubs and boundaries, and a cut file.
  describe("cuts: rollup stubs, boundaries and files (card GV18)", () => {
    const files: CutFile[] = [];
    const write = (name: string, bytes: Uint8Array) => files.push({ name, bytes });
    /** A log with two reads by Dana rolled up, and one read after. */
    async function rolled() {
      const db = open();
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(995_000 + ++n),
      };
      const plane = createPlane(deps);
      await plane.write(DANA, item(1, { scope: "person:dana", owner: DANA.id, content: "x" }), AT);
      await plane.read(DANA, { at: AT });
      await plane.read(DANA, { at: AT, text: "x" });
      const r = rollupReads(db, { at: AT, signer, verify: ed25519Check, write });
      expect(r.n).toBe(1);
      expect(r.events).toBe(2);
      await plane.read(DANA, { at: AT });
      const stubs = allEvents(db).filter((x) => stubMark(x) !== null);
      expect(stubs).toHaveLength(2);
      expect(verifyChain(db, pinned).first_break).toBeNull();
      return { db, stubs, file: files.at(-1) as CutFile };
    }

    test("a log never cut keeps chain version 2; a cut moves it to 3 by one version entry", async () => {
      const db = open();
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(995_900),
      });
      await plane.read(DANA, { at: AT });
      expect(verifyChain(db).version).toBe(2);
      rollupReads(db, { at: AT, signer, write });
      const kinds = db
        .prepare("SELECT kind FROM chain ORDER BY pos")
        .all()
        .map((r) => r.kind);
      expect(kinds).toEqual(["genesis", "event", "version", "rollup"]);
      expect(verifyChain(db).version).toBe(3);
    });

    test("a stub forged on a log never cut fails at links: no boundary names it", async () => {
      const db = open();
      const plane = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(995_950),
      });
      await plane.read(DANA, { at: AT });
      const ev = body(db, 0);
      const leaf = String(
        leafHash(
          eventRecord(
            ev,
            JSON.parse(String(db.prepare("SELECT data FROM chain WHERE seq = 0").get()?.data)),
          ),
        ),
      );
      setBody(db, 0, stubOf(ev, 1, leaf));
      const r = verifyChain(db);
      expect(r.first_break?.check).toBe("links");
      expect(r.first_break?.detail).toContain("no boundary chains");
    });

    test("a rolled-up body put back fails at links: the boundary's stubs are short", async () => {
      const { db, stubs, file } = await rolled();
      const doc = JSON.parse(decompressCut(file.bytes).text) as RollupFile;
      const original = doc.events[0] as RollupFile["events"][number];
      db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
        original.body,
        (stubs[0] as MemoryEvent).seq,
      );
      expect(verifyChain(db).first_break?.check).toBe("links");
    });

    test("a stub edited fails at links, and a stub's leaf edited fails at links", async () => {
      const { db, stubs } = await rolled();
      const s = stubs[0] as MemoryEvent;
      setBody(db, s.seq, { ...s, ts: "2026-10-25T13:00:00Z" });
      expect(verifyChain(db).first_break?.check).toBe("links");
      setBody(db, s.seq, {
        ...s,
        reason: s.reason.replace(/leaf [0-9a-f]/, "leaf f").replace(/leaf ff/, "leaf fe"),
      });
      expect(verifyChain(db).first_break?.check).toBe("links");
    });

    test("an explanation row put back for a rolled-up read fails at links", async () => {
      const { db, stubs } = await rolled();
      db.prepare("INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, 1, ?, ?)").run(
        (stubs[1] as MemoryEvent).id,
        id(1),
        "{}",
      );
      expect(verifyChain(db).first_break?.detail).toContain("explanation rows");
    });

    test("a rollup boundary of no events appended with the code fails at links", async () => {
      const { db } = await rolled();
      const head = verifyChain(db).head as { size: number; root: string };
      const forged = chainCanonical({
        kind: "rollup",
        n: 2,
        from: 4,
        through: 4,
        events: 0,
        leaves: EMPTY_ROOT,
        stubs: EMPTY_ROOT,
        explanations: EMPTY_ROOT,
        prev: { size: head.size - 1, root: head.root },
      });
      forgeAppend(db, "rollup", null, forged, forged);
      expect(verifyChain(db).first_break?.check).toBe("links");
    });

    test("a seal boundary appended on a version 2 chain fails at links", async () => {
      const db = open();
      await createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(995_970),
      }).read(DANA, { at: AT });
      const forged = chainCanonical({
        kind: "seal",
        n: 1,
        from: 0,
        events: 1,
        seqs: { from: 0, through: 0 },
        manifest: manifestDigest([]),
        bodies: EMPTY_ROOT,
        prev: null,
      });
      forgeAppend(db, "seal", null, forged, forged);
      expect(verifyChain(db).first_break?.detail).toContain("version 2");
    });

    test("the rollup file verifies against the log, and a file of another log is named", async () => {
      const { db, file } = await rolled();
      expect(verifyCutFiles([file], { ...pinned, walk: walkChain(db) }).ok).toBe(true);
      const elsewhere = open();
      const r = verifyCutFiles([file], { ...pinned, walk: walkChain(elsewhere) });
      expect(r.first_break).toMatchObject({ file: file.name, check: "log" });
    });

    test("under redaction a content seal is refused with its rule; under shred unsealed content is refused with its", async () => {
      const db = open();
      const deps = {
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(995_980),
      };
      await createPlane(deps).write(DANA, item(1, { scope: "person:dana", owner: DANA.id }), AT);
      const refusal = (policy: Policy) => {
        try {
          sealSegment(db, { at: AT, signer, policy, write });
        } catch (e) {
          return e as CutRefused;
        }
        return null;
      };
      expect(refusal(deps.policy)?.rule).toBe(CUT_RULES.redaction);
      // Dana's note was written before shred, so its content is not sealed under her key.
      const shredding = { ...deps.policy, erasure: { mode: "shred" } } as Policy;
      const r = refusal(shredding);
      expect(r?.rule).toBe(CUT_RULES.unsealed);
      expect(r?.message).toContain("not sealed");
      expect(db.prepare("SELECT count(*) AS n FROM chain WHERE kind = 'seal'").get()?.n).toBe(0);
    });
  });

  test("the reference: nodeHash stays RFC 6962's for the root", () => {
    expect(nodeHash("aa".repeat(32), "bb".repeat(32))).toBe(
      createHash("sha256")
        .update(Buffer.concat([Buffer.from([1]), Buffer.alloc(32, 0xaa), Buffer.alloc(32, 0xbb)]))
        .digest("hex"),
    );
  });
});

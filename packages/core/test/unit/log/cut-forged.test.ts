// Card GV68's review, finding 1, on SQLite and embedded Postgres: a seal made
// in parts signs only the rows its run verified. Someone with database access
// changes a row of part 3's range once part 1 has committed, and puts it back
// once part 3 has: before the fix the run ended clean and the chain, the file
// alone and the file against the log all verified, with the forged text in the
// signed file. A chain leaf does not say what a segment holds: it commits to an
// item's content and provenance by salted commitments, to an attestation row by
// a digest, and for a rolled-up read to nothing but its stub's own words.
//
// Each of the five changes is made, put back after its part or left, alone and
// beside an erasure that is right to change rows, and every time the run is
// refused before the changed row's part is signed. The erasure alone is the
// control: the run goes on and its files hold the redacted rows.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent, ERASURE_ID } from "../../../src/events.ts";
import {
  chainManifest,
  eventRecord,
  forgetSalts,
  keepChain,
  leafHash,
  stubMark,
  stubOf,
} from "../../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  type SegmentFile,
  verifyCutFiles,
} from "../../../src/log/cut.ts";
import { redacted } from "../../../src/log/redact.ts";
import { CUT_RULES, CutRefused, rollupReads } from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import { verifyChain, walkChain } from "../../../src/log/verify.ts";
import { ANCHOR_EVERY } from "../../../src/log/walk.ts";
import { formatReadReason } from "../../../src/plane/read-reason.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import {
  attestingHandle,
  bodyAt,
  ed25519Check,
  fixedSigner,
  seededKeeper,
  setBodyAt,
} from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
const signer = fixedSigner();
const pinned = { verify: ed25519Check, pin: signer.publicKey };
const FORGED = "forged-by-mallory";

/** An attested log under shred: writes and reads, the reads so far rolled up, then more of both. */
async function logOf(db: Db) {
  const served = attestingHandle(db);
  migrate(served);
  keepChain(served, seededKeeper(68));
  served.next = {
    surface: "http",
    method: "api_key",
    actor: DANA.id,
    issuer: null,
    subject: "dana",
  };
  let n = 0;
  const deps: PlaneDeps = {
    db: served,
    adapter: createFakeAdapter(),
    policy: { ...testPolicy({}), erasure: { mode: "shred" } } as Policy,
    newId: () => id(520_000 + ++n),
    keyProvider: fakeKeyProvider({ seed: "keys 68" }),
  };
  const plane = createPlane(deps);
  const files: CutFile[] = [];
  const options = {
    at: AT,
    signer,
    verify: ed25519Check,
    write: (name: string, bytes: Uint8Array) => files.push({ name, bytes }),
  };
  const fill = async (from: number, writes: number) => {
    for (let i = from; i < from + writes; i++) {
      await plane.write(
        DANA,
        item(i, {
          scope: i % 3 === 2 ? "team:core" : DANA.id,
          owner: DANA.id,
          content: `note ${i}`,
          provenance: {
            kind: "user",
            ref: `doc/${i}`,
            hash: `sha256:${"ab".repeat(32)}`,
            actor: DANA.id,
          },
        }),
        AT,
      );
      await plane.read(DANA, { at: AT, text: "note" });
    }
  };
  await fill(1, 5);
  rollupReads(served, { ...options, write: () => undefined });
  await fill(6, 8);
  return {
    db: served,
    files,
    seal: (events: number, committed: (n: number) => void) =>
      sealSegment(served, {
        ...options,
        policy: deps.policy,
        limits: { events },
        committed: (c) => committed(c.n as number),
      }),
  };
}

/** The chain entries of the log's events, with each event as stored. */
const eventsAt = (db: Db) =>
  db
    .prepare("SELECT pos, seq, data FROM chain WHERE kind = 'event' ORDER BY pos")
    .all()
    .map((r) => ({
      pos: Number(r.pos),
      seq: Number(r.seq),
      data: JSON.parse(String(r.data)) as Record<string, string>,
      body: bodyAt(db, Number(r.seq)),
    }));
type Entry = ReturnType<typeof eventsAt>[number];

interface Forgery {
  /** The event it changes: one from position 6 on, so parts of at least three entries come before it. */
  of(e: Entry): boolean;
  apply(db: Db, e: Entry): void;
  /** What puts the log back; the body by default. */
  undo?(db: Db, e: Entry): void;
}

const withItem = (e: Entry, over: (it: MemoryItem) => unknown): MemoryEvent =>
  ({ ...e.body, item: over(e.body.item as MemoryItem) }) as MemoryEvent;
const isWrite = (e: Entry) => e.body.op === "write" && e.body.item?.scope === "team:core";

const FORGERIES: Record<string, Forgery> = {
  "an item's content": {
    of: isWrite,
    apply: (db, e) =>
      setBodyAt(
        db,
        e.seq,
        withItem(e, (it) => ({ ...it, content: FORGED })),
      ),
  },
  "an item's provenance": {
    of: isWrite,
    apply: (db, e) =>
      setBodyAt(
        db,
        e.seq,
        withItem(e, (it) => ({ ...it, provenance: { ...it.provenance, ref: FORGED } })),
      ),
  },
  "a write swapped for a made-up read's stub naming its leaf": {
    of: isWrite,
    apply: (db, e) => {
      const { item: _item, ...rest } = e.body;
      const read = { ...rest, op: "read", item_id: null, item_ids: [id(1)], actor: FORGED };
      setBodyAt(
        db,
        e.seq,
        stubOf(read as unknown as MemoryEvent, 1, leafHash(eventRecord(e.body, e.data))),
      );
    },
  },
  "a rolled-up read's stub": {
    of: (e) => stubMark(e.body) !== null,
    apply: (db, e) => setBodyAt(db, e.seq, { ...e.body, actor: FORGED, item_ids: [id(4)] }),
  },
  "an attestation row": {
    of: isWrite,
    apply: (db, e) =>
      db.prepare("UPDATE event_attestations SET subject = ? WHERE seq = ?").run(FORGED, e.seq),
    undo: (db, e) =>
      db.prepare("UPDATE event_attestations SET subject = 'dana' WHERE seq = ?").run(e.seq),
  },
};

const undo = (f: Forgery, db: Db, e: Entry) =>
  f.undo === undefined ? setBodyAt(db, e.seq, e.body) : f.undo(db, e);

/**
 * The erasure of one of Dana's items as an offboarding commits it (plane/
 * offboard.ts, whose store work is asynchronous and cannot run between two
 * parts here): its events redacted, their salts gone, its erase event and the
 * manifest that names them, in one transaction.
 */
function eraseItem(db: Db, itemId: string): number[] {
  return db.transaction(() => {
    const seqs = db
      .prepare("SELECT seq FROM events WHERE item_id = ? ORDER BY seq")
      .all(itemId)
      .map((r) => Number(r.seq))
      .filter((seq) => bodyAt(db, seq).item !== undefined);
    for (const seq of seqs) {
      const e = bodyAt(db, seq);
      setBodyAt(db, seq, { ...e, item: redacted(e.item as MemoryItem) });
    }
    db.prepare("DELETE FROM explanations WHERE item_id = ?").run(itemId);
    forgetSalts(db, seqs);
    const erase = appendEvent(db, {
      id: id(530_000),
      ts: AT,
      op: "retire",
      item_id: itemId,
      actor: DANA.id,
      scope_from: DANA.id,
      scope_to: null,
      decision: "allow",
      reason: `erased with ${DANA.id} at offboarding`,
      policy_id: ERASURE_ID,
      schema_version: 1,
    });
    chainManifest(db, seqs, [erase.seq]);
    return seqs;
  });
}

const refusal = (fn: () => unknown): CutRefused | null => {
  try {
    fn();
  } catch (e) {
    if (e instanceof CutRefused) return e;
    throw e;
  }
  return null;
};
const texts = (files: readonly CutFile[]) => files.map((f) => decompressCut(f.bytes).text);

/** The log and every file so far, as the next verifier finds them. */
function holds(db: Db, files: readonly CutFile[]) {
  expect(verifyChain(db, pinned).first_break).toBeNull();
  expect(verifyCutFiles(files, { ...pinned, walk: walkChain(db) }).first_break).toBeNull();
  for (const t of texts(files)) expect(t).not.toContain(FORGED);
}

forEachBackend((backend: Backend) => {
  describe("a row changed between two parts of a seal (card GV68's review, finding 1)", () => {
    for (const [name, f] of Object.entries(FORGERIES))
      for (const back of [true, false])
        for (const erasure of [false, true])
          test(`${name}, ${back ? "put back once its part is made" : "left changed"}${erasure ? ", beside an erasure" : ""}: refused before its part is signed`, async () => {
            const log = await logOf(backend.migrated());
            const { db } = log;
            const entries = eventsAt(db);
            const victim = entries.find((e) => e.pos >= 6 && f.of(e)) as Entry;
            // Parts of `size` entries, so the changed row lies in the third.
            const size = Math.floor(victim.pos / 2);
            expect(entries.length).toBeGreaterThan(4 * size - 2);
            const made: number[] = [];
            const e = refusal(() =>
              log.seal(size, (n) => {
                made.push(n);
                if (n === 1) {
                  if (erasure) expect(eraseItem(db, id(7)).length).toBeGreaterThan(0);
                  f.apply(db, victim);
                }
                if (n === 3 && back) undo(f, db, victim);
              }),
            );
            expect(e?.rule, "the run is refused").toBe(CUT_RULES.broken);
            expect(made.length, "before the changed row's part").toBeLessThan(3);
            expect(made.at(0)).toBe(1);
            // Every file and checkpoint made is of the log as it was, and the
            // next run seals it whole once the row is put back.
            const checkpoints = Number(
              db.prepare("SELECT count(*) AS n FROM chain_checkpoints").get()?.n,
            );
            expect(checkpoints).toBe(1 + made.length);
            expect(verifyChain(db).first_break, "the change is on the log still").not.toBeNull();
            undo(f, db, victim);
            holds(db, log.files);
            expect(log.seal(size, () => undefined).cuts.length).toBeGreaterThan(1);
            holds(db, log.files);
            expect(
              log.files.flatMap((x) =>
                (JSON.parse(decompressCut(x.bytes).text) as SegmentFile).entries.map((y) => y.pos),
              ),
            ).toEqual(Array.from({ length: walkChain(db).size }, (_, i) => i));
          });

    test("the control: the erasure alone is met, and the later parts hold the redacted rows", async () => {
      const log = await logOf(backend.migrated());
      const erased: number[] = [];
      const run = log.seal(4, (n) => {
        if (n === 1) erased.push(...eraseItem(log.db, id(7)));
      });
      expect(run.cuts.length).toBeGreaterThan(4);
      holds(log.db, log.files);
      const entry = log.files
        .slice(1)
        .flatMap((x) => (JSON.parse(decompressCut(x.bytes).text) as SegmentFile).entries)
        .find((x) => x.seq === erased[0]);
      expect(entry?.body).toContain("[erased]");
    });

    test.runIf(backend.name === "sqlite")(
      "in parts wider than a block of digests, the part before the changed row's is made and its own is refused",
      async () => {
        const log = await logOf(backend.migrated());
        const reason = formatReadReason({
          returned: 0,
          candidates: 0,
          filtered: 0,
          outside_validity: 0,
          not_active: 0,
          expired: 0,
          excluded: 0,
          out_of_reach: 0,
        });
        log.db.transaction(() => {
          for (let i = 0; i < 6 * ANCHOR_EVERY; i++)
            appendEvent(log.db, {
              id: id(540_000 + i),
              ts: AT,
              op: "read",
              item_id: null,
              actor: DANA.id,
              scope_from: null,
              scope_to: null,
              decision: "allow",
              reason,
              policy_id: "engram/read/matrix",
              item_ids: [],
              schema_version: 1,
            });
        });
        const size = ANCHOR_EVERY + 100;
        // The third part's range holds one block that is its own.
        const victim = eventsAt(log.db).find((e) => e.pos === 3 * ANCHOR_EVERY) as Entry;
        const swap: Forgery = {
          of: () => true,
          apply: (db, e) =>
            setBodyAt(
              db,
              e.seq,
              stubOf({ ...e.body, actor: FORGED }, 1, leafHash(eventRecord(e.body, e.data))),
            ),
        };
        const made: number[] = [];
        const e = refusal(() =>
          log.seal(size, (n) => {
            made.push(n);
            if (n === 1) swap.apply(log.db, victim);
            if (n === 3) undo(swap, log.db, victim);
          }),
        );
        expect(e?.rule).toBe(CUT_RULES.broken);
        expect(e?.message).toContain(`chain positions ${3 * ANCHOR_EVERY} to`);
        expect(made).toEqual([1, 2]);
        undo(swap, log.db, victim);
        holds(log.db, log.files);
      },
    );
  });
});

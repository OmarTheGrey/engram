// Card GV68: a cut of a range longer than one file may hold is made in parts
// (log/run.ts), on SQLite and embedded Postgres. The bounds are made small
// here; packages/core/test/scale/log-1m.test.ts runs the real ones on a
// million events, and cut-heap.test.ts in a small heap.
//   - a rollup makes several files; the chain, every file alone and every file
//     against the log verify; what the log and the files hold is what the same
//     ranges cut by hand with `through` leave;
//   - a stop between two parts, and inside one, leaves a log that verifies and
//     the parts before it, and the next run goes on to the same log;
//   - what another handle does between two parts (appends, an erasure, a cut
//     of its own) is met, and what someone with database access changes there
//     is refused, wherever it is in the log;
//   - a seal the same, its parts' files, boundaries and manifests attacked;
//   - what would pass a limit alone is refused before anything is cut, and so
//     is content a seal may not hold, however far into the range.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent, rebuild } from "../../../src/events.ts";
import {
  chainCanonical,
  keepChain,
  leafHash,
  type SealBoundary,
  stubMark,
} from "../../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  encodeCutFile,
  PART_FILE_VERSION,
  type RollupFile,
  type SegmentFile,
  verifyCutFiles,
  verifyWithCuts,
} from "../../../src/log/cut.ts";
import { EMPTY_ROOT } from "../../../src/log/merkle.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import {
  CUT_LIMITS,
  CUT_RULES,
  type CutOptions,
  CutRefused,
  type CutResult,
  rollupReads,
} from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import { snapshotRows } from "../../../src/log/snapshot.ts";
import { type ChainCut, verifyChain, walkChain, writeCheckpoint } from "../../../src/log/verify.ts";
import { ANCHOR_EVERY } from "../../../src/log/walk.ts";
import { formatReadReason } from "../../../src/plane/read-reason.ts";
import { createPlane, offboard, type PlaneDeps } from "../../../src/plane.ts";
import type { Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import {
  attestingHandle,
  bodyAt,
  ed25519Check,
  fixedSigner,
  forgeAppend,
  seededKeeper,
  setBodyAt,
} from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const LATER = "2026-10-26T12:00:00Z";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead", "team:core"],
  source: "user",
};
const signer = fixedSigner();
const pinned = { verify: ed25519Check, pin: signer.publicKey };
const shred = (): Policy => ({ ...testPolicy({}), erasure: { mode: "shred" } }) as Policy;

/** A log under shred that keeps its chain, with a plane over it. */
function logOf(db: Db, salt = 1) {
  migrate(db);
  keepChain(db, seededKeeper(salt));
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: shred(),
    newId: () => id(500_000 + ++n),
    keyProvider: fakeKeyProvider({ seed: `keys ${salt}` }),
  };
  const plane = createPlane(deps);
  const files: CutFile[] = [];
  const options: CutOptions = {
    at: AT,
    signer,
    verify: ed25519Check,
    write: (name, bytes) => files.push({ name, bytes }),
  };
  const seal = (over: Partial<CutOptions> = {}) =>
    sealSegment(db, { ...options, policy: deps.policy, ...over });
  const rollup = (over: Partial<CutOptions> & { through?: number } = {}) =>
    rollupReads(db, { ...options, ...over });
  return { db, deps, plane, files, seal, rollup };
}
type Log = ReturnType<typeof logOf>;

/** The reason of a read that returned nothing, as the read path words it. */
const COUNTED = formatReadReason({
  returned: 0,
  candidates: 0,
  filtered: 0,
  outside_validity: 0,
  not_active: 0,
  expired: 0,
  excluded: 0,
  out_of_reach: 0,
});

/** A read event appended as another writer of the log appends one, its link with it. */
const appendRead = (db: Db, event: string, reason: string) =>
  appendEvent(db, {
    id: event,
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

/** `writes` items of Dana's, each followed by two reads, one of them kept live now and then (a by-id read). */
async function fill(log: Log, writes: number, from = 1) {
  for (let i = from; i < from + writes; i++) {
    await log.plane.write(
      DANA,
      item(i, { scope: i % 3 === 0 ? "team:core" : DANA.id, owner: DANA.id, content: `note ${i}` }),
      AT,
    );
    await log.plane.read(DANA, { at: AT, text: "note" });
    if (i % 4 === 0) await log.plane.readById(DANA, id(i), { at: AT });
    await log.plane.read(DANA, { at: AT });
  }
}

const table = (db: Db, sql: string) =>
  JSON.stringify(db.prepare(sql).all(), (_k, v) => (typeof v === "bigint" ? Number(v) : v));
const docOf = <T>(f: CutFile) => JSON.parse(decompressCut(f.bytes).text) as T;
const count = (db: Db, sql: string) => Number(db.prepare(sql).get()?.n);

/** The chain, every file alone, and every file with the chain. */
function verifies(log: Log) {
  const v = verifyChain(log.db, pinned);
  expect(v.first_break, JSON.stringify(v.first_break)).toBeNull();
  for (const f of log.files) {
    const alone = verifyCutFiles([f], pinned);
    expect(alone.ok, `${f.name}: ${JSON.stringify(alone.first_break)}`).toBe(true);
    expect(alone.files[0]?.signed).toBe(true);
  }
  const all = verifyCutFiles(log.files, { ...pinned, walk: walkChain(log.db) });
  expect(all.ok, JSON.stringify(all.first_break)).toBe(true);
}

const refusal = (fn: () => unknown): CutRefused => {
  try {
    fn();
  } catch (e) {
    if (e instanceof CutRefused) return e;
    throw e;
  }
  throw new Error("nothing was refused");
};

forEachBackend((backend: Backend) => {
  describe("a rollup longer than one file (card GV68)", () => {
    test("makes several files, and leaves what the same ranges cut by hand leave", async () => {
      const log = logOf(backend.migrated());
      const hand = logOf(backend.migrated());
      await fill(log, 9);
      await fill(hand, 9);
      const made: CutResult[] = [];
      const run = log.rollup({ limits: { events: 5 }, committed: (c) => made.push(c) });
      expect(run.cuts).toHaveLength(4);
      expect(made).toEqual(run.cuts);
      expect(run.cuts.map((c) => c.n)).toEqual([1, 2, 3, 4]);
      expect(run.cuts.map((c) => c.events)).toEqual([5, 5, 5, 3]);
      expect(log.files.map((f) => f.name)).toEqual(run.cuts.map((c) => c.file));
      expect(new Set(run.cuts.map((c) => c.sha256)).size).toBe(4);
      // The run's own fields: its range and totals, and its last cut.
      expect(run).toMatchObject({ n: 4, events: 18, from: 0, file: run.cuts[3]?.file });
      expect(run.kept.named).toBe(2);
      expect(run.bytes).toBe(run.cuts.reduce((a, c) => a + c.bytes, 0));
      expect(run.checkpoint).toEqual(run.cuts[3]?.checkpoint);
      // One range after another, without a gap.
      run.cuts.forEach((c, i) => {
        if (i > 0) expect(c.from).toBe((run.cuts[i - 1] as CutResult).through + 1);
      });
      verifies(log);
      expect(verifyChain(log.db, pinned).counts).toMatchObject({ rollups: 4, rolled_up: 18 });

      // By hand, a part at a time.
      for (const c of run.cuts) expect(hand.rollup({ through: c.through }).cuts).toHaveLength(1);
      for (const sql of [
        "SELECT seq, id, op, body FROM events ORDER BY seq",
        "SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank",
        "SELECT n, from_seq, through_seq, events, explanations, pos, size FROM rollups ORDER BY n",
        "SELECT item_id, n FROM read_counts ORDER BY item_id",
        "SELECT pos, kind, seq FROM chain ORDER BY pos",
      ])
        expect(table(log.db, sql), sql).toBe(table(hand.db, sql));
      log.files.forEach((f, i) => {
        const [a, b] = [docOf<RollupFile>(f), docOf<RollupFile>(hand.files[i] as CutFile)];
        expect([a.range, a.events, a.explanations]).toEqual([b.range, b.events, b.explanations]);
      });
    });

    test("saves the projection once, with its last file, and a rebuild loads it", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 4);
      const run = log.rollup({ limits: { events: 3 } });
      expect(run.cuts.length).toBeGreaterThan(2);
      for (const c of run.cuts.slice(0, -1)) {
        expect(c.snapshot).toBeNull();
        expect(c.snapshot_skipped).toContain("with the last file of the run");
      }
      expect(run.cuts.at(-1)?.snapshot).not.toBeNull();
      expect(run.snapshot_skipped).toBeNull();
      expect(snapshotRows(log.db)).toHaveLength(1);
      expect(rebuild(log.db, { chain: walkChain(log.db) })).toMatchObject({
        from: "snapshot",
        refused: [],
      });
      expect(verifyProjection(log.db).verdict).toBe("OK");
    });

    test("a range one file holds is one cut, as before", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 3);
      const run = log.rollup();
      expect(run.cuts).toHaveLength(1);
      const { cuts, ...own } = run;
      expect(own).toEqual(cuts[0]);
      const again = log.rollup();
      expect(again).toMatchObject({ n: null, cuts: [] });
      expect(log.files).toHaveLength(1);
    });

    test("no file passes the characters it may hold", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 8);
      const chars = 12_000;
      const run = log.rollup({ limits: { chars } });
      expect(run.cuts.length).toBeGreaterThan(1);
      for (const [i, c] of run.cuts.entries())
        if (c.events > 1) expect(c.raw_bytes, `file ${i + 1}`).toBeLessThanOrEqual(chars);
      verifies(log);
    });

    test("a stop inside a part rolls that part back; the next run goes on to the same log", async () => {
      const log = logOf(backend.migrated());
      const whole = logOf(backend.migrated());
      await fill(log, 6);
      await fill(whole, 6);
      let n = 0;
      expect(() =>
        log.rollup({
          limits: { events: 5 },
          write: (name, bytes) => {
            if (++n === 2) throw new Error("the disk is full");
            log.files.push({ name, bytes });
          },
        }),
      ).toThrow("the disk is full");
      expect(log.files).toHaveLength(1);
      expect(count(log.db, "SELECT count(*) AS n FROM rollups")).toBe(1);
      expect(count(log.db, "SELECT count(*) AS n FROM chain_checkpoints")).toBe(1);
      expect(verifyChain(log.db, pinned).counts).toMatchObject({ rollups: 1, rolled_up: 5 });
      verifies(log);
      const rest = log.rollup({ limits: { events: 5 } });
      expect(rest.cuts.map((c) => c.n)).toEqual([2, 3]);
      const run = whole.rollup({ limits: { events: 5 } });
      expect(run.cuts).toHaveLength(3);
      expect(table(log.db, "SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos")).toBe(
        table(whole.db, "SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos"),
      );
      expect(log.files.map((f) => Buffer.from(f.bytes).toString("hex"))).toEqual(
        whole.files.map((f) => Buffer.from(f.bytes).toString("hex")),
      );
      verifies(log);
    });

    test("a stop between two parts leaves the parts before it, and the next run goes on", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 6);
      expect(() =>
        log.rollup({
          limits: { events: 5 },
          committed: () => {
            throw new Error("stopped here");
          },
        }),
      ).toThrow("stopped here");
      expect(log.files).toHaveLength(1);
      verifies(log);
      expect(snapshotRows(log.db)).toHaveLength(0);
      const rest = log.rollup({ limits: { events: 5 } });
      expect(rest.cuts.map((c) => c.n)).toEqual([2, 3]);
      expect(log.files).toHaveLength(3);
      verifies(log);
    });

    test("another handle's reads and an erasure between two parts are met; the run ends where it began", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 5);
      const held = count(log.db, "SELECT max(seq) AS n FROM events");
      // The offboarding is prepared as an event of its own between two parts:
      // the run is synchronous, so what lands there is what another process commits.
      let erased = false;
      const erase = async () => {
        const r = await offboard(log.deps, DANA, { person: DANA.id, roles: [] }, LATER);
        expect(r.decision).toBe("allow");
        erased = true;
      };
      const run = log.rollup({
        limits: { events: 4 },
        committed: (c) => {
          // Appended as another writer of the log does: an event and its link.
          if (c.n === 1) appendRead(log.db, id(700_001), COUNTED);
        },
      });
      expect(run.cuts.length).toBeGreaterThan(2);
      expect(run.through).toBe(held);
      expect(stubMark(bodyAt(log.db, held + 1))).toBeNull();
      verifies(log);
      await erase();
      expect(erased).toBe(true);
      verifies(log);
      expect(log.rollup({ limits: { events: 4 } }).n).not.toBe(1);
      verifies(log);
    });

    test("a cut another process makes between two parts is verified and gone on from", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 8);
      let other = 0;
      const run = log.rollup({
        limits: { events: 3 },
        committed: (c) => {
          if (c.n !== 1) return;
          // The other's rollup takes the next range, and its seal the chain so far.
          const theirs = log.rollup({ through: c.through + 6 });
          other = theirs.n as number;
          expect(log.seal().n).toBe(1);
        },
      });
      expect(other).toBe(2);
      expect(run.cuts.map((c) => c.n)).not.toContain(2);
      expect(run.cuts.length).toBeGreaterThan(2);
      verifies(log);
    });

    test("an event of a later range changed between two parts rolls the part back; one before it is found by the last walk", async () => {
      for (const where of ["ahead", "behind", "unrelated"] as const) {
        const log = logOf(backend.migrated());
        await fill(log, 6);
        let before = "";
        let at = -1;
        let cuts = 0;
        const run = () =>
          log.rollup({
            limits: { events: 4 },
            committed: (c) => {
              cuts++;
              if (c.n !== 1) return;
              // A read of the next part, a stub of this one, or a write already passed.
              const reads = log.db
                .prepare(
                  "SELECT seq FROM events WHERE op = 'read' AND seq > ? ORDER BY seq LIMIT 1",
                )
                .get(c.through);
              const stub = log.db
                .prepare(
                  "SELECT seq FROM events WHERE op = 'read' AND seq <= ? ORDER BY seq LIMIT 1",
                )
                .get(c.through);
              at =
                where === "ahead" ? Number(reads?.seq) : where === "behind" ? Number(stub?.seq) : 0;
              const body = bodyAt(log.db, at);
              before = JSON.stringify(body);
              setBodyAt(log.db, at, { ...body, policy_id: "engram/forged" });
            },
          });
        expect(run, where).toThrow(/verif/);
        // What was not verified was never committed, and the parts before stand.
        expect(count(log.db, "SELECT count(*) AS n FROM rollups"), where).toBe(cuts);
        // A stub changed links as before: only its boundary, met by the last walk, says so.
        expect(cuts, where).toBe(where === "behind" ? 2 : 1);
        expect(verifyChain(log.db).first_break, where).not.toBeNull();
        // The next run refuses the log as it is, by its rule.
        expect(refusal(() => log.rollup()).rule).toBe(CUT_RULES.broken);
        // Put back, the log verifies: no checkpoint signed what was changed.
        log.db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(before, at);
        log.files.length = cuts;
        verifies(log);
        expect(log.rollup({ limits: { events: 4 } }).cuts.length).toBeGreaterThan(0);
        verifies(log);
      }
    });

    test.runIf(backend.name === "sqlite")(
      "an event further back than a part is read again is found by the last walk, and no later checkpoint signs it",
      async () => {
        const log = logOf(backend.migrated());
        await fill(log, 1);
        log.db.transaction(() => {
          for (let i = 0; i < 3 * ANCHOR_EVERY; i++) appendRead(log.db, id(710_000 + i), COUNTED);
        });
        const before = JSON.stringify(bodyAt(log.db, 0));
        const run = () =>
          log.rollup({
            limits: { events: ANCHOR_EVERY + 100 },
            committed: (c) => {
              if (c.n === 1)
                setBodyAt(log.db, 0, { ...bodyAt(log.db, 0), policy_id: "engram/forged" });
            },
          });
        expect(run).toThrow("it is rolled back");
        expect(log.files).toHaveLength(2);
        expect(count(log.db, "SELECT count(*) AS n FROM rollups")).toBe(2);
        expect(verifyChain(log.db).first_break).toMatchObject({ check: "links", seq: 0 });
        log.db.prepare("UPDATE events SET body = ? WHERE seq = 0").run(before);
        verifies(log);
      },
    );

    test("a chain rewritten between two parts is refused, whole though it is by itself", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 4);
      const e = refusal(() =>
        log.rollup({
          limits: { events: 3 },
          committed: (c) => {
            if (c.n === 1)
              log.db.prepare("UPDATE chain_head SET hash = ? WHERE id = 0").run("ab".repeat(32));
          },
        }),
      );
      expect(e.rule).toBe(CUT_RULES.broken);
      expect(count(log.db, "SELECT count(*) AS n FROM rollups")).toBe(1);
    });

    test("a read no file can hold is refused before anything is cut, with the range to give instead", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 3);
      const big = count(log.db, "SELECT max(seq) AS n FROM events") + 1;
      appendRead(log.db, id(700_002), `returned 0 of 0 candidates ${"x".repeat(20_000)}`);
      await fill(log, 1, 4);
      const e = refusal(() => log.rollup({ limits: { alone: 10_000 } }));
      expect(e.rule).toBe(CUT_RULES.size);
      expect(e.message).toContain(`read event ${big}`);
      expect(e.message).toContain(`--through ${big - 1}`);
      expect(log.files).toHaveLength(0);
      expect(count(log.db, "SELECT count(*) AS n FROM chain WHERE kind = 'version'")).toBe(0);
      expect(log.rollup({ limits: { alone: 10_000 }, through: big - 1 }).n).toBe(1);
      verifies(log);
    });
  });

  describe("a seal longer than one file (card GV68)", () => {
    test("makes several segments, which verify alone, in order and against the log", async () => {
      const db = backend.migrated();
      const served = attestingHandle(db);
      const log = logOf(served);
      // Half the events a served surface attested, so the parts hold their rows.
      served.next = {
        surface: "http",
        method: "api-key",
        actor: DANA.id,
        issuer: null,
        subject: null,
      };
      await fill(log, 4);
      served.next = undefined;
      await fill(log, 3, 5);
      const run = log.seal({ limits: { events: 6 } });
      expect(run.cuts.length).toBeGreaterThan(3);
      const docs = log.files.map((f) => docOf<SegmentFile>(f));
      // Every part but the last carries its boundary beside its entries.
      expect(docs.map((d) => d.version)).toEqual([
        ...docs.slice(1).map(() => PART_FILE_VERSION),
        1,
      ]);
      for (const d of docs) expect(d.entries.length).toBeLessThanOrEqual(6 + 2);
      expect(docs.flatMap((d) => d.attestations).length).toBe(
        count(db, "SELECT count(*) AS n FROM event_attestations"),
      );
      docs.forEach((d, i) => {
        expect(d.from).toBe(i === 0 ? 0 : (docs[i - 1] as SegmentFile).through + 1);
        expect(d.manifest).toHaveLength(i);
      });
      // Every entry of the chain is in exactly one segment.
      expect(docs.flatMap((d) => d.entries.map((e) => e.pos))).toEqual(
        db
          .prepare("SELECT pos FROM chain ORDER BY pos")
          .all()
          .map((r) => Number(r.pos)),
      );
      verifies(log);
      expect(verifyCutFiles(log.files, pinned).ok).toBe(true);
      const held = writeCheckpoint(db, AT, signer, pinned);
      expect(verifyWithCuts(db, log.files, { ...pinned, held: [held] }).verdict).toBe("OK");
      expect(run.cuts.filter((c) => c.snapshot !== null)).toHaveLength(1);

      // The next seal, one file, follows the last part; so does a rollup before it.
      await fill(log, 2, 8);
      log.rollup({ limits: { events: 2 } });
      const next = log.seal();
      expect(next.cuts).toHaveLength(1);
      expect(next.from).toBe((docs.at(-1)?.through as number) + 1);
      verifies(log);
      // An erasure after the parts leaves the log and every file verifying.
      await offboard(log.deps, DANA, { person: DANA.id, roles: [] }, LATER);
      verifies(log);
    });

    test("a stop inside a part leaves the parts before it, and the next run ends with every entry held once", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 5);
      let n = 0;
      expect(() =>
        log.seal({
          limits: { events: 5 },
          write: (name, bytes) => {
            if (++n === 3) throw new Error("the disk is full");
            log.files.push({ name, bytes });
          },
        }),
      ).toThrow("the disk is full");
      expect(log.files).toHaveLength(2);
      expect(count(log.db, "SELECT count(*) AS n FROM segments")).toBe(2);
      verifies(log);
      const rest = log.seal({ limits: { events: 5 } });
      expect(rest.cuts[0]?.n).toBe(3);
      verifies(log);
      expect(log.files.flatMap((f) => docOf<SegmentFile>(f).entries.map((e) => e.pos))).toEqual(
        Array.from({ length: walkChain(log.db).size }, (_, i) => i),
      );
      expect(log.seal()).toMatchObject({ n: null, cuts: [] });
    });

    test("what may not be sealed is refused before the first part, however far into the range", async () => {
      // A log written before shred was on: its content is not sealed, and only
      // its last note is of a person scope.
      const db = backend.migrated();
      keepChain(db, seededKeeper(3));
      let n = 0;
      const plain = createPlane({
        db,
        adapter: createFakeAdapter(),
        policy: testPolicy({}),
        newId: () => id(510_000 + ++n),
      });
      for (let i = 1; i <= 9; i++)
        await plain.write(DANA, item(i, { scope: "team:core", owner: DANA.id }), AT);
      await plain.write(DANA, item(10, { scope: DANA.id, owner: DANA.id }), AT);
      const files: string[] = [];
      const e = refusal(() =>
        sealSegment(db, {
          at: AT,
          signer,
          policy: shred(),
          limits: { events: 4 },
          write: (name) => files.push(name),
        }),
      );
      expect(e.rule).toBe(CUT_RULES.unsealed);
      expect(files).toHaveLength(0);
      expect(count(db, "SELECT count(*) AS n FROM segments")).toBe(0);
      expect(count(db, "SELECT count(*) AS n FROM chain WHERE kind = 'seal'")).toBe(0);
    });

    test("a run reaches the head whatever the characters a file may hold: each part holds two entries at least", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 3);
      const run = log.seal({ limits: { chars: 1 } });
      expect(run.cuts.length).toBeGreaterThan(5);
      for (const f of log.files.slice(0, -1)) expect(docOf<SegmentFile>(f).entries).toHaveLength(2);
      verifies(log);
    });

    test("an entry no file can hold is refused before anything is sealed", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 2);
      appendRead(log.db, id(700_003), `returned 0 of 0 candidates ${"x".repeat(20_000)}`);
      const e = refusal(() => log.seal({ limits: { alone: 10_000 } }));
      expect(e.rule).toBe(CUT_RULES.size);
      expect(log.files).toHaveLength(0);
    });

    test("each tampering of a part's file is named", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 5);
      log.seal({ limits: { events: 5 } });
      const walk = walkChain(log.db);
      const [first, second, third] = log.files as [CutFile, CutFile, CutFile];
      const edited = (f: (d: SegmentFile) => void): CutFile => {
        const d = docOf<SegmentFile>(second);
        f(d);
        return { name: second.name, bytes: encodeCutFile(d).bytes };
      };
      const cases: [string, string[], CutFile][] = [
        ["an entry dropped at the end", ["boundary"], edited((d) => d.entries.pop())],
        [
          "an entry dropped with the range moved",
          ["boundary", "entries"],
          edited((d) => {
            d.entries.pop();
            d.through--;
          }),
        ],
        [
          "an event's body edited",
          ["entries"],
          edited((d) => {
            const e = d.entries.find((x) => x.body !== undefined) as { body: string };
            e.body = JSON.stringify({ ...JSON.parse(e.body), actor: "person:mallory" });
          }),
        ],
        [
          "an entry's commitment edited",
          ["entries"],
          edited((d) => {
            const e = d.entries.find((x) => x.data.includes('"content"')) as { data: string };
            e.data = JSON.stringify({ ...JSON.parse(e.data), content: `sha256:${"0".repeat(64)}` });
          }),
        ],
        [
          "the boundary's root edited",
          ["checkpoint"],
          edited((d) => {
            const b = JSON.parse(d.boundary as string) as SealBoundary;
            d.boundary = chainCanonical({ ...b, leaves: EMPTY_ROOT });
          }),
        ],
        [
          "the boundary without its end",
          ["boundary"],
          edited((d) => {
            const { through: _t, leaves: _l, ...b } = JSON.parse(d.boundary as string);
            d.boundary = chainCanonical(b);
          }),
        ],
        [
          "written as a whole segment",
          ["boundary"],
          edited((d) => {
            d.version = 1;
          }),
        ],
        [
          "an unknown version",
          ["format"],
          edited((d) => {
            d.version = 3;
          }),
        ],
      ];
      for (const [name, checks, file] of cases) {
        const r = verifyCutFiles([file], { ...pinned, walk });
        expect(r.ok, name).toBe(false);
        expect(checks, `${name}: ${JSON.stringify(r.first_break)}`).toContain(r.first_break?.check);
      }
      // A part dropped, swapped or of another log.
      expect(verifyCutFiles([first, third], pinned).first_break?.check).toBe("sequence");
      expect(verifyCutFiles([second, first, third], pinned).first_break?.check).toBe("sequence");
      expect(
        verifyCutFiles([first], { ...pinned, walk: walkChain(logOf(backend.migrated(), 2).db) })
          .first_break?.check,
      ).toBe("log");
    });

    test("files checked alone say so when the last given is a part, since later ones exist", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 5);
      log.seal({ limits: { events: 5 } });
      const notes = (files: readonly CutFile[]) => verifyWithCuts(undefined, files, pinned).notes;
      const later = expect.stringContaining("later files of the same seal exist");
      const short = verifyWithCuts(undefined, log.files.slice(0, -1), pinned);
      expect(short.verdict).toBe("OK");
      expect(short.notes).toContainEqual(later);
      expect(notes(log.files)).not.toContainEqual(later);
      expect(short.segments.files.map((f) => f.part)).toEqual(short.segments.files.map(() => true));
      expect(verifyWithCuts(undefined, log.files, pinned).segments.files.at(-1)?.part).toBe(
        undefined,
      );
    });

    test("a part's boundary forged on the live log fails at links", async () => {
      const log = logOf(backend.migrated());
      await fill(log, 3);
      log.seal({ limits: { events: 5 } });
      await fill(log, 2, 4);
      const walk = walkChain(log.db);
      const last = walk.cuts.at(-1) as ChainCut;
      const from = last.pos + 1;
      const base = {
        kind: "seal",
        n: last.record.n + 1,
        from,
        manifest: (last.record as SealBoundary).manifest,
        bodies: EMPTY_ROOT,
        prev: last.point,
      };
      for (const [name, over] of [
        ["a wrong root", { through: from + 1, leaves: leafHash("x"), events: 2 }],
        ["an end past the chain", { through: walk.size + 5, leaves: EMPTY_ROOT, events: 2 }],
        ["an end with no root", { through: from + 1, events: 2 }],
      ] as const) {
        const forged = chainCanonical({ ...base, seqs: { from: 0, through: 1 }, ...over });
        const size = walk.size;
        const head = log.db.prepare("SELECT size, hash, seq FROM chain_head WHERE id = 0").get();
        forgeAppend(log.db, "seal", null, forged, forged);
        expect(verifyChain(log.db).first_break?.check, name).toBe("links");
        log.db.prepare("DELETE FROM chain WHERE pos >= ?").run(size);
        log.db
          .prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0")
          .run(Number(head?.size), String(head?.hash), Number(head?.seq));
        expect(verifyChain(log.db).first_break, name).toBeNull();
      }
    });
  });

  test("a limit under its least is refused, and one over CUT_LIMITS is not taken", async () => {
    const log = logOf(backend.migrated());
    await fill(log, 1);
    expect(() => log.rollup({ limits: { events: 1 } })).toThrow(RangeError);
    expect(() => log.rollup({ limits: { chars: 0 } })).toThrow(RangeError);
    expect(log.rollup({ limits: { events: 10 * CUT_LIMITS.events } }).cuts).toHaveLength(1);
  });
});

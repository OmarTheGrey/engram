// The snapshot at open (card GV19; ADR 0072 decisions 5, 7 and 13; ADR 0073
// decision 21), on SQLite and embedded Postgres, under redaction and under
// shred. Over random operations with cuts (read-event rollups under either
// mode, content seals under shred), each cut saves the projection as a
// snapshot bound to its checkpoint, and:
//
// - the projection loaded from the latest snapshot and the events after it
//   equals rebuild() from every event and the projection appendEvent kept,
//   byte for byte: every items column and body, the grants, the counts, the
//   read counts, the head, the reach epoch and the text index's rows, and
//   the stored projection verifies against the events (postings included);
// - the load replays exactly the events after the snapshot (counted work,
//   never a clock), so opening is proportional to the tail;
// - each tampered snapshot (its bytes, its payload with or without its
//   digest, its root, its anchor, an event of its tail) is refused with the
//   check that refused it, and the rebuild falls back to the previous
//   snapshot or to a full replay, and still equals it: never a projection
//   the chain does not vouch for;
// - a projection lost from the tables is restored at open from the snapshot
//   and its tail; a log with no snapshot is left as it is, as today;
// - an offboarding that erases drops every snapshot (each holds the erased
//   items as the projection held them), and the next cut writes a new one.
//
// Guards require runs that loaded a snapshot with a tail, fell back to the
// previous one and to a full replay, detected every tamper, restored at open
// and offboarded, so the property cannot pass vacuously. ENGRAM_SNAPSHOT_RUNS
// sets the run count on SQLite (Postgres runs backend.runs of it). A failure
// prints the seed and the case.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { lastSeq, openProjection, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import {
  decodeSnapshot,
  encodeSnapshot,
  type SnapshotCheck,
  snapshotDigest,
  snapshotRows,
} from "../../src/log/snapshot.ts";
import { verifyChain } from "../../src/log/verify.ts";
import { clearTextIndex } from "../../src/plane/text-index.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { sideState } from "../helpers/projection.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_SNAPSHOT_RUNS ?? 16);
const LATER = "2026-10-26T12:00:00Z";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead", "team:core"],
  source: "user",
};
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", "role:lead", "team:core"],
  source: "user",
};
const SCOPES = ["person:dana", "role:lead", "team:core", "person:lee"] as const;
// Greek capitals among the words, so the final sigma's fold (card GV52, row 40) is met.
const POOL = ["alpha note", "beta note", "ΟΔΟΣ note", "Café plan"] as const;
const signer = fixedSigner();

const arbOp = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      lee: fc.boolean(),
      scope: fc.constantFrom(...SCOPES),
      content: fc.constantFrom(...POOL),
      grant: fc.boolean(),
      label: fc.boolean(),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("read" as const),
      lee: fc.boolean(),
      text: fc.option(fc.constantFrom("alpha", "note", "οδος"), { nil: undefined }),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant("byId" as const), lee: fc.boolean(), k: fc.nat() }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ op: fc.constant("grant" as const), lee: fc.boolean(), k: fc.nat() }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("retain" as const), lee: fc.boolean() }) },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant("rollup" as const), back: fc.nat({ max: 3 }) }),
  },
  { weight: 2, arbitrary: fc.record({ op: fc.constant("seal" as const) }) },
);

const arbCase = fc.record({
  ops: fc.array(arbOp, { minLength: 8, maxLength: 26 }),
  salt: fc.nat(),
  mode: fc.constantFrom("redact" as const, "shred" as const),
});
type Case = typeof arbCase extends fc.Arbitrary<infer T> ? T : never;

interface Seen {
  runs: number;
  loaded: number;
  tail: number;
  previous: number;
  full: number;
  opened: number;
  offboards: number;
  sealed: number;
  detected: Record<string, number>;
}

function policyOf(mode: Case["mode"]): Policy {
  return {
    ...testPolicy({
      retention: [
        { scope: "team", class: "semantic", ttl: null, budget: 2, eviction: "utility" },
        { scope: "role", class: "semantic", ttl: null, budget: 2, eviction: "recency" },
      ],
    }),
    ...(mode === "shred" ? { erasure: { mode: "shred" as const } } : {}),
  } as Policy;
}

const rows = (db: Db, sql: string) => JSON.stringify(db.prepare(sql).all());

/** Every table the projection keeps, as stored, numbers as numbers (sideState) and bodies as text. */
function stateOf(db: Db) {
  return JSON.stringify({
    side: sideState(db),
    bodies: rows(db, "SELECT id, body, store_adapter, store_key FROM items ORDER BY id"),
    text: rows(
      db,
      db.dialect === "sqlite"
        ? "SELECT n, item_id, scope, sealed FROM item_text_rows ORDER BY item_id"
        : "SELECT item_id, scope, sealed FROM item_text_rows ORDER BY item_id",
    ),
    postings:
      db.dialect === "postgres"
        ? rows(db, "SELECT posting, item_id FROM item_text ORDER BY posting, item_id")
        : null,
  });
}

/** The projection's tables emptied, as a log restored without them would be. */
function loseProjection(db: Db) {
  db.transaction(() => {
    db.exec("DELETE FROM items; DELETE FROM item_grants; DELETE FROM item_counts;");
    db.exec("DELETE FROM read_counts; DELETE FROM projection_head;");
    clearTextIndex(db);
  });
}

function side(db: Db, c: Case) {
  migrate(db);
  keepChain(db, seededKeeper(c.salt));
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: policyOf(c.mode),
    newId: () => id(800_000 + ++n),
    ...(c.mode === "shred" ? { keyProvider: fakeKeyProvider({ seed: `keys ${c.salt}` }) } : {}),
  };
  return { db, deps, plane: createPlane(deps) };
}

async function settled<T>(p: Promise<T>): Promise<T | { error: string }> {
  try {
    return await p;
  } catch (e) {
    return { error: `${(e as Error).name}: ${(e as Error).message}` };
  }
}

const cut = (db: Db, kind: "rollup" | "seal", policy: Policy, back = 0) => {
  const options = { at: AT, signer, verify: ed25519Check, write: () => undefined };
  if (kind === "seal") return sealSegment(db, { ...options, policy });
  const head = lastSeq(db);
  return rollupReads(db, { ...options, through: Math.max(head - back, 0) });
};

interface Tamper {
  name: string;
  check: SnapshotCheck;
  apply(db: Db, n: number): (() => void) | null;
}

/** Replaces the snapshot row's columns for `n`, returning what puts them back. */
function setRow(db: Db, n: number, set: Record<string, string>): () => void {
  const before = db.prepare("SELECT * FROM projection_snapshots WHERE n = ?").get(n) as Record<
    string,
    unknown
  >;
  const keys = Object.keys(set);
  db.prepare(
    `UPDATE projection_snapshots SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE n = ?`,
  ).run(...keys.map((k) => set[k] as string), n);
  return () =>
    db
      .prepare(
        `UPDATE projection_snapshots SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE n = ?`,
      )
      .run(...keys.map((k) => String(before[k])), n);
}

const TAMPERS: Tamper[] = [
  {
    name: "its bytes flipped",
    check: "file",
    apply(db, n) {
      const body = String(
        db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(n)?.body,
      );
      const at = Math.floor(body.length / 2);
      const flipped = `${body.slice(0, at)}${body[at] === "A" ? "B" : "A"}${body.slice(at + 1)}`;
      return setRow(db, n, { body: flipped });
    },
  },
  {
    name: "its payload edited",
    check: "digest",
    apply(db, n) {
      const row = db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(n);
      const payload = decodeSnapshot(String(row?.body));
      const first = payload.items[0];
      if (first === undefined) return null;
      first[1] = first[1] === "active" ? "retired" : "active";
      const e = encodeSnapshot(payload);
      return setRow(db, n, { body: e.body, sha256: e.sha256 });
    },
  },
  {
    name: "its payload and digest edited",
    check: "boundary",
    apply(db, n) {
      const row = db.prepare("SELECT body FROM projection_snapshots WHERE n = ?").get(n);
      const payload = decodeSnapshot(String(row?.body));
      const first = payload.items[0];
      if (first === undefined) return null;
      first[1] = first[1] === "active" ? "retired" : "active";
      const e = encodeSnapshot(payload);
      return setRow(db, n, { body: e.body, sha256: e.sha256, digest: snapshotDigest(payload) });
    },
  },
  {
    name: "its root moved",
    check: "checkpoint",
    apply: (db, n) => setRow(db, n, { root: "0".repeat(64) }),
  },
  {
    name: "its anchor moved",
    check: "anchor",
    apply: (db, n) => setRow(db, n, { head: "f".repeat(64) }),
  },
  {
    name: "an event of its tail edited",
    check: "tail",
    apply(db, n) {
      const seq = Number(
        db.prepare("SELECT seq FROM projection_snapshots WHERE n = ?").get(n)?.seq,
      );
      const last = lastSeq(db);
      if (last <= seq) return null;
      const body = String(db.prepare("SELECT body FROM events WHERE seq = ?").get(last)?.body);
      const parsed = JSON.parse(body) as { reason: string };
      db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
        JSON.stringify({ ...parsed, reason: `${parsed.reason} (edited)` }),
        last,
      );
      return () => db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(body, last);
    },
  },
];

async function run(db: Db, c: Case, seen: Seen) {
  const S = side(db, c);
  const policy = S.deps.policy;
  const written: MemoryItem[] = [];
  let next = 1;
  for (const op of c.ops) {
    const actor = "lee" in op && op.lee ? LEE : DANA;
    if (op.op === "write") {
      const scope =
        op.scope === "person:dana" && op.lee
          ? "person:lee"
          : op.scope === "person:lee" && !op.lee
            ? "person:dana"
            : op.scope;
      const peer = actor === DANA ? LEE.id : DANA.id;
      const it = item(next++, {
        scope,
        owner: actor.id,
        content: op.content,
        provenance: {
          kind: "user",
          ref: "doc/1",
          hash: `sha256:${"ab".repeat(32)}`,
          actor: actor.id,
        },
        ...(op.label ? { sensitivity: "private" } : {}),
        grants:
          op.grant && scope.startsWith("person:")
            ? [{ to: peer, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }]
            : [],
      } as Partial<MemoryItem>);
      const w = await S.plane.write(actor, it, AT);
      if (w.event.decision === "allow" && w.event.item) written.push(w.event.item);
    } else if (op.op === "read") {
      await settled(S.plane.read(actor, { at: AT, ...(op.text ? { text: op.text } : {}) }));
    } else if (op.op === "byId") {
      if (written.length === 0) continue;
      const target = (written[op.k % written.length] as MemoryItem).id;
      await settled(S.plane.readById(actor, target, { at: AT }));
    } else if (op.op === "grant") {
      if (written.length === 0) continue;
      const target = written[op.k % written.length] as MemoryItem;
      const peer = target.owner === DANA.id ? LEE.id : DANA.id;
      await settled(
        S.plane.changeGrants(
          target.owner === DANA.id ? DANA : LEE,
          target.id,
          {
            add: [{ to: peer, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }],
          },
          AT,
        ),
      );
    } else if (op.op === "retain") {
      for (const scope of ["team:core", "role:lead"])
        await settled(S.plane.retain(actor, scope, AT));
    } else if (op.op === "rollup") {
      const r = await settled(Promise.resolve().then(() => cut(db, "rollup", policy, op.back)));
      if ("error" in r)
        expect(r.error, "a rollup refused only for its range").toContain("CutRefused");
    } else {
      if (c.mode !== "shred") continue;
      const r = cut(db, "seal", policy);
      if (r.n !== null) {
        expect(r.snapshot, "a seal writes its snapshot").not.toBeNull();
        seen.sealed++;
      }
    }
  }

  // The incremental projection, a full replay and the load from the latest
  // snapshot agree byte for byte.
  const kept = stateOf(db);
  const full = rebuild(db, { snapshots: false });
  expect(full.from).toBe("events");
  expect(full.replayed).toBe(lastSeq(db) + 1);
  expect(stateOf(db), "a full replay equals the projection kept").toBe(kept);
  const snaps = snapshotRows(db);
  const loaded = rebuild(db);
  expect(stateOf(db), "snapshot plus tail equals a full replay").toBe(kept);
  expect(verifyProjection(db).verdict, "the loaded projection verifies").toBe("OK");
  const latest = snaps[0];
  if (latest === undefined) {
    expect(loaded.from).toBe("events");
    expect(loaded.snapshot).toBeNull();
  } else {
    expect(loaded.refused, JSON.stringify(loaded.refused)).toEqual([]);
    expect(loaded.from).toBe("snapshot");
    expect(loaded.snapshot?.n).toBe(latest.n);
    expect(loaded.replayed, "only the tail is replayed").toBe(lastSeq(db) - latest.seq);
    seen.loaded++;
    if (loaded.replayed > 0) seen.tail++;
    // Each tampered snapshot is refused, named, and the rebuild falls back.
    for (const t of TAMPERS) {
      const undo = t.apply(db, latest.n);
      if (undo === null) continue;
      const r = rebuild(db);
      const refusal = r.refused.find((x) => x.n === latest.n);
      expect(refusal?.check, `${t.name}: ${JSON.stringify(r.refused)}`).toBe(t.check);
      expect(r.snapshot?.n ?? null, t.name).not.toBe(latest.n);
      expect(stateOf(db), `${t.name}: the fallback equals a full replay`).toBe(kept);
      if (r.from === "snapshot") seen.previous++;
      else seen.full++;
      seen.detected[t.name] = (seen.detected[t.name] ?? 0) + 1;
      undo();
    }
    expect(rebuild(db).snapshot?.n, "put back, the latest loads again").toBe(latest.n);
  }

  // A projection lost from the tables comes back at open from the snapshot.
  loseProjection(db);
  const opened = openProjection(db);
  if (latest === undefined) {
    expect(opened, "a log with no snapshot is left as it is").toBeNull();
    expect(Number(db.prepare("SELECT count(*) AS n FROM items").get()?.n)).toBe(0);
    rebuild(db);
  } else {
    expect(opened?.from).toBe("snapshot");
    seen.opened++;
  }
  expect(stateOf(db), "after the open").toBe(kept);
  expect(openProjection(db), "a projection that agrees is left as it is").toBeNull();

  // An offboarding that erases drops every snapshot; the next cut writes one.
  const leave = { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] };
  const off = await offboard(S.deps, DANA, leave, LATER);
  if (off.decision === "allow" && off.erased.items.length > 0) {
    expect(snapshotRows(db), "an erasure drops every snapshot").toEqual([]);
    seen.offboards++;
    await S.plane.read(LEE, { at: LATER });
    const r = cut(db, "rollup", policy);
    if (r.n !== null) expect(snapshotRows(db).length).toBe(1);
  }
  const after = stateOf(db);
  rebuild(db);
  expect(stateOf(db), "after the offboarding").toBe(after);
  const v = verifyChain(db, { verify: ed25519Check, pin: signer.publicKey });
  expect(v.first_break, JSON.stringify(v.first_break)).toBeNull();
  seen.runs++;
}

forEachBackend((backend) => {
  describe("the snapshot at open", () => {
    test("snapshot plus tail equals a full replay; tampers are refused and fall back; open restores; erasure drops", async () => {
      const seen: Seen = {
        runs: 0,
        loaded: 0,
        tail: 0,
        previous: 0,
        full: 0,
        opened: 0,
        offboards: 0,
        sealed: 0,
        detected: {},
      };
      const seed = seedFor(`snapshot ${backend.name}`);
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const db = backend.open();
          try {
            await run(db, c, seen);
          } finally {
            db.close();
          }
        }),
        { seed, numRuns: backend.runs(RUNS), endOnFailure: true },
      );
      const said = JSON.stringify(seen);
      process.stdout.write(`GV19 ${backend.name} seen ${said}\n`);
      expect(seen.runs, said).toBeGreaterThan(0);
      expect(seen.loaded, said).toBeGreaterThan(0);
      expect(seen.tail, said).toBeGreaterThan(0);
      expect(seen.previous, said).toBeGreaterThan(0);
      expect(seen.full, said).toBeGreaterThan(0);
      expect(seen.opened, said).toBeGreaterThan(0);
      expect(seen.offboards, said).toBeGreaterThan(0);
      expect(seen.sealed, said).toBeGreaterThan(0);
      for (const t of TAMPERS)
        expect(seen.detected[t.name] ?? 0, `${t.name}: ${said}`).toBeGreaterThan(0);
    }, 600_000);
  });
});

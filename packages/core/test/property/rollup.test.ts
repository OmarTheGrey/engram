// The read-event rollup (card GV18, ADR 0038's amendment of 2026-12-23), on
// SQLite and embedded Postgres, under redaction and under shred. Two logs run
// the same random operations (writes by Dana and Lee into their person
// scopes, a shared role and a team, some granting the other; reads, by-id
// reads, retention sweeps, lints), one with rollups at random points: every
// read, by-id read and retention decision is byte for byte the same in both;
// the read counts and the projection (card GV3) agree, and the projection
// verifies against the events; an explanation of a read in a live range is
// the same; the chain of the cut log verifies end to end (OK under a signed
// checkpoint kept outside and the pinned key); an offboarding after the
// rollups redacts exactly what it redacts in the log never cut, and the cut
// log still verifies; every rollup file verifies alone and against the log;
// and each tampering of a rollup file is detected and named.
//
// Card GV68: some rollups are bounded to a few read events a file, so a run
// makes several, each held to the same checks.
//
// Guards require runs that rolled up reads, kept an ask or a granted read
// live, and detected every tamper, so the property cannot pass vacuously.
// ENGRAM_ROLLUP_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints the seed and the case.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { keepChain, stubMark } from "../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  encodeCutFile,
  type RollupFile,
  verifyCutFiles,
  verifyWithCuts,
} from "../../src/log/cut.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { CUT_RULES, CutRefused, rolledUpRead, rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { verifyChain, walkChain, writeCheckpoint } from "../../src/log/verify.ts";
import { isExportEvent } from "../../src/plane/export.ts";
import { sourceLineage } from "../../src/plane/knowledge.ts";
import { readAskedOf, readByIdTarget, readValidAt } from "../../src/plane/read-reason.ts";
import { SCOPE_LIST_PREFIX } from "../../src/plane/scopes.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import { clauseIn } from "../../src/policy/person-acts.ts";
import { subjectAccessOf } from "../../src/portable.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_ROLLUP_RUNS ?? 20);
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
const POOL = ["alpha note", "beta note", "gamma note", "delta note"] as const;
const signer = fixedSigner();
const other = fixedSigner("another operator");

const arbOp = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      lee: fc.boolean(),
      scope: fc.constantFrom(...SCOPES),
      content: fc.constantFrom(...POOL),
      grant: fc.boolean(),
      // A validity window that closed before AT (the review's probe): a read
      // judged at PAST returns it, one at AT does not.
      window: fc.boolean(),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("read" as const),
      lee: fc.boolean(),
      text: fc.option(fc.constantFrom("alpha", "beta", "note"), { nil: undefined }),
      past: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant("byId" as const), lee: fc.boolean(), k: fc.nat() }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("retain" as const), lee: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("lint" as const), lee: fc.boolean() }) },
  // An export and a scope listing are read events too (cards E9.8, E8.14).
  { weight: 1, arbitrary: fc.record({ op: fc.constant("export" as const), lee: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("scopes" as const), lee: fc.boolean() }) },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("rollup" as const),
      back: fc.nat({ max: 3 }),
      // Card GV68: a bound on a file's read events, and reads just before the
      // cut, so some ranges take several files.
      events: fc.option(fc.integer({ min: 2, max: 3 }), { nil: undefined }),
      reads: fc.nat({ max: 5 }),
    }),
  },
);

const arbCase = fc.record({
  ops: fc.array(arbOp, { minLength: 6, maxLength: 24 }),
  salt: fc.nat(),
  mode: fc.constantFrom("redact" as const, "shred" as const),
});
type Case = typeof arbCase extends fc.Arbitrary<infer T> ? T : never;

interface Seen {
  runs: number;
  rolled: number;
  /** Runs of more than one file (card GV68). */
  parts: number;
  keptGranted: number;
  /** Reads kept live for what their reason names (a validity time, a by-id target, an export, a listing). */
  keptNamed: number;
  /** Reads judged at PAST that returned an item outside its window at AT. */
  pastReturned: number;
  detected: Record<string, number>;
}

const PAST = "2026-03-01T00:00:00Z";
const DECLARED = [DANA, LEE];

/** What the log's readers derive from each event's reason, by seq (the review's probe). */
const factsOf = (db: Db) =>
  allEvents(db).map((e) => ({
    seq: e.seq,
    valid_at: readValidAt(e),
    by_id: readByIdTarget(e),
    asked_of: readAskedOf(e),
    export: isExportEvent(e),
    scope_list: e.op === "read" && e.reason.startsWith(SCOPE_LIST_PREFIX),
    clause: clauseIn(e.reason) !== null,
  }));

function policyOf(mode: Case["mode"]): Policy {
  return {
    ...testPolicy({
      lints: { enabled: ["duplicate", "orphan"], thresholds: {} },
      retention: [
        { scope: "team", class: "semantic", ttl: null, budget: 2, eviction: "utility" },
        { scope: "role", class: "semantic", ttl: null, budget: 2, eviction: "recency" },
      ],
    }),
    ...(mode === "shred" ? { erasure: { mode: "shred" as const } } : {}),
  } as Policy;
}

/** One log of the pair: migrated, chained, a plane over it. */
function side(db: Db, c: Case) {
  migrate(db);
  keepChain(db, seededKeeper(c.salt));
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: policyOf(c.mode),
    newId: () => id(700_000 + ++n),
    ...(c.mode === "shred" ? { keyProvider: fakeKeyProvider({ seed: `keys ${c.salt}` }) } : {}),
  };
  return { db, deps, plane: createPlane(deps) };
}

const same = (a: unknown, b: unknown, what: string) =>
  expect(JSON.stringify(a), what).toBe(JSON.stringify(b));

const rows = (db: Db, sql: string) => JSON.stringify(db.prepare(sql).all());

async function settled<T>(p: Promise<T>): Promise<T | { error: string }> {
  try {
    return await p;
  } catch (e) {
    return { error: `${(e as Error).name}: ${(e as Error).message}` };
  }
}

async function runPair(dbA: Db, dbB: Db, c: Case, seen: Seen) {
  const A = side(dbA, c);
  const B = side(dbB, c);
  const files: CutFile[] = [];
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
        ...(op.window
          ? { valid_from: "2026-01-01T00:00:00Z", valid_to: "2026-06-01T00:00:00Z" }
          : {}),
        grants:
          op.grant && scope.startsWith("person:")
            ? [{ to: peer, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }]
            : [],
      } as Partial<MemoryItem>);
      const a = await A.plane.write(actor, it, AT);
      const b = await B.plane.write(actor, it, AT);
      same(a, b, "write");
      if (a.event.decision === "allow" && a.event.item) written.push(a.event.item);
    } else if (op.op === "read") {
      const q = {
        at: AT,
        ...(op.text === undefined ? {} : { text: op.text }),
        ...(op.past ? { valid_at: PAST } : {}),
      };
      const a = await settled(A.plane.read(actor, q));
      same(a, await settled(B.plane.read(actor, q)), "read");
      if (op.past && "items" in a && a.items.some((i) => i.valid_to !== null && i.valid_to < AT))
        seen.pastReturned++;
    } else if (op.op === "export") {
      same(
        await settled(A.plane.export(actor, AT)),
        await settled(B.plane.export(actor, AT)),
        "export",
      );
    } else if (op.op === "scopes") {
      same(
        await settled(A.plane.listScopes(actor, AT)),
        await settled(B.plane.listScopes(actor, AT)),
        "scope listing",
      );
    } else if (op.op === "byId") {
      if (written.length === 0) continue;
      const target = (written[op.k % written.length] as MemoryItem).id;
      same(
        await settled(A.plane.readById(actor, target, { at: AT })),
        await settled(B.plane.readById(actor, target, { at: AT })),
        "read by id",
      );
    } else if (op.op === "retain") {
      for (const scope of ["team:core", "role:lead"])
        same(
          await settled(A.plane.retain(actor, scope, AT)),
          await settled(B.plane.retain(actor, scope, AT)),
          "retention",
        );
    } else if (op.op === "lint") {
      same(
        await settled(A.plane.lint(actor, AT, "team:core")),
        await settled(B.plane.lint(actor, AT, "team:core")),
        "lint",
      );
    } else {
      for (let i = 0; i < op.reads; i++)
        same(
          await settled(A.plane.read(DANA, { at: AT, text: "alpha" })),
          await settled(B.plane.read(DANA, { at: AT, text: "alpha" })),
          "a read before the cut",
        );
      // A rollup, of the range to the head or a few seqs short of it.
      const head = Number(dbA.prepare("SELECT max(seq) AS s FROM events").get()?.s ?? -1);
      const r = await settled(
        Promise.resolve().then(() =>
          rollupReads(dbA, {
            at: AT,
            signer,
            verify: ed25519Check,
            through: Math.max(head - op.back, 0),
            ...(op.events === undefined ? {} : { limits: { events: op.events } }),
            write: (name, bytes) => files.push({ name, bytes }),
          }),
        ),
      );
      if ("error" in r) {
        expect(r.error, "a rollup refused only for its range").toContain("CutRefused");
        continue;
      }
      seen.keptGranted += r.kept.granted;
      seen.keptNamed += r.kept.named;
      if (r.n !== null) seen.rolled += r.events;
      if (r.cuts.length > 1) seen.parts++;
    }
    // After every operation: the counters and the projection agree.
    for (const t of [
      "SELECT item_id, n FROM read_counts ORDER BY item_id",
      "SELECT scope, class, status, sensitivity, category, n FROM item_counts ORDER BY scope, class, status, sensitivity, category",
      "SELECT id, status, seq FROM items ORDER BY id",
    ])
      expect(rows(dbA, t), t).toBe(rows(dbB, t));
  }
  expect(verifyProjection(dbA).verdict, "the projection of the cut log verifies").toBe("OK");

  // What the log's readers derive from read events' reasons is the same
  // (GV18's review, finding 1): each event's facts, the dogfood report, the
  // Knowledge lineage with its by-id marks, and the subject access report,
  // whose own events elsewhere leave exports out.
  same(factsOf(dbA), factsOf(dbB), "the facts each event's reason gives");
  const policy = A.deps.policy;
  const dog = (db: Db) => dogfoodReport(allEvents(db), policy, DECLARED);
  same(dog(dbA).report, dog(dbB).report, "the dogfood report");
  same(dog(dbA).violations, dog(dbB).violations, "the dogfood violations");
  for (const reader of DECLARED) {
    same(
      sourceLineage({ db: dbA, policy }, reader, "doc/1", AT),
      sourceLineage({ db: dbB, policy }, reader, "doc/1", AT),
      `the Knowledge lineage as ${reader.id} is shown it`,
    );
    const rows = (await B.plane.export(reader, AT)).rows;
    await A.plane.export(reader, AT);
    same(
      subjectAccessOf(dbA, policy, reader, rows, AT),
      subjectAccessOf(dbB, policy, reader, rows, AT),
      `the subject access report of ${reader.id}`,
    );
  }

  // Explanations of reads in a live range are the same; a rolled-up read's are in its file.
  const fileOf = new Map(
    files.flatMap((f) =>
      (JSON.parse(decompressCut(f.bytes).text) as RollupFile).events.map((e) => [e.seq, f.name]),
    ),
  );
  const inFiles = new Set(fileOf.keys());
  // A rolled-up read names the file that holds it (GV18's review); no other read does.
  for (const e of allEvents(dbA))
    expect(rolledUpRead(dbA, e)?.file ?? null, `where read ${e.seq} went`).toBe(
      fileOf.get(e.seq) ?? null,
    );
  const stubs = allEvents(dbA).filter((e) => stubMark(e) !== null);
  expect(stubs.map((e) => e.seq).sort((x, y) => x - y)).toEqual([...inFiles].sort((x, y) => x - y));
  for (const e of allEvents(dbB).filter((x) => x.op === "read")) {
    const reader = e.actor === LEE.id ? LEE : DANA;
    const b = await settled(B.plane.explain(reader, e.id));
    const a = await settled(A.plane.explain(reader, e.id));
    if (inFiles.has(e.seq)) expect(a, "a rolled-up read's rows left the log").toEqual([]);
    else same(a, b, `explain of read ${e.seq} in a live range`);
  }

  // The chain of the cut log verifies end to end, and every file with it.
  const clean = verifyChain(dbA, { verify: ed25519Check, pin: signer.publicKey });
  expect(clean.first_break, JSON.stringify(clean.first_break)).toBeNull();
  const checked = verifyCutFiles(files, {
    verify: ed25519Check,
    pin: signer.publicKey,
    walk: walkChain(dbA),
  });
  expect(checked.ok, JSON.stringify(checked.first_break)).toBe(true);
  expect(checked.files.every((f) => f.signed)).toBe(true);

  // A content seal is refused under redaction with its rule.
  if (c.mode === "redact") {
    let refused: unknown;
    try {
      sealSegment(dbA, { at: AT, signer, policy: A.deps.policy, write: () => undefined });
    } catch (e) {
      refused = e;
    }
    expect(refused).toBeInstanceOf(CutRefused);
    expect((refused as CutRefused).rule).toBe(CUT_RULES.redaction);
  }

  // Each tamper of the last rollup file is detected and named.
  const last = files.at(-1);
  if (last !== undefined) tampers(last, dbA, seen);

  // An offboarding after the rollups redacts what it redacts in the log never cut.
  const leave = { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] };
  const ra = await offboard(A.deps, DANA, leave, LATER);
  const rb = await offboard(B.deps, DANA, leave, LATER);
  same(
    [ra.decision, ra.erased.items, ra.erased.events_redacted],
    [rb.decision, rb.erased.items, rb.erased.events_redacted],
    "offboarding",
  );
  const bodies = (db: Db) =>
    allEvents(db)
      .filter((e) => stubMark(e) === null && e.op !== "read")
      .map((e) => JSON.stringify(e));
  expect(bodies(dbA)).toEqual(bodies(dbB));
  const after = verifyChain(dbA);
  expect(after.first_break, JSON.stringify(after.first_break)).toBeNull();
  const held = writeCheckpoint(dbA, LATER, signer, { verify: ed25519Check, pin: signer.publicKey });
  const ok = verifyWithCuts(dbA, files, {
    verify: ed25519Check,
    pin: signer.publicKey,
    held: [held],
  });
  expect(ok.verdict, JSON.stringify(ok.checks)).toBe("OK");
  seen.runs++;
}

type Doc = RollupFile;

/** Each tamper of a rollup file, as a function of its document or bytes; null: no candidate. */
function tampers(file: CutFile, db: Db, seen: Seen) {
  const doc = JSON.parse(decompressCut(file.bytes).text) as Doc;
  const edit = (f: (d: Doc) => boolean): Uint8Array | null => {
    const d = JSON.parse(JSON.stringify(doc)) as Doc;
    return f(d) ? encodeCutFile(d).bytes : null;
  };
  const resign = (d: Doc) => {
    d.checkpoint = {
      note: d.checkpoint.note,
      key: other.publicKey,
      signature: other.sign(Buffer.from(d.checkpoint.note, "utf8")),
    };
    return true;
  };
  const cases: [string, string[], Uint8Array | null][] = [
    [
      "an event edited",
      ["events"],
      edit((d) => {
        const e = d.events[0];
        if (!e) return false;
        e.body = JSON.stringify({ ...JSON.parse(e.body), reason: "returned nothing" });
        return true;
      }),
    ],
    ["an event deleted", ["events"], edit((d) => d.events.splice(0, 1).length > 0)],
    [
      "events reordered",
      ["events"],
      edit((d) => {
        if (d.events.length < 2) return false;
        d.events.reverse();
        return true;
      }),
    ],
    [
      "an event added",
      ["events"],
      edit((d) => {
        const e = d.events[0];
        if (!e) return false;
        d.events.push(e);
        return true;
      }),
    ],
    [
      "an explanation edited",
      ["explanations"],
      edit((d) => {
        const x = d.explanations[0];
        if (!x) return false;
        x.body = x.body.replace(/"rank":\d+/, '"rank":99');
        return x.body !== doc.explanations[0]?.body;
      }),
    ],
    [
      "an explanation deleted",
      ["explanations"],
      edit((d) => d.explanations.splice(0, 1).length > 0),
    ],
    [
      "the boundary edited",
      ["boundary", "checkpoint"],
      edit((d) => {
        d.boundary = d.boundary.replace(/"events":(\d+)/, (_m, k) => `"events":${Number(k) + 1}`);
        return true;
      }),
    ],
    ["re-signed under another key", ["signature"], edit(resign)],
    ["truncated", ["file"], file.bytes.slice(0, Math.floor(file.bytes.length / 2))],
    [
      "a byte flipped",
      ["file", "format", "events", "checkpoint", "boundary", "explanations"],
      (() => {
        const b = Uint8Array.from(file.bytes);
        const at = Math.floor(b.length / 2);
        b[at] = (b[at] as number) ^ 0x40;
        return b;
      })(),
    ],
  ];
  const walk = walkChain(db);
  for (const [name, checks, bytes] of cases) {
    if (bytes === null) continue;
    const r = verifyCutFiles([{ name: file.name, bytes }], {
      verify: ed25519Check,
      pin: signer.publicKey,
      walk,
    });
    expect(r.ok, name).toBe(false);
    expect(r.first_break?.file, name).toBe(file.name);
    expect(checks, `${name}: ${JSON.stringify(r.first_break)}`).toContain(r.first_break?.check);
    seen.detected[name] = (seen.detected[name] ?? 0) + 1;
  }
}

forEachBackend((backend) => {
  describe("the read-event rollup", () => {
    test("reads, by-id reads, explains and retention are unchanged by rollups; the chain and every file verify; tampers are named", async () => {
      const seen: Seen = {
        runs: 0,
        rolled: 0,
        parts: 0,
        keptGranted: 0,
        keptNamed: 0,
        pastReturned: 0,
        detected: {},
      };
      const seed = seedFor(`rollup ${backend.name}`);
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const a = backend.migrated();
          const b = backend.migrated();
          try {
            await runPair(a, b, c, seen);
          } finally {
            a.close();
            b.close();
          }
        }),
        { seed, numRuns: backend.runs(RUNS), endOnFailure: true },
      );
      expect(seen.runs).toBeGreaterThan(0);
      expect(seen.rolled, "some runs rolled reads up").toBeGreaterThan(0);
      expect(seen.parts, "some runs rolled up into several files").toBeGreaterThan(0);
      expect(seen.keptGranted, "some runs kept a granted read live").toBeGreaterThan(0);
      expect(
        seen.keptNamed,
        "some runs kept a read live for what its reason names",
      ).toBeGreaterThan(0);
      expect(
        seen.pastReturned,
        "some reads judged at another time returned a closed item",
      ).toBeGreaterThan(0);
      for (const name of [
        "an event edited",
        "an event deleted",
        "an event added",
        "the boundary edited",
        "re-signed under another key",
        "truncated",
        "a byte flipped",
      ])
        expect(seen.detected[name] ?? 0, name).toBeGreaterThan(0);
    }, 600_000);
  });
});

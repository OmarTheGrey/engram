// Content segments (card GV18, ADR 0038's amendment of 2026-12-23), on
// SQLite and embedded Postgres, under erasure.mode shred. Over random
// operations (writes by Dana and Lee into their person scopes, a shared role
// and a team; reads; lints; read-event rollups) with seals at random points:
// every segment verifies alone and against the log, the segments given in
// order verify as a sequence, the chain of cut checkpoints verifies, and each
// tampering is detected and named: an event edited, deleted, reordered or
// added; a segment dropped, swapped, truncated or replaced by an earlier one;
// a checkpoint re-signed under another key; a manifest edited. The parts an
// erasure would rewrite are sealed in the file (provenance) or in the log
// (content), and after the person's offboarding shreds the key no copy in a
// segment opens. A segment's compressed bytes are deterministic for its
// events: two logs that ran the same operations seal byte-identical files.
//
// Guards require runs with two segments or more and every tamper detected.
// ENGRAM_SEGMENT_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints the seed and the case.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { isSealed, openField } from "../../src/crypto/sealed.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { keepChain } from "../../src/log/chain.ts";
import {
  type CutFile,
  decompressCut,
  encodeCutFile,
  PART_FILE_VERSION,
  type SegmentFile,
  verifyCutFiles,
  verifyWithCuts,
} from "../../src/log/cut.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { SEALED_LABEL, sealSegment, segmentAad } from "../../src/log/segment.ts";
import { walkChain, writeCheckpoint } from "../../src/log/verify.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryEvent, Policy } from "../../src/schema.ts";
import { forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_SEGMENT_RUNS ?? 15);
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
const signer = fixedSigner();
const other = fixedSigner("another operator");

const arbOp = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      lee: fc.boolean(),
      scope: fc.constantFrom(...SCOPES),
      content: fc.constantFrom("alpha note", "beta note", "gamma note"),
      entry: fc.boolean(),
      // Card GV52: a label (card GV9) on some writes, every level, categories of two lengths.
      sensitivity: fc.option(fc.constantFrom("public", "normal", "private", "sensitive"), {
        nil: undefined,
      }),
      category: fc.option(fc.constantFrom("pay", "healthcare"), { nil: undefined }),
    }),
  },
  { weight: 2, arbitrary: fc.record({ op: fc.constant("read" as const), lee: fc.boolean() }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("lint" as const), lee: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ op: "rollup" as const }) },
  // Card GV68: some seals are bounded to a few entries a file, so they are made in parts.
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("seal" as const),
      events: fc.option(fc.integer({ min: 2, max: 4 }), { nil: undefined }),
    }),
  },
);
type Op = typeof arbOp extends fc.Arbitrary<infer T> ? T : never;

const arbCase = fc.record({
  ops: fc.array(arbOp, { minLength: 6, maxLength: 20 }),
  salt: fc.nat(),
});
type Case = typeof arbCase extends fc.Arbitrary<infer T> ? T : never;

const shred = (): Policy =>
  ({
    ...testPolicy({ lints: { enabled: ["duplicate", "orphan"], thresholds: {} } }),
    erasure: { mode: "shred" },
  }) as Policy;

interface Seen {
  runs: number;
  multi: number;
  /** Segments that are a part others follow (card GV68). */
  parts: number;
  sealedParts: number;
  detected: Record<string, number>;
}

/** Runs `ops` on a fresh shred log; returns its files and plane. */
async function play(db: Db, c: Case, ops: readonly Op[] = c.ops) {
  migrate(db);
  keepChain(db, seededKeeper(c.salt));
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: shred(),
    newId: () => id(600_000 + ++n),
    keyProvider: fakeKeyProvider({ seed: `keys ${c.salt}` }),
  };
  const plane = createPlane(deps);
  const files: CutFile[] = [];
  const write = (name: string, bytes: Uint8Array) => files.push({ name, bytes });
  let next = 1;
  for (const op of ops) {
    if (op.op === "write") {
      const actor = op.lee ? LEE : DANA;
      const scope =
        op.scope === "person:dana" && op.lee
          ? "person:lee"
          : op.scope === "person:lee" && !op.lee
            ? "person:dana"
            : op.scope;
      await plane.write(
        actor,
        item(next++, {
          scope,
          owner: actor.id,
          content: op.content,
          ...(op.sensitivity === undefined && op.category === undefined
            ? {}
            : {
                schema_version: 2,
                ...(op.sensitivity === undefined ? {} : { sensitivity: op.sensitivity }),
                ...(op.category === undefined ? {} : { category: op.category }),
              }),
          provenance: {
            kind: "user",
            ref: `doc/${next}`,
            hash: `sha256:${"ab".repeat(32)}`,
            actor: actor.id,
            ...(op.entry ? { session_entry_id: `entry-${next}` } : {}),
          },
        }),
        AT,
      );
    } else if (op.op === "read") await plane.read(op.lee ? LEE : DANA, { at: AT });
    else if (op.op === "lint") await plane.lint(op.lee ? LEE : DANA, AT, "team:core");
    else if (op.op === "rollup") {
      const head = Number(db.prepare("SELECT max(seq) AS s FROM events").get()?.s ?? -1);
      if (head >= 0) rollupReads(db, { at: AT, signer, verify: ed25519Check, write });
    } else
      sealSegment(db, {
        at: AT,
        signer,
        verify: ed25519Check,
        policy: deps.policy,
        write,
        ...(op.events === undefined ? {} : { limits: { events: op.events } }),
      });
  }
  return { deps, plane, files };
}

const segmentsOf = (files: readonly CutFile[]) => files.filter((f) => f.name.includes("-segment-"));

async function run(db: Db, twin: Db, c: Case, seen: Seen) {
  const { deps, files } = await play(db, c);
  // A last seal, so every run has one.
  sealSegment(db, {
    at: AT,
    signer,
    verify: ed25519Check,
    policy: deps.policy,
    write: (name, bytes) => files.push({ name, bytes }),
  });
  const segments = segmentsOf(files);
  expect(segments.length).toBeGreaterThan(0);
  if (segments.length >= 2) seen.multi++;
  const opts = { verify: ed25519Check, pin: signer.publicKey };
  const walk = walkChain(db);
  const all = verifyCutFiles(files, { ...opts, walk });
  expect(all.ok, JSON.stringify(all.first_break)).toBe(true);
  expect(verifyCutFiles(segments, opts).ok, "the segments verify alone, in order").toBe(true);
  for (const s of segments) expect(verifyCutFiles([s], opts).ok, s.name).toBe(true);
  const held = writeCheckpoint(db, AT, signer, opts);
  const ok = verifyWithCuts(db, files, { ...opts, held: [held] });
  expect(ok.verdict, JSON.stringify(ok.checks)).toBe("OK");

  // What an erasure rewrites is sealed in every segment: content in the log, provenance in the file.
  const docs = segments.map((s) => JSON.parse(decompressCut(s.bytes).text) as SegmentFile);
  seen.parts += docs.filter((d) => d.version === PART_FILE_VERSION).length;
  const sealedRefs: { scope: string; event: string; part: string; text: string }[] = [];
  for (const d of docs)
    for (const e of d.entries) {
      if (e.kind !== "event" || e.body === undefined) continue;
      const body = JSON.parse(e.body) as MemoryEvent;
      const it = body.item as
        | (Record<string, unknown> & { scope: string; provenance: Record<string, unknown> })
        | undefined;
      if (it === undefined || !it.scope.startsWith("person:") || it.content === "[erased]")
        continue;
      expect(isSealed(it.content), `event ${e.seq}'s content is sealed`).toBe(true);
      // Card GV52: the label is never in plain in a file; one envelope, when held.
      expect(it.sensitivity, `event ${e.seq}'s level is not in plain`).toBeUndefined();
      expect(it.category, `event ${e.seq}'s category is not in plain`).toBeUndefined();
      if (it[SEALED_LABEL] !== undefined) {
        expect(isSealed(it[SEALED_LABEL]), `event ${e.seq}'s label`).toBe(true);
        sealedRefs.push({
          scope: it.scope,
          event: String(body.id),
          part: "label",
          text: it[SEALED_LABEL] as string,
        });
      }
      for (const part of ["ref", "hash"]) {
        expect(isSealed(it.provenance[part]), `event ${e.seq}'s provenance.${part}`).toBe(true);
        sealedRefs.push({
          scope: it.scope,
          event: String(body.id),
          part: `provenance.${part}`,
          text: it.provenance[part] as string,
        });
      }
    }
  seen.sealedParts += sealedRefs.length;
  for (const r of sealedRefs)
    expect(openField(db, r.scope, r.text, segmentAad(r.scope, r.event, r.part))).not.toBeNull();

  // Determinism: the same operations sealed in another log give the same bytes.
  const again = await play(twin, c);
  sealSegment(twin, {
    at: AT,
    signer,
    verify: ed25519Check,
    policy: again.deps.policy,
    write: (name, bytes) => again.files.push({ name, bytes }),
  });
  const twinSegments = segmentsOf(again.files);
  expect(twinSegments.map((s) => Buffer.from(s.bytes).toString("hex"))).toEqual(
    segments.map((s) => Buffer.from(s.bytes).toString("hex")),
  );

  tampers(segments, docs, walk, seen);
  // The same of the last part others follow (card GV68), its boundary beside its entries.
  const part = docs.findLastIndex((d) => d.version === PART_FILE_VERSION);
  if (part >= 0)
    tampers(segments.slice(0, part + 1), docs.slice(0, part + 1), walk, seen, "a part: ");

  // After Dana's offboarding shreds her key, no sealed copy of hers in a segment opens.
  await offboard(
    deps,
    DANA,
    { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] },
    LATER,
  );
  for (const r of sealedRefs.filter((x) => x.scope === DANA.id))
    expect(openField(db, r.scope, r.text, segmentAad(r.scope, r.event, r.part))).toBeNull();
  const after = verifyWithCuts(db, files, opts);
  expect(after.first_break, JSON.stringify(after.first_break)).toBeNull();
  seen.runs++;
}

function tampers(
  segments: CutFile[],
  docs: SegmentFile[],
  walk: ReturnType<typeof walkChain>,
  seen: Seen,
  of = "",
) {
  const opts = { verify: ed25519Check, pin: signer.publicKey, walk };
  const last = segments.length - 1;
  const doc = docs[last] as SegmentFile;
  const name = (segments[last] as CutFile).name;
  const edited = (f: (d: SegmentFile) => boolean): CutFile | null => {
    const d = JSON.parse(JSON.stringify(doc)) as SegmentFile;
    return f(d) ? { name, bytes: encodeCutFile(d).bytes } : null;
  };
  const eventAt = (d: SegmentFile) => d.entries.findIndex((e) => e.kind === "event");
  const replaced = (file: CutFile | null): CutFile[] | null =>
    file === null ? null : [...segments.slice(0, last), file];
  const cases: [string, string[], CutFile[] | null][] = [
    [
      "an event edited",
      ["entries", "checkpoint"],
      replaced(
        edited((d) => {
          const e = d.entries[eventAt(d)];
          if (!e?.body) return false;
          e.body = JSON.stringify({ ...JSON.parse(e.body), actor: "person:mallory" });
          return true;
        }),
      ),
    ],
    [
      "a sealed part edited",
      ["entries"],
      replaced(
        edited((d) => {
          const e = d.entries.find((x) => (x.sealed ?? []).length > 0);
          if (!e?.body) return false;
          const body = JSON.parse(e.body);
          body.item.provenance.ref = `${body.item.provenance.ref as string}Q`;
          e.body = JSON.stringify(body);
          return true;
        }),
      ),
    ],
    [
      "an event deleted",
      ["entries"],
      replaced(edited((d) => eventAt(d) >= 0 && d.entries.splice(eventAt(d), 1).length > 0)),
    ],
    [
      "entries reordered",
      ["entries"],
      replaced(
        edited((d) => {
          if (d.entries.length < 3) return false;
          const [a, b] = [d.entries[0], d.entries[1]] as [never, never];
          d.entries[0] = b;
          d.entries[1] = a;
          return true;
        }),
      ),
    ],
    [
      "an event added",
      ["entries"],
      replaced(
        edited((d) => {
          const e = d.entries[eventAt(d)];
          if (!e) return false;
          d.entries.splice(eventAt(d), 0, { ...e });
          return true;
        }),
      ),
    ],
    [
      "an attestation row added",
      ["attestations"],
      replaced(
        edited((d) => {
          const e = d.entries[eventAt(d)];
          if (!e || e.seq === null) return false;
          const body = JSON.parse(e.body as string) as MemoryEvent;
          d.attestations.push({
            seq: e.seq,
            event_id: body.id,
            surface: "http",
            method: "api_key",
            actor: body.actor,
            issuer: null,
            subject: "forged",
          });
          return true;
        }),
      ),
    ],
    [
      "a manifest edited",
      ["manifest"],
      replaced(
        edited((d) => {
          const m = d.manifest[0];
          if (!m) return false;
          m.root = m.root.replace(/^./, (ch) => (ch === "0" ? "1" : "0"));
          return true;
        }),
      ),
    ],
    [
      "re-signed under another key",
      ["signature"],
      replaced(
        edited((d) => {
          d.checkpoint = {
            note: d.checkpoint.note,
            key: other.publicKey,
            signature: other.sign(Buffer.from(d.checkpoint.note, "utf8")),
          };
          return true;
        }),
      ),
    ],
    [
      "truncated",
      ["file"],
      replaced({ name, bytes: (segments[last] as CutFile).bytes.slice(0, -9) }),
    ],
    [
      "a segment dropped",
      ["sequence"],
      segments.length >= 3 ? ([segments[0], segments[2]] as CutFile[]) : null,
    ],
    [
      "segments swapped",
      ["sequence"],
      segments.length >= 2 ? ([segments[1], segments[0]] as CutFile[]) : null,
    ],
    [
      "replaced by an earlier one",
      ["sequence", "log"],
      segments.length >= 2
        ? [...segments.slice(0, last), { name, bytes: (segments[last - 1] as CutFile).bytes }]
        : null,
    ],
  ];
  for (const [what, checks, files] of cases) {
    if (files === null) continue;
    const r = verifyCutFiles(files, opts);
    expect(r.ok, what).toBe(false);
    // A part's last entry is not its boundary, so one gone there is a part that ends early.
    expect(
      of === "" ? checks : [...checks, "boundary"],
      `${of}${what}: ${JSON.stringify(r.first_break)}`,
    ).toContain(r.first_break?.check);
    seen.detected[of + what] = (seen.detected[of + what] ?? 0) + 1;
  }
}

forEachBackend((backend) => {
  describe("content segments", () => {
    test("every segment verifies, alone and in order, against the log; each tamper is named; bytes are deterministic; a shred makes the copies unopenable", async () => {
      const seen: Seen = { runs: 0, multi: 0, parts: 0, sealedParts: 0, detected: {} };
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const db = backend.migrated();
          const twin = backend.migrated();
          try {
            await run(db, twin, c, seen);
          } finally {
            db.close();
            twin.close();
          }
        }),
        {
          seed: seedFor(`segments ${backend.name}`),
          numRuns: backend.runs(RUNS),
          endOnFailure: true,
        },
      );
      expect(seen.runs).toBeGreaterThan(0);
      expect(seen.multi, "runs with two segments or more").toBeGreaterThan(0);
      expect(seen.parts, "segments that are a part others follow").toBeGreaterThan(0);
      expect(seen.sealedParts, "provenance sealed in a segment").toBeGreaterThan(0);
      for (const what of [
        "an event edited",
        "a sealed part edited",
        "an event deleted",
        "entries reordered",
        "an event added",
        "an attestation row added",
        // GV18's review: these two could pass vacuously.
        "a manifest edited",
        "a segment dropped",
        "re-signed under another key",
        "truncated",
        "segments swapped",
        "replaced by an earlier one",
        "a part: an event edited",
        "a part: an event deleted",
        "a part: an event added",
        "a part: a manifest edited",
        "a part: re-signed under another key",
      ])
        expect(seen.detected[what] ?? 0, what).toBeGreaterThan(0);
    }, 600_000);
  });
});

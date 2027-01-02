// Card GV1's fix pass, finding 4: the guard is the first k of a read, over
// random logs, actors, questions and caps, on SQLite and embedded Postgres.
// Items in two person scopes and two team scopes, active, candidate or
// retired, valid, ended or not yet valid, granted to the asker live, ended,
// for another class or not at all; the asker a member of its own scope and
// of some team scopes; a question of one or two words; k from 1 to 12; the
// store searching or not, and the core retrieval pipeline or not. For each:
//
// 1. The guard's items and explanations are the read's (same text, same
//    time) cut to k, its explanation rows and its event's item ids name
//    exactly those, and its reason names the guard and, when the cap cut,
//    the cut from the read's returned count.
// 2. Admission never differs: the guard's counts are the read's (candidates,
//    filtered and each category, the out-of-reach count in the log's own
//    record), but `returned`, which is min(k, the read's returned).
//
// Guards against vacuity: runs where the cap cut, runs it did not with
// something returned, and runs on each retrieval path. ENGRAM_GUARD_RUNS sets
// the run count on SQLite (Postgres runs backend.runs of it). A failure
// prints fast-check's seed and path.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { readCounts, readGuard } from "../../src/plane/read-reason.ts";
import { createPlane } from "../../src/plane.ts";
import type { Grant, MemoryItem, Policy } from "../../src/schema.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";

const RUNS = Number(process.env.ENGRAM_GUARD_RUNS ?? 80);
const AT = "2026-12-13T10:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SCOPES = ["person:dana", "person:sam", "team:x", "team:y"] as const;
const WORDS = ["freeze", "deploy", "budget", "runbook"] as const;
const SAM = "person:sam";

const rule = (scope: Policy["write"][number]["scope"]) => ({
  scope,
  allowed_sources: ["user" as const],
  confidence_floor: 0.1,
  forbidden_classes: [],
  requires_review: false,
});
const POLICY: Policy = {
  id: "gv1-property",
  version: 1,
  write: [rule("person"), rule("role"), rule("team"), rule("org")],
  read: {
    matrix: [{ reader: "person", may_read: ["person", "role", "team", "org"] }],
    honour_grants: true,
  },
  retention: [],
  promotion: {
    episodic_to_semantic: { confirmations: 3, or_review: true },
    procedural: { replay_k: 4, replay_n: 5 },
  },
  lints: { enabled: [], thresholds: {} },
  schema_version: 1,
};

interface Seed {
  scope: (typeof SCOPES)[number];
  status: "active" | "candidate" | "retired";
  words: string[];
  validFrom: string;
  validTo: string | null;
  grant: "live" | "ended" | "other-class" | "none";
  confidence: number;
}
interface Case {
  seeds: Seed[];
  teams: (typeof SCOPES)[number][];
  question: string[];
  k: number;
  search: boolean;
  core: boolean;
}

const GRANTS: Record<Seed["grant"], Grant[]> = {
  live: [{ to: SAM, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  ended: [{ to: SAM, class: "semantic", mode: "read", expires: "2026-12-01T00:00:00Z" }],
  "other-class": [{ to: SAM, class: "procedural", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  none: [],
};

const arbSeed: fc.Arbitrary<Seed> = fc.record({
  scope: fc.constantFrom(...SCOPES),
  status: fc.constantFrom<Seed["status"]>("active", "active", "active", "candidate", "retired"),
  words: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 }),
  validFrom: fc.constantFrom(
    "2026-10-01T00:00:00Z",
    "2026-11-20T00:00:00Z",
    "2027-01-01T00:00:00Z",
  ),
  validTo: fc.constantFrom(null, null, "2026-12-01T00:00:00Z"),
  grant: fc.constantFrom<Seed["grant"]>("live", "live", "ended", "other-class", "none"),
  confidence: fc.constantFrom(0.4, 0.7, 0.95),
});

const arbCase: fc.Arbitrary<Case> = fc.record({
  seeds: fc.array(arbSeed, { minLength: 1, maxLength: 14 }),
  teams: fc.subarray(["team:x", "team:y"] as (typeof SCOPES)[number][]),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  k: fc.integer({ min: 1, max: 12 }),
  search: fc.boolean(),
  core: fc.boolean(),
});

const ownerOf = (scope: string) => (scope.startsWith("person:") ? scope : "person:dana");

function itemOf(n: number, s: Seed): MemoryItem {
  const owner = ownerOf(s.scope);
  return {
    id: ID(n),
    class: "semantic",
    scope: s.scope,
    owner,
    content: `note ${n}: ${s.words.join(" ")}`,
    provenance: {
      kind: "user",
      ref: "gv1/property",
      hash: `sha256:${"0".repeat(64)}`,
      actor: owner,
    },
    confidence: s.confidence,
    valid_from: s.validFrom,
    valid_to: s.validTo,
    ttl: null,
    grants: GRANTS[s.grant],
    version: 1,
    lineage: [],
    status: s.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

interface Seen {
  cut: number;
  uncut: number;
  core: number;
  search: number;
}

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  const db = backend.migrated();
  try {
    migrate(db);
    const adapter = createFakeAdapter({ search: c.search });
    let n = 0;
    const plane = createPlane({
      db,
      adapter,
      policy: POLICY,
      newId: () => ID(900_000 + ++n),
      ...(c.core ? { retrieval: { pipeline: "core" as const } } : {}),
    });
    for (const [i, s] of c.seeds.entries()) {
      const owner = ownerOf(s.scope);
      const writer: Actor = { id: owner, level: "person", memberships: [s.scope], source: "user" };
      await plane.write(writer, itemOf(i + 1, s), "2026-11-15T00:00:00Z");
    }
    const sam: Actor = { id: SAM, level: "person", memberships: [SAM, ...c.teams], source: "user" };
    const text = c.question.join(" ");
    const read = await plane.read(sam, { text, at: AT });
    const guard = await plane.guard(sam, { question: text, k: c.k, at: AT });

    // 1. The first k of the read: items, explanations, rows and the event's ids.
    const first = read.explanations.slice(0, c.k).map((e) => e.item_id);
    expect(guard.items).toEqual(read.items.slice(0, c.k));
    expect(guard.explanations).toEqual(read.explanations.slice(0, c.k));
    const rows = db
      .prepare("SELECT item_id FROM explanations WHERE read_id = ? ORDER BY rank")
      .all(guard.decision_id)
      .map((r) => String(r.item_id));
    expect(rows).toEqual(first);
    const logged = plane.events().find((e) => e.id === guard.decision_id);
    if (logged === undefined) throw new Error("the guard appended no event");
    expect(logged.item_ids).toEqual(first);
    const returned = read.items.length;
    expect(readGuard(logged)).toEqual({
      cut: returned > c.k ? { k: c.k, of: returned } : null,
    });

    // 2. Admission never differs: every count but `returned`, the log's own record too.
    const readLogged = plane.events().find((e) => e.id === read.event.id);
    if (readLogged === undefined) throw new Error("the read appended no event");
    expect(readCounts(logged)).toEqual({
      ...readCounts(readLogged),
      returned: Math.min(c.k, returned),
    });
    expect(guard.filtered).toBe(read.filtered);

    if (returned > c.k) seen.cut++;
    else if (returned > 0) seen.uncut++;
    if (c.core) seen.core++;
    else if (c.search) seen.search++;
  } finally {
    db.close();
  }
}

describe("the guard is the first k of a read: a property (card GV1's fix pass, finding 4)", () => {
  forEachBackend((backend) => {
    const name = "its items, rows and event are the read's cut to k, and admission never differs";
    test(name, async () => {
      const seen: Seen = { cut: 0, uncut: 0, core: 0, search: 0 };
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
      );
      expect(seen.cut, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.uncut, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.core, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.search, JSON.stringify(seen)).toBeGreaterThan(0);
    }, 600_000);
  });
});

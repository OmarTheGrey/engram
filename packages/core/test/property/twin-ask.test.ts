// Card TW13 (ADR 0063, decisions 6 and 8; ADR XXXX): ask the twin, over
// random items, grants, memberships and asks, on SQLite and embedded
// Postgres, under the twin profile. Sam asks about Dana, Kim, himself or a
// person the log never held, with Sam a member of the role scope or not; the
// items are Dana's and Kim's, in their person scopes and the role scope,
// active, candidate or retired, the user's or a model's, granted to Sam
// live, ended, of another class, by a pattern, or not at all, valid or not
// yet valid. Three properties:
//
// 1. Never more: every item of the evidence is one the asker's own
//    Plane.read with the same question at the same time returns, is owned
//    by the person asked about, and is one this file's own judge admits from
//    the asker's memberships and grants alone (active, valid, and in a scope
//    the asker belongs to and its level may read, or under a grant naming it
//    whose class is the item's and whose expiry is later). The evidence is
//    exactly the asker's read's items of that owner (never less), and the
//    read event names exactly the evidence.
// 2. A refusal reveals nothing (ADR 0063, decision 8): when the evidence is
//    empty, the answer and every event the asker may see equal, but for
//    event ids and seqs, those of the same ask about a person the log never
//    held, on the same log (Sam's ask of himself is held to 1 and 3 only).
// 3. The read event's reason as the asker is shown it depends only on how
//    many items were returned: no count of what was dropped.
//
// Guards against vacuity: the runs must reach evidence by a grant, evidence
// by membership, refusals about a person who holds items, and evidence and
// refusals each a tenth of the runs' worth.
//
// ENGRAM_TWIN_ASK_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { appendEvent, currentItems } from "../../src/events.ts";
import { accessTime } from "../../src/plane/read.ts";
import { shownReadReason } from "../../src/plane/read-reason.ts";
import { type TwinAsk, twinEvidence } from "../../src/plane/twin.ts";
import { createPlane, type Plane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../src/schema.ts";
import { compareTimestamps } from "../../src/time.ts";
import { visibleEvents } from "../../src/visible.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";

const RUNS = Number(process.env.ENGRAM_TWIN_ASK_RUNS ?? 80);
const POLICY = parsePolicy(
  readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const AT = "2026-12-06T10:00:00Z";
const WRITTEN = "2026-11-16T00:00:00Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const EVENT = /01980000-0000-7000-8000-0000009\d{5}/g;
const ROLE = "role:rm";
const NOBODY = "person:nobody";
const OWNERS = ["person:dana", "person:kim"] as const;
const WORDS = ["deploy", "freeze", "salary", "runbook", "launch"] as const;

type Owner = (typeof OWNERS)[number];
interface Seed {
  owner: Owner;
  inRole: boolean;
  status: "active" | "candidate" | "retired";
  kind: "user" | "model";
  words: string[];
  grant: "live" | "ended" | "other-class" | "pattern" | "none";
  validFrom: string;
}
interface Case {
  seeds: Seed[];
  samInRole: boolean;
  asked: Owner | "person:sam" | typeof NOBODY;
  question: string[];
}

const arbSeed: fc.Arbitrary<Seed> = fc
  .record({
    owner: fc.constantFrom(...OWNERS),
    inRole: fc.boolean(),
    status: fc.constantFrom<Seed["status"]>("active", "active", "active", "candidate", "retired"),
    kind: fc.constantFrom<Seed["kind"]>("user", "user", "model"),
    words: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 }),
    grant: fc.constantFrom<Seed["grant"]>(
      "live",
      "live",
      "ended",
      "other-class",
      "pattern",
      "none",
    ),
    validFrom: fc.constantFrom(
      "2026-10-01T00:00:00Z",
      "2026-11-01T00:00:00Z",
      "2027-01-01T00:00:00Z",
    ),
  })
  // The role scope takes no model content (twin.yaml).
  .map((s) => (s.inRole ? { ...s, kind: "user" as const } : s));

const arbCase: fc.Arbitrary<Case> = fc.record({
  seeds: fc.array(arbSeed, { maxLength: 8 }),
  samInRole: fc.boolean(),
  asked: fc.constantFrom<Case["asked"]>(
    "person:dana",
    "person:dana",
    "person:kim",
    "person:sam",
    NOBODY,
  ),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
});

const SAM_ID = "person:sam";
const GRANTS: Record<Seed["grant"], Grant[]> = {
  live: [{ to: SAM_ID, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  ended: [{ to: SAM_ID, class: "semantic", mode: "read", expires: "2026-11-20T00:00:00Z" }],
  "other-class": [{ to: SAM_ID, class: "episodic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  pattern: [{ to: "person:*", class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
  none: [],
};

function itemOf(s: Seed, n: number): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: s.inRole ? ROLE : s.owner,
    owner: s.owner,
    content: s.words.join(" "),
    provenance: { kind: s.kind, ref: "gen", hash: `sha256:${"0".repeat(64)}`, actor: s.owner },
    confidence: 0.9,
    valid_from: s.validFrom,
    valid_to: null,
    ttl: null,
    grants: GRANTS[s.grant],
    version: 1,
    lineage: [],
    status: s.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A twin plane on `backend` holding every seed, its record in the store and its write in the log. */
async function planeWith(backend: Backend, seeds: Seed[]): Promise<{ plane: Plane; db: Db }> {
  const db = backend.open();
  migrate(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const plane = createPlane({ db, adapter, policy: POLICY, newId: () => ID(900_000 + ++n) });
  for (const [i, s] of seeds.entries()) {
    const it = itemOf(s, i + 1);
    // Planted, as a log and store edited elsewhere would hold them, so every
    // combination exists whatever the write gate would say of it.
    await adapter.write(it);
    appendEvent(db, {
      id: ID(800_000 + i),
      ts: WRITTEN,
      op: "write",
      item_id: it.id,
      actor: s.owner,
      scope_from: null,
      scope_to: it.scope,
      decision: "allow",
      reason: "planted",
      policy_id: "profile.twin/write/person",
      item: it,
      schema_version: 1,
    });
  }
  return { plane, db };
}

const samOf = (c: Case): Actor => ({
  id: SAM_ID,
  level: "person",
  memberships: [SAM_ID, ...(c.samInRole ? [ROLE] : [])],
});

/** This file's own judge: whether the asker may read `item` at AT from its memberships and grants alone. */
function admits(asker: Actor, item: MemoryItem): boolean {
  if (item.status !== "active") return false;
  if (compareTimestamps(item.valid_from, AT) > 0) return false;
  if (asker.memberships.includes(item.scope)) return true;
  return item.grants.some(
    (g) =>
      (g.to === asker.id || (g.to.endsWith("*") && asker.id.startsWith(g.to.slice(0, -1)))) &&
      g.class === item.class &&
      g.expires !== undefined &&
      compareTimestamps(g.expires, AT) > 0,
  );
}

/** The answer and the events the asker may see, ids and seqs neutral, the person asked named `<person>`. */
function seen(db: Db, plane: Plane, asker: Actor, ask: TwinAsk, who: string) {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const events = visibleEvents(asker, plane.events(), {
    policy: POLICY,
    at: accessTime(db, AT),
    current: (id) => items.get(id),
  });
  const ids = new Map<string, string>();
  return JSON.parse(
    `{"ask":${JSON.stringify(ask).replaceAll(who, "<person>")},"events":${JSON.stringify(events)}}`
      .replace(/"seq":\d+/g, '"seq":0')
      .replace(EVENT, (id) => {
        if (!ids.has(id)) ids.set(id, `<event ${ids.size}>`);
        return ids.get(id) as string;
      }),
  );
}

interface Seen {
  runs: number;
  byGrant: number;
  byMembership: number;
  refusedHolding: number;
  evidence: number;
  refused: number;
}

async function run(backend: Backend, c: Case, met: Seen) {
  met.runs++;
  const sam = samOf(c);
  const question = c.question.join(" ");
  const a = await planeWith(backend, c.seeds);
  const b = await planeWith(backend, c.seeds);
  try {
    const ask = await twinEvidence(a.plane, sam, c.asked, question, AT);
    const askedSeen = seen(a.db, a.plane, sam, ask, c.asked);
    const projected = new Map(currentItems(a.db).map((i) => [i.id, i]));
    const ids = ask.evidence.items.map((e) => e.item_id);

    // 1. Never more, and never less than the asker's own read of that owner.
    const own = await a.plane.read(sam, { text: question, at: AT });
    const ownIds = own.items.map((i) => i.id);
    for (const id of ids) {
      const item = projected.get(id) as MemoryItem;
      expect(ownIds, `${id} is in the asker's own read`).toContain(id);
      expect(item.owner, `${id} is the person's`).toBe(c.asked);
      expect(admits(sam, item), `${id} is admitted by the asker's memberships or grants`).toBe(
        true,
      );
    }
    expect([...ids].sort()).toEqual(
      own.items
        .filter((i) => i.owner === c.asked)
        .map((i) => i.id)
        .sort(),
    );
    expect([...(ask.event.item_ids ?? [])].sort()).toEqual([...ids].sort());
    for (const e of ask.evidence.items) {
      if (e.admitted_by === "grant") met.byGrant++;
      else met.byMembership++;
    }

    // 3. The reason the asker is shown counts only what it returned.
    const n = ids.length;
    expect(shownReadReason(ask.event.reason)).toBe(
      `returned ${n} of ${n} candidates; 0 filtered (0 outside the validity window, 0 not active, 0 past their ttl, 0 by a grant's class or expiry); items outside the reader's reach are not counted for the reader; narrowed by owner and admitted`,
    );

    // 2. A refusal is the answer about no one, on the same log (an ask of
    // oneself names the asker in the answer, so it is compared by 1 alone).
    if (ask.evidence.outcome === "refused" && c.asked !== SAM_ID) {
      met.refused++;
      if (c.seeds.some((s) => s.owner === c.asked)) met.refusedHolding++;
      const none = await twinEvidence(b.plane, sam, NOBODY, question, AT);
      expect(askedSeen).toEqual(seen(b.db, b.plane, sam, none, NOBODY));
    } else met.evidence++;
  } finally {
    a.db.close();
    b.db.close();
  }
}

describe("ask the twin: properties (card TW13)", () => {
  forEachBackend((backend) => {
    const name =
      "the evidence is what the asker's own read admits of the person, and a refusal is the answer about no one";
    test(name, async () => {
      const met: Seen = {
        runs: 0,
        byGrant: 0,
        byMembership: 0,
        refusedHolding: 0,
        evidence: 0,
        refused: 0,
      };
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, met)),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
      );
      const floor = Math.max(1, Math.floor(backend.runs(RUNS) / 10));
      expect(met.byGrant, JSON.stringify(met)).toBeGreaterThan(0);
      expect(met.byMembership, JSON.stringify(met)).toBeGreaterThan(0);
      expect(met.refusedHolding, JSON.stringify(met)).toBeGreaterThan(0);
      expect(met.evidence, JSON.stringify(met)).toBeGreaterThanOrEqual(floor);
      expect(met.refused, JSON.stringify(met)).toBeGreaterThanOrEqual(floor);
    }, 600_000);
  });
});

// Card TW61 (ADR 0004, amendment of 2026-12-05): a write that changes
// nothing raises nothing. Over random sequences of writes, closes, reopens,
// grant changes, imports and owner acceptances by actors of different sources
// on one item of Dana's person scope, on SQLite and embedded Postgres, under
// the twin profile:
//
// - no allowed event records the item at a kind more trusted than an earlier
//   allowed version of it recorded the same content at (the oracle's
//   `contentKindProblem`, which reads content in its merging form);
// - a write that submits content no earlier version held, and is no close,
//   takes its writer's source (user, model or tool), as before the card;
// - the gate judged each floored write at the kind recorded: none landed in
//   the role scope, which refuses model content;
// - the dogfood report's replay of the whole log finds no violation.
//
// Guards against vacuity: the runs must reach floored writes (content the
// item already held, written by a more trusted actor), writes of new content
// by each source, closes, owner acceptances and grant changes.
//
// ENGRAM_CONTENT_KIND_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.

import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { contentHash } from "../../src/content-hash.ts";
import { migrate } from "../../src/db/migrate.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { itemById } from "../../src/items.ts";
import { type Actor, createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { type Importer, importedWrite } from "../../src/portable.ts";
import type { Grant, MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { addSeconds } from "../../src/time.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { contentKindProblem } from "./oracle.ts";

const RUNS = Number(process.env.ENGRAM_CONTENT_KIND_RUNS ?? 150);

const TWIN = parsePolicy(
  readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

const PERSON = "person:dana";
const ROLE = "role:support";
const ID = "01970000-0000-7000-8000-000000000001";
const T0 = "2026-12-01T09:00:00.000Z";

const dana: Actor & Importer = {
  id: PERSON,
  level: "person",
  memberships: [PERSON, ROLE],
  source: "user",
};
/** The writers, by name: Dana herself, her agent (model), a tool her session ran. */
const WRITERS = {
  dana,
  agent: { ...dana, source: "model" },
  tool: { ...dana, source: "tool" },
} as const satisfies Record<string, Actor & Importer>;
type Writer = keyof typeof WRITERS;
const DECLARED: Actor[] = [
  dana,
  { id: `import:${PERSON}`, level: "person", memberships: [PERSON, ROLE] },
];

/** Three texts; the second differs from the first only in case and spacing, so it is the same content. */
const TEXTS = [
  "Dana prefers short status notes.",
  "  DANA PREFERS SHORT STATUS NOTES.  ",
  "Dana takes the release calls on Thursdays.",
] as const;
const toSam: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-06-01T00:00:00Z",
};

type Op =
  | { k: "write"; who: Writer; text: number; status: "active" | "candidate"; move: boolean }
  | { k: "close"; who: Writer }
  | { k: "reopen"; who: Writer }
  | { k: "import"; who: "dana" | "agent"; text: number; claim: "user" | "model" }
  | { k: "accept" }
  | { k: "grant"; add: boolean };

const writer = fc.constantFrom<Writer>("dana", "agent", "tool");
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      k: fc.constant("write" as const),
      who: writer,
      text: fc.integer({ min: 0, max: TEXTS.length - 1 }),
      status: fc.constantFrom("active" as const, "candidate" as const),
      move: fc.constantFrom(false, false, false, true),
    }),
  },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("close" as const), who: writer }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("reopen" as const), who: writer }) },
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant("import" as const),
      who: fc.constantFrom("dana" as const, "agent" as const),
      text: fc.integer({ min: 0, max: TEXTS.length - 1 }),
      claim: fc.constantFrom("user" as const, "model" as const),
    }),
  },
  { weight: 2, arbitrary: fc.constant({ k: "accept" as const }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("grant" as const), add: fc.boolean() }) },
);

interface Seen {
  floored: number;
  fresh: Record<string, number>;
  closes: number;
  accepts: number;
  grants: number;
  grantsAllowed: number;
}

const base = (text: string): MemoryItem =>
  ({
    id: ID,
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: text,
    provenance: { kind: "user", ref: "session/1", hash: `sha256:${"0".repeat(64)}`, actor: PERSON },
    confidence: 0.8,
    valid_from: "2026-11-30T09:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/** Whether an allowed version of the item held `text` (merging form), read from the log. */
const held = (log: MemoryEvent[], text: string) =>
  log.some(
    (e) =>
      e.decision === "allow" &&
      e.item?.id === ID &&
      contentHash(e.item.content) === contentHash(text),
  );

async function run(backend: Backend, ops: Op[], seen: Seen) {
  const db = backend.open();
  try {
    migrate(db);
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: TWIN,
      newId: () => `01970000-0000-7000-8000-${String(900_000 + ++n).padStart(12, "0")}`,
    });
    let at = T0;
    for (const op of ops) {
      at = addSeconds(at, 60) as string;
      const now = itemById(db, ID);
      const next = (over: Partial<MemoryItem>) =>
        ({ ...(now ?? base(TEXTS[0])), version: (now?.version ?? 0) + 1, ...over }) as MemoryItem;
      if (op.k === "write") {
        const text = TEXTS[op.text] as string;
        const known = held(allEvents(db), text);
        const w = await plane.write(
          WRITERS[op.who],
          next({
            content: text,
            status: op.status,
            scope: op.move && now ? ROLE : (now?.scope ?? PERSON),
          }),
          at,
        );
        // New content is its writer's own statement: the writer's source, as before the card.
        if (w.event.decision === "allow" && !known) {
          const kind = w.item?.provenance.kind ?? "";
          expect(kind, `a new text by ${op.who}`).toBe(WRITERS[op.who].source);
          seen.fresh[kind] = (seen.fresh[kind] ?? 0) + 1;
        }
      } else if (op.k === "close" && now) {
        const w = await plane.write(WRITERS[op.who], next({ valid_to: addSeconds(at, 3600) }), at);
        if (w.event.decision === "allow") seen.closes++;
      } else if (op.k === "reopen" && now) {
        await plane.write(WRITERS[op.who], next({ valid_to: null }), at);
      } else if (op.k === "import") {
        const imp = importedWrite(
          WRITERS[op.who],
          {
            class: "semantic",
            content: TEXTS[op.text] as string,
            confidence: 0.8,
            valid_from: "2026-11-30T09:00:00.000Z",
            valid_to: null,
            ttl: null,
            status: "active",
            provenance: { kind: op.claim },
            ref: "engram-bundle:pasted",
          },
          { id: ID, scope: PERSON, lineage: [] },
        );
        await plane.write(imp.actor, { ...imp.item, version: (now?.version ?? 0) + 1 }, at);
      } else if (op.k === "accept" && now) {
        const r = await plane.promote(dana, ID, PERSON, at, { review: true });
        if (r.decision === "allow") seen.accepts++;
      } else if (op.k === "grant" && now) {
        const r = await plane.changeGrants(
          dana,
          ID,
          op.add ? { add: [toSam] } : { remove: [toSam] },
          at,
        );
        // Allowed or refused: a grant on content that ever held the agent's
        // words is refused for good (card E2.15), so most are.
        seen.grants++;
        if (r.decision === "allow") seen.grantsAllowed++;
      }
    }
    judge(allEvents(db), seen);
  } finally {
    db.close();
  }
}

/** Every check of the file's header over one log. */
function judge(log: MemoryEvent[], seen: Seen) {
  const earlier: MemoryEvent[] = [];
  for (const e of log) {
    const problem = contentKindProblem(earlier, e);
    expect(problem, problem).toBeUndefined();
    if (e.decision === "allow" && e.item && e.op === "write") {
      const floored = e.reason.includes("(card TW61, ADR 0004)");
      if (floored) {
        seen.floored++;
        // Only content the item already held is floored.
        const hash = contentHash(e.item.content);
        expect(
          earlier.some((p) => p.item?.id === ID && contentHash(p.item.content) === hash),
          `event ${e.seq}: a new content was floored`,
        ).toBe(true);
      }
      // A floored write was judged at the kind recorded: model content never lands in the role.
      if (["model", "compaction", "external"].includes(e.item.provenance.kind))
        expect(e.item.scope, `event ${e.seq}`).toBe(PERSON);
    }
    if (e.decision === "allow" && e.item_id !== null) earlier.push(e);
  }
  const { details } = dogfoodReport(log, TWIN, DECLARED);
  expect(details, details.join("; ")).toEqual([]);
}

describe("card TW61: the recorded kind of a content never rises", () => {
  forEachBackend((backend) => {
    const name = "writes, closes, reopens, imports, acceptances and grant changes on one id";
    test(name, async () => {
      const seen: Seen = {
        floored: 0,
        fresh: {},
        closes: 0,
        accepts: 0,
        grants: 0,
        grantsAllowed: 0,
      };
      await fc.assert(
        fc.asyncProperty(fc.array(arbOp, { minLength: 1, maxLength: 24 }), (ops) =>
          run(backend, ops, seen),
        ),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
      );
      const floor = Math.max(1, Math.floor(backend.runs(RUNS) / 20));
      expect(seen.floored, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      for (const k of ["user", "model", "tool"])
        expect(seen.fresh[k] ?? 0, `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
      expect(seen.closes, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.accepts, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.grants, JSON.stringify(seen)).toBeGreaterThan(0);
    }, 600_000);
  });
});

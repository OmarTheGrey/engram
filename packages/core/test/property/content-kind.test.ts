// Card TW61 (ADR 0004, amendment of 2026-12-05, as its review fix pass
// restated it): words are their first speaker's. Over random sequences of
// writes, closes, reopens, grant changes, imports, owner acceptances and
// copies under a new id whose lineage names the item, by actors of different
// sources, on one item of Dana's person scope, on SQLite and embedded
// Postgres, under the twin profile:
//
// - every allowed write or reopen by Dana, her agent or a tool records the
//   less trusted of its writer's source and the kind of the first version
//   that held its words (case, width, spacing and punctuation aside), and a
//   copy under a new id whose lineage names the item does the same with the
//   item's first version holding its words: so the agent's words stay
//   `model` whoever saves them again, and Dana's own words come back to
//   `user` when she saves them after her agent's no-op;
// - no allowed event records the item above the kind of the first version
//   that held its words (the oracle's `contentKindProblem`);
// - the gate judged each floored write at the kind recorded: model content
//   never lands in the role scope, which refuses it;
// - the dogfood report's replay of the whole log finds no violation.
//
// A confirmation (card TW8), Dana's or, since card TW62, her agent's made
// for her accountably on a plan, writes the guess's words as a new item with
// no lineage, outside what this property's one item and its lineage can
// know; the delegation property (delegation.test.ts) judges it.
//
// Guards against vacuity: the runs must reach floored writes, new words by
// each source, Dana's recovery of her own words after an agent's no-op,
// floored copies, closes, owner acceptances and grant changes.
//
// ENGRAM_CONTENT_KIND_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { wordsContentHash } from "../../src/content-hash.ts";
import { migrate } from "../../src/db/migrate.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { itemById } from "../../src/items.ts";
import { type Actor, createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { leastTrusted } from "../../src/policy/promotion.ts";
import { type Importer, importedWrite } from "../../src/portable.ts";
import type { Grant, MemoryEvent, MemoryItem } from "../../src/schema.ts";

type Kind = MemoryItem["provenance"]["kind"];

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

/** Four texts; the second and third differ from the first only in case, spacing and punctuation, so they are the same words. */
const TEXTS = [
  "Dana prefers short status notes.",
  "  DANA PREFERS SHORT STATUS NOTES  ",
  "Dana prefers, short status notes!",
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
  | { k: "grant"; add: boolean }
  | { k: "copy"; who: Writer; text: number };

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
  {
    weight: 2,
    arbitrary: fc.record({
      k: fc.constant("copy" as const),
      who: writer,
      text: fc.integer({ min: 0, max: TEXTS.length - 1 }),
    }),
  },
);

interface Seen {
  floored: number;
  recovered: number;
  copiesFloored: number;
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

/** The kind of the first allowed version of the item that held the words of `text`, read from the log. */
const firstKind = (log: MemoryEvent[], text: string): Kind | undefined =>
  log.find(
    (e) =>
      e.decision === "allow" &&
      (e.op === "write" || e.op === "promote") &&
      e.item?.id === ID &&
      wordsContentHash(e.item.content) === wordsContentHash(text),
  )?.item?.provenance.kind;

/** What a write by `source` of words first held at `first` records (card TW61). */
const expected = (source: Kind, first: Kind | undefined): Kind =>
  first === undefined ? source : leastTrusted([source, first]);

async function run(backend: Backend, ops: Op[], seen: Seen) {
  const db = backend.migrated();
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
    let copies = 0;
    for (const op of ops) {
      at = addSeconds(at, 60) as string;
      const now = itemById(db, ID);
      const next = (over: Partial<MemoryItem>) =>
        ({ ...(now ?? base(TEXTS[0])), version: (now?.version ?? 0) + 1, ...over }) as MemoryItem;
      if (op.k === "write") {
        const text = TEXTS[op.text] as string;
        const first = firstKind(allEvents(db), text);
        const w = await plane.write(
          WRITERS[op.who],
          next({
            content: text,
            status: op.status,
            scope: op.move && now ? ROLE : (now?.scope ?? PERSON),
          }),
          at,
        );
        if (w.event.decision === "allow") {
          const kind = w.item?.provenance.kind;
          const source = WRITERS[op.who].source;
          expect(kind, `a write by ${op.who}, words first held at ${first}`).toBe(
            expected(source, first),
          );
          // New words are their writer's own statement, as before the card.
          if (first === undefined) seen.fresh[source] = (seen.fresh[source] ?? 0) + 1;
          // Dana's own words, saved again after a less trusted version of them.
          if (op.who === "dana" && first === "user" && now?.provenance.kind !== "user")
            seen.recovered++;
        }
      } else if (op.k === "close" && now) {
        const w = await plane.write(WRITERS[op.who], next({ valid_to: addSeconds(at, 3600) }), at);
        if (w.event.decision === "allow") seen.closes++;
      } else if (op.k === "reopen" && now) {
        const first = firstKind(allEvents(db), now.content as string);
        const w = await plane.write(WRITERS[op.who], next({ valid_to: null }), at);
        if (w.event.decision === "allow")
          expect(w.item?.provenance.kind, `a reopen by ${op.who}`).toBe(
            expected(WRITERS[op.who].source, first),
          );
      } else if (op.k === "copy" && now) {
        const text = TEXTS[op.text] as string;
        const first = firstKind(allEvents(db), text);
        const copy = {
          ...base(text),
          id: `01970000-0000-7000-8000-${String(800_000 + ++copies).padStart(12, "0")}`,
          lineage: [ID],
        };
        const w = await plane.write(WRITERS[op.who], copy, at);
        if (w.event.decision === "allow") {
          const source = WRITERS[op.who].source;
          expect(w.item?.provenance.kind, `a copy by ${op.who}, words first held at ${first}`).toBe(
            expected(source, first),
          );
          if (expected(source, first) !== source) seen.copiesFloored++;
        }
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
        // Only words the item, or the item a copy's lineage names, already held are floored.
        const hash = wordsContentHash(e.item.content);
        expect(
          earlier.some((p) => p.item?.id === ID && wordsContentHash(p.item.content) === hash),
          `event ${e.seq}: new words were floored`,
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

describe("card TW61: words are their first speaker's", () => {
  forEachBackend((backend) => {
    const name = "writes, closes, reopens, imports, acceptances and grant changes on one id";
    test(name, async () => {
      const seen: Seen = {
        floored: 0,
        recovered: 0,
        copiesFloored: 0,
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
      expect(seen.recovered, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.copiesFloored, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.accepts, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.grants, JSON.stringify(seen)).toBeGreaterThan(0);
    }, 600_000);
  });
});

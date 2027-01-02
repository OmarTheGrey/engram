// The generated logs of card GV59d4's comparisons (property/whole-log-answers,
// property/timeline-tables): writes, rewrites, moves, promotions, grants,
// retirements, lints with their run record, pair findings, withholds that end or
// do not, a pause, reads, guards, a twin's answers and later versions of their
// records, characters Postgres' JSON does not take, and an offboarding, by and
// for the actors named here.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { expect } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { allEvents, appendEvent, currentItems } from "../../src/events.ts";
import {
  TWIN_ANSWER_ASK_MARK,
  TWIN_ANSWER_FORMAT,
  TWIN_ANSWER_REF,
  TWIN_ANSWER_WORDS,
} from "../../src/plane/answer-record.ts";
import { offboard } from "../../src/plane/offboard.ts";
import { twinEvidence } from "../../src/plane/twin.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

export const LINTS = [
  "duplicate",
  "orphan",
  "expired-validity",
  "source-changed",
  "missing-provenance",
];
export const POLICY: Policy = testPolicy({
  id: "gv59d4",
  lints: { enabled: LINTS, thresholds: {} },
  purposes: { list: ["payroll"] },
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [
      { reader: "person", reach: { general: "private" } },
      { reader: "person", purpose: "payroll", reach: { pay: "sensitive" } },
    ],
  },
});

export const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
export const DANA = person("dana", ["team:x", "team:y"]);
/** A member of the team and of dana's own scope, whose items dana may withhold. */
export const SAM = person("sam", ["team:x", "person:dana"]);
/** A member of another team, reached by grants alone. */
export const EVE = person("eve", ["team:z"]);
export const ZED = person("zed", ["team:x", "team:y", "team:z"]);
export const ASKERS = [DANA, SAM, EVE, ZED];
/** An agent dana grants to by a prefix of its id. */
export const AGENT: Actor = {
  id: "agent:claude/7",
  level: "person",
  memberships: ["agent:claude/7"],
  source: "model",
};
/** Whom a grant may name, and by what. */
const GRANTEES = [EVE.id, SAM.id, "agent:claude/*", "agent:claude/*"];
export const READERS = [...ASKERS, AGENT, AGENT];
export const SCOPES = ["person:dana", "team:x", "team:y"];
export const N = 7;
export const at = (minute: number) =>
  new Date(Date.parse("2026-12-01T00:00:00Z") + minute * 60_000).toISOString();

/** What a version of an answer's record written since may have changed. */
const AMENDED = [
  ...(["ref", "hash", "kind", "content", "scope", "owner", "class", "status"] as const),
  ...(["confidence", "valid_to", "lineage", "grants", "label", "store_ref"] as const),
] as const;
/** Words a store may hold and Postgres' JSON does not take: half a surrogate pair, and a NUL. */
const ODD = ["words \ud83d", "words \u0000", "words \\u0000 spelt"];

export type Op =
  | {
      op: "write";
      n: number;
      scope: string;
      lineage: number[];
      ref: number;
      words: number;
      facet: boolean;
      label?: "general" | "pay" | undefined;
    }
  | { op: "ends"; n: number; retired: boolean }
  | { op: "grant"; n: number; to: string; live: boolean }
  | { op: "ungrant"; n: number }
  | { op: "retire"; n: number; rule: string }
  | { op: "ask"; by: Actor; of: string; answered: boolean }
  | { op: "lint"; scope: string; by: Actor }
  | { op: "pair"; n: number; other: number }
  | { op: "promote"; n: number; to: string }
  | { op: "withhold"; what: "item" | "facet" | "pause"; n: number; minutes?: number | undefined }
  | { op: "amend"; field: (typeof AMENDED)[number]; back: boolean }
  | { op: "read"; by: Actor }
  | { op: "leave" };

const index = fc.integer({ min: 1, max: N });
const scope = fc.constantFrom(...SCOPES);
export const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      n: index,
      scope,
      lineage: fc.uniqueArray(index, { maxLength: 2 }),
      ref: fc.integer({ min: 0, max: N }),
      words: fc.integer({ min: 0, max: 5 }),
      facet: fc.boolean(),
      label: fc.constantFrom(undefined, undefined, undefined, "general" as const, "pay" as const),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant("ends" as const), n: index, retired: fc.boolean() }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("grant" as const),
      n: index,
      to: fc.constantFrom(...GRANTEES),
      live: fc.boolean(),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("ungrant" as const), n: index }) },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("retire" as const),
      n: index,
      rule: fc.constantFrom("one", "two", "promotion/superseded"),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("ask" as const),
      by: fc.constantFrom(EVE, SAM, ZED),
      of: fc.constantFrom(DANA.id, DANA.id, ZED.id),
      answered: fc.boolean(),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("lint" as const),
      scope,
      by: fc.constantFrom(DANA, ZED, SAM),
    }),
  },
  { weight: 3, arbitrary: fc.record({ op: fc.constant("pair" as const), n: index, other: index }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant("promote" as const), n: index, to: scope }) },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("withhold" as const),
      what: fc.constantFrom("item" as const, "facet" as const, "pause" as const),
      n: index,
      minutes: fc.constantFrom(undefined, undefined, 1, 3, 90_000),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("amend" as const),
      field: fc.constantFrom(...AMENDED),
      back: fc.boolean(),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({ op: fc.constant("read" as const), by: fc.constantFrom(...READERS) }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("leave" as const) }) },
);

export function planeOn(
  db: Db,
  first = 800_000,
): { deps: PlaneDeps; plane: ReturnType<typeof createPlane> } {
  let ids = first;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: POLICY,
    newId: () => id(++ids),
  };
  return { deps, plane: createPlane(deps) };
}

/** Runs `ops`; what the plane refuses stays refused, and is part of the log. */
export async function run(
  deps: PlaneDeps,
  plane: ReturnType<typeof createPlane>,
  ops: readonly Op[],
  /** The minute the first op is made at. */
  from = 1,
) {
  const { db } = deps;
  let left = false;
  const answers: number[] = [];
  for (const [n, o] of ops.entries()) {
    const k = n + from - 1;
    const now = at(k + 1);
    const held = "n" in o ? currentItems(db).find((i) => i.id === id(o.n)) : undefined;
    if (o.op === "write")
      await plane.write(
        DANA,
        item(o.n, {
          scope: o.scope,
          owner: DANA.id,
          content: o.facet
            ? { facet: "tone", key: "k", value: ODD[o.words - 3] ?? `words ${o.words}` }
            : (ODD[o.words - 3] ?? `words ${o.words}`),
          ...(o.label === undefined
            ? {}
            : { schema_version: 2, category: o.label, sensitivity: "private" }),
          lineage: o.lineage.filter((l) => l !== o.n).map(id),
          version: (held?.version ?? 0) + 1,
          provenance: {
            kind: "user",
            ref: o.ref === 0 || o.ref === o.n ? "docs/one.md" : id(o.ref),
            hash: `sha256:${"0".repeat(64)}`,
            actor: DANA.id,
          },
        } as Partial<MemoryItem>),
        now,
      );
    else if (o.op === "ends" && held !== undefined)
      await plane.write(
        DANA,
        {
          ...held,
          version: held.version + 1,
          ...(o.retired ? { status: "retired" } : { valid_to: at(k + 3) }),
        } as MemoryItem,
        now,
      );
    else if (o.op === "grant" && held !== undefined)
      await plane.changeGrants(
        DANA,
        held.id,
        {
          add: [
            {
              to: o.to,
              class: "semantic",
              mode: "read",
              expires: o.live ? at(90_000) : at(k + 2),
            },
          ],
        },
        now,
      );
    else if (o.op === "lint") await plane.lint(o.by, now, o.scope, { recordRun: true });
    else if (o.op === "pair" && held !== undefined && o.other !== o.n)
      appendEvent(db, {
        id: deps.newId(),
        ts: now,
        op: "lint",
        item_id: held.id,
        actor: DANA.id,
        scope_from: null,
        scope_to: held.scope,
        decision: "allow",
        reason: `contradiction (warn): they disagree; evidence: contradicts ${id(o.other)}; quote`,
        policy_id: `${POLICY.id}/lint/contradiction`,
        schema_version: 1,
      });
    else if (o.op === "promote" && held !== undefined)
      await plane.promote(ZED, held.id, o.to, now, { review: true });
    else if (o.op === "withhold" && !left)
      await (o.what === "pause"
        ? plane.pause(DANA, now, {
            ...(o.minutes === undefined ? {} : { until: at(k + 1 + o.minutes) }),
          })
        : plane.withhold(
            DANA,
            {
              ...(o.what === "item" ? { item_id: id(o.n) } : { facet: "tone" }),
              ...(o.minutes === undefined ? {} : { until: at(k + 1 + o.minutes) }),
            },
            now,
          )
      ).catch((e: Error) => expect(e.name).toBe("InvalidCallError"));
    else if (o.op === "retire" && held !== undefined)
      appendEvent(db, {
        id: deps.newId(),
        ts: now,
        op: "retire",
        item_id: held.id,
        actor: DANA.id,
        scope_from: held.scope,
        scope_to: null,
        decision: "allow",
        reason: "retired",
        policy_id: `${POLICY.id}/${o.rule}`,
        schema_version: 1,
      });
    else if (o.op === "ungrant" && held !== undefined && held.grants[0] !== undefined)
      await plane.changeGrants(DANA, held.id, { remove: [held.grants[0]] }, now);
    else if (o.op === "ask" && o.by.id !== o.of) {
      const { evidence } = await twinEvidence(plane, o.by, o.of, "which words", now);
      if (o.answered && o.of === DANA.id && !left) {
        const cited = (allEvents(db).find((e) => e.id === evidence.read_id)?.item_ids ?? []).slice(
          0,
          1,
        );
        const n = 500 + k;
        answers.push(n);
        appendEvent(db, {
          id: deps.newId(),
          ts: now,
          op: "write",
          item_id: id(n),
          actor: DANA.id,
          scope_from: null,
          scope_to: DANA.id,
          decision: "allow",
          reason: `allowed; ${TWIN_ANSWER_WORDS}: recorded`,
          policy_id: `${POLICY.id}/write/person`,
          item: item(n, {
            scope: DANA.id,
            owner: DANA.id,
            content: {
              twin_answer: {
                format: TWIN_ANSWER_FORMAT,
                path: cited.length > 0 ? "answer" : "refusal",
                asker: o.by.id,
                read_id: evidence.read_id,
                cited_item_ids: cited,
                model: cited.length > 0 ? "scripted/one" : null,
                text: "an answer",
                stamp: {},
              },
            },
            provenance: {
              kind: "model",
              ref: `${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}${evidence.read_id}`,
              hash: `sha256:${"0".repeat(64)}`,
              actor: DANA.id,
              model: "scripted/one",
            },
          } as Partial<MemoryItem>),
          schema_version: 1,
        });
      }
    } else if (o.op === "amend") {
      const record = currentItems(db).find((i) => i.id === id(answers.at(o.back ? 0 : -1) ?? 0));
      if (record === undefined) continue;
      const changed: Record<(typeof AMENDED)[number], object> = {
        ref: { provenance: { ...record.provenance, ref: "docs/given.md" } },
        hash: { provenance: { ...record.provenance, hash: `sha256:${"1".repeat(64)}` } },
        kind: { provenance: { ...record.provenance, kind: "user" } },
        content: { content: { facet: "tone", key: "k", value: "words since" } },
        scope: { scope: "team:z" },
        owner: { owner: ZED.id, scope: "team:x" },
        class: { class: "episodic" },
        status: { status: "retired" },
        confidence: { confidence: 0.2 },
        valid_to: { valid_to: at(k + 2) },
        lineage: { lineage: [id(1)] },
        grants: {
          grants: [{ to: EVE.id, class: record.class, mode: "read", expires: at(90_000) }],
        },
        label: { schema_version: 2, category: "general", sensitivity: "private" },
        store_ref: { store_ref: { adapter: "fake", key: `k${k}` } },
      };
      // Appended as an older plane or an import could have: what the record holds is asked, not who may write it.
      const after = { ...record, version: record.version + 1, ...changed[o.field] } as MemoryItem;
      appendEvent(db, {
        id: deps.newId(),
        ts: now,
        op: "write",
        item_id: record.id,
        actor: DANA.id,
        scope_from: null,
        scope_to: after.scope,
        decision: "allow",
        reason: "allowed; changed since",
        policy_id: `${POLICY.id}/write/person`,
        item: after,
        schema_version: 1,
      });
    } else if (o.op === "read")
      await (k % 3 === 0
        ? plane.guard(o.by, { question: "which words", at: now })
        : plane.read(o.by, { at: now }));
    else if (o.op === "leave" && !left && currentItems(db).some((i) => i.scope === DANA.id)) {
      left = true;
      await offboard(deps, DANA, { person: DANA.id, roles: [] }, now);
    }
  }
  return at(ops.length + 2);
}

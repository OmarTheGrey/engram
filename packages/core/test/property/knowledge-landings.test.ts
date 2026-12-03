// Card E9.17's review fix pass (E917-2): the oracle's `landingProblem` and the
// dogfood report pinned to the real Plane under the Knowledge profile. Over
// generated sequences of writes, rewrites, moves, promotions with and without
// review, grant changes, reads, lint runs with their run record (card E8.7,
// `engram/lint/run`) and resolves of the findings they record (retire, a move
// by `edit-scope`, a new provenance ref), by three actors with overlapping
// memberships and every source:
//
// - the report judges every log the plane writes lawful: no landing, read or
//   grant-change violation (so a later change to the gate that the oracle
//   does not know makes this fail, not every member's report);
// - every write the plane refused for its source or class, flipped to allowed
//   with the item asked for, is flagged by `landingProblem`;
// - every write the plane stored as a candidate because its scope requires
//   review, a resolve's move among them, flipped to active, is flagged under
//   review;
// - every promotion the plane refused because its approver owns the item or
//   wrote a version of it, flipped to allowed with the version it would have
//   landed, is flagged under review.
//
// Not flipped, the oracle's known gaps (its header): an approver refused only
// for its source or as a confirmer, and review in person and role scopes.
// Coverage guards require each kind of outcome to occur.

import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { type LandingRule, landingProblem, replayEvent } from "../../src/oracle.ts";
import { type FindingAction, resolveFinding } from "../../src/plane/findings.ts";
import { createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { seedFor } from "../generators.ts";

const PROFILE = new URL("../../../pi-package/profiles/knowledge.yaml", import.meta.url);
const knowledge = (): Policy => parsePolicy(readFileSync(PROFILE, "utf8"), "knowledge.yaml");
const RUNS = 150;

const ACTORS: readonly Actor[] = [
  {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:a", "team:b", "org", "role:lead"],
  },
  { id: "person:sam", level: "person", memberships: ["person:sam", "team:a", "org"] },
  { id: "person:lee", level: "person", memberships: ["person:lee", "team:a", "team:b"] },
];
const SOURCES = [
  "user",
  "user",
  "user",
  "document",
  "tool",
  "import",
  "model",
  "compaction",
] as const;
const SCOPES = ["own", "team:a", "team:a", "team:a", "team:b", "org", "role:lead"] as const;
const TARGETS = ["same", "team:a", "team:b", "org"] as const;
const CONTENTS = ["deploys need a second reviewer", "tests run offline", "the freeze ends Friday"];
const BASE = Date.parse("2027-01-04T09:00:00Z");
const at = (minute: number) => new Date(BASE + minute * 60_000).toISOString();
const itemId = (n: number) => `01995000-0000-7000-8000-${String(n).padStart(12, "0")}`;

type Step =
  | {
      op: "write";
      who: number;
      source: (typeof SOURCES)[number];
      id: number;
      scope: (typeof SCOPES)[number];
      episodic: boolean;
      content: number;
      keepOwner: boolean;
    }
  | { op: "promote"; who: number; id: number; target: (typeof TARGETS)[number]; review: boolean }
  | { op: "grant"; id: number; to: number }
  | { op: "read"; who: number }
  | { op: "lint"; who: number; scope: "own" | "team:a" | "org" }
  | { op: "resolve"; who: number; pick: number; action: number };

/** The resolve actions a step picks from (card E8.7). */
const ACTIONS: readonly FindingAction[] = [
  { kind: "retire" },
  { kind: "edit-scope", scope: "team:a" },
  { kind: "edit-scope", scope: "org" },
  { kind: "add-provenance", ref: "docs/architecture.md" },
];

const who = fc.integer({ min: 0, max: 2 });
const id = fc.integer({ min: 1, max: 3 });
const arbStep: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      who,
      source: fc.constantFrom(...SOURCES),
      id,
      scope: fc.constantFrom(...SCOPES),
      episodic: fc.constantFrom(false, false, false, true),
      content: fc.integer({ min: 0, max: CONTENTS.length - 1 }),
      keepOwner: fc.constantFrom(true, true, true, false),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("promote" as const),
      who,
      id,
      target: fc.constantFrom(...TARGETS),
      review: fc.constantFrom(true, true, true, false),
    }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("grant" as const), id, to: who }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant("read" as const), who }) },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("lint" as const),
      who,
      scope: fc.constantFrom("own" as const, "own" as const, "team:a" as const, "org" as const),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("resolve" as const),
      who,
      pick: fc.nat({ max: 5 }),
      action: fc.integer({ min: 0, max: ACTIONS.length - 1 }),
    }),
  },
);

const SEEN = [
  "writesAllowed",
  "sourceRefused",
  "untrustedRefused",
  "classRefused",
  "candidatesStored",
  "approvals",
  "ownerRefused",
  "writerRefused",
  "grantsOnCandidates",
  "lintRuns",
  "resolvesAllowed",
  "resolveMovesHeld",
] as const;
type Seen = Record<(typeof SEEN)[number], number>;
const level = (scope: string) => (scope === "org" ? "org" : scope.split(":")[0]);

/** One generated run through the real Plane; returns nothing, asserts as it goes. */
async function run(steps: readonly Step[], seen: Seen): Promise<void> {
  const policy = knowledge();
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const newId = () => `01995000-0000-7000-8000-${String(900_000 + ++n).padStart(12, "0")}`;
  const deps = { db, adapter: createFakeAdapter(), policy, newId };
  const plane = createPlane(deps);
  const requiresReview = (scope: string) =>
    policy.write.find((r) => r.scope === level(scope))?.requires_review === true;
  const state = new Map<string, MemoryItem>();
  const flagged = (
    actor: Actor,
    before: MemoryItem | undefined,
    flipped: MemoryEvent,
    history: readonly MemoryEvent[],
  ): LandingRule | undefined => landingProblem(policy, actor, before, flipped, history)?.rule;
  let minute = 0;
  // A fixed preamble, so lint runs record findings to resolve: each actor's
  // agent writes a note in its own person scope (missing provenance: model
  // content naming no model), and Dana writes one fact twice (duplicate).
  const note = (n: number, actor: Actor, content: string, kind: "model" | "user") =>
    ({
      id: itemId(n),
      class: "semantic",
      scope: actor.id,
      owner: actor.id,
      content,
      provenance: { kind, ref: "r", hash: `sha256:${"0".repeat(64)}`, actor: actor.id },
      confidence: 0.9,
      valid_from: at(0),
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    }) as MemoryItem;
  for (const [i, actor] of ACTORS.entries()) {
    const e = (
      await plane.write(
        { ...actor, source: "model" },
        note(10 + i, actor, `a note ${i}`, "model"),
        at(minute++),
      )
    ).event;
    expect(e.decision, e.reason).toBe("allow");
  }
  const dana = { ...(ACTORS[0] as Actor), source: "user" as const };
  for (const n of [20, 21])
    expect(
      (
        await plane.write(
          dana,
          note(n, dana, "the cache lives in the bucket", "user"),
          at(minute++),
        )
      ).event.decision,
    ).toBe("allow");
  // Dana lints her scope (a run record and its findings) and resolves the
  // duplicate by moving one copy into the team, which its review rule holds.
  const linted = await plane.lint(dana, at(minute++), dana.id, { recordRun: true });
  expect(linted.run?.policy_id).toBe("engram/lint/run");
  const dup = linted.findings.find((f) => f.lint_id === "duplicate");
  expect(dup, "a duplicate finding").toBeDefined();
  const before = allEvents(db);
  const moved = (
    await resolveFinding(
      deps,
      dana,
      dup?.id as string,
      { kind: "edit-scope", scope: "team:a" },
      at(minute++),
    )
  ).event;
  const held = allEvents(db).find((x) => x.id === moved.id);
  expect(held?.item?.status, moved.reason).toBe("candidate");
  const flipMove = {
    ...(held as MemoryEvent),
    item: { ...(held?.item as MemoryItem), status: "active" as const },
  };
  const prior =
    before.filter((x) => x.item_id === dup?.item_id && x.item).at(-1)?.item ?? undefined;
  expect(flagged(dana, prior, flipMove, before)).toBe("review");
  seen.resolveMovesHeld++;
  for (const e of allEvents(db)) replayEvent(state, e);

  for (const step of steps) {
    const history = allEvents(db);
    const t = at(minute++);
    if (step.op === "write") {
      const actor = ACTORS[step.who] as Actor;
      const scope = step.scope === "own" ? actor.id : step.scope;
      const existing = state.get(itemId(step.id));
      const item = {
        id: itemId(step.id),
        class: step.episodic ? "episodic" : "semantic",
        scope,
        owner: step.keepOwner && existing ? existing.owner : actor.id,
        content: CONTENTS[step.content],
        provenance: {
          kind: step.source,
          ref: "r",
          hash: `sha256:${"0".repeat(64)}`,
          actor: actor.id,
        },
        confidence: 0.9,
        valid_from: at(0),
        valid_to: null,
        ttl: null,
        grants: [],
        version: (existing?.version ?? 0) + 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem;
      const { event: e } = await plane.write({ ...actor, source: step.source }, item, t);
      const writeRule = e.policy_id === `profile.knowledge/write/${level(scope)}`;
      if (
        e.decision === "deny" &&
        writeRule &&
        /is not allowed in|are forbidden in/.test(e.reason)
      ) {
        // Refused for its source or class: flipped to allowed, the oracle must flag it.
        const flip = flagged(actor, existing, { ...e, decision: "allow", item }, history);
        expect(flip, `${e.reason} (step ${minute})`).toBeDefined();
        seen[/forbidden/.test(e.reason) ? "classRefused" : "sourceRefused"]++;
        if (["model", "compaction"].includes(step.source)) seen.untrustedRefused++;
      }
      if (e.decision === "allow") seen.writesAllowed++;
      if (
        e.decision === "allow" &&
        writeRule &&
        e.item?.status === "candidate" &&
        e.reason.includes("requires review")
      ) {
        const flip = { ...e, item: { ...e.item, status: "active" as const } };
        expect(flagged(actor, existing, flip, history), e.reason).toBe("review");
        seen.candidatesStored++;
      }
    } else if (step.op === "promote") {
      const actor = { ...(ACTORS[step.who] as Actor), source: "user" as const };
      const source = state.get(itemId(step.id));
      if (source === undefined) continue;
      const target = step.target === "same" ? source.scope : step.target;
      const result = await plane.promote(actor, source.id, target, t, { review: step.review });
      const e = result.event;
      if (e.op === "promote" && e.decision === "allow" && requiresReview(target)) seen.approvals++;
      if (
        e.op === "promote" &&
        e.decision === "deny" &&
        e.policy_id === "engram/promote/reviewer" &&
        /owns item|wrote item/.test(e.reason) &&
        requiresReview(target)
      ) {
        // The version the plane would have landed (evaluatePromotion): in
        // place when the scope and class stay, else a new version, an
        // episodic item becoming semantic.
        const classChange = source.class === "episodic";
        const promoted: MemoryItem =
          target === source.scope && !classChange
            ? { ...source, status: "active", version: source.version + 1 }
            : ({
                ...source,
                class: classChange ? "semantic" : source.class,
                scope: target,
                status: "active",
                version: source.version + 1,
                lineage: [source.id],
                provenance: { ...source.provenance, actor: actor.id },
              } as MemoryItem);
        const flip = { ...e, decision: "allow" as const, item: promoted };
        const { source: _s, ...declared } = actor;
        expect(flagged(declared, source, flip, history), e.reason).toBe("review");
        seen[/owns item/.test(e.reason) ? "ownerRefused" : "writerRefused"]++;
      }
    } else if (step.op === "grant") {
      const item = state.get(itemId(step.id));
      if (item === undefined) continue;
      const owner = ACTORS.find((a) => a.id === item.owner);
      if (owner === undefined) continue;
      const to = (ACTORS[step.to] as Actor).id;
      const grant = { to, class: item.class, mode: "read" as const, expires: at(60 * 24 * 30) };
      const { event: e } = await plane.changeGrants(
        { ...owner, source: "user" },
        item.id,
        { add: [grant] },
        t,
      );
      if (e.decision === "allow" && item.status === "candidate") seen.grantsOnCandidates++;
    } else if (step.op === "lint") {
      const actor = { ...(ACTORS[step.who] as Actor), source: "user" as const };
      const scope = step.scope === "own" ? actor.id : step.scope;
      const report = await plane.lint(actor, t, scope, { recordRun: true });
      if (report.run !== undefined) seen.lintRuns++;
    } else if (step.op === "resolve") {
      const actor = { ...(ACTORS[step.who] as Actor), source: "user" as const };
      const findings = history.filter(
        (e) => e.op === "lint" && e.decision === "allow" && e.item_id !== null,
      );
      const finding = findings[step.pick % Math.max(findings.length, 1)];
      if (finding === undefined) continue;
      const existing = state.get(finding.item_id as string);
      let e: MemoryEvent;
      try {
        e = (
          await resolveFinding(deps, actor, finding.id, ACTIONS[step.action] as FindingAction, t)
        ).event;
      } catch {
        // An unknown, unseen or closed finding refuses with no event.
        continue;
      }
      if (e.decision === "allow") seen.resolvesAllowed++;
      // A move the target's review rule holds as a candidate, flipped to active.
      const full = allEvents(db).find((x) => x.id === e.id);
      if (
        full?.decision === "allow" &&
        full.item?.status === "candidate" &&
        full.reason.includes("requires review")
      ) {
        const flip = { ...full, item: { ...full.item, status: "active" as const } };
        expect(flagged(actor, existing, flip, history), full.reason).toBe("review");
        seen.resolveMovesHeld++;
      }
    } else {
      await plane.read({ ...(ACTORS[step.who] as Actor), source: "user" }, { at: t });
    }
    for (const e of allEvents(db).slice(history.length)) replayEvent(state, e);
  }

  const { report, details } = dogfoodReport(allEvents(db), policy, ACTORS, { landings: true });
  expect(details).toEqual([]);
  expect(report.violations.total).toBe(0);
  db.close();
}

describe("property (card E9.17, E917-2): the report and landingProblem agree with the Plane under the Knowledge profile", () => {
  test("lawful logs report nothing; each flipped refusal the oracle covers is flagged", async () => {
    const seen = Object.fromEntries(SEEN.map((k) => [k, 0])) as Seen;
    await fc.assert(
      fc.asyncProperty(fc.array(arbStep, { minLength: 5, maxLength: 30 }), async (steps) => {
        await run(steps, seen);
      }),
      { numRuns: RUNS, seed: seedFor("knowledge-landings") },
    );
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
  }, 180_000);
});

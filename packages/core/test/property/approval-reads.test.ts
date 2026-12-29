// Card GV59d2 (ADR 0078): the approval queue, a promotion, a refusal, an
// expiry sweep and a batch, read by index, against the same acts as they were
// before the card, a scan of the log each time
// (test/helpers/approvals-before, the code of 38bb0bfc5 verbatim). The same
// random calls run on two logs, one per side; every answer is compared as it
// is given, every actor's list and plan along the way and at the end, and the
// two logs event by event, byte for byte. So an event more, an event less,
// another order, another reason, rule or id fails it, and so does an expiry
// recorded twice or not at all (invariant 10).
//
// What the calls draw: held writes, rewrites that change an item's words or
// give them back, moves of an item to another scope, under a new version or
// the same one, grants, episodic items restated by others (confirmations)
// with other spacing, a byte order mark or another case, staged rows of two
// ingest batches, profile facts, items above some readers' clearance, asks
// into wider scopes, approvals pinned and not, refusals, sweeps, withholds,
// pauses, questions to a person, an offboarding, a role handed over by
// another, evictions, grants given and taken back, a policy whose routes
// change under open requests, agents, an import and a team's own actor, and a
// clock that jumps past expiries and sometimes runs back. Under redaction and under erasure.mode shred, on SQLite and on
// embedded Postgres.
//
// ENGRAM_APPROVAL_READS_RUNS sets the run count (Postgres: backend.runs of it).
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { expect, test } from "vitest";
import { migrate } from "../../src/db/migrate.ts";
import { currentItems } from "../../src/events.ts";
import { ingestRef } from "../../src/ingest.ts";
import {
  acceptBatch,
  approvalQueue,
  batchQueue,
  planBatch,
  rejectBatch,
} from "../../src/plane/approvals.ts";
import { itemEvents } from "../../src/plane/item-events.ts";
import { offboard } from "../../src/plane/offboard.ts";
import { accessTime } from "../../src/plane/read.ts";
import { withholdLookup } from "../../src/plane/withheld.ts";
import { type Actor, createPlane, type Plane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { visibleEvents } from "../../src/visible.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import * as before from "../helpers/approvals-before/approvals.ts";
import { promote as promoteBefore } from "../helpers/approvals-before/promote.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_APPROVAL_READS_RUNS ?? 80);
const SLOW = Math.max(600_000, RUNS * 6_000);

const user = (name: string, memberships: string[], level: Actor["level"] = "person"): Actor => ({
  id: `person:${name}`,
  level,
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const ACTORS: Record<string, Actor> = {
  omar: user("omar", ["team:platform", "role:lead", "org"]),
  ada: user("ada", ["team:platform", "role:lead", "org"]),
  bob: user("bob", ["team:platform", "org"]),
  dana: user("dana", ["team:platform", "org"]),
  // A member of dana's scope: who may be told what of another person's requests.
  sam: user("sam", ["person:dana", "team:platform"]),
  // Reads by grants alone.
  zed: user("zed", []),
};
// A team's own actor, an import of dana's rows, and an agent of omar's.
ACTORS.tia = user("tia", ["team:platform", "role:lead", "org", "person:dana"], "team");
ACTORS.imp = { ...user("imp", []), id: "import:dana", source: "import" };
ACTORS.imp.memberships = ["person:dana", "team:platform"];
ACTORS.bot = { ...(ACTORS.omar as Actor), source: "model" };
ACTORS.danaAgent = { ...(ACTORS.dana as Actor), source: "model" };
const NAMES = Object.keys(ACTORS);
const actor = (name: string) => ACTORS[name] as Actor;

const SCOPES = ["team:platform", "person:dana", "person:omar", "role:lead", "org"] as const;
/** Contents alike under one hash and not another: spacing, a byte order mark, case, and a record. */
const CONTENTS: MemoryItem["content"][] = [
  "the deploy window is Tuesday",
  "the  deploy window\nis Tuesday ",
  "the\uFEFFdeploy window is Tuesday",
  "The deploy window is TUESDAY",
  "releases need two approvals",
  { facet: "tone", key: "register", value: "formal" },
  { facet: "tone", key: "register", value: "plain" },
  { facet: "projects", key: "current", value: "the console" },
];
const SHA = "a".repeat(64);
const BATCHES = ["b1", "b2"] as const;
const HOLDERS = ["person:zed", "person:s*", "person:bob", "person:tia"] as const;

type Step =
  | {
      k: "write";
      n: number;
      who: string;
      scope: (typeof SCOPES)[number];
      cls: "semantic" | "episodic";
      content: number;
      batch: 0 | 1 | 2;
      bump: boolean;
      label: boolean;
      grant: boolean;
      from: number;
    }
  | { k: "promote"; n: number; who: string; to: number; review: boolean; pin: 0 | 1 | 2 }
  | { k: "refuse"; n: number; who: string; to: number; pin: 0 | 1 | 2 }
  | { k: "expire"; who: string; scope: (typeof SCOPES)[number] }
  | { k: "withhold"; n: number; pause: boolean }
  | { k: "ask"; who: string }
  | { k: "answer"; note: boolean }
  | { k: "batch"; accept: boolean; batch: 0 | 1; delegated: boolean; skip: boolean }
  | { k: "list" }
  | { k: "grant"; n: number; add: boolean; to: number; past: boolean }
  | { k: "retain"; who: string; scope: (typeof SCOPES)[number] }
  | { k: "policy"; routes: Routes }
  | { k: "handover" }
  | { k: "offboard" };
type Routes = NonNullable<Policy["approval"]>["routes"] | undefined;

const ITEMS = 6;
const n = fc.integer({ min: 1, max: ITEMS });
const who = fc.constantFrom(...NAMES, "ada", "dana", "dana", "bob");
const pin = fc.constantFrom<0 | 1 | 2>(0, 1, 1, 2);
const arbRoutes: fc.Arbitrary<Routes> = fc.option(
  fc.subarray(
    [
      { scope: "team" as const, approvers: ["role:lead", "person:bob"], expires_after: 3_600 },
      { scope: "person" as const, approvers: ["owner"], expires_after: 86_400 },
      { scope: "org" as const, approvers: ["role:lead"], expires_after: 600 },
      { scope: "role" as const, approvers: ["person:ada"] },
    ],
    { minLength: 1 },
  ),
  { nil: undefined, freq: 5 },
);
const arbStep: fc.Arbitrary<Step & { dt: number }> = fc
  .tuple(
    fc.oneof(
      {
        weight: 9,
        arbitrary: fc.record({
          k: fc.constant("write" as const),
          n,
          who,
          scope: fc.constantFrom(...SCOPES, "team:platform", "person:dana", "person:dana"),
          cls: fc.constantFrom("semantic" as const, "semantic" as const, "episodic" as const),
          content: fc.integer({ min: 0, max: CONTENTS.length - 1 }),
          batch: fc.constantFrom<0 | 1 | 2>(0, 1, 2),
          bump: fc.boolean(),
          label: fc.integer({ min: 0, max: 4 }).map((x) => x === 0),
          grant: fc.integer({ min: 0, max: 3 }).map((x) => x === 0),
          from: fc.integer({ min: 0, max: ITEMS }),
        }),
      },
      {
        weight: 8,
        arbitrary: fc.record({
          k: fc.constant("promote" as const),
          n,
          who,
          to: fc.integer({ min: 0, max: SCOPES.length + 4 }),
          review: fc.constantFrom(true, true, false),
          pin,
        }),
      },
      {
        weight: 4,
        arbitrary: fc.record({
          k: fc.constant("refuse" as const),
          n,
          who,
          to: fc.integer({ min: 0, max: SCOPES.length }),
          pin,
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          k: fc.constant("expire" as const),
          who,
          scope: fc.constantFrom(...SCOPES),
        }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          k: fc.constant("withhold" as const),
          n,
          pause: fc.integer({ min: 0, max: 3 }).map((x) => x === 0),
        }),
      },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("ask" as const), who }) },
      {
        weight: 1,
        arbitrary: fc.record({ k: fc.constant("answer" as const), note: fc.boolean() }),
      },
      {
        weight: 2,
        arbitrary: fc.record({
          k: fc.constant("batch" as const),
          accept: fc.boolean(),
          batch: fc.constantFrom<0 | 1>(0, 1),
          delegated: fc.boolean(),
          skip: fc.boolean(),
        }),
      },
      { weight: 2, arbitrary: fc.record({ k: fc.constant("list" as const) }) },
      {
        weight: 4,
        arbitrary: fc.record({
          k: fc.constant("grant" as const),
          n,
          add: fc.boolean(),
          to: fc.integer({ min: 0, max: HOLDERS.length - 1 }),
          past: fc.boolean(),
        }),
      },
      {
        weight: 3,
        arbitrary: fc.record({
          k: fc.constant("retain" as const),
          who,
          scope: fc.constantFrom(...SCOPES),
        }),
      },
      { weight: 2, arbitrary: fc.record({ k: fc.constant("policy" as const), routes: arbRoutes }) },
      { weight: 1, arbitrary: fc.record({ k: fc.constant("handover" as const) }) },
      {
        weight: 1,
        arbitrary: fc.record({ k: fc.constant("offboard" as const) }),
      },
    ),
    fc.constantFrom(0, 0, 60, 600, 3_600, 90_000, -30, -4_000),
  )
  .map(([s, dt]) => ({ ...s, dt }));

/**
 * What a log starts with: items of one team, most of them one sentence said
 * by several people as an episode, so that confirmations, approvals and
 * widenings have something to act on. Without it 150 runs held no promotion
 * into another scope at all.
 */
const arbStart: fc.Arbitrary<(Step & { dt: number })[]> = fc.array(
  fc
    .record({
      k: fc.constant("write" as const),
      n,
      who: fc.constantFrom("omar", "ada", "bob", "dana"),
      scope: fc.constantFrom(
        "team:platform" as const,
        "team:platform" as const,
        "role:lead" as const,
      ),
      cls: fc.constantFrom("semantic" as const, "episodic" as const, "episodic" as const),
      content: fc.constantFrom(0, 0, 0, 1, 2, 4),
      batch: fc.constantFrom<0 | 1 | 2>(0, 0, 1, 2),
      bump: fc.boolean(),
      label: fc.constant(false),
      grant: fc.boolean(),
      from: fc.constantFrom(0, 0, 0, 1),
    })
    .map((s) => ({ ...s, dt: 0 })),
  { minLength: 3, maxLength: 8 },
);

/** An episode two people said, promoted on that alone, and then once more beside what it became: rare by chance. */
const said2 = (n: number, who: string) => ({
  ...{ k: "write" as const, n, who, scope: "role:lead" as const, cls: "episodic" as const },
  ...{ content: 0, batch: 0 as const, bump: false, label: false, grant: false, from: 0, dt: 0 },
});
const alone = (n: number, who: string) => ({
  ...{ k: "promote" as const, n, who, to: 3, review: false, pin: 0 as const, dt: 60 },
});
const CONFIRMED: (Step & { dt: number })[] = [
  said2(1, "omar"),
  said2(2, "ada"),
  alone(2, "omar"),
  alone(1, "ada"),
  { k: "list", dt: 0 },
];

const later = (from: string, seconds: number) =>
  new Date(Date.parse(from) + seconds * 1000).toISOString().replace(".000Z", "Z");

/**
 * A request left open by a move under the same version, closed in the scope
 * the item went to, before the item came back and its owner was offboarded.
 */
const went = (scope: "person:dana" | "team:platform", bump: boolean) => ({
  ...{ k: "write" as const, n: 1, who: "dana", scope, cls: "semantic" as const },
  ...{ content: 0, batch: 0 as const, bump, label: false, grant: false, from: 0, dt: 60 },
});
const AWAY: (Step & { dt: number })[] = [
  went("person:dana", false),
  went("team:platform", false),
  { k: "list", dt: 0 },
  went("team:platform", true),
  went("team:platform", true),
  { k: "list", dt: 0 },
  went("person:dana", false),
  { k: "list", dt: 0 },
  { k: "offboard", dt: 0 },
  { k: "list", dt: 0 },
];

/** Three approvals into a team that holds two, so that the third evicts one, and what is then asked of the evicted. */
const said3 = (n: number, content: number) => ({
  ...{ k: "write" as const, n, who: "omar", scope: "team:platform" as const },
  ...{ cls: "semantic" as const, content, batch: 0 as const, bump: false, label: false },
  ...{ grant: false, from: 0, dt: 60 },
});
const taken = (n: number) => ({
  ...{ k: "promote" as const, n, who: "ada", to: 0, review: true, pin: 0 as const, dt: 60 },
});
const FULL: (Step & { dt: number })[] = [
  ...[said3(1, 0), said3(2, 3), said3(3, 4), taken(1), taken(2), taken(3)],
  { k: "list", dt: 0 },
  ...[taken(1), taken(2), taken(3)],
  { k: "list", dt: 0 },
];

function policyOf(routes: Routes, shred: boolean) {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({
      ...r,
      allowed_sources: [...r.allowed_sources, "import" as const],
      forbidden_classes: [],
      requires_review: r.scope !== "role",
    })),
    retention: [
      // Every item is 24 days old at the start, so a team's own expire a day into the run.
      { scope: "team", class: "semantic", ttl: 2_200_000, budget: 2, eviction: "recency" },
      { scope: "role", class: "semantic", ttl: null, budget: 2, eviction: "manual" },
      { scope: "org", class: "semantic", ttl: null, budget: 1, eviction: "utility" },
    ],
    promotion: { ...base.promotion, episodic_to_semantic: { confirmations: 2, or_review: true } },
    sensitivity: {
      categories: ["general"],
      clearance: [
        { reader: "person", reach: { general: "private" } },
        { reader: "team", reach: { general: "private" } },
      ],
    },
    ...(routes === undefined ? {} : { approval: { routes } }),
    ...(shred ? { erasure: { mode: "shred" } } : {}),
  } as Policy;
}

interface Side {
  deps: PlaneDeps;
  plane: Plane;
  batch: Pick<typeof before, "planBatch" | "acceptBatch" | "rejectBatch" | "batchQueue">;
}

function side(backend: Backend, policy: Policy, shred: boolean, old: boolean): Side {
  const db = backend.open();
  migrate(db);
  let ids = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++ids),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d2-reads" }) } : {}),
  };
  const plane = createPlane(deps);
  if (!old) return { deps, plane, batch: { planBatch, acceptBatch, rejectBatch, batchQueue } };
  const was: Plane = {
    ...plane,
    promote: async (a, i, to, at, options) => promoteBefore(deps, a, i, to, at, options),
    refuse: async (a, i, reason, at, options) => before.refuse(deps, a, i, reason, at, options),
    approvals: (a, at) => before.approvals(deps, a, at),
    expireRequests: async (a, scope, at) => before.expireRequests(deps, a, scope, at),
  };
  return { deps, plane: was, batch: before };
}

/** What a call answers, or the words it throws with. */
const said = async (fn: () => unknown): Promise<string> => {
  try {
    return JSON.stringify(await fn()) ?? "nothing";
  } catch (e) {
    return `threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`;
  }
};

const tally = {
  approved: 0,
  widened: 0,
  confirmed: 0,
  duplicates: 0,
  expired: 0,
  refused: 0,
  moved: 0,
  erased: 0,
  listed: 0,
  hidden: 0,
  batched: 0,
  evicted: 0,
  regranted: 0,
  rerouted: 0,
  handed: 0,
};

async function step(s: Step, at: string, on: Side): Promise<string> {
  const { plane, deps, batch } = on;
  const now = (i: number) => currentItems(deps.db).find((x) => x.id === id(i));
  // Mostly an item the log holds, a promotion's new version among them; else the bare number.
  const held = (i: number) => {
    const all = currentItems(deps.db).sort((x, y) => (x.id < y.id ? -1 : 1));
    return i === ITEMS ? undefined : all[i % Math.max(1, all.length)];
  };
  switch (s.k) {
    case "write": {
      const was = now(s.n);
      const a = actor(s.who);
      const { category: _c, sensitivity: _s, ...plain } = item(s.n);
      const next = {
        ...plain,
        scope: s.scope,
        owner: s.scope === "person:dana" || s.scope === "person:omar" ? s.scope : a.id,
        class: s.cls,
        content: CONTENTS[s.content],
        version: was === undefined ? 1 : was.version + (s.bump ? 1 : 0),
        lineage: s.from > 0 && s.from !== s.n ? [id(s.from)] : [],
        ...(s.label ? { sensitivity: "sensitive", category: "general", schema_version: 2 } : {}),
        grants: s.grant
          ? [
              {
                to: "person:zed",
                class: s.cls,
                mode: "read",
                expires: later(AT, 40 * 86_400),
              },
            ]
          : [],
        provenance: {
          ...plain.provenance,
          actor: a.id,
          ref:
            s.batch === 0
              ? "doc/1"
              : ingestRef({
                  batch: BATCHES[s.batch - 1] as string,
                  source: s.content % 2 === 0 ? "codex" : "pi",
                  sha256: SHA,
                  locator: `line ${s.n}`,
                }),
        },
      } as MemoryItem;
      return said(() => plane.write(a, next, at));
    }
    case "promote": {
      const was = held(s.n);
      const to = SCOPES[s.to] ?? (s.to % 2 === 0 ? "org" : (was?.scope ?? "org"));
      const version = was === undefined ? 1 : was.version + (s.pin === 2 ? 1 : 0);
      return said(() =>
        plane.promote(actor(s.who), was?.id ?? id(s.n), to, at, {
          review: s.review,
          ...(s.pin === 0 ? {} : { reviewedVersion: version }),
        }),
      );
    }
    case "refuse": {
      const was = held(s.n);
      const to = SCOPES[s.to];
      const version = was === undefined ? 1 : was.version + (s.pin === 2 ? 1 : 0);
      return said(() =>
        plane.refuse(actor(s.who), was?.id ?? id(s.n), `no, said ${s.who}`, at, {
          ...(to === undefined ? {} : { target: to }),
          ...(s.pin === 0 ? {} : { reviewedVersion: version }),
        }),
      );
    }
    case "expire":
      return said(() => plane.expireRequests(actor(s.who), s.scope, at));
    case "withhold":
      return said(() =>
        s.pause
          ? plane.pause(actor("dana"), at)
          : plane.withhold(
              actor("dana"),
              s.n % 3 === 0 ? { facet: "tone" } : { item_id: id(s.n) },
              at,
            ),
      );
    case "ask":
      return said(() =>
        plane.askPerson(actor(s.who), "person:dana", `which team owns it, asks ${s.who}`, at),
      );
    case "answer": {
      const open = (await on.plane.approvals(actor("dana"), at)).find((r) => r.ask !== undefined);
      if (open === undefined) return "no question";
      return said(() =>
        s.note
          ? plane.answerAsk(actor("dana"), open.item_id, { note: "the platform team" }, at)
          : plane.refuse(actor("dana"), open.item_id, "not now", at),
      );
    }
    case "batch": {
      const filter = { batch: BATCHES[s.batch] };
      const dana = actor("dana");
      const plan = await said(() => batch.planBatch(deps, dana, filter, at));
      if (plan.startsWith("threw")) return plan;
      const p = JSON.parse(plan) as ReturnType<typeof planBatch>;
      const targets = [...p.will, ...p.cannot]
        .slice(s.skip ? 1 : 0)
        .map((e) => ({ item_id: e.item_id, version: e.version, target: e.target }));
      const planned =
        targets.length > 0 ? targets : [{ item_id: id(1), version: 1, target: "org" }];
      const how = { delegated: s.delegated };
      const done = await said(() =>
        s.accept
          ? batch.acceptBatch(on.plane, deps, dana, { ...filter, planned }, at, how)
          : batch.rejectBatch(on.plane, deps, dana, { ...filter, planned, reason: "no" }, at, how),
      );
      // Acted on again: every request is closed now, one deny event each.
      const again = await said(() =>
        batch.acceptBatch(on.plane, deps, dana, { ...filter, planned }, at, how),
      );
      return `${plan}\n${done}\n${again}`;
    }
    case "grant": {
      const was = held(s.n);
      const given = was?.grants[0];
      const owner = NAMES.map(actor).find((x) => x.id === was?.owner && x.source === "user");
      const grant = {
        to: HOLDERS[s.to] as string,
        class: was?.class ?? "semantic",
        mode: "read" as const,
        expires: later(at, s.past ? 30 : 40 * 86_400),
      };
      const change = s.add || given === undefined ? { add: [grant] } : { remove: [given] };
      return said(() => plane.changeGrants(owner ?? actor("omar"), was?.id ?? id(s.n), change, at));
    }
    case "retain":
      return said(() => plane.retain(actor(s.who), s.scope, at));
    case "policy": {
      const { approval: _routes, ...rest } = deps.policy;
      deps.policy = {
        ...rest,
        ...(s.routes === undefined ? {} : { approval: { routes: s.routes } }),
      };
      return "the policy's routes changed";
    }
    case "handover": {
      const roles = [{ scope: "role:lead", successor: "person:ada" }];
      return said(() => offboard(deps, actor("omar"), { person: "person:omar", roles }, at));
    }
    case "list":
      return lists(on, at);
    case "offboard":
      return said(() => offboard(deps, actor("dana"), { person: "person:dana", roles: [] }, at));
  }
}

/** Everything the queue answers, to everyone. */
async function lists(on: Side, at: string): Promise<string> {
  const out: string[] = [];
  for (const name of NAMES) {
    out.push(await said(() => on.plane.approvals(actor(name), at)));
    for (const filter of [{ batch: "b1" }, { facet: "tone" as const }, { source: "pi" }]) {
      out.push(await said(() => on.batch.planBatch(on.deps, actor(name), filter, at)));
      out.push(await said(() => on.batch.batchQueue(on.deps, actor(name), at, filter)));
    }
  }
  return out.join("\n");
}

const PROPERTY =
  "the queue and every act on it, read by index, are those the scans gave, byte for byte";

forEachBackend((backend) => {
  test(
    PROPERTY,
    async () => {
      await fc.assert(
        fc.asyncProperty(
          arbRoutes,
          fc.boolean(),
          fc
            .tuple(arbStart, fc.array(arbStep, { minLength: 8, maxLength: 34 }))
            .map(([start, steps]) => [...start, ...steps]),
          async (routes, shred, steps) => {
            const policy = policyOf(routes, shred);
            const [is, was] = [
              side(backend, policy, shred, false),
              side(backend, policy, shred, true),
            ];
            try {
              let at = AT;
              for (const [i, s] of steps.entries()) {
                at = later(at, s.dt);
                const [a, b] = [await step(s, at, is), await step(s, at, was)];
                expect(a, `step ${i}, ${JSON.stringify(s)}`).toBe(b);
              }
              // Past every expiry: a sweep of each scope, then a second that finds nothing.
              for (const end of [at, later(at, 100_000), later(at, 100_000)]) {
                expect(await lists(is, end)).toBe(await lists(was, end));
                for (const scope of SCOPES)
                  for (const name of ["ada", "dana", "omar"])
                    expect(await said(() => is.plane.expireRequests(actor(name), scope, end))).toBe(
                      await said(() => was.plane.expireRequests(actor(name), scope, end)),
                    );
              }
              const [log, old] = [is.plane.events(), was.plane.events()];
              expect(log.length).toBe(old.length);
              for (const [i, e] of log.entries())
                expect(JSON.stringify(e), `event ${i}`).toBe(JSON.stringify(old[i]));

              // The requests an actor is given alone are those of the whole list.
              const last = later(at, 100_000);
              const now = is.deps.policy;
              const every = approvalQueue(now, log, last);
              tally.listed += every.length;
              const items = new Map(currentItems(is.deps.db).map((x) => [x.id, x]));
              const view = {
                policy: now,
                at: accessTime(is.deps.db, last),
                current: (x: string) => items.get(x),
                withheld: withholdLookup(is.deps.db, accessTime(is.deps.db, last), now),
              };
              tally.rerouted += steps.filter((s) => s.k === "policy").length;
              for (const name of NAMES) {
                const list = await is.plane.approvals(actor(name), last);
                tally.hidden += every.length - list.length;
                const seen = visibleEvents(actor(name), log, view);
                for (const x of [...items.keys(), id(777)].slice(0, 12)) {
                  expect(await is.plane.approvals(actor(name), last, [x])).toEqual(
                    list.filter((r) => r.item_id === x),
                  );
                  // One item's timeline is the timeline's own events of it.
                  expect(itemEvents(is.deps, actor(name), x, last)).toEqual(
                    seen.filter((e) => e.item_id === x),
                  );
                }
              }
              for (const e of log) {
                if (e.policy_id === "engram/approval/expired") tally.expired++;
                if (e.policy_id === "engram/approval/refused") tally.refused++;
                if (e.policy_id === "engram/promote/duplicate") tally.duplicates++;
                if (e.policy_id === "engram/offboard/erase") tally.erased++;
                if (e.policy_id === "engram/approval/closed") tally.batched++;
                if (e.op === "evict" && e.decision === "allow") tally.evicted++;
                if (e.op === "update" && e.decision === "allow") tally.regranted++;
                if (e.policy_id === "engram/offboard/handover") tally.handed++;
                if (e.op === "promote" && e.decision === "allow") {
                  tally.approved++;
                  if (e.scope_from !== e.scope_to) tally.widened++;
                  if (e.policy_id.endsWith("/episodic-to-semantic")) tally.confirmed++;
                }
              }
              const scopes = new Map<string, string>();
              for (const e of log)
                if (e.item && e.decision === "allow") {
                  const had = scopes.get(e.item.id);
                  if (had !== undefined && had !== e.item.scope) tally.moved++;
                  scopes.set(e.item.id, e.item.scope);
                }
            } finally {
              is.deps.db.close();
              was.deps.db.close();
            }
          },
        ),
        {
          numRuns: backend.runs(RUNS),
          seed: seedFor(PROPERTY),
          examples: [
            [undefined, false, CONFIRMED],
            [undefined, true, CONFIRMED],
            [undefined, false, FULL],
            [undefined, true, FULL],
            [undefined, false, AWAY],
            [undefined, true, AWAY],
          ],
        },
      );
      // What the cases held, so that none of them is a claim about nothing.
      for (const count of Object.values(tally))
        expect(count, JSON.stringify(tally)).toBeGreaterThan(0);
    },
    SLOW,
  );
});

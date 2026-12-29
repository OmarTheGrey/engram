// Plane.lint (card L1, ADR 0008): runs the deterministic lints the policy's
// `lints.enabled` names over one scope and records every finding as one
// `lint` event. The lints themselves are pure (lint/det.ts); this file reads
// their inputs from the log and appends their findings. A lint event changes
// no item: applyEvent ignores op `lint`, so the projection and its replay are
// the same with or without them.
//
// The model-based lints (card L3, lint/model.ts) run here too, after the
// deterministic ones, when the plane was built with a lint model
// (PlaneDeps.lintModel: the injected ModelCall, its model and the config's
// seed); without one they do not run, whatever the policy enables. Their
// findings are recorded exactly as the deterministic ones, with the call's
// usage on the event (ADR 0017), and every unit they sent is returned in the
// report's `judgments`, refusals and malformed replies included, which are not
// findings and append no event, and so are flags the quote check of
// `lints.model.evidence` downgrades to `ungrounded` (card L9, lint/evidence.ts).
//
// The NLI tier of the contradiction lint (card L7, lint/nli.ts) runs before
// the model-based lints when the policy lists both `contradiction-nli` and
// `contradiction` and the plane was built with an NLI scorer
// (PlaneDeps.lintNli): it flags the pairs
// scored at or above the policy's upper threshold, drops those below the
// lower, and only the pairs between them reach the model contradiction lint;
// without a lint model those pairs are not judged at all.
// Its findings are tier `model` (a local model scored them) with lint id
// `contradiction-nli`, and its judgments are returned in the report's `nli`.
// Without the id or the scorer nothing changes. The calls are made inside the lint's queue
// slot, one at a time, and nothing is appended until every call has returned,
// so a failed call leaves the log as it was.
//
// Which items a finding may name or describe is the read filter (card L8):
// an item Plane.read would not return the actor at `at` reads as absent
// (lint/det.ts). The registered H3 runs were measured under the reach card L1
// gave the lints, scope or a live grant whatever the item's status or
// validity (readableAt), so `reach: "scope-registered"` keeps it for them and
// for nothing else; every product surface takes the default.
//
// MemoryEvent has no lint_id, severity or evidence field (a schema change is
// its own PR, AGENTS.md rule 5), so the event carries them in `reason`, and
// its policy_id is `<policy>/lint/<lint_id>`. A finding's id is its event's id.
//
// A run record (card E8.7, ADR 0055): with `recordRun`, an allowed lint also
// appends, before its findings and in the same transaction, one `lint` event
// with no item under `engram/lint/run` naming the scope and the lints that
// ran, so a clean run leaves a trace and the findings projection
// (plane/findings.ts) closes an earlier finding the run no longer reports.
// Off unless asked: only the HTTP route asks (every product surface lints
// through it), and the registered research call sites never do, so their
// logs and results are unchanged.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { appendEvent, erases } from "../events.ts";
import { itemsById, projectedInScope } from "../items.ts";
import {
  type DetFinding,
  isDeterministicLint,
  type LintContext,
  lintScope,
  refItemId,
} from "../lint/det.ts";
import {
  isModelLint,
  type ModelJudgment,
  type ModelLintSetup,
  type ModelLintUnit,
  modelLintUnits,
  runModelLints,
} from "../lint/model.ts";
import { NLI_LINT_ID, type NliJudgment, nliThresholds, runNliTier } from "../lint/nli.ts";
import type { ModelUsage } from "../model.ts";
import type { PlaneDeps } from "../plane.ts";
import { evaluateRead, readableAt, readableScope } from "../policy/evaluate.ts";
import { type LintFinding, type MemoryEvent, type MemoryItem, Scope } from "../schema.ts";
import { logHead } from "./commit.ts";
import { inWriteQueue } from "./queue.ts";
import { withholdLookup } from "./withheld.ts";

/**
 * The policy id of a lint refused because the actor may not read the scope:
 * not a member of it, or a member whose level the policy's read matrix
 * forbids from reading its level (readableScope, the gate Plane.read applies).
 */
export const LINT_MEMBERSHIP_ID = "engram/lint/membership";

/** The policy id of a lint run's record (card E8.7): which lints ran over which scope. */
export const LINT_RUN_ID = "engram/lint/run";

/** A run record's reason: `lint run over <scope>: <lint id>, <lint id>` (or `none`). */
export const lintRunReason = (scope: string, lintIds: readonly string[]) =>
  `lint run over ${scope}: ${lintIds.length === 0 ? "none" : lintIds.join(", ")}`;

/** The lint ids a run record's reason names, or null when the reason is not one. */
export function lintRunIds(reason: string): string[] | null {
  const m = /^lint run over \S+: (.*)$/.exec(reason);
  if (m === null) return null;
  const ids = (m[1] as string).trim();
  return ids === "none" ? [] : ids.split(", ");
}

/**
 * Which items Plane.lint's findings may name or describe, and its lints take
 * as their subject (card L8):
 *
 * - `read-filter`, the default: what Plane.read's filter (evaluateRead)
 *   admits for the actor at the lint time; a candidate, a retired item, one
 *   past its ttl or outside its validity window reads as absent.
 * - `scope-registered`: what the actor could read by scope or a live grant,
 *   whatever its status or validity (readableAt), the reach the registered
 *   H3 runs and their committed results were measured under. Only the
 *   registered research call sites pass it.
 */
export type LintReach = "read-filter" | "scope-registered";

/** How Plane.lint runs; every field optional. */
export interface LintOptions {
  /** Which items a finding may name or describe; `read-filter` unless given. */
  reach?: LintReach;
  /**
   * Append a run record (`engram/lint/run`) naming the scope and the lints
   * that ran, before the findings (card E8.7); off unless true.
   */
  recordRun?: boolean;
}

/** What a lint of one scope did (Plane.lint). */
export interface LintReport {
  /** `deny` when the actor may not read the scope; nothing was linted. */
  decision: "allow" | "deny";
  /** Every finding, in lint order then item id; empty when denied or clean. */
  findings: LintFinding[];
  /** The events of the findings, one `lint` per finding in finding order, or the one deny. */
  events: MemoryEvent[];
  /**
   * The run record the call appended before its findings when asked
   * (`recordRun`, card E8.7); absent otherwise, and on a deny.
   */
  run?: MemoryEvent;
  /**
   * Every unit the model-based lints sent and what its reply said (card L3),
   * in run order; present only when the plane has a lint model and the actor
   * may read the scope.
   */
  judgments?: ModelJudgment[];
  /**
   * Every pair the NLI tier scored and its band (card L7), in pair order;
   * present only when the policy enables `contradiction-nli`, the plane has an
   * NLI scorer and the actor may read the scope.
   */
  nli?: NliJudgment[];
}

/**
 * `found` less every finding about an item an offboarding erased after
 * `head`, or whose message or evidence names one, its id or the content hash
 * of the version the lint read: the model lints are awaited between the
 * snapshot and the commit, and an erasure's redaction (ADR 0010) would not
 * reach a finding appended after it. Call it inside the commit's transaction.
 */
function withoutErased<F extends { item_id: string | null; message: string; evidence: string[] }>(
  db: Db,
  ctx: LintContext,
  found: F[],
  head: number,
): F[] {
  const erased = db
    .prepare(
      "SELECT item_id, body FROM events WHERE seq > ? AND op = 'retire' AND item_id IS NOT NULL",
    )
    .all(head)
    .map((r) => parseEvent(db, r.body))
    .filter(erases)
    .map((e) => e.item_id as string);
  if (erased.length === 0) return found;
  const traces = erased.flatMap((itemId) => {
    const read = ctx.items.get(itemId);
    return read ? [itemId, strictContentHash(read.content)] : [itemId];
  });
  return found.filter(
    (f) =>
      !(f.item_id !== null && erased.includes(f.item_id)) &&
      !traces.some((t) => f.message.includes(t) || f.evidence.some((x) => x.includes(t))),
  );
}

/**
 * The items a lint of `scope` reads, by id: every item of the scope, by the
 * scope index, and the items their provenance refs and lineages name, by their
 * key (card GV59d4). No lint asks about any other, and each picks the scope's
 * own out by their scope.
 */
function lintedItems(db: Db, scope: string): Map<string, MemoryItem> {
  const items = new Map(projectedInScope(db, scope).map((i) => [i.id, i]));
  const named = [...items.values()].flatMap((i) => {
    const ref = refItemId(i.provenance.ref);
    return ref === null ? i.lineage : [ref, ...i.lineage];
  });
  const elsewhere = itemsById(
    db,
    named.filter((id) => !items.has(id)),
  );
  for (const [id, item] of elsewhere) items.set(id, item);
  return items;
}

/**
 * The event that last retired a retired item, as the log stood at `head`: one
 * seek of the item's events, made when a lint asks (card GV59d4), where the
 * whole log was read for it. Asked about an item that is not retired it asks
 * nothing, since no lint reads the answer then.
 */
function retirements(
  db: Db,
  items: ReadonlyMap<string, MemoryItem>,
  head: number,
): LintContext["retiredBy"] {
  const asked = new Map<string, { op: string; policy_id: string } | undefined>();
  const last = (id: string) => {
    const row = db
      .prepare(
        "SELECT op, body FROM events WHERE item_id = ? AND seq <= ? AND decision = 'allow' AND op IN ('retire', 'evict') ORDER BY seq DESC LIMIT 1",
      )
      .get(id, head);
    if (row === undefined) return undefined;
    return { op: String(row.op), policy_id: parseEvent(db, row.body).policy_id };
  };
  return {
    get: (id) => {
      if (items.get(id)?.status !== "retired") return undefined;
      if (!asked.has(id)) asked.set(id, last(id));
      return asked.get(id);
    },
  };
}

/** What the lints of `scope` read, as `actor` at `at`: its items and those they name, their retirements and the actor's reach. */
function lintContext(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
  scope: string,
  reach: LintReach,
): LintContext {
  const { db, policy } = deps;
  // An item a withhold in force keeps from the actor (card TW11) is out of
  // its reach under either reach; with none in force, `held` is false.
  const withheld = withholdLookup(db, at, policy);
  const held = (item: MemoryItem) => withheld?.(actor, item) === true;
  const canAccess = (item: MemoryItem) => readableAt(policy, actor, item, at) && !held(item);
  // Read before the items, so an item retired since is given no rule it did not have.
  const head = logHead(db);
  const items = lintedItems(db, scope);
  return {
    policy,
    at,
    items,
    retiredBy: retirements(db, items, head),
    canReach:
      reach === "scope-registered"
        ? canAccess
        : (item: MemoryItem) => evaluateRead(policy, actor, item, at).admitted && !held(item),
    dated: (item: MemoryItem) => {
      if (item.status !== "active" || held(item)) return false;
      const { check } = evaluateRead(policy, actor, item, at);
      // An expired item is refused before access is judged; outside-validity only after it passes.
      return check === "outside-validity" || (check === "expired" && canAccess(item));
    },
  };
}

/**
 * The reach `options` names: `read-filter` when `options` or its `reach` is
 * absent (undefined). Options that are not a plain object (null, a string,
 * an array) and a reach that is not one of the two names (null included)
 * are refused with InvalidCallError (review L8-1).
 */
function lintReach(options: LintOptions | undefined, method: string): LintReach {
  if (options === undefined) return "read-filter";
  if (typeof options !== "object" || options === null || Array.isArray(options))
    throw new InvalidCallError(
      `${method}: invalid options ${JSON.stringify(options)}; expected an object such as { reach: "read-filter" }`,
    );
  const record: unknown = options.recordRun;
  if (record !== undefined && typeof record !== "boolean")
    throw new InvalidCallError(
      `${method}: invalid recordRun ${JSON.stringify(record)}; expected true or false`,
    );
  const reach: unknown = options.reach;
  if (reach === undefined) return "read-filter";
  if (reach !== "read-filter" && reach !== "scope-registered")
    throw new InvalidCallError(
      `${method}: invalid reach ${JSON.stringify(reach)}; expected read-filter or scope-registered`,
    );
  return reach;
}

/**
 * The units Plane.lint's model-based lints would send over `scope` at `at`
 * as `actor` under the policy's `lints.enabled`, with `model` and `seed`
 * (card L3), under the reach `options` names (LintReach, as Plane.lint): what
 * a count of a lint run's calls counts. Calls no model,
 * appends nothing and does not queue; an actor who may not read the scope
 * would be refused, so it gets none.
 */
export function planModelLints(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
  scope: string,
  setup: Omit<ModelLintSetup, "call">,
  options?: LintOptions,
): ModelLintUnit[] {
  checkCall(actor, at, "lint");
  const reach = lintReach(options, "planModelLints");
  if (!readableScope(deps.policy, actor, scope)) return [];
  return modelLintUnits(
    lintContext(deps, actor, at, scope, reach),
    scope,
    deps.policy.lints.enabled,
    setup,
  );
}

/**
 * Plane.lint: lints `scope` at `at` as `actor`, in the write queue so no
 * write interleaves. An actor who may not read the scope, by membership or
 * by the read matrix, is refused with one deny event (op lint, no item,
 * `engram/lint/membership`), so a lint never shows ids, hashes or refs of
 * items Plane.read would not return (invariant 1). Inside the scope a finding
 * names or describes only what the reach `options` names admits (LintReach;
 * the read filter unless given). An invalid actor, time, scope or reach is
 * refused with InvalidCallError before the log is touched.
 */
export function lint(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  scope: string,
  options?: LintOptions,
): Promise<LintReport> {
  checkCall(actor, at, "lint");
  if (!Scope.safeParse(scope).success)
    throw new InvalidCallError(
      `Plane.lint: invalid scope ${JSON.stringify(scope)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  const reach = lintReach(options, "Plane.lint");
  const recordRun = options?.recordRun === true;
  return inWriteQueue(deps.db, () => run(deps, actor, at, scope, reach, recordRun));
}

async function run(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  scope: string,
  reach: LintReach,
  recordRun = false,
): Promise<LintReport> {
  const { db, newId, policy } = deps;
  const base = {
    ts: at,
    op: "lint" as const,
    actor: actor.id,
    scope_from: null,
    scope_to: scope,
    schema_version: 1 as const,
  };
  if (!readableScope(policy, actor, scope)) {
    const denied = appendEvent(db, {
      ...base,
      id: newId(),
      item_id: null,
      decision: "deny",
      reason: actor.memberships.includes(scope)
        ? `${actor.id} may not read ${scope}: the read matrix does not let a ${actor.level} reader read ${scope.split(":")[0]} scopes; only a member who may read it may lint it`
        : `${actor.id} is not a member of ${scope} and may not read it; only a member who may read it may lint it`,
      policy_id: LINT_MEMBERSHIP_ID,
    });
    return { decision: "deny", findings: [], events: [denied] };
  }
  // The head before the snapshot: an erasure committed after it, on any
  // handle, drops the findings that name what it erased (review of PR #50).
  const head = logHead(db);
  const ctx = lintContext(deps, actor, at, scope, reach);
  const found: (DetFinding & { tier: LintFinding["tier"]; usage?: ModelUsage })[] = lintScope(
    ctx,
    scope,
    policy.lints.enabled,
  ).map((f) => ({ ...f, tier: "deterministic" }));
  let judgments: ModelJudgment[] | undefined;
  let nli: NliJudgment[] | undefined;
  // Units of the contradiction lint the NLI tier kept for the model; null: no tier ran.
  let band: Set<string> | null = null;
  // The tier is a part of the contradiction lint (ADR 0048): without that lint
  // enabled it does not run (review L7-6).
  if (
    deps.lintNli !== undefined &&
    policy.lints.enabled.includes(NLI_LINT_ID) &&
    policy.lints.enabled.includes("contradiction")
  ) {
    const tier = await runNliTier(ctx, scope, deps.lintNli, nliThresholds(policy));
    nli = tier.judgments;
    band = tier.band;
    found.push(...tier.findings.map((f) => ({ ...f, tier: "model" as const })));
  }
  if (deps.lintModel !== undefined) {
    const { call, model, seed } = deps.lintModel;
    const kept = band;
    const units = modelLintUnits(ctx, scope, policy.lints.enabled, { model, seed }).filter(
      (u) => kept === null || u.lint_id !== "contradiction" || kept.has(u.unit),
    );
    const ran = await runModelLints(units, call);
    judgments = ran.judgments;
    found.push(...ran.findings.map((f) => ({ ...f, tier: "model" as const })));
  }
  // The lints that ran: the deterministic ones always, the NLI tier and the
  // model ones only when they ran, and a model lint only when every unit it
  // sent was judged (a pass or a flag): a refused, malformed or ungrounded
  // reply judged nothing, so the record must not clear that lint's earlier
  // findings (card E8.7, verification V-3).
  const unjudged = new Set(
    (judgments ?? [])
      .filter((j) => j.outcome !== "pass" && j.outcome !== "flag")
      .map((j) => j.lint_id as string),
  );
  const ran = policy.lints.enabled.filter(
    (id) =>
      isDeterministicLint(id) ||
      (id === NLI_LINT_ID && nli !== undefined) ||
      (isModelLint(id) && judgments !== undefined && !unjudged.has(id)),
  );
  const committed = db.transaction(() => {
    const record = recordRun
      ? [
          appendEvent(db, {
            ...base,
            id: newId(),
            item_id: null,
            decision: "allow",
            reason: lintRunReason(scope, ran),
            policy_id: LINT_RUN_ID,
          }),
        ]
      : [];
    const found_ = withoutErased(db, ctx, found, head).map(({ tier, usage, ...f }) => {
      const id = newId();
      const event = appendEvent(db, {
        ...base,
        id,
        item_id: f.item_id,
        decision: "allow",
        reason: `${f.lint_id} (${f.severity}): ${f.message}; evidence: ${f.evidence.join("; ")}`,
        policy_id: `${policy.id}/lint/${f.lint_id}`,
        ...(usage === undefined ? {} : { usage }),
      });
      const finding: LintFinding = { id, ...f, tier, schema_version: 1 };
      return { event, finding };
    });
    return { record, found: found_ };
  });
  return {
    decision: "allow",
    findings: committed.found.map((c) => c.finding),
    events: committed.found.map((c) => c.event),
    ...(committed.record[0] === undefined ? {} : { run: committed.record[0] }),
    ...(judgments === undefined ? {} : { judgments }),
    ...(nli === undefined ? {} : { nli }),
  };
}

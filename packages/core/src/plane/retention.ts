// Retention on the plane (card E2.4, ADR 0025). The pure evaluator
// (policy/retention.ts) decides; this file reads its inputs from the log and
// appends each decision as one event, mirrored into a pi session by the
// extension like every other event. Retired items stay in the store and in
// the log (ADR 0010): an event sets their projected status, nothing deletes.
//
// Two callers: Plane.retain sweeps one scope, expiry and every budget, as a
// member of it, in the write queue; and the write path runs enforceBudget
// for the written scope and class in the landing write's own queue slot, so
// no write sequence leaves a recency or utility budget exceeded by items not
// past their ttl. Nothing runs on a timer: the plane has no clock, the
// surfaces pass `at`. A reason names no item, seq or count to an actor who
// cannot read the scope (review finding P4-4).
//
// Each decision is read and committed in one transaction, under the log's
// lock (card E2.6): a writer or an offboarding on another handle of the same
// log, which the write queue does not order, cannot commit between what a
// sweep or a budget check reads and what it appends.
//
// Utility (review finding P4-5, closed by schema version 1) counts the read
// events that returned an item, by their `item_ids`, so a database rebuilt
// from the log, or a log replayed elsewhere, decides a utility eviction again.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import { activeCount, itemById, scopeRetention } from "../items.ts";
import type { PlaneDeps, RetentionReport } from "../plane.ts";
import { readableScope } from "../policy/evaluate.ts";
import {
  evaluateRetention,
  evictionShortfall,
  mayRetireByTtl,
  PROTECTED_ID,
  RETENTION_MEMBERSHIP_ID,
  type RetentionOptions,
  type RetentionUsage,
  type Retirement,
  retentionRule,
} from "../policy/retention.ts";
import { DOWNGRADE_ID, evictable, evictionKind } from "../policy/trust.ts";
import { projectionOverride } from "../projection-seam.ts";
import { type MemoryEvent, type MemoryItem, Scope } from "../schema.ts";
import { addSeconds } from "../time.ts";
import { inWriteQueue } from "./queue.ts";
import { accessTime } from "./read.ts";
import { withholdLookup } from "./withheld.ts";

/**
 * Recency and utility as the log records them: the seq of the event that
 * last changed each projected item (the items table keeps it, migration 2),
 * and how many read events returned each item (their `item_ids`, schema
 * version 1; migration 4 filled them in for older reads from the
 * explanation rows). Both come from the event log, so a database rebuilt
 * from it decides a utility eviction as the original did (finding P4-5).
 * Since card GV3 the read counts are the projection's `read_counts`, kept
 * as each read event is appended, not a scan of every read event; a sweep
 * or a budget check reads only its scope's (items.ts scopeRetention).
 */
export function retentionUsage(db: Db): RetentionUsage {
  const lastChanged = new Map<string, number>();
  for (const row of db.prepare("SELECT id, seq FROM items").all())
    if (row.seq !== null && row.seq !== undefined) lastChanged.set(String(row.id), Number(row.seq));
  const reads = new Map<string, number>();
  for (const row of db.prepare("SELECT item_id, n FROM read_counts").all())
    reads.set(String(row.item_id), Number(row.n));
  return { lastChanged, reads };
}

/** What one retention event records about its decision. */
type Decision = Pick<MemoryEvent, "op" | "decision" | "item_id" | "reason" | "policy_id">;

/** Appends each decision as one event by `actor` in `scope`, in one transaction. */
function commit(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  at: string,
  retirements: readonly Decision[],
): MemoryEvent[] {
  const { db, newId } = deps;
  return db.transaction(() =>
    retirements.map((r) =>
      appendEvent(db, {
        id: newId(),
        ts: at,
        op: r.op,
        item_id: r.item_id,
        actor: actor.id,
        scope_from: null,
        scope_to: scope,
        decision: r.decision,
        reason: r.reason,
        policy_id: r.policy_id,
        schema_version: 1,
      }),
    ),
  );
}

/**
 * The retirements to append: the evaluator's, less a manual rule's ask when
 * one was already recorded for that scope and rule since the last change to
 * any item of that class in the scope, so an unchanged overage is asked
 * about once, not on every sweep (review finding P4-12). A protected
 * shortfall (PROTECTED_ID, card E2.11) is recorded once per state the same
 * way, for its scope and class.
 */
function decide(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  at: string,
  items: MemoryItem[],
  usage: RetentionUsage,
  options: RetentionOptions,
): Retirement[] {
  // Card GV31's fourth fix pass: under the server's responses.noninterference
  // every reason is worded as for a scope the actor may not read
  // (PlaneDeps.redactRetention), and in any mode a class holding an item
  // withheld from the actor (card TW11) is too.
  const redact = deps.redactRetention === true || !readableScope(deps.policy, actor, scope);
  // At the log's access time, as unlessHeld judges a withhold (a call dated
  // before a withhold still sees it in force).
  const withheld = withholdLookup(deps.db, accessTime(deps.db, at), deps.policy);
  const out = evaluateRetention(deps.policy, scope, items, at, usage, {
    ...options,
    redact,
    hidden: (item) => withheld(actor, item),
  });
  const once = (r: Retirement) => r.item_id === null && r.decision !== "allow";
  if (!out.some(once)) return out;
  const asks = deps.db
    .prepare(
      "SELECT seq, decision, body FROM events WHERE op = 'evict' AND decision IN ('ask', 'deny') AND item_id IS NULL AND scope_to = ? ORDER BY seq DESC",
    )
    .all(scope)
    .map((row) => {
      const body = JSON.parse(String(row.body)) as { policy_id: string; reason: string };
      return { seq: Number(row.seq), decision: String(row.decision), ...body };
    });
  /** The same record: a manual rule's ask by its rule, a protected shortfall by its class. */
  const same = (r: Retirement, a: (typeof asks)[number]) =>
    a.decision === r.decision &&
    a.policy_id === r.policy_id &&
    (r.policy_id !== PROTECTED_ID || a.reason.includes(`its ${r.class} budget`));
  return out.filter((r) => {
    if (!once(r)) return true;
    const asked = asks.find((a) => same(r, a))?.seq;
    if (asked === undefined) return true;
    const latest = Math.max(
      -1,
      ...items.filter((i) => i.class === r.class).map((i) => usage.lastChanged.get(i.id) ?? -1),
    );
    return latest > Number(asked);
  });
}

/**
 * The budget check of one scope and class, run by the write path after a
 * landing write, inside that write's queue slot: an in-slot primitive, to be
 * called only from inside the write queue (plane/queue.ts), never wrapped in
 * it. `protect` is the item the write just landed, never its own victim
 * (P4-1). Expiry is left to Plane.retain: an expired item is already
 * excluded at read, and holds no slot here (P4-2). With trust.protect_trusted
 * on, no victim is more trusted than `protect`'s kind, the write that
 * triggered the check (card E2.11; `budgetRefusal` denied a write that would
 * need one). Returns the events it appended.
 */
export function enforceBudget(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  cls: MemoryItem["class"],
  at: string,
  protect?: string,
): MemoryEvent[] {
  // No budget for this scope level and class: nothing to read or decide.
  const budget = retentionRule(deps.policy, scope, cls)?.budget ?? null;
  if (budget === null) return [];
  return deps.db.transaction(() => {
    // Within its budget by the projection's count of active items (card
    // GV3): with expiry left to Plane.retain, the evaluator would retire and
    // evict nothing and ask nothing, so nothing is read (items.ts
    // scopeRetention's `within`).
    const inputs = scopeRetention(deps.db, scope, cls, budget);
    if (inputs === null) return [];
    const { items, usage } = inputs;
    const written = items.find((i) => i.id === protect);
    const mayEvict = evictable(deps.policy, actor, evictionKind(actor, written));
    const retirements = decide(deps, actor, scope, at, items, usage, {
      expiry: false,
      ...(protect === undefined ? {} : { protect }),
      ...(mayEvict ? { mayEvict } : {}),
    });
    return retirements.length === 0
      ? []
      : shownTo(deps, actor, at, commit(deps, actor, scope, at, retirements));
  });
}

/**
 * Retention events as `actor` is answered them (card GV31's fifth and sixth
 * fix passes): an event of an item withheld from the actor (card TW11) is
 * left out, as for an item never shared, so nothing counts it either; the log
 * keeps it. The same events where no withhold is in force.
 */
function shownTo(deps: PlaneDeps, actor: Actor, at: string, events: MemoryEvent[]): MemoryEvent[] {
  const held = heldFrom(deps, actor, at);
  return events.filter((e) => e.item_id === null || !held(e.item_id));
}

/** Whether the item with this id is withheld from `actor` now (card TW11). */
function heldFrom(deps: PlaneDeps, actor: Actor, at: string): (id: string) => boolean {
  const withheld = withholdLookup(deps.db, accessTime(deps.db, at), deps.policy);
  const byId = new Map<string, MemoryItem | null>();
  return (id) => {
    if (!byId.has(id)) byId.set(id, itemById(deps.db, id) ?? null);
    const found = byId.get(id);
    return found !== null && found !== undefined && withheld(actor, found);
  };
}

/**
 * Plane.retain: sweeps `scope` at `at` as `actor`, in the write queue. A
 * non-member is refused with one deny event (op retire, no item,
 * `engram/retention/membership`) and nothing is evaluated. A member's sweep
 * retires every item past its ttl, then evicts any budget overage, each one
 * event; a sweep with nothing to do appends nothing. Ttl retirement depends
 * on the caller's clock and has no reinstatement surface yet, so outside the
 * actor's own person scope it needs a user-sourced actor (mayRetireByTtl,
 * review finding P4-6); otherwise the sweep runs the budgets only, and reads
 * still exclude expired items. An invalid actor, time or scope is refused
 * with InvalidCallError before the log is touched.
 */
export function retain(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  at: string,
): Promise<RetentionReport> {
  checkCall(actor, at, "retain");
  if (!Scope.safeParse(scope).success)
    throw new InvalidCallError(
      `Plane.retain: invalid scope ${JSON.stringify(scope)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  return inWriteQueue(deps.db, () => deps.db.transaction(() => sweep(deps, actor, scope, at)));
}

function sweep(deps: PlaneDeps, actor: Actor, scope: string, at: string): RetentionReport {
  if (!actor.memberships.includes(scope)) {
    const [denied] = commit(deps, actor, scope, at, [
      {
        op: "retire",
        decision: "deny",
        item_id: null,
        reason: `${actor.id} is not a member of ${scope}; only a member may run its retention`,
        policy_id: RETENTION_MEMBERSHIP_ID,
      },
    ]);
    return { decision: "deny", events: denied ? [denied] : [], expired: [], evicted: [] };
  }
  if (nothingDue(deps, actor, scope, at))
    return { decision: "allow", events: [], expired: [], evicted: [] };
  const { items, usage } = scopeRetention(deps.db, scope) as NonNullable<
    ReturnType<typeof scopeRetention>
  >;
  // A sweep evicts at its sweeper's trust (card E2.11): its attested source.
  const mayEvict = evictable(deps.policy, actor, evictionKind(actor));
  const retirements = decide(deps, actor, scope, at, items, usage, {
    expiry: mayRetireByTtl(actor, scope),
    ...(mayEvict ? { mayEvict } : {}),
  });
  const committed = retirements.length === 0 ? [] : commit(deps, actor, scope, at, retirements);
  const events = shownTo(deps, actor, at, committed);
  // Card GV31's fifth fix pass: an item withheld from the sweeper is not listed.
  const held = heldFrom(deps, actor, at);
  const ids = (op: Retirement["op"]) =>
    retirements.flatMap((r) =>
      r.op === op && r.decision === "allow" && r.item_id !== null && !held(r.item_id)
        ? [r.item_id]
        : [],
    );
  return { decision: "allow", events, expired: ids("retire"), evicted: ids("evict") };
}

/** `x` compared by its characters on both backends. */
const byChars = (db: Db, x: string) => (db.dialect === "postgres" ? `${x} COLLATE "C"` : x);

/**
 * Whether a sweep of `scope` by `actor` at `at` plainly has nothing to do
 * (card GV59d3), told from the projection's counts and columns with no item
 * read: no class holds more active items than its budget, counting those past
 * their ttl too, and no item not retired is past its ttl. A surface sweeps
 * before every read, and nearly every sweep ends here; it read and parsed
 * every item of the scope to find that out. Anything else is decided by the
 * evaluator over the items, as before, so this never decides to retire: when
 * it cannot tell it answers false. Times are compared by their whole seconds,
 * so an item within the second of `at` is one it cannot tell.
 */
function nothingDue(deps: PlaneDeps, actor: Actor, scope: string, at: string): boolean {
  const { db, policy } = deps;
  if (projectionOverride(db)?.retention !== undefined) return false;
  const rules = (["episodic", "semantic", "procedural"] as const).flatMap((cls) => {
    const rule = retentionRule(policy, scope, cls);
    return rule === undefined ? [] : [{ cls, rule }];
  });
  for (const { cls, rule } of rules)
    if (rule.budget !== null && activeCount(db, scope, cls) > rule.budget) return false;
  if (!mayRetireByTtl(actor, scope)) return true;
  const past = [`${byChars(db, "substr(ttl_expires, 1, 19)")} <= ?`];
  const params: string[] = [at.slice(0, 19)];
  for (const { cls, rule } of rules) {
    if (rule.ttl === null) continue;
    // An item of the class is past the rule's ttl when it began that long ago.
    const began = addSeconds(at, -rule.ttl);
    if (began === null) continue;
    past.push(`(class = ? AND ${byChars(db, "substr(valid_from, 1, 19)")} <= ?)`);
    params.push(cls, began.slice(0, 19));
  }
  return (
    db
      .prepare(
        `SELECT id FROM items WHERE scope = ? AND status <> 'retired' AND (${past.join(" OR ")}) LIMIT 1`,
      )
      .get(scope, ...params) === undefined
  );
}

/**
 * Why trust.protect_trusted refuses to land `item` with `status`, or null
 * (card E2.11, ADR 0040, decision 3): the budget check its landing runs
 * would have to evict an item more trusted than it, so the write is denied
 * instead, with the reason. Judged on the projection as it would stand once
 * the item lands, so it is asked at the decision and again in the
 * transaction that commits it. A reason names no count to an actor who
 * cannot read the scope (P4-4).
 */
export function budgetRefusal(
  deps: PlaneDeps,
  actor: Actor,
  item: MemoryItem,
  status: MemoryItem["status"],
  at: string,
): { reason: string; policy_id: string } | null {
  const mayEvict = evictable(deps.policy, actor, evictionKind(actor, item));
  if (!mayEvict) return null;
  // Nothing can be over a recency or utility budget the item's landing
  // leaves one active item clear of (card GV3): the projection's count says
  // so without reading the scope.
  // evictionShortfall finds no shortfall without a recency or utility
  // budget, so nothing is read (within Infinity); the oracle's reads give the
  // items anyway and the evaluator decides (review of card GV3, finding 1).
  const rule = retentionRule(deps.policy, item.scope, item.class);
  const within =
    !rule || rule.budget === null || rule.eviction === "manual"
      ? Number.POSITIVE_INFINITY
      : rule.budget - 1;
  const inputs = scopeRetention(deps.db, item.scope, item.class, within);
  if (inputs === null) return null;
  const others = inputs.items.filter((i) => i.id !== item.id);
  const landed = [...others, { ...item, status } as MemoryItem];
  const short = evictionShortfall(
    deps.policy,
    item.scope,
    item.class,
    landed,
    at,
    item.id,
    mayEvict,
  );
  if (!short) return null;
  // Card GV31's fifth fix pass: no counts under the option, nor while an item
  // withheld from the writer is in the scope (the decision is the same).
  const withheld = withholdLookup(deps.db, accessTime(deps.db, at), deps.policy);
  const counted =
    deps.redactRetention !== true &&
    readableScope(deps.policy, actor, item.scope) &&
    !others.some((i) => withheld(actor, i));
  const counts = counted
    ? `: it would take ${item.scope} ${short.over} over its ${item.class} budget of ${short.budget}, and ${short.eligible === 0 ? "no item" : `only ${short.eligible}`} there is as little trusted as the write`
    : "";
  return {
    reason: `a ${item.provenance.kind} write would have to evict an item more trusted than it from ${item.scope}${counts}; a budget eviction never removes a more trusted item (trust.protect_trusted), so the write is denied`,
    policy_id: DOWNGRADE_ID,
  };
}

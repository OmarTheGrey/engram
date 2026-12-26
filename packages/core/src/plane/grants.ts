// Grant changes on the plane (card E9.4, ADR 0034, proposed). The pure gate
// (policy/grants.ts) decides; this file checks the call, then decides and
// commits in one slot of the write queue, so a change is judged against the
// projection the previous change left.
//
// Every decision is one `update` event with its reason and policy id
// (AGENTS.md rule 3). On allow, the item becomes a new version in place, as
// a promotion's status change or an offboarding's handover does (ADR 0005,
// decision D1): same id, version plus one, the new grants, rewritten to the
// store through the adapter, and the event carries the stored item, so
// replay rebuilds it. Content, provenance, validity and status are untouched.
// A store failure after the gate allowed is one deny event under
// engram/write/store-failure; a transient failure is rethrown, as a write's
// is (decision D6), while a store that refuses for good to rewrite the record
// (NotDeletableError, such as a Claude Code memory file the files adapter
// holds read-only) is a deny decision returned to the caller, since no retry
// would succeed. A grant change runs no budget check: it changes no count.
//
// The write queue orders calls over one db handle only; another handle on
// the same log (another process) may erase or change the item while the store
// write is in flight (review finding C1 of PR #44), and an offboarding may be
// erasing its person scope. So a change into a person scope an offboarding is
// erasing is refused at once (engram/offboard/erasing), and the event is
// committed in one transaction, which holds the log's write lock, after the
// decision is checked there (card E2.6, plane/commit.ts): if anything changed
// the item, or an offboarding began erasing its scope, since the decision,
// the decision is stale. The store is then put back as the log has it (the
// rewritten record deleted when the item is gone or being erased, the
// projected item written back otherwise), and one deny event under
// engram/grant/conflict is appended once it is.
//
// Card E9.9c: a change that adds a grant, under a policy with content guards
// or the injection screen, also tells the gate which rule last made the item
// active, read from its allowed events (`activatedBy`), so a held item its
// owner accepted alone takes no live grant without a reviewer.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { isNotDeletable } from "../adapter.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import type { GrantResult, PlaneDeps } from "../plane.ts";
import { readableScope, STORE_FAILURE_ID } from "../policy/evaluate.ts";
import {
  evaluateGrantChange,
  GRANT_CONFLICT_ID,
  type GrantChange,
  type GrantContext,
  type GrantDecision,
} from "../policy/grants.ts";
import { Grant, Id, type MemoryItem, UNLABELLED_VERSION } from "../schema.ts";
import {
  basisNow,
  ERASING_ID,
  erasingReason,
  erasureOpen,
  ownBytes,
  settle,
  staleness,
} from "./commit.ts";
import { inWriteQueue } from "./queue.ts";
import { recordedFailure, storeWrite } from "./store-change.ts";
import { unlessHeld } from "./withheld.ts";
import { heldUntrustedRefusal, refProblem } from "./write.ts";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The change, checked: two lists of well-formed grants, not both empty. */
function checkChange(change: unknown): GrantChange {
  const bad = (what: string) => new InvalidCallError(`Plane.changeGrants: ${what}`);
  if (typeof change !== "object" || change === null) throw bad("the change is not an object");
  const out: GrantChange = {};
  for (const key of ["add", "remove"] as const) {
    const list = (change as Record<string, unknown>)[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw bad(`${key} is not a list`);
    out[key] = list.map((g, i) => {
      const parsed = Grant.safeParse(g);
      if (!parsed.success)
        throw bad(
          `${key}[${i}] is not a grant: ${parsed.error.issues.map((x) => `${x.path.join(".") || "grant"}: ${x.message}`).join("; ")}`,
        );
      return parsed.data;
    });
  }
  if ((out.add?.length ?? 0) + (out.remove?.length ?? 0) === 0)
    throw bad("the change adds and removes nothing");
  return out;
}

/**
 * The rule of the allowed event that last made item `id` active (its status
 * changed to active from anything else, or it was first written active), or
 * undefined: the item's allowed events in log order, as replay reads them
 * (card E9.9c).
 */
export function activatedBy(db: Db, id: string): string | undefined {
  const rows = db
    .prepare("SELECT body FROM events WHERE item_id = ? AND decision = 'allow' ORDER BY seq")
    .all(id);
  let status: MemoryItem["status"] | undefined;
  let rule: string | undefined;
  for (const row of rows) {
    const e = parseEvent(db, row.body);
    if (e.op === "retire" || e.op === "evict") {
      status = "retired";
      continue;
    }
    if (!e.item || e.item.id !== id) continue;
    if (e.item.status === "active" && status !== "active") rule = e.policy_id;
    status = e.item.status;
  }
  return status === "active" ? rule : undefined;
}

/** What a grant change may name besides the change itself (card TW12). */
export interface GrantChangeOptions {
  /**
   * The version of the item the change was planned on: a change of an item
   * at any other version is refused under engram/grant/stale (ADR 0034's
   * amendment of 2026-12-06). Absent, no version is checked.
   */
  version?: number;
  /**
   * Words the allowed event's reason ends with: an answer by grant made by
   * an agent for its person names its plan there (card TW62). Core's own
   * callers set it; no surface passes it.
   */
  tail?: string;
}

/**
 * Every check a grant change on `item` (the projected item of `itemId`, or
 * undefined) passes before its commit, in the order decideAndCommit runs
 * them, without committing anything: the pure gate (evaluateGrantChange,
 * with the rule that last made the item active when the change adds a grant
 * under content guards), then an offboarding erasing the item's person scope
 * (engram/offboard/erasing), then the held-untrusted rule (card E2.15). The
 * one judgement both Plane.changeGrants and card TW12's facet plan read, so a
 * plan names exactly the rule the act would be decided under. Reads the log;
 * appends nothing.
 */
export function judgeGrantChange(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  itemId: string,
  item: MemoryItem | undefined,
  change: GrantChange,
  at: string,
  options: GrantChangeOptions = {},
): GrantDecision {
  const { db, policy } = deps;
  // Read only when it can matter: the change adds a grant and the policy has
  // content guards (the injection screen among them).
  const context: GrantContext = {
    ...(item && (change.add?.length ?? 0) > 0 && policy.content_guards
      ? { activatedBy: activatedBy(db, itemId) }
      : {}),
    ...(options.version === undefined ? {} : { version: options.version }),
  };
  const d = evaluateGrantChange(policy, actor, itemId, item, change, at, context);
  if (d.decision === "deny" || d.grants === null || !item) return d;
  const deny = (reason: string, policy_id: string): GrantDecision => ({
    decision: "deny",
    reason,
    policy_id,
    grants: null,
    visible: true,
  });
  // Only a member who may read the item gets here, so the reason may name its scope.
  if (erasureOpen(db, item.scope)) return deny(erasingReason(item.scope), ERASING_ID);
  // No grant added to an item that held untrusted content (card E2.15, finding E14-F3).
  const held = heldUntrustedRefusal(db, item, { ...item, grants: d.grants });
  if (held) return deny(held.reason, held.policy_id);
  return d;
}

async function decideAndCommit(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  change: GrantChange,
  at: string,
  options: GrantChangeOptions,
): Promise<GrantResult> {
  const { db, adapter, newId, policy } = deps;
  // The head before the projection is read (commit.ts).
  const basis = basisNow(db, [itemId], []);
  // A withheld item answers as an unknown id to anyone but its owner (card TW11).
  const item = unlessHeld(db, actor, itemById(db, itemId), at, policy);
  const d = judgeGrantChange(deps, actor, itemId, item, change, at, options);
  const scope = d.visible && item ? item.scope : null;
  const common = {
    ts: at,
    op: "update" as const,
    actor: actor.id,
    item_id: itemId,
    scope_from: scope,
    scope_to: scope,
    schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
  };
  const refuse = (reason: string, policy_id: string): GrantResult => ({
    decision: "deny",
    item: null,
    event: appendEvent(db, { ...common, id: newId(), decision: "deny", reason, policy_id }),
  });
  if (d.decision === "deny" || d.grants === null || !item) return refuse(d.reason, d.policy_id);
  const decided = { ...basis, scopes: [item.scope] };

  const next = {
    ...item,
    grants: d.grants,
    version: item.version + 1,
    store_ref: null,
  } as MemoryItem;
  let stored: MemoryItem;
  try {
    const store_ref = await storeWrite(deps, next);
    const problem = refProblem(deps, next, store_ref, false);
    if (problem) throw new Error(problem);
    stored = { ...next, store_ref };
  } catch (e) {
    const failed = () =>
      refuse(
        `the gate allowed the grant change (${d.policy_id}) but the store ${adapter.name} ${isNotDeletable(e) ? "refuses to rewrite the record" : "failed"}: ${errorText(e)}; the grants are unchanged`,
        STORE_FAILURE_ID,
      );
    if (isNotDeletable(e)) return failed();
    throw recordedFailure(e, failed);
  }
  const ref = stored.store_ref as NonNullable<MemoryItem["store_ref"]>;
  const committed = db.transaction(() => {
    const stale = staleness(db, decided, ownBytes(deps, stored));
    if (stale) return { stale };
    return {
      event: appendEvent(db, {
        ...common,
        id: newId(),
        decision: "allow",
        reason: `${d.reason}${options.tail ?? ""}`,
        policy_id: d.policy_id,
        item: stored,
      }),
    };
  });
  if ("stale" in committed) {
    const why = `${committed.stale}, while the grant change was being stored; the decision was made on a version that no longer stands, so the change is refused and the store is put back as the log has it`;
    try {
      const staleWrite = { wrote: stored, head: basis.head, actor: actor.id, at };
      const event = await settle(deps, itemId, ref, staleWrite, (note) =>
        appendEvent(db, {
          ...common,
          id: newId(),
          decision: "deny",
          reason: `${why}${note}`,
          policy_id: GRANT_CONFLICT_ID,
        }),
      );
      return { decision: "deny", item: null, event };
    } catch (e) {
      throw recordedFailure(e, () =>
        refuse(
          `after the grant change's conflict (${GRANT_CONFLICT_ID}: ${committed.stale}) the store ${adapter.name} could not be put back: ${errorText(e)}`,
          STORE_FAILURE_ID,
        ),
      );
    }
  }
  const { event } = committed;
  // The owner is a member of the scope; the item goes back only if the read
  // matrix also lets its level read the scope, as for a promotion (P5-7).
  return {
    decision: "allow",
    item: readableScope(policy, actor, stored.scope) ? stored : null,
    event,
  };
}

/**
 * Plane.changeGrants. The call is checked (actor, time, item id, the change
 * and a version when one is given) before the log is touched; then the
 * decide-and-commit runs in one slot of the write queue.
 */
export function changeGrants(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  change: GrantChange,
  at: string,
  options: GrantChangeOptions = {},
): Promise<GrantResult> {
  checkCall(actor, at, "changeGrants");
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.changeGrants: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  const checked = checkChange(change);
  const version = options?.version;
  if (version !== undefined && !(Number.isSafeInteger(version) && version >= 1))
    throw new InvalidCallError(
      `Plane.changeGrants: version ${JSON.stringify(version)} is not a whole number of at least 1`,
    );
  const opts: GrantChangeOptions = {
    ...(version === undefined ? {} : { version }),
    ...(options.tail === undefined ? {} : { tail: options.tail }),
  };
  return inWriteQueue(deps.db, () => decideAndCommit(deps, actor, itemId, checked, at, opts));
}

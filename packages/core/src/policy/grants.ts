// The grant-change gate (card E9.4, ADR 0034, proposed): pure, like the rest
// of the evaluator. A grant is the owner's consent that another principal
// may read one item (ADR 0021), so a change of an item's grants is decided
// here, from the actor, the projected item, the change and the time; the
// plane (plane/grants.ts) commits the decision as one `update` event. What a
// grant being added may be is one check, grantDefect in ./evaluate.ts, which
// the write gate runs too (review finding M1 of PR #44); so are the owner and
// source rules, which the write gate applies to a rewrite that changes an
// item's grants (finding I1).
//
// Rule ids:
//   engram/grant/change      an allowed change
//   engram/grant/owner       the actor cannot read the item's scope as a member, or is not its owner
//   engram/grant/source      the actor is not user-sourced: consent is made as user (the person, or a delegate), never as the model
//   engram/grant/status      the item is retired
//   engram/grant/expired     an added grant has expired already
//   engram/grant/unchanged   a removal names a grant the item does not carry, or an addition one it does
//   engram/grant/conflict    the item changed or was erased on another handle of the log before the commit (plane/grants.ts)
//   engram/write/grant       an added grant the write gate refuses (ADR 0021, decision D4), or of another class than the item's
//   engram/write/grant-expiry-cap   an added grant expiring more than 365 days after `at`, under grants.expiry_cap (card E2.21)
//   engram/grant/held-review an added live grant on an item active only through its owner's own acceptance that the content guards or the injection screen would hold (card E9.9c)
//   engram/grant/candidate   an added live grant on an item that is still a candidate in its owner's own person scope: a grant waits for the owner's acceptance (card TW3)
//   engram/grant/stale       the change names the version it was planned on, and the item is at another (card TW12)
import type { Actor } from "../actor.ts";
import type { Grant, MemoryItem, Policy } from "../schema.ts";
import { idProblem, TEXT_ID } from "../text.ts";
import { compareTimestamps } from "../time.ts";
import {
  expiryCapOn,
  GRANT_EXPIRED_ID,
  GRANT_OWNER_ID,
  GRANT_SOURCE_ID,
  GRANT_UNCHANGED_ID,
  grantDefect,
  grantText,
  HeldGrants,
  readableScope,
  sameGrant,
  scopeLevel,
} from "./evaluate.ts";
import { INJECTION_SCREEN_ID, injectionHold } from "./injection-screen.ts";
import { NEXT_STEP_MARK, PROMOTE_OWNER_PERSON_ID } from "./promotion.ts";
import { contentGuard } from "./secrets.ts";

export {
  GRANT_EXPIRED_ID,
  GRANT_OWNER_ID,
  GRANT_SOURCE_ID,
  GRANT_UNCHANGED_ID,
  grantDefect,
  grantText,
  sameGrant,
};
export const GRANT_CHANGE_ID = "engram/grant/change";
export const GRANT_STATUS_ID = "engram/grant/status";
export const GRANT_CONFLICT_ID = "engram/grant/conflict";
export const GRANT_HELD_REVIEW_ID = "engram/grant/held-review";
export const GRANT_CANDIDATE_ID = "engram/grant/candidate";
export const GRANT_STALE_ID = "engram/grant/stale";

/**
 * Card TW3 (ADR 0034's and ADR 0049's amendments of 2026-12-05): is `item` a
 * candidate in its owner's own person scope, the one its owner's acceptance
 * activates in place (ADR 0049)? Such an item takes no live grant before it
 * is accepted, whatever its class: the acceptance keeps the item's grants, so
 * a grant made before it would reach its grantee the moment the item is
 * accepted, with no grant decision at that time. A candidate in a shared
 * scope is not this rule's: the Knowledge flow grants team candidates on
 * purpose (card E9.17), and a reviewer who does not own the item releases it.
 */
export function ownPersonCandidate(item: MemoryItem): boolean {
  return (
    item.status === "candidate" && scopeLevel(item.scope) === "person" && item.scope === item.owner
  );
}

/**
 * What the plane read from the log for a grant change (card E9.9c): the rule
 * of the allowed event that last made the item active (its status changed to
 * active from anything else), or undefined when no event did, or none is
 * known.
 */
export interface GrantContext {
  activatedBy?: string;
  /**
   * The version of the item the change was planned on (card TW12, ADR 0034's
   * amendment of 2026-12-06): when given, a change of an item at any other
   * version is refused under engram/grant/stale, so a grant is never made
   * over text its owner did not see. Absent, no version is checked, as
   * before.
   */
  version?: number;
}

/**
 * Card E9.9c: the rule that would hold or refuse `item` (the item as the
 * grant change would leave it) at the content guards or the injection screen,
 * judged as an acceptance judges it (`evaluateWrite` over the candidate: the
 * guards see no active version before it, so they never skip it; the screen
 * reads the item's kind under the policy's profile), or null.
 */
export function heldByGuards(policy: Policy, item: MemoryItem): string | null {
  if (!policy.content_guards) return null;
  const guarded = contentGuard(policy, item, undefined);
  if (guarded) return guarded.policy_id;
  return injectionHold(policy, item) === null ? null : INJECTION_SCREEN_ID;
}

/** What a grant change asks for: grants to add and grants to remove, each as the item carries it. */
export interface GrantChange {
  add?: Grant[];
  remove?: Grant[];
}

export interface GrantDecision {
  decision: "allow" | "deny";
  reason: string;
  policy_id: string;
  /** The item's grants after the change, in order: kept ones first, then the added ones; null on deny. */
  grants: Grant[] | null;
  /**
   * Whether the event may name the item's scope: false when the actor cannot
   * read it as a member (or the item is unknown), so a refusal says nothing
   * about an item the actor cannot reach (decision D5, finding M6 of PR #44).
   */
  visible: boolean;
}

/**
 * The gate on a grant change. Checks run in a fixed order and the first
 * failure decides: the item exists and the actor may read its scope as a
 * member (otherwise the refusal is the same for an unknown and a hidden item,
 * and names neither scope nor owner); the actor is user-sourced; the actor is
 * the item's owner; the item is at the version the change was planned on,
 * when `context.version` names one (card TW12); the item is not retired;
 * every removal names a grant the item carries; every addition passes grantDefect (the write gate's grant
 * rule, the item's class, unexpired at `at`, within 365 days of `at` when
 * grants.expiry_cap is on, not on the item already); the change adds no
 * grant live at `at` to an item that is still a candidate in its owner's own
 * person scope (`ownPersonCandidate`, card TW3: accept it first); and, when
 * the change adds a grant live at `at` to an item whose last activation was its owner's
 * own acceptance (`context.activatedBy`, ADR 0049), the content guards and
 * the injection screen would not hold or refuse the item as it would stand
 * (card E9.9c). On allow, the grants are the item's without the removed ones,
 * then the added. A grant authorises reads only, whatever its mode (ADR
 * 0006, decision D4). Removing grants is never refused by the candidate rule
 * or the hold rule.
 */
export function evaluateGrantChange(
  policy: Policy,
  actor: Actor,
  itemId: string,
  item: MemoryItem | undefined,
  change: GrantChange,
  at: string,
  context: GrantContext = {},
): GrantDecision {
  const deny = (policy_id: string, reason: string, visible = true): GrantDecision => ({
    decision: "deny",
    reason,
    policy_id,
    grants: null,
    visible,
  });
  if (!item || !readableScope(policy, actor, item.scope))
    return deny(
      GRANT_OWNER_ID,
      `item ${itemId} is not one ${actor.id} can change: only its owner, a member of its scope who may read it, changes its grants`,
      false,
    );
  if (actor.source !== "user")
    return deny(
      GRANT_SOURCE_ID,
      `${actor.id} is ${actor.source === undefined ? "not user-sourced" : `${actor.source}-sourced`}; a grant is the owner's consent, given by the person, never by an agent`,
    );
  if (actor.id !== item.owner)
    return deny(GRANT_OWNER_ID, `only its owner ${item.owner} may change the grants of ${item.id}`);
  // Card TW12: the change was planned on a version the item no longer is.
  // Checked before anything else about the item, so whatever changed since
  // (its text, its status, its grants), the answer is to plan again.
  if (context.version !== undefined && item.version !== context.version)
    return deny(
      GRANT_STALE_ID,
      `item ${item.id} is at version ${item.version}, not version ${context.version} the grant change was planned on: it changed after the plan, so its grants are not changed over a version its owner did not see; plan again`,
    );
  if (item.status === "retired")
    return deny(GRANT_STATUS_ID, `item ${item.id} is retired; its grants are not changed`);

  const removed = change.remove ?? [];
  const added = change.add ?? [];
  const carried = new HeldGrants(item.grants);
  for (const [i, g] of removed.entries())
    if (!carried.has(g))
      return deny(GRANT_UNCHANGED_ID, `remove[${i}]: item ${item.id} carries no ${grantText(g)}`);
  const gone = new HeldGrants(removed);
  const kept = item.grants.filter((h) => !gone.has(h));
  const alongside = new HeldGrants(kept);
  for (const [i, g] of added.entries()) {
    // Card GV72: a holder is named by a sound id, or two of them are one to a database.
    const problem = idProblem(g.to);
    if (problem !== null)
      return deny(TEXT_ID, `add[${i}]: the grant is refused for its text: its holder ${problem}`);
    const defect = grantDefect(g, item, alongside, at, expiryCapOn(policy));
    if (defect) return deny(defect.policy_id, `add[${i}]: ${defect.problem}`);
    alongside.add(g);
  }
  const live = added.some((g) => g.expires === undefined || compareTimestamps(g.expires, at) > 0);
  // Card TW3 (ADR 0034's and ADR 0049's amendments of 2026-12-05): a grant
  // waits for acceptance. The owner's acceptance keeps the item's grants, so
  // a live grant added to a candidate in the owner's own person scope would
  // release it to the grantee the moment it is accepted, by a grant chosen
  // before the owner accepted the item. The reason names the rule and the
  // way through, never the content or a grantee (RD1).
  if (live && ownPersonCandidate(item))
    return deny(
      GRANT_CANDIDATE_ID,
      `item ${item.id} is a candidate in its owner's own person scope, not yet accepted, and a grant takes effect only on an item its owner has accepted (promoted in place into ${item.scope} with review, ${PROMOTE_OWNER_PERSON_ID}, or as its class requires); removing a grant is never refused${NEXT_STEP_MARK}accept it first, then grant it`,
    );
  // Card E9.9c (review E99B-1; ADR 0049, decision 5 and its amendments): a
  // held item its owner accepted alone carried no live grant then, or the
  // acceptance would have been refused. A live grant added now would release
  // to the grantee content the guards or the screen held, with nobody but
  // its owner looking, so it needs the independent reviewer the acceptance
  // would have needed. The reason names the rule, never the content or a
  // grantee (RD1).
  if (live && context.activatedBy === PROMOTE_OWNER_PERSON_ID) {
    const rule = heldByGuards(policy, { ...item, grants: [...kept, ...added] });
    if (rule !== null)
      return deny(
        GRANT_HELD_REVIEW_ID,
        `item ${item.id} is active only through its owner's own acceptance (${PROMOTE_OWNER_PERSON_ID}), and ${rule === INJECTION_SCREEN_ID ? "the injection screen would hold it" : "the content guard would hold or refuse it"} (${rule}); a live grant would release it to others with nobody but its owner looking, so it needs a reviewer who does not own it: write the item again with the grant, which holds it as a candidate, and have a user-sourced member of ${item.scope} who does not own it promote it`,
      );
  }

  const words = [
    ...added.map((g) => `added ${grantText(g)}`),
    ...removed.map((g) => `removed ${grantText(g)}`),
  ];
  const honoured = policy.read.honour_grants
    ? ""
    : `; policy ${policy.id} does not honour grants, so no read is admitted by them under it`;
  return {
    decision: "allow",
    reason: `${actor.id}, its owner, changed the grants of ${item.id}: ${words.join("; ")}; version ${item.version} to ${item.version + 1}${honoured}`,
    policy_id: GRANT_CHANGE_ID,
    grants: [...kept, ...added],
    visible: true,
  };
}

// The confirmation rule (card TW8, ADR 0063 decision 5, ADR 0067): who may
// state a guess as the person's own statement. Pure: the plane
// (plane/confirm.ts) reads the item, its origin and the attestation the
// surface hands it, and asks here.
//
//   engram/confirm/unknown     the id names no item the actor may read as a member of its scope
//                              (anyone else is told nothing, alike for another person's and for none)
//   engram/confirm/owner       the actor may read the item but does not own it
//   engram/confirm/source      the act's source is not user: the agent's content actor, a model key,
//                              an import, a tool, or an actor that states no source
//   engram/confirm/delegated   the act is delegated (an agent under the person's authority) and the
//                              policy's confirmation.delegated is off (card TW62: absent is open)
//   engram/delegated/plan      the act is delegated and names no plan (card TW62, person-acts.ts)
//   engram/delegated/stale     the act is delegated and its plan no longer names the guess as it stands
//   engram/confirm/already     the log already holds a confirmation of this guess (two calls at
//                              once land one statement; card TW8's review, finding 1)
//   engram/confirm/not-a-guess the item is retired, or its content is not a guess: the person's own,
//                              adopted, or someone else's words
//   engram/confirm/stale       the guess changed between the call and its turn in the write queue
//
// The division (card TW38, acts.ts). Confirming mints the person's statement
// (ADR 0063 decision 5). Card TW62, on the lead's words of 2026-12-09 ("Any
// person only acts must be doable through the mcp"), places it on the
// governance side unless the policy closes it: an agent under delegated
// authority confirms for its person as user, on a plan naming the guess and
// its version, its act recorded as the agent's and a notice to the person
// until seen. A policy may close it with `confirmation.delegated: off`; then
// a delegated act is the model's, refused, as before card TW62 every policy
// that named no option was. The route stands on the authority side, so a
// delegated call reaches core as the person, with its delegation stated and
// attested; core places it with confirmActs. One line, read twice: no second
// line is drawn here.
import type { Actor } from "../actor.ts";
import { type ActRole, actingSource } from "../acts.ts";
import type { MemoryItem, Policy } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { readableScope } from "./evaluate.ts";
import { planRefusal, plans } from "./person-acts.ts";
import { NEXT_STEP_MARK } from "./promotion.ts";

/** The id names no item the actor may read as a member (said alike for none and for another's). */
export const CONFIRM_UNKNOWN_ID = "engram/confirm/unknown";
/** The actor is not the item's owner. */
export const CONFIRM_OWNER_ID = "engram/confirm/owner";
/** The act's source is not user. */
export const CONFIRM_SOURCE_ID = "engram/confirm/source";
/** A delegated act, and the policy does not allow delegated confirmation. */
export const CONFIRM_DELEGATED_ID = "engram/confirm/delegated";
/** The log already holds a confirmation of this guess. */
export const CONFIRM_ALREADY_ID = "engram/confirm/already";
/** The item is not a guess: retired, or the person's own, adopted or someone else's content. */
export const CONFIRM_NOT_A_GUESS_ID = "engram/confirm/not-a-guess";
/** The guess changed between the call and its turn. */
export const CONFIRM_STALE_ID = "engram/confirm/stale";

/**
 * Whether the policy lets an actor under the person's delegated authority
 * confirm (ADR 0063 decision 5): open unless `confirmation.delegated` is
 * `off` (card TW62; before it, only `on` opened it).
 */
export const delegatedConfirmation = (policy: Policy): boolean =>
  policy.confirmation?.delegated !== "off";

/**
 * Which side of ADR 0060's division a confirmation stands on under `policy`:
 * governance (absent, and `on`), so a delegated act keeps the person's
 * source and is attested as delegated; content only under
 * `confirmation.delegated: off`, so a delegated act is the model's.
 */
export const confirmActs = (policy: Policy): ActRole =>
  delegatedConfirmation(policy) ? "authority" : "content";

/** How the plane reads a confirmation's guess. */
export interface ConfirmSubject {
  /** The item under the id asked for, or undefined when the log holds none. */
  item: MemoryItem | undefined;
  /** Its content's portability class (plane/origins.ts classOf): a guess is `inferred`. */
  origin: "provided" | "observed" | "inferred" | "external" | "adopted" | undefined;
  /** The statement that already confirms this guess, when the log holds one. */
  confirmedAs?: string | undefined;
}

/** A confirmation's refusal: its rule, its reason and the scope its event names (null: none). */
export interface ConfirmRefusal {
  policy_id: string;
  reason: string;
  scope_to: string | null;
}

/**
 * The source the act is judged at: the actor's own, lowered to the model's
 * when it is delegated and the policy keeps confirmation on the content
 * side (actingSource). An actor stating no source is judged as none.
 */
export function confirmingSource(
  policy: Policy,
  actor: Actor,
  delegated: boolean,
): MemoryItem["provenance"]["kind"] | undefined {
  if (actor.source === undefined) return undefined;
  return actingSource(actor.source, delegated, confirmActs(policy));
}

/**
 * Why `actor` may not confirm the item under `askedId`, or null. The order
 * tells nothing to whom it should not: an actor who may not read the item's
 * scope as a member hears only that the id names nothing it may confirm,
 * word for word what an id the log never held gets.
 */
export function confirmRefusal(
  policy: Policy,
  actor: Actor,
  askedId: string,
  subject: ConfirmSubject,
  delegated: boolean,
  plan?: string,
): ConfirmRefusal | null {
  const { item } = subject;
  if (item === undefined || !readableScope(policy, actor, item.scope))
    return {
      policy_id: CONFIRM_UNKNOWN_ID,
      reason: `${actor.id} cannot confirm item ${askedId}: it names no item ${actor.id} may read as a member of its scope`,
      scope_to: null,
    };
  if (item.owner !== actor.id)
    return {
      policy_id: CONFIRM_OWNER_ID,
      reason: `${actor.id} cannot confirm item ${item.id}: it is ${item.owner}'s, and only its owner states a guess as their own (ADR 0063, decision 5)`,
      scope_to: item.scope,
    };
  const source = confirmingSource(policy, actor, delegated);
  if (source !== "user") {
    if (delegated && actor.source === "user")
      return {
        policy_id: CONFIRM_DELEGATED_ID,
        reason: `item ${item.id} is not confirmed: the act is delegated, an agent's under ${actor.id}'s authority, and the policy's confirmation.delegated is off, so a delegated confirmation is the model's (card TW38's division, acts.ts; card TW62)${NEXT_STEP_MARK}the person confirms it on a surface that is theirs, or the policy opens it`,
        scope_to: item.scope,
      };
    return {
      policy_id: CONFIRM_SOURCE_ID,
      reason: `item ${item.id} is not confirmed: the act's source is ${source ?? "unstated"}, and only a user-sourced act states a guess as the person's own (ADR 0063, decision 5; what an agent writes as content is the model's, ADR 0060)${NEXT_STEP_MARK}the person confirms it, or an agent under their delegated authority does (card TW62)`,
      scope_to: item.scope,
    };
  }
  if (subject.confirmedAs !== undefined)
    return {
      policy_id: CONFIRM_ALREADY_ID,
      reason: `item ${item.id} is confirmed already, as ${subject.confirmedAs}: a guess is stated as the person's own once, so nothing is written`,
      scope_to: item.scope,
    };
  if (item.status === "retired")
    return {
      policy_id: CONFIRM_NOT_A_GUESS_ID,
      reason: `item ${item.id} is retired: only a standing guess, active or waiting as a candidate, is confirmed`,
      scope_to: item.scope,
    };
  // Found by card TW8's delegation property: a guess closed at its own start
  // covers no time, so it states nothing a person could make theirs.
  if (item.valid_to !== null && compareTimestamps(item.valid_to, item.valid_from) <= 0)
    return {
      policy_id: CONFIRM_NOT_A_GUESS_ID,
      reason: `item ${item.id} covers no time: its validity window closes at ${item.valid_to}, where it starts, so it states nothing to confirm; state the fact in your own words instead`,
      scope_to: item.scope,
    };
  if (subject.origin !== "inferred")
    return {
      policy_id: CONFIRM_NOT_A_GUESS_ID,
      reason: `item ${item.id} is no guess: its content is ${
        subject.origin === "provided" || subject.origin === "observed"
          ? "already your own statement, so there is nothing to confirm"
          : subject.origin === "adopted"
            ? "an adopted record, which its owner accepts rather than confirms (ADR 0049)"
            : "someone else's words, which are never made the person's own; state the fact in your own words"
      } (ADR 0063, decisions 4 and 5)`,
      scope_to: item.scope,
    };
  // Card TW62: a delegated confirmation names its plan, the guess as it stands.
  if (delegated) {
    const r = planRefusal(item.owner, plan, plans.confirm(item));
    if (r !== null) return { ...r, scope_to: item.scope };
  }
  return null;
}

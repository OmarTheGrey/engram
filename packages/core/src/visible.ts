// What a viewer may see of the log (plan docs/tasks/gate-b-plan.md, decision
// 5; ADR 0027, decision 7 and its amendments). A pure rule over the actor,
// the log, the policy and the projection, decided here so no surface filters
// the timeline by hand (AGENTS.md rule 1).
//
// Which events: an event is shown to a member of a scope it names, its source
// scope or its target scope, whose level the read matrix lets the viewer read,
// and to the viewer who made it (`event.actor` is the viewer's id) when it
// names no scope (review finding RV7-R2 of PR #61: the CLI and the server
// build a role context under the person's own id, so a maker's exemption for
// every event would show it the person scope's events). The read matrix
// rule is `readableScope` (card RV7, core review finding RV-CORE-4): a role
// context that is a member of a person scope reads none of it (ADR 0021), so
// it sees none of its events either, whose ids, actors and lint reasons (a
// content hash) would tell it what the read withholds. An event that names no
// scope is shown only to its maker:
// every read (scope_from and scope_to are null: a read spans the reader's
// reach, and its reason counts items out of that reach, decision D5), every
// bypass_blocked event, and a write denied by the schema rule before a valid
// scope was known. A promotion refused for an item the promoter cannot access
// withholds its source scope and keeps its target. One event of those is not
// its maker's: a recorded membership change (card GV32b,
// plane/governance.ts), whose actor is only whoever started the process that
// found it. It is shown to the actor whose memberships changed and to no one
// else here; the audit scope's members are shown every one by policyHistory.
// A recorded policy change stays its maker's. An event leaving a member
// scope (a promotion out of it, the retire that supersedes the source) is
// shown to that scope's members: it changed an item they could see. So is a
// write that moves an item out of a scope (card E8.10's verification, V-1):
// its event records `scope_from: null`, so the scope it left is derived from
// the item's previous version among the events given (moveSources), and a
// member of that scope who may not read the new one is shown only that the
// item moved out (movedOutEvent): its id, the mover, the time and the scope
// it left, under a fixed rule id and reason (MOVED_OUT_ID), never the write's
// own rule id (which can name a content guard's verdict on the moved version,
// or the level of the scope it went to; second verification of card E8.10,
// V2-1), its reason, the scope it went to or its item.
// A caller that passes a slice of the log misses a move whose previous version
// lies before the slice, and so shows it to fewer viewers, never more.
//
// What of each event (review finding R3-4): membership decides which events
// show, but an event's `item`, the full item state an allowed write or
// promotion carries, is shown only when the read filter would return that
// item to the viewer now (Plane.read's evaluateRead, at `at`): in a scope the
// read matrix lets the viewer read, or through a grant naming it; active; not
// past its ttl; inside its validity window. Both the item as the event
// carries it and the item as the projection holds it now must pass, so a
// version since retired, expired or moved out of reach is not shown. An event
// whose item is withheld keeps every other field.
//
// What of each item (card RD1; lead-decisions item 36, answered (a), and
// card E8.15c's finding on the read route's lineage). Every answer that
// gives an actor an item, a read, a by-id read, a shown event, a promotion,
// a bundle row or a supersede plan's close, gives it through `disclosedItem`,
// so the CLI, the HTTP API, MCP, the pi extension and the inspector agree:
// - Grants. The item's owner (its id is the item's owner and it may read the
//   item's scope, as Plane.changeGrants and whoCanReadItem know it) is shown
//   every grant; anyone else only the grants whose `to` names it
//   (grantMatches), expired or not. A member of the scope who is neither
//   owner nor grantee is shown none. A read's grants_used is numbered by the
//   grants shown (`disclosedGrantsUsed`), so its place never tells a grantee
//   how many grants come before its own (as E2.13-4 keeps it out of
//   who-can-read). A reason that quotes a grant (a grant change, a write the
//   grant rules refuse, the plane's narrowing after an adoption) or carries a
//   clause about grants (adoption's dropped grants, a mend's removed ones, a
//   promotion's count of grants not carried) is shown whole only to its
//   maker and the item's owner (`disclosedReason`; RD1 review findings 1
//   and 4).
// - Lineage. An id a lineage names is shown only when ADR 0047's by-id rule
//   would let the actor ask for it (`idShownTo`): the item under it is
//   projected and either in a scope the actor may read (readableScope; the
//   actor already sees that scope's events, which name it) or admitted to the
//   actor by the read filter at the answer's time. Any other id is dropped,
//   with no count and no placeholder, as the inspector's item page leaves it
//   (packages/ui/src/provenance.ts).
// What a refusal or a count tells (card RD2): a read event is shown to its
// maker without the count of the projected items outside its reach
// (read-reason.ts shownReadReason); a promotion's retire of its source names
// the successor, and the promotion event carries its id, only for a viewer
// who may ask for that id by id (idShownTo), as an id the log never held
// would be named to no one.
// What an owner is shown of another's read (card TW14): readShownToOwner,
// the owner's record's view of a read that returned the owner's items, apart
// from the timeline, which eventVisibleTo still decides alone.
// The log is unchanged: only what an answer shows is narrowed.
import type { Actor } from "./actor.ts";
import { withoutSpans } from "./ends.ts";
import { erases } from "./events.ts";
import { ADOPT_NARROWED_ID } from "./plane/commit.ts";
import { membershipSubject } from "./plane/governance.ts";
import { readAskedOf, shownReadReason } from "./plane/read-reason.ts";
import {
  evaluateRead,
  GRANT_EXPIRED_ID,
  GRANT_OWNER_ID,
  GRANT_SOURCE_ID,
  GRANT_UNCHANGED_ID,
  grantMatches,
  readableScope,
  WRITE_GRANT_ID,
} from "./policy/evaluate.ts";
import { GRANT_CHANGE_ID, GRANT_CONFLICT_ID, GRANT_STATUS_ID } from "./policy/grants.ts";
import { notCarriedClause } from "./policy/promotion.ts";
import type { Withheld } from "./policy/withhold.ts";
import type { Explanation, Grant, MemoryEvent, MemoryItem, Policy } from "./schema.ts";

/**
 * The rule ids whose reasons may quote a grant, and so a grantee, on any
 * op: the grant rules the grant-change gate shares with the write gate
 * (evaluate.ts: `engram/write/grant` for a malformed principal or another
 * class, RD1 review finding 1; an expired or a duplicate grant), and the
 * plane's narrowing of grants an adoption reintroduced (commit.ts).
 */
const GRANT_REASON_IDS: ReadonlySet<string> = new Set([
  ADOPT_NARROWED_ID,
  GRANT_EXPIRED_ID,
  GRANT_UNCHANGED_ID,
  WRITE_GRANT_ID,
]);

/**
 * The grant-change gate's own ids (policy/grants.ts), hidden on its `update`
 * events only: an allowed change and a conflict name the grants, and the
 * owner, source and status refusals are withheld there as before. On a write
 * the owner, source and status rules name the owner, the writer's source or
 * the item's status, never a grantee, so a member keeps those reasons (RD1
 * verification N1).
 */
const GRANT_CHANGE_IDS: ReadonlySet<string> = new Set([
  GRANT_CHANGE_ID,
  GRANT_CONFLICT_ID,
  GRANT_OWNER_ID,
  GRANT_SOURCE_ID,
  GRANT_STATUS_ID,
]);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * The clauses core appends about grants to a reason under another rule id,
 * each cut whole for anyone but the maker and the item's owner: adoption's
 * dropped grants (plane/write.ts, adoptedItem), a store failure's mend
 * (commit.ts, removedGrantsNote), and the count of grants a promotion's new
 * version does not carry (policy/promotion.ts; RD1 review finding 4). A
 * reason may quote an approver's own words, of any length, so each clause is
 * looked for once (card GV66, ends.ts).
 */
const withoutGrantClauses = (reason: string): string =>
  withoutSpans(
    withoutSpans(reason, "; adoption dropped ", "; the plane narrows, never widens"),
    "; the plane removed ",
    `, which an adoption of this write's bytes had reintroduced (${ADOPT_NARROWED_ID})`,
  ).replace(NOT_CARRIED, "");
const NOT_CARRIED = notCarriedPattern();

/** notCarriedClause as a pattern, built from the clause itself so a rewording follows (singular and plural). */
function notCarriedPattern(): RegExp {
  const form = (n: number) =>
    escaped(notCarriedClause(n, "\u0001", "\u0002"))
      .replace(`; ${n} `, "; \\d+ ")
      .replace("\u0001", "\\S+")
      .replace("\u0002", "\\S+");
  return new RegExp(`${form(1)}|${form(2)}`, "g");
}

/** What the item rule needs: the policy, the time, and the projected item of an id. */
export interface EventView {
  policy: Policy;
  /** The time the read filter is evaluated at (ttl, validity, grant expiry). */
  at: string;
  /** The item as the projection holds it now; undefined when it is unknown. */
  current: (itemId: string) => MemoryItem | undefined;
  /** The time validity windows are judged at, for a read that names one (ReadQuery.valid_at); `at` when absent. */
  validAt?: string;
  /**
   * What a withhold in force at `at` keeps from a viewer (card TW11,
   * policy/withhold.ts withheldFrom; plane/withhold.ts withholdLookup):
   * such an item is judged as one the read filter does not admit. Absent:
   * nothing is held back, and every rule below is what it was.
   */
  withheld?: Withheld;
}

/** Whether `viewer` is `item`'s owner as Plane.changeGrants knows it: its id, and a member who may read the scope. */
export function ownsItem(policy: Policy, viewer: Actor, item: MemoryItem): boolean {
  return viewer.id === item.owner && readableScope(policy, viewer, item.scope);
}

/** The grants on `item` that `viewer` is shown: every one to its owner, those naming it to anyone else. */
export function grantsShownTo(policy: Policy, viewer: Actor, item: MemoryItem): Grant[] {
  if (ownsItem(policy, viewer, item)) return item.grants;
  return item.grants.filter((g) => grantMatches(g.to, viewer.id));
}

/**
 * Whether `viewer` may be shown the id `itemId` where a lineage names it:
 * ADR 0047's by-id rule at `view.at` (see the module comment).
 */
export function idShownTo(viewer: Actor, itemId: string, view: EventView): boolean {
  const named = view.current(itemId);
  if (named === undefined) return false;
  // A withheld item answers a by-id read as an unknown id (card TW11), so
  // its id is not shown where a lineage names it either.
  if (view.withheld?.(viewer, named) === true) return false;
  return (
    readableScope(view.policy, viewer, named.scope) ||
    evaluateRead(view.policy, viewer, named, view.at, view.validAt ?? view.at).admitted
  );
}

/**
 * `item` as `viewer` is shown it: its grants and its lineage narrowed (see
 * the module comment), every other field as given. The same object when
 * nothing is narrowed.
 */
export function disclosedItem(viewer: Actor, item: MemoryItem, view: EventView): MemoryItem {
  const grants = grantsShownTo(view.policy, viewer, item);
  const lineage = item.lineage.filter((ancestor) => idShownTo(viewer, ancestor, view));
  if (grants.length === item.grants.length && lineage.length === item.lineage.length) return item;
  return { ...item, grants, lineage };
}

/**
 * A read's grants_used for `item` (`grants[<index>]:<to>`, the index on the
 * item as stored), renumbered by the grants `viewer` is shown of it. A grant
 * that admits a read always names its reader, so it is always shown.
 */
export function disclosedGrantsUsed(
  policy: Policy,
  viewer: Actor,
  item: MemoryItem,
  used: readonly string[],
): string[] {
  if (ownsItem(policy, viewer, item)) return [...used];
  const shown = item.grants.flatMap((g, i) => (grantMatches(g.to, viewer.id) ? [i] : []));
  return used.map((label) => {
    const match = /^grants\[(\d+)\]:(.*)$/s.exec(label);
    const place = match ? shown.indexOf(Number(match[1])) : -1;
    return match && place >= 0 ? `grants[${place}]:${match[2]}` : label;
  });
}

/**
 * What of a read the owner of items it returned is shown (card TW14; ADR
 * 0063 decision 10; ADR 0034 decision 9 and ADR 0047 decision 4 as card TW14
 * amends them): a second, narrower view of a read than the timeline's, which
 * keeps showing the read to its maker only (eventVisibleTo is unchanged).
 */
export interface ReadShownToOwner {
  read_id: string;
  reader: string;
  at: string;
  /** Whether the read was an ask of the owner's twin (card TW13: the log names whom it asked). */
  asked: boolean;
  /** The owner's items it returned, each with the rule and grants that admitted it, in rank order. */
  items: { item_id: string; policy_id: string; grants_used: string[] }[];
}

/**
 * The read `event` as `owner` is shown it in the owner's record, or null when
 * none of it is the owner's to see. The owner is shown a read by another
 * actor (never one by the owner's own id, whatever its source, nor by the
 * owner's import actor `import:<owner>`): its id, its reader, its time, and of
 * `explanations` (the read's stored rows) only those of items `ownerOf` names
 * the owner of: for a plain read, only the items a grant admitted (a member
 * of a shared scope reads it as of right, and showing those reads would let
 * one co-member watch another); for an ask of the owner's twin, which the
 * asker addressed to the owner, every item it returned, and the ask even
 * when it returned nothing. Never the read's reason, counts, other items,
 * scores or ranks, and never its text, which the log does not hold.
 * `ownerOf` gives an item's owner when the read was made, or undefined for an
 * item the owner may no longer be shown (erased, or since handed to another).
 */
export function readShownToOwner(
  owner: string,
  event: MemoryEvent,
  explanations: readonly Pick<Explanation, "item_id" | "policy_id" | "grants_used">[],
  ownerOf: (itemId: string) => string | undefined,
): ReadShownToOwner | null {
  if (event.op !== "read" || event.actor === owner || event.actor === `import:${owner}`)
    return null;
  const asked = readAskedOf(event) === owner;
  const items = explanations
    .filter((x) => ownerOf(x.item_id) === owner && (asked || x.grants_used.length > 0))
    .map((x) => ({ item_id: x.item_id, policy_id: x.policy_id, grants_used: [...x.grants_used] }));
  if (!asked && items.length === 0) return null;
  return { read_id: event.id, reader: event.actor, at: event.ts, asked, items };
}

/**
 * The reason of `event` as `viewer` is shown it. A read's never counts the
 * items outside the reader's reach, and a promotion's retire of its source
 * names the successor only to a viewer who may ask for it by id (card RD2).
 * A reason that quotes grants
 * (GRANT_REASON_IDS, GRANT_CHANGE_IDS, withoutGrantClauses) is shown whole only to the event's maker
 * and the item's owner; anyone else is told what was decided under which
 * rule, not which grants, and no clause about grants.
 */
export function disclosedReason(viewer: Actor, event: MemoryEvent, view: EventView): string {
  // A read is shown only to its maker, without the count of the items outside
  // its reach (card RD2, read-reason.ts shownReadReason).
  if (event.op === "read") return shownReadReason(event.reason);
  if (event.actor === viewer.id) return event.reason;
  // Before the owner's exemption: the owner of a promotion's source may not
  // read the scope its successor went to (card RD2).
  const superseded = supersededReason(viewer, event, view);
  if (superseded !== null) return superseded;
  const item =
    event.item_id === null ? undefined : (view.current(event.item_id) ?? event.item ?? undefined);
  if (item !== undefined && ownsItem(view.policy, viewer, item)) return event.reason;
  if (
    GRANT_REASON_IDS.has(event.policy_id) ||
    (event.op === "update" && GRANT_CHANGE_IDS.has(event.policy_id))
  )
    return withheldGrantReason(event);
  return withoutGrantClauses(event.reason);
}

/** A promotion's retire of its source: `superseded by <id>, its promotion to ...` (promote.ts). */
const SUPERSEDED = /^superseded by (\S+), (its promotion to .*)$/s;

/**
 * The reason of a promotion's retire of its source, as `viewer` is shown it,
 * or null for any other event and for a viewer who may ask for the successor
 * by id (idShownTo, ADR 0047): anyone else, the source's owner included, is
 * told of the promotion's class and target scope, which the event's
 * `scope_to` names, without the successor's id (card RD2; finding E9.16).
 */
function supersededReason(viewer: Actor, event: MemoryEvent, view: EventView): string | null {
  if (event.op !== "retire" || !event.policy_id.endsWith("/promotion/superseded")) return null;
  const m = SUPERSEDED.exec(event.reason);
  if (m === null || successorShown(viewer, event, m[1] as string, view)) return null;
  return `superseded by ${m[2]}`;
}

/**
 * Whether `viewer` is shown the id of a promotion's new version, on the
 * promotion event and on the retire of its source alike (review RD2-4): to
 * the promotion's maker; to a viewer who may read the target scope, where the
 * new version lives or, once erased, lived (ADR 0010 keeps an erased scope's
 * ids for its members); and to a viewer who may ask for it by id (idShownTo,
 * ADR 0047). Anyone else, a member of the source scope who may not read the
 * target, is not.
 */
function successorShown(
  viewer: Actor,
  event: MemoryEvent,
  successor: string,
  view: EventView,
): boolean {
  if (event.actor === viewer.id) return true;
  if (event.scope_to !== null && readableScope(view.policy, viewer, event.scope_to)) return true;
  return idShownTo(viewer, successor, view);
}

/** What a viewer who is neither maker nor owner is told of a reason under a rule that quotes grants. */
function withheldGrantReason(event: MemoryEvent): string {
  const which =
    "which grants is shown only to the item's owner, and each grantee is shown its own on the item";
  const of = event.item_id === null ? "an item" : `item ${event.item_id}`;
  if (event.policy_id === ADOPT_NARROWED_ID)
    return `the plane removed grants of ${of} that an adoption had reintroduced (${event.policy_id}); ${which}`;
  if (event.op === "update")
    return `${event.actor} ${event.decision === "allow" ? "changed" : "asked to change"} the grants of ${of} (${event.policy_id}); ${which}`;
  return `${event.actor}'s ${event.op} of ${of} was ${event.decision === "allow" ? "allowed" : "refused"} under ${event.policy_id}, for its grants; ${which}`;
}

/** `event` as `viewer` is shown it: its item, if any, through disclosedItem, and its reason through disclosedReason. */
export function disclosedEvent<E extends MemoryEvent | Omit<MemoryEvent, "item">>(
  viewer: Actor,
  event: E,
  view: EventView,
): E {
  const full = event as MemoryEvent;
  const reason = disclosedReason(viewer, full, view);
  const item = full.item ? disclosedItem(viewer, full.item, view) : full.item;
  const successor = withheldSuccessor(viewer, full, view);
  if (reason === full.reason && item === full.item && !successor) return event;
  return {
    ...event,
    reason,
    ...(full.item ? { item } : {}),
    ...(successor ? { item_id: null } : {}),
  };
}

/**
 * Whether `event` is a promotion whose new version `viewer` is not shown
 * (successorShown): a member of the source scope is shown the promotion,
 * which left a scope it reads, with `item_id` null, as the retire of its
 * source names no successor to it (card RD2). The source's id stays in the
 * reason. A promotion in place keeps its id, which the viewer read.
 */
function withheldSuccessor(viewer: Actor, event: MemoryEvent, view: EventView): boolean {
  if (event.op !== "promote" || event.item_id === null || event.decision !== "allow") return false;
  if (event.scope_from === event.scope_to) return false;
  return !successorShown(viewer, event, event.item_id, view);
}

/**
 * A tracker of moves out, fed the log's events in order: for each event, the
 * scope it moves an item out of, or undefined. An allowed event carrying an
 * item into a scope other than its previous version's moves it out of that
 * scope, unless the event already names it as its `scope_from` (a promotion
 * out does). An erasure forgets the item.
 */
function moveTracker(): (event: MemoryEvent) => string | undefined {
  const scopeOf = new Map<string, string>();
  return (e) => {
    if (e.decision !== "allow" || e.item_id === null) return undefined;
    if (erases(e)) {
      scopeOf.delete(e.item_id);
      return undefined;
    }
    if (!e.item || e.item.id !== e.item_id) return undefined;
    const before = scopeOf.get(e.item_id);
    scopeOf.set(e.item_id, e.item.scope);
    return before !== undefined && before !== e.item.scope && e.scope_from !== before
      ? before
      : undefined;
  };
}

/** The scope each move out among `events` left, by event id (see the module comment and moveTracker). */
export function moveSources(events: readonly MemoryEvent[]): Map<string, string> {
  const track = moveTracker();
  const out = new Map<string, string>();
  for (const e of events) {
    const left = track(e);
    if (left !== undefined) out.set(e.id, left);
  }
  return out;
}

/**
 * Whether `event` is dropped for `viewer` because it is of an item withheld
 * from it (card TW11; card GV31's fifth and sixth fix passes): a by-id read
 * answers that id unknown, so no event of it is shown, a retention decision
 * the viewer's own write or sweep caused among them (dropped, not answered
 * with its id null, so nothing counts it either). The viewer's own other acts
 * naming the id (a refused write, a promotion) stay: that id is its own input,
 * and dropping them would tell it from an unknown one. Where no withhold is
 * in force (view.withheld absent or false), nothing is dropped.
 */
export function droppedFor(viewer: Actor, event: MemoryEvent, view: EventView): boolean {
  if (view.withheld === undefined || event.item_id === null) return false;
  const named = view.current(event.item_id) ?? event.item ?? undefined;
  if (named === undefined || !view.withheld(viewer, named)) return false;
  const retention = (event.op === "evict" || event.op === "retire") && event.decision === "allow";
  return event.actor !== viewer.id || retention;
}

/**
 * The timeline's predicate, to be called once per event of the log in seq
 * order: eventVisibleTo with moves out, less the events droppedFor drops.
 * visibleEvents filters by it, and the scope diff (card E8.10) and a viewer's
 * audit statement (card E9.15) count by it, so all three count exactly the
 * events the timeline shows.
 */
export function shownInLogOrder(viewer: Actor, view: EventView): (event: MemoryEvent) => boolean {
  const track = moveTracker();
  return (e) => eventVisibleTo(viewer, e, view.policy, track(e)) && !droppedFor(viewer, e, view);
}

/** Whether `viewer` may see `event` at all under `policy` (see the module comment); `movedFrom` is the scope a move out left (moveSources). */
export function eventVisibleTo(
  viewer: Actor,
  event: MemoryEvent,
  policy: Policy,
  movedFrom?: string,
) {
  const reads = (scope: string | null | undefined) =>
    scope !== null && scope !== undefined && readableScope(policy, viewer, scope);
  if (reads(event.scope_from) || reads(event.scope_to) || reads(movedFrom)) return true;
  // A membership change is its subject's, never the recorder's (card GV32b's
  // review): a server started --as someone records everyone's under that id.
  // One whose record does not read back names no subject, so it is no one's.
  const changed = membershipSubject(event);
  if (changed !== undefined) return changed === viewer.id;
  // The maker sees its own event only when the event names no scope (a read,
  // a bypass, a schema deny): a role context under the person's own id is the
  // same maker, and must not see the person scope's events (review finding
  // RV7-R2 of PR #61).
  return event.actor === viewer.id && event.scope_from === null && event.scope_to === null;
}

/** The rule id a move out is shown under, in place of the write's own (V2-1). */
export const MOVED_OUT_ID = "engram/timeline/moved-out";

/** The reason a move out is shown with: fixed words, nothing of the write's own reason. */
export const movedOutReason = (actor: string, itemId: string | null, left: string) =>
  `${actor} moved item ${itemId} out of ${left} into a scope you may not read`;

/**
 * A move out of `left` as a member of `left` who may not read the item's new
 * scope is shown it: the item's id, the mover, the time and the decision, with
 * `left` as its source, no target and no item, under MOVED_OUT_ID and
 * movedOutReason (card E8.10's verifications, V-1 and V2-1).
 */
export function movedOutEvent(event: MemoryEvent, left: string): MemoryEvent {
  const { item: _withheld, ...rest } = event;
  return {
    ...rest,
    scope_from: left,
    scope_to: null,
    policy_id: MOVED_OUT_ID,
    reason: movedOutReason(event.actor, event.item_id, left),
  };
}

/** Whether the read filter would return `item` to `viewer` at `view.at`, as carried and as it stands now. */
export function itemVisibleTo(viewer: Actor, item: MemoryItem, view: EventView): boolean {
  if (!evaluateRead(view.policy, viewer, item, view.at).admitted) return false;
  // Card TW11: a withhold in force keeps the item, as carried and as it stands now.
  if (view.withheld?.(viewer, item) === true) return false;
  const now = view.current(item.id);
  if (now === undefined) return true;
  if (view.withheld?.(viewer, now) === true) return false;
  return evaluateRead(view.policy, viewer, now, view.at).admitted;
}

/** A write's answer (WriteResult's shape) as `viewer` is shown it: its item and its events through the rules above. */
export function disclosedWrite<
  W extends { item: MemoryItem | null; event: MemoryEvent; retention: readonly MemoryEvent[] },
>(viewer: Actor, written: W, view: EventView): W {
  return {
    ...written,
    item: written.item && disclosedItem(viewer, written.item, view),
    event: disclosedEvent(viewer, written.event, view),
    retention: written.retention.map((e) => disclosedEvent(viewer, e, view)),
  };
}

/**
 * The events `viewer` may see, in the order given (the log's seq order), each
 * without its `item` unless the read filter would return that item to the
 * viewer now, and each as disclosedEvent shows it (card RD1).
 */
export function visibleEvents(
  viewer: Actor,
  events: readonly MemoryEvent[],
  view: EventView,
): MemoryEvent[] {
  const moves = moveSources(events);
  // Card GV31's sixth fix pass: the timeline's own predicate (shownInLogOrder),
  // the one the audit export and the scope diff count by too.
  const shown = shownInLogOrder(viewer, view);
  return events.filter(shown).map((event) => asShown(viewer, event, moves.get(event.id), view));
}

/** An event `viewer` may see as it is shown it; `left` is the scope it moved an item out of, if any. */
function asShown(
  viewer: Actor,
  event: MemoryEvent,
  left: string | undefined,
  view: EventView,
): MemoryEvent {
  const reads = (scope: string | null) =>
    scope !== null && readableScope(view.policy, viewer, scope);
  // Seen only as a move out of a scope the viewer reads (V-1).
  if (left !== undefined && !reads(event.scope_from) && !reads(event.scope_to))
    return movedOutEvent(event, left);
  if (!event.item || itemVisibleTo(viewer, event.item, view))
    return disclosedEvent(viewer, event, view);
  const { item: _withheld, ...rest } = event;
  return disclosedEvent(viewer, rest, view);
}

/**
 * One event as visibleEvents shows it, or null when it shows none of it, for a
 * caller that read the event alone and knows the scope it moved an item out of
 * (`left`) from elsewhere (card GV59d4, plane/timeline.ts).
 */
export function shownEvent(
  viewer: Actor,
  event: MemoryEvent,
  left: string | undefined,
  view: EventView,
): MemoryEvent | null {
  if (!eventVisibleTo(viewer, event, view.policy, left) || droppedFor(viewer, event, view))
    return null;
  return asShown(viewer, event, left, view);
}

/** The ids showing `event` asks of beside its own item's and lineage's: a promotion's new version, which its source's retire names (successorShown). */
export function successorNamed(event: MemoryEvent): string[] {
  if (event.op !== "retire" || !event.policy_id.endsWith("/promotion/superseded")) return [];
  const m = SUPERSEDED.exec(event.reason);
  return m === null ? [] : [m[1] as string];
}

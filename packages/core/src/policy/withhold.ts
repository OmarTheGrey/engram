// Withhold and pause: what a twin keeps back (card TW11, ADR 0069). Pure and
// deterministic, like the other evaluators: no clock (a row is judged at the
// time the caller passes), no store, no model.
//
// A withhold is a row the person sets for their own person scope: an item,
// a facet (card TW6's record: every item whose content names that facet), or
// the whole scope (a pause), kept out of every read but the owner's own
// until a date or until it is lifted. The rows live in the side table
// `withholds` (plane/withhold.ts), never in the policy, and each set and
// clear is one `gate` event. The read filter applies them after
// evaluateRead admits an item (`withheldFrom`, below): an item a row in
// force covers is, for any reader but its owner, out of that reader's reach,
// exactly as an item never granted to it, so it is not a candidate, not
// counted in `filtered`, and its id answers as an unknown id (ADR 0063,
// decision 8; ADR 0047, decision 2). With no row in force nothing changes.
//
// Who. Only the person whose scope it is, from their own person context and
// acting as user, sets or lifts a row; an agent under delegated authority
// acts for its person as user (ADR 0060, decision 4) and may set one, since
// a withhold only narrows who reads, but only with an end at most
// AGENT_WITHHOLD_DAYS after it is set, and never a `sensitive` one; since
// card TW62 it may lift one too, as the person may, on a plan, its act
// recorded as the agent's and a notice to the person until seen (the
// content actor and a model key stay refused). An id or item naming nothing of
// the actor's own scope is refused alike for another person's and for none.
//
// The levels (ADR 0065, decision 2; WeClone's vocabulary, idea only: the
// names and one rule). A row carries one of WeClone's four sensitivity
// levels, in the order WeClone ranks them: `public` names what nothing holds
// back, so no row carries it; `normal` is a withhold for a while ("disregard
// for now"), always with an end; `private`, the default, with an end or
// none; `sensitive` is held in its source: no end, no date lifts it, and no
// grant reaches it, earlier or later, until the person releases it. WeClone's
// rule "when unsure, take the higher level" is kept twice: a row that names
// no level is `private`, the higher of the two a row may hold with or
// without an end; and where several rows cover one item, the highest level
// among those in force is the item's (`heldLevel`).
import type { Actor } from "../actor.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { type Delegation, planRefusal, plans } from "./person-acts.ts";

/** WeClone's four sensitivity levels, lowest first (ADR 0065, decision 2). */
export const WITHHOLD_LEVELS = ["public", "normal", "private", "sensitive"] as const;
export type WithholdLevel = (typeof WITHHOLD_LEVELS)[number];
/** The level a row takes when none is named: "when unsure, take the higher level". */
export const DEFAULT_WITHHOLD_LEVEL: WithholdLevel = "private";

/** What a row holds back: one item, every item of a facet, or the whole scope (a pause). */
export type WithholdTarget = "item" | "facet" | "pause";

/** A row of the side table `withholds`, as the plane reads it. */
export interface WithholdRow {
  id: string;
  /** The person whose scope it is; the scope's name is the person's id. */
  person: string;
  target: WithholdTarget;
  /** The item held back, on an item row. */
  item_id?: string;
  /** The facet held back, on a facet row. */
  facet?: string;
  level: WithholdLevel;
  /** The end, exclusive: in force before it. Absent: until lifted. */
  until?: string;
  set_by: string;
  set_at: string;
  /** The seq of the event that set it. */
  set_seq: number;
  /** Set by an agent under its person's delegated authority. */
  agent: boolean;
}

/**
 * A row as the log's own events rebuild it (rowOfSetEvent, plane/withheld.ts
 * withholdRowsAt): every field but `agent`, which the events do not record
 * for a set within an agent's bound (card GV49: a rebuilt row read false
 * there, a value no event stated, so it carries none).
 */
export type RebuiltWithholdRow = Omit<WithholdRow, "agent">;

/** A row's own fields, as a set asks for it. */
export interface WithholdSpec {
  target: WithholdTarget;
  item_id?: string;
  facet?: string;
  level: WithholdLevel;
  until?: string;
}

/** The rule of an allowed withhold of an item or a facet. */
export const WITHHOLD_SET_ID = "engram/withhold/set";
/** The rule of an allowed lift of a withhold (a release). */
export const WITHHOLD_RELEASE_ID = "engram/withhold/release";
/** The rule of an allowed pause. */
export const WITHHOLD_PAUSE_ID = "engram/withhold/pause";
/** The rule of an allowed resume. */
export const WITHHOLD_RESUME_ID = "engram/withhold/resume";
/** Not the person acting as user from their own person context. */
export const WITHHOLD_OWNER_ID = "engram/withhold/owner";
/** An item or a row that is not the actor's own: alike for another's and for none. */
export const WITHHOLD_UNKNOWN_ID = "engram/withhold/unknown";
/** The same row is already set, or the twin is already paused. */
export const WITHHOLD_DUPLICATE_ID = "engram/withhold/duplicate";
/** A resume while not paused. */
export const WITHHOLD_NOT_PAUSED_ID = "engram/withhold/not-paused";
/** The scope holds WITHHOLD_LIMIT rows. */
export const WITHHOLD_LIMIT_ID = "engram/withhold/limit";
/** An agent's row with no end, a later one than AGENT_WITHHOLD_DAYS, or a sensitive one. */
export const WITHHOLD_AGENT_BOUND_ID = "engram/withhold/agent-bound";
/**
 * A version or a promotion that would take an item a withhold in force holds
 * out of its person scope, refused for every actor until the person releases
 * it (card GV50, item 2; ADR 0069's amendment of 2026-12-23).
 */
export const WITHHOLD_WIDEN_ID = "engram/withhold/widen";

/** Every rule id the withhold acts decide under, for the dogfood report's list. */
export const WITHHOLD_RULE_IDS: readonly string[] = [
  WITHHOLD_AGENT_BOUND_ID,
  WITHHOLD_DUPLICATE_ID,
  WITHHOLD_LIMIT_ID,
  WITHHOLD_NOT_PAUSED_ID,
  WITHHOLD_OWNER_ID,
  WITHHOLD_PAUSE_ID,
  WITHHOLD_RELEASE_ID,
  WITHHOLD_RESUME_ID,
  WITHHOLD_SET_ID,
  WITHHOLD_UNKNOWN_ID,
  WITHHOLD_WIDEN_ID,
];

/** The furthest end an agent's row may have, in days after it is set (as card TW40's opt-outs). */
export const AGENT_WITHHOLD_DAYS = 30;
/** The most rows one person scope holds. */
export const WITHHOLD_LIMIT = 256;

/** The rank of a level, lowest first. */
export const levelRank = (level: WithholdLevel): number => WITHHOLD_LEVELS.indexOf(level);

/** The facet a content names, when it is a record with a facet field: any item, not only a valid fact. */
export function facetOfContent(content: MemoryItem["content"]): string | undefined {
  if (content === null || typeof content !== "object" || Array.isArray(content)) return undefined;
  const facet = (content as { facet?: unknown }).facet;
  return typeof facet === "string" ? facet : undefined;
}

/** Whether `row` covers `item`: an item of the row's person scope, owned by the person, of its target. */
export function covers(row: RebuiltWithholdRow, item: MemoryItem): boolean {
  if (item.scope !== row.person || item.owner !== row.person) return false;
  switch (row.target) {
    case "item":
      return item.id === row.item_id;
    case "facet":
      return facetOfContent(item.content) === row.facet;
    case "pause":
      return true;
  }
}

/** Whether `row` is in force at `at`: before its end, or with none. */
export function inForce(row: Pick<WithholdRow, "until">, at: string): boolean {
  return row.until === undefined || compareTimestamps(at, row.until) < 0;
}

/** The rows in force at `at` that cover `item`, in the order given. */
export function holding<R extends RebuiltWithholdRow>(
  rows: readonly R[],
  item: MemoryItem,
  at: string,
): R[] {
  return rows.filter((r) => inForce(r, at) && covers(r, item));
}

/**
 * Why a version or a promotion of `held` into `toScope` is refused (card
 * GV50, item 2), or null: a withhold covers only items of its person scope
 * (covers), so a version in another scope, or a promotion into one, would
 * take the item out of every row in force that holds it, which only a
 * release may do. Refused for every actor: the owner is told to release the
 * withhold first; anyone else is refused before this as for an unknown id
 * (plane/withheld.ts unlessHeld). The reason names the rows by id only,
 * never a facet or the item's content. Null when `toScope` is the item's own
 * scope or no row in force at `at` covers it.
 */
export function widenRefusal(
  rows: readonly RebuiltWithholdRow[],
  held: MemoryItem,
  toScope: string,
  at: string,
  act: "version" | "promotion",
): { reason: string; policy_id: string } | null {
  if (toScope === held.scope) return null;
  const holds = holding(rows, held, at);
  if (holds.length === 0) return null;
  const ids = holds.map((r) => r.id).join(", ");
  return {
    reason: `item ${held.id} is held back in ${held.scope} by ${holds.length === 1 ? "withhold" : "withholds"} ${ids}: a ${act} into ${toScope} would take it out of ${holds.length === 1 ? "that withhold" : "those withholds"}, so release ${holds.length === 1 ? "it" : "them"} first (engram withhold release <id>, or the tool twin_withholds), then move the item`,
    policy_id: WITHHOLD_WIDEN_ID,
  };
}

/** The highest level among `rows`, or undefined for none: the item's level when several hold it. */
export function heldLevel(rows: readonly RebuiltWithholdRow[]): WithholdLevel | undefined {
  let top: WithholdLevel | undefined;
  for (const r of rows) if (top === undefined || levelRank(r.level) > levelRank(top)) top = r.level;
  return top;
}

/** Whether `reader` reads `item` as its owner: the one reader a withhold never keeps it from. */
export const ownRead = (reader: Pick<Actor, "id">, item: Pick<MemoryItem, "owner">): boolean =>
  reader.id === item.owner;

/**
 * Whether an item is kept from a reader: the predicate the read filter's
 * callers apply after evaluateRead admits. Bound to one time.
 */
export type Withheld = ((reader: Actor, item: MemoryItem) => boolean) & {
  /**
   * Whether deciding `item` for `reader` needs its content (card GV49): only
   * a facet row reads it, so an item a facet row of its person could cover
   * must be read whole first; any other is decided by its id, scope and owner.
   * Absent: the caller passes every item whole.
   */
  needsContent?: (reader: Pick<Actor, "id">, item: Pick<MemoryItem, "scope" | "owner">) => boolean;
  /**
   * The persons with a row in force (card GV8): an item can be kept from a
   * reader only when it lies in one of their scopes and they own it, so a
   * caller counting what a withhold takes from a reach reads those scopes'
   * items alone (items.ts reachOne, reachSome). Absent: any item may be.
   */
  persons?: ReadonlySet<string>;
};

/**
 * The read filter's check over `rows` at `at`: an item is kept from every
 * reader but its owner while a row in force covers it. Undefined when no row
 * is in force, so a caller with nothing held back runs exactly what it ran
 * before the card.
 */
export function withheldFrom(
  rows: readonly RebuiltWithholdRow[],
  at: string,
): Withheld | undefined {
  const live = rows.filter((r) => inForce(r, at));
  if (live.length === 0) return undefined;
  const byPerson = new Map<string, RebuiltWithholdRow[]>();
  for (const r of live) byPerson.set(r.person, [...(byPerson.get(r.person) ?? []), r]);
  const facets = new Set(live.filter((r) => r.target === "facet").map((r) => r.person));
  const withheld: Withheld = (reader, item) =>
    !ownRead(reader, item) && (byPerson.get(item.owner)?.some((r) => covers(r, item)) ?? false);
  // covers reads the content for a facet row alone, and only of an item of
  // the row's person scope that the person owns.
  withheld.needsContent = (reader, item) =>
    !ownRead(reader, item) && item.scope === item.owner && facets.has(item.owner);
  withheld.persons = new Set(byPerson.keys());
  return withheld;
}

/** The words a row is named by in reasons: what it holds and until when, never an item's content. */
export function heldText(
  row: Pick<WithholdRow, "target" | "item_id" | "facet" | "until" | "level">,
) {
  const what =
    row.target === "item"
      ? `item ${row.item_id}`
      : row.target === "facet"
        ? `facet ${row.facet} (each of its items)`
        : "every item";
  return `${what}, level ${row.level}, ${row.until === undefined ? "until lifted" : `until ${row.until}`}`;
}

// Reading a row back from its event (card GV31's seventh fix pass). The side
// table holds the rows as they stand now: a release or a resume deletes its
// row, and an offboarding every row of its person. A signed audit report is
// recounted with the rows as they stood at its head, which only the log
// keeps: each allowed set, pause, release and resume is one `gate` event whose
// reason plane/withhold.ts writes in the words below (heldText's among them),
// and which no erasure rewrites (offboard.ts keeps every reason but a lint's;
// a shred seals a lint's evidence alone). The patterns are anchored at the
// start, so an agent's plan clause after them changes nothing.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SET_WORDS = new RegExp(
  `^withheld (?:item ([^,\\s]+)|facet (\\S+) \\(each of its items\\)), level (normal|private|sensitive), (?:until lifted|until (\\S+)) of (\\S+) as (${UUID}): `,
);
const PAUSE_WORDS = new RegExp(
  `^paused (\\S+)'s twin as (${UUID}): every item of \\S+ is kept from every reader but \\S+, (?:until resumed|until ([^;\\s]+))(?:;|$)`,
);
const RELEASE_WORDS = new RegExp(`^released (?:pause|withhold of .+?) (${UUID}) of \\S+, set by `);
const RESUME_WORDS = new RegExp(`^resumed \\S+'s twin: lifted pause (${UUID}), set by `);

type GateFields = Pick<
  MemoryEvent,
  "op" | "decision" | "item_id" | "policy_id" | "reason" | "actor" | "ts" | "seq"
>;
const allowedGate = (e: GateFields, ids: readonly string[]) =>
  e.op === "gate" && e.decision === "allow" && e.item_id === null && ids.includes(e.policy_id);

/**
 * The row an allowed set or pause event recorded, read from its reason, or
 * undefined for any other event. `agent` is not in the words, so the row
 * carries none (card GV49: it read false before, a value no event stated);
 * no reader of a rebuilt row (withheldFrom, covers) needs it.
 */
export function rowOfSetEvent(e: GateFields): RebuiltWithholdRow | undefined {
  if (!allowedGate(e, [WITHHOLD_SET_ID, WITHHOLD_PAUSE_ID])) return undefined;
  const base = { set_by: e.actor, set_at: e.ts, set_seq: e.seq };
  const set = e.policy_id === WITHHOLD_SET_ID ? SET_WORDS.exec(e.reason) : null;
  if (set !== null) {
    const [, itemId, facet, level, until, person, id] = set;
    if (person !== e.actor) return undefined;
    return {
      id: id as string,
      person,
      target: itemId !== undefined ? "item" : "facet",
      ...(itemId !== undefined ? { item_id: itemId } : { facet: facet as string }),
      level: level as WithholdLevel,
      ...(until === undefined ? {} : { until }),
      ...base,
    };
  }
  const pause = e.policy_id === WITHHOLD_PAUSE_ID ? PAUSE_WORDS.exec(e.reason) : null;
  if (pause === null) return undefined;
  const [, person, id, until] = pause;
  if (person !== e.actor) return undefined;
  return {
    id: id as string,
    person,
    target: "pause",
    level: DEFAULT_WITHHOLD_LEVEL,
    ...(until === undefined ? {} : { until }),
    ...base,
  };
}

/** The id of the row an allowed release or resume event lifted, or undefined for any other event. */
export function liftedRowId(e: GateFields): string | undefined {
  if (!allowedGate(e, [WITHHOLD_RELEASE_ID, WITHHOLD_RESUME_ID])) return undefined;
  const words = e.policy_id === WITHHOLD_RELEASE_ID ? RELEASE_WORDS : RESUME_WORDS;
  return words.exec(e.reason)?.[1];
}

/** What is wrong with a set's level and end, as a surface reports it before the log is touched. */
export function specProblems(spec: Pick<WithholdSpec, "level" | "until" | "target">): string[] {
  const out: string[] = [];
  if (!WITHHOLD_LEVELS.includes(spec.level))
    out.push(`level ${JSON.stringify(spec.level)} is not one of ${WITHHOLD_LEVELS.join(", ")}`);
  else if (spec.level === "public")
    out.push(
      "level public names what nothing holds back: a withhold is normal, private or sensitive",
    );
  else if (spec.level === "sensitive" && spec.until !== undefined)
    out.push(
      "a sensitive withhold is held in its source: it takes no end; a release lifts it (the person's, or their agent's on a plan, card TW62)",
    );
  else if (spec.level === "normal" && spec.until === undefined)
    out.push("a normal withhold is for a while: give it an end (until, or a length)");
  if (spec.target === "pause" && spec.level !== DEFAULT_WITHHOLD_LEVEL)
    out.push("a pause takes no level");
  return out;
}

/** What a set, a lift, a pause or a resume decided. */
export interface WithholdDecision {
  decision: "allow" | "deny";
  policy_id: string;
  /** Why, in words; on allow, null: the plane states what it recorded. */
  reason: string | null;
  /** On a duplicate, the id of the row already set. */
  existing?: string;
}

/** The actor is the person whose scope `person` is, in their own person context. */
function personOf(actor: Actor, person: string): boolean {
  return actor.id === person && actor.level === "person" && actor.memberships.includes(person);
}

const deny = (policy_id: string, reason: string, existing?: string): WithholdDecision => ({
  decision: "deny",
  policy_id,
  reason,
  ...(existing === undefined ? {} : { existing }),
});

/** The same row: target, item, facet, level and end equal. */
const sameRow = (a: WithholdSpec, b: WithholdSpec) =>
  a.target === b.target &&
  a.item_id === b.item_id &&
  a.facet === b.facet &&
  a.level === b.level &&
  a.until === b.until;

/**
 * Whether an agent's withhold or pause goes beyond the bound card TW11 sets
 * it: no end, one more than AGENT_WITHHOLD_DAYS after `at`, or level
 * sensitive (card TW62 makes it a person act, on a plan).
 */
export function beyondWithholdBound(
  spec: Pick<WithholdSpec, "level" | "until">,
  at: string,
): boolean {
  const limit = addSeconds(at, AGENT_WITHHOLD_DAYS * 86_400);
  return (
    spec.level === "sensitive" ||
    spec.until === undefined ||
    (limit !== null && compareTimestamps(spec.until, limit) > 0)
  );
}

/**
 * The set rule, for a withhold and a pause alike. `item` is the projected
 * item an item row names (undefined when the id names none). The actor's
 * own scope is its id; anyone not in their own person context is refused
 * naming nothing; an item not of the actor's own person scope is refused as
 * an unknown id; then the source, an agent's bound, a duplicate and the limit.
 */
export function evaluateSet(
  actor: Actor,
  spec: WithholdSpec,
  item: MemoryItem | undefined,
  existing: readonly WithholdRow[],
  options: {
    delegated?: boolean;
    at: string;
    /** The plan named, for an agent's withhold or pause beyond its bound (card TW62). */
    plan?: string;
    /** The plan the plane words for it beyond the bound. */
    beyond?: string;
  },
): WithholdDecision {
  const verb = spec.target === "pause" ? "pause" : "withhold";
  if (!personOf(actor, actor.id))
    return deny(
      WITHHOLD_OWNER_ID,
      `${actor.id} cannot ${verb}: only a person, from their own person context, keeps back what their own scope holds`,
    );
  if (
    spec.target === "item" &&
    (item === undefined || item.scope !== actor.id || item.owner !== actor.id)
  )
    return deny(
      WITHHOLD_UNKNOWN_ID,
      `${actor.id} has no item ${spec.item_id} in its own person scope; nothing was withheld`,
    );
  if (actor.source !== "user")
    return deny(
      WITHHOLD_OWNER_ID,
      `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user may ${verb} (an agent under delegated authority acts as user for its person)`,
    );
  if (options.delegated === true) {
    const beyond = beyondWithholdBound(spec, options.at);
    // Card TW62: beyond the bound it is a person act, made for the person on
    // the plan the plane words; with no plan it is refused as before.
    if (beyond && options.plan === undefined)
      return deny(
        WITHHOLD_AGENT_BOUND_ID,
        `an agent may ${verb} for its person with an end at most ${AGENT_WITHHOLD_DAYS} days after it is set, and not at level sensitive; one with no end, a later one or a sensitive one is a person act, which an agent makes for its person only on a plan (card TW62)`,
      );
    if (beyond) {
      const r = planRefusal(actor.id, options.plan, options.beyond ?? null);
      if (r !== null) return deny(r.policy_id, r.reason);
    }
  }
  if (spec.target === "pause") {
    const paused = existing.find((r) => r.target === "pause");
    if (paused !== undefined)
      return deny(
        WITHHOLD_DUPLICATE_ID,
        `${actor.id}'s twin is already paused, as ${paused.id}; nothing was added`,
        paused.id,
      );
  } else {
    const same = existing.find((r) => sameRow(r, spec));
    if (same !== undefined)
      return deny(
        WITHHOLD_DUPLICATE_ID,
        `${actor.id} already holds this withhold, set as ${same.id}; nothing was added`,
        same.id,
      );
  }
  if (existing.length >= WITHHOLD_LIMIT)
    return deny(
      WITHHOLD_LIMIT_ID,
      `${actor.id} already holds ${existing.length} withholds, the most one person scope may hold (${WITHHOLD_LIMIT}); release one first`,
    );
  return {
    decision: "allow",
    policy_id: spec.target === "pause" ? WITHHOLD_PAUSE_ID : WITHHOLD_SET_ID,
    reason: null,
  };
}

/**
 * The lift rule, for a release and a resume alike. `row` is the row named
 * (for a resume, the pause; undefined when there is none). A row that is not
 * of the actor's own scope is refused as an unknown id, for another's and
 * for none alike; only the person acting as user lifts their own, or, since
 * card TW62, an agent under their delegated authority, which acts as user for
 * its person, on a plan naming the row as it stands (person-acts.ts), its
 * act recorded as the agent's and a notice to the person until seen. The
 * content actor and a model key stay refused by their source.
 */
export function evaluateLift(
  actor: Actor,
  kind: "release" | "resume",
  asked: string,
  row: WithholdRow | undefined,
  delegation: Delegation = {},
): WithholdDecision {
  if (kind === "resume" && !personOf(actor, actor.id))
    return deny(
      WITHHOLD_OWNER_ID,
      `${actor.id} cannot resume: only a person, from their own person context, resumes their twin`,
    );
  if (kind === "release" && (row === undefined || !personOf(actor, row.person)))
    return deny(WITHHOLD_UNKNOWN_ID, `${actor.id} has no withhold ${asked}; nothing was released`);
  if (actor.source !== "user")
    return deny(
      WITHHOLD_OWNER_ID,
      `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user ${kind === "resume" ? "resumes their twin" : "releases a withhold"}, or an agent under their delegated authority, which acts as user for its person`,
    );
  if (kind === "resume" && row === undefined)
    return deny(WITHHOLD_NOT_PAUSED_ID, `${actor.id}'s twin is not paused; nothing was resumed`);
  if (delegation.delegated === true && row !== undefined) {
    const r = planRefusal(
      row.person,
      delegation.plan,
      kind === "resume"
        ? plans.resume(row, delegation.planSeqs !== false)
        : plans.release(row, delegation.planSeqs !== false),
    );
    if (r !== null) return deny(r.policy_id, r.reason);
  }
  return {
    decision: "allow",
    policy_id: kind === "resume" ? WITHHOLD_RESUME_ID : WITHHOLD_RELEASE_ID,
    reason: null,
  };
}

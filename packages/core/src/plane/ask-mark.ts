// What marks a question asked of a person (card TW16; ADR 0053 as card TW16
// amends it), read by the approval queue, the promotion gate, the write gate,
// offboarding and the ask itself (plane/ask.ts). An ask is an item, never a
// row of its own: a candidate of kind `external` in the asked person's scope,
// owned by the person, whose first allowed write is the ask's own event
// (`engram/ask/open`), appended only by Plane.askPerson. That event, not the
// item's provenance ref, says an item is an ask, so a writer who copies the
// ref onto an item of its own makes nothing an ask; the ref only lets a
// caller skip the log for every item that cannot be one.
//
// Kept apart from ask.ts so the modules that read it (approvals.ts,
// promote.ts, write.ts, offboard.ts) import constants and one lookup, not the
// ask's write path.
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";

/** The ask's own event: the question opened as a request in the person's queue. */
export const ASK_OPEN_ID = "engram/ask/open";
/** The question's close when its owner answered it with a granted note or a grant. */
export const ASK_ANSWERED_ID = "engram/ask/answered";
/** A second open question by one asker to one person, over ASK_OPEN_LIMIT. */
export const ASK_LIMIT_ID = "engram/ask/limit";
/** An answer or decline naming a question that is not the actor's to answer: refused as an unknown id is. */
export const ASK_UNKNOWN_ID = "engram/ask/unknown";
/** An answer or decline by the person acting with a source other than user (an agent's content actor). */
export const ASK_SOURCE_ID = "engram/ask/source";
/** An answer or decline made under the person's delegated authority (an agent session, a delegate key). */
export const ASK_DELEGATED_ID = "engram/ask/delegated";
/** A promotion of a question: it is answered or declined, never promoted. */
export const ASK_PROMOTE_ID = "engram/ask/promote";
/** A write over a question's id: it is answered or declined, never rewritten. */
export const ASK_WRITE_ID = "engram/ask/write";

/** The provenance ref every question carries. */
export const ASK_REF = "engram-ask";
/** The provenance ref of a note written to answer one: `engram-answer#answers=<question id>`. */
export const ANSWER_REF = "engram-answer";
export const ANSWERS_MARK = "#answers=";

/** Could `item` be a question at all, by its own fields (so the log is asked only then)? */
export const mayBeAsk = (item: MemoryItem | undefined): item is MemoryItem =>
  item !== undefined && item.provenance.ref === ASK_REF && item.provenance.kind === "external";

/** The event that opened `item` as a question, or undefined when it is none. */
export function askOpening(db: Db, item: MemoryItem | undefined): MemoryEvent | undefined {
  if (!mayBeAsk(item)) return undefined;
  const row = db
    .prepare(
      "SELECT body FROM events WHERE item_id = ? AND op = 'write' AND decision = 'allow' ORDER BY seq LIMIT 1",
    )
    .get(item.id);
  if (row === undefined) return undefined;
  const event = parseEvent(db, row.body);
  return event.policy_id === ASK_OPEN_ID ? event : undefined;
}

/** Whether `item` is a question asked of a person (its first allowed write is the ask's). */
export const isAsk = (db: Db, item: MemoryItem | undefined): boolean =>
  askOpening(db, item) !== undefined;

/** What the ask's event says when the injection screen or a content guard held the question. */
export const HELD_MARK = "; held by ";

/** The rule that held a question, from its ask event's reason, or null. */
export function heldByIn(reason: string): string | null {
  const at = reason.indexOf(HELD_MARK);
  if (at < 0) return null;
  const rest = reason.slice(at + HELD_MARK.length);
  const end = rest.indexOf(":");
  return end < 0 ? null : rest.slice(0, end);
}

/** Why the person's own act, made with another source, is refused. */
export const askSourceReason = (actor: string, source: string | undefined) =>
  `${actor} acts with source ${source ?? "none"}: answering, granting and declining a question asked of ${actor} is the person's own act, made as user (card TW16)`;

/** Why an act under the person's delegated authority is refused. */
export const askDelegatedReason = (person: string) =>
  `answering, granting and declining a question asked of ${person} is the person's own act (card TW16): an agent acting under ${person}'s delegated authority cannot make it; ${person} answers it themselves, in the inspector's queue or at the command line`;

/** How a decline's reason ends, after the owner's reply. */
export const DECLINED_TAIL = "; the question is retired, never promoted";
/** The words a decline of a question is recorded with; the asker is shown the reply. */
export const declinedReason = (actor: string, askId: string, asker: string, reply: string) =>
  `${actor} declined question ${askId} of ${asker}: ${reply}${DECLINED_TAIL}`;

/** The reply a decline carried, from its event's reason, or null. */
export function replyIn(reason: string): string | null {
  const m = /^\S+ declined question \S+ of \S+: ([\s\S]*)$/.exec(reason);
  if (!m || !(m[1] as string).endsWith(DECLINED_TAIL)) return null;
  return (m[1] as string).slice(0, -DECLINED_TAIL.length);
}

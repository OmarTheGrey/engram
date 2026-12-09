// What marks a twin's answer record in the log (card TW17), and the three
// states card TW18's hold adds to it, read by the responder (twin-answer.ts),
// the hold (hold.ts), the approval queue, the promotion and write gates and
// the owner's record of what was told to whom (card TW14). Kept apart from
// twin-answer.ts, as ask-mark.ts is from ask.ts, so the modules that read it
// (approvals.ts, promote.ts, write.ts, disclosures.ts) import constants and
// pure readers, not the responder's write path.
//
// An answer record is one `model` item of class episodic in the person's own
// scope whose provenance ref names the ask it answers; the words in its
// event's reason, which only the plane writes, say what the event did:
//
//   given     an allowed write of the record, active, its reason carrying
//             TWIN_ANSWER_WORDS (card TW17's answerTwin);
//   held      an allowed write of the record as a candidate, its reason
//             carrying TWIN_ANSWER_WORDS (a review-first mark held it, card
//             TW18, or the write gate did) or, for the owner's edit, HELD_EDIT_WORDS;
//   released  an allowed write of the held record's next version, retired,
//             holding the text as delivered, its reason carrying
//             HELD_RELEASE_WORDS (card TW18's release).
//
// A ref copied onto another item, or a reason without the words, makes
// nothing an answer, a hold or a release.
import { z } from "zod";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { Id, JsonValue, type MemoryEvent, type MemoryItem } from "../schema.ts";

/** The provenance ref every answer record carries, before the ask's read id. */
export const TWIN_ANSWER_REF = "engram-twin-answer";
/** What follows the ref: the read id of the ask the record answers. */
export const TWIN_ANSWER_ASK_MARK = "#ask=";
/** The words an answer record's event reason carries, which only answerTwin writes. */
export const TWIN_ANSWER_WORDS = "a twin's answer (card TW17)";
/** The format every record's content names. */
export const TWIN_ANSWER_FORMAT = "engram.twin.answer/1";
/** The words a held answer's own event carries after the answer's (card TW18). */
export const HELD_WORDS = "held for its owner's review before it leaves (card TW18)";
/** The words the owner's edit of a held answer carries (card TW18). */
export const HELD_EDIT_WORDS = "a held answer edited by its owner (card TW18)";
/** The words the owner's release of a held answer carries (card TW18). */
export const HELD_RELEASE_WORDS = "a held answer released by its owner's review (card TW18)";

/** The prose a held answer was checked as, kept so its release checks it again (card TW18). */
export const HeldReply = z.strictObject({
  answer: z.string(),
  gaps: z.array(z.string()),
  conflicts: z.array(z.strictObject({ item_ids: z.array(z.string()), note: z.string() })),
});
export type HeldReply = z.infer<typeof HeldReply>;

/** A review-first mark as a held record names it (card TW18). */
export const HeldMark = z.strictObject({
  id: z.string(),
  target: z.enum(["facet", "asker", "all"]),
  facet: z.string().nullable(),
  asker: z.string().nullable(),
});
export type HeldMark = z.infer<typeof HeldMark>;

/** What a twin answer's record holds (its content's `twin_answer`). Never the question. */
export const TwinAnswerRecord = z
  .strictObject({
    format: z.literal(TWIN_ANSWER_FORMAT),
    path: z.enum(["answer", "refusal"]),
    asker: z.string(),
    read_id: Id,
    cited_item_ids: z.array(z.string()),
    model: z.string().nullable(),
    text: z.string(),
    stamp: z.record(z.string(), JsonValue),
    /** The earlier answer to the same ask this one supersedes (card TW17's review, finding 9); absent or null for the first. */
    replaces: Id.nullable().optional(),
    /** A held answer's checked prose (card TW18); absent on every answer a mark did not hold. */
    reply: HeldReply.optional(),
    /** The review-first marks that held it (card TW18); absent on every answer a mark did not hold. */
    held_by: z.array(HeldMark).optional(),
  })
  .meta({ description: "One twin answer as recorded in the person's own scope (card TW17)." });
export type TwinAnswerRecord = z.infer<typeof TwinAnswerRecord>;

/** One twin answer as its record's event shows it (twinAnswerIn). */
export interface TwinAnswerLink {
  /** The record's item id. */
  item_id: string;
  /** The person whose twin answered: the record's owner. */
  person: string;
  /** The record's event: its seq and time. */
  seq: number;
  at: string;
  record: TwinAnswerRecord;
}

/** The record an item holds, when its ref, content and scope are an answer record's; else undefined. */
export function recordOf(item: MemoryItem): TwinAnswerRecord | undefined {
  if (!item.provenance.ref.startsWith(`${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}`))
    return undefined;
  const content = item.content as Record<string, unknown> | string;
  if (typeof content !== "object" || content === null) return undefined;
  const record = TwinAnswerRecord.safeParse(content.twin_answer);
  if (!record.success) return undefined;
  if (item.provenance.ref !== `${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}${record.data.read_id}`)
    return undefined;
  if (item.scope !== item.owner) return undefined;
  return record.data;
}

/** The link of an allowed write of an answer record in `status`, whose reason carries `words`; else undefined. */
function linkOf(
  event: MemoryEvent,
  status: MemoryItem["status"],
  words: readonly string[],
): TwinAnswerLink | undefined {
  if (event.op !== "write" || event.decision !== "allow" || !event.item) return undefined;
  const item = event.item;
  if (item.status !== status) return undefined;
  if (!words.some((w) => event.reason.includes(w))) return undefined;
  const record = recordOf(item);
  if (record === undefined) return undefined;
  return { item_id: item.id, person: item.owner, seq: event.seq, at: event.ts, record };
}

/**
 * The answer released by the owner's review that `event` records (card
 * TW18), or undefined: the held record's next version, retired, holding the
 * text as it was delivered. Pure.
 */
export const releaseIn = (event: MemoryEvent): TwinAnswerLink | undefined =>
  linkOf(event, "retired", [`; ${HELD_RELEASE_WORDS}: `]);

/**
 * The answer given that `event` records, or undefined: card TW17's record
 * written active, a model item whose provenance ref names an ask and whose
 * reason carries TWIN_ANSWER_WORDS, or card TW18's release of a held one.
 * An answer the gate or a mark held as a candidate is not given, so it is
 * none. Pure: a ref copied onto another item, or a reason without the words,
 * makes nothing an answer.
 */
export function twinAnswerIn(event: MemoryEvent): TwinAnswerLink | undefined {
  const released = releaseIn(event);
  if (released !== undefined) return released;
  const link = linkOf(event, "active", [`; ${TWIN_ANSWER_WORDS}: `]);
  if (link === undefined || event.item?.provenance.kind !== "model") return undefined;
  return link;
}

/** Every answer `person`'s twin gave in `events` (the log, in order). Pure. */
export function twinAnswersOf(events: readonly MemoryEvent[], person: string): TwinAnswerLink[] {
  return events.flatMap((e) => {
    const link = twinAnswerIn(e);
    return link !== undefined && link.person === person ? [link] : [];
  });
}

/**
 * The held answer `event` records (card TW18), or undefined: an answer
 * record written as a candidate, by the responder (a review-first mark or
 * the write gate held it) or by its owner's edit. Pure.
 */
export const heldAnswerIn = (event: MemoryEvent): TwinAnswerLink | undefined =>
  linkOf(event, "candidate", [`; ${TWIN_ANSWER_WORDS}: `, `; ${HELD_EDIT_WORDS}: `]);

/** The owner's edit of a held answer `event` records (card TW18), or undefined. Pure. */
export const editIn = (event: MemoryEvent): TwinAnswerLink | undefined =>
  linkOf(event, "candidate", [`; ${HELD_EDIT_WORDS}: `]);

/** Could `item` be an answer record at all, by its own ref (so the log is asked only then)? */
export const mayBeAnswer = (item: MemoryItem | undefined): item is MemoryItem =>
  item?.provenance.ref.startsWith(`${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}`) === true;

/** The event that first held `item` as an answer for its owner, or undefined when it is none. */
export function holdOpening(db: Db, item: MemoryItem | undefined): MemoryEvent | undefined {
  if (!mayBeAnswer(item)) return undefined;
  const row = db
    .prepare(
      "SELECT body FROM events WHERE item_id = ? AND op = 'write' AND decision = 'allow' ORDER BY seq LIMIT 1",
    )
    .get(item.id);
  if (row === undefined) return undefined;
  const event = parseEvent(db, row.body);
  return heldAnswerIn(event) === undefined ? undefined : event;
}

/** Whether `item` is a held answer: its first allowed write held it as a candidate (card TW18). */
export const isHeldAnswer = (db: Db, item: MemoryItem | undefined): boolean =>
  holdOpening(db, item) !== undefined;

/** A review-first mark set (card TW18): one gate event naming no scope. */
export const HOLD_MARK_ID = "engram/hold/mark";
/** A review-first mark cleared (card TW18): one gate event naming no scope. */
export const HOLD_UNMARK_ID = "engram/hold/unmark";
/** A mark or a hold act by the person acting with a source other than user (an agent's content actor). */
export const HOLD_SOURCE_ID = "engram/hold/source";
/** A mark or a held answer that is not the actor's: refused as for an id the log never held. */
export const HOLD_UNKNOWN_ID = "engram/hold/unknown";
/** A promotion of a held answer: it is released, edited or declined, never promoted. */
export const HOLD_PROMOTE_ID = "engram/hold/promote";
/** A write over a held answer's id outside its owner's edit and release: never rewritten. */
export const HOLD_WRITE_ID = "engram/hold/write";
/** An edit whose prose the citation check makes the one refusal: nothing changes. */
export const HOLD_UNCITED_ID = "engram/hold/uncited";
/** A release whose evidence no longer stands as it did when held: nothing is delivered. */
export const HOLD_EVIDENCE_ID = "engram/hold/evidence";
/** The notice an agent's act under the person's delegated authority leaves the person (card TW18). */
export const HOLD_NOTICE_ID = "engram/hold/delegated";

/** Every rule id card TW18 decides under, for the dogfood report's list. */
export const HOLD_RULE_IDS: readonly string[] = [
  HOLD_MARK_ID,
  HOLD_UNMARK_ID,
  HOLD_SOURCE_ID,
  HOLD_UNKNOWN_ID,
  HOLD_PROMOTE_ID,
  HOLD_WRITE_ID,
  HOLD_UNCITED_ID,
  HOLD_EVIDENCE_ID,
  HOLD_NOTICE_ID,
];

/** Why a hold act made with another source than user is refused. */
export const holdSourceReason = (actor: string, source: string | undefined) =>
  `${actor} acts with source ${source ?? "none"}: marking answers review-first, and releasing, editing or declining a held answer, is ${actor}'s governance act, made as user (by ${actor}, or by an agent under ${actor}'s delegated authority), never as an agent's content (card TW18)`;

/** How a decline of a held answer's reason ends, after the owner's reason. */
export const HELD_DECLINED_TAIL =
  "; the held answer is retired, never released, and its asker is given the one refusal";
/** The words a decline of a held answer is recorded with; its asker is never shown the reason. */
export const heldDeclinedReason = (actor: string, itemId: string, asker: string, reply: string) =>
  `${actor} declined the held answer ${itemId} to ${asker}: ${reply}${HELD_DECLINED_TAIL}`;

/**
 * The notice an agent's act under the person's delegated authority leaves
 * the person (the lead's rule of 2026-12-09): one allowed gate event by the
 * person naming no item and no scope, so only the person's own principal
 * sees it, saying what was done and by which event. Card TW62's notice list
 * is where it is read until it is marked seen (the seam this card leaves).
 */
export function holdNotice(
  person: string,
  did: string,
  eventId: string,
  at: string,
  id: string,
): {
  id: string;
  ts: string;
  actor: string;
  schema_version: 1;
  op: "gate";
  item_id: null;
  scope_from: null;
  scope_to: null;
  decision: "allow";
  reason: string;
  policy_id: string;
} {
  return {
    id,
    ts: at,
    actor: person,
    schema_version: 1,
    op: "gate",
    item_id: null,
    scope_from: null,
    scope_to: null,
    decision: "allow",
    reason: `a notice to ${person}: your agent, under your delegated authority, ${did} (event ${eventId}); the act is attested as delegated, and this notice stands until you mark it seen (card TW18)`,
    policy_id: HOLD_NOTICE_ID,
  };
}

// Ask the twin (card TW13; ADR 0063, decisions 6, 7 and 8; ADR 0068): a
// colleague's question about a person, answered with evidence and never with
// prose.
//
// twinEvidence(plane, asker, person, question, at) makes one Plane.read with
// the asker's own actor, never the person's: the read filter alone decides
// what is in the answer, so only what the person granted to the asker (or to
// a pattern naming it) and what the asker may read as a member of a scope
// can be returned (decision 6). The read is narrowed (ReadQuery.within) to
// the items whose owner is the person when the read is judged, so a role
// item handed over at offboarding is its successor's, and to what the read
// filter admits: an item it removes (not active, past its ttl, outside the
// validity window, reached through an ended grant or a grant of another
// class) is dropped before counting, in any scope. The read event therefore
// counts nothing but what it returns and names exactly the evidence, and the
// question's words are matched as any read's text is (ADR 0009) but never
// recorded: the event's reason is counts and clauses only.
//
// The answer is the read's items arranged as evidence (arrangeEvidence,
// pure): each with its id, version, scope, class, kind, standing (from the
// log's own record of who made the content, card TW6's standingOf), its
// profile fact's facet and key when it is one, content, validity, rank and
// score, and whether membership or a grant admitted it, with the rule and
// the grant as the asker is shown them (card RD1); under one disclosure line.
// When nothing is returned the answer is one refusal (decision 8), the same
// words, shape and read event whether the person shared nothing with the
// asker, holds nothing that matches, or does not exist: the refusal says it
// does not say which. No model is called; prose is the asker's own agent's,
// or card TW17's responder's, which composes from the evidence of an ask
// already made (plane/twin-answer.ts, twinAskEvidence) and reads nothing.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { ItemOrigin, Plane, ReadResult, ReadWithin } from "../plane.ts";
import {
  type Explanation,
  Grant,
  JsonValue,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  ProvenanceKind,
  Scope,
  Timestamp,
} from "../schema.ts";
import { Facet, factOf } from "../twin/facets.ts";
import { Standing, standingOf } from "../twin/profile.ts";
import { readAskedOf, readValidAt, shownReadReason } from "./read-reason.ts";

/** The longest question an ask takes, in characters. */
export const QUESTION_MAX = 2000;

/**
 * Words a question is not matched on (a read matches any of its terms
 * against content, and a store's search may ask for all of them): asking
 * "what is the deploy routine?" reads with `deploy routine`. When a question
 * holds nothing else, its own words are kept.
 */
export const QUESTION_STOP_WORDS: readonly string[] = [
  "a",
  "about",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "has",
  "have",
  "how",
  "i",
  "if",
  "in",
  "is",
  "it",
  "its",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "she",
  "he",
  "her",
  "his",
  "should",
  "so",
  "that",
  "the",
  "their",
  "them",
  "there",
  "they",
  "this",
  "to",
  "us",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
];
const STOP = new Set(QUESTION_STOP_WORDS);

/**
 * The narrowing every ask reads with: the person's items (by owner, in any
 * scope), only what the read filter admits, each returned item's origin
 * from the log (for its standing), and the person named in the log's own
 * record of the read, never in what the asker is shown (`logOwner`).
 */
export const TWIN_ASK_WITHIN = (person: string): ReadWithin => ({
  owner: person,
  origins: true,
  admitted: true,
  logOwner: true,
});

/** The disclosure line every evidence answer carries, with `{person}` and `{asker}` filled in. */
export const TWIN_DISCLOSURE =
  "Evidence from {person}'s twin, read as {asker}: only items {person} shared with {asker}, or that {asker} may read as a member of their scope, each with the rule that admitted it. No model was called, and {person} has not reviewed this answer: it is {person}'s record, not {person}'s reply.";

/**
 * The one refusal (ADR 0063, decision 8), with `{person}` and `{asker}` filled
 * in: the same words whether nothing was shared with the asker, nothing
 * matches, or there is no such person.
 */
export const TWIN_REFUSAL =
  "{person}'s twin has nothing it may tell {asker} about this. It does not say whether nothing was shared with {asker}, nothing matches, or there is no such person. {asker} may ask {person} directly.";

const fill = (template: string, person: string, asker: string) =>
  template.replaceAll("{person}", person).replaceAll("{asker}", asker);

/** The disclosure line of an ask by `asker` of `person`'s twin. */
export const twinDisclosure = (person: string, asker: string) =>
  fill(TWIN_DISCLOSURE, person, asker);

/** The refusal of an ask by `asker` of `person`'s twin. */
export const twinRefusal = (person: string, asker: string) => fill(TWIN_REFUSAL, person, asker);

export const TwinEvidenceItem = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    /** Where the item lives: the person's scope, or a role, team or org scope. */
    scope: z.string(),
    class: MemoryClass,
    /** The kind the plane recorded for this version (ADR 0004; card TW61's floor). */
    kind: ProvenanceKind,
    /** Who made its content, from the log (card TW6): confirmed, adopted, guessed or external. */
    standing: Standing,
    /** Its profile fact's facet and key, when it is one (card TW6); else null. */
    fact: z.strictObject({ facet: Facet, key: z.string() }).nullable(),
    content: z.union([z.string(), z.record(z.string(), JsonValue)]),
    confidence: z.number(),
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
    /** Its place in the read's ranking, from 1. */
    rank: z.int().positive(),
    /** The read's score, with its named components (ADR 0009). */
    score: z.strictObject({ total: z.number(), components: z.record(z.string(), z.number()) }),
    /** What admitted it: the asker's membership of its scope, or a grant naming the asker. */
    admitted_by: z.enum(["membership", "grant"]),
    /** The rule that admitted it: the read explanation's policy_id. */
    policy_id: z.string(),
    /** The grants the read used, as the asker is shown them (`grants[<index>]:<to>`, card RD1). */
    grants_used: z.array(z.string()),
    /** The first grant that admitted it, as the asker is shown it; null when membership did. */
    grant: Grant.nullable(),
  })
  .meta({
    description:
      "One item of a twin's evidence: what the asker's own read returned of the person's items, with the rule or grant that admitted it.",
  });
export type TwinEvidenceItem = z.infer<typeof TwinEvidenceItem>;

export const TwinEvidence = z
  .strictObject({
    /** `evidence` when the read returned anything of the person's, else `refused`. */
    outcome: z.enum(["evidence", "refused"]),
    /** The person asked about, as the asker named them: person:<id>. */
    person: z.string(),
    /** Who asked, and whose read it was: always the caller. */
    asker: z.string(),
    /** The read event's id: what explain answers for, and what card TW17's responder cites. */
    read_id: z.string(),
    /** The time access was judged at: the read event's ts. */
    at: Timestamp,
    /** The time validity windows were judged at: `at` unless the asker named one. */
    valid_at: Timestamp,
    disclosure: z.string(),
    /** The one refusal when nothing is returned (decision 8); null with evidence. */
    refusal: z.string().nullable(),
    items: z.array(TwinEvidenceItem),
  })
  .meta({
    description:
      "A twin's answer to one question (card TW13, ADR 0063 decisions 6 to 8): the person's items the asker's own read returned, each with its admitting rule, under a disclosure line; or one refusal, the same whether nothing was shared, nothing matches or there is no such person. No model wrote it.",
  });
export type TwinEvidence = z.infer<typeof TwinEvidence>;

/** An ask's answer and the read event that made it, as the asker is shown it. */
export interface TwinAsk {
  evidence: TwinEvidence;
  event: MemoryEvent;
}

/** Options of an ask. */
export interface TwinAskOptions {
  /** The time validity windows are judged at (ReadQuery.valid_at); the read's time when absent. */
  valid_at?: string;
}

/** The words a question is matched on: punctuation dropped, lower case, stop words left out unless nothing else remains. */
export function questionTerms(question: string): string[] {
  const words = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
  const kept = words.filter((w) => !STOP.has(w));
  return [...new Set(kept.length > 0 ? kept : words)];
}

function checkAsk(person: unknown, question: unknown, validAt: unknown): void {
  if (
    typeof person !== "string" ||
    !person.startsWith("person:") ||
    !Scope.safeParse(person).success
  )
    throw new InvalidCallError(
      `twinEvidence: invalid person ${JSON.stringify(person)}; expected a person scope, person:<id>`,
    );
  if (typeof question !== "string" || question.length > QUESTION_MAX)
    throw new InvalidCallError(
      `twinEvidence: invalid question; expected text of at most ${QUESTION_MAX} characters`,
    );
  if (questionTerms(question).length === 0)
    throw new InvalidCallError(
      "twinEvidence: the question has no words to match; ask in words, letters or digits",
    );
  if (validAt !== undefined && !Timestamp.safeParse(validAt).success)
    throw new InvalidCallError(
      `twinEvidence: invalid valid_at ${JSON.stringify(validAt)}; expected a UTC ISO 8601 timestamp with a Z`,
    );
}

/**
 * The twin of `person` asked `question` by `asker`, at `at`: one narrowed
 * Plane.read as the asker (TWIN_ASK_WITHIN), arranged as evidence or the one
 * refusal. An invalid asker, time, person or question is refused with
 * InvalidCallError before the log is touched.
 */
export async function twinEvidence(
  plane: Pick<Plane, "read">,
  asker: Actor,
  person: string,
  question: string,
  at: string,
  options: TwinAskOptions = {},
): Promise<TwinAsk> {
  checkCall(asker, at, "twinEvidence");
  checkAsk(person, question, options?.valid_at);
  const read = await plane.read(asker, {
    text: questionTerms(question).join(" "),
    at,
    ...(options.valid_at === undefined ? {} : { valid_at: options.valid_at }),
    within: TWIN_ASK_WITHIN(person),
  });
  return { evidence: arrangeEvidence(read, asker, person), event: read.event };
}

/**
 * A narrowed read's result arranged as a twin's evidence: pure, deciding
 * nothing. Every returned item is evidence, in the read's rank order; an
 * item another owner holds is never one (the read was narrowed to the
 * person's), and is dropped here too should a caller pass a wider read.
 */
export function arrangeEvidence(
  read: Pick<ReadResult, "items" | "explanations" | "origins" | "event">,
  asker: Actor,
  person: string,
): TwinEvidence {
  const explained = new Map<string, Explanation>(read.explanations.map((e) => [e.item_id, e]));
  const items = read.items
    .filter((item) => item.owner === person && explained.has(item.id))
    .map((item) => evidenceOf(item, explained.get(item.id) as Explanation, read.origins?.[item.id]))
    .sort((a, b) => a.rank - b.rank);
  const at = read.event.ts;
  return {
    outcome: items.length === 0 ? "refused" : "evidence",
    person,
    asker: asker.id,
    read_id: read.event.id,
    at,
    valid_at: readValidAt(read.event) ?? at,
    disclosure: twinDisclosure(person, asker.id),
    refusal: items.length === 0 ? twinRefusal(person, asker.id) : null,
    items,
  };
}

function evidenceOf(
  item: MemoryItem,
  e: Explanation,
  origin: ItemOrigin | undefined,
): TwinEvidenceItem {
  const fact = factOf(item);
  // grants_used names `grants[<index>]:<to>` on the item as the asker is shown it.
  const first = e.grants_used
    .map((label) => /^grants\[(\d+)\]:/.exec(label))
    .find((m) => m !== null);
  const grant = first ? (item.grants[Number(first[1])] ?? null) : null;
  return {
    item_id: item.id,
    version: item.version,
    scope: item.scope,
    class: item.class,
    kind: item.provenance.kind,
    standing: standingOf(item.provenance.kind, origin),
    fact: fact.ok ? { facet: fact.fact.facet, key: fact.fact.key } : null,
    content: item.content as TwinEvidenceItem["content"],
    confidence: item.confidence,
    valid_from: item.valid_from,
    valid_to: item.valid_to,
    rank: e.rank,
    score: e.score,
    admitted_by: e.grants_used.length > 0 ? "grant" : "membership",
    policy_id: e.policy_id,
    grants_used: [...e.grants_used],
    grant,
  };
}

/**
 * One ask of a person's twin as the log records it (card TW13), for the
 * person's record of who asked (card TW14): the read event's id, the asker,
 * when, the items it returned (none for a refusal) and its reason as the
 * asker was shown it (shownReadReason: no whole-log count, no asked-of
 * clause). Never the question, which the log does not hold.
 */
export interface TwinAskRecord {
  read_id: string;
  asker: string;
  at: string;
  item_ids: string[];
  reason: string;
}

/**
 * Every ask of `person`'s twin in `events` (the log's own record, in log
 * order), evidence or refused: each read event whose logged reason names the
 * person (`; asked of <person>`, readAskedOf). Pure; it decides nothing about
 * who may see the list, which is card TW14's, for the person's own eyes.
 */
export function twinAsksOf(events: readonly MemoryEvent[], person: string): TwinAskRecord[] {
  return events
    .filter((e) => readAskedOf(e) === person)
    .map((e) => ({
      read_id: e.id,
      asker: e.actor,
      at: e.ts,
      item_ids: [...(e.item_ids ?? [])],
      reason: shownReadReason(e.reason),
    }));
}

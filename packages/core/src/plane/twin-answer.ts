// The twin responder's core (card TW17; ADR 0063, decision 7; ADR 0068): a
// person's twin answers a colleague's ask in prose, under a citation check,
// and every answer is recorded. The plane calls no model (AGENTS.md rule 4):
// the person's own session composes the prose with its model, or an MCP
// client's agent does with its own, and submits it; this module decides
// whether it may be given, and records what is given.
//
// Where the responder reads (the card's Decision, docs/log/2026-12-09-tw17-
// decision-responder-reads-the-ask.md). The asker's ask is a read the asker
// made through card TW13's route, verified there (ADR 0063, decision 6), and
// the log keeps its items and their explanations. The responder runs in the
// person's own context and never reads as the asker: it takes the read id of
// that ask, and composes only from the items that read returned, as the
// asker was shown them, which the person may see (they are the person's own,
// and card TW14's record already lists them). Nothing is read through
// Plane.read and no read event is appended under any actor's id.
//
// What the evidence is (twinAskEvidence). The ask's items as the asker was
// shown them, each kept only while it still stands for that asker: the
// person still owns it, it is active and unchanged since the ask (the same
// version, so a correction, a retirement or a grant change drops it), no
// withhold in force keeps it from the asker (card TW11), and, when a grant
// admitted it, a grant naming the asker still holds. The twin answers only
// with what it was allowed to tell and may still tell; the asker may always
// ask again. An ask that is not of the caller's twin, one the caller made of
// its own twin, and an id the log never held are answered alike.
//
// What is recorded (answerTwin). The answer that is given, the cited prose or
// the one refusal, as one `model` item of class episodic in the person's own
// scope, whoever submits it (a model wrote its words): its content is
// `{ twin_answer: { path, asker, read_id, cited_item_ids, model, text, stamp } }`
// and never the question, which the log does not hold. It is written through
// the write gate (plannedWrite), decided under the log's lock with its
// evidence derived again in its slot, and its event's reason carries the
// answer's own words, which only this module writes, so a ref copied onto
// another item makes nothing an answer (as card TW8's confirmation is read).
// An answer whose record the gate does not land active is not given: every
// twin answer is in the owner's record (card TW14, twinAnswerEntries), or it
// does not leave. Model content carries no grants (ADR 0004, decision D4),
// so the record is never shared.
//
// The seam card TW18 fills (twinAnswerHold): after the check and the label,
// before the record, an answer the person marked review-first will be held
// for the person instead of given. Until TW18, nothing is held.
//
// The label and the stamp are card TW15's (packages/tag/src/twin.ts), which
// imports core for types only; the caller injects them as `render`, as a
// model call is injected, so core holds the decision and the record and tag
// holds the words.
import { createHash } from "node:crypto";
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { allEvents, eventById, eventsByItem } from "../events.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps, ReadResult } from "../plane.ts";
import { grantMatches } from "../policy/evaluate.ts";
import { type Explanation, Id, JsonValue, type MemoryEvent, type MemoryItem } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { type CitationCheck, checkReply } from "../twin/citations.ts";
import { disclosedItem, type EventView } from "../visible.ts";
import { itemOrigins } from "./origins.ts";
import { accessTime } from "./read.ts";
import { readAskedOf } from "./read-reason.ts";
import {
  arrangeEvidence,
  QUESTION_MAX,
  type TwinEvidence,
  TwinEvidence as TwinEvidenceShape,
  twinAsksOf,
} from "./twin.ts";
import { withholdLookup } from "./withheld.ts";
import { type PlannedRefusal, type PlannedWrite, plannedWrite } from "./write.ts";

/** The provenance ref every answer record carries, before the ask's read id. */
export const TWIN_ANSWER_REF = "engram-twin-answer";
/** What follows the ref: the read id of the ask the record answers. */
export const TWIN_ANSWER_ASK_MARK = "#ask=";
/** The rule of an answer to an ask that is not the caller's twin's to answer (or no ask at all). */
export const TWIN_ANSWER_UNKNOWN_ID = "engram/twin/answer/unknown";
/**
 * The rule of a second answer to an ask already answered that does not name
 * the latest answer it supersedes (card TW17's review, finding 9).
 */
export const TWIN_ANSWER_ANSWERED_ID = "engram/twin/answer/answered";
/** The rule of an answer card TW18's hold kept for the person (not yet used: nothing is held). */
export const TWIN_ANSWER_HELD_ID = "engram/twin/answer/held";
/** The words an answer record's event reason carries, which only answerTwin writes. */
export const TWIN_ANSWER_WORDS = "a twin's answer (card TW17)";
/** The longest prose an answer takes, in characters. */
export const TWIN_ANSWER_MAX = 8000;
/** The longest model name a stamp takes. */
export const TWIN_MODEL_MAX = 200;
/** The format every record's content names. */
export const TWIN_ANSWER_FORMAT = "engram.twin.answer/1";

/** The words of an ask a caller may not answer: the same for an ask of another, one the caller made of itself, and none. */
export const unknownAskReason = (readId: string, person: string) =>
  `no ask ${readId} of ${person}'s twin to answer: the read id names no ask of ${person}'s twin by another actor, so nothing is composed or recorded (card TW17)`;

/** The reply a model composed under card TW15's contract, as it is submitted. */
export const TwinReplyShape = z
  .strictObject({
    answer: z.string().max(TWIN_ANSWER_MAX),
    citations: z.array(z.string().max(200)).max(50).optional(),
    gaps: z.array(z.string().max(1000)).max(50).optional(),
    conflicts: z
      .array(
        z.strictObject({
          item_ids: z.array(z.string().max(200)).max(20),
          note: z.string().max(1000),
        }),
      )
      .max(50)
      .optional(),
  })
  .meta({
    description:
      "A twin's prose as a model composed it under card TW15's answer contract: the answer with its citations inline, and optionally the citations list (which decides nothing), the gaps and the conflicts.",
  });
export type TwinReplyInput = z.infer<typeof TwinReplyShape>;

/** Card TW15's stamp, as an answer carries it. */
export const TwinStampShape = z
  .strictObject({
    format: z.literal("engram.twin.stamp/1"),
    path: z.enum(["evidence", "answer", "refusal", "draft"]),
    ai_system: z.literal(true),
    generated: z.boolean(),
    model: z.string().nullable(),
    on_behalf_of: z.string(),
    audience: z.string(),
    read_id: z.string().nullable(),
    cited_item_ids: z.array(z.string()),
    owner_reviewed: z.boolean(),
    review_ref: z.string().nullable(),
    labelled: z.boolean(),
  })
  .meta({
    description:
      "The machine-readable record every twin answer carries (card TW15; ADR 0063, decision 9): that an AI system produced it, whether and by which model its words were generated, for whom and to whom, the read it rests on, the items it cites, and whether the person reviewed it.",
  });

/** A twin's answer, labelled and stamped (card TW15's TwinAnswer). */
export const TwinAnswerShape = z
  .strictObject({
    path: z.enum(["evidence", "answer", "refusal", "draft"]),
    /** The label, first in the text; null only when the owner hid it on an answer to the owner alone. */
    label: z.string().nullable(),
    body: z.string(),
    /** What the reader is shown: the label, then the body. Plain text, not markup: a surface that renders HTML escapes it. */
    text: z.string(),
    citations: z.array(
      z.strictObject({
        item_id: z.string(),
        trust: z.enum(["stated", "observed", "guessed", "unconfirmed", "external"]).nullable(),
      }),
    ),
    gaps: z.array(z.string()),
    conflicts: z.array(z.strictObject({ item_ids: z.array(z.string()), note: z.string() })),
    stamp: TwinStampShape,
  })
  .meta({
    description:
      "A twin's answer as its reader is shown it (card TW15): the AI label first, the body, the cited items with their trust labels, the gaps and conflicts, and the stamp.",
  });
export type RenderedTwinAnswer = z.infer<typeof TwinAnswerShape>;

/** The citation check's decision, as an answer's caller is shown it. */
export const CitationCheckShape = z
  .strictObject({
    outcome: z.enum(["answer", "refusal"]),
    text: z.string(),
    cited_item_ids: z.array(z.string()),
    recovered: z.array(
      z.strictObject({
        written: z.string(),
        item_id: z.string(),
        how: z.enum(["case", "partial", "title"]),
      }),
    ),
    uncited: z.array(
      z.strictObject({ written: z.string(), why: z.enum(["unknown", "ambiguous"]) }),
    ),
    inference: z.array(z.string()),
    warnings: z.array(z.string()),
    reason: z.string(),
    gaps: z.array(z.string()),
    conflicts: z.array(z.strictObject({ item_ids: z.array(z.string()), note: z.string() })),
    dropped: z.strictObject({ gaps: z.int().nonnegative(), conflicts: z.int().nonnegative() }),
  })
  .meta({
    description:
      "Core's citation check of the submitted prose (card TW17): whether it is an answer or the refusal, the text with each recovered citation written exactly and each uncited one removed, and why.",
  });

/** The ask's evidence as the responder composes from it (twinAskEvidence). */
export const TwinAskEvidence = z
  .strictObject({
    /** False when the read id names no ask of the caller's twin by another actor: nothing is shown. */
    answered: z.boolean(),
    reason: z.string(),
    /** The ask's evidence, each item still standing for its asker; null when not answered. */
    evidence: TwinEvidenceShape.nullable(),
    /** How many of the ask's items no longer stand (changed, retired, withheld, an ended grant) and are left out. */
    dropped: z.int().nonnegative(),
  })
  .meta({
    description:
      "The evidence of one ask of the caller's twin (card TW17), for the person's responder to compose from: the items the asker's read returned, as the asker was shown them, each kept only while it still stands for the asker. Read from the log; appends no event.",
  });
export type TwinAskEvidence = z.infer<typeof TwinAskEvidence>;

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
  })
  .meta({ description: "One twin answer as recorded in the person's own scope (card TW17)." });
export type TwinAnswerRecord = z.infer<typeof TwinAnswerRecord>;

export const TwinAnswered = z
  .strictObject({
    /**
     * answered: cited prose, recorded and given; refused: the one refusal,
     * recorded and given; held: kept for the person (the gate held its record
     * as a candidate, or card TW18's hold), not given; denied: nothing given
     * (no such ask, or the gate refused the record); checked: decided and
     * rendered, nothing recorded (a check).
     */
    outcome: z.enum(["answered", "refused", "held", "denied", "checked"]),
    /** Whether the answer may leave: only when it was recorded active. */
    released: z.boolean(),
    message: z.string(),
    /** The answer as its reader is shown it; null when nothing may be given. */
    answer: TwinAnswerShape.nullable(),
    check: CitationCheckShape.nullable(),
    /** The record, as written; null when nothing was written. */
    item_id: z.string().nullable(),
    event_id: z.string().nullable(),
    decision: z.enum(["allow", "deny", "ask"]).nullable(),
    policy_id: z.string().nullable(),
  })
  .meta({
    description:
      "A twin answer decided and recorded (card TW17): the outcome, whether it may be given, the labelled and stamped answer, core's citation check, and the record's item and event.",
  });
export type TwinAnswered = z.infer<typeof TwinAnswered>;

/**
 * Card TW15's rendering, injected: the cited prose labelled and stamped when
 * the check says it is an answer (twinProseAnswer over the check's text),
 * else the one refusal (twinRefusalAnswer). Pure.
 */
export type TwinAnswerRenderer = (
  evidence: TwinEvidence,
  check: CitationCheck,
  reply: TwinReplyInput,
  model: string,
) => RenderedTwinAnswer;

/** What answerTwin is asked. */
export interface TwinAnswerRequest {
  /** The read id of the ask being answered (card TW13's `read_id`). */
  read_id: string;
  reply: TwinReplyInput;
  /** The model that wrote the prose, `provider/model-id`, as the submitting surface knows it. */
  model: string;
  /** Decide and render only: nothing is written and no event is appended. */
  check?: boolean;
  /**
   * The colleague's question, as they sent it: a gap phrased in its words is
   * kept (checkReply). Never recorded.
   */
  question?: string;
  /** The record id of the latest answer to this ask, which this one supersedes (one answer per ask otherwise). */
  supersedes?: string;
}

/**
 * Card TW18's seam: whether an answer is held for the person before it
 * leaves (the person marked a facet or an asker review-first). Called after
 * the citation check and the label, inside the record's write slot, so a
 * held answer is never recorded as given. Until card TW18 builds the marks,
 * nothing is held: it returns null, and the answer is recorded and given.
 */
export function twinAnswerHold(
  _db: Db,
  _person: string,
  _evidence: TwinEvidence,
  _answer: RenderedTwinAnswer,
  _at: string,
): { policy_id: string; reason: string } | null {
  return null;
}

/** Whether `actor` acts from its own person context: the person, or the person's agent under the same id. */
const ownPersonContext = (actor: Actor) =>
  actor.level === "person" && actor.memberships.includes(actor.id);

/** The ask `readId` names, when it is an ask of `actor`'s twin by another actor; else undefined. */
function askOf(db: Db, actor: Actor, readId: string): MemoryEvent | undefined {
  if (!ownPersonContext(actor) || !Id.safeParse(readId).success) return undefined;
  const event = eventById(db, readId);
  if (event === null || event.op !== "read" || event.decision !== "allow") return undefined;
  if (readAskedOf(event) !== actor.id) return undefined;
  if (event.actor === actor.id || event.actor === `import:${actor.id}`) return undefined;
  return event;
}

/** The stored explanation rows of one read, in rank order. */
function explanationsOf(db: Db, readId: string): Explanation[] {
  return db
    .prepare("SELECT body FROM explanations WHERE read_id = ? ORDER BY rank")
    .all(readId)
    .map((row) => JSON.parse(String(row.body)) as Explanation);
}

/** Whether a grant naming `asker` that admits `item` still holds at `at`. */
const grantHolds = (item: MemoryItem, asker: string, at: string) =>
  item.grants.some(
    (g) =>
      grantMatches(g.to, asker) &&
      (g.class === undefined || g.class === item.class) &&
      (g.expires === undefined || compareTimestamps(g.expires, at) > 0),
  );

/** The ask's evidence, each item still standing for its asker, at `at` (see the module comment). */
function evidenceOfAsk(
  deps: Pick<PlaneDeps, "db" | "policy">,
  person: string,
  ask: MemoryEvent,
  at: string,
): { evidence: TwinEvidence; dropped: number } {
  const { db, policy } = deps;
  const when = accessTime(db, at);
  const asker: Actor = { id: ask.actor, level: "person", memberships: [] };
  const held = withholdLookup(db, when);
  const explanations = explanationsOf(db, ask.id);
  const ids = new Set(ask.item_ids ?? []);
  const view: EventView = { policy, at: when, current: (id) => itemById(db, id) };
  const kept: { item: MemoryItem; explanation: Explanation }[] = [];
  let dropped = 0;
  for (const explanation of explanations) {
    if (!ids.has(explanation.item_id)) continue;
    const now = itemById(db, explanation.item_id);
    const stands =
      now !== undefined &&
      now.owner === person &&
      now.status === "active" &&
      unchangedSince(db, now.id, ask.seq) &&
      !held(asker, now) &&
      (explanation.grants_used.length === 0 || grantHolds(now, ask.actor, when));
    if (!stands) {
      dropped += 1;
      continue;
    }
    kept.push({ item: disclosedItem(asker, now as MemoryItem, view), explanation });
  }
  const items = kept.map((k) => k.item);
  const read: Pick<ReadResult, "items" | "explanations" | "origins" | "event"> = {
    items,
    explanations: kept.map((k) => k.explanation),
    origins: itemOrigins(db, items),
    event: ask,
  };
  return { evidence: arrangeEvidence(read, asker, person), dropped };
}

/**
 * Whether item `id` holds what it held when the ask at `seq` was made: no
 * allowed event after it produced a new state of the item (a new version, a
 * grant change, a retirement, a move).
 */
function unchangedSince(db: Db, id: string, seq: number): boolean {
  return !eventsByItem(db, id).some(
    (e) => e.seq > seq && e.decision === "allow" && e.item !== undefined && e.item !== null,
  );
}

/**
 * The evidence of the ask `readId` of `actor`'s twin, for the responder to
 * compose from (see the module comment). Read from the log; appends nothing.
 * Answered only for an ask of the actor's own twin by another actor, from
 * the actor's own person context; anything else is answered alike, in the
 * same words, whether the read id names another's ask, a plain read, the
 * actor's own ask, or nothing the log holds.
 */
export function twinAskEvidence(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  readId: string,
  at: string,
): TwinAskEvidence {
  checkCall(actor, at, "twinAskEvidence");
  if (typeof readId !== "string" || !Id.safeParse(readId).success)
    throw new InvalidCallError(
      `twinAskEvidence: invalid read id ${JSON.stringify(readId)}; expected an ask's read_id`,
    );
  const ask = askOf(deps.db, actor, readId);
  if (ask === undefined)
    return {
      answered: false,
      reason: unknownAskReason(readId, actor.id),
      evidence: null,
      dropped: 0,
    };
  const { evidence, dropped } = evidenceOfAsk(deps, actor.id, ask, at);
  const n = evidence.items.length;
  return {
    answered: true,
    reason: `the evidence of ${ask.actor}'s ask ${readId} of ${actor.id}'s twin, as ${ask.actor} was shown it: ${n} item${n === 1 ? "" : "s"} still standing${dropped === 0 ? "" : `, ${dropped} left out since changed, retired, withheld or no longer granted`}; compose only from these, cite each claim, and submit the prose to be checked and recorded`,
    evidence,
    dropped,
  };
}

/** The record's item: the given answer as model content of the person's own scope. */
function recordItem(
  id: string,
  person: string,
  readId: string,
  answer: RenderedTwinAnswer,
  asker: string,
  model: string | null,
  at: string,
  replaces: string | null,
): MemoryItem {
  const record: TwinAnswerRecord = {
    replaces,
    format: TWIN_ANSWER_FORMAT,
    path: answer.path === "answer" ? "answer" : "refusal",
    asker,
    read_id: readId,
    cited_item_ids: [...answer.stamp.cited_item_ids],
    model,
    text: answer.text,
    stamp: answer.stamp as unknown as Record<string, z.infer<typeof JsonValue>>,
  };
  return {
    id,
    class: "episodic",
    scope: person,
    owner: person,
    content: { twin_answer: record },
    provenance: {
      kind: "model",
      ref: `${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}${readId}`,
      hash: `sha256:${createHash("sha256").update(answer.text).digest("hex")}`,
      actor: person,
      ...(model === null ? {} : { model }),
    },
    confidence: 0.5,
    valid_from: at,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** The note an answer record's event reason ends with: which ask, which path, how many items. */
function answerNote(person: string, asker: string, readId: string, answer: RenderedTwinAnswer) {
  const n = answer.stamp.cited_item_ids.length;
  return `${TWIN_ANSWER_WORDS}: ${person}'s twin answered ${asker}'s ask ${readId} ${answer.path === "answer" ? `in prose citing ${n} item${n === 1 ? "" : "s"} of its evidence` : "with the one refusal"}; recorded as model content in ${person}'s own scope, never shared, and never the question`;
}

function checkRequest(request: TwinAnswerRequest): void {
  const bad = (what: string) => new InvalidCallError(`answerTwin: ${what}`);
  if (typeof request !== "object" || request === null) throw bad("no request");
  if (!Id.safeParse(request.read_id).success)
    throw bad(`invalid read id ${JSON.stringify(request.read_id)}; expected an ask's read_id`);
  const reply = TwinReplyShape.safeParse(request.reply);
  if (!reply.success)
    throw bad(
      `invalid reply: ${reply.error.issues.map((i) => `${i.path.join(".") || "reply"}: ${i.message}`).join("; ")}`,
    );
  if (
    typeof request.model !== "string" ||
    request.model.trim() === "" ||
    request.model.length > TWIN_MODEL_MAX
  )
    throw bad(`name the model that wrote the prose, at most ${TWIN_MODEL_MAX} characters`);
  if (
    request.question !== undefined &&
    (typeof request.question !== "string" || request.question.length > QUESTION_MAX)
  )
    throw bad(`the question is text of at most ${QUESTION_MAX} characters`);
  if (request.supersedes !== undefined && !Id.safeParse(request.supersedes).success)
    throw bad(
      `invalid supersedes ${JSON.stringify(request.supersedes)}; expected an answer's record id`,
    );
}

/** A line as agreed() compares it: letters and digits only, lower case. */
const bare = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** The rendered answer agrees with the check, and cites only what the check found: else a bug in the renderer. */
function agreed(check: CitationCheck, answer: RenderedTwinAnswer): RenderedTwinAnswer {
  const want = check.outcome === "answer" ? "answer" : "refusal";
  // A renderer may be stricter than the check (an answer it renders as the refusal), never looser.
  if (answer.path !== want && !(want === "answer" && answer.path === "refusal"))
    throw new Error(
      `answerTwin: the renderer gave a ${answer.path} where the check decided ${want}`,
    );
  const cited = new Set(check.cited_item_ids);
  if (answer.stamp.cited_item_ids.some((id) => !cited.has(id)))
    throw new Error(
      "answerTwin: the renderer cites an item the check did not find in the evidence",
    );
  // Every gap and conflict it gives is one the check passed (the review's finding 1): the
  // renderer may shorten or drop a line, never add one.
  const passedGaps = check.gaps.map(bare);
  for (const gap of answer.gaps)
    if (!passedGaps.some((g) => g.startsWith(bare(gap))))
      throw new Error("answerTwin: the renderer gives a gap the citation check did not pass");
  for (const c of answer.conflicts) {
    const ok = check.conflicts.some(
      (k) =>
        c.item_ids.every((id) => k.item_ids.includes(id)) && bare(k.note).startsWith(bare(c.note)),
    );
    if (!ok)
      throw new Error("answerTwin: the renderer gives a conflict the citation check did not pass");
  }
  return answer;
}

/** The answers already given to the ask `readId` of `person`'s twin, in log order. */
const answersTo = (db: Db, person: string, readId: string) =>
  twinAnswersOf(allEvents(db), person).filter((a) => a.record.read_id === readId);

/** Why a further answer to an ask is refused (one per ask unless it supersedes the latest), or null. */
function answeredProblem(
  db: Db,
  person: string,
  readId: string,
  supersedes: string | undefined,
): string | null {
  const latest = answersTo(db, person, readId).at(-1);
  if (latest === undefined)
    return supersedes === undefined
      ? null
      : `ask ${readId} has no answer yet, so ${supersedes} supersedes nothing; answer it without supersedes`;
  if (supersedes === latest.item_id) return null;
  return `ask ${readId} was answered already, recorded as ${latest.item_id} at ${latest.at}; one answer per ask (card TW17's review): to answer it again, supersede that record by naming it in supersedes, and the new record names what it replaces`;
}

/**
 * A twin answer to the ask `request.read_id`, by `actor` (the person, or the
 * person's agent), at `at` (see the module comment): the evidence derived
 * again, core's citation check on the prose, the injected rendering (card
 * TW15's label and stamp), card TW18's hold, then one write through the gate
 * of the answer that is given, as a model item in the person's own scope.
 * An ask the actor may not answer is one deny event (TWIN_ANSWER_UNKNOWN_ID)
 * and nothing is given. With `request.check`, nothing is written and no event
 * is appended. An invalid actor, time or request is refused with
 * InvalidCallError before the log is touched.
 */
export async function answerTwin(
  deps: PlaneDeps,
  actor: Actor,
  request: TwinAnswerRequest,
  at: string,
  render: TwinAnswerRenderer,
): Promise<TwinAnswered> {
  checkCall(actor, at, "answerTwin");
  checkRequest(request);
  const { db } = deps;
  const readId = request.read_id;
  const reply = request.reply;
  const model = request.model.trim();
  const question = request.question;
  type Decided =
    | { kind: "unknown" }
    | { kind: "answered"; reason: string }
    | {
        kind: "ok";
        ask: MemoryEvent;
        evidence: TwinEvidence;
        check: CitationCheck;
        answer: RenderedTwinAnswer;
      };
  const decide = (): Decided => {
    const ask = askOf(db, actor, readId);
    if (ask === undefined) return { kind: "unknown" };
    const problem = answeredProblem(db, actor.id, readId, request.supersedes);
    if (problem !== null) return { kind: "answered", reason: problem };
    const { evidence } = evidenceOfAsk(deps, actor.id, ask, at);
    const check = checkReply(evidence, reply, question === undefined ? {} : { question });
    const answer = agreed(check, render(evidence, check, reply, model));
    return { kind: "ok", ask, evidence, check, answer };
  };
  const none = (
    message: string,
    event: MemoryEvent | null,
    policy_id: string | null = event?.policy_id ?? null,
  ): TwinAnswered => ({
    outcome: "denied",
    released: false,
    message,
    answer: null,
    check: null,
    item_id: null,
    event_id: event?.id ?? null,
    decision: event?.decision ?? null,
    policy_id,
  });

  if (request.check === true) {
    const decided = decide();
    // The same rule names the outcome with and without a check (the review's finding 7).
    if (decided.kind === "unknown")
      return none(unknownAskReason(readId, actor.id), null, TWIN_ANSWER_UNKNOWN_ID);
    if (decided.kind === "answered") return none(decided.reason, null, TWIN_ANSWER_ANSWERED_ID);
    return {
      outcome: "checked",
      released: false,
      message: `checked, nothing recorded: ${decided.check.reason}; submit it without check to record and give it`,
      answer: decided.answer,
      check: decided.check,
      item_id: null,
      event_id: null,
      decision: null,
      policy_id: null,
    };
  }

  // The writer is the person's own context, its source model whoever submits: a model wrote the words.
  const writer: Actor = { ...actor, source: "model" };
  const id = deps.newId();
  let decided: Decided = { kind: "unknown" };
  const written = await plannedWrite(deps, writer, at, (): PlannedWrite | PlannedRefusal => {
    decided = decide();
    if (decided.kind === "unknown")
      return {
        item_id: id,
        scope_to: null,
        reason: unknownAskReason(readId, actor.id),
        policy_id: TWIN_ANSWER_UNKNOWN_ID,
      };
    if (decided.kind === "answered")
      return {
        item_id: id,
        scope_to: actor.id,
        reason: decided.reason,
        policy_id: TWIN_ANSWER_ANSWERED_ID,
      };
    const hold = twinAnswerHold(db, actor.id, decided.evidence, decided.answer, at);
    if (hold !== null)
      return { item_id: id, scope_to: actor.id, reason: hold.reason, policy_id: hold.policy_id };
    const { ask, answer } = decided;
    const generated = answer.path === "answer";
    return {
      actor: writer,
      item: recordItem(
        id,
        actor.id,
        readId,
        answer,
        ask.actor,
        generated ? model : null,
        at,
        request.supersedes ?? null,
      ),
      recordAs: (judged, note) => [
        judged,
        `${note}; ${answerNote(actor.id, ask.actor, readId, answer)}${request.supersedes === undefined ? "" : `; it supersedes the answer ${request.supersedes}`}`,
      ],
    };
  });
  const event = written.event;
  const settled = decided as Decided;
  if (settled.kind === "unknown") return none(unknownAskReason(readId, actor.id), event);
  if (settled.kind === "answered") return none(settled.reason, event);
  const stored = written.item;
  const base = {
    check: settled.check,
    item_id: stored?.id ?? null,
    event_id: event.id,
    decision: event.decision,
    policy_id: event.policy_id,
  };
  if (event.decision !== "allow" || stored === null)
    return {
      ...base,
      outcome: "denied",
      released: false,
      message: `not given: the answer's record was refused (${event.policy_id}): ${event.reason}; every twin answer is recorded in ${actor.id}'s record, so one that cannot be is not given`,
      answer: null,
    };
  if (stored.status !== "active")
    return {
      ...base,
      outcome: "held",
      released: false,
      message: `held, not given: the gate held the answer's record ${stored.id} as a candidate (${event.policy_id}); it is not given while held`,
      answer: null,
    };
  const refused = settled.answer.path === "refusal";
  return {
    ...base,
    outcome: refused ? "refused" : "answered",
    released: true,
    message: refused
      ? `refused: ${settled.check.reason}; the one refusal is recorded as ${stored.id} and may be given to ${settled.ask.actor}`
      : `answered: ${settled.check.reason}; recorded as ${stored.id} and may be given to ${settled.ask.actor}, its label first`,
    answer: settled.answer,
  };
}

/** One ask of the person's twin no answer was given to yet (twinUnansweredAsks). */
export const UnansweredAsk = z
  .strictObject({
    read_id: Id,
    asker: z.string(),
    at: z.string(),
    /** How many items the ask returned (none for a refused ask). */
    item_count: z.int().nonnegative(),
    outcome: z.enum(["evidence", "refused"]),
  })
  .meta({
    description:
      "One ask of the person's twin by another actor that no answer was given to yet (card TW17's review): its read id, asker, time and how many items it returned. Never its question.",
  });
export type UnansweredAsk = z.infer<typeof UnansweredAsk>;

/**
 * Every ask of `actor`'s twin by another actor with no answer given yet, the
 * newest first (card TW17's review, the responder's list): read from the
 * log, appending nothing. Answered only from the actor's own person context;
 * anyone else gets an empty list.
 */
export function twinUnansweredAsks(
  deps: Pick<PlaneDeps, "db">,
  actor: Actor,
  at: string,
): UnansweredAsk[] {
  checkCall(actor, at, "twinUnansweredAsks");
  if (!ownPersonContext(actor)) return [];
  const events = allEvents(deps.db);
  const answered = new Set(twinAnswersOf(events, actor.id).map((a) => a.record.read_id));
  return twinAsksOf(events, actor.id)
    .filter(
      (a) => a.asker !== actor.id && a.asker !== `import:${actor.id}` && !answered.has(a.read_id),
    )
    .map((a) => ({
      read_id: a.read_id,
      asker: a.asker,
      at: a.at,
      item_count: a.item_ids.length,
      outcome: a.item_ids.length > 0 ? ("evidence" as const) : ("refused" as const),
    }))
    .reverse();
}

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

/**
 * The answer `event` records, or undefined when it is none: an allowed write
 * of a model item whose provenance ref names an ask (TWIN_ANSWER_REF) and
 * whose reason carries TWIN_ANSWER_WORDS, which only answerTwin writes, with
 * a record of the answer's shape. Pure: a ref copied onto another item, or a
 * reason without the words, makes nothing an answer.
 */
export function twinAnswerIn(event: MemoryEvent): TwinAnswerLink | undefined {
  if (event.op !== "write" || event.decision !== "allow" || !event.item) return undefined;
  const item = event.item;
  if (item.provenance.kind !== "model") return undefined;
  if (!item.provenance.ref.startsWith(`${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}`))
    return undefined;
  if (!event.reason.includes(`; ${TWIN_ANSWER_WORDS}: `)) return undefined;
  const content = item.content as Record<string, unknown> | string;
  if (typeof content !== "object" || content === null) return undefined;
  const record = TwinAnswerRecord.safeParse(content.twin_answer);
  if (!record.success) return undefined;
  if (item.provenance.ref !== `${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}${record.data.read_id}`)
    return undefined;
  if (item.scope !== item.owner) return undefined;
  return {
    item_id: item.id,
    person: item.owner,
    seq: event.seq,
    at: event.ts,
    record: record.data,
  };
}

/** Every answer `person`'s twin gave in `events` (the log, in order). Pure. */
export function twinAnswersOf(events: readonly MemoryEvent[], person: string): TwinAnswerLink[] {
  return events.flatMap((e) => {
    const link = twinAnswerIn(e);
    return link !== undefined && link.person === person ? [link] : [];
  });
}

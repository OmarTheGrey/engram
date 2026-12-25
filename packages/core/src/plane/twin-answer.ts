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
// Card TW18's hold (twinAnswerHold): after the check and the label, before
// the record, an answer a review-first mark of the person's covers (its
// evidence holds a fact of a marked facet, its asker is marked, or every
// answer is) is recorded as a candidate instead of given: the same record,
// with the checked prose and the marks that held it, which opens one request
// in the person's queue (ADR 0053, decision 2). The person releases, edits
// or declines it (hold.ts); until then nothing is given. The one refusal is
// never held, since nothing of the evidence leaves with it. A mark under a
// policy that routes no request of the person's scope to its owner holds
// nothing back: the answer is not given (TWIN_ANSWER_HELD_ID), since no one
// could release it.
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
import { type Explanation, Id, type MemoryEvent, type MemoryItem, type Policy } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { type CitationCheck, checkReply } from "../twin/citations.ts";
import { disclosedItem, type EventView } from "../visible.ts";
import {
  HELD_WORDS,
  type HeldMark,
  type HeldReply,
  heldAnswerIn,
  TWIN_ANSWER_ASK_MARK,
  TWIN_ANSWER_FORMAT,
  TWIN_ANSWER_REF,
  TWIN_ANSWER_WORDS,
  type TwinAnswerRecord,
  twinAnswersOf,
} from "./answer-record.ts";
import { APPROVAL_REFUSED_ID, approvalQueue } from "./approvals.ts";
import { reviewMarkRows } from "./hold-table.ts";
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

export * from "./answer-record.ts";

/** The rule of an answer to an ask that is not the caller's twin's to answer (or no ask at all). */
export const TWIN_ANSWER_UNKNOWN_ID = "engram/twin/answer/unknown";
/**
 * The rule of a second answer to an ask already answered that does not name
 * the latest answer it supersedes (card TW17's review, finding 9).
 */
export const TWIN_ANSWER_ANSWERED_ID = "engram/twin/answer/answered";
/**
 * The rule of an answer a review-first mark covers that cannot be held,
 * since the policy routes no request of the person's scope to its owner
 * (card TW18): it is not given.
 */
export const TWIN_ANSWER_HELD_ID = "engram/twin/answer/held";
/** The longest prose an answer takes, in characters. */
export const TWIN_ANSWER_MAX = 8000;
/** The longest model name a stamp takes. */
export const TWIN_MODEL_MAX = 200;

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
    /** Present only when an agent released it under the person's delegated authority (card TW18's fix pass). */
    review_by: z.literal("agent").optional(),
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
  /** The person's review before it went (card TW18's release): its event, which the label and stamp name. */
  review?: TwinReviewRef,
) => RenderedTwinAnswer;

/** The event of the person's review of a held answer (card TW18), as card TW15's renderer takes it. */
export interface TwinReviewRef {
  ref: string;
  /** An agent released it under the person's delegated authority: the person did not review it (card TW18's fix pass). */
  by?: "agent";
}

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

/** Why the policy lets no one but the owner of `scope` decide a request there, or null (ADR 0053 as card TW16 amends it). */
function ownerRouteProblem(policy: Policy, scope: string): string | null {
  const route =
    policy.approval?.routes.find((r) => r.scope === scope) ??
    policy.approval?.routes.find((r) => r.scope === "person");
  if (route?.approvers.includes("owner")) return null;
  return policy.approval === undefined
    ? "the policy sets no approval block"
    : `the policy routes no request of ${scope} to its owner`;
}

/** What card TW18's hold decides about one answer: given, held for the person, or not given. */
export type TwinAnswerHold =
  | null
  | { kind: "held"; marks: HeldMark[]; reason: string }
  | { kind: "refused"; policy_id: string; reason: string };

/** A mark as a held record and a reason name it. */
const markWords = (m: HeldMark) =>
  m.target === "facet"
    ? `facet ${m.facet} (mark ${m.id})`
    : m.target === "asker"
      ? `asker ${m.asker} (mark ${m.id})`
      : `every answer (mark ${m.id})`;

/**
 * Card TW18's hold: whether `person`'s review-first marks hold an answer to
 * `asker` composed from `evidence` before it leaves (see the module
 * comment). Called after the citation check and the label, inside the
 * record's write slot, so a held answer is never recorded as given. Reads
 * the marks' side table only; appends nothing.
 */
export function twinAnswerHold(
  deps: Pick<PlaneDeps, "db" | "policy">,
  person: string,
  asker: string,
  evidence: TwinEvidence,
  answer: RenderedTwinAnswer,
): TwinAnswerHold {
  if (answer.path !== "answer") return null;
  const facets = new Set<string>(
    evidence.items.flatMap((i) => (i.fact === null ? [] : [i.fact.facet])),
  );
  const marks: HeldMark[] = reviewMarkRows(deps.db, person)
    .filter(
      (m) =>
        m.target === "all" ||
        (m.target === "asker" && m.asker === asker) ||
        (m.target === "facet" && m.facet !== null && facets.has(m.facet)),
    )
    .map((m) => ({ id: m.id, target: m.target, facet: m.facet, asker: m.asker }));
  if (marks.length === 0) return null;
  const which = marks.map(markWords).join(", ");
  const unrouted = ownerRouteProblem(deps.policy, person);
  if (unrouted !== null)
    return {
      kind: "refused",
      policy_id: TWIN_ANSWER_HELD_ID,
      reason: `${person} marked answers review-first (${which}), but ${unrouted}, so no one could release a held answer: it is not given, and nothing is recorded (card TW18); the answer may be given once the mark is cleared or the policy routes ${person}'s requests to its owner`,
    };
  return {
    kind: "held",
    marks,
    reason: `held for ${person}'s review by ${which}; ${asker} is given nothing until ${person} releases it, and the one refusal if ${person} declines it or it expires`,
  };
}

/** Whether `actor` acts from its own person context: the person, or the person's agent under the same id. */
export const ownPersonContext = (actor: Actor) =>
  actor.level === "person" && actor.memberships.includes(actor.id);

/** The ask `readId` names, when it is an ask of `actor`'s twin by another actor; else undefined. */
export function askOf(db: Db, actor: Actor, readId: string): MemoryEvent | undefined {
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
export function evidenceOfAsk(
  deps: Pick<PlaneDeps, "db" | "policy">,
  person: string,
  ask: MemoryEvent,
  at: string,
): { evidence: TwinEvidence; dropped: number } {
  const { db, policy } = deps;
  const when = accessTime(db, at);
  const asker: Actor = { id: ask.actor, level: "person", memberships: [] };
  const held = withholdLookup(db, when, policy);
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
  held?: { reply: HeldReply; marks: HeldMark[] },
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
    stamp: answer.stamp as unknown as TwinAnswerRecord["stamp"],
    // Card TW18: a held answer keeps its checked prose and the marks that held it.
    ...(held === undefined ? {} : { reply: held.reply, held_by: held.marks }),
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
    status: held === undefined ? "active" : "candidate",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** The checked prose of an answer, as a held record keeps it (card TW18). */
export const heldReplyOf = (check: CitationCheck): HeldReply => ({
  answer: check.text,
  gaps: [...check.gaps],
  conflicts: check.conflicts.map((c) => ({ item_ids: [...c.item_ids], note: c.note })),
});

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
export function agreed(check: CitationCheck, answer: RenderedTwinAnswer): RenderedTwinAnswer {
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

/**
 * Why a held answer to the ask `readId` of `person`'s twin keeps another
 * from being recorded (card TW18), or null: one still waits for the
 * person's review (released, edited or declined by them), or the person
 * declined one, which closes the ask to further answers. An expired hold
 * closes nothing: the twin may answer the ask again.
 */
function heldProblem(
  deps: Pick<PlaneDeps, "db" | "policy">,
  person: string,
  readId: string,
  at: string,
): string | null {
  const events = allEvents(deps.db);
  const held = new Set(
    events.flatMap((e) => {
      const link = heldAnswerIn(e);
      return link !== undefined && link.person === person && link.record.read_id === readId
        ? [link.item_id]
        : [];
    }),
  );
  if (held.size === 0) return null;
  for (const r of approvalQueue(deps.policy, events, at)) {
    if (!held.has(r.item_id)) continue;
    if (r.state === "pending" && !r.due)
      return `ask ${readId} has an answer held for ${person}'s review, ${r.item_id} at version ${r.version} (card TW18): ${person} releases, edits or declines it; no further answer is recorded while it waits`;
    if (r.state === "denied" && r.closed_under === APPROVAL_REFUSED_ID)
      return `ask ${readId} was answered by ${r.item_id}, which ${person} declined (card TW18): the ask is closed to further answers, and its asker was given the one refusal`;
  }
  return null;
}

/** Why a further answer to an ask is refused (one per ask unless it supersedes the latest), or null. */
function answeredProblem(
  deps: Pick<PlaneDeps, "db" | "policy">,
  person: string,
  readId: string,
  supersedes: string | undefined,
  at: string,
): string | null {
  const held = heldProblem(deps, person, readId, at);
  if (held !== null) return held;
  const db = deps.db;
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
    const problem = answeredProblem(deps, actor.id, readId, request.supersedes, at);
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
    const { ask, answer } = decided;
    const hold = twinAnswerHold(deps, actor.id, ask.actor, decided.evidence, answer);
    if (hold?.kind === "refused")
      return { item_id: id, scope_to: actor.id, reason: hold.reason, policy_id: hold.policy_id };
    const held =
      hold?.kind === "held"
        ? { reply: heldReplyOf(decided.check), marks: hold.marks, reason: hold.reason }
        : undefined;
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
        held,
      ),
      recordAs: (judged, note) => [
        judged,
        `${note}; ${answerNote(actor.id, ask.actor, readId, answer)}${request.supersedes === undefined ? "" : `; it supersedes the answer ${request.supersedes}`}${held === undefined ? "" : `; ${HELD_WORDS}: ${held.reason}`}`,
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
      message: event.reason.includes(`; ${HELD_WORDS}: `)
        ? `held, not given: ${actor.id} marked such answers review-first, so the answer's record ${stored.id} waits in ${actor.id}'s approval queue (card TW18); ${settled.ask.actor} is given nothing until ${actor.id} releases, edits or declines it`
        : `held, not given: the gate held the answer's record ${stored.id} as a candidate (${event.policy_id}); it is not given while held, and ${actor.id} may release, edit or decline it from the approval queue (card TW18)`,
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
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
): UnansweredAsk[] {
  checkCall(actor, at, "twinUnansweredAsks");
  if (!ownPersonContext(actor)) return [];
  const events = allEvents(deps.db);
  const answered = new Set(twinAnswersOf(events, actor.id).map((a) => a.record.read_id));
  // Card TW18's fix pass (item 3): an ask whose answer waits for the person's
  // review, or which the person declined, is not waiting for an answer: no
  // further answer is recorded for it (heldProblem). An expired hold is.
  const holds = heldOf(deps, events, actor.id, at);
  return twinAsksOf(events, actor.id)
    .filter(
      (a) =>
        a.asker !== actor.id &&
        a.asker !== `import:${actor.id}` &&
        !answered.has(a.read_id) &&
        !holds.some((h) => h.read_id === a.read_id && h.blocks),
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

/** One held answer's latest request, by its ask, as the responder's lists read it (card TW18). */
interface HeldOfAsk {
  read_id: string;
  asker: string;
  item_id: string;
  version: number;
  held_at: string;
  expires_at: string | null;
  /** Waiting for the person's review: pending and not past its expiry. */
  pending: boolean;
  /** It keeps a further answer from being recorded: pending, or declined by the person. */
  blocks: boolean;
}

/** The person's held answers at their latest requests, in the order first held. */
function heldOf(
  deps: Pick<PlaneDeps, "policy">,
  events: readonly MemoryEvent[],
  person: string,
  at: string,
): HeldOfAsk[] {
  const latest = new Map<string, HeldOfAsk>();
  for (const r of approvalQueue(deps.policy, events, at)) {
    if (r.hold === undefined || r.scope !== person) continue;
    const pending = r.state === "pending" && !r.due;
    latest.set(r.item_id, {
      read_id: r.hold.read_id,
      asker: r.hold.asker,
      item_id: r.item_id,
      version: r.version,
      held_at: latest.get(r.item_id)?.held_at ?? r.opened_at,
      expires_at: r.expires_at,
      pending,
      blocks: pending || (r.state === "denied" && r.closed_under === APPROVAL_REFUSED_ID),
    });
  }
  return [...latest.values()];
}

/** One ask of the person's twin whose answer waits for the person's review (twinAsksAwaitingReview). */
export const AskAwaitingReview = z
  .strictObject({
    read_id: Id,
    asker: z.string(),
    /** When it was asked. */
    at: z.string(),
    /** The held answer and the version waiting. */
    item_id: z.string(),
    version: z.int().positive(),
    /** When the answer was first held, and when its request expires unanswered. */
    held_at: z.string(),
    expires_at: z.string().nullable(),
  })
  .meta({
    description:
      "One ask of the person's twin whose answer waits for the person's review before it leaves (card TW18): its read id, asker and time, and the held answer to release, edit or decline. Never its question.",
  });
export type AskAwaitingReview = z.infer<typeof AskAwaitingReview>;

/**
 * Every ask of `actor`'s twin whose answer a review-first mark (or the write
 * gate) holds for the actor's review, the newest ask first (card TW18's fix
 * pass, item 3): the responder's lists show these as awaiting review, never
 * as unanswered. Read from the log, appending nothing. Answered only from
 * the actor's own person context; anyone else gets an empty list.
 */
export function twinAsksAwaitingReview(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
): AskAwaitingReview[] {
  checkCall(actor, at, "twinAsksAwaitingReview");
  if (!ownPersonContext(actor)) return [];
  const events = allEvents(deps.db);
  const asked = new Map(twinAsksOf(events, actor.id).map((a) => [a.read_id, a.at]));
  return heldOf(deps, events, actor.id, at)
    .filter((h) => h.pending)
    .map((h) => ({
      read_id: h.read_id,
      asker: h.asker,
      at: asked.get(h.read_id) ?? h.held_at,
      item_id: h.item_id,
      version: h.version,
      held_at: h.held_at,
      expires_at: h.expires_at,
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.read_id < b.read_id ? 1 : -1));
}

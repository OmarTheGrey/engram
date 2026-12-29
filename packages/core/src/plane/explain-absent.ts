// Why not this item (card E2.17): for one item and one read, the first stage
// of the read that kept the item out of what it returned, from the
// predicates the read itself decides with, in the order it applies them. The
// idea of caura's recall explanation (core-api/src/core_api/services/
// recall_explain.py, Apache-2.0, commit 8dbb7f40a76c; idea only,
// docs/conventions/absorption.md): a recall explains what it left out as
// well as what it returned. Nothing of its code is taken.
//
// The read (plane/read.ts) runs in this order, and so does the answer:
// 1. reach: a projected item outside the reader's reach (no readable scope,
//    no grant whose `to` names the reader) is never a candidate;
// 2. match: with query text, an item neither the store's search (in the
//    reader's readable member scopes) nor the plane's term match returned is
//    not a candidate; under the core retrieval pipeline, an item with no
//    query term;
// 3. the read filter, evaluateRead's first failing check: status, then ttl,
//    then access (a grant whose class or expiry does not admit it), then the
//    validity window at the read's valid_at;
// 4. the rank cut: under the core pipeline with a limit, an admitted item
//    ranked below the limit.
// An item past every stage is returned: the answer says so (absent false)
// with the rule that admits it. The card listed the stages as "scope,
// grant, validity, status, rank cut"; the answer follows the read's own
// order instead, since the first rule that excluded an item is the one the
// read applied first (a `decision` log entry of card E2.17).
//
// What the answer reveals (RD1's rule, visible.ts; ADR 0047). It is given
// only to an actor entitled to know the item exists: one who may ask for it
// by id (idShownTo: the item is projected and in a scope the actor may read
// as a member, or the read filter admits it to the actor at the read's
// times). Anyone else, and every id the log never held, gets the same
// refusal, word for word but for the id, so the answer is never an existence
// oracle. An entitled actor is never told of the reach or access stages:
// such an actor reads the item's scope or is admitted by a grant, so neither
// can have excluded it. A member told that the filter closed the item learns
// the stage and its rule only, never an instant of the item (its validity
// window or ttl expiry), as who-can-read withholds them (review finding
// E2.13-1). An admitted item's answer names the admitting rule, never a grant.
//
// The answer is a new response type, never stored and never an Explanation
// (so no schema_version bump), and the call appends no event, as explain
// and who-can-read append none: it decides nothing. Plane.read is unchanged.
//
// Which read it explains (review of card E2.17, finding 1): the read with
// the same query over the projection as it stands, at the read's own access
// time (accessTime), before any sweep or adoption. A surface's read with a
// store first runs the store owner's retention sweep and adopts the store's
// records (syncBeforeRead); this call runs neither, since both append
// events. So, for the store's owner, an item past its ttl answers `ttl`
// where the read after its sweep would count it not active (`status`), a
// store record not yet adopted answers as an unknown id until a read adopts
// it, and an edited record is matched on the content the plane holds.
//
// One snapshot (finding 2): the access time and the projection are taken
// together under the log's lock, and both the entitlement and every stage
// are computed from that one projection; the store's search, awaited after
// the lock is released, matches the snapshot's items as the read's does,
// and a write landing meanwhile is not seen.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { currentItems } from "../events.ts";
import { wholeReach } from "../items.ts";
import type { PlaneDeps, ReadQuery } from "../plane.ts";
import { purposeProblem } from "../policy/clearance.ts";
import { evaluateRead, reachable, readableScope } from "../policy/evaluate.ts";
import type { Withheld } from "../policy/withhold.ts";
import { Id, type MemoryItem, type Policy, Timestamp } from "../schema.ts";
import { idShownTo } from "../visible.ts";
import { GUARD_CAP_ID, GUARD_FETCH_LIMIT_ID, GUARD_K_DEFAULT, GUARD_K_MAX } from "./guard.ts";
import { type Asker, asking, everyReached, keptFrom } from "./reached.ts";
import { accessTime, type DecisionView, decideUnrecorded, matching } from "./read.ts";
import { matchesQuery, queryTerms, retrieve } from "./retrieve.ts";
import { matchedTerms } from "./text-index.ts";
import { withholdLookup } from "./withheld.ts";

/** The rule of the match stage: the read's query text did not make the item a candidate. */
export const ABSENT_MATCH_ID = "engram/read/match";
/** The core retrieval pipeline's read limit, when the plane has one (card GV5 adds a pipeline without it). */
const coreLimitOf = (deps: Pick<PlaneDeps, "retrieval">): number | undefined =>
  deps.retrieval?.pipeline === "core" ? deps.retrieval.limit : undefined;

/** The rule of the rank cut: the core retrieval pipeline's read limit. */
export const ABSENT_RANK_CUT_ID = "engram/read/rank-cut";

/** The stages an answer may name, in the read's order. */
export const ABSENCE_STAGES = [
  "match",
  "fetch-cut",
  "status",
  "ttl",
  "validity",
  "rank-cut",
  "cap-cut",
] as const;

export const AbsenceExplanation = z
  .strictObject({
    answered: z.boolean().meta({
      description:
        "False when the plane refuses to answer: for an id the log never held and for an item the asker may not know exists alike. Every other field but item_id, at, valid_at and reason is then null.",
    }),
    item_id: z.string().meta({ description: "The item id asked about, as given." }),
    at: Timestamp.meta({
      description:
        "The read's access time: the time status, ttl and grants are judged at, never before the log's head.",
    }),
    valid_at: Timestamp.meta({
      description: "The time the read judges validity windows at: its valid_at, else its at.",
    }),
    absent: z.boolean().nullable().meta({
      description:
        "True when the read would leave the item out, false when it would return it; null on a refusal.",
    }),
    stage: z.enum(ABSENCE_STAGES).nullable().meta({
      description:
        "The first stage that kept the item out, in the read's order: match (the query text did not make it a candidate), fetch-cut (for a guard on the text index: matched and admissible, but past the fetch's limit; card GV7), status (not active), ttl (past its ttl), validity (outside its validity window at valid_at), rank-cut (admitted, but below the core pipeline's read limit), cap-cut (for a guard: admitted and ranked, but below its cap k; card GV7). Null when it is returned, or on a refusal.",
    }),
    policy_id: z.string().nullable().meta({
      description:
        "The rule of that stage, or the rule that admits a returned item; null on a refusal.",
    }),
    reason: z.string().meta({ description: "Why, in words; or why the plane refused." }),
  })
  .meta({
    description:
      "Why not this item (card E2.17): the first stage of a read that kept an item out of what it returned, from the read's own predicates. Answered only to an actor who may ask for the item by id (ADR 0047); anyone else gets the refusal an unknown id gets. Never stored; no event.",
  });
export type AbsenceExplanation = z.infer<typeof AbsenceExplanation>;

/**
 * Every stage the read can stop an item at, as the read applies them:
 * the answer's stages, the two an entitled actor is never told of (`reach`,
 * `access`), and `returned`. The test oracle counts these against the read
 * event's reason.
 */
export type ReadStage =
  | "reach"
  | "match"
  | "fetch-cut"
  | "status"
  | "ttl"
  | "access"
  | "validity"
  | "rank-cut"
  | "cap-cut"
  | "returned";

/** Where the read stops `item`, and the rule there; computed for anyone, shown by explainAbsent only as allowed. */
export interface ReadOutcome {
  stage: ReadStage;
  policy_id: string;
}

const FILTER_STAGE = {
  "not-active": "status",
  expired: "ttl",
  excluded: "access",
  "outside-validity": "validity",
} as const;

/** The read's validity time for `query`, as filteredRead takes it, the call checked. */
function readTimes(actor: Actor, query: ReadQuery, method: string, policy?: Policy) {
  checkCall(actor, query?.at, method);
  if (query.valid_at !== undefined) checkCall(actor, query.valid_at, `${method} (valid_at)`);
  // Card GV10: a purpose is one the policy lists, as a read's is.
  const wrong = policy === undefined ? null : purposeProblem(policy, query.purpose);
  if (wrong !== null) throw new InvalidCallError(`Plane.${method}: invalid purpose: ${wrong}`);
  return { validAt: query.valid_at ?? query.at };
}

/**
 * Where a read by `actor` with `query` stops each projected item, by id, at
 * the read's access time `at` and validity time `validAt`: the read's own
 * candidate rule, filter and cut (plane/read.ts), with no event and no store
 * write. Not a disclosure: explainAbsent decides what an actor is told.
 */
export async function readOutcomes(
  deps: PlaneDeps,
  actor: Actor,
  query: Pick<ReadQuery, "text" | "purpose">,
  at: string,
  validAt: string,
  projected: readonly MemoryItem[] = currentItems(deps.db),
  withheld: Withheld = withholdLookup(deps.db, at, deps.policy, query.purpose),
): Promise<Map<string, ReadOutcome>> {
  const { policy } = deps;
  // An item a withhold in force keeps from the actor (card TW11) is out of
  // its reach, as Plane.read takes it.
  const live = projected.filter((i) => reachable(policy, actor, i) && !withheld(actor, i));
  const reached = new Set(live.map((i) => i.id));
  const core = deps.retrieval?.pipeline === "core";
  const terms = queryTerms(query.text);
  const scopes = [
    ...new Set(actor.memberships.filter((s) => readableScope(policy, actor, s))),
  ].sort();
  const searched = core ? undefined : await matching(deps, wholeReach(live), scopes, query.text);
  // Sets, not lists sought once an item (card GV59d4), which grew with the
  // square of the items.
  const order = searched && new Set(searched.order);
  const matched = new Set(
    (core
      ? live.filter((i) => matchesQuery(i, terms))
      : order
        ? live.filter((i) => order.has(i.id))
        : live
    ).map((i) => i.id),
  );
  const out = new Map<string, ReadOutcome>();
  const admitted: MemoryItem[] = [];
  const admittedBy = new Map<string, string>();
  for (const item of projected) {
    if (!reached.has(item.id)) {
      out.set(item.id, { stage: "reach", policy_id: "" });
      continue;
    }
    if (!matched.has(item.id)) {
      out.set(item.id, { stage: "match", policy_id: ABSENT_MATCH_ID });
      continue;
    }
    const decision = evaluateRead(policy, actor, item, at, validAt);
    if (!decision.admitted) {
      const check = decision.check as keyof typeof FILTER_STAGE;
      out.set(item.id, { stage: FILTER_STAGE[check], policy_id: decision.policy_id });
      continue;
    }
    admitted.push(item);
    admittedBy.set(item.id, decision.policy_id);
  }
  const limit = coreLimitOf(deps);
  const kept =
    core && limit !== undefined
      ? new Set(retrieve(admitted, query.text, at, limit).map((r) => r.item.id))
      : undefined;
  for (const item of admitted)
    out.set(
      item.id,
      kept === undefined || kept.has(item.id)
        ? { stage: "returned", policy_id: admittedBy.get(item.id) as string }
        : { stage: "rank-cut", policy_id: ABSENT_RANK_CUT_ID },
    );
  return out;
}

/** The words of a refusal: the same for an unknown id and an item the asker may not know exists. */
export const absenceRefusal = (actor: Actor, itemId: string) =>
  `${actor.id} cannot ask why item ${itemId} is not in a read: the plane answers only for an item its asker may read by id, in a scope it may read as a member or admitted to it by the read filter`;

/**
 * Card GV7: explain a guard instead of the plain read. `guard.k` is its cap
 * (GUARD_K_DEFAULT when absent); the guard explained has no deadline, since
 * a deadline changes which admitted items are fetched and ranked, never
 * whether an item is admitted.
 */
export interface AbsenceOptions {
  guard?: { k?: number };
}

/**
 * Where the guard with `question` and cap `k` stops the item under `itemId`
 * (card GV7; card GV52's row 34), from the guard's own decision, run under
 * the lock and recorded nowhere (plane/read.ts decideUnrecorded): returned;
 * a candidate the read filter refuses, at its filter stage; admitted but
 * below the cap, cap-cut; admitted but below the core pipeline's read limit,
 * rank-cut (card GV7's review); not a candidate but held by the question's words
 * on a plane built with the text index, at its filter stage when the filter
 * would refuse it (the fetch offers live items first) and fetch-cut when it
 * would not; else match.
 */
async function guardOutcome(
  deps: PlaneDeps,
  actor: Actor,
  item: MemoryItem,
  query: ReadQuery,
  k: number,
  at: string,
  validAt: string,
): Promise<ReadOutcome> {
  let view: DecisionView | undefined;
  await decideUnrecorded(
    deps,
    actor,
    { ...query, text: query.text ?? "" },
    {
      cap: k,
      observe: (v) => {
        view = v;
      },
    },
  );
  if (view === undefined) throw new Error("explainAbsent: the guard's decision was not observed");
  const seen = view.candidates.find((c) => c.item.id === item.id);
  if (seen !== undefined) {
    if (!seen.decision.admitted)
      return {
        stage: FILTER_STAGE[seen.decision.check as keyof typeof FILTER_STAGE],
        policy_id: seen.decision.policy_id,
      };
    // Admitted: returned, ranked below the cap, or (under the core pipeline
    // with a limit) ranked below its read limit before the cap is reached
    // (the review's nit: rank-cut, never the cap's rule).
    if (view.shown.includes(item.id))
      return { stage: "returned", policy_id: seen.decision.policy_id };
    return view.ranked.includes(item.id)
      ? { stage: "cap-cut", policy_id: GUARD_CAP_ID }
      : { stage: "rank-cut", policy_id: ABSENT_RANK_CUT_ID };
  }
  if (view.indexed && matchedTerms(item.content, view.words).length > 0) {
    const decision = evaluateRead(deps.policy, actor, item, at, validAt);
    return decision.admitted
      ? { stage: "fetch-cut", policy_id: GUARD_FETCH_LIMIT_ID }
      : {
          stage: FILTER_STAGE[decision.check as keyof typeof FILTER_STAGE],
          policy_id: decision.policy_id,
        };
  }
  return { stage: "match", policy_id: ABSENT_MATCH_ID };
}

/** Each stage's words: the stage and its rule, never an instant of the item. */
function stageReason(
  stage: (typeof ABSENCE_STAGES)[number],
  limit: number | undefined,
  guarded = false,
): string {
  if (stage === "match" && guarded)
    return "not a candidate: the guard's question did not match it (on a plane built with the text index, by whole words, so a word inside a longer word is no match, and a question of common words or symbols alone matches nothing)";
  switch (stage) {
    case "fetch-cut":
      return "matched and admissible, but past the fetch's limit on the text index: the guard's fetch offers its first matches in its order (live first, then most words held, then the latest valid_from)";
    case "cap-cut":
      return "admitted, but ranked below the guard's cap";
    case "match":
      return "not a candidate: the read's query text did not match it";
    case "status":
      return "the read filter admits only active items, and it is not active";
    case "ttl":
      return "the read filter admits no item past its ttl, and it is past its ttl";
    case "validity":
      return "outside its validity window at the time the read judges validity at";
    case "rank-cut":
      return `admitted, but ranked below the read limit of ${limit} of the core retrieval pipeline`;
  }
}

/**
 * Plane.explainAbsent (card E2.17): why the read `actor` would make now with
 * `query` leaves out the item under `itemId`, or that it returns it, as the
 * module comment says; a refusal, in the words of an unknown id, for an
 * actor not entitled to know the item exists. An invalid actor, time or id
 * is refused with InvalidCallError before the log is touched.
 */
export async function explainAbsent(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  query: ReadQuery,
  options: AbsenceOptions = {},
): Promise<AbsenceExplanation> {
  const { validAt } = readTimes(actor, query, "explainAbsent", deps.policy);
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.explainAbsent: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  const k = options.guard === undefined ? undefined : (options.guard.k ?? GUARD_K_DEFAULT);
  if (k !== undefined && (!Number.isInteger(k) || k < 1 || k > GUARD_K_MAX))
    throw new InvalidCallError(
      `Plane.explainAbsent: the guard's k must be an integer from 1 to ${GUARD_K_MAX}, not ${JSON.stringify(options.guard?.k)}`,
    );
  // The access time and the projection in one snapshot, under the log's lock (see the module comment).
  // The projection is what the asker reaches of it (card GV59d4): an item it
  // does not reach answers as an unknown id, and stops nothing it does.
  const { at, asker, projected } = deps.db.transaction(() => {
    const at = accessTime(deps.db, query.at);
    const asker: Asker = asking({
      db: deps.db,
      policy: deps.policy,
      actor,
      at,
      purpose: query.purpose,
    });
    return { at, asker, projected: everyReached(asker) };
  });
  const byId = new Map(projected.map((i) => [i.id, i]));
  const withheld = keptFrom(asker);
  const view = {
    policy: deps.policy,
    at,
    validAt,
    current: (id: string) => byId.get(id),
    withheld,
  };
  const base = { item_id: itemId, at, valid_at: validAt };
  if (!idShownTo(actor, itemId, view))
    return {
      ...base,
      answered: false,
      absent: null,
      stage: null,
      policy_id: null,
      reason: absenceRefusal(actor, itemId),
    };
  const asked = byId.get(itemId);
  const outcome =
    k !== undefined && asked !== undefined
      ? await guardOutcome(deps, actor, asked, query, k, at, validAt)
      : (await readOutcomes(deps, actor, query, at, validAt, projected, withheld)).get(itemId);
  if (outcome === undefined || outcome.stage === "reach" || outcome.stage === "access")
    // Unreachable for an entitled actor (see the module comment); kept a refusal, never a leak.
    return {
      ...base,
      answered: false,
      absent: null,
      stage: null,
      policy_id: null,
      reason: absenceRefusal(actor, itemId),
    };
  if (outcome.stage === "returned")
    return {
      ...base,
      answered: true,
      absent: false,
      stage: null,
      policy_id: outcome.policy_id,
      reason: `not absent: the ${k === undefined ? "read" : "guard"} returns it, admitted by ${outcome.policy_id}`,
    };
  return {
    ...base,
    answered: true,
    absent: true,
    stage: outcome.stage,
    policy_id: outcome.policy_id,
    reason: `absent at the ${outcome.stage} stage: ${stageReason(outcome.stage, coreLimitOf(deps), k !== undefined)}`,
  };
}

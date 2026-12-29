// Card GV59d2's reference: packages/core/src/plane/promote.ts as it stood at 38bb0bfc5,
// before the card, verbatim but for its import paths. Do not improve it: the
// card's tests compare what the queue, a promotion, a refusal, an expiry sweep
// and a batch decide, answer and record with what this decides, answers and
// records, byte for byte (test/property/approval-reads.test.ts).
// Promotion on the plane (card E2.5, ADR 0026). The pure evaluator
// (policy/promotion.ts) decides; this file gathers its evidence from the log
// and commits the decision, all in one slot of the write queue, so a
// promotion decides against the projection the previous change left.
//
// Confirmations are counted from the log, never stored: every allowed write
// event whose item is in the promoted item's scope and has its content in
// the strict normal form (content-hash.ts, review finding P5-12), with the
// actor the event names, the provenance kind the written item carried and
// that item's status now. The evaluator keeps active, trusted ones and
// counts distinct actors. The plane also gathers who wrote the item or any
// version in its lineage (none may approve it, P5-1) and whether an active
// item of the promoted class already holds the content in the target (P5-5).
// A promoter who cannot read the target scope gets the decision's event and
// a null item (P5-7).
//
// A procedural candidate's validation record is derived from the replay the
// caller presents (card D3, distill/validate.ts): the held-out outcomes, from
// which the plane counts k of n itself. A malformed replay is refused before
// the queue; one that is not the item's (another id or content, induction
// tasks other than its distill ref's, or a replayed induction task) is a deny
// event under engram/promote/replay-item or replay-split (D3-3).
//
// With the policy's approval block (card E2.19, plane/approvals.ts) a
// review is approved only by an approver the target's route names, and a
// request that expired unanswered or that an approver refused closes its
// version: the evaluator refuses it under engram/approval/expired (that deny
// event records the expiry when no sweep has) or engram/approval/refused.
//
// On allow, a status-only change rewrites the item in place (same id,
// version plus one); a class or scope change writes a new version under a
// fresh id to the store through the adapter, appends its `promote` event and
// a `retire` event for the source (`<policy>/promotion/superseded`) in one
// transaction, then runs the target's budget check, still in the slot. On
// ask, one `gate` event and no item. On deny, one `promote` event. A store
// failure after an allow appends one deny event naming it and rethrows, as a
// write does (decision D6).
//
// Across db handles (card E2.6, plane/commit.ts): a promotion out of or into
// a person scope an offboarding is erasing is refused at once
// (engram/offboard/erasing), and the allow is appended only if, under the
// log's lock, nothing changed the source and no offboarding began erasing
// either scope since the decision. Otherwise the promotion is refused
// (engram/promote/conflict): the record it wrote is put back as the log has
// it (the new version's record deleted; an in-place rewrite replaced by the
// projected item, or deleted when the item is gone or being erased), and the
// deny event is appended once the store holds that.
import { type Actor, checkCall, InvalidCallError } from "../../../src/actor.ts";
import type { StoreRef } from "../../../src/adapter.ts";
import { strictContentHash } from "../../../src/content-hash.ts";
import { ensureScopeKey } from "../../../src/crypto/sealed.ts";
import {
  bindingProblem,
  type ReplayEvidence,
  replayDigest,
  replayProblem,
  scoreReplay,
  sizeProblem,
  splitProblem,
} from "../../../src/distill/validate.ts";
import { allEvents, appendEvent, currentItems, itemsInScope } from "../../../src/events.ts";
import { itemById, lineage } from "../../../src/items.ts";
import { applySafetyScan, releaseProblem } from "../../../src/lint/procedural.ts";
import { HOLD_PROMOTE_ID, isHeldAnswer } from "../../../src/plane/answer-record.ts";
import { ASK_PROMOTE_ID, isAsk } from "../../../src/plane/ask-mark.ts";
import {
  basisNow,
  ERASING_ID,
  erasingReason,
  erasureOpen,
  memoMarks,
  ownBytes,
  PROMOTE_CONFLICT_ID,
  removedAncestor,
  settle,
  staleness,
} from "../../../src/plane/commit.ts";
import { type DeclaredReading, declaredLookup } from "../../../src/plane/consent.ts";
import { inWriteQueue } from "../../../src/plane/queue.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { budgetRefusal, enforceBudget } from "../../../src/plane/retention.ts";
import { recordedFailure, storeWrite } from "../../../src/plane/store-change.ts";
import { unlessHeld, widenedRefusal, withholdLookup } from "../../../src/plane/withheld.ts";
import { refProblem, retiredContent } from "../../../src/plane/write.ts";
import type { GateResult, PlaneDeps, PromoteOptions } from "../../../src/plane.ts";
import { readableScope, STORE_FAILURE_ID } from "../../../src/policy/evaluate.ts";
import {
  APPROVAL_EXPIRED_ID,
  APPROVAL_REFUSED_ID,
  type Confirmation,
  evaluatePromotion,
  PROMOTE_MEMBERSHIP_ID,
  PROMOTE_OWNER_PERSON_ID,
  PROMOTE_REPLAY_SPLIT_ID,
  type PromotionDecision,
  promotionRuleId,
} from "../../../src/policy/promotion.ts";
import { Id, type MemoryEvent, type MemoryItem, Scope } from "../../../src/schema.ts";
import { slotAcceptRefusal } from "../../../src/twin/slots.ts";
import { disclosedEvent, disclosedItem } from "../../../src/visible.ts";
import { closedRequestOf } from "./approvals.ts";

export { PROMOTE_CONFLICT_ID };

/** Every allowed write of `item`'s content in its scope, in log order (ADR 0026, item 2). */
export function confirmationsOf(deps: PlaneDeps, item: MemoryItem): Confirmation[] {
  const hash = strictContentHash(item.content);
  return allEvents(deps.db).flatMap((e) =>
    e.op === "write" &&
    e.decision === "allow" &&
    e.item &&
    e.item.scope === item.scope &&
    strictContentHash(e.item.content) === hash
      ? [
          {
            item_id: e.item.id,
            actor: e.actor,
            kind: e.item.provenance.kind,
            status: itemById(deps.db, e.item.id)?.status ?? "retired",
          },
        ]
      : [],
  );
}

/** Every actor of an allowed write or update of `item` or any version in its lineage (P5-1). */
export function authorsOf(deps: PlaneDeps, item: MemoryItem): string[] {
  const ids = new Set([item.id, ...lineage(deps.db, item.id).ancestors.map((a) => a.id)]);
  const out = new Set<string>();
  for (const e of allEvents(deps.db))
    if (
      (e.op === "write" || e.op === "update") &&
      e.decision === "allow" &&
      e.item_id !== null &&
      ids.has(e.item_id)
    )
      out.add(e.actor);
  return [...out];
}

/** An active item of `cls` in `scope`, other than `item`, holding its content (strict form), if any. */
function duplicateOf(
  deps: PlaneDeps,
  item: MemoryItem,
  scope: string,
  cls: MemoryItem["class"],
): string | undefined {
  const hash = strictContentHash(item.content);
  return currentItems(deps.db).find(
    (i) =>
      i.id !== item.id &&
      i.scope === scope &&
      i.class === cls &&
      i.status === "active" &&
      strictContentHash(i.content) === hash,
  )?.id;
}

/**
 * What a presented replay gives the evaluator: the record the plane counts
 * from it (a leaked one counts nothing, and is refused for its split), and
 * why it is not the item's replay, if it is not.
 */
function replayEvidence(deps: PlaneDeps, item: MemoryItem, replay: ReplayEvidence) {
  const size = sizeProblem(deps.policy, replay);
  const problem =
    bindingProblem(item, replay, deps.distillTasks) ??
    (size === null ? null : { policy_id: PROMOTE_REPLAY_SPLIT_ID, reason: size });
  const validation =
    splitProblem(replay) === null
      ? scoreReplay(replay).record
      : { k: 0, n: 0, replay_sha256: replayDigest(replay) };
  return { validation, ...(problem === null ? {} : { replayProblem: problem }) };
}

/**
 * Plane.promote. The call is checked (actor, time, item id and target
 * scope) before the log is touched; then the whole decide-and-commit runs in
 * one slot of the write queue.
 */
export function promote(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  toScope: string,
  at: string,
  options: PromoteOptions = {},
): Promise<GateResult> {
  checkCall(actor, at, "promote");
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.promote: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  if (!Scope.safeParse(toScope).success)
    throw new InvalidCallError(
      `Plane.promote: invalid scope ${JSON.stringify(toScope)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  // A replay the plane cannot judge is a malformed call, like an invalid
  // scope (card D3): a leaked split, a reward outside 0 to 1, uneven seeds.
  if (options.replay !== undefined) {
    const problem = replayProblem(options.replay);
    if (problem) throw new InvalidCallError(`Plane.promote: ${problem}`);
  }
  const pinned = options.reviewedVersion;
  if (pinned !== undefined && !(Number.isInteger(pinned) && pinned > 0))
    throw new InvalidCallError(
      `Plane.promote: invalid reviewedVersion ${JSON.stringify(pinned)}; expected a positive integer`,
    );
  const release = releaseProblem(options.release);
  if (release) throw new InvalidCallError(`Plane.promote: ${release}`);
  return inWriteQueue(deps.db, () => decideAndCommit(deps, actor, itemId, toScope, at, options));
}

/**
 * A drift restore (card D4, Plane.revalidate): a procedure drift retired,
 * judged again as a candidate by the promotion gate with the presented
 * replay, so every check an admission meets applies to it (expiry, the write
 * rule, a duplicate, the replay rule, the budget and every gate later cards
 * add to promotion). Its own retirement is left out of the retired content it
 * is judged against. On allow it is the in-place promotion (same id, version
 * plus one, active) under `restore.policy_id`; every reason starts with
 * `restore.prefix`. With `review`, the presenter approves it as a reviewer,
 * so in a scope that requires review an approver the approval route names
 * restores it (card E2.19, review finding F4). An in-slot primitive: call it only inside the write
 * queue, as Plane.revalidate does.
 */
export function restoreRetired(
  deps: PlaneDeps,
  actor: Actor,
  item: MemoryItem,
  at: string,
  replay: ReplayEvidence,
  restore: Restore,
  review = false,
): Promise<GateResult> {
  return decideAndCommit(deps, actor, item.id, item.scope, at, { replay, review }, restore);
}

/** How a restore is recorded: its rule on allow, and the clause every reason starts with. */
export interface Restore {
  policy_id: string;
  prefix: string;
}

/**
 * The promotion gate's decision for `item` into `toScope`, with the
 * evidence the plane gathers from the log, and card D5's safety scan applied;
 * nothing is committed. decideAndCommit commits it; Plane.approvals asks it
 * whether an actor may approve a request now (card E2.19, verification
 * note N1), so the queue offers a decision only where promote would allow it.
 */
export function promotionDecision(
  deps: PlaneDeps,
  actor: Actor,
  item: MemoryItem,
  toScope: string,
  at: string,
  options: PromoteOptions,
  restore?: Restore,
  consent: DeclaredReading = declaredLookup(deps.db, memoMarks(deps.db)),
): PromotionDecision {
  const { db, policy } = deps;
  const decided = applySafetyScan(
    policy,
    actor,
    item,
    evaluatePromotion(
      policy,
      actor,
      item,
      { scope: toScope, at },
      {
        confirmations: confirmationsOf(deps, item),
        authors: authorsOf(deps, item),
        duplicate: duplicateOf(
          deps,
          item,
          toScope,
          item.class === "episodic" ? "semantic" : item.class,
        ),
        review: options.review === true,
        // The record is derived here from the replay's outcomes, never taken
        // from the caller (card D3, ADR 0046 proposed), and the replay is
        // checked against the item: its id, content and distill ref (D3-3).
        ...(options.replay === undefined ? {} : replayEvidence(deps, item, options.replay)),
        // An approval request that expired or was refused closes this version
        // and target (card E2.19); only gathered when the policy has an
        // approval block. A drift restore is a fresh presentation: its
        // requests never close the version (review finding F4).
        ...(restore === undefined ? closedRequestOf(deps, item, toScope, at) : {}),
        ...(options.reviewedVersion === undefined
          ? {}
          : { reviewedVersion: options.reviewedVersion }),
        // The opt-outs the person declared for the target (card TW40).
        declared: consent.lookup,
        // The person scope's items, only under procedures.person_content
        // (card TW42), for a procedural candidate's admission; read by its
        // scope, never the whole projection (card TW42's review fix pass).
        ...(policy.procedures?.person_content === undefined ||
        item.class !== "procedural" ||
        !item.scope.startsWith("person:")
          ? {}
          : { personItems: itemsInScope(db, item.scope) }),
      },
      // A restore is judged without its own retirement (card D4).
      // Looked up by index, one content at a time (card GV3).
      restore === undefined ? retiredContent(db, toScope) : retiredContent(db, toScope, item.id),
    ),
    { release: options.release, target: toScope, authors: () => authorsOf(deps, item) },
  );
  // Card TW16: a question asked of a person is answered or declined, never
  // promoted, whoever asks and whatever the gate would say; an actor the
  // gate refused as unable to reach it keeps that refusal.
  if (decided.check !== "membership" && isAsk(db, item))
    return {
      ...decided,
      decision: "deny",
      check: "reviewer",
      transition: null,
      promoted: null,
      reason: `item ${item.id} is a question asked of ${item.owner} (card TW16): its owner answers it with a note or a grant, or declines it; it is never promoted, so another person's words never become an active item`,
      policy_id: ASK_PROMOTE_ID,
    };
  // Card TW18: a held answer is released, edited or declined by its owner,
  // never promoted: a promotion would make model content active in the
  // person's scope, which is not the act a release is.
  if (decided.check !== "membership" && isHeldAnswer(db, item))
    return {
      ...decided,
      decision: "deny",
      check: "reviewer",
      transition: null,
      promoted: null,
      reason: `item ${item.id} is a twin's answer held for ${item.owner}'s review (card TW18): its owner releases, edits or declines it; it is never promoted, so the twin's words never become an active item`,
      policy_id: HOLD_PROMOTE_ID,
    };
  // Card GV50, item 2: a promotion that widens an item a withhold in force
  // holds would take it out of the withhold; only a release lets it go. An
  // actor the gate refused as unable to reach it keeps that refusal.
  if (decided.check !== "membership" && decided.decision !== "deny") {
    const widened = widenedRefusal(db, item, toScope, at, "promotion");
    if (widened)
      return {
        ...decided,
        decision: "deny",
        check: "reviewer",
        transition: null,
        promoted: null,
        ...widened,
      };
  }
  // Card TW7's review fix pass (finding 2): the owner's acceptance never puts
  // a candidate profile fact beside its occupied slot's fact; the person
  // writes the new value themselves.
  if (decided.decision === "allow" && decided.policy_id === PROMOTE_OWNER_PERSON_ID) {
    const refused = slotAcceptRefusal(db, policy, actor, item, at);
    if (refused)
      return {
        ...decided,
        decision: "deny",
        check: "reviewer",
        transition: null,
        promoted: null,
        ...refused,
      };
  }
  return decided;
}

async function decideAndCommit(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  toScope: string,
  at: string,
  options: PromoteOptions,
  restore?: Restore,
): Promise<GateResult> {
  const { db, newId, policy } = deps;
  const base = { ts: at, actor: actor.id, schema_version: 1 as const };
  // The head before the projection is read (commit.ts).
  const basis = basisNow(db, [itemId], []);
  // An item a withhold keeps from the actor answers as an unknown id (card TW11).
  const held = unlessHeld(db, actor, itemById(db, itemId), at, policy);
  // A restore is judged as the candidate it was before its admission (card D4).
  const item =
    restore !== undefined && held !== undefined
      ? ({ ...held, status: "candidate" } as MemoryItem)
      : held;

  if (!item) {
    // The same refusal as for an item the actor cannot access: an unknown id
    // and a hidden one look alike (decision D5).
    const event = appendEvent(db, {
      ...base,
      id: newId(),
      op: "promote",
      item_id: itemId,
      scope_from: null,
      scope_to: toScope,
      decision: "deny",
      reason: `item ${itemId} is not one ${actor.id} can access, so it cannot promote it`,
      policy_id: PROMOTE_MEMBERSHIP_ID,
    });
    return { decision: "deny", item: null, event, events: [event] };
  }

  // The procedure safety scan (card D5, lint/procedural.ts): off unless the
  // policy sets procedures.safety_scan; under hold a critical finding holds
  // an allowed admission as a gate event until a release ADRs 0026 and 0049 allow.
  // A drift restore (card D4) goes through here too, so it meets the scan as
  // any admission does; it carries no release, so a held restore stays retired.
  // One read of each scope's marks serves the declared opt-outs' lookup and
  // the erasure check below (card TW40).
  const marksOf = memoMarks(db);
  const consent = declaredLookup(db, marksOf);
  const d = promotionDecision(deps, actor, item, toScope, at, options, restore, consent);
  const visible = d.policy_id !== PROMOTE_MEMBERSHIP_ID;
  const common = {
    ...base,
    item_id: item.id,
    scope_from: visible ? item.scope : null,
    scope_to: toScope,
    reason: restore === undefined ? d.reason : `${restore.prefix}; ${d.reason}`,
    policy_id:
      restore !== undefined && d.decision === "allow" && d.promoted !== null
        ? restore.policy_id
        : d.policy_id,
  };

  if (d.decision !== "allow" || d.promoted === null) {
    // `ask` is a gate event: the request waits in the review queue (E8.8).
    const event = appendEvent(db, {
      ...common,
      id: newId(),
      op: d.decision === "ask" ? "gate" : "promote",
      decision: d.decision === "ask" ? "ask" : "deny",
    });
    return { decision: event.decision, item: null, event, events: [event] };
  }

  // An allowed promotion is shown to someone who may see the source, so the
  // reason may name the scope.
  const erasing = [item.scope, toScope].find((s) => erasureOpen(db, s, marksOf));
  if (erasing) {
    const event = appendEvent(db, {
      ...common,
      id: newId(),
      op: "promote",
      decision: "deny",
      reason: erasingReason(erasing),
      policy_id: ERASING_ID,
    });
    return { decision: "deny", item: null, event, events: [event] };
  }
  // A promotion whose landing would have to evict an item more trusted than
  // it is refused under trust.protect_trusted, as a write is (card E2.11).
  const roomless = budgetRefusal(deps, actor, d.promoted, "active", at);
  if (roomless) {
    const event = appendEvent(db, {
      ...common,
      id: newId(),
      op: "promote",
      decision: "deny",
      reason: roomless.reason,
      policy_id: roomless.policy_id,
    });
    return { decision: "deny", item: null, event, events: [event] };
  }
  const decided = {
    ...basis,
    scopes: [...new Set([item.scope, toScope])],
    // A declaration after the head in a scope whose rows the decision read
    // makes it stale (card TW40, commit.ts staleness).
    ...(consent.consulted.size > 0 ? { consent: [...consent.consulted] } : {}),
  };

  const fresh = d.transition === "new-version";
  const toStore: MemoryItem = {
    ...d.promoted,
    id: fresh ? newId() : item.id,
    store_ref: null,
  } as MemoryItem;
  const failed = (problem: string) =>
    appendEvent(db, {
      ...common,
      id: newId(),
      op: "promote",
      decision: "deny",
      policy_id: STORE_FAILURE_ID,
      reason: `the gate allowed the promotion (${d.policy_id}) but the store failed: ${problem}`,
    });
  // What the promoter is shown, read before the commit (card GV21's third
  // review): nothing is read after it, so a connection lost then loses no
  // answer of a promotion that landed. The event is the audit record; the item
  // goes back only to a promoter who can read where it landed (P5-7), and the
  // item and the events as the promoter is shown them (card RD1, visible.ts): a
  // reviewer who is not the owner sees no grant naming anyone else, and no
  // lineage id it may not ask for.
  const shown = (landed: MemoryItem, appended: readonly MemoryEvent[]): GateResult => {
    // Each item the answer names, by its key: this runs under the log's lock,
    // which a read of every item would hold for as long as the log is large.
    const named = new Map<string, MemoryItem | undefined>();
    const current = (i: string) => {
      if (!named.has(i)) named.set(i, itemById(db, i));
      return named.get(i);
    };
    const when = accessTime(db, at);
    const withheld = withholdLookup(db, when, policy);
    const view = {
      policy,
      at: when,
      current,
      ...(withheld === undefined ? {} : { withheld }),
    };
    const item = readableScope(policy, actor, landed.scope)
      ? disclosedItem(actor, landed, view)
      : null;
    const [event, ...rest] = appended.map((e) => disclosedEvent(actor, e, view));
    return {
      decision: "allow",
      item,
      event: event as MemoryEvent,
      events: [event as MemoryEvent, ...rest],
    };
  };
  let stored: MemoryItem;
  let ref: StoreRef;
  let outcome: { stale: string; policy_id?: string } | { answer: GateResult };
  try {
    // Card E9.13: a target person scope has its data key before the store
    // sees the item, under shred; one whose key was shredded fails here.
    ensureScopeKey(db, toStore.scope, at);
    ref = await storeWrite(deps, toStore);
    stored = { ...toStore, store_ref: ref };
    const written = stored;
    outcome = db.transaction(() => {
      const stale = staleness(db, decided, ownBytes(deps, written));
      if (stale) return { stale };
      // A refusal or a recorded expiry another handle appended since the
      // decision is a gate deny, which staleness does not count (P50-4): the
      // request is asked again under the lock (card E2.19, finding F1).
      const closedNow = restore === undefined ? closedRequestOf(deps, item, toScope, at) : {};
      if ("closedRequest" in closedNow) {
        const c = closedNow.closedRequest;
        return {
          stale: `the request for this version into ${toScope} was ${c.state === "expired" ? "recorded expired" : "refused"} by event ${c.by}`,
          policy_id: c.state === "expired" ? APPROVAL_EXPIRED_ID : APPROVAL_REFUSED_ID,
        };
      }
      // A new version whose lineage names an id an offboarding took out after
      // the decision (verification pass 4 of PR #50, V4-1): its source is
      // checked above; the ancestors it carries over are checked here.
      const ancestor = fresh ? removedAncestor(db, written) : null;
      if (ancestor)
        return {
          stale: `its lineage names item ${ancestor}, which an offboarding took out after the decision`,
        };
      // Another handle may have filled the target since the decision (card
      // E2.11, review E2.11-1): the budget refusal is asked again here.
      const roomless = budgetRefusal(deps, actor, written, "active", at);
      if (roomless) return { stale: roomless.reason, policy_id: roomless.policy_id };
      // Only the source and its own lineage may share the new version's ref:
      // the confirming items its lineage also names are not versions (P5-10).
      const problem = refProblem(
        deps,
        fresh ? ({ ...toStore, lineage: [item.id] } as MemoryItem) : toStore,
        ref,
        false,
      );
      if (problem) throw new Error(problem);
      const promoted = appendEvent(db, {
        ...common,
        id: newId(),
        op: "promote",
        decision: "allow",
        item_id: written.id,
        item: written,
      });
      const committed = [promoted];
      if (fresh)
        committed.push(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "retire",
            item_id: item.id,
            scope_from: item.scope,
            scope_to: toScope,
            decision: "allow",
            reason: `superseded by ${written.id}, its promotion to a ${written.class} item in ${toScope}`,
            policy_id: promotionRuleId(policy, "superseded"),
          }),
        );
      // In the same transaction as the promotion: no other change, on this
      // handle or another, lands in between.
      const retention = enforceBudget(deps, actor, written.scope, written.class, at, written.id);
      return { answer: shown(written, [...committed, ...retention]) };
    });
  } catch (e) {
    throw recordedFailure(e, () => failed(e instanceof Error ? e.message : String(e)));
  }
  if ("stale" in outcome) {
    const why = outcome.stale;
    const refusedUnder = outcome.policy_id ?? PROMOTE_CONFLICT_ID;
    try {
      const stale = { wrote: stored, head: basis.head, actor: actor.id, at };
      const event = await settle(deps, stored.id, ref, stale, (note) =>
        appendEvent(db, {
          ...common,
          id: newId(),
          op: "promote",
          decision: "deny",
          policy_id: refusedUnder,
          reason: `the gate allowed the promotion (${d.policy_id}) but ${why}, before it was committed; the decision no longer stands, so the promotion is refused and the store is put back as the log has it${note}`,
        }),
      );
      return { decision: "deny", item: null, event, events: [event] };
    } catch (e) {
      throw recordedFailure(e, () =>
        failed(
          `the promotion was refused (${refusedUnder}: ${why}) and the store could not be put back: ${e instanceof Error ? e.message : String(e)}`,
        ),
      );
    }
  }
  return outcome.answer;
}

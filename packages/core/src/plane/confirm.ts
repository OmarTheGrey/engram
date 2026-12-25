// The person confirms (card TW8, ADR 0063 decision 5, ADR 0067): a guess
// becomes the person's own statement. Plane.confirm is the owner's
// user-sourced write of a guess's words as a new item, the guess retired,
// and the link between them kept in the statement's own event, never in
// lineage: its item's provenance ref names the guess (`#confirms=<id>`) and
// its reason, which only this file writes, says the person states the
// guess's words as their own. The rules are policy/confirm.ts's
// (confirmRefusal); this file reads the guess, writes through the gate,
// retires the guess and reads links back (confirmationOf).
//
// Why a new item with no lineage. Card E2.15's rule refuses every grant of an
// item that ever held model, compaction or external content, or whose
// lineage names one (plane/write.ts heldUntrusted), and card TW61's floor
// records words at the kind they were first recorded at on their item and
// the items its lineage names (contentFloor). A lineage link to the guess
// would make the statement ungrantable for good and keep it `model`; a copy
// with no link is outside what the plane can know. Confirmation is that copy
// made honest: the person's own act, recorded where the words came from.
// The guess is unchanged in kind (retired, its provenance kept: still the
// agent's, still refused every grant), and the statement's own floor is its
// confirming version (`user`), so a later save of the same words by the
// agent on the statement's id is `model`, as any agent write is.
//
// What it writes, each through the write gate in its own write-queue slot
// (plannedWrite), so the gate decides and the log records it with a reason:
// 1. The statement: the guess's class, scope, owner, words, confidence,
//    validity window and ttl, no grants (ADR 0063 decision 11: no standing
//    share), no lineage, provenance ref `engram-confirm#confirms=<guess>` (a
//    profile fact's: `engram-twin-fact#confirms=<guess>`), its kind the
//    plane's, from the actor's source. A profile fact goes through card
//    TW7's keyed write (twin/slots.ts writeFact, SlotConfirm), so its slot
//    keeps one open value: the guess is left out of the slot and the slot's
//    other facts are ended as the person's own keyed write ends them. The
//    confirmation's rules are decided again in the slot, so a change between
//    the call and its turn refuses it (engram/confirm/stale).
// 2. The guess's retirement, when the statement landed active: a status
//    rewrite keeping the guess's provenance, whose reason names the
//    statement. A statement the gate holds as a candidate leaves the guess
//    standing until the person decides.
//
// A refusal is one deny event (op write) naming the guess; nothing else is
// written. To an actor who may not read the guess's scope as a member the
// refusal names no scope and reads, word for word but for the id, as an id
// the log never held.
//
// No side table (ADR 0067). The link is a projection of the log, as ADR
// 0053's approvals and ADR 0055's findings are: the statement's event is
// digested by the hash chain, so an edited link is detected with it, and an
// offboarding redacts it with the person's items, so nothing is left to
// sweep. A table was built first and dropped: its migration split the schema
// table's one leaf page (page 1 is already its interior root), and after the
// receipt's reclaim (secure_delete, VACUUM) the left leaf keeps dirty
// unallocated bytes, which the erasure receipt's byte check reports.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps, WriteCheckResult, WriteResult } from "../plane.ts";
import {
  CONFIRM_ALREADY_ID,
  CONFIRM_STALE_ID,
  type ConfirmSubject,
  confirmRefusal,
} from "../policy/confirm.ts";
import { readableAt } from "../policy/evaluate.ts";
import {
  Id,
  itemVersion,
  type MemoryEvent,
  MemoryEvent as MemoryEventShape,
  type MemoryItem,
  MemoryItem as MemoryItemShape,
  type Policy,
} from "../schema.ts";
import { factOf } from "../twin/facets.ts";
import { FACT_REF, writeFact } from "../twin/slots.ts";
import { disclosedWrite } from "../visible.ts";
import {
  ASKED_WORDS,
  CONFIRMS_MARK,
  ConfirmAsked,
  ConfirmLink,
  confirmationIn,
  DELEGATED_WORDS,
  statesWords,
} from "./confirm-link.ts";
import { viewAt } from "./findings.ts";
import { classOf, itemOrigins } from "./origins.ts";
import { unlessHeld } from "./withheld.ts";
import { checkWrite, type PlannedRefusal, plannedWrite } from "./write.ts";

export {
  CONFIRM_ALREADY_ID,
  CONFIRM_DELEGATED_ID,
  CONFIRM_NOT_A_GUESS_ID,
  CONFIRM_OWNER_ID,
  CONFIRM_SOURCE_ID,
  CONFIRM_STALE_ID,
  CONFIRM_UNKNOWN_ID,
  confirmActs,
  confirmRefusal,
  delegatedConfirmation,
} from "../policy/confirm.ts";

import { clause } from "../policy/person-acts.ts";

export * from "./confirm-link.ts";

/** The provenance ref of a statement that is no profile fact. */
export const CONFIRM_REF = "engram-confirm";
/** What the surface tells core about the act (ADR 0067: the surface passes, core decides). */
export interface ConfirmOptions {
  /**
   * The act is delegated: an agent under the person's authority (the MCP
   * agent profile's authority actor, a key marked for delegation). Set by
   * the surface from what it knows, never from a request body: the server
   * from the authenticated credential or the MCP authority client's header,
   * the MCP tool from its own context. Absent is the person's own act.
   */
  delegated?: boolean;
  /** The statement's id, a UUIDv7 the log does not hold; a fresh one when absent. */
  id?: string;
  /**
   * The calling surface says it asked the person through the MCP client
   * (elicitation) and the client answered accept. Recorded in the reason as
   * stated; it raises nothing (the client application, which a
   * harness may automate, produced the answer).
   */
  asked?: ConfirmAsked;
  /**
   * The plan a delegated confirmation was shown and confirmed on (card
   * TW62): core's words for the guess as it stands (person-acts.ts
   * plans.confirm). Required under delegation; read only then.
   */
  plan?: string;
  /** Over HTTP the client's answer is the surface's claim, not the person's acceptance (card TW62's review, finding 4). */
  askedClaim?: boolean;
}

export const ConfirmOutcome = z.enum(["confirmed", "held", "unchanged", "denied"]);
export type ConfirmOutcome = z.infer<typeof ConfirmOutcome>;

/** What Plane.confirm did. */
export const Confirmed = z
  .strictObject({
    /** confirmed (the statement active, the guess retired), held (the gate held the statement), unchanged (a profile fact the person already states) or denied. */
    outcome: ConfirmOutcome,
    decision: z.enum(["allow", "deny", "ask"]),
    /** What happened, in a plain line. */
    message: z.string(),
    /** The statement as stored, as the confirmer is shown it; null when nothing was written. */
    item: MemoryItemShape.nullable(),
    /** The statement's write event, or the one deny event; null when unchanged. */
    event: MemoryEventShape.nullable(),
    /** The guess's retirement event; null when it was not retired. */
    retired: MemoryEventShape.nullable(),
    retention: z.array(MemoryEventShape),
    /** A profile fact's slot facts the statement ended (card TW7's keyed write), beside the guess. */
    ended: z.array(z.string()),
    /** The link, read back from the statement's event, when the statement landed. */
    link: ConfirmLink.nullable(),
  })
  .meta({
    description:
      "What a confirmation did (card TW8): the person's statement of a guess's words as a new item with no lineage, the guess retired, and the link its event records.",
  });
export type Confirmed = z.infer<typeof Confirmed>;

/** Whether the log holds an item under `id` that `actor` may read at `at`. */
function heldReadable(deps: PlaneDeps, actor: Actor, id: string, at: string): boolean {
  const held = unlessHeld(deps.db, actor, itemById(deps.db, id), at, deps.policy);
  return (
    held !== undefined && readableAt(deps.policy, actor, held, viewAt(deps.db, deps.policy, at).at)
  );
}

function checkIds(itemId: unknown, options: ConfirmOptions): void {
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `confirm: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  if (options.id !== undefined && !Id.safeParse(options.id).success)
    throw new InvalidCallError(
      `confirm: invalid statement id ${JSON.stringify(options.id)}; expected a UUIDv7`,
    );
  if (options.asked !== undefined && !ConfirmAsked.safeParse(options.asked).success)
    throw new InvalidCallError(`confirm: invalid asked ${JSON.stringify(options.asked)}`);
  if (options.plan !== undefined && typeof options.plan !== "string")
    throw new InvalidCallError("confirm: a plan is text");
  // Card TW8's review, finding 4: only a surface acting under delegation asks
  // the person through a client; on the person's own call the claim is false.
  if (options.asked !== undefined && options.delegated !== true)
    throw new InvalidCallError(
      "confirm: asked is stated only by a surface acting under delegation (the MCP agent profile); the person's own confirmation needs no asking",
    );
}

/** The guess under `id` as the rules read it: the item and its content's portability class. */
function subjectOf(db: Db, policy: Policy, id: string, actor: Actor, at: string): ConfirmSubject {
  // A withheld guess, or one above the asker's clearance (card GV10), answers
  // as an unknown id to anyone but its owner (card TW11).
  const item = unlessHeld(db, actor, itemById(db, id), at, policy);
  const done = item === undefined ? undefined : confirmationOfGuess(db, id, item.owner);
  return {
    item,
    origin:
      item === undefined ? undefined : classOf(item.provenance.kind, itemOrigins(db, [item])[id]),
    ...(done === undefined ? {} : { confirmedAs: done.item_id }),
  };
}

/**
 * The confirmation of guess `guessId` its owner `person` already made, read
 * from the log, or undefined (card TW8's review, finding 1): asked in the
 * statement's queue slot and again under the log's lock at its commit, so
 * two calls at once, on one handle or two, land one statement.
 */
export function confirmationOfGuess(
  db: Db,
  guessId: string,
  person: string,
): ConfirmLink | undefined {
  for (const row of db
    .prepare(
      "SELECT body FROM events WHERE actor = ? AND decision = 'allow' AND op = 'write' ORDER BY seq",
    )
    .all(person)) {
    const link = confirmationIn(parseEvent(db, row.body));
    if (link?.proposal_id === guessId) return link;
  }
  return undefined;
}

function confirmNote(actor: Actor, proposal: string, options: ConfirmOptions): string {
  const how = [
    options.delegated === true ? DELEGATED_WORDS : null,
    options.asked === "elicitation" ? ASKED_WORDS : null,
  ].filter((x) => x !== null);
  return `a confirmation (card TW8, ADR 0067): ${actor.id} ${statesWords(proposal)}${how.length === 0 ? "" : ` (${how.join("; ")})`}; the link is kept in this event (the statement's provenance ref and this reason), not in lineage, so the guess's model content does not reach this statement, and the guess itself stays refused every grant (engram/grant/held-untrusted)${agentClause(actor, options)}`;
}

/** The clause a delegated confirmation's events end with (card TW62); empty for the person's own. */
const agentClause = (actor: Actor, options: ConfirmOptions): string =>
  options.delegated === true && options.plan !== undefined
    ? clause(
        actor.id,
        options.plan,
        options.asked === undefined
          ? undefined
          : options.askedClaim === true
            ? "claimed"
            : "elicitation",
      )
    : "";

/** The statement of a guess that is no profile fact. */
function statementOf(actor: Actor, guess: MemoryItem, id: string): MemoryItem {
  return {
    id,
    class: guess.class,
    scope: guess.scope,
    owner: guess.owner,
    content: guess.content,
    provenance: {
      kind: actor.source ?? "user",
      ref: `${CONFIRM_REF}${CONFIRMS_MARK}${guess.id}`,
      hash: strictContentHash(guess.content),
      actor: actor.id,
    },
    confidence: guess.confidence,
    valid_from: guess.valid_from,
    valid_to: guess.valid_to,
    ttl: guess.ttl,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    // Card GV10 (card GV52's row 48, label laundering): the statement keeps
    // the guess's label, its level and category, so confirming a guess never
    // drops what held it from readers.
    ...(guess.sensitivity === undefined ? {} : { sensitivity: guess.sensitivity }),
    ...(guess.category === undefined ? {} : { category: guess.category }),
    schema_version: itemVersion(guess),
  } as MemoryItem;
}

/** Retires the guess once its statement landed active, keeping its provenance. */
function retireGuess(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  guess: MemoryItem,
  statement: string,
  tail: string,
): Promise<WriteResult> {
  const { db } = deps;
  return plannedWrite(deps, actor, at, () => {
    const now = itemById(db, guess.id);
    if (now === undefined || now.version !== guess.version || now.status === "retired")
      return {
        item_id: guess.id,
        scope_to: guess.scope,
        reason: `the guess ${guess.id} changed after ${actor.id} confirmed it as ${statement}, so it is left as it stands; ${statement} keeps the words confirmed (card TW8)`,
        policy_id: CONFIRM_STALE_ID,
      };
    const p = now.provenance;
    return {
      actor,
      item: { ...now, status: "retired", version: now.version + 1, store_ref: null } as MemoryItem,
      recordAs: (judged) => [
        { ...judged, provenance: p } as MemoryItem,
        `provenance kept as item ${now.id} holds it (kind ${p.kind}, actor ${p.actor}): retiring it changes no content; confirmed: ${actor.id} stated its words as their own in ${statement} (card TW8, ADR 0067), so the guess is retired and its record kept; the link is in the statement's event, not in lineage${tail}`,
      ],
    };
  });
}

/**
 * Plane.confirm (see the module comment). An invalid actor, time, id,
 * statement id or `asked` is refused with InvalidCallError before the log is
 * touched; so is a statement id the log already holds.
 */
export async function confirm(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  at: string,
  options: ConfirmOptions = {},
): Promise<Confirmed> {
  checkCall(actor, at, "confirm");
  checkIds(itemId, options);
  const { db, policy } = deps;
  const delegated = options.delegated === true;
  const first = itemById(db, itemId);
  const version = first?.version;
  const refuseNow = (): PlannedRefusal | null => {
    const subject = subjectOf(db, policy, itemId, actor, at);
    const r = confirmRefusal(policy, actor, itemId, subject, delegated, options.plan);
    if (r !== null) return { item_id: itemId, ...r };
    if (subject.item?.version !== version)
      return {
        item_id: itemId,
        scope_to: subject.item?.scope ?? null,
        reason: `item ${itemId} changed between the confirmation's call and its turn, so the words confirmed may not be the words it holds; nothing is written: look at it again and confirm it if it still says what you mean`,
        policy_id: CONFIRM_STALE_ID,
      };
    return null;
  };
  const recheck = () => {
    const now = itemById(db, itemId);
    if (now === undefined || now.version !== version)
      return {
        stale: `the guess ${itemId} changed after the confirmation was planned`,
        policy_id: CONFIRM_STALE_ID,
      };
    // Another handle's confirmation of the same guess, committed since the plan.
    const done = confirmationOfGuess(db, itemId, now.owner);
    return done === undefined
      ? null
      : {
          stale: `the guess ${itemId} was confirmed as ${done.item_id} after this confirmation was planned`,
          policy_id: CONFIRM_ALREADY_ID,
        };
  };
  const note = confirmNote(actor, itemId, options);
  const pre = confirmRefusal(
    policy,
    actor,
    itemId,
    subjectOf(db, policy, itemId, actor, at),
    delegated,
    options.plan,
  );
  const fact = pre === null && first !== undefined ? factOf(first) : undefined;

  let written: {
    item: MemoryItem | null;
    event: MemoryEvent | null;
    retention: readonly MemoryEvent[];
  };
  let ended: string[] = [];
  let unchanged: string | undefined;
  if (first !== undefined && fact?.ok === true) {
    const w = await writeFact(
      deps,
      actor,
      {
        fact: first.content as Record<string, unknown>,
        scope: first.scope,
        ...(options.id === undefined ? {} : { id: options.id }),
        ref: `${FACT_REF}${CONFIRMS_MARK}${itemId}`,
        valid_from: first.valid_from,
        valid_to: first.valid_to,
        confidence: first.confidence,
      },
      at,
      { proposal: itemId, refuse: refuseNow, recheck, note },
    );
    written = { item: w.item, event: w.event, retention: w.retention };
    ended = w.closes.filter((c) => c.event.decision === "allow").map((c) => c.item_id);
    if (w.outcome === "unchanged") unchanged = w.message;
  } else {
    const id = options.id ?? deps.newId();
    const r = await plannedWrite(deps, actor, at, () => {
      const refused = refuseNow();
      if (refused !== null) return refused;
      // An id the actor may read is a usage error, as writeFact's; one it
      // may not is left to the gate, which answers as Plane.write answers a
      // write under a held id (card TW8's review, finding 5).
      if (heldReadable(deps, actor, id, at))
        throw new InvalidCallError(
          `confirm: item ${id} exists: a confirmation writes a new item; give no id, or a new one`,
        );
      const guess = itemById(db, itemId) as MemoryItem;
      return {
        actor,
        item: statementOf(actor, guess, id),
        recordAs: (judged, n) => [judged, `${n}; ${note}`],
        recheck,
      };
    });
    const shown = disclosedWrite(actor, r, viewAt(db, policy, at));
    written = { item: shown.item, event: shown.event, retention: shown.retention };
  }

  if (unchanged !== undefined)
    return {
      outcome: "unchanged",
      decision: "allow",
      message: `${unchanged}; the guess ${itemId} is left as it stands`,
      item: null,
      event: null,
      retired: null,
      retention: [],
      ended: [],
      link: null,
    };
  const event = written.event as MemoryEvent;
  const statement = event.decision === "allow" ? written.item : null;
  const link = statement === null ? null : (confirmationOf(db, statement.id) ?? null);
  let retired: MemoryEvent | null = null;
  const retention = [...written.retention];
  if (statement !== null && statement.status === "active" && first !== undefined) {
    const r = await retireGuess(deps, actor, at, first, statement.id, agentClause(actor, options));
    const shown = disclosedWrite(actor, r, viewAt(db, policy, at));
    retired = shown.event;
    retention.push(...shown.retention);
  }
  const outcome: ConfirmOutcome =
    event.decision !== "allow" ? "denied" : statement?.status === "active" ? "confirmed" : "held";
  const message =
    outcome === "confirmed"
      ? `confirmed: ${statement?.id} states the words of ${itemId} as ${actor.id}'s own; ${
          retired?.decision === "allow"
            ? `${itemId} is retired`
            : `${itemId} was left as it stands (${retired?.policy_id})`
        }; share it with a grant when you choose`
      : outcome === "held"
        ? `held: the gate held ${statement?.id ?? event.item_id} as a candidate (${event.policy_id}); ${itemId} stays until you decide`
        : `denied: nothing was written (${event.policy_id}): ${event.reason}`;
  return {
    outcome,
    decision: event.decision,
    message,
    item: statement,
    event,
    retired,
    retention,
    ended,
    link,
  };
}

/**
 * The decision Plane.confirm would give now (card TW8): the confirmation's
 * rules, then the write gate's decision on the statement, with no store
 * write and no event. A profile fact's slot is not planned here, so a slot
 * card TW7 would send to review answers allow and refuses at the confirm.
 */
export function checkConfirm(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  at: string,
  options: ConfirmOptions = {},
): WriteCheckResult {
  checkCall(actor, at, "checkConfirm");
  checkIds(itemId, options);
  const subject = subjectOf(deps.db, deps.policy, itemId, actor, at);
  const r = confirmRefusal(
    deps.policy,
    actor,
    itemId,
    subject,
    options.delegated === true,
    options.plan,
  );
  if (r !== null) return { decision: "deny", reason: r.reason, policy_id: r.policy_id };
  const guess = subject.item as MemoryItem;
  const id = options.id ?? "01000000-0000-7000-8000-000000000000";
  if (options.id !== undefined && heldReadable(deps, actor, id, at))
    throw new InvalidCallError(
      `checkConfirm: item ${id} exists: a confirmation writes a new item; give no id, or a new one`,
    );
  const c = checkWrite(deps, actor, statementOf(actor, guess, id), at);
  return { ...c, reason: `${c.reason}; ${confirmNote(actor, itemId, options)}` };
}

/** The confirmation that wrote `itemId`: its first allowed write, when that was one; else undefined. */
export function confirmationOf(db: Db, itemId: string): ConfirmLink | undefined {
  const row = db
    .prepare(
      "SELECT body FROM events WHERE item_id = ? AND decision = 'allow' AND op = 'write' ORDER BY seq LIMIT 1",
    )
    .get(itemId);
  return row === undefined ? undefined : confirmationIn(parseEvent(db, row.body));
}

/** Every confirmation `person` made, in log order: each statement's first write. */
export function confirmationsOf(db: Db, person: string): ConfirmLink[] {
  const items = db
    .prepare(
      "SELECT DISTINCT item_id FROM events WHERE actor = ? AND decision = 'allow' AND op = 'write' AND item_id IS NOT NULL",
    )
    .all(person)
    .map((r) => String(r.item_id));
  return items
    .map((id) => confirmationOf(db, id))
    .filter((l): l is ConfirmLink => l !== undefined && l.person === person)
    .sort((a, b) => a.seq - b.seq);
}

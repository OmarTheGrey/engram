// The voice profile on the plane (card TW19, ADR 0070): the voice path's
// write, the person's own read of their voice, and the lock. The record, its
// check and the drafting prompt are twin/voice.ts's, pure; the keyed write
// (twin/slots.ts writeFact) runs the voice's check on every write of the
// voice slot.
//
// The write (writeVoice). A writer submits the profile it composed and the
// samples it read; core checks it (validateVoice: limits, the deny list, each
// exemplar a span of the sample it cites, contact details masked), measures
// the style on the samples' own words, and writes the lines through the
// keyed write in the person's own person scope. The person's own
// user-sourced write replaces their voice (card TW7); anyone else's is a
// learner's proposal, held as the model's candidate for the person to confirm
// (card TW8) or replace, and refused outright while the voice is locked. A
// profile that fails its check is one deny event naming the fields and the
// rules, never their text; nothing is written.
//
// The read (readVoice). Only the person's own: one narrowed Plane.read of
// their person scope by the person, never a parameter naming another
// person. So an employer, a manager or a colleague is never answered a
// voice through this route (ADR 0063 decision 13; ADR 0070 decision 4): a
// grant the person makes of their confirmed voice shares its text through
// the ordinary read, and no route drafts as a person for anyone but them.
//
// The lock (lockVoice, seeVoiceNotice). A governance act over the person's
// own voice, kept in the side table `voice_locks` (migration 12) and
// recorded as one `gate` event naming no item and no scope, so it is shown
// only to its maker. The person locks and unlocks; so may an agent under the
// person's delegated authority (the lead's word of 2026-12-09: every act
// completable through the MCP), whose change is marked as the agent's and is
// a notice to the person until it is marked seen. A model-sourced actor (the
// agent's content actor, a model key) never locks: a lock is not content.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import { windowContains, windowOf } from "../lint/intervals.ts";
import type { Plane, PlaneDeps } from "../plane.ts";
import { type MemoryEvent, type MemoryItem, UNLABELLED_VERSION } from "../schema.ts";
import type { Standing } from "../twin/profile.ts";
import { standingOf } from "../twin/profile.ts";
import {
  type FactOutcome,
  type FactWritten,
  slotFacts,
  slotPerson,
  writeFact,
} from "../twin/slots.ts";
import {
  checkVoiceItem,
  isVoiceItem,
  type LeftOutSample,
  problemsText,
  VOICE_FACET,
  VOICE_INVALID_ID,
  VOICE_KEY,
  VOICE_LABEL_AUDIENCE_ID,
  VOICE_LABEL_HIDE_ID,
  VOICE_LOCK_CONTEXT_ID,
  VOICE_LOCK_ID,
  VOICE_LOCK_SOURCE_ID,
  VOICE_REF,
  VOICE_SEEN_ID,
  type Voice,
  type VoiceProblem,
  type VoiceSample,
  validateVoice,
  voiceLines,
} from "../twin/voice.ts";
import { ERASING_ID, erasingReason, erasureOpen } from "./commit.ts";
import { inWriteQueue } from "./queue.ts";
import {
  putVoiceLock,
  seeVoiceLockRow,
  type VoiceLockRow,
  viaVoicePath,
  voiceLockRow,
} from "./voice-lock-table.ts";
import { plannedWrite } from "./write.ts";

/** What the voice path is asked to write. */
export interface VoiceWriteRequest {
  /** The profile the writer composed (twin/voice.ts VoiceInput). */
  voice: unknown;
  /** The samples it read, each with an id its exemplars cite. */
  samples?: readonly VoiceSample[];
  /** The person scope; the writer's own when absent, and never another. */
  scope?: string;
  /** The new voice item's id; a fresh one when absent. */
  id?: string;
  confidence?: number;
}

/** What the voice path did. */
export interface VoiceWritten {
  /** The keyed write's outcome, or denied when the voice's check refused it. */
  outcome: FactOutcome;
  message: string;
  /** The voice as it passed its check (masked, measured); null when refused. */
  voice: Voice | null;
  /** Why the check refused it: fields and rules, never their text. */
  problems: VoiceProblem[];
  /** Samples not learned from, and why. */
  left_out: LeftOutSample[];
  /** How many exemplars had contact details masked. */
  masked: number;
  /** Whether the writer is a learner (anyone but the person, writing as user): its voice is a guess. */
  learner: boolean;
  item: MemoryItem | null;
  event: MemoryEvent | null;
  /** The keyed write's whole answer; null when the check refused before it. */
  fact: FactWritten | null;
}

const isOwnUser = (actor: Actor, person: string) => actor.source === "user" && actor.id === person;

/** The person's open voice item at `at`, as `actor` may read it from the projection; undefined when none. */
function openVoice(deps: PlaneDeps, actor: Actor, person: string, at: string) {
  return slotFacts(
    deps.db,
    deps.policy,
    actor,
    { person, scope: person, facet: "tone", key: VOICE_KEY, cardinality: "single" },
    at,
  ).find((i) => windowContains(windowOf(i), at));
}

/**
 * The voice path's write (see the module comment). An invalid call (actor,
 * time, a writer that is no person and no person's import actor, a scope
 * other than the person's own) is refused with InvalidCallError before the
 * log is touched; a profile that fails its check is one deny event.
 */
export async function writeVoice(
  deps: PlaneDeps,
  actor: Actor,
  request: VoiceWriteRequest,
  at: string,
): Promise<VoiceWritten> {
  checkCall(actor, at, "writeVoice");
  const person = slotPerson(actor.id);
  if (person === null)
    throw new InvalidCallError(
      `writeVoice: ${actor.id} is no person and no person's import actor: a voice is a person's own`,
    );
  const scope = request.scope ?? person;
  if (scope !== person)
    throw new InvalidCallError(
      `writeVoice: a voice lives in its owner's own person scope, ${person}, never ${scope}`,
    );
  const learner = !isOwnUser(actor, person);
  const checked = validateVoice(request.voice, {
    ...(request.samples === undefined ? {} : { samples: request.samples }),
    learner,
  });
  if (!checked.ok) {
    const id = request.id ?? deps.newId();
    const written = await plannedWrite(deps, actor, at, () => ({
      item_id: id,
      scope_to: scope,
      reason: `a voice (card TW19) by ${actor.id} as source ${actor.source ?? "unattested"} is refused by its check and nothing is written: ${problemsText(checked.problems)}`,
      policy_id: VOICE_INVALID_ID,
    }));
    return {
      outcome: "denied",
      message: `refused: the voice does not pass its check (${checked.problems.length} problem${checked.problems.length === 1 ? "" : "s"}); nothing was written`,
      voice: null,
      problems: checked.problems,
      left_out: [],
      masked: 0,
      learner,
      item: null,
      event: written.event,
      fact: null,
    };
  }
  let voice = checked.voice;
  // The person's own edit with no samples keeps the style the plane measured before.
  if (voice.style === null && !learner) {
    const current = openVoice(deps, actor, person, at);
    const was = current === undefined ? null : checkVoiceItem(current);
    if (was?.ok === true && was.voice.style !== null) voice = { ...voice, style: was.voice.style };
  }
  const fact = await writeFact(
    deps,
    actor,
    {
      fact: { facet: VOICE_FACET, key: VOICE_KEY, value: voiceLines(voice) },
      scope,
      ref: VOICE_REF,
      confidence: request.confidence ?? (learner ? 0.5 : 0.9),
      ...(request.id === undefined ? {} : { id: request.id }),
    },
    at,
    undefined,
    { spansChecked: true },
  );
  return {
    outcome: fact.outcome,
    message: fact.message,
    voice: fact.event?.decision === "deny" ? null : voice,
    problems: [],
    left_out: checked.left_out,
    masked: checked.masked,
    learner,
    item: fact.item,
    event: fact.event,
    fact,
  };
}

/** A person's lock as it is told to them. */
export interface VoiceLockState {
  locked: boolean;
  /** Who made the last change: the person, or an agent under their delegated authority; null when never set. */
  by: "person" | "agent" | null;
  at: string | null;
  /** An agent's change the person has not marked seen: a lock change, or a hidden label. */
  notice: boolean;
  /** An agent's lock or unlock the person has not marked seen. */
  lock_notice: boolean;
  /** An agent hid the AI label on a draft to the person, under their authority, not yet seen (card TW19's review). */
  label_hidden_by_agent: boolean;
}

const NO_LOCK: VoiceLockState = {
  locked: false,
  by: null,
  at: null,
  notice: false,
  lock_notice: false,
  label_hidden_by_agent: false,
};

const stateOf = (row: VoiceLockRow | undefined): VoiceLockState =>
  row === undefined
    ? NO_LOCK
    : {
        locked: row.locked,
        by: row.agent ? "agent" : "person",
        at: row.set_at,
        notice: (row.agent && !row.seen) || row.label_notice,
        lock_notice: row.agent && !row.seen,
        label_hidden_by_agent: row.label_notice,
      };

/** Whether the actor is in its own person context: a person reading as itself. */
const ownContext = (actor: Actor) =>
  actor.level === "person" &&
  actor.id.startsWith("person:") &&
  actor.memberships.includes(actor.id);

/** The actor's own lock; a neutral state for anyone not in its own person context. Appends nothing. */
export function voiceLockState(deps: PlaneDeps, actor: Actor, at: string): VoiceLockState {
  checkCall(actor, at, "voiceLock");
  return ownContext(actor) ? stateOf(voiceLockRow(deps.db, actor.id)) : stateOf(undefined);
}

/** What a lock, an unlock or a seen mark did. */
export interface VoiceLockChange {
  decision: "allow" | "deny";
  /** unchanged: the state asked for already held, so nothing was written and no event appended. */
  outcome: "changed" | "unchanged" | "denied";
  lock: VoiceLockState;
  /** The change's one `gate` event; null when unchanged. */
  event: MemoryEvent | null;
}

/** How a surface asks for a lock act. */
export interface VoiceLockOptions {
  /** Lock (true) or unlock (false); a seen mark takes none. */
  locked: boolean;
  /** The act is an agent's under the person's delegated authority (a delegate key, the MCP authority client). */
  delegated?: boolean;
  /** The person was asked in the client (form elicitation) and accepted: recorded in the reason, never required. */
  asked?: "elicitation";
}

const gateEvent = (actor: Actor, at: string) => ({
  ts: at,
  op: "gate" as const,
  item_id: null,
  actor: actor.id,
  scope_from: null,
  scope_to: null,
  schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
});

/** Why `actor` may not make a lock act, or null. */
function lockRefusal(actor: Actor, act: string): { policy_id: string; reason: string } | null {
  if (!ownContext(actor))
    return {
      policy_id: VOICE_LOCK_CONTEXT_ID,
      reason: `${actor.id} cannot ${act} a voice: a voice is its person's own, and only a person in its own person context, or an agent under that person's delegated authority, acts on it`,
    };
  if (actor.source !== "user")
    return {
      policy_id: VOICE_LOCK_SOURCE_ID,
      reason: `${actor.id} cannot ${act} its voice as source ${actor.source ?? "unattested"}: a lock is a governance act over the person's voice, made by the person or by an agent under their delegated authority (attested so), never as the model's content`,
    };
  return null;
}

/**
 * Locks or unlocks the actor's own voice (see the module comment): one
 * `gate` event either way, and on allow the row. An agent's change is marked
 * as the agent's and is a notice until the person marks it seen. The state
 * asked for already holding writes nothing and appends no event (unchanged).
 */
export async function lockVoice(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  options: VoiceLockOptions,
): Promise<VoiceLockChange> {
  checkCall(actor, at, "lockVoice");
  if (typeof options?.locked !== "boolean")
    throw new InvalidCallError("lockVoice: say locked true (lock) or false (unlock)");
  if (options.asked !== undefined && options.delegated !== true)
    throw new InvalidCallError(
      "lockVoice: only a delegated act states that the person was asked in the client",
    );
  const act = options.locked ? "lock" : "unlock";
  const delegated = options.delegated === true;
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): VoiceLockChange => {
      const row = ownContext(actor) ? voiceLockRow(db, actor.id) : undefined;
      const refuse = (policy_id: string, reason: string): VoiceLockChange => ({
        decision: "deny",
        outcome: "denied",
        lock: stateOf(row),
        event: appendEvent(db, {
          ...gateEvent(actor, at),
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      const refused = lockRefusal(actor, act);
      if (refused !== null) return refuse(refused.policy_id, refused.reason);
      if (erasureOpen(db, actor.id)) return refuse(ERASING_ID, erasingReason(actor.id));
      if ((row?.locked ?? false) === options.locked)
        return { decision: "allow", outcome: "unchanged", lock: stateOf(row), event: null };
      const by = delegated
        ? `an agent under ${actor.id}'s delegated authority, attested so${options.asked === "elicitation" ? `, after asking ${actor.id} in the client (form elicitation), who accepted` : ""}; a notice to ${actor.id} until marked seen`
        : `${actor.id}'s own act`;
      const event = appendEvent(db, {
        ...gateEvent(actor, at),
        id: newId(),
        decision: "allow",
        reason: options.locked
          ? `locked ${actor.id}'s voice: no learner's proposal replaces it until it is unlocked, and ${actor.id}'s own write still does; ${by}`
          : `unlocked ${actor.id}'s voice: a learner may propose a voice again, held as a candidate for ${actor.id}; ${by}`,
        policy_id: VOICE_LOCK_ID,
      });
      const next: VoiceLockRow = {
        person: actor.id,
        locked: options.locked,
        agent: delegated,
        seen: !delegated,
        label_notice: row?.label_notice ?? false,
        set_at: at,
        set_seq: event.seq,
      };
      putVoiceLock(db, next);
      return { decision: "allow", outcome: "changed", lock: stateOf(next), event };
    }),
  );
}

/**
 * Marks an agent's lock change seen (card TW19): the person's act, or an
 * agent's under their delegated authority, attested so (the lead's word of
 * 2026-12-09). One `gate` event; nothing to mark writes nothing (unchanged).
 */
export async function seeVoiceNotice(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  options: { delegated?: boolean } = {},
): Promise<VoiceLockChange> {
  checkCall(actor, at, "seeVoiceNotice");
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): VoiceLockChange => {
      const row = ownContext(actor) ? voiceLockRow(db, actor.id) : undefined;
      const refused = lockRefusal(actor, "mark seen a change of");
      if (refused !== null)
        return {
          decision: "deny",
          outcome: "denied",
          lock: stateOf(row),
          event: appendEvent(db, {
            ...gateEvent(actor, at),
            id: newId(),
            decision: "deny",
            reason: refused.reason,
            policy_id: refused.policy_id,
          }),
        };
      const lockNotice = row?.agent === true && !row.seen;
      if (row === undefined || (!lockNotice && !row.label_notice))
        return { decision: "allow", outcome: "unchanged", lock: stateOf(row), event: null };
      const what = [
        ...(lockNotice
          ? [
              `the agent's ${row.locked ? "lock" : "unlock"} of ${actor.id}'s voice of ${row.set_at}`,
            ]
          : []),
        ...(row.label_notice
          ? [`the agent's hiding of the AI label on a draft to ${actor.id}`]
          : []),
      ].join(" and ");
      const event = appendEvent(db, {
        ...gateEvent(actor, at),
        id: newId(),
        decision: "allow",
        reason: `marked seen ${what}${options.delegated === true ? `; marked by an agent under ${actor.id}'s delegated authority, attested so` : ""}`,
        policy_id: VOICE_SEEN_ID,
      });
      seeVoiceLockRow(db, actor.id);
      return {
        decision: "allow",
        outcome: "changed",
        lock: stateOf({ ...row, seen: true, label_notice: false }),
        event,
      };
    }),
  );
}

/**
 * Hides the AI label on a draft addressed to the actor alone (card TW19's
 * review, finding 5; ADR 0063 decision 9): the person's own act, or an
 * agent's under their delegated authority (`options.delegated`), marked as
 * the agent's and a notice until seen; never a model-sourced act, and never
 * on a draft to anyone else. One `gate` event either way; the label's own
 * rendering is the surface's (packages/tag twinDraftAnswer).
 */
export async function hideVoiceLabel(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  options: { audience: string; delegated?: boolean },
): Promise<VoiceLockChange> {
  checkCall(actor, at, "hideVoiceLabel");
  if (typeof options?.audience !== "string" || options.audience === "")
    throw new InvalidCallError("hideVoiceLabel: name the draft's audience");
  const delegated = options.delegated === true;
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): VoiceLockChange => {
      const row = ownContext(actor) ? voiceLockRow(db, actor.id) : undefined;
      const refuse = (policy_id: string, reason: string): VoiceLockChange => ({
        decision: "deny",
        outcome: "denied",
        lock: stateOf(row),
        event: appendEvent(db, {
          ...gateEvent(actor, at),
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      const refused = lockRefusal(actor, "hide the AI label on a draft in");
      if (refused !== null) return refuse(refused.policy_id, refused.reason);
      if (options.audience !== actor.id)
        return refuse(
          VOICE_LABEL_AUDIENCE_ID,
          `the AI label stays on a draft to ${options.audience}: it is hidden only on a draft addressed to ${actor.id} alone (ADR 0063, decision 9)`,
        );
      if (erasureOpen(db, actor.id)) return refuse(ERASING_ID, erasingReason(actor.id));
      const event = appendEvent(db, {
        ...gateEvent(actor, at),
        id: newId(),
        decision: "allow",
        reason: `hid the AI label on a draft addressed to ${actor.id} alone; ${delegated ? `by an agent under ${actor.id}'s delegated authority, attested so, a notice to ${actor.id} until marked seen` : `${actor.id}'s own act`}`,
        policy_id: VOICE_LABEL_HIDE_ID,
      });
      if (!delegated) return { decision: "allow", outcome: "changed", lock: stateOf(row), event };
      const next: VoiceLockRow = {
        person: actor.id,
        locked: row?.locked ?? false,
        agent: row?.agent ?? false,
        seen: row?.seen ?? true,
        label_notice: true,
        set_at: row?.set_at ?? at,
        set_seq: row?.set_seq ?? event.seq,
      };
      putVoiceLock(db, next);
      return { decision: "allow", outcome: "changed", lock: stateOf(next), event };
    }),
  );
}

/**
 * Of `ids`, the actor's own items whose current version came through the
 * voice path (viaVoicePath); nothing for anyone else's or for an actor not in
 * its own person context. Appends nothing.
 */
export function voicePaths(deps: PlaneDeps, actor: Actor, ids: readonly string[]): string[] {
  if (!ownContext(actor)) return [];
  return ids.filter((id) => {
    const item = itemById(deps.db, id);
    return item !== undefined && item.owner === actor.id && viaVoicePath(deps.db, item);
  });
}

/** One voice item as its person reads it. */
export interface VoiceEntry {
  item_id: string;
  version: number;
  status: MemoryItem["status"];
  kind: MemoryItem["provenance"]["kind"];
  standing: Standing;
  valid_from: string;
  valid_to: string | null;
  /** The voice, checked again; null when the item fails its check (then never used). */
  voice: Voice | null;
  problems: VoiceProblem[];
  /**
   * The item's current version came through the voice path (viaVoicePath):
   * only such a guess is ever used, and only while the voice is unlocked.
   */
  via_path: boolean;
  /** The item as read, for the drafting path. */
  item: MemoryItem;
}

/** The person's voice as they read it. */
export interface VoiceRead {
  /** False for an actor not in its own person context: nothing is read. */
  answered: boolean;
  person: string;
  /** The read event; null when not answered. */
  read_id: string | null;
  /** The voice a draft uses: the open confirmed one, else the newest guess; null when none. */
  voice: VoiceEntry | null;
  /** Every voice item the read returned, open or waiting, newest first. */
  all: VoiceEntry[];
  lock: VoiceLockState;
}

/**
 * The actor's own voice (see the module comment): one narrowed Plane.read of
 * the actor's person scope by the actor, its voice items each checked again,
 * the one a draft uses picked: the open confirmed voice (the person's own
 * statement), else, only while the voice is unlocked, the newest guess whose
 * current version came through the voice path (card TW19's review, finding
 * 1: a voice-shaped item a plain write or an import made is never used, nor
 * offered for confirmation). Anyone not in its own person context is not
 * answered and nothing is read.
 */
export { viaVoicePath };

export async function readVoice(
  plane: Pick<Plane, "read" | "voiceLock" | "voicePaths">,
  actor: Actor,
  at: string,
): Promise<VoiceRead> {
  checkCall(actor, at, "readVoice");
  const person = actor.id;
  if (!ownContext(actor))
    return {
      answered: false,
      person,
      read_id: null,
      voice: null,
      all: [],
      lock: NO_LOCK,
    };
  const read = await plane.read(actor, {
    at,
    within: { scopes: [person], owner: person, classes: ["semantic"], origins: true, held: true },
  });
  const shaped = [...read.items, ...(read.held ?? [])].filter(
    (i) => i.scope === person && isVoiceItem(i),
  );
  const paths = new Set(
    shaped.length === 0
      ? []
      : await plane.voicePaths(
          actor,
          shaped.map((i) => i.id),
        ),
  );
  const entries = shaped
    .map((item): VoiceEntry => {
      const c = checkVoiceItem(item);
      return {
        item_id: item.id,
        version: item.version,
        status: item.status,
        kind: item.provenance.kind,
        standing: standingOf(item.provenance.kind, read.origins?.[item.id]),
        valid_from: item.valid_from,
        valid_to: item.valid_to,
        voice: c.ok ? c.voice : null,
        problems: c.ok ? [] : c.problems,
        via_path: paths.has(item.id),
        item,
      };
    })
    .sort((a, b) => (a.valid_from < b.valid_from ? 1 : a.valid_from > b.valid_from ? -1 : 0));
  const lock = await plane.voiceLock(actor, at);
  const usable = entries.filter((e) => e.voice !== null && e.status !== "retired");
  const open = (e: VoiceEntry) => e.status === "active" && windowContains(windowOf(e.item), at);
  const chosen =
    usable.find((e) => e.standing === "confirmed" && open(e)) ??
    (lock.locked ? undefined : usable.find((e) => e.standing === "guessed" && e.via_path)) ??
    null;
  return {
    answered: true,
    person,
    read_id: read.event.id,
    voice: chosen,
    all: entries,
    lock,
  };
}

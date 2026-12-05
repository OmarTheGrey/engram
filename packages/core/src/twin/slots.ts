// Keyed slots (card TW7, ADR 0063 decisions 5 and 11): a preference replaces
// its predecessor. A profile fact's slot is its person (the item's owner),
// its scope, its facet and its key, compared exactly: the record's check
// (./facets.ts) admits only lower-case keys of words joined by _, - or ., so
// a slot needs no further normalising, and two keys for one preference are
// two slots (the card's risk). A key is single-valued or a list, as data
// (SLOT_CARDINALITY below): a list keeps several facts open side by side.
//
// writeFact is the keyed write, the one entry every surface calls (POST
// /twin/facts, `engram write --facet --key`, the MCP tools twin_fact and
// memory_write with a facet). Each step is one write through the write gate
// in its own write-queue slot (plannedWrite, plane/write.ts), so the gate
// decides it and the log records it with a reason; Plane.write's decision is
// unchanged, and the slot's words are appended to the reason the gate gives.
//
// - The person's own act: a writer that owns the slot (the item's owner is
//   always the writer) and is user-sourced. Its new fact lands first; then
//   each fact of the slot whose window overlaps the new one (a single-valued
//   key), or each fact `replaces` names (a list), is closed at the new
//   fact's start by card L6's close (lint/supersession.ts
//   proposeSupersession, supersede.ts closedVersion), each close its own
//   write, re-planned in its own slot and refused as stale when the fact
//   changed since. A predecessor that ever held model, compaction or
//   external content (plane/write.ts heldUntrusted) is closed with no
//   lineage link, the link recorded in both reasons instead: card L6's
//   lineage would make the held-untrusted rule (engram/grant/held-untrusted)
//   refuse every grant of the person's correction for good. A trusted
//   predecessor is named in the new fact's lineage.
// - The cases card L6 sends to review (a predecessor that starts at or after
//   the new fact, or outlasts a bounded one) refuse the keyed write with one
//   deny event under SLOT_REVIEW_ID naming the case, so after any sequence of
//   keyed writes a single-valued slot has at most one open window at any
//   time (test/property/slots.test.ts). A new fact the gate holds as a
//   candidate closes nothing: closing would leave nothing valid while it
//   waits (L6's own rule).
// - Anyone else's write (the person's agent, model-sourced; a delegate key,
//   recorded as model by card TW38; an import, a tool) never supersedes. It
//   is a proposal in the format ported from Memobase: `append` lands as the
//   gate decides (the twin's guess, under the twin profile), `update` (a
//   single-valued slot already holding a fact in its window, or a named
//   replacement) is written as a candidate that waits for the person and
//   names the facts it would replace, so a reader never gets two values for
//   one slot. A co-holder writes in its own slot.
// - Identical content is no new statement (card TW61): a value the slot
//   already holds open at the new fact's start writes nothing, with one deny
//   event under SLOT_UNCHANGED_ID (Memobase's ABORT, Distilly's "confirms:
//   ignore"); the person makes a guess their own by card TW8's confirmation.
//
// The reasons name the slot's facet and the ids, never a key or a value: a
// key is the writer's word, and a reason travels where content may not.
//
// Absorbed (ADR 0037, ADR 0064; docs/absorbed.md):
// - Memobase (github.com/memodb-io/memobase, commit
//   358c16bbc6d687937d79bc2f984a11c3be8da901, Apache-2.0, licence read at the
//   commit with gh api, 2026-12-05): the merge action space APPEND, UPDATE,
//   ABORT and their line form `- ACTION<sep>MEMO` of
//   src/server/api/memobase_server/prompts/merge_profile.py (MERGE_FACTS_PROMPT,
//   "Output Actions"), and the parse rule of `parse_string_into_merge_action`
//   in prompts/utils.py (the first non-blank line starting "- ", split on
//   the separator into exactly two parts, the action upper-cased), ported to
//   TypeScript; the prompt text is not taken. Memobase's model rewrites the
//   memo in place; here an update is a new fact and a closed window.
// - Distilly (github.com/titanwings/distilly, branch dot-skill at commit
//   0afc45c29c360ba7bc8260f1bb0bf34e9155f4fa, MIT, licence read at the
//   commit): the merge rule of prompts/colleague/merger.md, "only append
//   increments; never overwrite existing conclusions", confirmations ignored
//   and a contradiction put to the user with the existing value, the new
//   one and the source: here a proposal names what it would replace (value,
//   window, kind) and its source's ref, and only the person decides.
// - From Mem0's update step (github.com/mem0ai/mem0, Apache-2.0; paper
//   2504.19413, Algorithm 1) and Honcho's deduction specialist (AGPL-3.0, an
//   idea only, no text): the decision is made against the existing facts
//   with their ids and old values (Mem0's `old_memory`), an exact duplicate
//   is dropped (Mem0 v3's hash check), and a newer statement is told from an
//   older one by its time, never by its wording (Honcho's knowledge
//   updates). Neither project's code or prompt text is copied.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import type { Db } from "../db/db.ts";
import { currentItems } from "../events.ts";
import { itemById } from "../items.ts";
import { overlaps, windowContains, windowOf } from "../lint/intervals.ts";
import { proposeSupersession, type SupersessionProposal } from "../lint/supersession.ts";
import { viewAt } from "../plane/findings.ts";
import { heldUntrusted, plannedWrite } from "../plane/write.ts";
import type { PlaneDeps, WriteResult } from "../plane.ts";
import { evaluateRead, readableAt } from "../policy/evaluate.ts";
import {
  Grant,
  Id,
  MemoryEvent as MemoryEventShape,
  type MemoryItem,
  MemoryItem as MemoryItemShape,
  type Policy,
  ProvenanceKind,
  Scope,
  Timestamp,
} from "../schema.ts";
import { closedVersion } from "../supersede.ts";
import { compareTimestamps } from "../time.ts";
import { disclosedWrite } from "../visible.ts";
import { checkProfileFact, Facet, type ProfileFact, ProfileFactRecord } from "./facets.ts";

/** How many facts a slot holds open at once: one, or a list. */
export const Cardinality = z.enum(["single", "list"]);
export type Cardinality = z.infer<typeof Cardinality>;

/**
 * Each facet's default (card TW7's decision): a facet whose keys name one
 * thing at a time (who the person is, how they like to work, how they
 * write, their employment) is single-valued, so a new value replaces the
 * old; a facet whose keys collect things (skills, projects, people,
 * decisions, boundaries) is a list, so a new value is added beside the old.
 */
export const FACET_CARDINALITY: Readonly<Record<Facet, Cardinality>> = {
  identity: "single",
  expertise: "list",
  projects: "list",
  people: "list",
  decisions: "list",
  preferences: "single",
  tone: "single",
  boundaries: "list",
  employment: "single",
};

/** Keys that differ from their facet's default: one manager, one off-hours rule, many phrases. */
export const KEY_CARDINALITY: Readonly<
  Partial<Record<Facet, Readonly<Record<string, Cardinality>>>>
> = {
  people: { manager: "single" },
  tone: { phrases: "list" },
  boundaries: { off_hours: "single" },
};

/** Whether a key of a facet holds one fact or a list: the key's own entry, else its facet's. */
export function cardinalityOf(facet: Facet, key: string): Cardinality {
  return KEY_CARDINALITY[facet]?.[key] ?? FACET_CARDINALITY[facet];
}

/** A slot: whose, where, and which facet and key. */
export const Slot = z
  .strictObject({
    /** The person whose slot it is: the fact's owner. */
    person: z.string(),
    scope: z.string(),
    facet: Facet,
    key: z.string(),
    cardinality: Cardinality,
  })
  .meta({ description: "A profile fact's slot: its owner, scope, facet and key (card TW7)." });
export type Slot = z.infer<typeof Slot>;

/** The slot of an item: a profile fact's owner, scope, facet and key; null for anything else. */
export function slotOf(
  item: Pick<MemoryItem, "class" | "content" | "owner" | "scope">,
): Slot | null {
  if (item.class !== "semantic") return null;
  const checked = checkProfileFact(item.content);
  if (!checked.ok) return null;
  const { facet, key } = checked.fact;
  return {
    person: item.owner,
    scope: item.scope,
    facet,
    key,
    cardinality: cardinalityOf(facet, key),
  };
}

const sameSlot = (a: Slot, b: Slot) =>
  a.person === b.person && a.scope === b.scope && a.facet === b.facet && a.key === b.key;

/** Two values are the same statement when their strict normal forms are (whitespace collapsed, nothing else). */
export const sameValue = (a: ProfileFact["value"], b: ProfileFact["value"]) =>
  strictContentHash(a as MemoryItem["content"]) === strictContentHash(b as MemoryItem["content"]);

const FactValue = ProfileFactRecord.shape.value;

/** A fact of a slot as a proposal names it: what it says, since when, and from whom. */
export const SlotFactRef = z.strictObject({
  item_id: z.string(),
  version: z.int().positive(),
  value: FactValue,
  valid_from: Timestamp,
  valid_to: Timestamp.nullable(),
  kind: ProvenanceKind,
});
export type SlotFactRef = z.infer<typeof SlotFactRef>;

/** Memobase's merge actions, lower-cased (merge_profile.py, "Output Actions"). */
export const PROPOSAL_ACTIONS = ["append", "update", "abort"] as const;
export const ProposalAction = z.enum(PROPOSAL_ACTIONS);
export type ProposalAction = z.infer<typeof ProposalAction>;

/** The separator Memobase's line form uses by default between action and memo. */
export const MERGE_SEPARATOR = "::";

/**
 * A proposal for a slot (card TW7; Memobase's format, Distilly's rule): to
 * append the value, to update the slot by replacing the facts it names, or
 * to abort since the slot holds the value already.
 */
export const SlotProposal = z
  .strictObject({
    action: ProposalAction,
    facet: Facet,
    key: z.string(),
    value: FactValue,
    /** For an update: the facts it replaces (closes), each as it stood. Empty otherwise. */
    replaces: z.array(SlotFactRef),
    /** For an abort: the fact that already holds the value. Null otherwise. */
    same_as: SlotFactRef.nullable(),
    /** Why, in words: what the slot holds and who may supersede it. */
    reason: z.string(),
    /** The proposal in Memobase's line form: `- APPEND::APPEND`, `- UPDATE::<value>`, `- ABORT::ABORT`. */
    line: z.string(),
  })
  .meta({
    description:
      "A proposal for a profile fact's slot (card TW7): append, update (naming the facts it would replace) or abort (the slot holds the value), in the format ported from Memobase.",
  });
export type SlotProposal = z.infer<typeof SlotProposal>;

/** A value as one line of text: a list's entries joined by `; `. */
export const valueText = (v: ProfileFact["value"]) => (typeof v === "string" ? v : v.join("; "));

/** Memobase's line form of an action (pack_merge_action_into_string): the memo is the value for an update. */
export function mergeActionLine(action: ProposalAction, value: ProfileFact["value"]): string {
  const upper = action.toUpperCase();
  const memo = action === "update" ? valueText(value).replace(/\s+/g, " ").trim() : upper;
  return `- ${upper}${MERGE_SEPARATOR}${memo}`;
}

/**
 * Memobase's parse of a merge answer (parse_string_into_merge_action,
 * ported): the first non-blank line that starts with "- ", split on the
 * separator into exactly two parts, the action upper-cased and trimmed, the
 * memo trimmed; null when there is no such line or it does not split in
 * two. Stricter than Memobase in one way: an action outside APPEND, UPDATE
 * and ABORT is null too. Pure; for a harness that asks a model in this
 * format (the plane calls no model), whose answer is then a keyed write.
 */
export function parseMergeAction(
  text: string,
  separator: string = MERGE_SEPARATOR,
): { action: ProposalAction; memo: string } | null {
  const line = text.split("\n").find((l) => l.trim() !== "" && l.startsWith("- "));
  if (line === undefined) return null;
  const parts = line.slice(2).split(separator);
  if (parts.length !== 2) return null;
  const action = (parts[0] ?? "").toUpperCase().trim().toLowerCase();
  if (!(PROPOSAL_ACTIONS as readonly string[]).includes(action)) return null;
  return { action: action as ProposalAction, memo: (parts[1] ?? "").trim() };
}

/** A fact of a slot as a proposal names it. */
export function factRef(item: MemoryItem): SlotFactRef {
  const checked = checkProfileFact(item.content);
  if (!checked.ok) throw new InvalidCallError(`slots: item ${item.id} is no profile fact`);
  return {
    item_id: item.id,
    version: item.version,
    value: checked.fact.value,
    valid_from: item.valid_from,
    valid_to: item.valid_to,
    kind: item.provenance.kind,
  };
}

/** What a proposal weighs a new fact against: who writes it, and may that writer supersede. */
export interface ProposalContext {
  /** The person whose slot it is. */
  person: string;
  /** Whether the writer is the person's own user-sourced act. */
  supersedes: boolean;
}

const idList = (refs: readonly SlotFactRef[]) => refs.map((r) => r.item_id).join(", ");

/**
 * The proposal for a new value of a slot, pure: `open` are the slot's facts
 * the new value is weighed against (for a write, those whose window overlaps
 * the new fact's; for a waiting candidate, those a read returns), `replaces`
 * the ones a caller names, a subset of them. The value already held by one
 * of `held` (the facts open at the new fact's start) is an abort; a
 * single-valued slot that holds a fact is an update of every one of them,
 * and a list-valued one an update of the ones named; anything else is an
 * append.
 */
export function proposeFact(
  fact: ProfileFact,
  open: readonly MemoryItem[],
  options: ProposalContext & {
    replaces?: readonly MemoryItem[];
    /** The facts open at the new fact's start, which an identical value would merely restate; `open` when absent. */
    held?: readonly MemoryItem[];
  },
): SlotProposal {
  const base = { facet: fact.facet, key: fact.key, value: fact.value };
  const cardinality = cardinalityOf(fact.facet, fact.key);
  const same = (options.held ?? open).find((i) => {
    const c = checkProfileFact(i.content);
    return c.ok && sameValue(c.fact.value, fact.value);
  });
  if (same !== undefined)
    return {
      ...base,
      action: "abort",
      replaces: [],
      same_as: factRef(same),
      reason: `the slot already holds this value in ${same.id}: identical content is no new statement, so nothing is written (card TW61; Distilly's merge rule ignores a confirmation)`,
      line: mergeActionLine("abort", fact.value),
    };
  // A single-valued slot is replaced whole, whatever a caller names: a named
  // fact alone would leave the others open beside the new one.
  const replaced = cardinality === "single" ? open : (options.replaces ?? []);
  if (replaced.length === 0)
    return {
      ...base,
      action: "append",
      replaces: [],
      same_as: null,
      reason:
        cardinality === "list" && open.length > 0
          ? `a list-valued key: the value is added beside the slot's ${open.length} open fact${open.length === 1 ? "" : "s"}, and nothing is closed`
          : "the slot holds no fact in the new fact's window, so the value is added",
      line: mergeActionLine("append", fact.value),
    };
  const refs = [...replaced].sort(byStart).map(factRef);
  return {
    ...base,
    action: "update",
    replaces: refs,
    same_as: null,
    reason: options.supersedes
      ? `${options.person}'s own user-sourced write supersedes ${idList(refs)}: each is closed at the new fact's start (card L6's close)`
      : `only ${options.person}'s own user-sourced write supersedes, so this waits for ${options.person} as a candidate that would replace ${idList(refs)} (Distilly's merge rule: append, never overwrite; a conflict goes to the person)`,
    line: mergeActionLine("update", fact.value),
  };
}

const byStart = (a: MemoryItem, b: MemoryItem) =>
  compareTimestamps(a.valid_from, b.valid_from) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The facts of `slot` that take part in a write by `actor` at `at`: active,
 * unexpired, readable by the actor by scope or live grant, with a window that
 * covers time, in start order. Every version's window counts, whatever the
 * time a reader judges validity at.
 */
export function slotFacts(
  db: Db,
  policy: Policy,
  actor: Actor,
  slot: Slot,
  at: string,
  except?: string,
): MemoryItem[] {
  return currentItems(db)
    .filter((i) => {
      if (i.id === except || i.status !== "active") return false;
      const s = slotOf(i);
      if (s === null || !sameSlot(s, slot)) return false;
      // Judged at its own start, so its window never keeps it out unless it covers no time.
      return (
        readableAt(policy, actor, i, at) &&
        evaluateRead(policy, actor, i, at, i.valid_from).admitted
      );
    })
    .sort(byStart);
}

/** The rule of a keyed write that restates what its slot holds: nothing written (card TW7). */
export const SLOT_UNCHANGED_ID = "engram/twin/slot/unchanged";
/** The rule of a keyed write refused because card L6 would send a predecessor to review (card TW7). */
export const SLOT_REVIEW_ID = "engram/twin/slot/review";
/** The rule of a close a keyed write planned that no longer holds when its turn comes (card TW7). */
export const SLOT_STALE_ID = "engram/twin/slot/stale";
/** The provenance ref of a fact a keyed write makes when the caller names none. */
export const FACT_REF = "engram-twin-fact";

/** What a keyed write is asked to write. */
export const FactWrite = z
  .strictObject({
    fact: z.record(z.string(), z.unknown()).meta({
      description:
        "The profile fact {facet, key, value} (card TW6): the facet from the closed list, the key lower-case words, the value a text or a list of texts.",
    }),
    scope: Scope.optional().meta({
      description: "Where the fact lives; the writer's own person scope when omitted.",
    }),
    id: Id.optional().meta({
      description:
        "The new fact's id, a UUIDv7 the plane does not hold; a fresh one when omitted. A keyed write makes a new fact and never rewrites one.",
    }),
    confidence: z.number().min(0).max(1).optional(),
    ref: z
      .string()
      .min(1)
      .optional()
      .meta({
        description: `Where the fact came from (its provenance ref); ${FACT_REF} when omitted.`,
      }),
    valid_from: Timestamp.optional().meta({
      description: "When the fact starts to hold; the call's time when omitted.",
    }),
    valid_to: Timestamp.nullable().optional().meta({
      description: "When it stops holding; open when omitted.",
    }),
    replaces: z.array(Id).optional().meta({
      description:
        "Facts of the slot this one replaces: for a list-valued key, the ones to close (or, from anyone but the person, to propose closing); for a single-valued key every fact in the new fact's window is replaced anyway.",
    }),
    grants: z.array(Grant).optional().meta({
      description:
        "Grants the new fact carries from its first write, judged by the write gate as any write's; a closed fact's grants are never carried over.",
    }),
  })
  .meta({ description: "A keyed write of one profile fact (card TW7)." });
export type FactWrite = z.infer<typeof FactWrite>;

/** What a keyed write did. */
export const FactOutcome = z.enum([
  "superseded",
  "appended",
  "proposed",
  "held",
  "unchanged",
  "review",
  "denied",
]);
export type FactOutcome = z.infer<typeof FactOutcome>;

/** One close a keyed write made, or tried. */
export const FactClose = z
  .strictObject({
    /** The fact closed. */
    item_id: z.string(),
    /** Whether the new fact's lineage names it: false for a fact that ever held untrusted content. */
    linked: z.boolean(),
    /** The untrusted kind it held (model, compaction, external), or null. */
    held: ProvenanceKind.nullable(),
    /** The closed version as stored, as the writer is shown it; null when the close was refused. */
    item: MemoryItemShape.nullable(),
    event: MemoryEventShape,
    retention: z.array(MemoryEventShape),
  })
  .meta({
    description:
      "One close a keyed write made, or tried (card TW7): the fact, whether the new fact's lineage names it, the untrusted kind it held, and its write.",
  });
export type FactClose = z.infer<typeof FactClose>;

/** A keyed write's answer: the slot, the proposal it was taken as, the new fact's write and every close. */
export const FactWritten = z
  .strictObject({
    outcome: FactOutcome,
    slot: Slot,
    proposal: SlotProposal,
    /** The new fact as stored, as the writer is shown it; null when nothing was written. */
    item: MemoryItemShape.nullable(),
    /** The new fact's write event, or the one deny event of a keyed write that wrote nothing. */
    event: MemoryEventShape,
    retention: z.array(MemoryEventShape),
    closes: z.array(FactClose),
    /** The facts of the slot open at the new fact's start (or at the call, when nothing landed), after the call. */
    open: z.array(z.string()),
    /** The grants of each closed fact, which the new fact does not carry (ADR 0063 decision 11: no standing share). */
    grants_not_carried: z.array(z.strictObject({ item_id: z.string(), grants: z.array(Grant) })),
  })
  .meta({
    description:
      "What a keyed write did (card TW7): superseded (the person's own write closed the slot's facts), appended, proposed (a candidate that waits for the person), held (the gate held the new fact), unchanged (the slot holds the value: nothing written), review (card L6 would send a predecessor to review: nothing written) or denied; with the slot, the proposal, the new fact's write, every close and the slot's open facts after.",
  });
export type FactWritten = z.infer<typeof FactWritten>;

/** Why a keyed write's arguments cannot be written, before the log is touched. */
function checkRequest(
  actor: Actor,
  request: unknown,
): { req: FactWrite; fact: ProfileFact; scope: string } {
  const parsed = FactWrite.safeParse(request);
  if (!parsed.success)
    throw new InvalidCallError(
      `writeFact: invalid request: ${parsed.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; ")}`,
    );
  const req = parsed.data;
  const checked = checkProfileFact(req.fact);
  if (!checked.ok) throw new InvalidCallError(`writeFact: not a profile fact: ${checked.problem}`);
  const scope = req.scope ?? (actor.id.startsWith("person:") ? actor.id : undefined);
  if (scope === undefined || !Scope.safeParse(scope).success)
    throw new InvalidCallError(
      `writeFact: give the fact's scope: ${actor.id} is no person scope to default to`,
    );
  return { req, fact: checked.fact, scope };
}

/** The slot plan made in the new fact's write-queue slot. */
interface SlotPlan {
  proposal: SlotProposal;
  /** The closes to make once the new fact lands active, each with its predecessor as planned. */
  closes: { item: MemoryItem; held: MemoryItem["provenance"]["kind"] | null }[];
  status: "active" | "candidate";
  lineage: string[];
  /** The words the new fact's event reason ends with. */
  note: string;
}

const slotWords = (slot: Slot) =>
  `slot of ${slot.person} in ${slot.scope}, facet ${slot.facet}, ${slot.cardinality === "single" ? "single-valued" : "a list"}`;

/**
 * The keyed write of one profile fact by `actor` at `at` (see the module
 * comment): each step one write through the gate, the new fact first, then
 * each close. An invalid call (actor, time, request, a fact the record check
 * refuses, an id the actor can read already held by an item, a replacement
 * that is no fact of the slot in the new fact's window) is refused with
 * InvalidCallError before the log is touched.
 */
export async function writeFact(
  deps: PlaneDeps,
  actor: Actor,
  request: FactWrite,
  at: string,
): Promise<FactWritten> {
  checkCall(actor, at, "writeFact");
  const { req, fact, scope } = checkRequest(actor, request);
  const { db, policy } = deps;
  const start = req.valid_from ?? at;
  const end = req.valid_to ?? null;
  if (end !== null && compareTimestamps(end, start) <= 0)
    throw new InvalidCallError(
      `writeFact: valid_to ${end} is not after valid_from ${start}: the fact's window would cover no time`,
    );
  const slot: Slot = {
    person: actor.id,
    scope,
    facet: fact.facet,
    key: fact.key,
    cardinality: cardinalityOf(fact.facet, fact.key),
  };
  const supersedes = actor.source === "user";
  const id = req.id ?? deps.newId();
  const base = {
    id,
    class: "semantic",
    scope,
    owner: actor.id,
    content: fact,
    provenance: {
      kind: actor.source ?? "user",
      ref: req.ref ?? FACT_REF,
      hash: strictContentHash(fact as MemoryItem["content"]),
      actor: actor.id,
    },
    confidence: req.confidence ?? 0.9,
    valid_from: start,
    valid_to: end,
    ttl: null,
    grants: req.grants ?? [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
  const window = windowOf(base);

  let plan: SlotPlan | undefined;
  const written = await plannedWrite(deps, actor, at, () => {
    const access = viewAt(db, policy, at).at;
    const held = itemById(db, id);
    if (held !== undefined && readableAt(policy, actor, held, access))
      throw new InvalidCallError(
        `writeFact: item ${id} exists: a keyed write makes a new fact; give no id, or a new one`,
      );
    const facts = slotFacts(db, policy, actor, slot, access, id);
    const live = facts.filter((i) => overlaps(windowOf(i), window));
    const open = live.filter((i) => windowContains(windowOf(i), start));
    const named = (req.replaces ?? []).map((r) => {
      const found = live.find((i) => i.id === r);
      if (found === undefined)
        throw new InvalidCallError(
          `writeFact: ${r} is no fact of this slot in the new fact's window, so it cannot be replaced`,
        );
      return found;
    });
    const proposal = proposeFact(fact, live, {
      person: actor.id,
      supersedes,
      replaces: named,
      held: open,
    });
    plan = { proposal, closes: [], status: "active", lineage: [], note: "" };
    if (proposal.action === "abort")
      return {
        item_id: id,
        scope_to: scope,
        reason: `a keyed write (card TW7) in the ${slotWords(slot)}: ${proposal.reason}; to make a guess your own, confirm it (card TW8)`,
        policy_id: SLOT_UNCHANGED_ID,
      };
    if (proposal.action === "append") {
      plan.note = `a keyed write (card TW7) in the ${slotWords(slot)}: append: ${proposal.reason}`;
      return { actor, item: base, recordAs: (judged, note) => [judged, `${note}; ${plan?.note}`] };
    }
    const targets = live.filter((i) => proposal.replaces.some((r) => r.item_id === i.id));
    if (!supersedes) {
      // Named in its lineage, as card L6's path names a predecessor: what it
      // would replace stays readable, and its acceptance can be planned as a
      // supersession. A candidate of model content carries no grant anyway.
      plan.status = "candidate";
      plan.lineage = targets.map((i) => i.id);
      plan.note = `a keyed write (card TW7) in the ${slotWords(slot)}: a proposal (update) by ${actor.id} as source ${actor.source ?? "unattested"}: ${proposal.reason}; it closes nothing`;
      return {
        actor,
        item: { ...base, status: "candidate", lineage: plan.lineage } as MemoryItem,
        recordAs: (judged, note) => [judged, `${note}; ${plan?.note}`],
      };
    }
    // The person's own act: every target must be a clean close (card L6).
    const reviews: string[] = [];
    for (const target of targets) {
      const [p] = proposeSupersession(base, [target]);
      if (p?.action !== "close") reviews.push(`${target.id}: ${p?.reason ?? "no close proposed"}`);
    }
    if (reviews.length > 0)
      return {
        item_id: id,
        scope_to: scope,
        reason: `a keyed write (card TW7) in the ${slotWords(slot)} is refused and nothing is written: card L6 would send ${reviews.length === 1 ? "a predecessor" : "predecessors"} to review, and a keyed write never leaves two open facts in a single-valued slot: ${reviews.join("; ")}; settle the slot first (retire or close the fact named, or write with a later valid_from)`,
        policy_id: SLOT_REVIEW_ID,
      };
    plan.closes = targets.map((item) => ({ item, held: heldUntrusted(db, item.id) }));
    plan.lineage = plan.closes.filter((c) => c.held === null).map((c) => c.item.id);
    const words = plan.closes.map((c) =>
      c.held === null
        ? `${c.item.id} (named in its lineage)`
        : `${c.item.id} (not named in its lineage: it held ${c.held} content, and a lineage link would refuse every grant of this fact for good, engram/grant/held-untrusted)`,
    );
    plan.note = `a keyed write (card TW7) in the ${slotWords(slot)} by ${actor.id}, its own user-sourced act: it supersedes ${words.join(", ")}, each closed at ${start} by its own event`;
    return {
      actor,
      item: { ...base, lineage: plan.lineage } as MemoryItem,
      recordAs: (judged, note) => [judged, `${note}; ${plan?.note}`],
    };
  });
  const settled = plan as SlotPlan | undefined;
  if (settled === undefined)
    throw new Error("writeFact: the write was planned without a slot plan");

  const closes: FactClose[] = [];
  const carried: FactWritten["grants_not_carried"] = [];
  const landed = written.event.decision === "allow" ? written.item : null;
  if (landed !== null && landed.status === "active")
    for (const planned of settled.closes) {
      const outcome = await writeClose(deps, actor, at, slot, landed.id, planned);
      closes.push(outcome.close);
      if (outcome.close.event.decision === "allow" && planned.item.grants.length > 0)
        carried.push({ item_id: planned.item.id, grants: planned.item.grants });
    }

  const view = viewAt(db, policy, at);
  const shown = disclosedWrite(actor, written, view);
  const after = slotFacts(db, policy, actor, slot, view.at);
  const instant = landed === null ? view.at : start;
  return {
    outcome: outcomeOf(written, settled, supersedes),
    slot,
    proposal: settled.proposal,
    item: shown.item,
    event: shown.event,
    retention: shown.retention,
    closes: closes.map((c) => {
      const d = disclosedWrite(actor, c, view);
      return { ...c, item: d.item, event: d.event, retention: d.retention };
    }),
    open: after.filter((i) => windowContains(windowOf(i), instant)).map((i) => i.id),
    grants_not_carried: carried,
  };
}

function outcomeOf(written: WriteResult, plan: SlotPlan, supersedes: boolean): FactOutcome {
  if (written.event.decision !== "allow")
    return written.event.policy_id === SLOT_UNCHANGED_ID
      ? "unchanged"
      : written.event.policy_id === SLOT_REVIEW_ID
        ? "review"
        : "denied";
  if (plan.status === "candidate") return "proposed";
  if (written.item?.status !== "active") return "held";
  return supersedes && plan.closes.length > 0 ? "superseded" : "appended";
}

/**
 * One close of a keyed write, in its own write-queue slot: re-planned there,
 * so a predecessor changed since the plan (another version, retired) or no
 * longer closed by card L6 is refused as stale with one deny event, and
 * written through the gate otherwise, with the slot's words in its reason.
 */
async function writeClose(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  slot: Slot,
  nextId: string,
  planned: { item: MemoryItem; held: MemoryItem["provenance"]["kind"] | null },
): Promise<{ close: FactClose }> {
  const { db } = deps;
  const { item: was, held } = planned;
  let proposal: SupersessionProposal | undefined;
  const written = await plannedWrite(deps, actor, at, () => {
    const now = itemById(db, was.id);
    const next = itemById(db, nextId);
    proposal =
      now === undefined ||
      next === undefined ||
      now.version !== was.version ||
      now.status !== "active"
        ? undefined
        : proposeSupersession(next, [now]).find((p) => p.action === "close");
    if (proposal === undefined || now === undefined)
      return {
        item_id: was.id,
        scope_to: was.scope,
        reason: `a close planned by the keyed write (card TW7) of ${nextId} in the ${slotWords(slot)} no longer holds: ${was.id} changed since, or ${nextId} no longer supersedes it; nothing is written, and the slot may hold both until the person writes again`,
        policy_id: SLOT_STALE_ID,
      };
    const words =
      held === null
        ? `named in ${nextId}'s lineage`
        : `not named in ${nextId}'s lineage, since it held ${held} content and a lineage link would refuse every grant of ${nextId} for good (engram/grant/held-untrusted): the link is this reason`;
    return {
      actor,
      item: closedVersion(now, proposal),
      recordAs: (judged, note) => [
        judged,
        `${note}; closed at ${proposal?.valid_to} by ${nextId}, the keyed write (card TW7) of ${actor.id} in the ${slotWords(slot)}, ${words}`,
      ],
    };
  });
  return {
    close: {
      item_id: was.id,
      linked: held === null,
      held,
      item: written.event.decision === "allow" ? written.item : null,
      event: written.event,
      retention: written.retention,
    },
  };
}

/**
 * The proposal a waiting candidate fact stands as now, against the facts of
 * its slot a read returned (`returned`, open at the read's validity time),
 * as the twin profile shows it under "waiting for you": pure. Null for a
 * candidate that is no profile fact. What it would replace is what its
 * lineage names among them (a keyed proposal names them there), else, for a
 * single-valued key, every fact of the slot the read returned. A candidate
 * is never the person's own act until accepted, so an update always waits.
 */
export function waitingProposal(
  candidate: MemoryItem,
  returned: readonly MemoryItem[],
): SlotProposal | null {
  const slot = slotOf(candidate);
  const checked = checkProfileFact(candidate.content);
  if (slot === null || !checked.ok) return null;
  const open = returned
    .filter((i) => i.id !== candidate.id && i.status === "active")
    .filter((i) => {
      const s = slotOf(i);
      return s !== null && sameSlot(s, slot);
    })
    .sort(byStart);
  const named = open.filter((i) => candidate.lineage.includes(i.id));
  return proposeFact(checked.fact, open, {
    person: slot.person,
    supersedes: false,
    replaces: named,
  });
}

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
// - The slot's owner is the person the writer is or imports for: a person
//   actor, or the person's import actor `import:<person>` (card TW1). Any
//   other actor is refused.
// - The person's own act: the person, user-sourced. Its new fact lands
//   first; then each fact of the slot is ended: in a single-valued slot,
//   every fact in the new fact's window and every fact that is not the
//   person's own confirmed statement (a guess, an adopted record) whenever
//   it starts; in a list, each fact `replaces` names. The person's own facts
//   are closed by card L6's close (lint/supersession.ts proposeSupersession,
//   supersede.ts closedVersion) at the new fact's start; anything else that
//   started before is closed there too, and anything else that starts at or
//   after it is retired. Each is its own write, re-planned in its own slot
//   and refused as stale when the fact changed since. A predecessor that ever
//   held model, compaction or external content (plane/write.ts
//   heldUntrusted) is ended with no lineage link: card L6's lineage would
//   make the held-untrusted rule (engram/grant/held-untrusted) refuse every
//   grant of the person's correction for good. The correction records where
//   it came from instead: its provenance ref carries `#corrects=<ids>`
//   (correctsOf), which the profile entry and the export's reason show, and
//   both events' reasons name the link. Then the slot's pending proposals
//   are retired, the reason saying the person answered.
// - The cases card L6 sends to review among the person's own facts (one
//   that starts at or after the new fact, or outlasts a bounded one) refuse
//   the keyed write with one deny event under SLOT_REVIEW_ID that says why in
//   plain words and what to do. A new fact the gate holds as a candidate
//   ends nothing.
// - Two handles of one log (card E2.6): the plan reads the slot in the new
//   fact's write-queue slot, and the commit checks it again under the log's
//   lock (PlannedWrite.recheck); a slot another handle changed since makes
//   the write stale, refused under SLOT_STALE_ID after its store write is put
//   back, and planned again, at most SLOT_ATTEMPTS times. So after any
//   sequence of keyed writes, on one handle or two, a single-valued slot has
//   at most one open window at any time (test/property/slots.test.ts).
// - Anyone else's write (the person's agent, model-sourced; a delegate key,
//   recorded as model by card TW38; the import actor; a tool) never
//   supersedes and may not start in the future. It is a proposal in the
//   format ported from Memobase: `append` lands as the gate decides (the
//   twin's guess, under the twin profile), `update` (a single-valued slot
//   already holding a fact in its window, or a named replacement) is written
//   as a candidate that waits for the person and names in its lineage the
//   facts it would replace, so a reader never gets two values for one slot.
//   Such a candidate cannot be accepted into its slot by the owner's
//   acceptance (slotAcceptRefusal, plane/promote.ts): the person writes the
//   new value themselves. A co-holder writes in its own slot.
// - Identical content is no new statement (card TW61): a value the slot
//   already holds open at the new fact's start writes nothing and appends no
//   event; the answer is a success, `unchanged`, naming the fact (Memobase's
//   ABORT, Distilly's "confirms: ignore"). For the person, a value that
//   differs from a guess's only by case, spacing or punctuation is the
//   guess restated, not a correction: unchanged too, and the message says
//   that confirming a guess as it stands is the person's confirm act (card
//   TW8, plane/confirm.ts), which calls this keyed write for a profile fact
//   with the guess left out of its slot (SlotConfirm) and retires it after.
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
import { parseItem, SEALED_PREFIX } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { storedField } from "../db/stored-json.ts";
import { itemById } from "../items.ts";
import { overlaps, windowContains, windowOf } from "../lint/intervals.ts";
import { proposeSupersession, type SupersessionProposal } from "../lint/supersession.ts";
import { viewAt } from "../plane/findings.ts";
import { classOf, itemOrigins } from "../plane/origins.ts";
import { measuredStyle, voiceLocked } from "../plane/voice-lock-table.ts";
import {
  heldUntrusted,
  type PlannedRefusal,
  type PlannedWrite,
  plannedWrite,
  type Recheck,
  type RecordAs,
  WRITE_CONFLICT_ID,
} from "../plane/write.ts";
import type { PlaneDeps, WriteResult } from "../plane.ts";
import { evaluateRead, readableAt } from "../policy/evaluate.ts";
import { leastTrusted, NEXT_STEP_MARK } from "../policy/promotion.ts";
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
import { storable } from "../text.ts";
import { compareTimestamps } from "../time.ts";
import { disclosedWrite } from "../visible.ts";
import { checkProfileFact, Facet, type ProfileFact, ProfileFactRecord } from "./facets.ts";
import {
  parseVoiceLines,
  problemsText,
  VOICE_FACET,
  VOICE_INVALID_ID,
  VOICE_KEY,
  VOICE_LOCKED_ID,
  VOICE_PATH_MARK,
} from "./voice.ts";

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

/** Two slots are one when person, scope, facet and key are (card TW46's helpers use it too). */
export const sameSlot = (a: Slot, b: Slot) =>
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
 * Whether an item's stored body may hold a profile fact of a facet and a key
 * (two parameters, each a JSON text): the fields as the body holds them, or
 * sealed content, whose fields no statement can read. A caller judges each
 * again (slotOf). Read by storedField (card GV72): a path taken of the body
 * itself fails the statement for any text in it no database takes.
 */
const maybeFact = (db: Pick<Db, "dialect">): string =>
  `((${storedField(db, "body", "content", "facet")} = ? AND ${storedField(db, "body", "content", "key")} = ?) OR ${db.dialect === "postgres" ? "strpos" : "instr"}(body, '"content":"${SEALED_PREFIX}') > 0)`;

/**
 * The items of `slot` in `status`, in id order: its person's own in its scope,
 * by the scope index (card GV59d2; before, a read of every projected item).
 */
function slotItems(db: Db, slot: Slot, status: "active" | "candidate"): MemoryItem[] {
  // A slot no column can name holds nothing (card GV72).
  if (!storable(slot.scope) || !storable(slot.person)) return [];

  return db
    .prepare(
      `SELECT body FROM items WHERE scope = ? AND class = 'semantic' AND status = ? AND owner = ? AND ${maybeFact(db)} ORDER BY id`,
    )
    .all(slot.scope, status, slot.person, JSON.stringify(slot.facet), JSON.stringify(slot.key))
    .map((r) => parseItem(db, r.body))
    .filter((i) => {
      const s = slotOf(i);
      return s !== null && sameSlot(s, slot);
    });
}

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
  return slotItems(db, slot, "active")
    .filter((i) => {
      if (i.id === except) return false;
      // Judged at its own start, so its window never keeps it out unless it covers no time.
      return (
        readableAt(policy, actor, i, at) &&
        evaluateRead(policy, actor, i, at, i.valid_from).admitted
      );
    })
    .sort(byStart);
}

/** The rule of a keyed write refused because card L6 would send one of the person's own facts to review (card TW7). */
export const SLOT_REVIEW_ID = "engram/twin/slot/review";
/**
 * The rule of a keyed write whose slot changed before it committed (another
 * handle of the log wrote it), and of an end or a retirement a keyed write
 * planned that no longer holds when its turn comes (card TW7).
 */
export const SLOT_STALE_ID = "engram/twin/slot/stale";
/** The rule of an owner's acceptance refused: the candidate would put a second value in an occupied slot (card TW7). */
export const SLOT_ACCEPT_ID = "engram/twin/slot/accept-update";
/** How many times a keyed write is planned when its slot keeps changing under it on another handle. */
export const SLOT_ATTEMPTS = 3;
/** The provenance ref of a fact a keyed write makes when the caller names none. */
export const FACT_REF = "engram-twin-fact";
/** What a correction's provenance ref ends with: the ids of the guesses it corrected. */
export const CORRECTS_MARK = "#corrects=";

/** The ids a fact's provenance ref says it corrected (CORRECTS_MARK), in order; none when it says nothing. */
export function correctsOf(ref: string): string[] {
  const at = ref.indexOf(CORRECTS_MARK);
  if (at < 0) return [];
  const rest = ref.slice(at + CORRECTS_MARK.length);
  const end = rest.indexOf("#");
  return (end < 0 ? rest : rest.slice(0, end)).split(",").filter((id) => Id.safeParse(id).success);
}

/** The clause an export's reason ends with for a correction (portable.ts), empty for anything else. */
export function correctedClause(ref: string): string {
  const ids = correctsOf(ref);
  return ids.length === 0 ? "" : `; corrected from the twin's guess ${ids.join(", ")}`;
}

/**
 * A value as a guess's restatement is judged (card TW7's review fix pass,
 * finding 5): lower case, every run of punctuation, symbols or spacing one
 * space, trimmed. Two values equal under it say the same words.
 */
export function looseText(v: ProfileFact["value"]): string {
  const norm = (t: string) =>
    t
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\p{P}\p{S}\s]+/gu, " ")
      .trim();
  return typeof v === "string" ? norm(v) : v.map(norm).join("\n");
}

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
      description:
        "When the fact starts to hold; the call's time when omitted. Only the person's own user-sourced write may give a time after the call's.",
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
  "stale",
  "denied",
]);
export type FactOutcome = z.infer<typeof FactOutcome>;

/** One end a keyed write made or tried: a fact closed or retired, or a pending proposal answered. */
export const FactClose = z
  .strictObject({
    /** The item ended. */
    item_id: z.string(),
    /** Closed (its valid_to set to the new fact's start) or retired (its status). */
    how: z.enum(["closed", "retired"]),
    /** Whether the new fact's lineage names it: false for a fact that ever held untrusted content, and for a proposal. */
    linked: z.boolean(),
    /** The untrusted kind it held (model, compaction, external), or null. */
    held: ProvenanceKind.nullable(),
    /** The ended version as stored, as the writer is shown it; null when the end was refused. */
    item: MemoryItemShape.nullable(),
    event: MemoryEventShape,
    retention: z.array(MemoryEventShape),
  })
  .meta({
    description:
      "One end a keyed write made, or tried (card TW7): the item, closed or retired, whether the new fact's lineage names it, the untrusted kind it held, and its write.",
  });
export type FactClose = z.infer<typeof FactClose>;

/** A keyed write's answer: the slot, the proposal it was taken as, the new fact's write and every end. */
export const FactWritten = z
  .strictObject({
    outcome: FactOutcome,
    /** What happened, in a plain line. */
    message: z.string(),
    slot: Slot,
    proposal: SlotProposal,
    /** The new fact as stored, as the writer is shown it; null when nothing was written. */
    item: MemoryItemShape.nullable(),
    /**
     * The new fact's write event, or the one deny event of a keyed write that
     * wrote nothing; null when the value was unchanged, which appends no event.
     */
    event: MemoryEventShape.nullable(),
    retention: z.array(MemoryEventShape),
    /** The slot's facts the person's write closed or retired. */
    closes: z.array(FactClose),
    /** The slot's pending proposals the person's write answered: each retired. */
    answered: z.array(FactClose),
    /** The facts of the slot open at the new fact's start (or at the call, when nothing landed), after the call. */
    open: z.array(z.string()),
    /** The grants of each closed fact, which the new fact does not carry (ADR 0063 decision 11: no standing share). */
    grants_not_carried: z.array(z.strictObject({ item_id: z.string(), grants: z.array(Grant) })),
  })
  .meta({
    description:
      "What a keyed write did (card TW7): superseded (the person's own write ended the slot's other facts), appended, proposed (a candidate that waits for the person), held (the gate held the new fact), unchanged (the slot holds the value: nothing written, no event, a success), review (one of the person's own facts is in the way: nothing written), stale (the slot kept changing on another handle) or denied; with a plain message, the slot, the proposal, the new fact's write, every end, the pending proposals answered and the slot's open facts after.",
  });
export type FactWritten = z.infer<typeof FactWritten>;

/**
 * A confirmation's keyed write (card TW8, plane/confirm.ts): the person
 * states a guess of the slot as their own. The guess is left out of the
 * slot's facts and pending proposals (the confirmation retires it after,
 * with its own words), the restatement rule does not apply (stating the
 * guess as it stands is the point), and the confirmation's own refusal,
 * recheck and words ride on the new fact's write.
 */
export interface SlotConfirm {
  /** The guess's id. */
  proposal: string;
  /** The confirmation's refusal, decided in the new fact's queue slot, or null. */
  refuse: () => PlannedRefusal | null;
  /** Whether the guess changed since the call, checked again at the commit. */
  recheck: Recheck;
  /** The words the new fact's event reason ends with. */
  note: string;
}

/**
 * How the voice path (card TW19, plane/voice.ts writeVoice) hands a keyed
 * write of the voice slot what only it checked: that each exemplar is a
 * span of the sample it cites. Any other keyed write of the slot (twin_fact,
 * memory_write with a facet, a confirmation) is checked by the voice's
 * stored check alone, so a learner's exemplar there is refused as uncited.
 */
export interface VoiceWriteContext {
  spansChecked: boolean;
}

/**
 * The voice slot's own rules (card TW19, ADR 0070 decision 3), decided in the
 * new fact's queue slot: the value passes the voice's stored check
 * (parseVoiceLines), the slot is the person's own person scope, a learner's
 * exemplars came through the voice path, and a learner's proposal is
 * refused while the person's voice is locked. Null when it may go on.
 */
function voiceRefusal(
  db: Db,
  id: string,
  slot: Slot,
  fact: ProfileFact,
  learner: boolean,
  voice: VoiceWriteContext | undefined,
): PlannedRefusal | null {
  const refuse = (policy_id: string, why: string): PlannedRefusal => ({
    item_id: id,
    scope_to: slot.scope,
    reason: `a voice (card TW19) for ${slot.person} is refused and nothing is written: ${why}`,
    policy_id,
  });
  if (slot.scope !== slot.person)
    return refuse(
      VOICE_INVALID_ID,
      `a voice lives in its owner's own person scope, ${slot.person}`,
    );
  const checked = parseVoiceLines(fact.value);
  if (!checked.ok) return refuse(VOICE_INVALID_ID, problemsText(checked.problems));
  // Card TW19's review, finding 2: a learner's voice comes through the voice
  // path or not at all, whatever it holds.
  if (learner && voice?.spansChecked !== true)
    return refuse(
      VOICE_INVALID_ID,
      "a learner's voice comes through the voice path (POST /twin/voice/write, twin_voice_learn), which matches each exemplar to the sample it cites and measures the style itself",
    );
  if (learner && voiceLocked(db, slot.person))
    return refuse(
      VOICE_LOCKED_ID,
      `${slot.person} locked their voice, so no learner's proposal replaces it; ${slot.person}'s own write still does, and an unlock lets the learner propose again`,
    );
  return null;
}

/** The person a keyed write's actor writes for: itself, or whom its import actor imports for; null for anyone else. */
export function slotPerson(actorId: string): string | null {
  if (actorId.startsWith("person:")) return actorId;
  if (actorId.startsWith("import:person:")) return actorId.slice("import:".length);
  return null;
}

/** Why a keyed write's arguments cannot be written, before the log is touched. */
function checkRequest(
  actor: Actor,
  request: unknown,
): { req: FactWrite; fact: ProfileFact; scope: string; person: string } {
  const parsed = FactWrite.safeParse(request);
  if (!parsed.success)
    throw new InvalidCallError(
      `writeFact: invalid request: ${parsed.error.issues.map((i) => `${i.path.join(".") || "request"}: ${i.message}`).join("; ")}`,
    );
  const req = parsed.data;
  const checked = checkProfileFact(req.fact);
  if (!checked.ok) throw new InvalidCallError(`writeFact: not a profile fact: ${checked.problem}`);
  const person = slotPerson(actor.id);
  if (person === null || !Scope.safeParse(person).success)
    throw new InvalidCallError(
      `writeFact: ${actor.id} is no person and no person's import actor: a profile fact is a person's, written by the person or by import:<person>`,
    );
  return { req, fact: checked.fact, scope: req.scope ?? person, person };
}

/** One end the plan makes once the new fact lands active. */
interface PlannedEnd {
  item: MemoryItem;
  how: "closed" | "retired";
  /** The untrusted kind it held, or null. */
  held: MemoryItem["provenance"]["kind"] | null;
  /** Whether it is the person's own confirmed statement (card L6's close, with its review cases). */
  confirmed: boolean;
}

/** The slot plan made in the new fact's write-queue slot. */
interface SlotPlan {
  proposal: SlotProposal;
  ends: PlannedEnd[];
  status: "active" | "candidate";
  lineage: string[];
  /** The words the new fact's event reason ends with. */
  note: string;
}

/** Thrown inside a plan when the slot holds the value already: nothing is written and no event appended. */
class Unchanged {
  readonly proposal: SlotProposal;
  readonly message: string;
  constructor(proposal: SlotProposal, message: string) {
    this.proposal = proposal;
    this.message = message;
  }
}

const slotWords = (slot: Slot) =>
  `slot of ${slot.person} in ${slot.scope}, facet ${slot.facet}, ${slot.cardinality === "single" ? "single-valued" : "a list"}`;

/** Whether `item`'s current content is its owner's own confirmed statement, read from the log (plane/origins.ts). */
function confirmedBy(db: Db, item: MemoryItem): boolean {
  const c = classOf(item.provenance.kind, itemOrigins(db, [item])[item.id]);
  return c === "provided" || c === "observed";
}

/** What a slot's facts are, as a commit compares them with its plan: ids, versions, windows. */
const slotKey = (facts: readonly MemoryItem[]) =>
  facts.map((i) => `${i.id}@${i.version}:${i.valid_to ?? "open"}`).join(",");

/**
 * Why one of the person's own facts stops the keyed write, in plain words
 * with what to do (card TW7's review fix pass, finding 7).
 */
function reviewWords(
  target: MemoryItem,
  next: MemoryItem,
  p: SupersessionProposal | undefined,
): string {
  const t = target.id;
  const order = compareTimestamps(target.valid_from, next.valid_from);
  if (order === 0)
    return `your fact ${t} starts at the same instant, ${target.valid_from}, so the plane cannot tell which is newer: write again a moment later, or give a valid_from after ${target.valid_from}`;
  if (order > 0)
    return `your fact ${t} starts at ${target.valid_from}, after this fact's ${next.valid_from}: a keyed write never ends a fact that started after it, so a backdated value cannot go behind a later one; give a valid_from after ${target.valid_from}, or none (from now)`;
  if (
    next.valid_to !== null &&
    (target.valid_to === null || compareTimestamps(target.valid_to, next.valid_to) > 0)
  )
    return `your fact ${t} holds past this fact's end, ${next.valid_to}: closing it at ${next.valid_from} would end it for good though this value stops; write this value with no valid_to, or end ${t} yourself`;
  return `${t}: ${p?.reason ?? "no close proposed"}`;
}

/**
 * The keyed write of one profile fact by `actor` at `at` (see the module
 * comment): each step one write through the gate, the new fact first, then
 * each end, then each pending proposal answered. An invalid call (actor,
 * time, request, a fact the record check refuses, an actor that is no person
 * and no person's import actor, a future start from anyone but the person's
 * own act, an id the actor can read already held by an item, a replacement
 * that is no fact of the slot in the new fact's window) is refused with
 * InvalidCallError before the log is touched.
 */
export async function writeFact(
  deps: PlaneDeps,
  actor: Actor,
  request: FactWrite,
  at: string,
  confirming?: SlotConfirm,
  voice?: VoiceWriteContext,
): Promise<FactWritten> {
  checkCall(actor, at, "writeFact");
  const checkedRequest = checkRequest(actor, request);
  const { req, scope, person } = checkedRequest;
  let fact = checkedRequest.fact;
  const { db, policy } = deps;
  // Card TW19: the voice slot is the voice path, checked here whoever writes it.
  const voiceSlot = fact.facet === VOICE_FACET && fact.key === VOICE_KEY;
  // Card TW19's review, finding 2: a style the plane did not measure is
  // dropped (the person's own keyed write; a learner's is refused above).
  let styleNote = "";
  if (voiceSlot && voice?.spansChecked !== true && Array.isArray(fact.value)) {
    const isStyle = (l: string) => l.startsWith("style: ") || l.startsWith("style.bound: ");
    const style = fact.value.filter(isStyle);
    if (style.length > 0 && !measuredStyle(db, person, style)) {
      fact = { ...fact, value: fact.value.filter((l) => !isStyle(l)) };
      styleNote =
        "; its style lines were dropped: a voice's style is measured by the plane on samples, through the voice path";
    }
  }
  const start = req.valid_from ?? at;
  const end = req.valid_to ?? null;
  if (end !== null && compareTimestamps(end, start) <= 0)
    throw new InvalidCallError(
      `writeFact: valid_to ${end} is not after valid_from ${start}: the fact's window would cover no time`,
    );
  const supersedes = actor.source === "user" && actor.id === person;
  // Card TW7's review fix pass, finding 3: only the person dates a value
  // ahead, so no one else plants a fact the person's own write cannot pass.
  if (!supersedes && compareTimestamps(start, at) > 0)
    throw new InvalidCallError(
      `writeFact: valid_from ${start} is after the call's time ${at}: only ${person}'s own user-sourced write may date a fact ahead`,
    );
  const slot: Slot = {
    person,
    scope,
    facet: fact.facet,
    key: fact.key,
    cardinality: cardinalityOf(fact.facet, fact.key),
  };
  const id = req.id ?? deps.newId();
  const base = {
    id,
    class: "semantic",
    scope,
    owner: person,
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
  let planned: SlotPlan | undefined;

  /** The plan, in the new fact's queue slot; throws Unchanged when the slot holds the value. */
  const planSlot = (attempt: number): PlannedWrite | PlannedRefusal => {
    // Card TW8: a confirmation's own rules, decided in this queue slot.
    const refused = confirming?.refuse() ?? null;
    if (refused !== null) return refused;
    const voiceRefused = voiceSlot ? voiceRefusal(db, id, slot, fact, !supersedes, voice) : null;
    if (voiceRefused !== null) return voiceRefused;
    const access = viewAt(db, policy, at).at;
    const held = itemById(db, id);
    if (held !== undefined && readableAt(policy, actor, held, access))
      throw new InvalidCallError(
        `writeFact: item ${id} exists: a keyed write makes a new fact; give no id, or a new one`,
      );
    // A confirmation's guess is no fact of the slot here: it is retired after.
    const ofSlot = (at2: string) =>
      slotFacts(db, policy, actor, slot, at2, id).filter((i) => i.id !== confirming?.proposal);
    const facts = ofSlot(access);
    // Finding 1: what the plan read of the slot, checked again under the
    // log's lock when the new fact commits.
    const recheck = (): { stale: string; policy_id: string } | null =>
      confirming?.recheck() ??
      (voiceSlot && !supersedes && voiceLocked(db, person)
        ? {
            stale: `${person} locked their voice after the plan, so no learner's proposal replaces it (card TW19)`,
            policy_id: VOICE_LOCKED_ID,
          }
        : null) ??
      (slotKey(ofSlot(viewAt(db, policy, at).at)) === slotKey(facts)
        ? null
        : {
            stale: `the ${slotWords(slot)} changed on another handle of this log after the plan (attempt ${attempt} of ${SLOT_ATTEMPTS})${attempt < SLOT_ATTEMPTS ? ", so it is planned again" : ", so it is refused: write it again"}`,
            policy_id: SLOT_STALE_ID,
          });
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
    const proposal = proposeFact(fact, live, { person, supersedes, replaces: named, held: open });
    const confirmed = new Map(facts.map((i) => [i.id, confirmedBy(db, i)]));
    if (proposal.action === "abort") {
      const holder = proposal.same_as?.item_id ?? "";
      throw new Unchanged(
        proposal,
        confirmed.get(holder) === true
          ? `unchanged: ${supersedes ? "your" : `${person}'s`} fact ${holder} already holds this value; nothing was written`
          : supersedes
            ? confirming !== undefined
              ? `unchanged: ${holder}, another of the twin's guesses, already holds this value; confirm that one, or retire one of them; nothing was written`
              : `unchanged: ${holder} already holds this value, and it is the twin's guess, not your statement; confirming a guess as it stands is the person's confirm act (card TW8); nothing was written`
            : `unchanged: ${holder} already holds this value in the ${slotWords(slot)}; nothing was written`,
      );
    }
    // Finding 5: the person's value that differs from a guess's only by case,
    // spacing or punctuation restates the guess; it is no correction.
    if (supersedes && confirming === undefined) {
      const guess = open.find((i) => {
        const c = checkProfileFact(i.content);
        return (
          confirmed.get(i.id) !== true && c.ok && looseText(c.fact.value) === looseText(fact.value)
        );
      });
      if (guess !== undefined)
        throw new Unchanged(
          {
            ...proposal,
            action: "abort",
            replaces: [],
            same_as: factRef(guess),
            reason: `${guess.id} holds the same words but for case, spacing or punctuation`,
            line: mergeActionLine("abort", fact.value),
          },
          `unchanged: ${guess.id} is the twin's guess, and this is the same words but for case, spacing or punctuation, so it is not a correction and is not relabelled as yours; confirming a guess as it stands is the person's confirm act (card TW8); to correct it, write different words; nothing was written`,
        );
    }
    const plan: SlotPlan = { proposal, ends: [], status: "active", lineage: [], note: "" };
    planned = plan;
    const recordAs: RecordAs = (judged, note) => [
      judged,
      `${note}; ${plan.note}${confirming === undefined ? "" : `; ${confirming.note}`}${voiceSlot && voice?.spansChecked === true ? `; ${VOICE_PATH_MARK}` : ""}${styleNote}`,
    ];
    if (!supersedes) {
      if (proposal.action === "append") {
        plan.note = `a keyed write (card TW7) in the ${slotWords(slot)}: append: ${proposal.reason}`;
        // Card TW19: a learner's voice is a guess the person confirms or
        // replaces, never one that stands in their voice slot unasked.
        if (voiceSlot) {
          plan.status = "candidate";
          plan.note += `; a learner's voice (card TW19), held as a candidate until ${person} confirms it or writes their own`;
          return {
            actor,
            item: { ...base, status: "candidate" } as MemoryItem,
            recordAs,
            recheck,
          };
        }
        return { actor, item: base, recordAs, recheck };
      }
      // Named in its lineage, as card L6's path names a predecessor: what it
      // would replace stays readable. It cannot be accepted into the slot
      // (slotAcceptRefusal); the person writes the new value, or confirms
      // the guess (card TW8; their agent may on a plan, card TW62).
      plan.status = "candidate";
      // Only a predecessor that never held untrusted content: a proposal of
      // trusted content (an import's) must stay grantable once the person writes it.
      plan.lineage = proposal.replaces
        .map((r) => r.item_id)
        .filter((r) => heldUntrusted(db, r) === null);
      plan.note = `a keyed write (card TW7) in the ${slotWords(slot)}: a proposal (update) by ${actor.id} as source ${actor.source ?? "unattested"}: ${proposal.reason}; it ends nothing, and it cannot be accepted into the slot: ${person} writes the new value, or confirms this guess as theirs (card TW8; their agent may, on a plan, card TW62)`;
      return {
        actor,
        item: { ...base, status: "candidate", lineage: plan.lineage } as MemoryItem,
        recordAs,
        recheck,
      };
    }
    // The person's own act. What ends: a single-valued slot's facts in the new
    // window and (finding 3) its facts that are not the person's own
    // confirmed statement whenever they start; a list's facts named.
    const targets =
      slot.cardinality === "single"
        ? facts.filter(
            (i) =>
              overlaps(windowOf(i), window) ||
              (confirmed.get(i.id) !== true && compareTimestamps(i.valid_from, start) >= 0),
          )
        : named;
    const reviews: string[] = [];
    for (const target of targets) {
      const own = confirmed.get(target.id) === true;
      if (!own) {
        plan.ends.push({
          item: target,
          how: compareTimestamps(target.valid_from, start) < 0 ? "closed" : "retired",
          held: heldUntrusted(db, target.id),
          confirmed: false,
        });
        continue;
      }
      const [p] = proposeSupersession(base, [target]);
      if (p?.action !== "close") reviews.push(reviewWords(target, base, p));
      else
        plan.ends.push({
          item: target,
          how: "closed",
          held: heldUntrusted(db, target.id),
          confirmed: true,
        });
    }
    if (reviews.length > 0)
      return {
        item_id: id,
        scope_to: scope,
        reason: `a keyed write (card TW7) in the ${slotWords(slot)} is refused and nothing is written, since a keyed write never leaves two of your facts open in a single-valued slot: ${reviews.join("; ")}`,
        policy_id: SLOT_REVIEW_ID,
      };
    const ended = plan.ends.map((e) => e.item.id);
    if (plan.ends.length > 0)
      plan.proposal = {
        ...proposal,
        action: "update",
        replaces: plan.ends
          .map((e) => e.item)
          .sort(byStart)
          .map(factRef),
        same_as: null,
        reason: `${person}'s own user-sourced write supersedes ${ended.join(", ")}`,
        line: mergeActionLine("update", fact.value),
      };
    plan.lineage = plan.ends
      .filter((e) => e.held === null && e.how === "closed")
      .map((e) => e.item.id);
    const corrected = plan.ends.filter((e) => e.held !== null).map((e) => e.item.id);
    const words = plan.ends.map((e) =>
      e.held === null
        ? `${e.item.id} (${e.how}${e.how === "closed" ? ", named in its lineage" : ""})`
        : `${e.item.id} (${e.how}; not named in its lineage: it held ${e.held} content, and a lineage link would refuse every grant of this fact for good, engram/grant/held-untrusted)`,
    );
    plan.note =
      plan.ends.length === 0
        ? `a keyed write (card TW7) in the ${slotWords(slot)}: append: ${proposal.reason}`
        : `a keyed write (card TW7) in the ${slotWords(slot)} by ${actor.id}, its own user-sourced act: it supersedes ${words.join(", ")}, each by its own event${corrected.length === 0 ? "" : `; it corrects the twin's guess ${corrected.join(", ")}, recorded in its provenance ref`}`;
    const ref =
      corrected.length === 0
        ? base.provenance.ref
        : `${base.provenance.ref}${CORRECTS_MARK}${corrected.join(",")}`;
    return {
      actor,
      item: {
        ...base,
        lineage: plan.lineage,
        provenance: { ...base.provenance, ref },
      } as MemoryItem,
      recordAs,
      recheck,
    };
  };

  let written: WriteResult | undefined;
  for (let attempt = 1; attempt <= SLOT_ATTEMPTS; attempt++) {
    planned = undefined;
    try {
      written = await plannedWrite(deps, actor, at, () => planSlot(attempt));
    } catch (e) {
      if (!(e instanceof Unchanged)) throw e;
      const view = viewAt(db, policy, at);
      return {
        outcome: "unchanged",
        message: e.message,
        slot,
        proposal: e.proposal,
        item: null,
        event: null,
        retention: [],
        closes: [],
        answered: [],
        open: slotFacts(db, policy, actor, slot, view.at)
          .filter((i) => windowContains(windowOf(i), start))
          .map((i) => i.id),
        grants_not_carried: [],
      };
    }
    if (written.event.decision !== "deny" || written.event.policy_id !== SLOT_STALE_ID) break;
  }
  const result = written as WriteResult;
  const plan = planned as SlotPlan | undefined;
  const closes: FactClose[] = [];
  const answered: FactClose[] = [];
  const carried: FactWritten["grants_not_carried"] = [];
  const landed = result.event.decision === "allow" ? result.item : null;
  if (plan !== undefined && landed !== null && landed.status === "active" && supersedes) {
    for (const e of plan.ends) {
      const c = await writeEnd(deps, actor, at, slot, landed.id, e);
      if (c === null) continue;
      closes.push(c);
      if (c.event.decision === "allow" && e.item.grants.length > 0)
        carried.push({ item_id: e.item.id, grants: e.item.grants });
    }
    for (const p of pendingProposals(db, slot, landed, plan.ends, confirming?.proposal))
      answered.push(await writeAnswered(deps, actor, at, slot, landed.id, p));
  }

  const view = viewAt(db, policy, at);
  const shown = disclosedWrite(actor, result, view);
  const show = (c: FactClose): FactClose => {
    const d = disclosedWrite(actor, c, view);
    return { ...c, item: d.item, event: d.event, retention: d.retention };
  };
  const allowedCloses = closes.filter((c) => c.event.decision === "allow").length;
  const outcome: FactOutcome =
    result.event.decision !== "allow"
      ? result.event.policy_id === SLOT_REVIEW_ID
        ? "review"
        : result.event.policy_id === SLOT_STALE_ID
          ? "stale"
          : "denied"
      : outcomeOf({
          landed: landed?.status === "active" ? "active" : "candidate",
          proposed: plan?.status === "candidate",
          allowedCloses,
        });
  return {
    outcome,
    message: messageOf(outcome, result, closes.length, allowedCloses, answered.length, slot, plan),
    slot,
    proposal: plan?.proposal ?? proposeFact(fact, [], { person, supersedes }),
    item: shown.item,
    event: shown.event,
    retention: shown.retention,
    closes: closes.map(show),
    answered: answered.map(show),
    open: slotFacts(db, policy, actor, slot, view.at)
      .filter((i) => windowContains(windowOf(i), landed === null ? view.at : start))
      .map((i) => i.id),
    grants_not_carried: carried,
  };
}

/** A keyed write's outcome once its new fact landed, pure: superseded only when an end was allowed. */
export function outcomeOf(o: {
  landed: "active" | "candidate";
  proposed: boolean;
  allowedCloses: number;
}): FactOutcome {
  if (o.proposed) return "proposed";
  if (o.landed !== "active") return "held";
  return o.allowedCloses > 0 ? "superseded" : "appended";
}

/** A keyed write's message, in a plain line. */
function messageOf(
  outcome: FactOutcome,
  w: WriteResult,
  tried: number,
  allowed: number,
  answered: number,
  slot: Slot,
  plan: SlotPlan | undefined,
): string {
  const id = w.item?.id ?? w.event.item_id;
  const answers =
    answered === 0
      ? ""
      : `, ${answered} pending proposal${answered === 1 ? "" : "s"} answered and retired`;
  switch (outcome) {
    case "superseded":
      return `superseded: ${id} now holds the slot; ${allowed} of ${tried} earlier fact${tried === 1 ? "" : "s"} ended${answers}`;
    case "appended":
      return tried > allowed
        ? `appended: ${id} was written, but ${tried - allowed} of ${tried} ends were refused, so the slot may hold more than one value until you write it again`
        : `appended: ${id} was written${answers}`;
    case "proposed":
      return `proposed: ${id} waits for ${slot.person} as a candidate that would replace ${plan?.proposal.replaces.map((r) => r.item_id).join(", ") ?? "the slot's fact"}; it cannot be accepted into the slot as it stands: ${slot.person} writes the new value, or confirms this guess as theirs (their agent may, on a plan, card TW62), which ends the old one and answers this proposal`;
    case "held":
      return `held: the gate held ${id} as a candidate (${w.event.policy_id}); nothing was ended`;
    default:
      return `${outcome}: nothing was written (${w.event.policy_id}): ${w.event.reason}`;
  }
}

/** Whether a write was refused because another handle changed its item meanwhile. */
const conflicted = (w: WriteResult): boolean =>
  w.event.decision === "deny" && w.event.policy_id === WRITE_CONFLICT_ID;

/** Thrown inside an end's plan when the item is ended already: nothing is written. */
const ALREADY_ENDED = Symbol("already ended");

/** Keeps the ended item's provenance (kind and actor): ending a fact or a proposal changes no content. */
const keptAs =
  (was: MemoryItem, words: string): RecordAs =>
  (judged) => {
    const kind = leastTrusted([was.provenance.kind, judged.provenance.kind]);
    return [
      {
        ...judged,
        provenance: { ...judged.provenance, kind, actor: was.provenance.actor },
      } as MemoryItem,
      `provenance kept as item ${was.id} holds it (kind ${kind}, actor ${was.provenance.actor}): ending it changes no content; ${words}`,
    ];
  };

/**
 * One end of a keyed write, in its own write-queue slot: re-planned there on
 * the item as it stands, so one no longer active, or no longer closed by the
 * new fact, is refused as stale with one deny event, and written through the
 * gate otherwise, with the slot's words in its reason. The person's own fact
 * is closed by card L6's close; anything else is closed at the new fact's
 * start when it started before, and retired otherwise.
 *
 * An end refused because another handle changed the item while the store wrote
 * it (WRITE_CONFLICT_ID) is planned again on the item as it then stands, at
 * most SLOT_ATTEMPTS times (card GV21's review: two handles ending one fact at
 * once left it closed at the later of their two starts, so two facts were open
 * between them). The last refusal stands, as the slot's own does.
 */
async function writeEnd(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  slot: Slot,
  nextId: string,
  end: PlannedEnd,
): Promise<FactClose | null> {
  const { db } = deps;
  const { item: was, held } = end;
  const attempt = (): Promise<WriteResult> =>
    plannedWrite(deps, actor, at, () => {
      const now = itemById(db, was.id);
      const next = itemById(db, nextId);
      // Already ended before the new fact starts (another handle's keyed write
      // closed it earlier, or retired it): nothing to write and no event.
      if (
        now !== undefined &&
        next !== undefined &&
        (now.status === "retired" ||
          (now.valid_to !== null && compareTimestamps(now.valid_to, next.valid_from) <= 0))
      )
        throw ALREADY_ENDED;
      // Re-planned on the item as it stands now, whatever version: another
      // handle's keyed write may have closed it later than this one would (card
      // TW7's review fix pass, finding 1), and this close then moves it earlier.
      const stale = now === undefined || next === undefined || now.status !== "active";
      const close =
        stale || end.how === "retired"
          ? undefined
          : end.confirmed
            ? proposeSupersession(next, [now]).find((p) => p.action === "close")
            : compareTimestamps(now.valid_from, next.valid_from) < 0
              ? ({
                  item_id: now.id,
                  action: "close",
                  relation: null,
                  valid_to: next.valid_from,
                  reason: `not ${slot.person}'s own confirmed statement: closed at ${next.valid_from}`,
                } as SupersessionProposal)
              : undefined;
      if (stale || (end.how === "closed" && close === undefined))
        return {
          item_id: was.id,
          scope_to: was.scope,
          reason: `an end planned by the keyed write (card TW7) of ${nextId} in the ${slotWords(slot)} no longer holds: ${was.id} changed since, or ${nextId} no longer supersedes it; nothing is written, and the slot may hold both until the person writes again`,
          policy_id: SLOT_STALE_ID,
        };
      const link =
        held === null
          ? end.how === "closed"
            ? `named in ${nextId}'s lineage`
            : `retired, not closed, so not named in ${nextId}'s lineage`
          : `not named in ${nextId}'s lineage, since it held ${held} content and a lineage link would refuse every grant of ${nextId} for good (engram/grant/held-untrusted): ${nextId} records it as the twin's guess it corrected`;
      const words =
        end.how === "closed"
          ? `closed at ${close?.valid_to} by ${nextId}, the keyed write (card TW7) of ${actor.id} in the ${slotWords(slot)}, ${link}`
          : `retired by ${nextId}, the keyed write (card TW7) of ${actor.id} in the ${slotWords(slot)}: it is not ${slot.person}'s own confirmed statement and would start at ${now?.valid_from}, at or after ${nextId}; ${link}`;
      const current = now as MemoryItem;
      if (end.how === "retired" || close === undefined)
        return {
          actor,
          item: {
            ...current,
            status: "retired",
            version: current.version + 1,
            store_ref: null,
          } as MemoryItem,
          recordAs: keptAs(current, words),
        };
      return {
        actor,
        item: closedVersion(current, close),
        recordAs: end.confirmed
          ? (judged, note) => [judged, `${note}; ${words}`]
          : keptAs(current, words),
      };
    });
  let written: WriteResult;
  try {
    written = await attempt();
    for (let n = 1; n < SLOT_ATTEMPTS && conflicted(written); n++) written = await attempt();
  } catch (e) {
    if (e === ALREADY_ENDED) return null;
    throw e;
  }
  return {
    item_id: was.id,
    how: end.how,
    linked: held === null && end.how === "closed",
    held,
    item: written.event.decision === "allow" ? written.item : null,
    event: written.event,
    retention: written.retention,
  };
}

/**
 * The slot's pending proposals the person's new fact answers: candidates of
 * the slot's person in the slot. In a single-valued slot every one; in a list
 * those whose lineage names a fact the write ended, or that say the same words.
 */
function pendingProposals(
  db: Db,
  slot: Slot,
  landed: MemoryItem,
  ends: readonly PlannedEnd[],
  except?: string,
): MemoryItem[] {
  const ended = new Set(ends.map((e) => e.item.id));
  const said = checkProfileFact(landed.content);
  return slotItems(db, slot, "candidate")
    .filter((i) => {
      if (i.id === landed.id || i.id === except) return false;
      if (slot.cardinality === "single") return true;
      const c = checkProfileFact(i.content);
      return (
        i.lineage.some((l) => ended.has(l)) ||
        (c.ok && said.ok && looseText(c.fact.value) === looseText(said.fact.value))
      );
    })
    .sort(byStart);
}

/** One pending proposal answered: retired in its own write-queue slot, its provenance kept. */
async function writeAnswered(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  slot: Slot,
  nextId: string,
  was: MemoryItem,
): Promise<FactClose> {
  const { db } = deps;
  const written = await plannedWrite(deps, actor, at, () => {
    const now = itemById(db, was.id);
    if (now === undefined || now.version !== was.version || now.status !== "candidate")
      return {
        item_id: was.id,
        scope_to: was.scope,
        reason: `the pending proposal ${was.id} changed since the keyed write (card TW7) of ${nextId} planned to answer it; nothing is written`,
        policy_id: SLOT_STALE_ID,
      };
    return {
      actor,
      item: { ...now, status: "retired", version: now.version + 1, store_ref: null } as MemoryItem,
      recordAs: keptAs(
        now,
        `answered: ${slot.person} wrote the ${slotWords(slot)} themselves (${nextId}, card TW7), so this pending proposal is retired`,
      ),
    };
  });
  return {
    item_id: was.id,
    how: "retired",
    linked: false,
    held: null,
    item: written.event.decision === "allow" ? written.item : null,
    event: written.event,
    retention: written.retention,
  };
}

/**
 * The proposal a waiting candidate stands as now, against the facts of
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

/**
 * Why the owner's acceptance of `item` is refused (card TW7's review fix
 * pass, finding 2), or null: a candidate profile fact that would not merely
 * append to its slot (an update of an occupied single-valued slot, a named
 * replacement in a list, or a value the slot already holds) cannot be
 * accepted into it, since it would stand as a second open value beside the
 * fact it names; the person writes the new value themselves, which ends the
 * old one, is their own statement, and answers the proposal. An append is
 * accepted and lands beside. Plane.promote's owner acceptance (and an
 * approval through the queue, delegated or not) asks this before it commits.
 */
export function slotAcceptRefusal(
  db: Db,
  policy: Policy,
  actor: Actor,
  item: MemoryItem,
  at: string,
): { reason: string; policy_id: string } | null {
  if (item.status !== "candidate") return null;
  const slot = slotOf(item);
  if (slot === null) return null;
  const open = slotFacts(db, policy, actor, slot, at, item.id).filter((i) =>
    overlaps(windowOf(i), windowOf(item)),
  );
  const p = waitingProposal(item, open);
  if (p === null || p.action === "append") return null;
  const held = (
    p.action === "abort" ? [p.same_as?.item_id] : p.replaces.map((r) => r.item_id)
  ).join(", ");
  return {
    reason: `item ${item.id} proposes ${p.action === "abort" ? "a value" : "an update of"} the ${slotWords(slot)} that ${held} ${p.action === "abort" ? "already holds" : "holds"}: accepting it would leave two open values for one slot, so it is not accepted (card TW7)${NEXT_STEP_MARK}the person writes the new value, or confirms this guess as theirs (their agent may, on a plan, card TW62); either ends ${held}, is their statement, and answers this proposal`,
    policy_id: SLOT_ACCEPT_ID,
  };
}

// The twin profile read (card TW6, ADR 0063 decisions 1, 4, 6 and 11): what a
// person's twin holds about them, by facet, as the caller may see it.
//
// readTwinProfile(plane, reader, person, options) is the one entry: one
// narrowed Plane.read by the reader (ReadQuery.within), with no query text,
// over the person's own person scope and the items the person owns in any
// other scope the reader may read (a role, a team, the org). The read filter
// alone decides what is in it: the owner gets every active item there, a
// colleague only what was granted to it. Narrowed, the read neither returns,
// explains nor counts for utility anything outside it, and it drops an item
// reached only through a grant the filter does not admit before counting
// (an expired grant, a grant of another class), so a colleague's answer and
// read event are the same whether such items exist or not. It never reads
// with the person's rights and filters afterwards (decision 6): the reader is
// always the caller. arrangeProfile, pure, arranges what the read returned;
// it decides nothing and changes nothing.
//
// Arrangement (the card's decision entries and its review fix pass):
// - A fact is a semantic item whose content passes the record's check
//   (./facets.ts). Each fact goes under its facet, the nine always present in
//   their order, and within a facet into one standing (standingOf, from what
//   the plane recorded, never from a field a store file can forge):
//   confirmed (the person wrote it through the plane, or accepted it),
//   adopted (found in a store folder, not confirmed by the person), guessed
//   (a model wrote it: model and compaction content, ADR 0063 decision 4),
//   external (anyone else's words).
// - Every other returned item the person owns (text, a record with no valid
//   facet, an episodic or procedural item) is unfaceted: listed apart by
//   class, with the problem that keeps it from being a fact.
// - The person's own held candidates (what an interview or an ingest
//   proposes, cards TW9 and TW21) are shown to the person alone, apart, as
//   waiting for them; they are not in the budget.
// - The budget is in characters of content (a string's length, a record's
//   JSON), default PROFILE_BUDGET. Items are taken faceted before unfaceted;
//   then confirmed, adopted, guessed, external; then facet order (classes
//   semantic, episodic, procedural); then the newest valid_from first; then
//   id. An item that would take the profile over the budget is left out and
//   the next tried. `omitted` counts the reader's own admitted items the
//   profile does not list (left out by the budget, or cut by a plane's read
//   limit) and is shown to every reader; the list of what the budget left
//   out, each with its reason, and the items of the person scope another
//   principal owns, are the person's alone.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { mayBeAsk } from "../plane/ask-mark.ts";
import { classOf, type PortabilityClass } from "../plane/origins.ts";
import { parseReadReason, readValidAt } from "../plane/read-reason.ts";
import type { ItemOrigin, Plane, ReadResult } from "../plane.ts";
import {
  JsonValue,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  ProvenanceKind,
  Scope,
  Timestamp,
} from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { FACETS, Facet, factOf } from "./facets.ts";
import { correctsOf, SlotProposal, waitingProposal } from "./slots.ts";

/**
 * How an item of a profile stands (card TW6, ADR 0063 decision 4):
 * `confirmed`, the person's own: written through the plane by the person,
 * or accepted by the person; `adopted`, found in a store folder and taken in
 * by adoption, not confirmed by the person; `guessed`, a model wrote it;
 * `external`, anyone else's words.
 */
export const Standing = z.enum(["confirmed", "adopted", "guessed", "external"]);
export type Standing = z.infer<typeof Standing>;

/**
 * The standing of an item from its provenance kind and its origin as the log
 * records it (ReadWithin.origins; plane/origins.ts), never from a field a
 * store file can forge. Model and compaction content is guessed, external
 * content external, whatever its origin; anything else is confirmed when the
 * person wrote it through the plane or accepted it, adopted when it came in
 * from a store and was not accepted, and external otherwise (another
 * principal wrote it). An unknown origin is never confirmed. The person's
 * confirmation of a guess (card TW8) is a new item the person wrote, so it is
 * confirmed by the same reading; its entry names the guess (`confirms`).
 *
 * Since card TW31's review fix pass it is the portability class of the same
 * content renamed (plane/origins.ts, classOf): confirmed is provided or
 * observed, guessed is inferred, adopted and external are the same. So the
 * least trusted kind any save of the content recorded counts (a re-save
 * never lifts a model's text to confirmed), the person's import actor is the
 * person, and a promotion by someone else keeps its source's maker.
 */
export function standingOf(
  kind: z.infer<typeof ProvenanceKind>,
  origin: ItemOrigin | undefined,
): Standing {
  return STANDING_OF[classOf(kind, origin)];
}

/** Each portability class's standing: one reading of the log for both (plane/origins.ts). */
const STANDING_OF: Record<PortabilityClass, Standing> = {
  provided: "confirmed",
  observed: "confirmed",
  inferred: "guessed",
  adopted: "adopted",
  external: "external",
};

/** The default budget, in characters of content. */
export const PROFILE_BUDGET = 8_000;
/** The largest budget a caller may ask for. */
export const PROFILE_BUDGET_MAX = 200_000;

const entryFields = {
  item_id: z.string(),
  version: z.int().positive(),
  /** Where the item lives: the person scope, or a role, team or org scope the person writes in. */
  scope: z.string(),
  kind: ProvenanceKind,
  standing: Standing,
  valid_from: Timestamp,
  valid_to: Timestamp.nullable(),
  /** The rule that admitted the item to the reader: the read's explanation's policy_id. */
  policy_id: z.string(),
  /** The grants the read used to admit it, as the reader is shown them. */
  grants_used: z.array(z.string()),
  /** The characters it takes against the budget. */
  chars: z.int().nonnegative(),
};

export const ProfileFactEntry = z
  .strictObject({
    ...entryFields,
    facet: Facet,
    key: z.string(),
    value: z.union([z.string(), z.array(z.string())]),
    /**
     * The twin's guesses this fact corrected (card TW7's review fix pass): the
     * ids its provenance ref names, which the person's keyed write recorded
     * when it ended them; empty for anything else.
     */
    corrects: z.array(z.string()),
    /**
     * The twin's guess this fact states as the person's own (card TW8): the
     * id its provenance ref names, which the person's confirmation recorded;
     * absent for anything else, so a profile with no confirmation reads as
     * before.
     */
    confirms: z.array(z.string()).optional(),
  })
  .meta({
    description:
      "One profile fact: its record's facet, key and value, the guesses it corrected or confirmed, and how the read admitted it.",
  });
export type ProfileFactEntry = z.infer<typeof ProfileFactEntry>;

export const UnfacetedEntry = z
  .strictObject({
    ...entryFields,
    class: MemoryClass,
    content: z.union([z.string(), z.record(z.string(), JsonValue)]),
    /** Why the item is not a profile fact, in words. */
    problem: z.string(),
  })
  .meta({
    description:
      "An item the person owns that is not a profile fact (text, a record with no valid facet, an episodic or procedural item), listed by class.",
  });
export type UnfacetedEntry = z.infer<typeof UnfacetedEntry>;

export const WaitingEntry = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    scope: z.string(),
    class: MemoryClass,
    kind: ProvenanceKind,
    /** The facet its record names when it is a fact, else null. */
    facet: Facet.nullable(),
    content: z.union([z.string(), z.record(z.string(), JsonValue)]),
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
    /**
     * For a profile fact (card TW7): what accepting it would do to its slot
     * now, against the slot's facts this profile lists: append, update
     * (naming the facts it would replace) or abort (the slot holds the
     * value). Null for a candidate that is no profile fact.
     */
    proposal: SlotProposal.nullable(),
  })
  .meta({
    description:
      "One of the person's own held candidates: waiting for the person to accept or refuse it (ADR 0049), with what it would do to its slot (card TW7).",
  });
export type WaitingEntry = z.infer<typeof WaitingEntry>;

export const FacetSection = z.strictObject({
  confirmed: z.array(ProfileFactEntry),
  adopted: z.array(ProfileFactEntry),
  guessed: z.array(ProfileFactEntry),
  external: z.array(ProfileFactEntry),
});
export type FacetSection = z.infer<typeof FacetSection>;

export const LeftOut = z.strictObject({ item_id: z.string(), reason: z.string() });
export type LeftOut = z.infer<typeof LeftOut>;

export const TwinProfile = z
  .strictObject({
    /** The person whose profile it is: their person scope's id. */
    person: z.string(),
    /** Who read it: always the caller. */
    reader: z.string(),
    /** The read event that made it; Plane.explain(reader, read_id) explains every item. */
    read_id: z.string(),
    /** The read's time. */
    at: Timestamp,
    /** The time validity windows were judged at, as the read records it. */
    valid_at: Timestamp,
    facets: z.strictObject({
      identity: FacetSection,
      expertise: FacetSection,
      projects: FacetSection,
      people: FacetSection,
      decisions: FacetSection,
      preferences: FacetSection,
      tone: FacetSection,
      boundaries: FacetSection,
      employment: FacetSection,
    }),
    unfaceted: z.strictObject({
      semantic: z.array(UnfacetedEntry),
      episodic: z.array(UnfacetedEntry),
      procedural: z.array(UnfacetedEntry),
    }),
    /** The person's own held candidates, waiting for them: to the person only, null to anyone else. */
    waiting: z.array(WaitingEntry).nullable(),
    /** The items of the person scope another principal owns: to the person only, null to anyone else. */
    not_owned: z.array(LeftOut).nullable(),
    budget: z.strictObject({
      unit: z.literal("characters"),
      limit: z.int().positive(),
      used: z.int().nonnegative(),
      /**
       * How many of the reader's own admitted items the profile does not
       * list: left out by the budget, or cut by the plane's read limit.
       * Shown to every reader: it counts only what the reader may read.
       */
      omitted: z.int().nonnegative(),
      /** Of those, how many the plane's read limit cut (no ids: the read never returned them). */
      cut: z.int().nonnegative(),
      /** What the budget left out, each with its reason: to the person only, null to anyone else. */
      left_out: z.array(LeftOut).nullable(),
    }),
  })
  .meta({
    description:
      "A person's twin profile as the reader may see it (card TW6, ADR 0063 decision 11): the facts by facet, each with its standing (confirmed, adopted, guessed, external), id, kind, validity and the rule that admitted it, the person's other items by class, within a budget in characters; the person's own held candidates and what was left out, to the person alone.",
  });
export type TwinProfile = z.infer<typeof TwinProfile>;

export interface TwinProfileOptions {
  /** The read's time, injected (ReadQuery.at). */
  at: string;
  /** The time validity windows are judged at (ReadQuery.valid_at); `at` when absent. */
  valid_at?: string;
  /** The budget in characters of content; PROFILE_BUDGET when absent. */
  budget?: number;
}

/**
 * The guess a confirmed fact states (card TW8), from the read's origins,
 * which the log decides (plane/origins.ts): never from the ref alone, which
 * any writer may set (its review's finding 2).
 */
const confirmed = (origin: ItemOrigin | undefined): { confirms?: string[] } =>
  origin?.confirms === undefined ? {} : { confirms: [origin.confirms] };

/** The characters an item's content takes against the budget. */
export const contentChars = (content: MemoryItem["content"]) =>
  typeof content === "string" ? content.length : JSON.stringify(content).length;

const STANDING_ORDER: readonly Standing[] = ["confirmed", "adopted", "guessed", "external"];
const CLASS_ORDER = ["semantic", "episodic", "procedural"] as const;

type Placed =
  | { faceted: true; facet: Facet; entry: ProfileFactEntry }
  | { faceted: false; cls: (typeof CLASS_ORDER)[number]; entry: UnfacetedEntry };

/** The budget's order (see the header): negative when `a` is taken before `b`. */
function before(a: Placed, b: Placed): number {
  const group = (p: Placed) =>
    p.faceted ? FACETS.indexOf(p.facet) : CLASS_ORDER.indexOf(p.cls) + FACETS.length;
  return (
    Number(!a.faceted) - Number(!b.faceted) ||
    STANDING_ORDER.indexOf(a.entry.standing) - STANDING_ORDER.indexOf(b.entry.standing) ||
    group(a) - group(b) ||
    compareTimestamps(b.entry.valid_from, a.entry.valid_from) ||
    (a.entry.item_id < b.entry.item_id ? -1 : a.entry.item_id > b.entry.item_id ? 1 : 0)
  );
}

/** Refuses a person that is not a person scope, or a budget out of range, as the plane refuses a bad call. */
function checkProfileCall(person: unknown, budget: unknown): void {
  if (
    typeof person !== "string" ||
    !person.startsWith("person:") ||
    !Scope.safeParse(person).success
  )
    throw new InvalidCallError(
      `twinProfile: invalid person ${JSON.stringify(person)}; expected a person scope, person:<id>`,
    );
  if (
    budget !== undefined &&
    (typeof budget !== "number" ||
      !Number.isInteger(budget) ||
      budget < 1 ||
      budget > PROFILE_BUDGET_MAX)
  )
    throw new InvalidCallError(
      `twinProfile: invalid budget ${JSON.stringify(budget)}; expected an integer from 1 to ${PROFILE_BUDGET_MAX} characters`,
    );
}

/**
 * What a waiting candidate shows: its record's facet when it is a fact, and
 * its proposal against the slot's facts the read returned (card TW7).
 */
function waitingOf(item: MemoryItem, returned: readonly MemoryItem[]): WaitingEntry {
  const fact = factOf(item);
  return {
    item_id: item.id,
    version: item.version,
    scope: item.scope,
    class: item.class,
    kind: item.provenance.kind,
    facet: fact.ok ? fact.fact.facet : null,
    content: item.content as WaitingEntry["content"],
    valid_from: item.valid_from,
    valid_to: item.valid_to,
    proposal: waitingProposal(item, returned),
  };
}

/**
 * The profile of `person` from one read `reader` made, pure: the read's
 * result in, the arrangement out. The read should be readTwinProfile's
 * (narrowed, with origins and held candidates); an item whose origin the
 * read does not give is never confirmed (standingOf). The validity time and
 * the read limit's cut are taken from the read event itself.
 */
export function arrangeProfile(
  read: ReadResult,
  reader: Actor,
  person: string,
  options: { budget?: number } = {},
): TwinProfile {
  checkProfileCall(person, options.budget);
  const limit = options.budget ?? PROFILE_BUDGET;
  const owner = reader.id === person;
  const items = new Map(read.items.map((i) => [i.id, i]));
  const notOwned: LeftOut[] = [];
  const placed: Placed[] = [];
  for (const explanation of read.explanations) {
    const item = items.get(explanation.item_id);
    if (item === undefined) continue;
    if (item.owner !== person) {
      // Only the person is told: to anyone else the scope holds what it was granted.
      if (owner && item.scope === person)
        notOwned.push({
          item_id: item.id,
          reason: `owned by ${item.owner}, not ${person}: a profile lists what its person owns`,
        });
      continue;
    }
    const base = {
      item_id: item.id,
      version: item.version,
      scope: item.scope,
      kind: item.provenance.kind,
      standing: standingOf(item.provenance.kind, read.origins?.[item.id]),
      valid_from: item.valid_from,
      valid_to: item.valid_to,
      policy_id: explanation.policy_id,
      grants_used: explanation.grants_used,
      chars: contentChars(item.content),
    };
    const fact = factOf(item);
    if (fact.ok)
      placed.push({
        faceted: true,
        facet: fact.fact.facet,
        entry: {
          ...base,
          facet: fact.fact.facet,
          key: fact.fact.key,
          value: fact.fact.value,
          corrects: correctsOf(item.provenance.ref),
          ...confirmed(read.origins?.[item.id]),
        },
      });
    else
      placed.push({
        faceted: false,
        cls: item.class,
        entry: {
          ...base,
          class: item.class,
          content: item.content as UnfacetedEntry["content"],
          problem: fact.problem,
        },
      });
  }
  placed.sort(before);

  const facets = Object.fromEntries(
    FACETS.map((f) => [f, { confirmed: [], adopted: [], guessed: [], external: [] }]),
  ) as unknown as TwinProfile["facets"];
  const unfaceted: TwinProfile["unfaceted"] = { semantic: [], episodic: [], procedural: [] };
  const leftOut: LeftOut[] = [];
  let used = 0;
  for (const p of placed) {
    if (used + p.entry.chars > limit) {
      leftOut.push({
        item_id: p.entry.item_id,
        reason: `left out by the budget: its ${p.entry.chars} characters would take the profile to ${used + p.entry.chars} of ${limit}`,
      });
      continue;
    }
    used += p.entry.chars;
    if (p.faceted) facets[p.facet][p.entry.standing].push(p.entry);
    else unfaceted[p.cls].push(p.entry);
  }
  const cut = parseReadReason(read.event.reason)?.cut ?? 0;
  return {
    person,
    reader: reader.id,
    read_id: read.event.id,
    at: read.event.ts,
    valid_at: readValidAt(read.event) ?? read.event.ts,
    facets,
    unfaceted,
    waiting: owner
      ? (read.held ?? [])
          // Card TW16: a question asked of the person waits in their approval queue, to be
          // answered or declined, never accepted, so it is no held candidate of theirs here.
          .filter((i) => i.owner === person && !mayBeAsk(i))
          .map((i) => waitingOf(i, read.items))
      : null,
    not_owned: owner ? notOwned : null,
    budget: {
      unit: "characters",
      limit,
      used,
      omitted: leftOut.length + cut,
      cut,
      left_out: owner ? leftOut : null,
    },
  };
}

/**
 * The profile with the read that made it: the read event as its reader is
 * shown it (card RD2) and the read's filtered count, which a surface answers
 * with as /read does. Both are the narrowed read's: they count nothing
 * outside the person's items, and no item the reader reaches only through a
 * grant the filter does not admit.
 */
export interface TwinProfileRead {
  profile: TwinProfile;
  event: MemoryEvent;
  filtered: number;
}

/**
 * The narrowing of a profile read (ReadQuery.within): the person's own person
 * scope and the items the person owns elsewhere, with each returned item's
 * origin and the reader's own held candidates.
 */
export const profileWithin = (person: string) => ({
  scopes: [person],
  owner: person,
  origins: true,
  held: true,
});

/**
 * The twin profile of `person` as `reader` may see it, with its read: one
 * narrowed Plane.read by the reader (profileWithin), at `options.at`, with no
 * query text, arranged by arrangeProfile. The one entry every surface calls.
 * An invalid reader, time, person or budget is refused with InvalidCallError
 * before the log is touched.
 */
export async function readTwinProfile(
  plane: Pick<Plane, "read">,
  reader: Actor,
  person: string,
  options: TwinProfileOptions,
): Promise<TwinProfileRead> {
  checkCall(reader, options?.at, "twinProfile");
  checkProfileCall(person, options.budget);
  const read = await plane.read(reader, {
    at: options.at,
    ...(options.valid_at === undefined ? {} : { valid_at: options.valid_at }),
    within: profileWithin(person),
  });
  return {
    profile: arrangeProfile(read, reader, person, {
      ...(options.budget === undefined ? {} : { budget: options.budget }),
    }),
    event: read.event,
    filtered: read.filtered,
  };
}

/** readTwinProfile's profile alone: an alias kept for callers that need no read event. */
export async function twinProfile(
  plane: Pick<Plane, "read">,
  reader: Actor,
  person: string,
  options: TwinProfileOptions,
): Promise<TwinProfile> {
  return (await readTwinProfile(plane, reader, person, options)).profile;
}

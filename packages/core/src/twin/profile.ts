// The twin profile read (card TW6, ADR 0063 decisions 1, 6 and 11): what a
// person's twin holds about them, by facet, as the caller may see it.
//
// twinProfile(plane, reader, person) is one Plane.read by the reader, with no
// query text, so the read filter alone decides what is in it: the owner gets
// every active fact in their person scope, a colleague only the facts granted
// to it, and the read is one read event, as any read is. The profile keeps
// the returned items in `person`'s person scope that `person` owns and
// arranges them; it decides nothing and changes nothing. It never reads with
// the person's rights and filters afterwards (decision 6): the reader is
// always the caller.
//
// Arrangement (the card's decision entries):
// - A fact is a semantic item whose content passes the record's check
//   (./facets.ts). Each fact goes under its facet, the nine always present in
//   their order, and within a facet into one of three standings by its
//   provenance kind: confirmed (user, import, document, tool: the person's
//   own words or a deterministic record), guessed (model and compaction: a
//   model wrote it, ADR 0063 decision 4), external (someone else's words).
// - Every other returned item of the person's scope (text, a record with no
//   valid facet, an episodic or procedural item) is unfaceted and listed
//   apart by class, with the problem that keeps it from being a fact.
// - The budget is in characters of content (a string's length, a record's
//   JSON), default PROFILE_BUDGET. Items are taken in one order, faceted
//   before unfaceted; within each, confirmed, guessed, external; then facet
//   order (classes semantic, episodic, procedural); then the newest valid_from
//   first; then id. An item that would take the profile over the budget is
//   left out and the next is tried. The owner is told how many were left out
//   and which, each with its reason, and which items of the scope another
//   principal owns; anyone else is told neither, so a colleague's answer is
//   the same whether facts it was not granted exist or not.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Plane, ReadResult } from "../plane.ts";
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
import { FACETS, type Facet, factOf } from "./facets.ts";

/** How a fact stands, by its provenance kind. */
export const Standing = z.enum(["confirmed", "guessed", "external"]);
export type Standing = z.infer<typeof Standing>;

/** The standing of each provenance kind (ADR 0063, decision 4). */
export const STANDING_OF: Readonly<Record<z.infer<typeof ProvenanceKind>, Standing>> = {
  user: "confirmed",
  import: "confirmed",
  document: "confirmed",
  tool: "confirmed",
  model: "guessed",
  compaction: "guessed",
  external: "external",
};

/** The default budget, in characters of content. */
export const PROFILE_BUDGET = 8_000;
/** The largest budget a caller may ask for. */
export const PROFILE_BUDGET_MAX = 200_000;

const entryFields = {
  item_id: z.string(),
  version: z.int().positive(),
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
    key: z.string(),
    value: z.union([z.string(), z.array(z.string())]),
  })
  .meta({
    description: "One profile fact: its record's key and value, and how the read admitted it.",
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
      "An item of the person's scope that is not a profile fact (text, a record with no valid facet, an episodic or procedural item), listed by class.",
  });
export type UnfacetedEntry = z.infer<typeof UnfacetedEntry>;

export const FacetSection = z.strictObject({
  confirmed: z.array(ProfileFactEntry),
  guessed: z.array(ProfileFactEntry),
  external: z.array(ProfileFactEntry),
});
export type FacetSection = z.infer<typeof FacetSection>;

export const LeftOut = z.strictObject({ item_id: z.string(), reason: z.string() });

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
    /** The time validity windows were judged at. */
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
    budget: z.strictObject({
      unit: z.literal("characters"),
      limit: z.int().positive(),
      used: z.int().nonnegative(),
      /** How many items the budget left out: to the owner only, null to anyone else. */
      omitted: z.int().nonnegative().nullable(),
      /**
       * What the profile left out, each with its reason (the budget, or an
       * item of the scope another principal owns): to the owner only, null
       * to anyone else.
       */
      left_out: z.array(LeftOut).nullable(),
    }),
  })
  .meta({
    description:
      "A person's twin profile as the reader may see it (card TW6, ADR 0063 decision 11): the facts by facet, confirmed apart from guessed, each with its id, kind, validity and the rule that admitted it, the rest of the scope by class, within a budget in characters.",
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

/** The characters an item's content takes against the budget. */
export const contentChars = (content: MemoryItem["content"]) =>
  typeof content === "string" ? content.length : JSON.stringify(content).length;

const STANDING_ORDER: readonly Standing[] = ["confirmed", "guessed", "external"];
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
 * The profile of `person` from one read `reader` made (pure: Plane.read's
 * result in, the arrangement out). Exposed so a surface that has already
 * read can arrange the same answer; twinProfile is the read and this.
 */
export function profileOf(
  read: ReadResult,
  reader: Actor,
  person: string,
  options: TwinProfileOptions,
): TwinProfile {
  checkProfileCall(person, options.budget);
  const limit = options.budget ?? PROFILE_BUDGET;
  const owner = reader.id === person;
  const items = new Map(read.items.map((i) => [i.id, i]));
  const leftOut: z.infer<typeof LeftOut>[] = [];
  const placed: Placed[] = [];
  for (const explanation of read.explanations) {
    const item = items.get(explanation.item_id);
    if (item === undefined || item.scope !== person) continue;
    if (item.owner !== person) {
      // Only the owner is told: to anyone else the scope holds what it was granted.
      if (owner)
        leftOut.push({
          item_id: item.id,
          reason: `owned by ${item.owner}, not ${person}: a profile lists the facts its person owns`,
        });
      continue;
    }
    const base = {
      item_id: item.id,
      version: item.version,
      kind: item.provenance.kind,
      standing: STANDING_OF[item.provenance.kind],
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
        entry: { ...base, key: fact.fact.key, value: fact.fact.value },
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
    FACETS.map((f) => [f, { confirmed: [], guessed: [], external: [] }]),
  ) as unknown as TwinProfile["facets"];
  const unfaceted: TwinProfile["unfaceted"] = { semantic: [], episodic: [], procedural: [] };
  let used = 0;
  let omitted = 0;
  for (const p of placed) {
    if (used + p.entry.chars > limit) {
      omitted++;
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
  return {
    person,
    reader: reader.id,
    read_id: read.event.id,
    at: read.event.ts,
    valid_at: options.valid_at ?? options.at,
    facets,
    unfaceted,
    budget: {
      unit: "characters",
      limit,
      used,
      omitted: owner ? omitted : null,
      left_out: owner ? leftOut : null,
    },
  };
}

/**
 * The profile with the read that made it: the read event as its reader is
 * shown it (card RD2) and the read's filtered count, which a surface answers
 * with as /read does. Both are the read's, over every scope the reader
 * reaches; the profile holds only the person's scope.
 */
export interface TwinProfileRead {
  profile: TwinProfile;
  event: MemoryEvent;
  filtered: number;
}

/**
 * The twin profile of `person` as `reader` may see it, with its read: one
 * Plane.read by the reader, at `options.at`, with no query text, arranged by
 * profileOf. An invalid reader, time, person or budget is refused with
 * InvalidCallError before the log is touched.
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
  });
  return {
    profile: profileOf(read, reader, person, options),
    event: read.event,
    filtered: read.filtered,
  };
}

/** The twin profile of `person` as `reader` may see it (readTwinProfile's profile). */
export async function twinProfile(
  plane: Pick<Plane, "read">,
  reader: Actor,
  person: string,
  options: TwinProfileOptions,
): Promise<TwinProfile> {
  return (await readTwinProfile(plane, reader, person, options)).profile;
}

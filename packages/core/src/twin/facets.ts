// Twin facets (card TW6, ADR 0063 decision 11): a profile is a convention,
// not a schema. A profile fact is a semantic item whose content is the
// structured record {facet, key, value}, the facet from the closed list
// below; the schema is unchanged (a semantic item's content may already be a
// record, schema.ts), and the write gate does not look at facets. This
// module is the vocabulary and the record's check, pure, deciding nothing:
// a surface checks a fact before it writes one, and the profile read
// (./profile.ts) lists a record that fails the check apart, as unfaceted.
//
// Ported as data (ADR 0037, mode port):
// - The nine facet names from Employee001 (github.com/dolevhayut/Employee001,
//   commit afe39b3f7b348681ad3d1bd4205a73bc7d5021a7, MIT, licence read at the
//   commit): PROFILE_FILE_NAMES in src/lib/employees-files.ts, in lower case,
//   CONTEXT renamed identity as ADR 0063 decision 11 lists them. The
//   descriptions are written here, after the ones src/lib/ex-profile-files.ts
//   gives most of the files.
// - The suggested keys company, title, working_industry, previous_projects
//   and work_skills from Memobase (github.com/memodb-io/memobase, commit
//   358c16bbc6d687937d79bc2f984a11c3be8da901, Apache-2.0, licence read at the
//   commit): the sub-topics of the `work` topic in
//   src/server/api/memobase_server/prompts/user_profile_topics.py. Its
//   psychological, contact_info and demographics topics are not taken: an
//   employee twin holds how a person works, not who they are off the job.
//   Every other suggested key is this card's.
import { z } from "zod";
import type { MemoryItem } from "../schema.ts";

/** The closed facet list, in the order a profile shows it (ADR 0063, decision 11). */
export const FACETS = [
  "identity",
  "expertise",
  "projects",
  "people",
  "decisions",
  "preferences",
  "tone",
  "boundaries",
  "employment",
] as const;
export const Facet = z.enum(FACETS);
export type Facet = z.infer<typeof Facet>;

/** What each facet holds, in a line, for a form, a skill or a screen. */
export const FACET_DESCRIPTIONS: Readonly<Record<Facet, string>> = {
  identity: "who the person is at work: name, role, team, where and when they work",
  expertise: "what the person knows well and is asked about",
  projects: "the work in hand and the work done, with its state",
  people: "who the person works with, defers to and hands work to",
  decisions: "decisions the person made or holds to, with the reason",
  preferences: "how the person likes to work: tools, formats, meetings, review",
  tone: "how the person writes: register, length, phrases they use",
  boundaries: "what the person will not do, or not answer without being asked",
  employment: "the employer, the title, the industry, the dates",
};

/**
 * Keys a surface may suggest for each facet: data, not a rule. Any key of
 * the right form (FACT_KEY) is a valid key; these are offered first so that
 * one person's facts, and many people's, use the same words for the same
 * thing, which card TW7's keyed slots and card TW12's grant by facet read.
 */
export const SUGGESTED_KEYS: Readonly<Record<Facet, readonly string[]>> = {
  identity: ["name", "pronouns", "role", "team", "location", "timezone", "working_hours"],
  expertise: ["work_skills", "domains", "languages", "tools", "asked_about"],
  projects: ["current", "previous_projects", "goals", "blocked_on"],
  people: ["manager", "reports", "collaborators", "stakeholders", "defers_to"],
  decisions: ["standing", "recent", "principles"],
  preferences: ["communication", "meetings", "code_review", "documents", "tools"],
  tone: ["register", "length", "sign_off", "phrases"],
  boundaries: ["will_not", "ask_first", "off_hours"],
  employment: ["company", "title", "working_industry", "start_date", "contract"],
};

/** The suggested keys taken from Memobase's `work` topic (the rest are this card's). */
export const MEMOBASE_WORK_KEYS = [
  "company",
  "title",
  "working_industry",
  "previous_projects",
  "work_skills",
] as const;

/** A key: lower case letters and digits, words joined by `_`, `-` or `.`, at most 64 characters. */
export const FACT_KEY = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
export const FACT_KEY_MAX = 64;
/** The most characters one value, or one entry of a list value, may hold. */
export const FACT_VALUE_MAX = 2_000;
/** The most entries a list value may hold. */
export const FACT_LIST_MAX = 50;

const nonBlank = (s: string) => s.trim().length > 0;
const Text = z
  .string()
  .max(FACT_VALUE_MAX, `at most ${FACT_VALUE_MAX} characters`)
  .refine(nonBlank, "not blank");

/** The record a profile fact's content is. Exactly these three fields. */
export const ProfileFactRecord = z.strictObject({
  facet: Facet,
  key: z
    .string()
    .max(FACT_KEY_MAX, `at most ${FACT_KEY_MAX} characters`)
    .regex(FACT_KEY, "lower case words joined by _, - or ."),
  value: z.union([
    Text,
    z
      .array(Text)
      .min(1, "a list value holds at least one entry")
      .max(FACT_LIST_MAX, `a list value holds at most ${FACT_LIST_MAX} entries`),
  ]),
});
export type ProfileFact = z.infer<typeof ProfileFactRecord>;

/** Whether content is a profile fact, and why not when it is not. */
export type FactCheck = { ok: true; fact: ProfileFact } | { ok: false; problem: string };

/**
 * The record's check: whether `content` is a profile fact, with the first
 * problem in words when it is not. Pure; no gate calls it, so a write of a
 * malformed record is decided as any other write and the profile lists it
 * apart. A surface calls it before writing a fact.
 */
export function checkProfileFact(content: unknown): FactCheck {
  if (typeof content === "string")
    return { ok: false, problem: "its content is text, not a record {facet, key, value}" };
  if (content === null || typeof content !== "object" || Array.isArray(content))
    return { ok: false, problem: "its content is not a record {facet, key, value}" };
  const record = content as Record<string, unknown>;
  if (!("facet" in record)) return { ok: false, problem: "its record has no facet" };
  if (typeof record.facet !== "string" || !Facet.safeParse(record.facet).success)
    return {
      ok: false,
      problem: `its facet ${JSON.stringify(record.facet)} is not one of ${FACETS.join(", ")}`,
    };
  const parsed = ProfileFactRecord.safeParse(record);
  if (parsed.success) return { ok: true, fact: parsed.data };
  const issue = parsed.error.issues[0];
  if (issue?.code === "unrecognized_keys")
    return {
      ok: false,
      problem: `its record has fields beyond facet, key and value: ${issue.keys.join(", ")}`,
    };
  const field = String(issue?.path[0] ?? "record");
  return { ok: false, problem: `its ${field} is not valid: ${issue?.message ?? "invalid"}` };
}

/**
 * Whether an item is a profile fact: semantic, with content that passes the
 * record's check. An episodic or procedural item is never one, whatever it
 * holds.
 */
export function factOf(item: Pick<MemoryItem, "class" | "content">): FactCheck {
  if (item.class !== "semantic")
    return { ok: false, problem: `it is ${item.class}: a profile fact is a semantic item` };
  return checkProfileFact(item.content);
}

/**
 * A fact's record from a facet, a key and a value as a surface takes them,
 * checked: what `engram write --facet --key` and the agent profile's
 * memory_write call before they write. The record is `fact` when ok.
 */
export function profileFactOf(facet: string, key: string, value: unknown): FactCheck {
  return checkProfileFact({ facet, key, value });
}

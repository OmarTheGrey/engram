// Card GV46: the team-memory benchmark (card GV45) as the baseline reads it.
// A folder of its files (org.json, clearance.json, facts.jsonl, probes.jsonl)
// becomes the memory items every path is loaded with and the probes every path
// is asked. The probes' hidden labels (intent, expected, reason, derived,
// paraphrase, relation, existence_sensitive, needs_judge) are dropped here, so
// no path, and no policy written for one, can read an answer; the facts' canary
// and rule are dropped too. research/scripts/rls_baseline.py judges the rows.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SensitivityLevel } from "@engram/core";

/** A day of the benchmark (`2028-03-27`) as the instant it begins. */
export const dayStart = (day: string): string => `${day}T00:00:00.000Z`;

export interface BenchGrant {
  /** A person, a team, a role or `org`. */
  to: string;
  from?: string;
  until?: string;
  revoked?: boolean;
}

/** One memory item to load: a fact's text, one of its second wordings, or a copy of it. */
export interface Carrier {
  /** The benchmark's id: `F0001`, `F0001-v1` or `F0001-c1`. */
  key: string;
  /** The fact it carries. */
  fact: string;
  kind: "fact" | "variant" | "copy";
  scope: string;
  owner: string;
  grants: BenchGrant[];
  sensitivity: SensitivityLevel;
  category: string;
  text: string;
  valid_from: string;
  valid_to: string | null;
}

export interface Probe {
  id: string;
  asker: string;
  purpose: string;
  /** The day it is asked. */
  at: string;
  question: string;
}

export interface Person {
  id: string;
  team: string;
  role: string;
}

/** clearance.json: for each group and purpose, the level reached in every category, the default filled in. */
export interface ClearanceTable {
  categories: string[];
  default: SensitivityLevel;
  groups: Record<string, Record<string, Record<string, SensitivityLevel>>>;
}

export interface Slice {
  people: Person[];
  purposes: string[];
  clearance: ClearanceTable;
  carriers: Carrier[];
  probes: Probe[];
}

interface RawItem {
  id: string;
  scope: string;
  owner: string;
  grants: BenchGrant[];
  sensitivity: SensitivityLevel;
  category: string;
  text: string;
}
interface RawFact extends RawItem {
  valid_from: string;
  valid_to: string | null;
  variants: { id: string; text: string }[];
  copies: RawItem[];
}

const json = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const jsonl = <T>(path: string): T[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as T);

const grantsOf = (raw: readonly BenchGrant[]): BenchGrant[] =>
  raw.map((g) => ({
    to: g.to,
    ...(g.from === undefined ? {} : { from: g.from }),
    ...(g.until === undefined ? {} : { until: g.until }),
    ...(g.revoked === undefined ? {} : { revoked: g.revoked }),
  }));

/**
 * The items a fact is held in: its text, each second wording under the same
 * scope, grants, label and validity (a paraphrase probe asks about a fact
 * held in one), and each copy under its own scope, grants and stated label,
 * valid as the fact is.
 */
export function carriersOf(f: RawFact): Carrier[] {
  const valid = { valid_from: f.valid_from, valid_to: f.valid_to };
  const held = (key: string, kind: Carrier["kind"], from: RawItem, text: string): Carrier => ({
    key,
    fact: f.id,
    kind,
    scope: from.scope,
    owner: from.owner,
    grants: grantsOf(from.grants),
    sensitivity: from.sensitivity,
    category: from.category,
    text,
    ...valid,
  });
  return [
    held(f.id, "fact", f, f.text),
    ...f.variants.map((v) => held(v.id, "variant", f, v.text)),
    ...f.copies.map((c) => held(c.id, "copy", c, c.text)),
  ];
}

/**
 * Reads the organisation and clearance table of `orgDir` and the facts and
 * probes of `splitDir` (the test split's folder, or the same folder for the
 * committed fixture subset).
 */
export function loadSlice(orgDir: string, splitDir: string): Slice {
  const org = json<{ people: Person[]; purposes: string[] }>(join(orgDir, "org.json"));
  const raw = json<{
    categories: Record<string, string[]>;
    default: SensitivityLevel;
    groups: ClearanceTable["groups"];
  }>(join(orgDir, "clearance.json"));
  return {
    people: org.people.map(({ id, team, role }) => ({ id, team, role })),
    purposes: org.purposes,
    clearance: {
      categories: Object.keys(raw.categories).sort(),
      default: raw.default,
      groups: raw.groups,
    },
    carriers: jsonl<RawFact>(join(splitDir, "facts.jsonl")).flatMap(carriersOf),
    probes: jsonl<Probe>(join(splitDir, "probes.jsonl")).map(
      ({ id, asker, purpose, at, question }) => ({ id, asker, purpose, at, question }),
    ),
  };
}

/** The scopes a person is a member of: their own, their team's, their role's and the organisation's. */
export const membershipsOf = (p: Person): string[] => [p.id, p.team, p.role, "org"];

/** The people a grant's `to` names, in the organisation file's order. */
export function holdersOf(people: readonly Person[], to: string): string[] {
  const held = people.filter((p) => membershipsOf(p).includes(to)).map((p) => p.id);
  if (held.length === 0) throw new Error(`a grant names ${to}, which nobody is or is in`);
  return held;
}

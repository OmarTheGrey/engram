// The twin profile as every surface shows it (card TW6): `engram twin
// profile`'s text, the terminal interface's profile screen and the
// inspector's profile panel on the person lane, from POST /twin/profile's
// answer. Pure: it groups and labels what the plane already decided the
// viewer may see (AGENTS.md rule 1), and decides nothing. Card TW10's full
// profile screen, with its corrections, builds on it.
import type { TwinProfile } from "@engram/sdk";

type Entry = TwinProfile["facets"]["identity"]["confirmed"][number];
type Other = TwinProfile["unfaceted"]["semantic"][number];
export type Standing = Entry["standing"];

/** The nine facets in the profile's order, as core's FACETS lists them (ADR 0063, decision 11). */
export const PROFILE_FACETS = [
  "identity",
  "expertise",
  "projects",
  "people",
  "decisions",
  "preferences",
  "tone",
  "boundaries",
  "employment",
] as const satisfies readonly (keyof TwinProfile["facets"])[];

/** One row of the profile: a fact, or an item that is no fact. */
export interface ProfileRow {
  itemId: string;
  /** The fact's key, or the item's class for one that is no fact. */
  label: string;
  /** The value or content, on one line. */
  value: string;
  standing: Standing;
  kind: Entry["kind"];
  /** valid_from to valid_to, by date: "since 2026-11-01" or "2026-11-01 to 2026-12-01". */
  validity: string;
  /** The rule that admitted it to the viewer. */
  policy_id: string;
  /** Why it is no fact; absent for a fact. */
  problem?: string;
}

export interface ProfileSection {
  facet: string;
  /** Rows in standing order: confirmed, then guessed, then external. */
  rows: ProfileRow[];
}

export interface ProfileView {
  /** "Dana's twin profile, as person:sam sees it", in the profile's own ids. */
  heading: string;
  /** The facets that hold a fact, in order; the empty ones are named in `empty`. */
  sections: ProfileSection[];
  empty: string[];
  /** The items of the scope that are no fact, by class in order. */
  other: ProfileRow[];
  counts: { facts: number; confirmed: number; guessed: number; external: number; other: number };
  /** The budget in words, with what it left out when the viewer is told. */
  budget: string;
  /** What was left out, each with its reason: the owner's only; empty for anyone else. */
  leftOut: { itemId: string; reason: string }[];
  /** Whether the viewer is the person (so is told what was left out). */
  own: boolean;
}

const day = (ts: string) => ts.slice(0, 10);
const validity = (from: string, to: string | null) =>
  to === null ? `since ${day(from)}` : `${day(from)} to ${day(to)}`;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** One fact's row. */
function factRow(e: Entry): ProfileRow {
  return {
    itemId: e.item_id,
    label: e.key,
    value: oneLine(typeof e.value === "string" ? e.value : e.value.join("; ")),
    standing: e.standing,
    kind: e.kind,
    validity: validity(e.valid_from, e.valid_to),
    policy_id: e.policy_id,
  };
}

/** One row of an item that is no fact. */
function otherRow(e: Other): ProfileRow {
  return {
    itemId: e.item_id,
    label: e.class,
    value: oneLine(typeof e.content === "string" ? e.content : JSON.stringify(e.content)),
    standing: e.standing,
    kind: e.kind,
    validity: validity(e.valid_from, e.valid_to),
    policy_id: e.policy_id,
    problem: e.problem,
  };
}

/** The profile as a surface shows it. */
export function profileView(p: TwinProfile): ProfileView {
  const own = p.reader === p.person;
  const sections: ProfileSection[] = [];
  const empty: string[] = [];
  const counts = { facts: 0, confirmed: 0, guessed: 0, external: 0, other: 0 };
  for (const facet of PROFILE_FACETS) {
    const s = p.facets[facet];
    const rows = [...s.confirmed, ...s.guessed, ...s.external].map(factRow);
    counts.confirmed += s.confirmed.length;
    counts.guessed += s.guessed.length;
    counts.external += s.external.length;
    counts.facts += rows.length;
    if (rows.length === 0) empty.push(facet);
    else sections.push({ facet, rows });
  }
  const other = [...p.unfaceted.semantic, ...p.unfaceted.episodic, ...p.unfaceted.procedural].map(
    otherRow,
  );
  counts.other = other.length;
  const omitted = p.budget.omitted;
  const budget = `${p.budget.used} of ${p.budget.limit} characters${
    omitted === null ? "" : `, ${omitted === 0 ? "nothing" : omitted} left out`
  }`;
  return {
    heading: `twin profile of ${p.person} as ${p.reader}`,
    sections,
    empty,
    other,
    counts,
    budget,
    leftOut: (p.budget.left_out ?? []).map((l) => ({ itemId: l.item_id, reason: l.reason })),
    own,
  };
}

/** A row on one line: `confirmed  key: value  (kind, since ..., rule)`. */
export const profileRowText = (r: ProfileRow) =>
  `${r.standing.padEnd(9)}  ${r.label}: ${r.value}  (${r.kind}, ${r.validity}, ${r.policy_id}, ${r.itemId})`;

/** The profile as text lines, as `engram twin profile` prints it. */
export function profileLines(p: TwinProfile): string[] {
  const v = profileView(p);
  const c = v.counts;
  const lines = [
    `${v.heading} at ${p.at}, read ${p.read_id}`,
    `${c.facts} fact${c.facts === 1 ? "" : "s"} (${c.confirmed} confirmed, ${c.guessed} guessed, ${c.external} external), ${c.other} other item${c.other === 1 ? "" : "s"}; ${v.budget}`,
  ];
  for (const s of v.sections) {
    lines.push("", s.facet);
    for (const r of s.rows) lines.push(`  ${profileRowText(r)}`);
  }
  if (v.empty.length > 0) lines.push("", `nothing under ${v.empty.join(", ")}`);
  if (v.other.length > 0) {
    lines.push("", "not facts, by class");
    for (const r of v.other) lines.push(`  ${profileRowText(r)}`, `    ${r.problem}`);
  }
  if (v.own && v.leftOut.length > 0) {
    lines.push("", "left out (shown to you only)");
    for (const l of v.leftOut) lines.push(`  ${l.itemId}: ${l.reason}`);
  }
  return lines;
}

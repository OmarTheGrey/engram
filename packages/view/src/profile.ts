// The twin profile as every surface shows it (card TW6): `engram twin
// profile`'s text, the terminal interface's profile screen and the
// inspector's profile panel on a person lane, from POST /twin/profile's
// answer. Pure: it groups and labels what the plane already decided the
// viewer may see (AGENTS.md rule 1), and decides nothing. Each fact keeps
// the standing the plane gave it (confirmed, adopted, guessed, external),
// shown apart with its count; the person's notes (no facet) have their own
// heading and no standing word; the person's own candidates, waiting for
// them, are a group of their own, each with its proposal (card TW7): what
// accepting it would do to its slot, naming the facts it would replace.
// Card TW10's full profile screen, with its corrections, builds on it.
import type { TwinProfile } from "@engram/sdk";

type Entry = TwinProfile["facets"]["identity"]["confirmed"][number];
type Other = TwinProfile["unfaceted"]["semantic"][number];
type Waiting = NonNullable<TwinProfile["waiting"]>[number];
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

/** The four standings in the order a profile shows them, with what each means in a line. */
export const PROFILE_STANDINGS = ["confirmed", "adopted", "guessed", "external"] as const;
export const STANDING_WORDS: Readonly<Record<Standing, string>> = {
  confirmed: "the person's own: written through the plane, or accepted",
  adopted: "found in a store folder, not confirmed by the person",
  guessed: "a model's guess",
  external: "someone else's words",
};

/** One row of the profile: a fact, a note, or a candidate waiting for the person. */
export interface ProfileRow {
  itemId: string;
  /** The fact's key; a note's or a candidate's class. */
  label: string;
  /** The value or content, on one line. */
  value: string;
  /** A fact's standing; null for a note and a candidate, which are shown under their own heading. */
  standing: Standing | null;
  kind: Entry["kind"];
  /** The item's scope, named when it is not the person's own scope. */
  scope: string | null;
  /** Its start by its day, its end in full: "since 2026-11-01", "2026-11-01 to 2026-12-01T00:00:00.000Z". */
  validity: string;
  /** The window itself, so a page can keep its exact times. */
  valid_from: string;
  valid_to: string | null;
  /** The rule that admitted it to the viewer; null for a candidate, which no read admitted. */
  policy_id: string | null;
  /** Why it is no fact; absent for a fact. */
  problem?: string;
  /**
   * A waiting candidate's proposal for its slot, in a line (card TW7): what
   * it would append, replace or restate, and whether accepting it is
   * possible; absent otherwise.
   */
  proposal?: string;
  /**
   * A guess of the twin's (a guessed fact, or a note whose standing is
   * guessed): what its person may confirm as their own (card TW8); absent
   * otherwise.
   */
  guess?: true;
  /** A fact's line about the twin's guesses it corrected (card TW7's review fix pass); absent otherwise. */
  corrects?: string;
  /** A fact's line about the twin's guess it states as the person's own (card TW8); absent otherwise. */
  confirms?: string;
}

export interface ProfileSection {
  facet: string;
  /** Rows in standing order: confirmed, adopted, guessed, external. */
  rows: ProfileRow[];
}

export interface ProfileView {
  /** "twin profile of person:dana as person:sam". */
  heading: string;
  /** The facets that hold a fact, in order; the empty ones are named in `empty`. */
  sections: ProfileSection[];
  empty: string[];
  /** The person's notes: items with no facet, by class in order. */
  notes: ProfileRow[];
  /** The person's own candidates, waiting for them; empty for anyone else. */
  waiting: ProfileRow[];
  counts: {
    facts: number;
    confirmed: number;
    adopted: number;
    guessed: number;
    external: number;
    notes: number;
    waiting: number;
  };
  /** The budget in words, with how many of the viewer's own items were not listed. */
  budget: string;
  /** What the budget left out, each with its reason: the person's only; empty for anyone else. */
  leftOut: { itemId: string; reason: string }[];
  /** The person scope's items another principal owns: the person's only; empty for anyone else. */
  notOwned: { itemId: string; reason: string }[];
  /** Whether the viewer is the person. */
  own: boolean;
}

const day = (ts: string) => ts.slice(0, 10);
const validity = (from: string, to: string | null) =>
  to === null ? `since ${day(from)}` : `${day(from)} to ${to}`;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (c: string | Record<string, unknown>) =>
  oneLine(typeof c === "string" ? c : JSON.stringify(c));

/** A row of the profile, its scope named when it is not the person's own. */
function rowOf(p: TwinProfile, e: Entry | Other): ProfileRow {
  const base = {
    itemId: e.item_id,
    kind: e.kind,
    scope: e.scope === p.person ? null : e.scope,
    validity: validity(e.valid_from, e.valid_to),
    valid_from: e.valid_from,
    valid_to: e.valid_to,
    policy_id: e.policy_id,
  };
  return "key" in e
    ? {
        ...base,
        label: e.key,
        value: oneLine(typeof e.value === "string" ? e.value : e.value.join("; ")),
        standing: e.standing,
        ...(e.corrects.length === 0
          ? {}
          : { corrects: `corrects the twin's guess ${e.corrects.join(", ")}` }),
        // Card TW8: the guess a confirmation states as the person's own.
        ...(e.confirms === undefined || e.confirms.length === 0
          ? {}
          : { confirms: `confirms the twin's guess ${e.confirms.join(", ")}` }),
      }
    : {
        ...base,
        label: e.class,
        value: text(e.content),
        standing: null,
        problem: e.problem,
        ...(e.standing === "guessed" ? { guess: true as const } : {}),
      };
}

/** A waiting candidate's proposal in a line (card TW7), naming each fact it would replace and its value. */
export function proposalText(proposal: NonNullable<Waiting["proposal"]>): string {
  const value = (v: string | string[]) => oneLine(typeof v === "string" ? v : v.join("; "));
  if (proposal.action === "update") {
    const ids = proposal.replaces.map((r) => r.item_id).join(", ");
    return `update: would replace ${proposal.replaces.map((r) => `${r.item_id} (${value(r.value)}, ${r.kind})`).join(", ")}; it cannot be accepted as it stands: write the new value yourself, which ends ${ids} and answers this proposal`;
  }
  if (proposal.action === "abort")
    return `abort: ${proposal.same_as?.item_id ?? "the slot"} holds this value already; nothing to accept`;
  return "append: adds to its slot beside its facts, replacing nothing; accepting it lands it as it is";
}

function waitingRow(p: TwinProfile, e: Waiting): ProfileRow {
  return {
    ...(e.proposal === null ? {} : { proposal: proposalText(e.proposal) }),
    itemId: e.item_id,
    label: e.facet === null ? e.class : e.facet,
    value: text(e.content),
    standing: null,
    kind: e.kind,
    scope: e.scope === p.person ? null : e.scope,
    validity: validity(e.valid_from, e.valid_to),
    valid_from: e.valid_from,
    valid_to: e.valid_to,
    policy_id: null,
  };
}

/** The profile as a surface shows it. */
export function profileView(p: TwinProfile): ProfileView {
  const own = p.reader === p.person;
  const sections: ProfileSection[] = [];
  const empty: string[] = [];
  const counts = {
    facts: 0,
    confirmed: 0,
    adopted: 0,
    guessed: 0,
    external: 0,
    notes: 0,
    waiting: 0,
  };
  for (const facet of PROFILE_FACETS) {
    const s = p.facets[facet];
    const rows = PROFILE_STANDINGS.flatMap((st) => {
      counts[st] += s[st].length;
      return s[st].map((e) => rowOf(p, e));
    });
    counts.facts += rows.length;
    if (rows.length === 0) empty.push(facet);
    else sections.push({ facet, rows });
  }
  const notes = [...p.unfaceted.semantic, ...p.unfaceted.episodic, ...p.unfaceted.procedural].map(
    (e) => rowOf(p, e),
  );
  const waiting = (p.waiting ?? []).map((e) => waitingRow(p, e));
  counts.notes = notes.length;
  counts.waiting = waiting.length;
  const b = p.budget;
  const budget = `${b.used} of ${b.limit} characters, ${
    b.omitted === 0
      ? "nothing omitted"
      : `${b.omitted} omitted${b.cut === 0 ? "" : ` (${b.cut} cut by the read limit)`}`
  }`;
  return {
    heading: `twin profile of ${p.person} as ${p.reader}`,
    sections,
    empty,
    notes,
    waiting,
    counts,
    budget,
    leftOut: (b.left_out ?? []).map((l) => ({ itemId: l.item_id, reason: l.reason })),
    notOwned: (p.not_owned ?? []).map((l) => ({ itemId: l.item_id, reason: l.reason })),
    own,
  };
}

/**
 * The first of the twin's guesses the viewer's own profile lists, by facet:
 * what a Confirm a guess action offers first (card TW8); undefined on anyone
 * else's profile or when none is listed.
 */
export function firstGuess(v: ProfileView): string | undefined {
  return profileGuesses(v)[0]?.itemId;
}

/**
 * Every guess the viewer's own profile lists, facts by facet then notes, each
 * with its words on one line (card TW8's review, finding 9): what a confirm
 * action offers, so the person sees the words before they make them theirs.
 * Empty on anyone else's profile.
 */
export function profileGuesses(v: ProfileView): { itemId: string; label: string; words: string }[] {
  if (!v.own) return [];
  const rows = [...v.sections.flatMap((s) => s.rows), ...v.notes].filter(
    (r) => r.standing === "guessed" || r.guess === true,
  );
  return rows.map((r) => ({ itemId: r.itemId, label: r.label, words: r.value }));
}

/** The counts on one line: facts by standing, notes, and what waits for the person. */
export function profileCounts(v: ProfileView): string {
  const c = v.counts;
  return `${c.facts} fact${c.facts === 1 ? "" : "s"} (${c.confirmed} confirmed, ${c.adopted} adopted, ${c.guessed} guessed, ${c.external} external), ${c.notes} note${c.notes === 1 ? "" : "s"}${v.own ? `, ${c.waiting} waiting for you` : ""}`;
}

/** A row on one line: `confirmed  key: value  (kind, since ..., rule, id)`. */
export const profileRowText = (r: ProfileRow) =>
  `${(r.standing ?? "").padEnd(9)}  ${r.label}: ${r.value}  (${r.kind}${r.scope === null ? "" : `, in ${r.scope}`}, ${r.validity}${r.policy_id === null ? "" : `, ${r.policy_id}`}, ${r.itemId}${r.corrects === undefined ? "" : `; ${r.corrects}`}${r.confirms === undefined ? "" : `; ${r.confirms}`})`;

/** The profile as text lines, as `engram twin profile` prints it. */
export function profileLines(p: TwinProfile): string[] {
  const v = profileView(p);
  const lines = [`${v.heading} at ${p.at}, read ${p.read_id}`, `${profileCounts(v)}; ${v.budget}`];
  for (const s of v.sections) {
    lines.push("", s.facet);
    for (const r of s.rows) lines.push(`  ${profileRowText(r)}`);
  }
  if (v.empty.length > 0) lines.push("", `nothing under ${v.empty.join(", ")}`);
  if (v.notes.length > 0) {
    lines.push("", "notes, no facet");
    for (const r of v.notes) lines.push(`  ${profileRowText(r).trimStart()}`, `    ${r.problem}`);
  }
  if (v.waiting.length > 0) {
    lines.push("", "waiting for you: your own candidates, not yet accepted");
    for (const r of v.waiting)
      lines.push(
        `  ${profileRowText(r).trimStart()}`,
        ...(r.proposal === undefined ? [] : [`    ${r.proposal}`]),
      );
  }
  if (v.leftOut.length > 0) {
    lines.push("", "left out by the budget (shown to you only)");
    for (const l of v.leftOut) lines.push(`  ${l.itemId}: ${l.reason}`);
  }
  if (v.notOwned.length > 0) {
    lines.push("", "in your person scope, owned by someone else (shown to you only)");
    for (const l of v.notOwned) lines.push(`  ${l.itemId}: ${l.reason}`);
  }
  return lines;
}

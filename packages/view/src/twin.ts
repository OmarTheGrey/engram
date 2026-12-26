// The twin profile screen (card TW10, ADR 0063 decisions 1 and 5): "what my
// twin holds about me", by facet, confirmed apart from guessed, each line
// with its source and who can read it, and the acts the person can make on
// it from the screen: correct (a keyed write that supersedes the fact, card
// TW7's POST /twin/facts), retire (the item's next version retired, POST
// /items, as `engram write --file` writes it), confirm a guess as their own
// (card TW8's POST /twin/confirm) and withhold or release (card TW11's POST
// /withhold and /withhold/release). The inspector's page and the terminal
// interface's screen draw this one view.
//
// Pure, like the rest of @engram/view: it arranges what the plane answered
// (POST /twin/profile, POST /who-can-read/item for each line, POST
// /withholds for the person's own) and decides nothing. Which acts a line
// offers is an affordance, not a rule: the plane decides each act when it is
// made, and a refusal comes back with its rule and reason, which the screen
// shows as it came (twinOutcome). The request bodies built here are what the
// plain commands send; the next version of a retire is assembled from the
// item the plane returned, as `engram write --file` assembles it.
import type {
  MemoryItem,
  TwinConfirmResponse,
  TwinFactResponse,
  TwinProfileResponse,
  WhoCanReadAnswer,
  WithholdChangeResponse,
  WithholdListResponse,
  WriteResponse,
} from "@engram/sdk";
import {
  PROFILE_FACETS,
  PROFILE_STANDINGS,
  type ProfileRow,
  profileView,
  STANDING_WORDS,
  type Standing,
} from "./profile.ts";

type Profile = TwinProfileResponse["profile"];
type FactEntry = Profile["facets"]["identity"]["confirmed"][number];
type Kind = FactEntry["kind"];
type Held = WithholdListResponse["withholds"][number];

// The route (card TW10): `#/twin` is the viewer's own profile, `#/twin/<person>` anyone's.

/** The location hash of the twin profile screen: the viewer's own, or a person's. */
export const TWIN_HASH = "#/twin";
export const twinHref = (person?: string) =>
  person === undefined ? TWIN_HASH : `${TWIN_HASH}/${encodeURIComponent(person)}`;

/** The person a twin profile hash names (null for the viewer's own), or undefined for another page. */
export function parseTwinRoute(hash: string): { person: string | null } | undefined {
  if (hash === TWIN_HASH || hash === `${TWIN_HASH}/`) return { person: null };
  const match = /^#\/twin\/([^/]+)$/.exec(hash);
  if (match === null) return undefined;
  try {
    return { person: decodeURIComponent(match[1] as string) };
  } catch {
    return undefined;
  }
}

/** The acts a line of the person's own profile offers, each one route call the plane decides. */
export const TWIN_ACTS = ["correct", "retire", "confirm", "withhold", "release"] as const;
export type TwinAct = (typeof TWIN_ACTS)[number];

/** Each act in a few words: what the button says and what it does, the route it calls named. */
export const TWIN_ACT_WORDS: Readonly<
  Record<TwinAct, { label: string; does: string; route: string }>
> = {
  correct: {
    label: "Correct",
    does: "write the right value: a new fact of yours that ends this one (its grants are not carried over)",
    route: "POST /twin/facts",
  },
  retire: {
    label: "Retire",
    does: "write this item's next version retired: no read returns it again; it cannot be undone",
    route: "POST /items",
  },
  confirm: {
    label: "Confirm as mine",
    does: "state the twin's guess as your own: a new fact of yours, which you can then share; the guess is retired",
    route: "POST /twin/confirm",
  },
  withhold: {
    label: "Withhold",
    does: "keep it from every reader but you, whatever grant names them, until you release it",
    route: "POST /withhold",
  },
  release: {
    label: "Release",
    does: "lift the withhold: every reader your grants and the policy admit reads it again",
    route: "POST /withhold/release",
  },
};

/** One reader of a line, as the plane named it to the viewer. */
export interface TwinReader {
  /** Who: "you", a scope's members, or a grantee. */
  who: string;
  /** How: "member", or the grant's words with its expiry. */
  how: string;
  kind: "members" | "grant";
  /** The rule or grant that admits them. */
  policyId: string;
  /** The plane's sentence, carried as it came. */
  reason: string;
}

/** Who can read one line, from POST /who-can-read/item as the viewer. */
export interface TwinReaders {
  /** One line: "only you", "you and person:sam (grant until 2026-12-31T00:00:00.000Z)". */
  summary: string;
  readers: TwinReader[];
  /** Whether a reader other than the person (a grantee, another scope's members) reads it now. */
  shared: boolean;
  /** Why nobody but the owner reads it now (a withhold, a pause), with its rule; null when open. */
  closed: { policyId: string; reason: string } | null;
  /** The owner's grants that admit nobody now, each with why, as the plane gave them. */
  dormant: WhoCanReadAnswer["dormant"];
  /** The viewer is shown only the grants naming it (a grantee); its owner sees them all. */
  yoursOnly: boolean;
}

/** A withhold that holds a line back, as POST /withholds listed it to its person. */
export interface TwinWithheld {
  id: string;
  /** "this item", "facet people", "a pause". */
  what: string;
  until: string | null;
  level: string;
  /** Lifted from this screen (an item's or a facet's), or on the withhold screen (a pause: resume). */
  releasable: boolean;
}

/** One line of the profile screen: a fact, a note or a candidate waiting for the person. */
export interface TwinLine {
  itemId: string;
  version: number;
  /** The facet a fact is filed under; null for a note and a candidate that is no fact. */
  facet: string | null;
  /** The fact's key, or a note's class. */
  label: string;
  /** The value on one line; a list joined by "; ". */
  value: string;
  /** A list-valued fact's entries, else the value alone. */
  values: string[];
  standing: Standing | null;
  /** "confirmed", "guessed", ... or "note", "waiting". */
  badge: string;
  /** Where its words came from, in a line, from its provenance kind and standing. */
  source: string;
  kind: Kind;
  /** The scope, named when it is not the person's own. */
  scope: string | null;
  validity: string;
  /** The window itself, so a page can keep its exact times. */
  valid_from: string;
  valid_to: string | null;
  /** The rule that admitted it to the viewer; null for a candidate. */
  policyId: string | null;
  /** The grants the read used to admit it to the viewer. */
  grantsUsed: string[];
  /** Further lines: what it corrected or confirms, why it is no fact, a proposal. */
  notes: string[];
  /** Who can read it, once asked; null before. */
  readers: TwinReaders | null;
  /** The withholds holding it back, on the person's own screen. */
  withheld: TwinWithheld[];
  /** The acts the line offers the viewer, in order. */
  acts: TwinAct[];
  group: "fact" | "note" | "waiting";
}

export interface TwinSection {
  facet: string;
  lines: TwinLine[];
}

export interface TwinScreenView {
  person: string;
  viewer: string;
  own: boolean;
  /** "Your twin" or "person:dana's twin, as you may see it". */
  heading: string;
  /** "8 lines: 5 confirmed, 2 guessed, 1 note; 2 waiting for you". */
  counts: string;
  standings: { standing: Standing; count: number; words: string }[];
  sections: TwinSection[];
  /** The facets with nothing the viewer may see. */
  empty: string[];
  notes: TwinLine[];
  waiting: TwinLine[];
  /** Everyone besides the person who reads part of the profile now, with how many lines each. */
  audience: { who: string; lines: number }[];
  /** How many lines are held back by a withhold or a pause now. */
  withheldCount: number;
  paused: boolean;
  budget: string;
  readId: string;
  /** The time validity was judged at, when it is not the read's own time. */
  asOf: string | null;
}

/** The words of a line's source: who wrote it, from the kind the plane recorded and its standing. */
export function sourceWords(kind: Kind, standing: Standing | null, own: boolean): string {
  const you = own ? "you" : "the person";
  if (standing === "guessed")
    return kind === "compaction"
      ? `a model's summary: the twin's guess, not ${own ? "yours" : "the person's"} until confirmed`
      : `the twin's guess: an agent wrote it, not ${own ? "you" : "the person"}`;
  if (standing === "adopted") return "found in a store folder: not confirmed";
  if (standing === "external") return "someone else's words";
  switch (kind) {
    case "user":
      return own ? "your own words" : "the person's own words";
    case "import":
      return `imported by ${you}`;
    case "document":
      return `from a document ${you} gave`;
    case "tool":
      return "a tool's output";
    default:
      return `source ${kind}`;
  }
}

/** Who can read a line, labelled for the viewer from the plane's answer. */
export function twinReaders(a: WhoCanReadAnswer, viewer: string, person: string): TwinReaders {
  const readers: TwinReader[] = a.readers.map((r) =>
    r.kind === "members"
      ? {
          who: r.scope === viewer ? "you" : r.scope === person ? person : `members of ${r.scope}`,
          how: r.scope === viewer || r.scope === person ? "owner" : `member, reading as ${r.level}`,
          kind: "members",
          policyId: r.policy_id,
          reason: r.reason,
        }
      : {
          who: r.to === viewer ? "you" : r.to,
          // The full time: a day alone reads as good through that day, which a grant ending at its start is not.
          how:
            r.grant_detail.expires == null
              ? "grant with no expiry"
              : `grant until ${r.grant_detail.expires}`,
          kind: "grant",
          policyId: r.policy_id,
          reason: r.reason,
        },
  );
  const closed =
    a.closed === null ? null : { policyId: a.closed.policy_id, reason: a.closed.reason };
  // The person reads their own twin; anyone else who reads a line shares it, the viewer included.
  const owner = (r: TwinReader) => r.who === person || (r.who === "you" && viewer === person);
  const shared = readers.some((r) => !owner(r));
  const others = readers.filter((r) => r.who !== "you");
  let summary: string;
  if (!a.answered) summary = "not told to you";
  else if (closed !== null) summary = viewer === person ? "only you: held back" : "held back";
  else if (readers.length === 0) summary = "nobody now";
  else if (others.length === 0) summary = "only you";
  else {
    const named = others.map((r) => (r.kind === "grant" ? `${r.who} (${r.how})` : r.who));
    const youRead = readers.some((r) => r.who === "you");
    summary = `${youRead ? "you, " : ""}${named.join(", ")}`;
  }
  return {
    summary,
    readers,
    shared,
    closed,
    dormant: a.dormant,
    yoursOnly: a.grants_shown === "yours",
  };
}

/** The withholds that hold back one line, from POST /withholds, matched by its id or facet. */
function heldBack(rows: readonly Held[], itemId: string, facet: string | null): TwinWithheld[] {
  return rows
    .filter(
      (w) =>
        w.in_force &&
        (w.target === "pause" ||
          (w.target === "item" && w.item_id === itemId) ||
          (w.target === "facet" && facet !== null && w.facet === facet)),
    )
    .map((w) => ({
      id: w.id,
      what:
        w.target === "pause" ? "a pause" : w.target === "facet" ? `facet ${w.facet}` : "this item",
      until: w.until ?? null,
      level: w.level,
      releasable: w.target !== "pause",
    }));
}

/**
 * The acts a line offers: on the person's own profile only, read as it holds
 * now (an act is made now, so a profile read as of another time offers none,
 * card TW10's fix pass); the plane decides each.
 */
function actsOf(line: Omit<TwinLine, "acts">, own: boolean, now: boolean): TwinAct[] {
  if (!own || !now || line.group === "waiting") return [];
  const acts: TwinAct[] = [];
  if (line.facet !== null) acts.push("correct");
  acts.push("retire");
  if (line.standing === "guessed" || line.badge === "guessed") acts.push("confirm");
  // A withhold holds back an item of the person's own person scope (card TW11).
  if (line.withheld.some((w) => w.releasable)) acts.push("release");
  else if (line.scope === null && line.withheld.length === 0) acts.push("withhold");
  return acts;
}

/** The entries of a profile, by id, for the fields the shared ProfileRow leaves out. */
function entriesOf(p: Profile) {
  const out = new Map<string, { version: number; grants: string[]; values: string[] }>();
  for (const facet of PROFILE_FACETS)
    for (const standing of PROFILE_STANDINGS)
      for (const e of p.facets[facet][standing])
        out.set(e.item_id, {
          version: e.version,
          grants: e.grants_used,
          values: typeof e.value === "string" ? [e.value] : e.value,
        });
  for (const e of [...p.unfaceted.semantic, ...p.unfaceted.episodic, ...p.unfaceted.procedural])
    out.set(e.item_id, { version: e.version, grants: e.grants_used, values: [] });
  for (const e of p.waiting ?? [])
    out.set(e.item_id, { version: e.version, grants: [], values: [] });
  return out;
}

/**
 * The profile screen's view: the profile as the plane answered it, each line
 * with who can read it (once asked) and what holds it back, and the acts it
 * offers the viewer.
 */
export function twinScreen(
  answer: TwinProfileResponse,
  extras: {
    readers?: ReadonlyMap<string, WhoCanReadAnswer>;
    withholds?: WithholdListResponse | null;
  } = {},
): TwinScreenView {
  const p = answer.profile;
  const v = profileView(p);
  const own = v.own;
  const now = p.valid_at === p.at;
  const entries = entriesOf(p);
  const held = own && extras.withholds?.answered === true ? extras.withholds.withholds : [];
  const lineOf = (r: ProfileRow, group: TwinLine["group"], facet: string | null): TwinLine => {
    const e = entries.get(r.itemId);
    const readers = extras.readers?.get(r.itemId);
    const badge =
      r.standing ?? (group === "waiting" ? "waiting" : r.guess === true ? "guessed" : "note");
    const base: Omit<TwinLine, "acts"> = {
      itemId: r.itemId,
      version: e?.version ?? 1,
      facet,
      label: r.label,
      value: r.value,
      values: e?.values.length ? e.values : [r.value],
      standing: r.standing,
      badge,
      source: sourceWords(r.kind, r.standing ?? (r.guess === true ? "guessed" : null), own),
      kind: r.kind,
      scope: r.scope,
      validity: r.validity,
      valid_from: r.valid_from,
      valid_to: r.valid_to,
      policyId: r.policy_id,
      grantsUsed: e?.grants ?? [],
      notes: [r.corrects, r.confirms, r.problem, r.proposal].filter(
        (n): n is string => n !== undefined,
      ),
      readers: readers === undefined ? null : twinReaders(readers, p.reader, p.person),
      withheld: heldBack(held, r.itemId, facet),
      group,
    };
    return { ...base, acts: actsOf(base, own, now) };
  };
  const sections = v.sections.map((s) => ({
    facet: s.facet,
    lines: s.rows.map((r) => lineOf(r, "fact", s.facet)),
  }));
  const notes = v.notes.map((r) => lineOf(r, "note", null));
  const waiting = (p.waiting ?? []).map((w, i) => {
    const r = v.waiting[i] as ProfileRow;
    return lineOf(r, "waiting", w.facet);
  });
  const all = [...sections.flatMap((s) => s.lines), ...notes];
  const audience = new Map<string, number>();
  for (const l of all)
    for (const who of new Set(
      (l.readers?.closed === null ? (l.readers?.readers ?? []) : [])
        .filter((r) => r.who !== "you" && r.who !== p.person)
        .map((r) => r.who),
    ))
      audience.set(who, (audience.get(who) ?? 0) + 1);
  const c = v.counts;
  const parts = [
    `${c.confirmed} confirmed`,
    ...(c.adopted > 0 ? [`${c.adopted} adopted`] : []),
    `${c.guessed} guessed`,
    ...(c.external > 0 ? [`${c.external} external`] : []),
    `${c.notes} note${c.notes === 1 ? "" : "s"}`,
  ];
  const lines = c.facts + c.notes;
  return {
    person: p.person,
    viewer: p.reader,
    own,
    heading: own ? "Your twin" : `${p.person}'s twin, as you may see it`,
    counts: `${lines} line${lines === 1 ? "" : "s"}: ${parts.join(", ")}${own ? `; ${c.waiting} waiting for you` : ""}`,
    standings: (["confirmed", "adopted", "guessed", "external"] as const).map((st) => ({
      standing: st,
      count: c[st],
      words: STANDING_WORDS[st],
    })),
    sections,
    empty: v.empty,
    notes,
    waiting,
    audience: [...audience].map(([who, n]) => ({ who, lines: n })),
    withheldCount: all.filter((l) => l.withheld.length > 0 || l.readers?.closed != null).length,
    paused: own && extras.withholds?.paused === true,
    budget: v.budget,
    readId: p.read_id,
    asOf: p.valid_at === p.at ? null : p.valid_at,
  };
}

/** Every line of the screen in its order: facts by facet, then notes, then what waits. */
export const twinLines = (v: TwinScreenView): TwinLine[] => [
  ...v.sections.flatMap((s) => s.lines),
  ...v.notes,
  ...v.waiting,
];

/** The lines whose readers the screen asks the plane about: every fact and note, not a candidate. */
export const askedLines = (v: TwinScreenView): TwinLine[] =>
  twinLines(v).filter((l) => l.group !== "waiting");

// The request bodies, without the actor, which the surface adds as the person at a screen.

/**
 * A correction's keyed write (card TW7, POST /twin/facts): the line's facet
 * and key with the value typed. A list-valued fact takes one entry a line.
 * A problem in words when there is nothing to write.
 */
export function correctionOf(
  line: Pick<TwinLine, "facet" | "label" | "values">,
  typed: string,
): { fact: { facet: string; key: string; value: string | string[] } } | string {
  if (line.facet === null) return "only a fact (a facet and a key) is corrected by a keyed write";
  const entries = typed
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
  if (entries.length === 0) return "type the right value first";
  const list = line.values.length > 1 || entries.length > 1;
  return {
    fact: { facet: line.facet, key: line.label, value: list ? entries : (entries[0] as string) },
  };
}

/**
 * The next version of an item, retired: what `engram write --file` sends to
 * POST /items for a retire. Assembled from the item the plane returned to
 * the viewer; the write gate decides it.
 */
export function retiredVersion(item: MemoryItem): MemoryItem {
  const { explanation: _drop, ...rest } = item as MemoryItem & { explanation?: unknown };
  return { ...rest, status: "retired", version: item.version + 1, store_ref: null } as MemoryItem;
}

/**
 * A retire's next version from the item the plane returned now, or why not:
 * refused when the plane returned none, or when it is not the version the
 * screen showed (card TW10's fix pass). The write gate refuses only a version
 * below the stored one, so a retire written from a stale read would put the
 * older content back under the next version; this check is the screen's
 * guard on what it read, not a rule of the plane's.
 */
export function retireOf(
  line: Pick<TwinLine, "itemId" | "version">,
  item: MemoryItem | null,
): MemoryItem | string {
  if (item === null)
    return `not retired: the plane returned no item ${line.itemId} to you now; read the profile again`;
  if (item.version !== line.version)
    return `not retired: ${line.itemId} changed since you read it (version ${item.version} now, ${line.version} shown); read the profile again`;
  return retiredVersion(item);
}

/** What an act did, as the screen shows it: the plane's decision, rule and reason, and the event. */
export interface TwinOutcome {
  act: TwinAct;
  itemId: string;
  decision: string;
  policyId: string;
  /** The plane's message or reason, verbatim. */
  reason: string;
  eventId: string | null;
  /** The item the act made or changed, when it made one (a correction's or a confirmation's new fact). */
  madeId: string | null;
}

/** A keyed write's outcome (card TW7). */
export function correctOutcome(itemId: string, r: TwinFactResponse): TwinOutcome {
  return {
    act: "correct",
    itemId,
    decision: r.event?.decision ?? (r.outcome === "unchanged" ? "allow" : r.outcome),
    policyId: r.event?.policy_id ?? "-",
    reason: r.message,
    eventId: r.event?.id ?? null,
    madeId: r.item?.id ?? null,
  };
}

/** A retire's outcome: the write event of the next version. */
export function retireOutcome(itemId: string, r: WriteResponse): TwinOutcome {
  return {
    act: "retire",
    itemId,
    decision: r.event.decision,
    policyId: r.event.policy_id,
    reason:
      r.event.decision === "allow" && r.item?.status === "retired"
        ? `retired: version ${r.item.version} of ${itemId} is retired; ${r.event.reason}`
        : r.event.reason,
    eventId: r.event.id,
    madeId: null,
  };
}

/** A confirmation's outcome (card TW8). */
export function confirmOutcome(itemId: string, r: TwinConfirmResponse): TwinOutcome {
  return {
    act: "confirm",
    itemId,
    decision: r.decision,
    policyId: r.event?.policy_id ?? "-",
    reason: r.message,
    eventId: r.event?.id ?? null,
    madeId: r.item?.id ?? null,
  };
}

/** A withhold's or a release's outcome (card TW11): the change's one gate event. */
export function withholdOutcome(
  act: "withhold" | "release",
  itemId: string,
  r: WithholdChangeResponse,
): TwinOutcome {
  return {
    act,
    itemId,
    decision: r.decision,
    policyId: r.event.policy_id,
    reason: r.event.reason,
    eventId: r.event.id,
    madeId: null,
  };
}

/** The question a surface asks before an act, in a sentence: what it will do to the line. */
export function actQuestion(act: TwinAct, line: Pick<TwinLine, "label" | "value" | "itemId">) {
  const what = `${line.label}: ${line.value}`;
  switch (act) {
    case "correct":
      return `Correct "${what}"? Your new value becomes a fact of yours and ends this one (${line.itemId}); its grants are not carried over.`;
    case "retire":
      return `Retire "${what}" (${line.itemId})? Its next version is written retired and no read returns it again. This cannot be undone.`;
    case "confirm":
      return `State "${what}" as your own? It becomes a new fact of yours, which you can then share; the twin's guess ${line.itemId} is retired.`;
    case "withhold":
      return `Withhold "${what}" (${line.itemId})? Every reader but you is answered as if it was never shared, whatever grant names them, until you release it.`;
    case "release":
      return `Release "${what}" (${line.itemId})? Every reader your grants and the policy admit reads it again.`;
  }
}

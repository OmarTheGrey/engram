// The inspector's view logic (cards E8.5, E8.6 and E9.4; plan
// docs/tasks/gate-b-plan.md, decision 5): pure functions from what the API
// returned to what each view shows. No policy is decided here (AGENTS.md
// rule 1): lanes are what Plane.read returned to the viewer, the timeline is
// what visibleEvents gave, the explain view's counts are core's readCounts,
// carried by the explain route, and a grant change is decided by the plane
// (Plane.changeGrants), whose decision the grants editor shows. These
// functions only group, filter what is already visible, read a form, and label.
import type {
  Actor,
  EventAttestation,
  ExplainResponse,
  Explanation,
  Grant,
  GrantResponse,
  MemoryEvent,
  MemoryItem,
  ReadCounts,
  ReadResponse,
  WhoCanReadAnswer,
} from "@engram/sdk";
import { parseTwinRoute } from "./twin.ts";

export const LEVELS = ["person", "role", "team", "org"] as const;
export type Level = Actor["level"];

// The viewer picker.

/** Member scopes from the picker's text: split on commas and white space, trimmed, first occurrence kept. */
export function parseMemberships(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter((s) => s.length > 0))];
}

export const formatMemberships = (memberships: readonly string[]) => memberships.join(", ");

/**
 * The actor the picker names, or the reason it names none. The id and the
 * scopes are self-asserted (ADR 0027 decision 5); the server checks the
 * actor's shape and answers 400 for a malformed one.
 */
export function viewerFrom(id: string, level: string, memberships: string): Actor | string {
  const trimmed = id.trim();
  if (trimmed === "") return "the viewer needs an id, such as person:dana";
  if (!(LEVELS as readonly string[]).includes(level)) return `unknown level ${level}`;
  return { id: trimmed, level: level as Level, memberships: parseMemberships(memberships) };
}

// Scope lanes (card E8.5).

export interface LaneItem {
  id: string;
  content: string;
  class: MemoryItem["class"];
  status: MemoryItem["status"];
  provenance: MemoryItem["provenance"]["kind"];
  validity: string;
  rank: number | null;
  admittedBy: string | null;
  owner: string;
  /**
   * The grants the lanes show (card E9.4, review finding M2 of PR #44): the
   * item's grants as core's read returned them. Since card RD1 core gives
   * the owner every grant and anyone else only those naming it (visible.ts,
   * disclosedItem), so the inspector shows them as given and filters none.
   */
  grants: Grant[];
  /** Whether `grants` is every grant on the item, or only the viewer's own (shownGrants). */
  grantsShown: "all" | "yours";
}

/**
 * The grants to show `viewerId` on `item`, taken from core's answer (card
 * RD1, review finding 5): core already narrowed them (visible.ts), so they
 * are shown as given and none is filtered here (AGENTS.md rule 1). They are
 * labelled every grant only when core's rule gave every grant: the viewer is
 * the owner, and `complete` says the answer carried the item whole. For a
 * read that is when its explanation names no grant (core admits by scope
 * first, and its grants_used is empty unless a grant admitted the item: the
 * owner may then not read the scope, and was given only the grants naming
 * it); a grant change's answer is the owner's own and whole.
 */
export function shownGrants(
  item: Pick<MemoryItem, "grants" | "owner">,
  viewerId: string,
  complete: boolean,
): { grants: Grant[]; grantsShown: "all" | "yours" } {
  return {
    grants: [...item.grants],
    grantsShown: item.owner === viewerId && complete ? "all" : "yours",
  };
}

/** Whether a read's explanation says the item came whole: admitted by its scope, naming no grant (shownGrants). */
export const readWhole = (explanation: Pick<Explanation, "grants_used"> | undefined) =>
  explanation !== undefined && explanation.grants_used.length === 0;

export interface Lane {
  scope: string;
  /** The scope's level, read from its name: `person:<id>`, `role:<id>`, `team:<id>` or `org`. */
  kind: Level;
  /** Whether the viewer is a member of the scope; otherwise it was reached through a grant. */
  member: boolean;
  items: LaneItem[];
}

/** A scope's level, from its name. */
export const scopeKind = (scope: string): Level =>
  (scope === "org" ? "org" : scope.split(":")[0]) as Level;

export const contentText = (item: Pick<MemoryItem, "content">) =>
  typeof item.content === "string" ? item.content : JSON.stringify(item.content);

/** An item's validity window, as the lanes and the explain view print it. */
export function validityText(validity: { valid_from: string; valid_to: string | null }): string {
  return validity.valid_to === null
    ? `from ${validity.valid_from}`
    : `${validity.valid_from} to ${validity.valid_to}`;
}

/**
 * The lanes of one read the viewer made: a lane per member scope (empty ones
 * included, in the viewer's order), then a lane per other scope an item came
 * from (reached through a grant), sorted; items in the read's rank order.
 * Only the items the read returned appear: nothing is added from elsewhere.
 */
export function buildLanes(viewer: Pick<Actor, "id" | "memberships">, read: ReadResponse): Lane[] {
  const byId = new Map(read.explanations.map((e) => [e.item_id, e]));
  const lanes = new Map<string, Lane>();
  for (const scope of viewer.memberships)
    lanes.set(scope, { scope, kind: scopeKind(scope), member: true, items: [] });
  const ranked = [...read.items].sort(
    (a, b) => (byId.get(a.id)?.rank ?? Infinity) - (byId.get(b.id)?.rank ?? Infinity),
  );
  const others = [...new Set(ranked.map((i) => i.scope).filter((s) => !lanes.has(s)))].sort();
  for (const scope of others)
    lanes.set(scope, { scope, kind: scopeKind(scope), member: false, items: [] });
  for (const item of ranked) {
    const e = byId.get(item.id);
    lanes.get(item.scope)?.items.push({
      id: item.id,
      content: contentText(item),
      class: item.class,
      status: item.status,
      provenance: item.provenance.kind,
      validity: validityText(item),
      rank: e?.rank ?? null,
      admittedBy: e?.policy_id ?? null,
      owner: item.owner,
      ...shownGrants(item, viewer.id, readWhole(e)),
    });
  }
  return [...lanes.values()];
}

// Person versus role lanes (card E9.4, the twin profile, ADR 0021).

export type LaneGroupKey = "person" | "role" | "shared" | "granted";

export interface LaneGroup {
  key: LaneGroupKey;
  title: string;
  /** What the group holds, in one line. */
  note: string;
  lanes: Lane[];
}

/**
 * The lanes in the twin's groups: the viewer's person scope, the role scopes
 * it holds, the team and org scopes it is a member of, and the scopes it
 * reached only through a grant. The person and role groups are always
 * shown, empty or not, since the split is what the twin profile is about;
 * the other two only when they hold a lane. Lane order within a group is
 * buildLanes' order.
 */
export function laneGroups(lanes: readonly Lane[]): LaneGroup[] {
  const of = (key: LaneGroupKey) =>
    lanes.filter((l) =>
      key === "granted"
        ? !l.member
        : l.member && (key === "shared" ? l.kind === "team" || l.kind === "org" : l.kind === key),
    );
  const groups: LaneGroup[] = [
    {
      key: "person",
      title: "Person scope",
      note: "The viewer's own memory: no one else reads it without a grant.",
      lanes: of("person"),
    },
    {
      key: "role",
      title: "Role scopes",
      note: "The work memory of each role the viewer holds, handed to a successor at offboarding.",
      lanes: of("role"),
    },
    {
      key: "shared",
      title: "Team and org",
      note: "Shared scopes the viewer is a member of.",
      lanes: of("shared"),
    },
    {
      key: "granted",
      title: "Through a grant",
      note: "Items in scopes the viewer is not a member of, admitted by a live grant naming it.",
      lanes: of("granted"),
    },
  ];
  return groups.filter((g) => g.key === "person" || g.key === "role" || g.lanes.length > 0);
}

// The grants editor (card E9.4).

export const GRANT_CLASSES = ["episodic", "semantic", "procedural"] as const;
export const GRANT_MODES = ["read", "read_write"] as const;

/**
 * What the grants editors say about a grant's expiry (card E2.21): the twin
 * and knowledge profiles turn ADR 0034's cap on. Words only; the plane
 * decides, and a refusal is shown as the answer carries it.
 */
export const GRANT_EXPIRY_NOTE =
  "The twin and knowledge profiles take an expiry at most 365 days after the change; a later one is refused, never shortened.";
/** The same, short enough for the terminal editor's hint. */
export const GRANT_EXPIRY_HINT = "max 365 days (twin, knowledge); a UTC date or time";

/** The add-grant form as typed: an empty class or expiry means none. */
export interface GrantDraft {
  to: string;
  class: string;
  mode: string;
  expires: string;
}

export const EMPTY_DRAFT: GrantDraft = { to: "", class: "semantic", mode: "read", expires: "" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * The grant a draft names, or why it names none. Only the form is read here:
 * a date becomes midnight UTC, a timestamp must be UTC with a Z, and an empty
 * class or expiry is left out. Whether the grant is acceptable (a principal
 * or a prefixed pattern, a class, an expiry in the future) is the plane's
 * decision, recorded as an event either way; the editor shows it.
 */
export function grantFrom(draft: GrantDraft): Grant | string {
  const to = draft.to.trim();
  if (to === "") return "a grant names who it is for, such as person:sam";
  if (draft.class !== "" && !(GRANT_CLASSES as readonly string[]).includes(draft.class))
    return `unknown class ${draft.class}`;
  if (!(GRANT_MODES as readonly string[]).includes(draft.mode)) return `unknown mode ${draft.mode}`;
  const typed = draft.expires.trim();
  let expires: string | undefined;
  if (typed === "") expires = undefined;
  else if (DATE.test(typed)) expires = `${typed}T00:00:00Z`;
  else if (INSTANT.test(typed)) expires = typed;
  else return "the expiry is a UTC date (2026-12-01) or timestamp (2026-12-01T00:00:00Z)";
  return {
    to,
    ...(draft.class === "" ? {} : { class: draft.class as NonNullable<Grant["class"]> }),
    mode: draft.mode as Grant["mode"],
    ...(expires === undefined ? {} : { expires }),
  };
}

/** A grant as the editor lists it. */
export function grantLabel(g: Grant): string {
  const until = g.expires === undefined ? "no expiry" : `until ${g.expires}`;
  return `${g.to}: ${g.class ?? "any class"}, ${g.mode}, ${until}`;
}

/** What the editor says about the plane's decision on a change. */
export interface GrantOutcome {
  itemId: string;
  decision: GrantResponse["decision"];
  policyId: string;
  reason: string;
  eventId: string;
}

export const grantOutcome = (itemId: string, r: GrantResponse): GrantOutcome => ({
  itemId,
  decision: r.decision,
  policyId: r.event.policy_id,
  reason: r.event.reason,
  eventId: r.event.id,
});

// The timeline (card E8.5).

export interface TimelineFilter {
  scope: string | null;
  /** The event's type. */
  op: string | null;
  decision: string | null;
  /** Who made the event (card E8.11). */
  actor: string | null;
}

export const NO_FILTER: TimelineFilter = { scope: null, op: null, decision: null, actor: null };

/** What a filter reads of an event, or of events alike in it (EventsCounts' rows). */
type Filtered = Pick<MemoryEvent, "scope_from" | "scope_to" | "op" | "decision" | "actor">;

const scopesOf = (e: Filtered) => [e.scope_from, e.scope_to].filter((s): s is string => s !== null);

/** The values each filter offers: those the visible events carry, sorted. */
export function filterOptions(events: readonly Filtered[]) {
  const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
  return {
    scopes: sorted(events.flatMap(scopesOf)),
    ops: sorted(events.map((e) => e.op)),
    decisions: sorted(events.map((e) => e.decision)),
    actors: sorted(events.map((e) => e.actor)),
  };
}

/** The visible events a filter keeps, in log order; a scope matches the source or the target. */
export function filterEvents<E extends Filtered>(
  events: readonly E[],
  filter: TimelineFilter,
): E[] {
  return events.filter(
    (e) =>
      (filter.scope === null || scopesOf(e).includes(filter.scope)) &&
      (filter.op === null || e.op === filter.op) &&
      (filter.decision === null || e.decision === filter.decision) &&
      (filter.actor === null || e.actor === filter.actor),
  );
}

/**
 * The visible events whose reason holds `text`, ignoring case, in log order:
 * the timeline's find, a person's search over what the events say (card
 * E8.15c), never a decision drawn from a reason.
 */
export function findInReasons(events: readonly MemoryEvent[], text: string): MemoryEvent[] {
  const wanted = text.trim().toLowerCase();
  return wanted === ""
    ? [...events]
    : events.filter((e) => e.reason.toLowerCase().includes(wanted));
}

/**
 * The selection after a change of viewer: the new viewer's copy of the event
 * when its timeline holds it (that copy may withhold the item the previous
 * viewer's copy carried), else the selected read itself (another actor's read
 * shows its event and who may explain it, decision 5); otherwise nothing is
 * selected, so an event the new viewer may not see never stays on screen.
 */
export function keepSelection(
  selected: MemoryEvent | null,
  visible: readonly MemoryEvent[],
): MemoryEvent | null {
  if (selected === null) return null;
  const fresh = visible.find((e) => e.id === selected.id);
  if (fresh !== undefined) return fresh;
  return selected.op === "read" ? selected : null;
}

/** The scope column: the source and target scopes, or a dash for an event that names none. */
export function scopeText(e: Pick<MemoryEvent, "scope_from" | "scope_to">): string {
  if (e.scope_from !== null && e.scope_to !== null && e.scope_from !== e.scope_to)
    return `${e.scope_from} to ${e.scope_to}`;
  return e.scope_to ?? e.scope_from ?? "-";
}

/**
 * Every field of an event but its policy id and its reason, labelled, for its
 * detail panel. Those two each surface draws itself, by name, after these
 * (the inspector's eventDetail, the TUI's Events and Item screens), so no
 * decision field is carried here in a row a name could not follow (final
 * review verification N-1).
 */
export function eventFields(e: MemoryEvent): [string, string][] {
  return [
    ["id", e.id],
    // A server under --noninterference answers no seq (card GV31).
    ["seq", typeof e.seq === "number" ? String(e.seq) : "-"],
    ["time", e.ts],
    ["op", e.op],
    ["decision", e.decision],
    ["actor", e.actor],
    ["item", e.item_id ?? "-"],
    ["from scope", e.scope_from ?? "-"],
    ["to scope", e.scope_to ?? "-"],
    // Card GV32b: the sha256 of the policy that decided it, in full, only on
    // an event that names one, so every earlier event's detail is as before.
    ...(typeof e.policy_sha256 === "string"
      ? [["policy sha256", e.policy_sha256] as [string, string]]
      : []),
  ];
}

// The governors governed (card GV32b, ADR 0073 decision 17): under the plane
// option every event names the sha256 of the policy that decided it. The
// timeline shows it shortened beside the policy id. Which events are policy
// or membership changes is the inspector's to mark
// (packages/ui/src/governance-mark.ts): this package names no rule.

/** How many hex characters of a policy's sha256 the timeline shows. */
export const POLICY_SHA_SHOWN = 12;

/** An event's policy sha256 shortened for the timeline, or null when it names none. */
export function policyShaText(e: Pick<MemoryEvent, "policy_sha256">): string | null {
  return typeof e.policy_sha256 === "string" ? e.policy_sha256.slice(0, POLICY_SHA_SHOWN) : null;
}

// Whose act it was (card TW4, ADR 0066): the attestation core's
// eventAttestations gave the viewer for each event it may see, as a badge on
// the timeline, a chip of the timeline's legend and lines in an event's
// detail. The words only restate what the route answered: the method, the
// surface, the requester, the viewer's own credential's id, and the source
// with where it came from. An event with no row is never labelled as anyone's
// verified act; one whose write states the model's source reads as an
// agent's, one stating a person's as a person's, each "unverified" (review
// of card TW4, finding 4). A badge, its legend chip and the terminal's line
// use the same word for the same thing. A token's `act` claim (card TW34)
// is told in the sentence and the detail as the issuer's claim, which Engram
// did not check; it changes no badge, so the legend counts as before.

/** What a badge is drawn as: one style per way an act was verified. */
export type AttestationKind =
  | "verified"
  | "delegated"
  | "agent"
  | "self-asserted"
  // Card GV1's fix pass: the server's own background adoption, no request behind it.
  | "server"
  | "person-unverified"
  | "agent-unverified"
  | "unattested"
  | "withheld";

/** An event's attestation as a badge: its style, its short label and the sentence that explains it. */
export interface AttestationBadge {
  kind: AttestationKind;
  label: string;
  title: string;
}

/**
 * The attestations a route answered, by event id (card GV31's fix pass): an
 * event under responses.noninterference carries no seq, so a lookup by seq
 * would give every event the same row; the id is in every answer.
 */
export function attestationsByEvent(
  list: readonly Pick<EventAttestation, "event_id">[],
): ReadonlyMap<string, EventAttestation> {
  return new Map(list.map((a) => [a.event_id, a as EventAttestation]));
}

const SURFACES: Readonly<Record<string, string>> = {
  http: "the HTTP API",
  mcp_http: "the MCP server over HTTP",
  mcp_stdio: "the MCP server over stdio",
  server: "the server itself, outside any request",
};

const surfaceText = (surface: string | null) =>
  surface === null ? "an unknown surface" : (SURFACES[surface] ?? surface);

/** Where a shown source comes from, in words. */
function sourceText(a: EventAttestation): string | null {
  if (a.source === null) return null;
  switch (a.source_basis) {
    case "provenance":
      return `source ${a.source}, as the plane recorded it on the write`;
    case "delegated_governance":
      return `source ${a.source}: an allowed governance act keeps the person's source (ADR 0060)`;
    case "delegated_content":
      return `source ${a.source}: an agent's content act is the model's (card TW38)`;
    default:
      return `source ${a.source}`;
  }
}

/**
 * Whether a name read back from an `act` claim may be drawn: a non-empty
 * string with no control, format (bidi overrides, zero-width), line or
 * paragraph separator character. The server records only such names
 * (packages/server/src/auth.ts identifier); the view checks again, since a
 * row in the log is only as trusted as whoever could write the database
 * (fix pass of PR #298).
 */
const drawable = (v: unknown): v is string =>
  typeof v === "string" && v !== "" && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v);

/** The most levels of an `act` claim read back; the server records at most this many (ACT_MAX_DEPTH). */
const ACT_LEVELS = 8;

/**
 * The agents a token's `act` claim names, the acting one first and then each
 * one it acted through (RFC 8693 section 4.1: a nested `act` is an earlier
 * actor), by their `sub`; null when the claim is absent or names none, and
 * when any level's `sub` or `iss` is not a name that may be drawn or the
 * chain is longer than the server records (a row edited in the log).
 */
export function actChain(act: string | null): string[] | null {
  if (act === null) return null;
  let claim: unknown;
  try {
    claim = JSON.parse(act);
  } catch {
    return null;
  }
  const chain: string[] = [];
  let levels = 0;
  while (typeof claim === "object" && claim !== null && !Array.isArray(claim)) {
    if (++levels > ACT_LEVELS) return null;
    const level = claim as Record<string, unknown>;
    for (const key of ["sub", "iss"] as const)
      if (level[key] !== undefined && !drawable(level[key])) return null;
    if (typeof level.sub === "string") chain.push(level.sub);
    claim = level.act;
  }
  return chain.length === 0 ? null : chain;
}

/**
 * The legend of the "acting agent" row (fix pass of PR #298): what the row
 * is and what it is not, in the words the inspector shows under it.
 */
export const ACT_LEGEND =
  "Acting agent: the agent the person's sign-in token names as acting for them (the token's act claim, RFC 8693), the acting one first, then any it acted through. It is the token issuer's claim: Engram checked the token, not the agent, and the agent decides nothing.";

/** The legend for an attestation's fields: ACT_LEGEND when they hold an acting agent row, else null. */
export function actLegend(a: Pick<EventAttestation, "act"> | undefined): string | null {
  return a === undefined || actText(a) === null ? null : ACT_LEGEND;
}

/** A token's `act` claim in words, as its issuer's claim; null without one. */
export function actText(a: Pick<EventAttestation, "act">): string | null {
  if (a.act === null || a.act === undefined) return null;
  const chain = actChain(a.act);
  const named =
    chain !== null
      ? `${chain[0]} as the acting agent${chain.length > 1 ? `, through ${chain.slice(1).join(", then ")}` : ""}`
      : drawable(a.act) && !a.act.includes("\\u")
        ? `an act claim ${a.act}`
        : "an act claim that cannot be shown";
  return `the token names ${named} (its issuer's claim; Engram checked the token, not the agent)`;
}

/**
 * The badge of one event's attestation, or null when none was loaded. `mine`
 * says the event's actor is the viewer, so a person's unverified act reads
 * `you, unverified`. The viewer's own credential reads `your ...`; a
 * delegated act `your agent` to the person it acted for; an act whose
 * source is `model` reads as an agent's; an unattested act is never a
 * verified act, and a person's or an agent's only by the source it states.
 */
export function attestationBadge(
  a: EventAttestation | undefined,
  mine = false,
): AttestationBadge | null {
  if (a === undefined) return null;
  const source = sourceText(a);
  const tail = source === null ? "" : `; ${source}`;
  if (a.status === "withheld")
    return {
      kind: "withheld",
      label: "withheld",
      title:
        "How this act's requester was verified is withheld from you: it was made on someone else's request (a store's adoption on a read, shown only to that reader, or a row naming neither the event's actor nor you).",
    };
  if (a.status === "unattested") {
    const unverified =
      "no served surface recorded who made it (an act made in process, such as the CLI, or an agent's content write over stdio), so nobody verified it";
    if (a.source === "model")
      return {
        kind: "agent-unverified",
        label: "agent, unverified",
        title: `An agent's act by the source its write states; ${unverified}${tail}.`,
      };
    if (a.source !== null)
      return {
        kind: "person-unverified",
        label: mine ? "you, unverified" : "person, unverified",
        title: `${mine ? "Your act" : "A person's act"} by the source its write states; ${unverified}${tail}.`,
      };
    return {
      kind: "unattested",
      label: "unattested",
      title: `No served surface recorded who made this, and the event states no source: it is not shown as anyone's verified act.`,
    };
  }
  const who = a.requester ?? "an unknown actor";
  const acting = actText(a);
  const over = `${surfaceText(a.surface)}${acting === null ? "" : `; ${acting}`}`;
  if (a.delegated)
    return {
      kind: "delegated",
      label: a.own ? "your agent" : "delegated",
      title: `An agent's act on ${a.own ? "your" : `${who}'s`} delegated authority, attested over ${over}${tail}.`,
    };
  if (a.method === "background")
    return {
      kind: "server",
      label: "server",
      title: `The server's own act: its background adoption of ${a.own ? "your" : `${who}'s`} store, as the store's owner at the server's clock, with no request and no credential behind it${tail}.`,
    };
  if (a.method === "insecure_loopback")
    return {
      kind: "self-asserted",
      label: "self-asserted",
      title: `${who} as the caller asserted it, under the loopback waiver over ${over}: nobody verified it${tail}.`,
    };
  const credential = a.method === "jwt" ? "token" : a.method === "api_key" ? "key" : a.method;
  if (a.source === "model")
    return {
      kind: "agent",
      label: `model ${credential}`,
      title: `${who} by a model-sourced ${credential === "key" ? "API key" : credential}, over ${over}: an agent's own act${tail}.`,
    };
  return {
    kind: "verified",
    label: a.own ? `your ${credential}` : credential === "key" ? "API key" : String(credential),
    title: `${who} by ${credential === "key" ? "API key" : credential === "token" ? "a token of the configured issuer" : credential}, over ${over}${tail}.`,
  };
}

/** One line for a terminal: the badge's label, then its sentence. */
export function attestationLine(a: EventAttestation | undefined, mine = false): string {
  const badge = attestationBadge(a, mine);
  return badge === null ? "not loaded" : `${badge.label}: ${badge.title}`;
}

/** The attestation's fields, labelled, for an event's detail panel. */
export function attestationFields(
  a: EventAttestation | undefined,
  mine = false,
): [string, string][] {
  const badge = attestationBadge(a, mine);
  if (a === undefined || badge === null) return [["whose act", "not loaded"]];
  const rows: [string, string][] = [["whose act", badge.label]];
  if (a.status !== "attested") return [...rows, ["verified", a.status], ...sourceRow(a)];
  rows.push(
    ["verified", a.method ?? "-"],
    ["surface", surfaceText(a.surface)],
    ["requester", a.requester ?? "-"],
  );
  if (a.issuer !== null) rows.push(["issuer", a.issuer]);
  if (a.subject !== null) rows.push(["credential", a.subject]);
  const acting = actText(a);
  if (acting !== null) rows.push(["acting agent", acting]);
  return [...rows, ...sourceRow(a)];
}

const sourceRow = (a: EventAttestation): [string, string][] => {
  const text = sourceText(a);
  return text === null ? [] : [["source", text]];
};

/** One chip of a timeline's legend: a badge's label and kind, and how many events carry it. */
export interface AttestationChip {
  kind: AttestationKind;
  label: string;
  count: number;
}

/** The order chips are shown in, by kind. */
const CHIP_ORDER: readonly AttestationKind[] = [
  "verified",
  "delegated",
  "agent",
  "person-unverified",
  "agent-unverified",
  "self-asserted",
  "server",
  "unattested",
  "withheld",
];

/**
 * The legend of a timeline: one chip per badge label among `events`, with
 * its count, so a chip says exactly what its badges say; `viewer` decides
 * which acts are the viewer's own.
 */
export function attestationChips(
  events: readonly Pick<MemoryEvent, "id" | "actor">[],
  attestations: ReadonlyMap<string, EventAttestation>,
  viewer: string | undefined,
): AttestationChip[] {
  const chips = new Map<string, AttestationChip>();
  for (const e of events) {
    const badge = attestationBadge(attestations.get(e.id), e.actor === viewer);
    if (badge === null) continue;
    const chip = chips.get(badge.label) ?? { kind: badge.kind, label: badge.label, count: 0 };
    chip.count++;
    chips.set(badge.label, chip);
  }
  return [...chips.values()].sort(
    (x, y) =>
      CHIP_ORDER.indexOf(x.kind) - CHIP_ORDER.indexOf(y.kind) || x.label.localeCompare(y.label),
  );
}

// The explain view (card E8.6).

/**
 * The explain view's line for the projected items outside the reader's
 * reach, in the number it counts (README review, 2026-11-26): the inspector
 * and the TUI both print it. The explain route never gives the reader that
 * number (card RD2), so the line says they are not counted; a number is
 * printed only for counts that carry one.
 */
export const reachText = (n: number | undefined): string =>
  n === undefined
    ? "Items outside the reader's reach are not counted for the reader."
    : n === 1
      ? "1 projected item outside the reader's reach was not a candidate."
      : `${n} projected items outside the reader's reach were not candidates.`;

/** The filtered categories of a read, as the explain view labels them, in the reason's order. */
export const FILTER_CATEGORIES = [
  ["outside_validity", "outside the validity window"],
  ["not_active", "not active"],
  ["expired", "past their ttl"],
  ["excluded", "by a grant's class or expiry"],
] as const satisfies readonly (readonly [keyof ReadCounts, string])[];

export interface ExplainRow {
  rank: number;
  itemId: string;
  /** The item's text in the current lanes, not at the read's time; null when it is not in them. */
  content: string | null;
  total: number;
  components: [string, number][];
  admittedBy: string;
  grantsUsed: string[];
  validity: string;
}

export type ExplainView =
  | { kind: "not-read"; event: MemoryEvent }
  | { kind: "other"; event: MemoryEvent; reader: string; line: string }
  | {
      kind: "own";
      event: MemoryEvent;
      rows: ExplainRow[];
      counts: ReadCounts | null;
      categories: { key: keyof ReadCounts; label: string; count: number }[];
      /** What to say when `counts` is null (countsNote, or rolledUpLine for a rolled-up read), else null. */
      countsNote: string | null;
      /** Where a rolled-up read's rows went (card GV18, `engram log rollup`), else null. */
      rolledUp: RolledUp | null;
    };

type ServedRollup = NonNullable<ExplainResponse["rolled_up"]>;
/**
 * The rollup that holds a read's reason and explanation rows (POST /explain's
 * `rolled_up`, card GV18). A server under --noninterference answers the
 * file's sha256 alone (GV18's fourth review: the number counts earlier
 * rollups, which another actor's read can make).
 */
export type RolledUp = Omit<ServedRollup, "rollup" | "file"> &
  Partial<Pick<ServedRollup, "rollup" | "file">>;

/**
 * What every surface says of a rolled-up read (GV18's second review): where
 * its explanations and counts went and how the file is checked, never that
 * its reason predates the counted format, which is false for such a read.
 */
export const rolledUpLine = (r: RolledUp) =>
  r.rollup === undefined || r.file === undefined
    ? `This read was rolled up into a rollup file (sha256 ${r.sha256}): its explanations and counts are in that file, which the operator keeps and finds by the read's seq; engram log verify --segment checks it.`
    : `This read was rolled up into rollup ${r.rollup} (file ${r.file}, sha256 ${r.sha256}): its explanations and counts are in that file, which the operator keeps; engram log verify --segment checks it.`;

/** Why a read's counts are not shown, when the server says it answers under --noninterference (card GV31). */
export const COUNTS_NOT_ANSWERED =
  "This server answers under --noninterference, which does not answer a read's counts: they depend on items outside your reach.";
/** Why they are not shown, on a server that answers them. */
export const COUNTS_PREDATE = "This read's reason predates the counted format.";
/** Why, when the client was not told which (a terminal that never asked GET /viewer). */
export const COUNTS_EITHER =
  "This read's counts are not answered: its reason predates the counted format, or the server answers under --noninterference.";

/**
 * What a client says of a read whose counts the explain route answered null
 * (card GV31's third fix pass): the server's own signal (GET /viewer's
 * `noninterference`) decides, never the counts' absence; `undefined` when the
 * client was not told, so its words are true either way.
 */
export function countsNote(noninterference: boolean | undefined): string {
  return noninterference === true
    ? COUNTS_NOT_ANSWERED
    : noninterference === false
      ? COUNTS_PREDATE
      : COUNTS_EITHER;
}

/**
 * How a view names an event: by its seq where the server answered one, else
 * by its id (a server under --noninterference answers no seq, card GV31), so
 * no view prints "event undefined".
 */
export function eventName(e: { id: string; seq?: number | null | undefined }): string {
  return typeof e.seq === "number" ? `event ${e.seq}` : `event ${e.id}`;
}

/**
 * Whether the viewer may ask to explain `event`: its own read, another
 * actor's read (only its reader may explain it, decision D5), or no read.
 * The plane enforces the rule; this only spares a call it would refuse.
 */
export function explainTarget(
  viewer: Pick<Actor, "id">,
  event: Pick<MemoryEvent, "op" | "actor">,
): "own" | "other" | "not-read" {
  if (event.op !== "read") return "not-read";
  return event.actor === viewer.id ? "own" : "other";
}

export const otherReaderLine = (reader: string) =>
  `Only ${reader}, who made this read, may explain it (decision D5).`;

function explainRow(e: Explanation, contents: ReadonlyMap<string, string>): ExplainRow {
  return {
    rank: e.rank,
    itemId: e.item_id,
    content: contents.get(e.item_id) ?? null,
    total: e.score.total,
    components: Object.entries(e.score.components),
    admittedBy: e.policy_id,
    grantsUsed: e.grants_used,
    validity: `${validityText(e.validity)}, read at ${e.validity.at}`,
  };
}

/**
 * The explain view of `event` for `viewer`. For another actor's read, or when
 * the server refused (`response` null), the event and the line naming its
 * reader; for the viewer's own read, the explanations in rank order and the
 * counts the explain route parsed from the event's reason.
 */
export function explainView(
  viewer: Pick<Actor, "id">,
  event: MemoryEvent,
  response: ExplainResponse | null,
  contents: ReadonlyMap<string, string> = new Map(),
  /** GET /viewer's `noninterference`, when the client asked it (countsNote). */
  noninterference?: boolean,
): ExplainView {
  const target = explainTarget(viewer, event);
  if (target === "not-read") return { kind: "not-read", event };
  if (target === "other" || response === null)
    return { kind: "other", event, reader: event.actor, line: otherReaderLine(event.actor) };
  const counts = response.counts;
  const rolledUp = response.rolled_up ?? null;
  return {
    kind: "own",
    event,
    rows: [...response.explanations]
      .sort((a, b) => a.rank - b.rank)
      .map((e) => explainRow(e, contents)),
    counts,
    categories:
      counts === null
        ? []
        : FILTER_CATEGORIES.map(([key, label]) => ({ key, label, count: counts[key] })),
    // A rolled-up read's counts are in its rollup's file (card GV18): said so,
    // whatever the server's signal, rather than a reason that is not its own.
    countsNote:
      counts !== null
        ? null
        : rolledUp !== null
          ? rolledUpLine(rolledUp)
          : countsNote(noninterference),
    rolledUp,
  };
}

/** Score numbers as the views print them. */
export const score = (n: number) => n.toFixed(3);

// The inspector's pages (card E8.11): the workspace, and an item's page at
// `#/item/<id>`, so the browser's back button and a pasted link work.

export type Route =
  | { page: "workspace" }
  | { page: "item"; itemId: string }
  // Card TW10: the twin profile screen, the viewer's own (person null) or a person's.
  | { page: "twin"; person: string | null };

/** The location hash of an item's page. */
export const itemHref = (itemId: string) => `#/item/${encodeURIComponent(itemId)}`;

/** The page a location hash names: an item's page, a twin profile (card TW10), else the workspace. */
export function parseRoute(hash: string): Route {
  const twin = parseTwinRoute(hash);
  if (twin !== undefined) return { page: "twin", person: twin.person };
  const itemId = parseItemRoute(hash);
  return itemId === null ? { page: "workspace" } : { page: "item", itemId };
}

/** The item a location hash names, or null. */
export function parseItemRoute(hash: string): string | null {
  const match = /^#\/item\/([^/]+)$/.exec(hash);
  if (match === null) return null;
  try {
    return decodeURIComponent(match[1] as string);
  } catch {
    return null;
  }
}

// Who can read this memory (card E2.13).

export interface ReaderRow {
  key: string;
  kind: "members" | "grant";
  /** The scope of a members entry, or the `to` of a grant entry. */
  who: string;
  text: string;
  policyId: string;
}

export interface ReaderView {
  answered: boolean;
  reason: string;
  /** Why nobody may read the item now, and its rule, as the plane gave them; null when it is open. */
  closed: WhoCanReadAnswer["closed"];
  rows: ReaderRow[];
  /** The owner's grants that admit nobody now, each with why, as the plane gave them. */
  dormant: WhoCanReadAnswer["dormant"];
  /** Whether grants naming others are withheld from this viewer. */
  withheld: boolean;
}

/**
 * The who-can-read panel's rows from the plane's answer
 * (Plane.whoCanReadItem through POST /who-can-read/item). Which readers and
 * grants the viewer may see is the plane's decision; this only labels them.
 */
export function readerView(a: WhoCanReadAnswer): ReaderView {
  return {
    answered: a.answered,
    reason: a.reason,
    closed: a.closed,
    rows: a.readers.map((r, i) =>
      r.kind === "members"
        ? {
            key: `members:${r.scope}:${r.level}`,
            kind: "members",
            who: r.scope,
            text: `every member of ${r.scope} reading as ${r.level}`,
            policyId: r.policy_id,
          }
        : {
            // A non-owner's grant labels carry no position, so two may be alike.
            key: `${i}:${r.grant}`,
            kind: "grant",
            who: r.to,
            text: `${r.to} by ${r.grant}, until ${r.grant_detail.expires ?? "no expiry"}`,
            policyId: r.policy_id,
          },
    ),
    dormant: a.dormant,
    withheld: a.grants_shown === "yours",
  };
}

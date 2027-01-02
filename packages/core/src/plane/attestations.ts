// Whose act it was (card TW4, ADR 0066): for each event a viewer may see,
// how its actor was verified. An event records its actor's id and not its
// source (the backlog row "An event's actor capacity"), so a person's act
// and an agent's delegated act look alike on the timeline. A served surface
// records who it authenticated beside each event it appends, in the side
// table `event_attestations` (migration 6, ADR 0042 decision 8; written by
// packages/server/src/attest.ts, digested by the hash chain since card
// E1.9). This is the projection that joins the two, decided here so no
// surface reads the table by hand (AGENTS.md rule 1).
//
// Which events. Exactly the events visibleEvents shows the viewer (card
// RD1's rules, visible.ts), joined by seq: one entry per shown event, none
// for an event it hides, and nothing that counts the rows outside the view.
// A hidden seq and an absent one are answered alike: with nothing.
//
// What of each row (ADR 0066):
// - The method (`jwt`, `api_key`, `insecure_loopback`, `delegated`, and
//   `background`, card GV1's fix pass) and the surface (`http`, `mcp_http`,
//   `mcp_stdio`, and `server`) of every shown event's row,
//   a moved-out view's included: they say how the mover the viewer is shown
//   was verified, not where the item went or what it holds.
// - The requester (the row's actor), which for every attested entry is the
//   event's own actor or the viewer.
// - The issuer and subject (a token's issuer and subject, an API key's id)
//   only of the viewer's own credential (the row's actor is the viewer's id),
//   and never to a self-asserted viewer (`credentials: false`: the loopback
//   waiver, where anyone may claim any id), nor to an agent acting under the
//   person's id: a model-sourced viewer, or one whose credential is marked
//   for delegation (`credentials: false` again).
// - An event a store's adoption appended on a reader's behalf (its reason
//   starts ADOPTION_PREFIX; its actor is the store's owner whoever read,
//   ADR 0042 decision 8) is `withheld` to anyone but the reader its row names,
//   with or without a row, so the entry never tells another viewer whether, or
//   how, someone read: reads are shown only to their maker (ADR 0009 D5, ADR
//   0047 decision 4). Any row whose actor is neither the event's actor nor
//   the viewer is withheld the same way. A background adoption pass (surface
//   `server`, method `background`, ADR 0066's amendment of card GV1) names
//   the store's owner as its requester: the owner sees it attested as the
//   server's own act, anyone else withheld.
// - An event with no row is `unattested`, never a person's: an act made in
//   process (the CLI), and a content write by the MCP server's content actor
//   over stdio, carry none (ADR 0060 decision 5). Its source is still shown
//   where its write's note states it, so such a content write reads
//   `unattested`, source `model`: an agent's, though nothing verified who.
//
// The source. The row holds no source, and this projection does not join the
// key file (an API key's source there may change after the event). A source
// is shown only where the event, as the viewer is shown it, states it or a
// decision fixes it:
// - `provenance`: a write's reason ends with the note the plane set
//   (`provenance set by the plane: source <kind>`, plane/write.ts
//   withPlaneProvenance): the actor's source as the plane recorded it. A
//   moved-out view's reason is fixed words, so it states none.
// - `delegated_governance`: an allowed delegated governance act keeps the
//   person's `user` (ADR 0060 decision 4; card TW38's acts.ts): every
//   delegated row of the MCP server's own surfaces (it attests only its
//   authority actor's acts), and over HTTP a promotion, an ask of one, or an
//   update. Only an allow proves a user source passed the gate, so a refusal
//   or an ask states none; nor does any event under an `engram/adopt/` rule,
//   the plane's own work inside the request.
// - `delegated_content`: a delegated read, lint or bypass record over HTTP
//   is a content act, which a delegate key makes as the model (actingSource).
// Anything else (a retirement over HTTP, which a sweep and a write's budget
// both make) states no source: null, never guessed.
//
// - The token's `act` claim (card TW34, ADR 0066's amendment of
//   2026-12-06, as the fix pass of PR #298 narrowed it), as stored, to any
//   viewer shown the row attested, whoever the requester, unless the
//   surface marks the viewer self-asserted (`acts: false`; the loopback
//   waiver, where anyone may claim any id): the owner of what a colleague's
//   agent touched sees whose agent it was. Gated apart from the issuer and
//   subject: an agent under its person's id (a model-sourced viewer, a
//   delegate key) sees it, as every act is reachable over the MCP (the
//   lead's rule of 2026-12-09). It holds only `iss` and `sub` identifiers,
//   each checked when recorded (packages/server/src/auth.ts actClaim), never
//   a credential. It is the issuer's statement; Engram checked the token,
//   not the agent.
//
// Columns are read by name (log/chain.ts attestationRecord), so a column a
// later card adds does not move this answer.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { type AttestationRecord, attestationsOf } from "../log/chain.ts";
import { type MemoryEvent, type Policy, ProvenanceKind } from "../schema.ts";
import { keptForms } from "../text.ts";
import { type EventView, visibleEvents } from "../visible.ts";
import { ADOPT_NARROWED_ID, ADOPTION_PREFIX } from "./commit.ts";
import { type TimelineEntry, timeline } from "./timeline.ts";

type Kind = (typeof ProvenanceKind.options)[number];

/** Whether a shown event was attested, carries no row, or has its row withheld from this viewer. */
export type AttestationStatus = "attested" | "unattested" | "withheld";

/** Where a shown source comes from (see the module comment). */
export type SourceBasis = "provenance" | "delegated_governance" | "delegated_content";

/** The attestation of one event as a viewer is shown it. */
export interface EventAttestation {
  seq: number;
  event_id: string;
  status: AttestationStatus;
  /** The served surface (`http`, `mcp_http`, `mcp_stdio`, or `server` for a background pass); null unless attested. */
  surface: string | null;
  /** How the requester was verified (`jwt`, `api_key`, `insecure_loopback`, `delegated`, `background`); null unless attested. */
  method: string | null;
  /** Whether the method is `delegated`: an agent's act under a person's authority. */
  delegated: boolean;
  /** The actor the surface authenticated; null unless attested. */
  requester: string | null;
  /** Whether the requester is the viewer: the credential is the viewer's own. */
  own: boolean;
  /** The token's issuer, for the viewer's own credential only. */
  issuer: string | null;
  /** The token's subject or the API key's id, for the viewer's own credential only. */
  subject: string | null;
  /** The token's `act` claim as canonical JSON, the issuer's statement of the acting agent (card TW34); null without one. */
  act: string | null;
  /** The actor's source where the shown event states it or a decision fixes it; else null. */
  source: Kind | null;
  source_basis: SourceBasis | null;
}

/** What a viewer asks of the projection. */
export interface AttestationQuery {
  /** Only the events with a seq above this one. */
  after?: number;
  /** Only the events with these seqs; a seq the viewer may not see, or the log never held, gives nothing. */
  seqs?: readonly number[];
  /** Only those after this event of the viewer's timeline, and only those with these ids (plane/timeline.ts). */
  after_id?: string;
  event_ids?: readonly string[];
  /**
   * Whether the viewer was verified, so its own credential's issuer and
   * subject may be shown it; false for a self-asserted actor (the loopback
   * waiver). Default true: the in-process caller is the machine's own user.
   */
  credentials?: boolean;
  /**
   * Whether the viewer may be shown a token's `act` claim (card TW34): false
   * only for a viewer the surface marks self-asserted. Default: `credentials`.
   */
  acts?: boolean;
}

/** The note a write's reason ends with when the plane set its provenance (plane/write.ts). */
const PLANE_NOTE = new RegExp(
  `(?:^|; )provenance set by the plane: source (${ProvenanceKind.options.join("|")})\\b`,
);

/** The MCP server's own surfaces attest only its authority actor's acts (ADR 0060 decision 5). */
const MCP_SURFACES: ReadonlySet<string> = new Set(["mcp_stdio", "mcp_http"]);

/** The ops of a content act over HTTP: what a delegate key makes as the model (card TW38). */
const CONTENT_OPS: ReadonlySet<MemoryEvent["op"]> = new Set(["read", "lint", "bypass_blocked"]);

/**
 * The prefix of the plane's own adoption rules (adopt.ts, commit.ts,
 * write.ts: `engram/adopt/...`), never a requester's act; taken from one of
 * them, so the dogfood report's list of rule ids stays exact.
 */
const ADOPT_RULES = ADOPT_NARROWED_ID.slice(0, ADOPT_NARROWED_ID.lastIndexOf("/") + 1);

/** The ops of a governance act over HTTP (ADR 0060 decision 4). */
const GOVERNANCE_OPS: ReadonlySet<MemoryEvent["op"]> = new Set(["promote", "gate", "update"]);

/** The source the shown event states, or a decision fixes, for its row (see the module comment). */
export function attestedSource(
  shown: MemoryEvent,
  row: Pick<AttestationRecord, "method" | "surface"> | undefined,
): { source: Kind | null; source_basis: SourceBasis | null } {
  if (shown.op === "write") {
    const note = PLANE_NOTE.exec(shown.reason);
    if (note) return { source: note[1] as Kind, source_basis: "provenance" };
  }
  const none = { source: null, source_basis: null };
  if (row?.method !== "delegated") return none;
  // The plane's own events inside a request (an adoption's narrowing, a
  // withdrawal of a stale write, a retraction) are no act of the requester's
  // side (review of card TW4, finding 2).
  if (shown.policy_id.startsWith(ADOPT_RULES)) return none;
  // Only an allowed governance act proves a user source passed the gate; a
  // refusal may be of a model source (review of card TW4, finding 1).
  const governance = MCP_SURFACES.has(row.surface) || GOVERNANCE_OPS.has(shown.op);
  if (governance)
    return shown.decision === "allow"
      ? { source: "user", source_basis: "delegated_governance" }
      : none;
  if (CONTENT_OPS.has(shown.op)) return { source: "model", source_basis: "delegated_content" };
  return none;
}

/**
 * How another actor's act was verified, as someone other than that actor is
 * shown it (card TW14, the owner's record of a read): the status, surface,
 * method and source, never the requester's credential (no issuer, subject or
 * key id, ADR 0066 decision 3). A row whose requester is not the event's own
 * actor is withheld (decision 4), and an event no surface recorded is
 * unattested (decision 5).
 */
export interface Verification {
  status: AttestationStatus;
  surface: string | null;
  method: string | null;
  delegated: boolean;
  source: Kind | null;
  source_basis: SourceBasis | null;
  /**
   * The token's `act` claim (card TW34): the agent its issuer says acted for
   * the reader, so the owner's record names it ("Sam's agent, for Sam");
   * null without one, unless attested, or when `acts` is false.
   */
  act: string | null;
}

/**
 * The Verification of `event` from its row in `rows` (readAttestations), by
 * seq and event id; `acts` false (a self-asserted viewer) shows no act.
 */
export function verificationOf(
  event: MemoryEvent,
  rows: ReadonlyMap<number, AttestationRecord>,
  acts = true,
): Verification {
  const found = rows.get(event.seq);
  const row = found !== undefined && found.event_id === event.id ? found : undefined;
  const blank = { surface: null, method: null, delegated: false, act: null };
  if (row === undefined) return { status: "unattested", ...blank, ...attestedSource(event, row) };
  if (!keptForms(event.actor).includes(row.actor))
    return { status: "withheld", ...blank, source: null, source_basis: null };
  return {
    status: "attested",
    surface: row.surface,
    method: row.method,
    delegated: row.method === "delegated",
    ...attestedSource(event, row),
    act: acts ? (row.act ?? null) : null,
  };
}

const none = (shown: MemoryEvent, status: AttestationStatus): EventAttestation => ({
  seq: shown.seq,
  event_id: shown.id,
  status,
  surface: null,
  method: null,
  delegated: false,
  requester: null,
  own: false,
  issuer: null,
  subject: null,
  act: null,
  source: null,
  source_basis: null,
});

/**
 * The attestation of each event `viewer` may see among `events` (the log, in
 * seq order), joined by seq to `rows` (readAttestations), as the module
 * comment decides. A row whose event id is not the event's at that seq (a
 * log the chain would fail) is no row.
 */
export function attestationsShownTo(
  viewer: Actor,
  events: readonly MemoryEvent[],
  view: EventView,
  rows: ReadonlyMap<number, AttestationRecord>,
  query: AttestationQuery = {},
): EventAttestation[] {
  const after = query.after ?? -1;
  const asked = query.seqs === undefined ? undefined : new Set(query.seqs);
  const made = new Map(events.map((e) => [e.seq, e]));
  return visibleEvents(viewer, events, view)
    .filter((e) => e.seq > after && (asked === undefined || asked.has(e.seq)))
    .map((shown) =>
      attestationShown(viewer, { stored: made.get(shown.seq) ?? shown, shown }, rows, query),
    );
}

/** The attestation of one event `viewer` is shown as `shown`, from its row in `rows`, by seq. */
function attestationShown(
  viewer: Actor,
  { stored: original, shown }: TimelineEntry,
  rows: ReadonlyMap<number, AttestationRecord>,
  query: Pick<AttestationQuery, "credentials" | "acts">,
): EventAttestation {
  // A self-asserted viewer, and a model-sourced one (an agent under its
  // person's id: the MCP server's content actor, or a key marked for
  // delegation on a content route), see no credential identifier (review of
  // card TW4, finding 3); the surface also passes false for a delegate key.
  const verified = query.credentials !== false && viewer.source !== "model";
  // The act claim is gated apart: hidden only from a self-asserted viewer.
  const acts = query.acts ?? query.credentials !== false;
  const found = rows.get(shown.seq);
  const kept = found !== undefined && found.event_id === shown.id ? found : undefined;
  // The row's column may keep the actor's own id as another's (card GV72).
  const row =
    kept !== undefined && keptForms(original.actor).includes(kept.actor)
      ? { ...kept, actor: original.actor }
      : kept;
  // An adoption's events are the reader's to see attested, whoever owns the store.
  if (original.reason.startsWith(ADOPTION_PREFIX) && row?.actor !== viewer.id)
    return none(shown, "withheld");
  // Unattested, never a person's; a write's own note still states its source.
  if (row === undefined) return { ...none(shown, "unattested"), ...attestedSource(shown, row) };
  if (row.actor !== original.actor && row.actor !== viewer.id) return none(shown, "withheld");
  const own = row.actor === viewer.id;
  return {
    seq: shown.seq,
    event_id: shown.id,
    status: "attested",
    surface: row.surface,
    method: row.method,
    delegated: row.method === "delegated",
    requester: row.actor,
    own,
    issuer: own && verified ? row.issuer : null,
    subject: own && verified ? row.subject : null,
    act: acts ? (row.act ?? null) : null,
    ...attestedSource(shown, row),
  };
}

/**
 * The attestation of each event the actor may see over a plane's log (the
 * route's and the CLI's entry; not a Plane method, as it reads only the log),
 * judged as POST /events judges the timeline (plane/timeline.ts, card GV59d4:
 * the events asked about alone, and their rows by key; items at the read's
 * access time).
 * Decides nothing and appends no event. An invalid actor, time or query is
 * refused with InvalidCallError.
 */
export function eventAttestations(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
  query: AttestationQuery = {},
): EventAttestation[] {
  checkCall(actor, at, "eventAttestations");
  const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  if (query.after !== undefined && !whole(query.after))
    throw new InvalidCallError(
      `Plane.eventAttestations: invalid after ${JSON.stringify(query.after)}; expected an event seq`,
    );
  if (query.seqs !== undefined && !query.seqs.every(whole))
    throw new InvalidCallError(
      "Plane.eventAttestations: invalid seqs; expected event seqs (whole numbers, 0 or more)",
    );
  const { credentials: _c, acts: _a, ...which } = query;
  const { entries } = timeline(deps, actor, at, which);
  const rows = attestationsOf(
    deps.db,
    entries.map((e) => e.stored.seq),
  );
  return entries.map((e) => attestationShown(actor, e, rows, query));
}

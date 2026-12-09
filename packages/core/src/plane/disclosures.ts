// The owner's record of what was told to whom (card TW14; ADR 0063,
// decision 10; ADR 0034 decision 9 and ADR 0047 decision 4 as card TW14
// amends them). A pure projection over the log, as the approval queue (ADR
// 0053) and the lint findings (ADR 0055) are: no table, no event field, no
// new event kind, and nothing appended to view it.
//
// What it shows. For each read by another actor that returned the owner's
// items, and for each ask of the owner's twin (card TW13), evidence or
// refused: who read, how that actor was verified (card TW4's attestation,
// never the reader's credential), when, which of the owner's items, each as
// it stood when read (version, scope, class, content) with the rule and the
// grant that admitted it, and whether that grant holds now. What of a read
// the owner may see is visible.ts's rule, readShownToOwner: never the read's
// reason, its counts, its other items, its scores or ranks, and never the
// question, which the log does not hold (read-reason.ts). A plain read is
// shown for the items a grant admitted only: a member of a shared scope
// reads it as of right, and showing such reads would let one co-member
// watch another (the card's named risk). An ask is addressed to the person,
// so every item it returned is shown, and the ask even when it was refused.
//
// Whose record a read is. An item's owner when the read was made, while that
// owner still owns it: a read before a handover is the leaver's and leaves
// with the leaver, never the successor's, who granted nothing then; a read
// after it is the successor's. An item erased at offboarding leaves no row,
// not even its id beside the reader: its explanation rows are deleted with it
// and it is gone from the projection (plane/offboard.ts), though the read
// event keeps its id in `item_ids`, which this projection never reads.
//
// Who sees it. The owner alone, from the owner's own person context (the
// person, and the person's agent under the same id, as Plane.withholds
// answers); anyone else is answered nothing, in the same words whatever it
// asks about. One item's record (`item_id`) answers alike for an item the
// viewer does not own, one no one read, and one the log never held.
//
// The answers card TW17's responder records join at twinAnswerEntries, the
// extension point below: each answer the owner's twin gave (plane/
// twin-answer.ts, twinAnswerIn, read from the record's own event) is one
// entry of kind `answer` at its place in the log, naming the ask it answered,
// its asker (verified as the ask was), the cited items as that ask's entry
// shows them, and what the twin said, which is the owner's own record.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { allEvents, applyEvent, currentItems, erases } from "../events.ts";
import { type AttestationRecord, readAttestations } from "../log/chain.ts";
import { grantMatches } from "../policy/evaluate.ts";
import {
  type Explanation,
  Grant,
  Id,
  JsonValue,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  ProvenanceKind,
  Timestamp,
} from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { type EventView, ownsItem, type ReadShownToOwner, readShownToOwner } from "../visible.ts";
import { verificationOf } from "./attestations.ts";
import { accessTime } from "./read.ts";
import { type TwinAnswerLink, twinAnswerIn } from "./twin-answer.ts";

/** How the reader was verified, as the owner is shown it (attestations.ts Verification). */
export const DisclosureVerification = z
  .strictObject({
    status: z.enum(["attested", "unattested", "withheld"]).meta({
      description:
        "attested: a served surface recorded how the reader was verified; unattested: none did (a read made in process, or over MCP stdio); withheld: the row names another requester.",
    }),
    surface: z
      .string()
      .nullable()
      .meta({ description: "http, mcp_http or mcp_stdio; null unless attested." }),
    method: z.string().nullable().meta({
      description:
        "jwt, api_key, insecure_loopback (self-asserted) or delegated (an agent's act under its person's authority); null unless attested.",
    }),
    delegated: z.boolean(),
    source: ProvenanceKind.nullable().meta({
      description:
        "The reader's source where the read's row fixes it (a delegated read is the model's); else null.",
    }),
    source_basis: z.enum(["provenance", "delegated_governance", "delegated_content"]).nullable(),
    act: z.string().nullable().meta({
      description:
        "The token's act claim (RFC 8693, card TW34) as canonical JSON: the agent its issuer says read for the reader, unchecked by Engram; null without one, and to a self-asserted owner.",
    }),
  })
  .meta({
    description:
      "How a reader was verified (card TW4's projection), never by which credential: no requester, issuer, subject or key id. A token's act claim names the acting agent, not a credential.",
  });
export type DisclosureVerification = z.infer<typeof DisclosureVerification>;

/** One of the owner's items a read returned, as it stood when read. */
export const DisclosedItem = z
  .strictObject({
    item_id: Id,
    /** The version the read returned. */
    version: z.int().positive(),
    scope: z.string(),
    class: MemoryClass,
    /** The content of the version read: what the reader was told. */
    content: z.union([z.string(), z.record(z.string(), JsonValue)]),
    /** A grant naming the reader admitted it, or the reader's membership of its scope (an ask only). */
    admitted_by: z.enum(["grant", "membership"]),
    /** The rule that admitted it: the read explanation's policy_id. */
    policy_id: z.string(),
    /** The grant that admitted it, as it stood on the item when read; null when membership did. */
    grant: Grant.nullable(),
    /**
     * Whether that grant holds now: held, ended (past its expiry), or
     * removed (no longer on the item); null when membership admitted it.
     */
    grant_now: z.enum(["held", "ended", "removed"]).nullable(),
  })
  .meta({
    description:
      "One of the owner's items a read returned, as it stood when read, with the rule or grant that admitted it; nothing of the read's other items, scores or ranks.",
  });
export type DisclosedItem = z.infer<typeof DisclosedItem>;

export const DisclosureEntry = z
  .strictObject({
    /**
     * read: a read through the owner's grants; ask: an ask of the owner's
     * twin (card TW13); answer: a twin's recorded answer to an ask (card
     * TW17).
     */
    kind: z.enum(["read", "ask", "answer"]),
    /** The read event's id; for an answer, the read id of the ask it answered. */
    read_id: Id,
    /** Who read or asked: the read event's actor; for an answer, the asker it answered. */
    reader: z.string(),
    /** When: the read event's time; for an answer, its record's time. */
    at: Timestamp,
    /**
     * returned (a read), evidence or refused (an ask), as the log records
     * it; for an answer, evidence when it was prose citing the evidence and
     * refused when it was the one refusal.
     */
    outcome: z.enum(["returned", "evidence", "refused"]),
    /** How the reader was verified; for an answer, as its ask was. */
    verified: DisclosureVerification,
    /**
     * The owner's items it returned, by id; none for a refused ask, or when
     * every one is since gone. For an answer, the items it cited, as its
     * ask's entry shows them.
     */
    items: z.array(DisclosedItem),
    /** For an answer only (card TW17): what the twin said, from its record. */
    answer: z
      .strictObject({
        /** The record's item: model content in the owner's own scope, never shared. */
        item_id: Id,
        path: z.enum(["answer", "refusal"]),
        /** The text the asker was given, its AI label first. */
        text: z.string(),
        cited_item_ids: z.array(z.string()),
        /** The model that wrote the prose; null for the refusal, which no model wrote. */
        model: z.string().nullable(),
        /** The earlier answer to the same ask this one supersedes; null for the first (card TW17's review). */
        replaces: Id.nullable().optional(),
      })
      .optional(),
  })
  .meta({
    description:
      "One read by another actor that returned the owner's items, or one ask of the owner's twin: who, how verified, when, which items and which grant. Never the read's reason, counts, other items, scores or ranks, nor its question.",
  });
export type DisclosureEntry = z.infer<typeof DisclosureEntry>;

export const DisclosureRecord = z
  .strictObject({
    /** False for anyone but the owner in the owner's own person context; nothing is then listed. */
    answered: z.boolean(),
    reason: z.string(),
    /** Whose record: the viewer's own id. */
    owner: z.string(),
    /** The time grants are judged at (`grant_now`): never before the log's head. */
    at: Timestamp,
    /** In the log's order, the earliest first. */
    entries: z.array(DisclosureEntry),
  })
  .meta({
    description:
      "The owner's record of what was told to whom (card TW14, ADR 0063 decision 10): each read by another actor that returned the owner's items through a grant, and each ask of the owner's twin. Shown to the owner alone. Appends no event.",
  });
export type DisclosureRecord = z.infer<typeof DisclosureRecord>;

/** What the owner asks of the record. */
export interface DisclosureQuery {
  /** Only this item's rows; an item the viewer does not own, one no one read and one never held answer alike. */
  item_id?: string;
  /** Whether a token's act claim is shown (card TW34): false for a self-asserted owner. Default true. */
  acts?: boolean;
}

/** The answer entry of `link`, joined to the entry of the ask it answered, when that is listed. */
function answerEntry(link: TwinAnswerLink, ask: DisclosureEntry | undefined): DisclosureEntry {
  const cited = new Set(link.record.cited_item_ids);
  return {
    kind: "answer",
    read_id: link.record.read_id,
    reader: link.record.asker,
    at: link.at,
    outcome: link.record.path === "answer" ? "evidence" : "refused",
    verified: ask?.verified ?? {
      status: "unattested",
      surface: null,
      method: null,
      delegated: false,
      source: null,
      source_basis: null,
      act: null,
    },
    items: (ask?.items ?? []).filter((i) => cited.has(i.item_id)),
    answer: {
      item_id: link.item_id,
      path: link.record.path,
      text: link.record.text,
      cited_item_ids: [...link.record.cited_item_ids],
      model: link.record.model,
      replaces: link.record.replaces ?? null,
    },
  };
}

/**
 * The extension point for card TW17's answer records (ADR 0063 decision 10,
 * "every twin answer"): the entries, of kind `answer`, of every answer a twin
 * of `owner` gave in `events` (the log, in order), each read from its record's
 * own event (twinAnswerIn): the asker, the read id of the ask it answered,
 * the cited items as `asks` (the record's ask entries, by read id) shows
 * them, and what the twin said. Pure. With `current` (each item as the
 * projection holds it now), a record no longer held by `owner` (erased at
 * offboarding) gives no entry.
 */
export function twinAnswerEntries(
  events: readonly MemoryEvent[],
  owner: string,
  asks: ReadonlyMap<string, DisclosureEntry> = new Map(),
  current?: (itemId: string) => MemoryItem | undefined,
): DisclosureEntry[] {
  return events.flatMap((e) => {
    const link = twinAnswerIn(e);
    if (link === undefined || link.person !== owner) return [];
    if (current !== undefined && current(link.item_id)?.owner !== owner) return [];
    return [answerEntry(link, asks.get(link.record.read_id))];
  });
}

/** Whether `viewer` reads from its own person context: the person, or its agent under the same id. */
const ownPersonContext = (viewer: Actor) =>
  viewer.level === "person" && viewer.memberships.includes(viewer.id);

/**
 * The grant a read's `grants_used` names first, on the item as it stood then.
 * The read stored its labels as its reader was shown them (read.ts, through
 * visible.ts disclosedGrantsUsed): `grants[<i>]:<to>` where `<i>` is the
 * place among the grants naming the reader, not on the item (review F1). So
 * the index is taken among `reader`'s grants, and kept only when its `to`
 * agrees with the label's; otherwise the first grant naming the reader whose
 * `to` is the label's, else none.
 */
function grantOf(then: MemoryItem, used: readonly string[], reader: string): Grant | null {
  const label = used.map((l) => /^grants\[(\d+)\]:(.*)$/s.exec(l)).find((m) => m !== null);
  if (label === undefined || label === null) return null;
  const to = label[2] as string;
  const readers = then.grants.filter((g) => grantMatches(g.to, reader));
  const at = readers[Number(label[1])];
  if (at !== undefined && at.to === to) return at;
  return readers.find((g) => g.to === to) ?? null;
}

const sameGrant = (a: Grant, b: Grant) =>
  a.to === b.to &&
  a.class === b.class &&
  a.mode === b.mode &&
  (a.expires === b.expires ||
    (a.expires !== undefined &&
      b.expires !== undefined &&
      compareTimestamps(a.expires, b.expires) === 0));

/** Whether `grant` holds on `now` at `at`: held, ended past its expiry, or removed. */
function grantNow(grant: Grant, now: MemoryItem, at: string): DisclosedItem["grant_now"] {
  const kept = now.grants.find((g) => sameGrant(g, grant));
  if (kept === undefined) return "removed";
  return kept.expires !== undefined && compareTimestamps(kept.expires, at) <= 0 ? "ended" : "held";
}

function entryOf(
  shown: ReadShownToOwner,
  event: MemoryEvent,
  then: ReadonlyMap<string, MemoryItem>,
  view: EventView,
  rows: ReadonlyMap<number, AttestationRecord>,
  acts: boolean,
): DisclosureEntry {
  const items = shown.items
    .map((x): DisclosedItem => {
      const was = then.get(x.item_id) as MemoryItem;
      const grant = x.grants_used.length > 0 ? grantOf(was, x.grants_used, shown.reader) : null;
      const now = view.current(x.item_id) as MemoryItem;
      return {
        item_id: x.item_id,
        version: was.version,
        scope: was.scope,
        class: was.class,
        content: was.content as DisclosedItem["content"],
        admitted_by: x.grants_used.length > 0 ? "grant" : "membership",
        policy_id: x.policy_id,
        grant,
        grant_now: grant === null ? null : grantNow(grant, now, view.at),
      };
    })
    // By id, so not even their order tells the read's ranks.
    .sort((a, b) => (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0));
  return {
    kind: shown.asked ? "ask" : "read",
    read_id: shown.read_id,
    reader: shown.reader,
    at: shown.at,
    outcome: shown.asked
      ? (event.item_ids ?? []).length > 0
        ? "evidence"
        : "refused"
      : "returned",
    verified: verificationOf(event, rows, acts),
    items,
  };
}

/**
 * The owner's record as `viewer` is shown it, over `events` (the log, in seq
 * order), the explanation rows of each read by read id (rank order), and the
 * attestation rows by seq. Pure: decides nothing and appends nothing.
 */
export function disclosuresShownTo(
  viewer: Actor,
  events: readonly MemoryEvent[],
  view: EventView,
  explanations: ReadonlyMap<string, readonly Explanation[]>,
  rows: ReadonlyMap<number, AttestationRecord>,
  query: DisclosureQuery = {},
): DisclosureRecord {
  const owner = viewer.id;
  if (!ownPersonContext(viewer))
    return {
      answered: false,
      reason: `${owner} reads the record of what was told to whom only from its own person context, so nothing is shown`,
      owner,
      at: view.at,
      entries: [],
    };
  // Each item as it stood before each read: the projection rule over the log.
  const then = new Map<string, MemoryItem>();
  const entries: DisclosureEntry[] = [];
  // Each ask's entry by read id, for the answers that join it (card TW17).
  const asks = new Map<string, DisclosureEntry>();
  for (const event of events) {
    if (event.op === "read") {
      // The owner when read, while the viewer still owns it now (see the module comment).
      const ownerOf = (id: string) => {
        const was = then.get(id);
        const now = view.current(id);
        if (was === undefined || now === undefined || !ownsItem(view.policy, viewer, now))
          return undefined;
        return was.owner;
      };
      const shown = readShownToOwner(owner, event, explanations.get(event.id) ?? [], ownerOf);
      if (shown !== null) {
        const entry = entryOf(shown, event, then, view, rows, query.acts !== false);
        entries.push(entry);
        if (entry.kind === "ask") asks.set(entry.read_id, entry);
      }
      continue;
    }
    // A twin's answer (card TW17), at its place in the log, while its record is held.
    const answered = twinAnswerEntries([event], owner, asks, view.current);
    entries.push(...answered);
    if (event.item_id === null) continue;
    if (erases(event)) {
      then.delete(event.item_id);
      continue;
    }
    const after = applyEvent(then.get(event.item_id), event);
    if (after !== undefined) then.set(event.item_id, after);
  }
  const one = query.item_id;
  const listed =
    one === undefined
      ? entries
      : entries.flatMap((e) => {
          const items = e.items.filter((i) => i.item_id === one);
          return items.length === 0 ? [] : [{ ...e, items }];
        });
  return {
    answered: true,
    reason: recordReason(owner, listed, one),
    owner,
    at: view.at,
    entries: listed,
  };
}

/** The record's one line: how many reads and asks, never anything the entries do not show. */
function recordReason(owner: string, entries: readonly DisclosureEntry[], one?: string): string {
  const reads = entries.filter((e) => e.kind === "read");
  const asks = entries.filter((e) => e.kind === "ask");
  const answers = entries.filter((e) => e.kind === "answer");
  const refused = asks.filter((e) => e.outcome === "refused").length;
  const readers = new Set(entries.map((e) => e.reader)).size;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  // The answers' clause only when there is one, so a record without answers reads as before.
  const answered =
    answers.length === 0 ? "" : `, and ${plural(answers.length, "answer")} your twin gave`;
  return `${owner}'s record of what was told to whom${one === undefined ? "" : ` about item ${one}`}: ${plural(reads.length, "read")} through your grants and ${plural(asks.length, "ask")} of your twin (${refused} refused)${answered}, by ${plural(readers, "reader")}`;
}

/** Every stored explanation row, by read id, in rank order. */
function explanationRows(db: Db): Map<string, Explanation[]> {
  const out = new Map<string, Explanation[]>();
  for (const row of db
    .prepare("SELECT read_id, body FROM explanations ORDER BY read_id, rank")
    .all()) {
    const id = String(row.read_id);
    out.set(id, [...(out.get(id) ?? []), JSON.parse(String(row.body)) as Explanation]);
  }
  return out;
}

/**
 * The owner's record over a plane's log (the route's and the CLI's entry;
 * not a Plane method, as it reads only the log, as eventAttestations does):
 * the viewer's own, judged at the read's access time (never before the log's
 * head). Decides nothing and appends no event. An invalid actor, time or
 * item id is refused with InvalidCallError before the log is read.
 */
export function disclosures(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
  query: DisclosureQuery = {},
): DisclosureRecord {
  checkCall(actor, at, "disclosures");
  if (query.item_id !== undefined && !Id.safeParse(query.item_id).success)
    throw new InvalidCallError(
      `disclosures: invalid item_id ${JSON.stringify(query.item_id)}; expected an item id`,
    );
  const items = new Map(currentItems(deps.db).map((i) => [i.id, i]));
  const view: EventView = {
    policy: deps.policy,
    at: accessTime(deps.db, at),
    current: (id) => items.get(id),
  };
  return disclosuresShownTo(
    actor,
    allEvents(deps.db),
    view,
    explanationRows(deps.db),
    readAttestations(deps.db),
    query,
  );
}

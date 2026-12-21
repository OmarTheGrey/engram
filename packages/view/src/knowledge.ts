// The Knowledge screens' logic (card E9.3): pure functions from what POST
// /knowledge/sources, /knowledge/lineage and /knowledge/conflicts returned to
// what the view shows. No policy is decided here (AGENTS.md rule 1): which
// items, versions and reads the viewer may see is core's answer
// (plane/knowledge.ts), and whether a resolution lands is the write gate's
// decision, which the view shows with its event's rule and reason. These
// functions label, order and look up ids among what the answer holds.
import type {
  LineageItem,
  LineageRead,
  LineageResponse,
  LineageVersion,
  OpenConflict,
  ResolveConflictResponse,
  SourceSummary,
} from "@engram/sdk";
import { contentText, eventName, validityText } from "./view.ts";

/** The Knowledge screens' location hash. */
export const KNOWLEDGE_HASH = "#/knowledge";

/** What the lineage panel says of reads, beside them (card E9.3). */
export const READS_NOTE =
  "Only your own reads are listed. A read is shown to its reader alone, as on the timeline, so another member's reads of these items are neither named nor counted.";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A source hash shortened for a label: its algorithm and the first twelve characters. */
export function shortHash(hash: string): string {
  const at = hash.indexOf(":");
  const digest = at < 0 ? hash : hash.slice(at + 1);
  const head = at < 0 ? "" : hash.slice(0, at + 1);
  return digest.length > 12 ? `${head}${digest.slice(0, 12)}...` : hash;
}

/** One source in the list: its ref, and how many items and revisions the viewer is shown. */
export function sourceLabel(s: SourceSummary): string {
  return `${plural(s.items, "item")} from ${plural(s.hashes.length, "revision")}, cited as ${s.kinds.join(", ")}`;
}

/** An id a supersession link names, and whether the panel lists that item. */
export interface LinkedId {
  id: string;
  /** Whether the item is one of the lineage's items, so the view can point at it. */
  listed: boolean;
}

/** One item of the lineage panel as the view shows it. */
export interface LineageRow {
  id: string;
  text: string;
  scope: string;
  owner: string;
  status: string;
  validity: string;
  /** The source revision it records, from 1, in the order of the lineage's hashes. */
  revision: number;
  revisions: number;
  hash: string;
  versions: { key: string; label: string }[];
  supersedes: LinkedId[];
  supersededBy: LinkedId[];
  reads: { eventId: string; label: string; byId: boolean }[];
}

/**
 * A version as one line: its number, the event that made it, its window,
 * and what its provenance cites: this source's revision, or another ref a
 * version before a change of provenance cited (review finding E9.3-7).
 */
export function versionLabel(v: LineageVersion, sourceRef: string): string {
  const cites =
    v.ref === sourceRef ? `source ${shortHash(v.hash)}` : `cited ${v.ref} at ${shortHash(v.hash)}`;
  return `v${v.version}, ${v.op} by ${v.actor} at ${v.ts} (${eventName({ id: v.event_id, seq: v.seq })}), ${v.status}, ${validityText(v)}, ${cites}`;
}

/** One of the viewer's reads as one line. */
export function readLabel(r: LineageRead): string {
  return `your ${r.by_id ? "read by id" : "read"} at ${r.ts} (${eventName({ id: r.event_id, seq: r.seq })}) returned it at rank ${r.rank}`;
}

/** The lineage panel's rows, in the answer's order, each link marked by whether the panel lists it. */
export function lineageRows(lineage: LineageResponse): LineageRow[] {
  const listed = new Set(lineage.items.map((i) => i.item.id));
  const link = (id: string): LinkedId => ({ id, listed: listed.has(id) });
  return lineage.items.map((i: LineageItem) => ({
    id: i.item.id,
    text: contentText(i.item),
    scope: i.item.scope,
    owner: i.item.owner,
    status: i.item.status,
    validity: validityText(i.item),
    revision: lineage.hashes.indexOf(i.item.provenance.hash) + 1,
    revisions: lineage.hashes.length,
    hash: i.item.provenance.hash,
    versions: i.versions.map((v) => ({ key: v.event_id, label: versionLabel(v, lineage.ref) })),
    supersedes: i.supersedes.map(link),
    supersededBy: i.superseded_by.map(link),
    reads: i.reads.map((r) => ({ eventId: r.event_id, label: readLabel(r), byId: r.by_id })),
  }));
}

/** How many reads of the viewer's the lineage holds, over all its items. */
export const readCount = (lineage: LineageResponse) =>
  lineage.items.reduce((n, i) => n + i.reads.length, 0);

/** One side of a conflict as the view names it: its content when shown, else its id alone. */
export interface ConflictSideView {
  id: string;
  text: string | null;
  validity: string | null;
}

/** One conflict as the view shows it. */
export interface ConflictView {
  findingId: string;
  scope: string;
  message: string;
  flagged: ConflictSideView;
  other: ConflictSideView;
  /** Whether card L6 proposes a close of the other side, which the supersede action writes. */
  canSupersede: boolean;
  /** The end the close would set, when it is proposed. */
  closeAt: string | null;
}

const side = (s: OpenConflict["flagged"]): ConflictSideView => ({
  id: s.item_id,
  text: s.item === null ? null : contentText(s.item),
  validity: s.item === null ? null : validityText(s.item),
});

export function conflictView(c: OpenConflict): ConflictView {
  const close = c.supersede?.action === "close" ? c.supersede : null;
  return {
    findingId: c.finding.id,
    scope: c.finding.scope ?? "no scope",
    message: c.finding.message,
    flagged: side(c.flagged),
    other: side(c.other),
    canSupersede: close !== null,
    closeAt: close?.valid_to ?? null,
  };
}

/**
 * What the view asks before a supersede: both items by id, what the write
 * does, and that the earlier item leaves every member's reads at once, held
 * close or not (ADR 0058, Consequences; review finding E9.3-2).
 */
export function supersedeQuestion(c: ConflictView): string {
  return `Supersede item ${c.other.id} by item ${c.flagged.id}? This writes ${c.other.id}'s next version with its validity ending at ${c.closeAt ?? "the later item's start"}. It leaves everyone's reads now; where its scope requires review, the close then waits for a reviewer, and an approval keeps it closed.`;
}

/** What the view asks before retiring the flagged item (card E8.7's retire). */
export function retireFlaggedQuestion(c: ConflictView): string {
  return `Retire item ${c.flagged.id} and keep ${c.other.id}? This writes ${c.flagged.id}'s next version retired; reads stop returning it.`;
}

/** What the view says about the plane's decision on a resolution. */
export interface ConflictOutcome {
  findingId: string;
  resolution: string;
  decision: ResolveConflictResponse["event"]["decision"];
  op: string;
  itemId: string | null;
  policyId: string;
  reason: string;
  eventId: string;
}

/** A resolve's answer (a supersede, or card E8.7's retire of the flagged item) as the view reports it. */
export const conflictOutcome = (
  findingId: string,
  resolution: string,
  event: ResolveConflictResponse["event"],
): ConflictOutcome => ({
  findingId,
  resolution,
  decision: event.decision,
  op: event.op,
  itemId: event.item_id,
  policyId: event.policy_id,
  reason: event.reason,
  eventId: event.id,
});

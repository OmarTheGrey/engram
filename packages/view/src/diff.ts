// The diff view's logic (card E8.10): from what POST /diff returned to the
// viewer (core's scopeDiff) to what the inspector's diff screen shows. No
// policy is decided here (AGENTS.md rule 1): which items are added, removed or
// changed, which versions are withheld and which fields differ are core's
// answer; these functions read the form, label and lay out.
import type { DiffEntry, DiffPoint, DiffSide, Grant, MemoryItem, ScopeDiff } from "@engram/sdk";
import { versionText } from "./provenance.ts";

/** The diff screen's location hash. */
export const DIFF_HASH = "#/diff";

/** How a side's point is given on the form: a time, an event seq, or the default. */
export type PointKind = "default" | "at" | "seq";

/**
 * The point a form's kind and text name, undefined for the default (the
 * server's: a day before its clock for `from`, its clock for `to`), or a
 * sentence saying what is wrong.
 */
export function pointFrom(kind: PointKind, text: string): DiffPoint | undefined | string {
  const t = text.trim();
  if (kind === "default") return undefined;
  if (kind === "seq") {
    if (!/^-?\d+$/.test(t) || Number(t) < -1)
      return "A seq is a whole number, -1 for before the first event.";
    return { seq: Number(t) };
  }
  if (t === "") return "Give a time, for example 2026-10-29 or 2026-10-29T12:00:00Z.";
  const at = /^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T00:00:00.000Z` : t;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(at) || Number.isNaN(Date.parse(at)))
    return "A time is UTC, as 2026-10-29 or 2026-10-29T12:00:00Z.";
  return { at };
}

/** The key a viewer's last visit to a scope's diff is kept under in the browser. */
export const lastVisitKey = (viewerId: string, scope: string) =>
  `engram.diff.visit:${viewerId}:${scope}`;

/**
 * The last visit an answer leaves to keep, or null to keep the one there is:
 * only a comparison up to now (the second point left at its default) is a
 * visit; one up to an earlier point looks at history (review finding E8.10-5).
 */
export function visitToRemember(toKind: PointKind, diff: ScopeDiff): string | null {
  if (toKind !== "default" || !diff.answered || diff.to === null) return null;
  return diff.to.at;
}

/**
 * Whether a refused comparison means the kept visit should be forgotten: only
 * when the server refused the kept visit itself as after now (its clock went
 * back), the first point being that visit and the second the default. Any
 * other refusal, a reversed comparison above all, keeps it (verification V-2).
 */
export function forgetsVisit(
  status: number,
  message: string,
  fromKind: PointKind,
  fromText: string,
  toKind: PointKind,
  kept: string | null,
): boolean {
  return (
    status === 400 &&
    kept !== null &&
    fromKind === "at" &&
    fromText === kept &&
    toKind === "default" &&
    message.includes(`${kept} is after now`)
  );
}

/** A resolved side as one line: its point, the seq it folds, its time and its count. */
export function sideText(side: DiffSide): string {
  const asked = "seq" in side.point ? `after seq ${side.point.seq}` : `at ${side.point.at}`;
  const items = `${side.items} item${side.items === 1 ? "" : "s"} you could read`;
  // A server under --noninterference answers no seq (card GV31): the log as it stood then.
  const log = typeof side.seq === "number" ? `the log to seq ${side.seq}` : "the log as it stood";
  return `${asked}: ${log}, judged at ${side.at}; ${items}`;
}

/** The counts as one sentence, for a screen reader's live region as for the eye. */
export function countsText(diff: ScopeDiff): string {
  const { added, removed, changed, unchanged } = diff.counts;
  return `${added} added, ${removed} removed, ${changed} changed, ${unchanged} unchanged.`;
}

/** Why an item is in its section: what core's cause says, in words. */
export function causeText(entry: Pick<DiffEntry, "change" | "cause">): string {
  if (entry.change === "changed") return "readable at both points, and changed";
  const where = entry.change === "added" ? "at the first point" : "at the second point";
  switch (entry.cause) {
    case "absent":
      return entry.change === "added"
        ? "new: not in the log at the first point"
        : "not yet in the log";
    case "erased":
      return "erased at an offboarding; the log keeps only a redacted copy";
    case "moved":
      return `in another scope ${where}`;
    case "not-active":
      return `not active ${where} (a candidate, or retired)`;
    case "expired":
      return `past its ttl ${where}`;
    case "outside-validity":
      return `outside its validity window ${where}`;
    default:
      return "";
  }
}

/** What the screen says of the sides whose version is withheld, or null when none is. */
export function withheldText(withheld: DiffEntry["withheld"]): string | null {
  if (withheld.length === 0) return null;
  const which =
    withheld.length === 2
      ? "Both versions are"
      : withheld[0] === "before"
        ? "The version at the first point is"
        : "The version at the second point is";
  return `${which} withheld: the timeline would not show it to you now (retired, past its ttl, outside its validity window, or out of the scope).`;
}

/** One field of a changed item, before and after, as text. */
export interface FieldRow {
  field: DiffEntry["fields"][number];
  label: string;
  before: string;
  after: string;
  /** Content is shown as a text diff (the item page's TextDiff); every other field as two values. */
  text: boolean;
}

/** One item of a section. */
export interface DiffRow {
  itemId: string;
  change: DiffEntry["change"];
  /** The content of the version shown (after, else before), or null when both are withheld or absent. */
  content: string | null;
  cause: string;
  withheld: string | null;
  fields: FieldRow[];
  /** A changed item whose differing fields are not shown, since a version is withheld. */
  fieldsWithheld: boolean;
}

const LABELS: Record<FieldRow["field"], string> = {
  content: "content",
  status: "status",
  valid_from: "valid from",
  valid_to: "valid to",
  ttl: "ttl",
  confidence: "confidence",
  class: "class",
  owner: "owner",
  grants: "grants",
  lineage: "lineage",
  provenance: "provenance",
  version: "version",
};

const grantText = (g: Grant) =>
  [g.to, g.class, g.mode, g.expires ? `until ${g.expires}` : null].filter(Boolean).join(" ");

/** A field's value as text. */
export function fieldText(item: MemoryItem, field: FieldRow["field"]): string {
  switch (field) {
    case "content":
      return versionText(item);
    case "valid_to":
      return item.valid_to ?? "open";
    case "ttl":
      return item.ttl === null ? "none" : `${item.ttl} s`;
    case "grants":
      return item.grants.length === 0 ? "none you may see" : item.grants.map(grantText).join("; ");
    case "lineage":
      return item.lineage.length === 0 ? "none you may see" : item.lineage.join(", ");
    case "provenance": {
      // Every part that can differ (review finding E8.10-7): a change of hash,
      // model or session entry alone shows in the text.
      const p = item.provenance;
      return [
        `${p.kind} ${p.ref} by ${p.actor}`,
        `hash ${p.hash.slice(0, "sha256:".length + 12)}`,
        p.model === undefined ? null : `model ${p.model}`,
        p.session_entry_id === undefined ? null : `session entry ${p.session_entry_id}`,
      ]
        .filter((part) => part !== null)
        .join(", ");
    }
    default:
      return String(item[field]);
  }
}

/** A row of the diff: its content, cause, what is withheld and its field changes. */
export function diffRow(entry: DiffEntry): DiffRow {
  const shown = entry.after ?? entry.before;
  const { before, after } = entry;
  const fields =
    before !== null && after !== null
      ? entry.fields.map((field) => ({
          field,
          label: LABELS[field],
          before: fieldText(before, field),
          after: fieldText(after, field),
          text: field === "content",
        }))
      : [];
  return {
    itemId: entry.item_id,
    change: entry.change,
    content: shown === null ? null : versionText(shown),
    cause: causeText(entry),
    withheld: withheldText(entry.withheld),
    fields,
    fieldsWithheld: entry.change === "changed" && entry.withheld.length > 0,
  };
}

export interface DiffSection {
  change: DiffEntry["change"];
  title: string;
  rows: DiffRow[];
}

/** The three sections in order, each with its rows. */
export function diffSections(diff: ScopeDiff): DiffSection[] {
  const of = (change: DiffEntry["change"], title: string): DiffSection => ({
    change,
    title,
    rows: diff.entries.filter((e) => e.change === change).map(diffRow),
  });
  return [of("added", "Added"), of("removed", "Removed"), of("changed", "Changed")];
}

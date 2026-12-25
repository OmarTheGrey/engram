// Plane.export (card E9.8, review finding E9.8-3): the actor's memory bundle
// (portable.ts, `bundleRows`) and one audit event. Export applies the read
// matrix and hands out candidate, retired and expired content, so it is a
// policy decision and is logged (AGENTS.md rule 3): one `read` event of
// decision allow, by the exporter, naming no item and no scope, so only its
// maker sees it (visible.ts), as every read event. Its reason counts the
// rows and events and names the policy; it carries no `item_ids`, so an
// export never counts toward an item's utility (ADR 0025) and the read path's
// counts (read-reason.ts) do not apply to it. No schema change: the op, the
// fields and their meaning are a read's.
//
// Portability (card TW31): every row carries its class (portable.ts), and a
// portable export keeps the provided and observed rows only. The reason
// counts the rows by class and, for a portable export, what it left out, so
// the log says in counts how much less than the person's memory it gave.
import { type Actor, checkCall } from "../actor.ts";
import { allEvents, appendEvent, currentItems } from "../events.ts";
import type { PlaneDeps } from "../plane.ts";
import { readRuleId } from "../policy/evaluate.ts";
import {
  type BundleOptions,
  type BundleOptOut,
  type BundleRow,
  bundleOptOuts,
  bundleRows,
  type ClassCounts,
  classCounts,
  isPortable,
  type NotPortable,
  notPortable,
} from "../portable.ts";
import { type MemoryEvent, UNLABELLED_VERSION } from "../schema.ts";
import { disclosedEvent, disclosedItem } from "../visible.ts";
import { PORTABILITY_CLASSES } from "./origins.ts";
import { accessTime } from "./read.ts";
import { withholdLookup } from "./withheld.ts";

/**
 * What Plane.export returns: the bundle's rows, the event that recorded the
 * export, whether it was portable, and the rows of each class it holds and
 * left out (card TW31).
 */
export interface ExportResult {
  rows: BundleRow[];
  event: MemoryEvent;
  portable: boolean;
  classes: ClassCounts;
  omitted: ClassCounts;
  /** The rows a portable export left out, each with its class, reason and next step, ordered by id; empty otherwise. */
  left_out: NotPortable[];
  /** The consent opt-outs the exporter declared for its own person scope (card TW40's review, F9); empty for anyone else. */
  consent: BundleOptOut[];
}

/** The words an export event's reason starts with; no read path reason does. */
const EXPORT_REASON_PREFIX = "exported ";

/**
 * Whether `event` records an export (Plane.export) rather than a read: a
 * read event naming no item whose reason starts "exported " (a read's reason
 * starts "returned "). The dogfood report counts reads without it (card
 * E9.8, finding E9.8-9).
 */
export function isExportEvent(event: Pick<MemoryEvent, "op" | "item_id" | "reason">): boolean {
  return (
    event.op === "read" && event.item_id === null && event.reason.startsWith(EXPORT_REASON_PREFIX)
  );
}

/** A count per class as words: `provided 2, observed 1, ...`, the classes `only` names, or all. */
export function classText(
  counts: ClassCounts,
  only: (c: (typeof PORTABILITY_CLASSES)[number]) => boolean = () => true,
): string {
  return PORTABILITY_CLASSES.filter(only)
    .map((c) => `${c} ${counts[c]}`)
    .join(", ");
}

/**
 * The reason an export's event carries: the rows and events, the policy,
 * the count per class and, for a portable export, what it left out.
 */
export function exportReason(
  rows: readonly BundleRow[],
  policy: PlaneDeps["policy"],
  omitted?: ClassCounts,
): string {
  const events = rows.reduce((n, r) => n + r.events.length, 0);
  const counts = classCounts(rows);
  const base =
    `${EXPORT_REASON_PREFIX}${rows.length} item${rows.length === 1 ? "" : "s"} with ${events} event${events === 1 ? "" : "s"} ` +
    `as a ${omitted === undefined ? "" : "portable "}bundle under ${policy.id} v${policy.version}: the exporter's own person scope and its own ` +
    "items in the other scopes the read matrix lets it read, of every status";
  if (omitted === undefined) return `${base}; by portability class: ${classText(counts)}`;
  return (
    `${base}, the provided and observed only; by portability class: ${classText(counts, isPortable)}; ` +
    `left out as not portable: ${classText(omitted, (c) => !isPortable(c))}`
  );
}

/**
 * The rows and the one event, in one transaction, so the bundle is the log
 * as it stood when the event was appended. Refuses an invalid actor or time
 * with InvalidCallError, before the log is read.
 */
export async function exportBundle(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  options: BundleOptions = {},
): Promise<ExportResult> {
  checkCall(actor, at, "export");
  const { db, policy, newId } = deps;
  return db.transaction(() => {
    const items = currentItems(db);
    // Each row as the exporter is shown it (card RD1, visible.ts): a row it
    // holds but does not own shows only the grants naming it, and no grantee
    // in a grant change's reason; every row only the lineage ids it may ask
    // for by id (ADR 0047).
    const projected = new Map(items.map((i) => [i.id, i]));
    const when = accessTime(db, at);
    const withheld = withholdLookup(db, when, policy);
    const view = {
      policy,
      at: when,
      current: (i: string) => projected.get(i),
      ...(withheld === undefined ? {} : { withheld }),
    };
    // Every row is classed from the log as it stands (portable.ts); a
    // portable export keeps the provided and observed ones.
    const portable = options.portable === true;
    const all = bundleRows(policy, actor, items, allEvents(db));
    const left = all.filter((row) => portable && !isPortable(row.portability));
    const rows = all
      .filter((row) => !portable || isPortable(row.portability))
      .map((row) => ({
        ...row,
        item: disclosedItem(actor, row.item, view),
        events: row.events.map((e) => disclosedEvent(actor, e, view)),
      }));
    const omitted = classCounts(left);
    const event = appendEvent(db, {
      id: newId(),
      ts: at,
      op: "read",
      item_id: null,
      actor: actor.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: exportReason(rows, policy, portable ? omitted : undefined),
      policy_id: readRuleId(policy, actor),
      schema_version: UNLABELLED_VERSION,
    });
    return {
      rows,
      event,
      portable,
      classes: classCounts(rows),
      omitted,
      left_out: left.map(notPortable),
      consent: bundleOptOuts(db, actor),
    };
  });
}

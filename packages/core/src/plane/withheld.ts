// The read filter's withhold check for every caller of the read filter but
// Plane.read itself (card TW11, ADR 0069): who-can-read, the scope list,
// explain-absent, the supersede plan, the scope diff, the lints, the
// findings and every answer that shows an item through visible.ts's
// EventView. A leaf beside read.ts, so those callers import it without a
// cycle through the plane's withhold acts (plane/withhold.ts). Since card
// GV10, given the policy, the check keeps an item above the reader's
// clearance too (policy/clearance.ts), as ADR 0069's decision 4 keeps a
// withheld one: every caller that passes its policy answers for such an item
// as for an id the log never held.

import type { Actor } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { clearanceOn, cleared } from "../policy/clearance.ts";
import {
  facetOfContent,
  holding,
  liftedRowId,
  ownRead,
  type RebuiltWithholdRow,
  rowOfSetEvent,
  type Withheld,
  type WithholdRow,
  widenRefusal,
  withheldFrom,
} from "../policy/withhold.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../schema.ts";
import { OFFBOARD_REPORT_ID } from "./commit.ts";
import { heldOne } from "./hits.ts";
import { accessTime, logHead, withholdMarked } from "./read.ts";
import { withholdRows } from "./withhold-table.ts";

/**
 * The read filter's withhold check for a caller other than Plane.read, at
 * `at` (an access time, never before the log's head). Lazy: it asks the log
 * nothing until it is first asked about an item for a reader who is not the
 * item's owner, so a call that never shows another's item (an owner's
 * acceptance, say) runs no statement it did not run before; then it reads
 * the log's head, so it is current on any handle, and the rows only once the
 * log ever held an allowed set or pause. A row covers only an item its
 * person owns (policy/withhold.ts covers), so the rows read are the item
 * owner's, by one seek of the person index per owner asked about, each kept
 * for the lookup's life (card GV8; card GV52, row 32): never the whole
 * table, and never the rows of a person whose items the caller does not show.
 */
export function withholdLookup(
  db: Db,
  at: string,
  policy: Policy | undefined,
  purpose?: string,
): Withheld {
  let marked: boolean | undefined;
  const byOwner = new Map<string, Withheld | undefined>();
  // Card GV10: under a policy with the clearance filter, an item above the
  // reader's clearance (for `purpose`, absent for a read declaring none) is kept as a
  // withheld one is, by its columns alone; no statement is run for it.
  const on = policy !== undefined && clearanceOn(policy);
  return (reader, item) => {
    if (ownRead(reader, item)) return false;
    if (on && !cleared(policy as Policy, reader, item, purpose)) return true;
    if (marked === undefined) {
      logHead(db);
      marked = withholdMarked(db);
    }
    if (!marked) return false;
    if (!byOwner.has(item.owner))
      byOwner.set(item.owner, withheldFrom(withholdRows(db, item.owner), at));
    return byOwner.get(item.owner)?.(reader, item) ?? false;
  };
}

/**
 * withholdLookup's answer for a caller that shows or acts on one item (card
 * GV59d2): of what the item's owner keeps back it reads one row about that
 * item, the same width whatever else they do, where withholdLookup reads a row
 * for each. As lazy, and as current.
 */
export function itemLookup(db: Db, at: string, policy: Policy | undefined): Withheld {
  let marked: boolean | undefined;
  const asked = new Map<string, ReturnType<typeof heldOne>>();
  const on = policy !== undefined && clearanceOn(policy);
  return (reader, item) => {
    if (ownRead(reader, item)) return false;
    if (on && !cleared(policy as Policy, reader, item)) return true;
    if (marked === undefined) {
      logHead(db);
      marked = withholdMarked(db);
    }
    // A withhold covers what lies in its person's own scope (policy/withhold.ts covers).
    if (!marked || item.scope !== item.owner) return false;
    const key = `${item.id} ${item.owner}`;
    let held = asked.get(key);
    if (held === undefined) {
      held = heldOne(db, item.owner, item.id, at);
      asked.set(key, held);
    }
    return held.all || held.facet(facetOfContent(item.content));
  };
}

/**
 * The rows in force at `at` that cover `item`, read as withholdLookup reads
 * them (none on a log that never held a withhold): for an answer that names
 * what holds an item back, to its owner.
 */
export function heldRows(db: Db, item: MemoryItem, at: string): WithholdRow[] {
  logHead(db);
  return withholdMarked(db) ? holding(withholdRows(db, item.owner), item, at) : [];
}

/**
 * Why a version of `held` in `toScope`, or its promotion into it, is refused
 * while a withhold in force holds it (card GV50, item 2; policy/withhold.ts
 * widenRefusal), or null. Only a move asks the log anything: a version or
 * a promotion that stays in the item's scope returns at once. A move reads
 * the log's head first (accessTime, which refreshes withholdMarked: the
 * write path's own head is commit.ts's seq and leaves the mark as the
 * handle last read it), then the rows behind the mark, so a log that never
 * held a withhold reads none. The rows are judged at the log's access time,
 * as unlessHeld judges them.
 */
export function widenedRefusal(
  db: Db,
  held: MemoryItem | undefined,
  toScope: string,
  at: string,
  act: "version" | "promotion",
): { reason: string; policy_id: string } | null {
  if (held === undefined || toScope === held.scope) return null;
  const access = accessTime(db, at);
  if (!withholdMarked(db)) return null;
  return widenRefusal(withholdRows(db, held.owner), held, toScope, access, act);
}

/**
 * `item` as an act that names it by id takes it (card TW11's review, F1 and
 * F3): undefined when a withhold in force at `at` (judged at the log's
 * access time) keeps it from `actor`, so a promotion, an approval, a
 * procedure's admission, a grant change, a confirmation or a write under its
 * id answers as for an id the log never held, to a grantee and to a member
 * of the owner's scope alike. Its owner is always given it.
 */
export function unlessHeld(
  db: Db,
  actor: Actor,
  item: MemoryItem | undefined,
  at: string,
  policy: Policy | undefined,
): MemoryItem | undefined {
  if (item === undefined || ownRead(actor, item)) return item;
  return itemLookup(db, accessTime(db, at), policy)(actor, item) ? undefined : item;
}

/**
 * The withhold rows as they stood after the last of `events` (the log in seq
 * order, from its start), rebuilt from the log alone (card GV31's seventh fix
 * pass), never from the side table, which a release, a resume or an
 * offboarding has since changed: each allowed set or pause adds its row, each
 * allowed release or resume removes the row it names, and an offboarding's
 * report removes every row of its person, as its sweep of the table does
 * (side-tables.ts). In the order set. For an answer that must be the same
 * whenever it is recomputed, as a signed audit report's counts are.
 */
export function withholdRowsAt(events: readonly MemoryEvent[]): RebuiltWithholdRow[] {
  const rows = new Map<string, RebuiltWithholdRow>();
  for (const e of events) {
    const set = rowOfSetEvent(e);
    if (set !== undefined) {
      rows.set(set.id, set);
      continue;
    }
    const lifted = liftedRowId(e);
    if (lifted !== undefined) {
      rows.delete(lifted);
      continue;
    }
    const left =
      e.op === "retire" && e.decision === "allow" && e.policy_id === OFFBOARD_REPORT_ID
        ? e.scope_from
        : null;
    if (left !== null)
      for (const [id, r] of rows) if (r.person === left || r.set_by === left) rows.delete(id);
  }
  return [...rows.values()];
}

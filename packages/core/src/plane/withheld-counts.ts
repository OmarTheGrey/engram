// The withheld-recall counts (card GV24; ADR 0073 decisions 19 and 21, and
// its amendment of 2026-12-13, decision 30): what clearance costs in recall,
// per purpose, never content. Pure: it reads events, a policy and the
// projected items it is given, and appends nothing.
//
// Per purpose (each of the policy's purposes.list, a purpose a guard in the
// log declared that the list no longer holds, and null for guards declaring
// none):
//
// - guards: the guards' read events that declared it, from the log's own
//   record (read-reason.ts readGuard and readPurpose); a plain read is no
//   guard and is not counted, nor a read rolled up by card GV18, whose stub
//   no longer carries a guard's reason, nor a guard its deadline cut at the
//   lock, which recorded nothing (card GV7);
// - released_nothing: of those, the guards that returned no item;
// - cut_by_clearance: per declared category, the active items no clearance
//   for that purpose reaches, so that no reader but the item's owner is
//   given them under it: no entry of `sensitivity.clearance` for the purpose
//   reaches the item's effective level in its effective category, or the
//   purpose's reach (`purposes.reach`) stops below it (policy/clearance.ts
//   clearanceReaders). Items in a category the policy no longer declares
//   are counted under `undeclared`, since they are admitted to no reader
//   but their owner.
//
// Why not each guard's own clearance cut (a `decision` entry of card GV24):
// the guard reads no partition above its asker's clearance (card GV10's
// level partition, timing parity), so its event cannot count what it never
// read, and adding a statement that reads those partitions would break that
// parity on the guard's path. The count here is the policy's own: what no
// asker under a purpose is given, the floor of what clearance costs it, read
// off the projection when an auditor asks, never on the guard's path.
//
// What is not told, and what still is (card GV24's review, finding 3). A
// count from 1 to minimum - 1 is answered null, and every other count as the
// step of five it lies in, rounded down, so that comparing two answers tells
// of a single act only when that act crosses a step: before the review one
// more guard moved 6 to 7. The minimum is a multiple of five, or a caller
// could ask with every minimum and learn a count exactly. A cell is null too
// when what is left of a total its reader knows would be from 1 to 4: the
// purpose's own guards for released_nothing, and for guards every guard in
// the log and each total the caller names (the route gives POST /guard/stats'
// guards, which the same reader is answered). Zero is told as zero, unless
// that rule keeps it back. So null means not shown, and never says which of
// the two reasons it is.
//
// This is no promise that the counts tell nothing of one person: an act that
// crosses a step still shows, to a reader who asks before and after it. The
// counts are therefore the operator's, and an actor `--stats-reader` names is
// trusted as a reader of the decision export is. The answer names no item,
// actor or scope: purposes and categories are the policy's own words.
import { InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { storedJson } from "../db/stored-json.ts";
import {
  clearanceOn,
  clearanceReaders,
  declaredCategories,
  type Labelled,
} from "../policy/clearance.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../schema.ts";
import { readCounts, readGuard, readPurpose } from "./read-reason.ts";

/** The smallest minimum a caller may ask for: no count from 1 to 4 is answered. */
export const WITHHELD_MINIMUM = 5;
/** The steps counts are told in, and what a minimum is a multiple of. */
export const WITHHELD_STEP = 5;

/**
 * What the counts read of the log's events (card GV59d4): the reason of each
 * read that may be a guard, taken out in the database, so no body is parsed
 * and no other event leaves it. A guard's reason holds `; guard`
 * (read-reason.ts), and a reason is never sealed (crypto/sealed.ts seals an
 * item's content and a lint's evidence alone).
 */
export function guardReasons(db: Db): Pick<MemoryEvent, "op" | "reason">[] {
  // On Postgres a body with no backslash has none before a quote either, so its
  // one `"reason":"` is the key and the next quote ends it: the text between is
  // the reason, at a fifth of a cast's cost over a long log. Any other body is
  // returned and read here (db/stored-json.ts, rule (b)).
  const key = '"reason":"';
  const [reason, at, taken] =
    db.dialect === "postgres"
      ? [
          `split_part(split_part(body, '${key}', 2), '"', 1)`,
          "strpos",
          `strpos(body, '\\') = 0 AND body NOT LIKE '%${key}%${key}%' AND body LIKE '%${key}%'`,
        ]
      : [`json_extract(${storedJson(db, "body")}, '$.reason')`, "instr", "1 = 1"];
  return db
    .prepare(
      `SELECT CASE WHEN ${taken} THEN ${reason} END AS reason, CASE WHEN ${taken} THEN NULL ELSE body END AS body FROM events WHERE op = 'read' AND ${at}(body, '; guard') > 0 ORDER BY seq`,
    )
    .all()
    .map((r) => ({
      op: "read" as const,
      reason:
        r.body === null || r.body === undefined
          ? String(r.reason)
          : (JSON.parse(String(r.body)) as MemoryEvent).reason,
    }));
}

/** What withheldCounts reads. */
export interface WithheldInput {
  /** The log's events, as the log keeps them. */
  events: readonly Pick<MemoryEvent, "op" | "reason">[];
  policy: Policy;
  /**
   * The projected items: only their status and label columns are read. `n`,
   * how many items an entry stands for (card GV59d4: the projection counts
   * them by exactly those columns, items.ts labelledCounts); one when absent.
   */
  items: readonly (Labelled & Pick<MemoryItem, "status"> & { n?: number })[];
  /** At least WITHHELD_MINIMUM and a multiple of WITHHELD_STEP; WITHHELD_MINIMUM by default. */
  minimum?: number;
  /** Totals of guards the same reader is told elsewhere, exactly (POST /guard/stats' guards). */
  totals?: readonly number[];
}

/** One purpose's counts, each the step it lies in, rounded down; null when not shown (see the module comment). */
export interface WithheldRow {
  /** The purpose, or null for guards declaring none. */
  purpose: string | null;
  /** Whether the purpose's guards are shown. */
  shown: boolean;
  guards: number | null;
  released_nothing: number | null;
  /** Per declared category, in the policy's order, then `undeclared` when any item is in one; empty when the policy turns clearance off. */
  cut_by_clearance: { category: string; items: number | null }[];
}

export interface WithheldCounts {
  minimum: number;
  /** The steps counts are told in: a count n means n to n + step - 1, and 0 means none. */
  step: number;
  /** Whether the policy turns the clearance filter on (clearanceOn). */
  clearance: boolean;
  purposes: WithheldRow[];
}

/** The withheld-recall counts (see the module comment). */
export function withheldCounts(input: WithheldInput): WithheldCounts {
  const minimum = input.minimum ?? WITHHELD_MINIMUM;
  if (!Number.isInteger(minimum) || minimum < WITHHELD_MINIMUM)
    throw new InvalidCallError(
      `withheldCounts: the minimum must be a whole number of at least ${WITHHELD_MINIMUM}, not ${JSON.stringify(input.minimum)}`,
    );
  if (minimum % WITHHELD_STEP !== 0)
    throw new InvalidCallError(
      `withheldCounts: the minimum must be a multiple of ${WITHHELD_STEP}, the step counts are told in, not ${minimum}`,
    );
  const { policy } = input;
  // A count as it is told: its step, or null when it is few, or when the rest
  // of a total its reader knows would be.
  const shownCount = (n: number, totals: readonly number[] = []): number | null =>
    (n > 0 && n < minimum) || totals.some((t) => t - n > 0 && t - n < WITHHELD_STEP)
      ? null
      : Math.floor(n / WITHHELD_STEP) * WITHHELD_STEP;
  // Guards per purpose, from the log's own record.
  const guards = new Map<string | null, { guards: number; empty: number }>();
  for (const e of input.events) {
    if (readGuard(e) === null) continue;
    const purpose = readPurpose(e);
    const g = guards.get(purpose) ?? { guards: 0, empty: 0 };
    g.guards++;
    if (readCounts(e)?.returned === 0) g.empty++;
    guards.set(purpose, g);
  }
  const known = [[...guards.values()].reduce((a, g) => a + g.guards, 0), ...(input.totals ?? [])];
  const listed = policy.purposes?.list ?? [];
  const purposes: (string | null)[] = [
    null,
    ...listed,
    ...[...guards.keys()].filter((p): p is string => p !== null && !listed.includes(p)).sort(),
  ];
  const on = clearanceOn(policy);
  const categories = declaredCategories(policy);
  const open = policy.sensitivity?.clearance === undefined;
  // Each active item's clearance readers, computed once.
  const readers = on
    ? input.items.flatMap((i) => {
        if (i.status !== "active") return [];
        const r = clearanceReaders(policy, i);
        return r === undefined ? [] : [{ ...r, n: i.n ?? 1 }];
      })
    : [];
  const rows = purposes.map((purpose): WithheldRow => {
    const g = guards.get(purpose) ?? { guards: 0, empty: 0 };
    const told = shownCount(g.guards, known);
    let cut: WithheldRow["cut_by_clearance"] = [];
    if (on) {
      const counts = new Map<string, number>(categories.map((c) => [c, 0]));
      let undeclared = 0;
      for (const r of readers) {
        if (!r.declared) {
          undeclared += r.n;
          continue;
        }
        const stopped = purpose !== null && r.stopped.includes(purpose);
        const reached = open ? r.entries.length > 0 : r.entries.some((e) => e.purpose === purpose);
        if (stopped || !reached) counts.set(r.category, (counts.get(r.category) ?? 0) + r.n);
      }
      cut = [
        ...categories.map((category) => ({
          category,
          items: shownCount(counts.get(category) ?? 0),
        })),
        ...(undeclared === 0 ? [] : [{ category: "undeclared", items: shownCount(undeclared) }]),
      ];
    }
    return {
      purpose,
      shown: told !== null,
      guards: told,
      // Nor when the rest, the guards that found something, would be a few.
      released_nothing: told === null ? null : shownCount(g.empty, [g.guards]),
      cut_by_clearance: cut,
    };
  });
  return { minimum, step: WITHHELD_STEP, clearance: on, purposes: rows };
}

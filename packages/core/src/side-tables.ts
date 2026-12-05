// The register of person-keyed side tables (the Twin plan's rule 10: what a
// card stores about a person is erased with the person). A side table that
// holds a person's data (ADR 0038's pattern: beside the event log, never an
// event field) is registered here in the pull request that adds it, with the
// sweep that deletes its rows naming a person. An offboarding runs every
// sweep in the transaction that appends its deletion report (and, under
// erasure.mode shred, shreds the person's data keys), so the rows go exactly
// when the erasure completes and a crash before the report leaves them with
// the frozen scope; the report counts the rows each table lost
// (DeletionReport.erased.side_table_rows).
//
// Card TW40 created the register and the sweep, with its own table as the
// first entry; the plan's cards TW8 (the confirmation link), TW11 (withhold
// and pause), TW18 and TW28 register theirs here, and card TW29 checks the
// list against every migration. Tables that are not person-keyed stay out:
// the event log and its projection (erased by the offboarding itself),
// `event_attestations` (identifiers of who made each event, kept with the
// events whose audit trail stays), `data_keys` (shredded in place, a
// content-free tombstone kept by ADR 0051) and `digest_keys` and the chain's
// tables (the log's own, no person's).
import type { Db } from "./db/db.ts";
import { CONSENT_TABLE, sweepDeclared } from "./plane/consent.ts";

/** One registered table and how its rows naming a person are deleted. */
export interface PersonKeyedTable {
  /** The table's name, as its migration creates it. */
  table: string;
  /** The card that added it. */
  card: string;
  /** What a row holds about a person, in words. */
  holds: string;
  /** Deletes every row naming `person` (`person:<id>`); returns how many. A table not yet migrated answers 0. */
  sweep(db: Db, person: string): number;
}

/** Every person-keyed side table, in the order their migrations were added. */
export const PERSON_TABLES: readonly PersonKeyedTable[] = [
  {
    table: CONSENT_TABLE,
    card: "TW40",
    holds:
      "the consent opt-outs a person declared for their person scope: topics, carve-outs, a source, a window",
    sweep: sweepDeclared,
  },
];

/**
 * Runs every registered sweep for `person` and returns the rows each table
 * lost, by table name, every registered table named (0 when none named the
 * person). Call it inside the offboarding's report transaction.
 */
export function sweepPersonRows(db: Db, person: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of PERSON_TABLES) out[t.table] = t.sweep(db, person);
  return out;
}

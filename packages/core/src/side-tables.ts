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
// first entry; the plan's cards TW11 (withhold and pause), TW19 (the voice
// lock), TW18 (review-first marks) and TW28 register theirs here, and card TW29 checks the list against every
// migration. Card TW8 keeps no table: a confirmation's link is read from the
// statement's own event (plane/confirm.ts), which the offboarding redacts
// with the person's items (ADR 0067). Tables that are not person-keyed stay out:
// the event log and its projection (erased by the offboarding itself),
// `event_attestations` (identifiers of who made each event, kept with the
// events whose audit trail stays), `data_keys` (shredded in place, a
// content-free tombstone kept by ADR 0051) and `digest_keys` and the chain's
// tables (the log's own, no person's).
import type { Db } from "./db/db.ts";
import { CONSENT_TABLE, sweepDeclared } from "./plane/consent.ts";
import { REVIEW_MARK_TABLE, sweepReviewMarks } from "./plane/hold-table.ts";
import { sweepVoiceLocks, VOICE_LOCK_TABLE } from "./plane/voice-lock-table.ts";
import { sweepWithholds, WITHHOLD_TABLE } from "./plane/withhold-table.ts";
import { idProblem } from "./text.ts";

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
  {
    table: WITHHOLD_TABLE,
    card: "TW11",
    holds:
      "what a person keeps back from every reader but themself: an item, a facet or the whole scope (a pause), its level and its end",
    sweep: sweepWithholds,
  },
  {
    table: VOICE_LOCK_TABLE,
    card: "TW19",
    holds:
      "whether a person's voice profile is locked, whether an agent made the last change and whether the person saw it",
    sweep: sweepVoiceLocks,
  },
  {
    table: REVIEW_MARK_TABLE,
    card: "TW18",
    holds:
      "the review-first marks a person set on their twin's answers: a facet, an asker or every answer, who set it and when",
    sweep: sweepReviewMarks,
  },
];

/**
 * Runs every registered sweep for `person` and returns the rows each table
 * lost, by table name, every registered table named (0 when none named the
 * person). Call it inside the offboarding's report transaction.
 */
export function sweepPersonRows(db: Db, person: string): Record<string, number> {
  const out: Record<string, number> = {};
  // A person an older log names by an id no scope has (card GV72) could set
  // nothing for a person scope of theirs: only another's mark may name them,
  // as the asker it holds answers to, and its sweep tells them from a look-alike.
  const scoped = idProblem(person) === null;
  for (const t of PERSON_TABLES)
    out[t.table] = scoped || t.table === REVIEW_MARK_TABLE ? t.sweep(db, person) : 0;
  return out;
}

/**
 * Every other table a migration creates, each with why it is not swept by
 * person (card TW40's review, F10): a test fails on a table that is neither
 * here nor in PERSON_TABLES, so a card that adds one decides.
 */
export const TABLES_NOT_PERSON_KEYED: Readonly<Record<string, string>> = {
  events:
    "the event log: an offboarding erases the person's items from it by redaction or shredding (offboard.ts), keeping the events",
  items: "the projection of the log: an offboarding deletes the person's items from it",
  explanations: "the explanations of reads: an offboarding deletes the rows of the person's items",
  chain: "the hash chain's entries: digests of events and manifests, no person's content",
  chain_salts:
    "the salts of the hash chain's leaves: an offboarding forgets the salts of redacted events (log/chain.ts forgetSalts)",
  chain_head: "the chain's one head: a size, a hash and a seq",
  chain_checkpoints:
    "signed checkpoints of the chain's head: sizes, roots and notes, no person's content",
  event_attestations:
    "who a served surface authenticated for each event, and the agents a token's act claim names (card TW34): identifiers kept with the events whose audit trail stays (ADR 0042)",
  data_keys:
    "a person scope's data keys: shredded in place at offboarding, a content-free tombstone kept on purpose (ADR 0051)",
  digest_keys: "the log's own digest key of adoption notes, no person's",
  item_grants:
    "the projection's grant index (card GV3): one row per grant on a projected item, deleted with the item when an offboarding erases it",
  item_counts:
    "the projection's counts of items per scope, class and status (card GV3), and stated level and category (card GV10): numbers, a count reaching zero deleted",
  read_counts:
    "how many read events returned each item (card GV3): an id and a number, as the read events themselves keep the id",
  projection_head:
    "the projection's one head row (card GV3): the last event's seq and id, the highest ts, a flag, a count and a key id",
  reach_epoch:
    "the reach epoch's one row (card GV4): the seq of the last event that can change what an actor reaches and the rebuilds counted (card GV19), numbers",
  item_text_rows:
    "the text index's rows (card GV5): one per projected item, its scope and whether it is sealed; deleted with the item when an offboarding erases it",
  item_text:
    "the text index's postings (card GV5; on SQLite an FTS5 table keeping no copy of the text, on Postgres a posting table): a projected item's words, deleted with the item when an offboarding erases it, the SQLite segments then merged",
  item_text_data:
    "FTS5's segments of the text index (card GV5): its postings, secure-delete removing an erased item's words and the offboarding merging the segments",
  item_text_idx:
    "FTS5's index of the text index's segments (card GV5): segment ids and terms' page bounds",
  item_text_docsize: "FTS5's sizes of the text index's rows (card GV5): numbers",
  item_text_config: "FTS5's settings of the text index (card GV5): its version and secure-delete",
  former_contents:
    "the keyed digests of what an item said before it was rewritten or moved (card GV59d2), with its id and the scope it lay in: deleted with the item when an offboarding erases it, and, where the words were sealed in a person scope, when that offboarding is reported (events.ts project), so that a replay does the same",
  approval_events:
    "where the events of the approval queue stand (card GV59d2): a scope or an item's id, a seq and an item's id, all of which stay in the events after an erasure, as an erased item's request does; no word of an item",
  approval_fill:
    "how far the fill of the two above has read a log from before them (card GV59d2): an item's id and two seqs, no row once done",
  rollups:
    "the read-event rollups (card GV18): seq ranges, counts, chain positions, checkpoint roots and file names, no person's content",
  segments:
    "the content segments (card GV18): chain positions, seq ranges, counts, checkpoint roots and file names, no person's content",
  governance_heads:
    "the policy and each actor's memberships, level and source as last recorded (card GV32): a projection of the governance events, whose actor ids and scopes stay in the log with them (as event_attestations keeps its identifiers), so an offboarding keeps it; sweeping a person's row would record their configured memberships again as a change at the next reread",
  projection_snapshots:
    "the projection saved at each cut (card GV19), compressed: what the projection held, as stored; an offboarding that erases deletes every one, and the residue check reads them decompressed",
  store_marks:
    "what the plane remembers of each store between two adoptions (card GV59d3): keyed digests of the store and of its files' names, stamps, and record ids; an offboarding deletes every row of every store",
  timeline_lanes:
    "the timeline's lanes (card GV59d4): event seqs under a scope or an actor's id, which stay in the events; no item's id and no word of one",
  timeline_apart:
    "the items a scope's events name that are not in it (card GV59d4): scopes and item ids, which stay in the events; no word of an item",
  timeline_totals:
    "the timeline's totals (card GV59d4): how many events by scope, operation, decision, rule, actor and day, all of which stay in the events",
  timeline_marks:
    "how far the counts an actor's own asking makes reach (card GV59d4): an actor's id and numbers",
  writer_lease:
    "the writer lease of a served log (card GV21): one row, its fencing epoch, the surface and process that hold it and when it was taken and let go, never a person",
};

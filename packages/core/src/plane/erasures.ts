// What the log says of the erasures it holds (card GV69): what each erase
// event says became of its item's store record, and the offboardings of a
// person before a given one, whether or not each made its report. The erasure
// receipt (receipt.ts) reads a finished offboarding with these words, and an
// offboarding (offboard.ts) reads the ones before it, so a run after one that
// stopped between its erasure and its report says what that one erased and
// what of it the store still holds. Reads only; nothing here decides.
import type { StoreRef } from "../adapter.ts";
import type { Db } from "../db/db.ts";
import { ERASURE_ID, erases, eventsByItem, keptInStore, NOT_FOUND_CLAUSE } from "../events.ts";
import { STORE_FAILURE_ID } from "../policy/evaluate.ts";
import type { MemoryEvent } from "../schema.ts";
import { storable } from "../text.ts";
import { PURGE_CLAUSE } from "./adopt.ts";
import {
  ADOPT_ERASED_ID,
  ADOPTION_PREFIX,
  closesClause,
  OFFBOARD_BEGIN_ID,
  OFFBOARD_REPORT_ID,
  OFFBOARD_SWEPT_ID,
  offboardedBy,
  scopeMarks,
} from "./commit.ts";

/** What an erased item's store record came to (the erase event's words, offboard.ts). */
export const STORE_OUTCOMES = [
  "deleted",
  "no_record",
  "shared_ref",
  "left_in_store",
  "not_found",
] as const;
export type StoreOutcome = (typeof STORE_OUTCOMES)[number];

const REFUSED_WORDS = "left in the store, which refuses the plane's delete";

const PREFIXES: readonly [StoreOutcome, string][] = [
  ["no_record", "it had no store record"],
  ["shared_ref", "kept in the store, whose record an item outside"],
  ["left_in_store", REFUSED_WORDS],
  ["not_found", NOT_FOUND_CLAUSE],
  ["deleted", "deleted from the store"],
];

/**
 * What an erase event says happened to its item's store record. An event
 * whose words name none is an error, unless `unsaid` says what to take it as:
 * a later offboarding reads the ones before it, and must not fail on them.
 */
export function outcomeOf(event: MemoryEvent, unsaid?: StoreOutcome): StoreOutcome {
  const marker = " at offboarding: ";
  const at = event.reason.indexOf(marker);
  // A question the person asked another (card TW16) says so before its outcome.
  const rest =
    at < 0
      ? ""
      : event.reason
          .slice(at + marker.length)
          .replace(/^a question \S+ asked \S+ \(card TW16\); /, "");
  const found = PREFIXES.find(([, p]) => rest.startsWith(p));
  if (!found && unsaid !== undefined) return unsaid;
  if (!found) throw new Error(`erase event ${event.id} names no store outcome this plane writes`);
  return found[0];
}

/** Why the store refused the delete, as the erase event of a record left in it says. */
function refusalOf(event: MemoryEvent): string {
  const open = `${REFUSED_WORDS} (`;
  const start = event.reason.indexOf(open);
  const end = event.reason.indexOf("); the person deletes it there", start);
  return start < 0 || end < 0
    ? "the store refused the plane's delete"
    : event.reason.slice(start + open.length, end);
}

/**
 * An erase event of `person`'s offboarding: of an item of the person scope,
 * or of a question the person asked another person (card TW16), which goes
 * with its asker from the asked person's scope, so its event names that scope
 * and says whose offboarding erased it (offboard.ts).
 */
export const isErase = (e: MemoryEvent, person: string): boolean =>
  e.policy_id === ERASURE_ID &&
  e.decision === "allow" &&
  e.op === "retire" &&
  (e.scope_from === person || e.reason.startsWith(`erased with ${person} at offboarding: `));

/**
 * What failed, for an event: a system error's code, or the error's class.
 * Never its words, which may name a store's path or a scope the event's
 * readers may not know of (the review of card GV69).
 */
export function failureKind(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^[A-Z][A-Z0-9_]*$/.test(code)) return code;
  return e instanceof Error ? e.name : "an error";
}

/**
 * The reason of the one event an offboarding appends when its store could
 * not list scopes: how many, never which, since the event is read in the
 * person scope and the scopes are the whole log's.
 */
export const notSweptReason = (person: string, scopes: number, kinds: string): string =>
  `the sweep at the offboarding of ${person} (${OFFBOARD_SWEPT_ID}) failed in the store, which could not list ${scopes} scope${scopes === 1 ? "" : "s"} (${kinds}); what the erasure must not leave there may still be there, and offboarding again sweeps`;

const NOT_SWEPT =
  /^the sweep at the offboarding of \S+ \(\S+\) failed in the store, which could not list ([0-9]+) scopes? /;

/** How many scopes `event` says were not swept (notSweptReason); 0 for any other event. */
export function notSweptIn(event: MemoryEvent): number {
  if (event.policy_id !== STORE_FAILURE_ID || event.item_id !== null) return 0;
  return Number(NOT_SWEPT.exec(event.reason)?.[1] ?? 0);
}

/**
 * The events of `events` that belong to the offboarding of `person` begun by
 * `begin`. One actor's calls at one time carry the same actor and time, so
 * where that actor also offboarded someone else then, the person decides: an
 * event in the person scope, an erasure of theirs, or one whose words name
 * them where offboard.ts writes whose offboarding it was. Where the actor
 * did not, every event is this one's, as before.
 */
export function eventsOf(
  db: Db,
  person: string,
  begin: MemoryEvent,
  events: readonly MemoryEvent[],
): MemoryEvent[] {
  const another = db
    .prepare("SELECT body FROM events WHERE actor = ? AND op = 'retire' AND item_id IS NULL")
    .all(begin.actor)
    .map((r) => JSON.parse(String(r.body)) as MemoryEvent)
    .some(
      (e) =>
        e.policy_id === OFFBOARD_BEGIN_ID &&
        e.ts === begin.ts &&
        offboardedBy(e) !== offboardedBy(begin),
    );
  if (!another) return [...events];
  return events.filter(
    (e) =>
      e.scope_from === person ||
      isErase(e, person) ||
      e.reason.includes(` handed over from ${person} to `) ||
      e.reason.includes(`; it stays ${person}'s, and `) ||
      e.reason.includes(`, which an offboarding of ${person} took out`),
  );
}

/** One offboarding as the log holds it. */
export interface PastOffboarding {
  begin: MemoryEvent;
  /** The report that closes it by name, or null when it made none. */
  report: MemoryEvent | null;
  /** What it appended, in seq order, its begin mark first. */
  events: MemoryEvent[];
}

/**
 * The offboardings of `person` whose begin mark lies before `begin`, in log
 * order, as the log stood at `until`. One's events are the retirements and
 * updates made by its actor at its time (every event of one call carries
 * both) for that person (eventsOf), up to its report, or, when it made none, up to the actor's next
 * offboarding at the same time.
 */
export function offboardingsBefore(
  db: Db,
  person: string,
  begin: number,
  until: number,
): PastOffboarding[] {
  const marks = scopeMarks(db, person).filter((e) => e.seq <= until);
  const begins = marks.filter((e) => e.policy_id === OFFBOARD_BEGIN_ID);
  const events = db.prepare(
    `SELECT body FROM events WHERE actor = ? AND seq >= ? AND seq <= ?
     AND op IN ('retire', 'update') ORDER BY seq`,
  );
  return begins
    .filter((b) => b.seq < begin)
    .map((b) => {
      const report =
        marks.find(
          (e) => e.policy_id === OFFBOARD_REPORT_ID && e.reason.includes(closesClause(b.id)),
        ) ?? null;
      const next = begins.find((o) => o.seq > b.seq && o.actor === b.actor && o.ts === b.ts);
      const last = report?.seq ?? (next === undefined ? until : next.seq - 1);
      return {
        begin: b,
        report,
        // The bodies as stored: no field read of these events is ever sealed.
        events: eventsOf(
          db,
          person,
          b,
          events
            .all(b.actor, b.seq, last)
            .map((r) => JSON.parse(String(r.body)) as MemoryEvent)
            .filter((e) => e.ts === b.ts),
        ),
      };
    });
}

/** A record of an item an earlier offboarding erased, whose deletion that erasure did not prove. */
export interface LeftRecord {
  item: string;
  ref: StoreRef;
  /** Whether the erasure found no record there, rather than one the store would not delete. */
  missed: boolean;
  /** What the erasure met there, for a report's words. */
  why: string;
  /** Adoption has deleted the record since: when it is gone, the plane took it. */
  purged: boolean;
}

/**
 * The store records the erasures of `person`'s scope before `begin` left in a
 * store or did not find there (LEFT_CONTENT_CLAUSE, events.ts), by item: what
 * a later offboarding must not pass over. Left out: an item the log has held
 * again since (adopted once its record changed). Read from the erase events,
 * so it holds whether or not the offboarding that erased them made its report.
 */
export function leftRecords(db: Db, person: string, begin: number): LeftRecord[] {
  // A person named by an id no scope has (card GV72) had no scope to erase.
  if (!storable(person)) return [];
  const items = new Set(
    db
      .prepare(
        "SELECT body FROM events WHERE scope_from = ? AND op = 'retire' AND seq < ? ORDER BY seq",
      )
      .all(person, begin)
      .map((r) => JSON.parse(String(r.body)) as MemoryEvent)
      .filter((e) => erases(e) && keptInStore(e))
      .map((e) => e.item_id as string),
  );
  const out: LeftRecord[] = [];
  for (const item of items) {
    const history = eventsByItem(db, item);
    const erase = history.filter((e) => erases(e) && e.seq < begin).at(-1);
    if (erase === undefined || !keptInStore(erase)) continue;
    const since = history.filter((e) => e.seq > erase.seq);
    if (since.some((e) => e.decision === "allow")) continue;
    const ref = history.filter((e) => e.seq < erase.seq && e.item?.store_ref).at(-1)
      ?.item?.store_ref;
    if (!ref) continue;
    const missed = outcomeOf(erase, "not_found") === "not_found";
    // Adoption refuses such a record and deletes it (plane/adopt.ts); a delete
    // that failed is recorded after the refusal, under the store's rule.
    const last = since.filter((e) => e.reason.startsWith(ADOPTION_PREFIX)).at(-1);
    out.push({
      item,
      ref,
      missed,
      why: missed
        ? `no record was found at its ref when it was erased (${erase.ts})`
        : refusalOf(erase),
      purged:
        last?.policy_id === ADOPT_ERASED_ID &&
        (last.reason.includes(PURGE_CLAUSE) || last.reason.includes("was deleted from the store")),
    });
  }
  return out;
}

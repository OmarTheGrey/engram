// What the plane remembers of a store between two adoptions (card GV59d3, ADR
// 0077), so a read over a store nobody changed asks each file for its stamp
// and reads none. It is offered only by a store that answers Adapter.survey,
// on a log that keeps a digest key and has the table below: any other store,
// and any other log, is listed whole before every read, as before the card.
//
// A mark. For each unit of the store (a file): a keyed digest of its stamp, and
// for each record the unit held its id, whether it lay in the adopted scope,
// and what was found of it when it was last judged:
// - quiet: adoption leaves it alone with no event (plane/adopt.ts leftAlone);
// - agrees: its scope and its content's strict form are those of the plane's
//   item, so the store's search may match the plane's copy in its place;
// - `s`, the seq of the last event naming the id then;
// - refused: of a quiet one the gate refused, the seq and the rule of that
//   refusal, so the store's owner is told of it at every adoption (card GV54,
//   item 20), and a count by rule reads no event.
// No content, no file name and no path is kept: a unit is named by a keyed
// digest, the store by another, and a stamp, which may be a digest of the
// file's bytes, is kept as a third. A unit that holds a record under an erased
// id is remembered with neither its stamp nor its ids, so it is read every time.
//
// What a mark claims, and what ends it. "At the log's event `h` these were
// true". An event after `h`, or after `s`, that names the id ends it, whoever
// appended it and on whatever handle; so does another stamp. Both are looked
// at on every pass, so a mark is never believed on its own word. Nothing
// remembered decides a write or a read: a unit in doubt is read and judged by
// the gate as every unit was before.
//
// Which records the store no longer holds is told from the marks too: after a
// pass, every item of the scope the projection says this store holds is in a
// mark, or was named by an event after `h`. So those that can have gone are
// the ones whose unit went or changed and the ones named since, and no other
// item is asked about.
//
// The table (db/migrate.ts). A row for each store and part: part -1 is the
// head (JSON), parts 0 to PARTS - 1 hold the marks by their digest's first
// byte, so one changed file rewrites one part. The head carries a digest of
// every part, so a part lost, damaged or from another time is found; then, or
// when the head does not read, names another log state (`h`'s event, the
// rebuild generation) or another shape, nothing is believed and the store is
// read whole. Two processes: a pass saves only over the head it loaded, so a
// slower one never puts older marks over newer ones: over another's save it
// puts only the marks of units that save left as they were (mend). An erasure
// deletes every row (offboard.ts), of every store, since a mark may name an
// erased person's item, and leaves one behind that counts the erasures: a pass
// reads the count before it looks at the store and saves nothing once it moved,
// so what was read before an erasure is never kept after it. A handle that
// holds a copy finds the head gone at its next pass.
//
// After an erasure. A receipt can say that a SQLite log's bytes hold nothing of
// what was erased only while its file has no byte left over from another
// write, and its write-ahead log is empty. Two rules keep the marks from
// taking that away. A reclaim makes them anew before it compacts the file
// (adopt.ts rememberStore), and a later save over a store nobody changed
// writes one row in place, the head, which is always as wide (HEAD_WIDTH):
// new rows would split pages. And a pass nobody waits on (a server's
// background one) writes nothing while the log's last event is an erasure's
// report: it keeps what it learns on its handle, and the first use of the log
// saves it.
//
// Rechecks. What a stamp cannot tell (ADR 0077) is bounded by reading units
// again whatever their stamps say, part by part, the part read longest ago
// first: see StoreCheckup. A part whose last reading lies in the future, by a
// clock since put right, counts as the one read longest ago. A record found other than its mark says, with the
// stamp unmoved and no event naming it, is counted in the head (`missed`) and
// adopted as any edit is.
import { createHash, createHmac } from "node:crypto";
import type { StoreDiagnostic, StoreSurvey, StoreUnitRead } from "../adapter.ts";
import { strictContentHash } from "../content-hash.ts";
import type { DigestKeyring } from "../crypto/digest-key.ts";
import { parseItem, sealsStore, unopenedRecord } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { itemsByIdsSql } from "../db/values.ts";
import { erases, eventsByItem } from "../events.ts";
import type { PlaneDeps } from "../plane.ts";
import type { MemoryItem } from "../schema.ts";
import { logHead, OFFBOARD_REPORT_ID } from "./commit.ts";
import { followed } from "./text-gate.ts";

export const STORE_MARKS_TABLE = "store_marks";

/** How many parts a store's marks are kept in. */
export const PARTS = 256;
const HEAD = -1;
/** How many characters a head's row is padded to, more than any head takes: a row as long as before is written in its place. */
const HEAD_WIDTH = 14_000;
/** The row that counts the erasures, of no store: no store's id is this word (Tagger). */
const ERASURES = "erasures";
const ERASURES_PART = -2;
/** How often a save another one overtook is tried again over it. */
const MENDS = 3;
/** The shape of the rows; another one is not read. Since 2 a mark says of a refused record which event refused it. */
const SHAPE = 2;
/** How many stores' marks a log keeps, the least recently saved dropped first (a moved folder leaves its old ones). */
const STORES_KEPT = 8;
/** A pass that finds nothing changed saves its place once this many events have passed, so the next one reads few. */
const SAVE_AFTER = 1_000;
/** Marks walked between two turns of the event loop. */
const TURN = 1_024;
/** Records judged between two: each asks the log and hashes its words. */
export const JUDGED_A_TURN = 32;
/** Ids asked of the log at once. */
const ASKED = 128;

/** Units a pass reads again whatever their stamps say. */
export type StoreCheckup =
  /** Every unit: a full check. */
  | { kind: "whole" }
  /**
   * The parts read longest ago, until at least this many units: a one-shot
   * command's share. Every unit instead once some part has not been read for
   * `wholeAfterMs`.
   */
  | { kind: "oldest"; units: number; wholeAfterMs?: number }
  /** Every part last read whole `ms` ago or more: a server's background pass. */
  | { kind: "older"; ms: number }
  /** None: a server's reads, whose background passes do it. */
  | { kind: "none" };

/** What a pass reads again when its caller says nothing. A store of no more units than this is read whole. */
export const CHECKUP_UNITS = 64;
/** How long a store in use by one-shot commands goes without a whole check at most: a day. */
export const WHOLE_AFTER_MS = 24 * 60 * 60_000;
export const DEFAULT_CHECKUP: StoreCheckup = {
  kind: "oldest",
  units: CHECKUP_UNITS,
  wholeAfterMs: WHOLE_AFTER_MS,
};

/** A pass about to read every unit of the store: how many, and why. */
export interface WholeCheck {
  units: number;
  /** `first`: nothing is remembered of it. `due`: a part was last read `wholeAfterMs` ago. `asked`: a full check. */
  why: "first" | "due" | "asked";
}

const OWN = 1;
const QUIET = 2;
const AGREES = 4;

interface RecordMark {
  id: string;
  flags: number;
  s: number;
  refused?: Refusal;
}
/** The event that refused a record: its seq and its rule. */
interface Refusal {
  seq: number;
  rule: string;
}
interface UnitMark {
  part: number;
  stamp: string | null;
  records: readonly RecordMark[];
}

interface Head {
  v: number;
  /** The survey's basis alone, whatever the scope adopted: how a search finds the marks. */
  basis: string;
  h: number;
  /** The id of the event at `h`; empty when `h` is -1. */
  hid: string;
  /** The projection's rebuild generation (events.ts moveGeneration). */
  gen: number;
  units: number;
  /** Edits a stamp did not show, found by a recheck. */
  missed: number;
  /** For each part, when all of it was last read (ms, the caller's clock). */
  checked: number[];
  /** For each part, the digest of its body; empty for a part with no row. */
  sums: string[];
}

interface Marks {
  store: string;
  head: Head;
  units: ReadonlyMap<string, UnitMark>;
}

/**
 * A handle's copy of one store's marks: the head's text as the log holds it,
 * and the pass's own place since. `text` undefined: marks the log was not
 * given (the module comment, after an erasure), good while the count of
 * erasures is `erasures`.
 */
interface Held {
  text: string | undefined;
  marks: Marks;
  erasures?: string | undefined;
}

const held = new WeakMap<Db, Map<string, Held>>();
const tabled = new WeakSet<Db>();

/** Whether the log holds the marks' table; asked of the catalogue until it does. */
export function storeMarksTable(db: Pick<Db, "dialect" | "prepare">): boolean {
  if (tabled.has(db as Db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'store_marks'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'store_marks'";
  if (!(Number(db.prepare(sql).get()?.n) > 0)) return false;
  tabled.add(db as Db);
  return true;
}

/**
 * Deletes every mark of every store (an offboarding, in its transactions).
 * Returns how many rows went.
 */
export function dropStoreMarks(db: Db): number {
  held.delete(db);
  digests.delete(db);
  // The plane's handles are migrated, so no catalogue read.
  const gone = db.prepare(`DELETE FROM store_marks WHERE part <> ${ERASURES_PART}`).run().changes;
  const n = Number(erasuresOf(db));
  db.prepare(PUT).run(ERASURES, ERASURES_PART, String(Number.isSafeInteger(n) ? n + 1 : 1));
  return Number(gone ?? 0);
}

const PUT =
  "INSERT INTO store_marks (store, part, body) VALUES (?, ?, ?) ON CONFLICT (store, part) DO UPDATE SET body = excluded.body";

/** The erasures' count as its row holds it; undefined before the first. */
function erasuresOf(db: Db): string | undefined {
  const row = db
    .prepare("SELECT body FROM store_marks WHERE store = ? AND part = ?")
    .get(ERASURES, ERASURES_PART);
  return row === undefined ? undefined : String(row.body);
}

/** How many edits rechecks found that a stamp had not shown, over the stores the log remembers (engram doctor). */
export function missedEdits(db: Pick<Db, "dialect" | "prepare">): number {
  if (!storeMarksTable(db)) return 0;
  let n = 0;
  for (const r of db.prepare("SELECT body FROM store_marks WHERE part = -1").all())
    n += readHead(String(r.body))?.missed ?? missedBefore(String(r.body));
  return n;
}

/**
 * The count of missed edits in a head of an older shape, whose marks are read
 * no more: it is the one thing of it that stays true (card GV54's review).
 */
function missedBefore(text: string | undefined): number {
  try {
    const v = JSON.parse(text ?? "") as Partial<Head> | null;
    return v !== null && isInt(v.v) && v.v < SHAPE && isInt(v.missed) ? v.missed : 0;
  } catch {
    return 0;
  }
}

/** A unit's digest, and its last stamp with the stamp's. */
interface Named {
  digest: string;
  stamp: string | undefined;
  tagged: string;
}

/**
 * The digests of the unit names a handle met and of their stamps, by the key
 * they were made under, so a server does not make ten thousand again for every
 * read. In this process only: names the store's own folder gives to whoever
 * lists it, dropped with the marks.
 */
const digests = new WeakMap<Db, { ring: string; by: Map<string, Named> }>();

/** A short keyed digest: sha256 over a key made for the marks alone, cut so that it cannot be extended. */
class Tagger {
  readonly #key: Buffer;
  readonly #ring: string;
  constructor(ring: DigestKeyring) {
    this.#key = createHmac("sha256", ring.current.key).update("engram.store-marks.v1").digest();
    this.#ring = ring.current.id;
  }
  tag(text: string): string {
    return createHash("sha256").update(this.#key).update(text).digest("hex").slice(0, 32);
  }
  stamp(stamp: string): string {
    return this.tag(`stamp\u0000${stamp}`);
  }
  /** The digests of `n` units' names and stamps, remembered on the handle; forgotten when it holds many more than it is asked for. */
  units(db: Db, n: number): (name: string, stamp: string | null) => [string, string | null] {
    let mine = digests.get(db);
    if (mine === undefined || mine.ring !== this.#ring || mine.by.size > 2 * n + 1_000) {
      mine = { ring: this.#ring, by: new Map() };
      digests.set(db, mine);
    }
    const { by } = mine;
    return (name, stamp) => {
      let d = by.get(name);
      if (d === undefined) {
        d = { digest: this.tag(`unit\u0000${name}`), stamp: undefined, tagged: "" };
        by.set(name, d);
      }
      if (stamp === null) return [d.digest, null];
      if (d.stamp !== stamp) {
        d.stamp = stamp;
        d.tagged = this.stamp(stamp);
      }
      return [d.digest, d.tagged];
    };
  }
}

const partOf = (digest: string): number => Number.parseInt(digest.slice(0, 2), 16);

const isInt = (v: unknown): v is number => Number.isSafeInteger(v);

/** A head row's value, or undefined when it is not one this code wrote. */
function readHead(text: string): Head | undefined {
  let v: Partial<Head>;
  try {
    v = JSON.parse(text) as Partial<Head>;
  } catch {
    return undefined;
  }
  if (typeof v !== "object" || v === null || v.v !== SHAPE) return undefined;
  const numbers = [v.h, v.gen, v.units, v.missed].every(isInt);
  const lists =
    Array.isArray(v.checked) &&
    v.checked.length === PARTS &&
    v.checked.every((n) => Number.isFinite(n)) &&
    Array.isArray(v.sums) &&
    v.sums.length === PARTS &&
    v.sums.every((s) => typeof s === "string");
  return numbers && lists && typeof v.basis === "string" && typeof v.hid === "string"
    ? (v as Head)
    : undefined;
}

type PartRow = [string, string | null, [string, number, number, number?, string?][]][];

/** One part's marks added to `into`; false when the body is not one. */
function readPart(part: number, text: string, into: Map<string, UnitMark>): boolean {
  let rows: PartRow;
  try {
    rows = JSON.parse(text) as PartRow;
  } catch {
    return false;
  }
  if (!Array.isArray(rows)) return false;
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== "string" || !Array.isArray(row[2])) return false;
    if (row[1] !== null && typeof row[1] !== "string") return false;
    if (partOf(row[0]) !== part || into.has(row[0])) return false;
    const records: RecordMark[] = [];
    for (const r of row[2]) {
      if (!Array.isArray(r) || typeof r[0] !== "string" || !isInt(r[1]) || !isInt(r[2]))
        return false;
      const [, , , seq, rule] = r;
      if (seq !== undefined && !(isInt(seq) && typeof rule === "string")) return false;
      records.push({
        ...{ id: r[0], flags: r[1], s: r[2] },
        ...(seq === undefined ? {} : { refused: { seq, rule: rule as string } }),
      });
    }
    into.set(row[0], { part, stamp: row[1], records });
  }
  return true;
}

/** The marks `head` stands for, from the log; undefined when a part is missing, damaged or another's. */
function loadParts(db: Db, tags: Tagger, store: string, head: Head): Marks | undefined {
  const units = new Map<string, UnitMark>();
  let parts = 0;
  for (const r of db
    .prepare("SELECT part, body FROM store_marks WHERE store = ? AND part >= 0 ORDER BY part")
    .all(store)) {
    const part = Number(r.part);
    const body = String(r.body);
    if (part >= PARTS || head.sums[part] !== tags.tag(body)) return undefined;
    if (!readPart(part, body, units)) return undefined;
    parts++;
  }
  if (parts !== head.sums.filter((s) => s !== "").length || units.size !== head.units)
    return undefined;
  return { store, head, units };
}

/** The projection's rebuild generation; -1 for a log with no event. */
function generation(db: Db): number {
  const row = db.prepare("SELECT gen FROM reach_epoch WHERE k = 0").get();
  return row === undefined ? -1 : Number(row.gen);
}

function eventIdAt(db: Db, seq: number): string | undefined {
  if (seq < 0) return "";
  const row = db.prepare("SELECT id FROM events WHERE seq = ?").get(seq);
  return row === undefined ? undefined : String(row.id);
}

/**
 * The store's marks when they stand on this log as it is: the handle's own
 * copy while the head row is the one it was read under, else the log's.
 * `text` is the head as the log holds it, undefined for none: what a save
 * checks it saves over.
 */
function loadMarks(
  db: Db,
  tags: Tagger,
  store: string,
  head: number,
  erasures: string | undefined,
): { text: string | undefined; marks: Marks | undefined } {
  const row = db.prepare("SELECT body FROM store_marks WHERE store = ? AND part = -1").get(store);
  const text = row === undefined ? undefined : String(row.body);
  const mine = held.get(db)?.get(store);
  const good = mine?.text === text && (text !== undefined || mine?.erasures === erasures);
  let marks = good ? mine?.marks : undefined;
  if (marks === undefined) {
    held.get(db)?.delete(store);
    if (text === undefined) {
      // None yet, or an erasure on any handle took them: nothing of them stays here.
      digests.delete(db);
      return { text, marks };
    }
    const stored = readHead(text);
    if (stored !== undefined) marks = loadParts(db, tags, store, stored);
  }
  if (marks === undefined) return { text, marks };
  const { h, hid, gen } = marks.head;
  // A log cut back, restored or rebuilt since is another log to the marks.
  if (h > head || eventIdAt(db, h) !== hid || generation(db) !== gen)
    return { text, marks: undefined };
  return { text, marks };
}

/** Events a page of namedSince reads at a time. */
const PAGE = 500;

/** The ids the events after `seq` name, each with the seq of the last that does: a range of the events' key. */
function namedSince(db: Db, seq: number): Map<string, number> {
  const out = new Map<string, number>();
  const page = db.prepare(
    `SELECT seq, item_id FROM events WHERE seq > ? ORDER BY seq LIMIT ${PAGE}`,
  );
  for (let after = seq; ; ) {
    const rows = page.all(after);
    for (const r of rows)
      if (r.item_id !== null && r.item_id !== undefined) out.set(String(r.item_id), Number(r.seq));
    if (rows.length < PAGE) return out;
    after = Number(rows[rows.length - 1]?.seq);
  }
}

/** What the log holds of an id: the seq of the last event naming it (-1: none), and its projected item. */
export interface Standing {
  s: number;
  item: MemoryItem | undefined;
}

/**
 * The standing of each of `ids`. The seqs are read first: an event that lands
 * between the two reads is then after the seq kept, and ends the mark.
 */
async function standings(db: Db, ids: readonly string[]): Promise<Map<string, Standing>> {
  const out = new Map<string, Standing>();
  const last = db.prepare(
    db.dialect === "postgres"
      ? `SELECT v.value AS id, e.seq FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS v(value)
         CROSS JOIN LATERAL (SELECT max(seq) AS seq FROM events WHERE item_id = v.value COLLATE "C" OFFSET 0) e`
      : "SELECT v.value AS id, (SELECT max(seq) FROM events WHERE item_id = v.value) AS seq FROM json_each(?) AS v",
  );
  const whole = db.prepare(itemsByIdsSql(db, ["id", "body"]));
  const distinct = [...new Set(ids)];
  for (let i = 0; i < distinct.length; i += ASKED) {
    if (i > 0) await breath();
    const some = JSON.stringify(distinct.slice(i, i + ASKED));
    for (const r of last.all(some))
      out.set(String(r.id), {
        s: r.seq === null || r.seq === undefined ? -1 : Number(r.seq),
        item: undefined,
      });
    for (const r of whole.all(some)) {
      const st = out.get(String(r.id));
      if (st !== undefined) st.item = parseItem(db, r.body);
    }
  }
  return out;
}

const agrees = (record: MemoryItem, held: MemoryItem | undefined): boolean =>
  held !== undefined &&
  held.scope === record.scope &&
  strictContentHash(held.content) === strictContentHash(followed(record).content);

/**
 * What a search of the store reads in its place (plane/read.ts storeHits): the
 * store as one pass found it, every record in the store's order. Given to a
 * read by whoever ran the adoption before it (before-read.ts), so one look at
 * the store serves both; opaque outside core.
 */
export interface StoreView {
  /** The adapter it is a view of: a plane over another store does not use it. */
  readonly adapter: PlaneDeps["adapter"];
  /** The records the view holds by id alone, whose content is the plane's own, and those it holds whole. */
  records(): Iterable<{ id: string; item: MemoryItem | undefined; unread: string | undefined }>;
  /** The units under `keys`, read now: those whose record the plane holds otherwise. */
  read(keys: readonly string[]): Promise<readonly StoreUnitRead[]>;
}

/** One unit as a pass met it: its mark, believed; or read, its records. */
interface Met {
  key: string;
  digest: string;
  mark: UnitMark | undefined;
  read: StoreUnitRead | undefined;
}

const recordsOf = (m: Met): readonly RecordMark[] => m.mark?.records ?? [];

/** Stands in a unit to be read until it is. */
const UNREAD: StoreUnitRead = { key: "", stamp: null, items: [] };

/** Lets the event loop run, in a long walk of the store's units. */
export const breath = (): Promise<void> => new Promise((done) => setImmediate(done));

/** Whether adoption leaves a record alone: not, as the plane holds it, or by a refusal. */
export type Quiet = boolean | { refused: Refusal };

/** What one look at the store found, and what adoption asks of it. */
export interface StorePass {
  /** The records read that lie in the adopted scope, in the store's order: what adoption judges. */
  readonly items: readonly MemoryItem[];
  /** How many more records of the scope the store holds, each left alone as its mark says. */
  readonly rest: number;
  /** Of those, the ones a refusal keeps out of the log: the record's id, the unit that holds it, and the refusal. */
  readonly refused: readonly ({ id: string; key: string } & Refusal)[];
  /** The unit a record of `items` was read in. */
  keyOf(record: MemoryItem): string | undefined;
  /** What the store could not read, as Adapter.diagnostics says after a list: such a unit has no stamp, so every pass reads it. */
  readonly diagnostics: readonly StoreDiagnostic[];
  /** The ids of every record of the scope the store holds. */
  present(): ReadonlySet<string>;
  /**
   * The only ids of the scope's projected items the store can have stopped
   * holding (see the module comment), those it holds left out; undefined when
   * nothing was remembered, and any item can be one.
   */
  readonly gone: readonly string[] | undefined;
  /** Adoption acted on the item: with its stamp unmoved, that is an edit the stamp missed. */
  acted(id: string): void;
  /**
   * Keeps what the pass learned. `quiet` says of a record judged whether
   * adoption would leave it alone now, and if so whether as one refused;
   * `keep` false keeps nothing (its scope is being erased).
   */
  finish(quiet: (record: MemoryItem, standing: Standing) => Quiet, keep: boolean): Promise<void>;
  view(): StoreView;
}

/** Why the store is looked at. */
export interface StoreLook {
  /** An adoption into `scope` by `adopter`; absent, a search, whose marks say only what agrees. */
  adopting?: { scope: string; adopter: string };
  /** The caller's clock. */
  at: string;
  check: StoreCheckup;
  /** Told, before the first unit is read, that every one will be: it can take a while. */
  onWhole?: (whole: WholeCheck) => void;
  /** Nobody waits for this look: right after an erasure it writes nothing (the module comment). */
  idle?: boolean;
}

/** Whether nothing was recorded since an erasure made its report. */
function restsAfterErasure(db: Db): boolean {
  const row = db.prepare("SELECT body FROM events WHERE seq = ?").get(logHead(db));
  return (
    row !== undefined &&
    (JSON.parse(String(row.body)) as { policy_id?: unknown }).policy_id === OFFBOARD_REPORT_ID
  );
}

/**
 * Looks at the store, for an adoption or for a search; with no `look`, for a
 * search that keeps nothing. Undefined when the store or the log offers no
 * marks: the caller lists the store whole. `head` is the log's last event,
 * read before this call, so a change recorded after it may postdate what is
 * found here (card E2.6).
 *
 * A search with no adoption before it (a pi session, a guard by the store's
 * own search) keeps marks of its own, begun from an adoption's when there are
 * some, so it does not read the store whole each time.
 */
export async function passOver(
  deps: PlaneDeps,
  head: number,
  look: StoreLook | undefined,
): Promise<StorePass | undefined> {
  const { db, adapter } = deps;
  const ring = adapter.survey === undefined ? undefined : deps.digest;
  if (adapter.survey === undefined || ring === undefined || !storeMarksTable(db)) return undefined;
  // Before the store is looked at: an erasure that ends after this moves it.
  const erasures = look === undefined ? undefined : erasuresOf(db);
  const survey = await adapter.survey();
  if (survey === undefined) return undefined;
  const tags = new Tagger(ring);
  const basis = tags.tag(
    JSON.stringify(["basis", adapter.name, sealsStore(adapter), survey.basis]),
  );
  const adopting = look?.adopting;
  const store =
    look === undefined
      ? undefined
      : tags.tag(
          JSON.stringify(
            adopting === undefined
              ? ["search", basis]
              : ["store", basis, adopting.scope, adopting.adopter],
          ),
        );
  const loaded = store === undefined ? undefined : loadMarks(db, tags, store, head, erasures);
  const text = loaded?.text;
  let marks = loaded?.marks;
  // A search begins from the latest marks of the store, whoever made them.
  const lent = marks === undefined && adopting === undefined ? latestStore(db, basis) : undefined;
  if (lent !== undefined && lent !== store) marks = loadMarks(db, tags, lent, head, erasures).marks;
  const borrowed = marks !== undefined && marks.store !== store;
  const named = marks === undefined ? new Map<string, number>() : namedSince(db, marks.head.h);
  const now = look === undefined ? Number.NaN : Date.parse(look.at);
  // A stamp made from the bytes misses nothing, so only a full check reads again.
  const check =
    survey.certain === true && look?.check.kind !== "whole"
      ? ({ kind: "none" } as const)
      : look?.check;
  const again = marks === undefined ? undefined : rechecked(marks, survey, check, now);

  // Each unit: its mark when it stands, else to be read.
  const met: Met[] = [];
  const wanted: string[] = [];
  const recheckedOnly = new Set<string>();
  let known = 0;
  const digestOf = tags.units(db, survey.units.length);
  for (const [n, u] of survey.units.entries()) {
    if (n % TURN === TURN - 1) await breath();
    const [digest, stamp] = digestOf(u.key, u.stamp);
    const mark = marks?.units.get(digest);
    if (mark !== undefined) known++;
    const stands =
      mark !== undefined &&
      mark.stamp !== null &&
      mark.stamp === stamp &&
      mark.records.every(
        (r) =>
          (named.get(r.id) ?? -1) <= r.s &&
          (adopting === undefined || (r.flags & OWN) === 0 || (r.flags & QUIET) !== 0),
      );
    const due = stands && again?.has((mark as UnitMark).part) === true;
    if (due) recheckedOnly.add(u.key);
    const reads = !stands || due;
    if (reads) wanted.push(u.key);
    met.push({ key: u.key, digest, mark, read: reads ? UNREAD : undefined });
  }
  // One id in two units (a file copied under another name): what is adopted of
  // one changes what the other is judged against, so a unit is read with every
  // other that holds an id it holds.
  let holding: Map<string, Met[]> | undefined;
  const alsoHolding = (ids: string[]): string[] => {
    if (holding === undefined) {
      holding = new Map();
      for (const m of met)
        if (m.read === undefined)
          for (const r of recordsOf(m)) holding.set(r.id, [...(holding.get(r.id) ?? []), m]);
    }
    const more: string[] = [];
    for (let id = ids.pop(); id !== undefined; id = ids.pop())
      for (const m of holding.get(id) ?? []) {
        if (m.read !== undefined) continue;
        m.read = UNREAD;
        more.push(m.key);
        ids.push(...recordsOf(m).map((r) => r.id));
      }
    return more;
  };
  // Said only of a whole check: a store whose stamps are not believed is read
  // whole every time, and its caller knows.
  const whole = marks === undefined || again?.size === PARTS;
  if (whole && wanted.length > 0 && wanted.length === met.length)
    look?.onWhole?.({
      units: wanted.length,
      why: look.check.kind === "whole" ? "asked" : marks === undefined ? "first" : "due",
    });
  const found = new Map<string, StoreUnitRead>();
  const diagnostics: StoreDiagnostic[] = [];
  for (let some: readonly string[] = [...wanted]; some.length > 0; ) {
    const got = await survey.read(some);
    diagnostics.push(...got.diagnostics);
    for (const r of got.units) found.set(r.key, r);
    some =
      wanted.length === met.length
        ? []
        : alsoHolding(got.units.flatMap((r) => r.items.map((i) => i.id)));
    wanted.push(...some);
  }
  // A unit gone between the survey and its read is not there, as a listing
  // that finds the file gone leaves it out.
  const units = met.flatMap((m) => {
    if (m.read === undefined) return [m];
    const read = found.get(m.key);
    return read === undefined ? [] : [{ ...m, read }];
  });

  const scope = adopting?.scope;
  const items: MemoryItem[] = [];
  let rest = 0;
  const refused: ({ id: string; key: string } & Refusal)[] = [];
  const keys = new Map<MemoryItem, string>();
  for (const u of units)
    if (u.read === undefined) {
      for (const r of (u.mark as UnitMark).records) {
        if ((r.flags & OWN) === 0) continue;
        rest++;
        if (r.refused !== undefined) refused.push({ id: r.id, key: u.key, ...r.refused });
      }
    } else
      for (const i of u.read.items)
        if (i.scope === scope) {
          items.push(i);
          keys.set(i, u.key);
        }

  let ids: Set<string> | undefined;
  const present = (): ReadonlySet<string> => {
    if (ids === undefined) {
      ids = new Set(items.map((i) => i.id));
      for (const u of units)
        if (u.read === undefined)
          for (const r of (u.mark as UnitMark).records) if ((r.flags & OWN) !== 0) ids.add(r.id);
    }
    return ids;
  };

  let gone: string[] | undefined;
  if (marks !== undefined && adopting !== undefined) {
    const maybe = new Set<string>(named.keys());
    const own = (m: UnitMark) => {
      for (const r of m.records) if ((r.flags & OWN) !== 0) maybe.add(r.id);
    };
    for (const u of units) if (u.read !== undefined && u.mark !== undefined) own(u.mark);
    // A unit remembered and not met: one that went, before the survey or since.
    if (known < marks.units.size || units.length < met.length) {
      const there = new Set(units.map((u) => u.digest));
      for (const [digest, m] of marks.units) if (!there.has(digest)) own(m);
    }
    gone = maybe.size === 0 ? [] : [...maybe].filter((id) => !present().has(id));
  }

  const acted = new Set<string>();
  return {
    items,
    rest,
    refused,
    keyOf: (record) => keys.get(record),
    diagnostics,
    present,
    gone,
    acted: (id) => {
      acted.add(id);
    },
    view: () => viewOf(deps, survey, units),
    finish: async (quiet, keep) => {
      if (store === undefined) return;
      if (!keep) {
        held.get(db)?.delete(store);
        return;
      }
      const resting = look?.idle === true && restsAfterErasure(db);
      // Nothing read, nothing gone, nothing lent: every mark stands as it is.
      if (
        marks !== undefined &&
        (text !== undefined || resting) &&
        !borrowed &&
        wanted.length === 0 &&
        known === marks.units.size &&
        head - marks.head.h <= SAVE_AFTER
      ) {
        moveOn(db, store, text, marks, head, erasures);
        return;
      }
      const standing = await standings(
        db,
        units.flatMap((u) => (u.read === undefined ? [] : u.read.items.map((i) => i.id))),
      );
      const next = new Map<string, UnitMark>();
      const dirty = new Set<number>();
      let missed = 0;
      let judged = 0;
      for (const [n, u] of units.entries()) {
        if (n % TURN === TURN - 1) await breath();
        if (u.read !== undefined && ++judged % JUDGED_A_TURN === 0) await breath();
        if (u.read === undefined) {
          const mark = u.mark as UnitMark;
          next.set(u.digest, borrowed ? agreeing(mark) : mark);
          continue;
        }
        const records = u.read.items.map((i): RecordMark => {
          const st = standing.get(i.id) as Standing;
          // A record that does not open is not one to remember anything of.
          const sealed = unopenedRecord(db, i);
          const own = i.scope === scope;
          const left = own && !sealed ? quiet(i, st) : false;
          return {
            id: i.id,
            flags:
              (own ? OWN : 0) |
              (left === false ? 0 : QUIET) |
              (!sealed && agrees(i, st.item) ? AGREES : 0),
            s: st.s,
            ...(typeof left === "object" ? { refused: left.refused } : {}),
          };
        });
        // Nothing is kept that names what an erasure took: a record under an
        // erased id the store still holds is adoption's to refuse each time.
        const erased = records.some(
          (r) =>
            r.s >= 0 &&
            standing.get(r.id)?.item === undefined &&
            eventsByItem(db, r.id).some(erases),
        );
        const mark: UnitMark = {
          part: partOf(u.digest),
          stamp: erased || u.read.stamp === null ? null : tags.stamp(u.read.stamp),
          records: erased ? [] : records,
        };
        if (recheckedOnly.has(u.key)) {
          const was = u.mark as UnitMark;
          if (missedBy(borrowed ? agreeing(was) : was, mark, acted)) missed++;
        }
        if (!sameMark(u.mark, mark)) dirty.add(mark.part);
        next.set(u.digest, mark);
      }
      for (const [digest, m] of marks?.units ?? []) if (!next.has(digest)) dirty.add(m.part);
      const checked = [...(marks?.head.checked ?? Array.from({ length: PARTS }, () => 0))];
      const unread = new Set(
        units.flatMap((u) => (u.read === undefined ? [partOf(u.digest)] : [])),
      );
      const checkedNow = new Set<number>();
      if (Number.isFinite(now))
        for (let p = 0; p < PARTS; p++)
          if (!unread.has(p) && (marks === undefined || again?.has(p) === true)) {
            if (checked[p] !== now) checkedNow.add(p);
            checked[p] = now;
          }
      const event = eventIdAt(db, head);
      if (event === undefined) return;
      const learned: Marks = {
        store,
        units: next,
        head: {
          v: SHAPE,
          basis,
          h: head,
          hid: event,
          gen: generation(db),
          units: next.size,
          missed: ((borrowed ? undefined : marks?.head.missed) ?? missedBefore(text)) + missed,
          checked,
          sums: marks?.head.sums ?? Array.from({ length: PARTS }, () => ""),
        },
      };
      const stored =
        text === undefined || marks === undefined || borrowed ? undefined : readHead(text);
      const far = head - (stored?.h ?? Number.NEGATIVE_INFINITY) > SAVE_AFTER;
      const all = marks === undefined || stored === undefined;
      // Over rows the log has, only when they were dates of a reading.
      const waits = resting && (text === undefined || (dirty.size === 0 && missed === 0));
      if (waits || !(all || dirty.size > 0 || checkedNow.size > 0 || missed > 0 || far)) {
        moveOn(db, store, text, learned, head, erasures);
        return;
      }
      let saved = save(db, tags, learned, all ? undefined : dirty, text, erasures);
      if (all || marks === undefined || saved !== "overtaken") return;
      // Another pass saved first. What this one read is kept where that one
      // changed nothing, or a long check would be lost to every quick read.
      const read = units.flatMap((u) =>
        u.read === undefined ? [] : [{ digest: u.digest, was: u.mark, now: next.get(u.digest) }],
      );
      for (const [digest, was] of marks.units)
        if (!next.has(digest)) read.push({ digest, was, now: undefined });
      for (let n = 0; saved === "overtaken" && n < MENDS; n++) {
        const latest = loadMarks(db, tags, store, logHead(db), erasures);
        if (latest.marks === undefined) return;
        const mended = mend(db, latest.marks, { read, checkedNow, now, missed, head });
        if (mended === undefined) return;
        saved = save(db, tags, mended.marks, mended.dirty, latest.text, erasures);
      }
    },
  };
}

/** What a pass read, to be put over marks another pass saved meanwhile. */
interface Learned {
  /** Each unit read, and each that went: its mark before, and after. */
  read: readonly { digest: string; was: UnitMark | undefined; now: UnitMark | undefined }[];
  /** The parts read whole at `now`. */
  checkedNow: ReadonlySet<number>;
  now: number;
  missed: number;
  head: number;
}

/**
 * `latest` with what a pass learned of the units it leaves as that pass found
 * them. A unit it changed is its own: it read it later. The marks then hold
 * from the earlier of the two heads: an event after it that names a record
 * ends its mark unless the mark was made after that event, as ever. (The other
 * pass will have read such a record itself, so the earlier head is caution: it
 * costs a few events read again, and needs no argument.) Undefined
 * when there is nothing to add.
 */
function mend(
  db: Db,
  latest: Marks,
  { read, checkedNow, now, missed, head }: Learned,
): { marks: Marks; dirty: Set<number> } | undefined {
  const units = new Map(latest.units);
  const dirty = new Set<number>();
  for (const u of read) {
    const theirs = units.get(u.digest);
    if (theirs === undefined ? u.was !== undefined : !sameMark(u.was, theirs)) continue;
    if (u.now === undefined) {
      if (!units.delete(u.digest)) continue;
    } else if (sameMark(theirs, u.now)) continue;
    else units.set(u.digest, u.now);
    dirty.add(partOf(u.digest));
  }
  if (dirty.size === 0 && checkedNow.size === 0 && missed === 0) return undefined;
  const checked = latest.head.checked.map((t, p) => (checkedNow.has(p) ? Math.max(t, now) : t));
  const h = Math.min(latest.head.h, head);
  const hid = eventIdAt(db, h);
  if (hid === undefined) return undefined;
  const { missed: before } = latest.head;
  return {
    marks: {
      store: latest.store,
      units,
      head: { ...latest.head, h, hid, units: units.size, missed: before + missed, checked },
    },
    dirty,
  };
}

/** A mark lent to a search: what agrees, and nothing of an adoption. */
const agreeing = (m: UnitMark): UnitMark => ({
  ...m,
  records: m.records.map(({ id, flags, s }) => ({ id, flags: flags & AGREES, s })),
});

/** The parts a pass reads again (StoreCheckup). */
function rechecked(
  marks: Marks,
  survey: StoreSurvey,
  check: StoreCheckup | undefined,
  now: number,
): ReadonlySet<number> {
  if (check === undefined || check.kind === "none") return new Set();
  const all = () => new Set(Array.from({ length: PARTS }, (_, p) => p));
  if (check.kind === "whole") return all();
  // A reading that lies in the future was dated by a clock since put right: it
  // makes no part young, it makes it the oldest.
  const past = (ms: number) => (t: number) => !Number.isFinite(now) || t > now || now - t >= ms;
  if (check.kind === "older") {
    const due = past(check.ms);
    return new Set(marks.head.checked.flatMap((t, p) => (due(t) ? [p] : [])));
  }
  if (survey.units.length <= check.units) return all();
  const sizes = Array.from({ length: PARTS }, () => 0);
  for (const m of marks.units.values()) sizes[m.part] = (sizes[m.part] as number) + 1;
  if (check.wholeAfterMs !== undefined && Number.isFinite(now)) {
    const due = past(check.wholeAfterMs);
    if (marks.head.checked.some((t, p) => (sizes[p] as number) > 0 && due(t))) return all();
  }
  const out = new Set<number>();
  let n = 0;
  const order = marks.head.checked
    .map((t, p) => ({ t: t > now ? 0 : t, p }))
    .sort((a, b) => a.t - b.t || a.p - b.p);
  for (const { p } of order) {
    if (n >= check.units) break;
    out.add(p);
    n += sizes[p] as number;
  }
  return out;
}

const sameMark = (a: UnitMark | undefined, b: UnitMark): boolean =>
  a !== undefined &&
  a.stamp === b.stamp &&
  a.records.length === b.records.length &&
  a.records.every((r, i) => {
    const o = b.records[i] as RecordMark;
    return r.id === o.id && r.flags === o.flags && r.s === o.s && r.refused?.seq === o.refused?.seq;
  });

/** Whether a unit read again only to check it held something else than its mark says, though its stamp stood. */
function missedBy(before: UnitMark, after: UnitMark, acted: ReadonlySet<string>): boolean {
  // Changed between the survey and the read, or since: its stamp says so.
  // One that no longer reads has no stamp to say so, and is one the stamp did
  // not show.
  if (after.stamp !== before.stamp) return before.records.length > 0 && after.records.length === 0;
  return (
    before.records.length !== after.records.length ||
    before.records.some((r, i) => {
      const o = after.records[i] as RecordMark;
      return r.id !== o.id || acted.has(r.id) || (r.s === o.s && r.flags !== o.flags);
    })
  );
}

/**
 * A pass that saves nothing: this handle's copy of the marks holds at `head`
 * now, unless another pass of it went further. The log's rows stay as they
 * are; what they claim is asked again from their own place by whoever reads them.
 */
function moveOn(
  db: Db,
  store: string,
  text: string | undefined,
  marks: Marks,
  head: number,
  erasures: string | undefined,
): void {
  const hid = eventIdAt(db, head);
  if (hid === undefined || erasuresOf(db) !== erasures) return;
  const mine = held.get(db)?.get(store);
  if (mine !== undefined && (mine.text !== text || mine.marks.head.h > head)) return;
  hold(db, store, { text, erasures, marks: { ...marks, head: { ...marks.head, h: head, hid } } });
}

function hold(db: Db, store: string, h: Held): void {
  const mine = held.get(db) ?? new Map<string, Held>();
  mine.set(store, h);
  held.set(db, mine);
}

/**
 * Saves `marks` over the head the pass loaded (`text`; undefined: none), and
 * only over that: another process's save since (`overtaken`), or an erasure
 * that ended since the pass began (`erased`: `erasures` is the count it read),
 * leaves the log as it is, and this handle's copy is dropped for the log's.
 * The log's lock is held from the compare to the commit, and an erasure drops
 * the marks under it, so neither comes between. `dirty` names the parts that
 * changed; undefined writes every one.
 */
function save(
  db: Db,
  tags: Tagger,
  marks: Marks,
  dirty: ReadonlySet<number> | undefined,
  text: string | undefined,
  erasures: string | undefined,
): "saved" | "overtaken" | "erased" {
  const { store, head, units } = marks;
  const bodies = new Map<number, PartRow>();
  for (const [digest, m] of units) {
    if (dirty !== undefined && !dirty.has(m.part)) continue;
    const row = bodies.get(m.part) ?? [];
    row.push([
      digest,
      m.stamp,
      m.records.map((r) =>
        r.refused === undefined
          ? [r.id, r.flags, r.s]
          : [r.id, r.flags, r.s, r.refused.seq, r.refused.rule],
      ),
    ]);
    bodies.set(m.part, row);
  }
  const parts = new Map([...bodies].map(([p, rows]) => [p, JSON.stringify(rows)] as const));
  const sums = head.sums.map((s, p) =>
    dirty !== undefined && !dirty.has(p) ? s : parts.has(p) ? tags.tag(parts.get(p) as string) : "",
  );
  const next: Marks = { store, units, head: { ...head, sums } };
  const body = JSON.stringify(next.head).padEnd(HEAD_WIDTH);
  const saved = db.transaction((): "saved" | "overtaken" | "erased" => {
    if (erasuresOf(db) !== erasures) return "erased";
    const row = db.prepare("SELECT body FROM store_marks WHERE store = ? AND part = -1").get(store);
    if ((row === undefined ? undefined : String(row.body)) !== text) return "overtaken";
    if (dirty === undefined) db.prepare("DELETE FROM store_marks WHERE store = ?").run(store);
    else
      for (const p of dirty)
        if (!parts.has(p))
          db.prepare("DELETE FROM store_marks WHERE store = ? AND part = ?").run(store, p);
    const put = db.prepare(PUT);
    for (const [p, b] of parts) put.run(store, p, b);
    put.run(store, HEAD, body);
    if (text === undefined) dropOldStores(db);
    return "saved";
  });
  if (saved === "saved") hold(db, store, { text: body, marks: next });
  else held.get(db)?.delete(store);
  return saved;
}

/** Keeps STORES_KEPT stores' marks, those whose head names the latest event. */
function dropOldStores(db: Db): void {
  const heads = db
    .prepare("SELECT store, body FROM store_marks WHERE part = -1")
    .all()
    .map((r) => ({ store: String(r.store), h: readHead(String(r.body))?.h ?? -2 }))
    .sort((a, b) => b.h - a.h || (a.store < b.store ? -1 : 1));
  for (const { store } of heads.slice(STORES_KEPT))
    db.prepare("DELETE FROM store_marks WHERE store = ?").run(store);
}

/** The store id of the marks saved last for a basis, whatever scope they were made for: what a search reads. */
function latestStore(db: Db, basis: string): string | undefined {
  let best: { store: string; h: number } | undefined;
  for (const r of db.prepare("SELECT store, body FROM store_marks WHERE part = -1").all()) {
    const head = readHead(String(r.body));
    if (head?.basis === basis && (best === undefined || head.h > best.h))
      best = { store: String(r.store), h: head.h };
  }
  return best?.store;
}

function viewOf(deps: PlaneDeps, survey: StoreSurvey, units: readonly Met[]): StoreView {
  return {
    adapter: deps.adapter,
    *records() {
      for (const u of units) {
        if (u.read !== undefined) {
          for (const item of u.read.items) yield { id: item.id, item, unread: undefined };
          continue;
        }
        for (const r of (u.mark as UnitMark).records)
          yield {
            id: r.id,
            item: undefined,
            unread: (r.flags & AGREES) !== 0 ? undefined : u.key,
          };
      }
    },
    read: async (keys) => (await survey.read(keys)).units,
  };
}

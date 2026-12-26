// The principal snapshot (card GV4; ADR 0072 decisions 5, 7 and 11; ADR 0073
// decision 10; the plan's section 5, stage 1, "Resolve", and rule 6). A read's
// and a guard's first stage resolves the asker's reach: the readable scopes
// it is a member of and the reach they and the grants matching its id give
// over the projection (card GV3's union of index seeks: the items of those
// scopes by their columns, the items a matching grant names whole, so each
// with its grants, their class and expiry, which the read filter judges at
// the read's time). This module keeps that resolution per actor and reuses
// it until an event that can change reach appends.
//
// The key. A snapshot is keyed by the actor (its id, level and sorted
// memberships, which the surface supplies on the Actor and which alone decide
// reach), the policy (its id, version and read section, the matrix and
// whether grants are honoured: all of a policy that reach depends on, so a
// plane built again with a policy parsed again shares the snapshot, and a
// policy changed in place is never mistaken for the one it was built under),
// and the reach epoch: the seq of the last event that can
// change what anyone reaches (events.ts REACH_CHANGING, the one row of
// `reach_epoch`, written in appendEvent's transaction and recomputed by
// rebuild()), with that event's identity (card GV50, item 3: its chain hash,
// or its id on an unchained log), so a log cut back and grown again to the
// same epoch seq under other events is another epoch. Every read appends a read event, which never moves the epoch,
// so a snapshot keyed this way holds across reads, and none outlives the
// epoch it was built at (review of card GV4): a write, grant change,
// promotion, retirement, eviction, offboarding step, withhold, pause,
// consent change or adoption appended on a handle drops every snapshot that
// handle holds, in the appending transaction (events.ts onReachMove), as a
// rebuild() on it does; and a resolve that reads an epoch other than the one
// the handle last saw drops every snapshot of another epoch (settle), so a
// handle meets another handle's or process's event at its next resolve: a
// read that resolves reach (a search read, a guard without candidates), or
// its own next reach-changing append (card GV50, item 3, correcting "its next
// read": a read by id and a guard given candidates resolve no reach, so they
// neither meet the event nor are served a snapshot). An offboarding also
// drops its handle's snapshots when it ends (offboard.ts).
// What is left: a handle that never resolves again after another handle's
// or process's event keeps its stale snapshots, which can hold a granted
// item's content since erased there, until it resolves, is rebuilt, or is
// closed and collected. A rebuild() on another handle or process, repairing
// a projection edited by hand, appends no event, but moves the epoch row's
// generation (card GV19, closing card GV52's row 9), which REACH_KEY_SQL
// reads into the identity: this handle meets it at its next resolve, as it
// meets another handle's event.
//
// Correctness. The key's epoch, its event's identity and the log's head are
// read in one statement (REACH_KEY_SQL). A snapshot built at epoch E and served when the epoch is
// still E stands for the reach at the head just read, since no event between
// its build and that head could change reach; the read then runs as card
// GV3's read runs from a reach read at that head: under the log's lock the
// events after the head are read again (items.ts IndexedReach.now), so an
// event committed between the key's read and the lock is honoured. Under the
// lock the key is read again (confirmUnderLock): an epoch behind the
// snapshot's, an epoch at its seq under another event, or a head behind the
// one the snapshot was served at (a log cut back or rewound), fails closed: the snapshot is refused and dropped, the
// read's transaction appends nothing, and the read runs again without the
// snapshot (plane/read.ts). An epoch row ahead of the head, or missing from a
// log that holds events (the log's first event writes it), is not trusted:
// nothing is served or kept until it is. A grant's expiry passes
// with no event: the snapshot keeps each grant with its expiry, and the read
// filter judges it at the read's time, so expiry needs no invalidation.
//
// Bounds. One map per Db handle (a handle's snapshots are never another's),
// least recently used out past PRINCIPAL_SNAPSHOTS_MAX snapshots or
// PRINCIPAL_ROWS_MAX rows held in all; a reach larger than the row bound is
// resolved every time and never kept. Every snapshot is frozen, so no caller
// can change what a later read is served. Nothing here is shared between
// processes (card GV19's projection snapshot is another matter).
//
// Timing (card GV8, stated rather than closed). The epoch is one number for
// the whole log, so whether a resolve is served from its snapshot, and so the
// statements it runs, moves with any reach-changing event, a write in a scope
// the asker cannot reach included: one bit per read, that something changed
// since the asker's last resolve on this handle, never what, where or how
// much. A miss rebuilds the asker's own reach, so its cost depends on what
// the asker reaches and not on what is hidden (the timing-parity property
// shows a miss after a hidden write costing the same whatever the hidden
// count). An operator who wants the bit closed turns the snapshot off
// (setPrincipalSnapshots), paying a rebuild on every resolve; a partition of
// the epoch by the scopes and grant holders an event touches is the recorded
// way to close it without that cost (docs/log, card GV8's decision).
//
// Card GV51: carried, not dropped, on a handle with the carry on
// (setPrincipalCarry; off by default, since a carry reads every event since
// its shell's head, so its work tells how much the log changed, which card
// GV8's timing parity above forbids). Where the paragraphs above say a
// snapshot is dropped when the epoch moves past it, it then becomes a shell:
// its member scopes' columns, its head and its key, and nothing read whole,
// so a granted item's content still never outlives the epoch it was read at.
// The asker's next resolve brings the shell forward from the events after its
// head (carry), reading again by key each item they name and the granted
// rows by the grant index, instead of reading the reach whole; the bounds and
// the cases where a carry is refused are carry's. A rebuild, rows found
// written outside appendEvent (events.ts ReachMoveCause), an untrusted key,
// a refusal under the lock and an offboarding still drop everything, and so
// does a rebuild on another handle or process, met at the next resolve by its
// generation (settle). Shells count against both bounds. The carry has the
// build's limit for a projection edited by hand and not yet repaired: rows
// written outside appendEvent on another handle are met at the snapshot's
// next read whole, which its carries' budget brings. Whatever the switch, the handle
// keeps each readable scope's columns at the epoch it read them (slices), so
// a second asker of that scope builds from them: what they save depends on
// other askers of the asker's own scopes, never on what is hidden, and they
// hold no content, count against the row bound apart and are dropped when
// the epoch moves.
//
// From card GV10, under a policy with clearance, the reach holds only what
// the asker is cleared for (for the read's purpose), and that clearance, as
// the partitions it reaches, joins the key; the grants it needs are on the
// granted items' rows, which the snapshot holds whole. A slice read under
// clearance holds only what its reader is cleared for and its own items, so
// it is kept under the scope, the reader and the clearance, and shared only
// with that reader's other snapshots.
import type { Actor } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { changesReach, onReachMove } from "../events.ts";
import {
  byCode,
  columnRows,
  columnsOf,
  consistently,
  grantedRows,
  itemsById,
  mergeAllById,
  mergeById,
  namedAfterWithin,
  primeRows,
  reachFrom,
  reachOf,
  readableScopes,
} from "../items.ts";
import { type ClearSql, clearMatches } from "../policy/clearance.ts";
import { projectionOverride, type Reach } from "../projection-seam.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../schema.ts";

/** Snapshots a handle keeps at most (least recently used out first). */
export const PRINCIPAL_SNAPSHOTS_MAX = 256;
/** Reach rows a handle's snapshots hold at most, in all; a larger reach is never kept. */
export const PRINCIPAL_ROWS_MAX = 100_000;

/**
 * The reach key: the epoch (null when the row is missing), the log's last
 * seq (-1 for an empty log) and the identity of the epoch's event, read in
 * one statement so the three are of one state of the log. The identity (card
 * GV50, item 3) is the chain's hash at the epoch's seq when the log keeps the
 * chain (a link that commits to every entry before it), else the event's id;
 * null when neither row is there (an epoch of -1). A seek of the epoch's key,
 * of the events' last key, of the chain's unique seq and of the events'
 * primary key: no scan (guard-plans.test.ts holds it on both backends).
 */
export const REACH_KEY_SQL =
  "SELECT (SELECT seq FROM reach_epoch WHERE k = 0) AS epoch, (SELECT coalesce(max(seq), -1) FROM events) AS head, (SELECT coalesce((SELECT c.hash FROM chain c WHERE c.seq = r.seq AND c.kind = 'event'), (SELECT e.id FROM events e WHERE e.seq = r.seq)) FROM reach_epoch r WHERE r.k = 0) AS ident, (SELECT gen FROM reach_epoch WHERE k = 0) AS gen, (SELECT h.id FROM events h WHERE h.seq = (SELECT max(seq) FROM events)) AS head_id";

/**
 * Card GV51: the events a carry checks by their keys, the one at the shell's
 * head and the one at the epoch it carries to, each by the events' primary
 * key: the first must still be the event the shell was read at (a log cut
 * back below it and grown again is not carried), the second an event that
 * moves the epoch (else rows were written outside appendEvent, which no
 * event names, and the snapshot is read again whole).
 */
export const CARRY_CHECK_SQL = "SELECT seq, id, op, decision FROM events WHERE seq IN (?, ?)";

interface ReachKey {
  /**
   * The reach epoch: the row's seq (-1 while no event that can change reach
   * has appended); -1 for an empty log, which holds no row; undefined when a
   * log with events holds none (a row deleted by hand), which is not trusted.
   */
  epoch: number | undefined;
  /** The log's last seq. */
  head: number;
  /**
   * The epoch event's identity (REACH_KEY_SQL): its chain hash, or its id on
   * an unchained log; null when the log holds neither. A log cut back and
   * grown again to the same epoch seq under other events has another one.
   */
  ident: string | null;
  /** The id of the event at the head (card GV51), null for an empty log: what a later carry checks. */
  headId: string | null;
  /** The rebuild generation (card GV19, migration 20); 0 for a log never rebuilt. */
  gen: number;
}

function readKey(db: Db): ReachKey {
  const row = db.prepare(REACH_KEY_SQL).get();
  const head = Number(row?.head ?? -1);
  const epoch = row?.epoch;
  const ident = row?.ident;
  const raw = ident === null || ident === undefined ? null : String(ident);
  // The rebuild generation (card GV19, migration 20) joins the identity: a
  // rebuild on any handle or process moves it, though it appends no event.
  // Generation 0, a log never rebuilt, leaves the identity as card GV50 made
  // it, so the log's first event (which writes the row) moves nothing.
  const gen = Number(row?.gen ?? 0);
  const headId = row?.head_id;
  return {
    epoch: epoch === null || epoch === undefined ? (head < 0 ? -1 : undefined) : Number(epoch),
    head,
    ident: gen > 0 ? `${raw ?? ""}@${gen}` : raw,
    gen,
    headId: headId === null || headId === undefined ? null : String(headId),
  };
}

/** Whether two keys name one epoch: its seq and its event's identity (card GV50, item 3). */
const sameEpoch = (a: { epoch: number | undefined; ident: string | null }, b: ReachKey): boolean =>
  a.epoch === b.epoch && a.ident === b.ident;

/** Whether a key can be trusted: an epoch known and not ahead of the head. */
const trusted = (k: ReachKey): k is ReachKey & { epoch: number } =>
  k.epoch !== undefined && k.epoch <= k.head;

/** The reach epoch of `db`'s log as stored, or -1 when it holds no row. */
export function reachEpoch(db: Db): number {
  return readKey(db).epoch ?? -1;
}

/** An actor's reach under a policy, as the log stood at `seq`, at reach epoch `epoch`. */
export interface PrincipalSnapshot {
  /** The key's actor and policy part (principalKey). */
  readonly key: string;
  /** The reach epoch it was built at. */
  readonly epoch: number;
  /** The identity of the epoch's event when it was built (ReachKey.ident). */
  readonly ident: string | null;
  /** The log's last seq when it was built. */
  readonly seq: number;
  /** The id of the event at `seq` (card GV51), null for an empty log. */
  readonly headId: string | null;
  /** The readable scopes the actor is a member of, sorted: the store is searched in these only. */
  readonly scopes: readonly string[];
  /**
   * The reach rows (items.ts reachRows): columns for a member scope's items,
   * whole for a granted item's, so with its grants, each with its class and
   * expiry.
   */
  readonly items: readonly MemoryItem[];
  /** Card GV51: the member scopes' rows of `items` (columns only), in id order; `items` itself when nothing is granted. */
  readonly columns: readonly MemoryItem[];
  /** Card GV51: the granted rows of `items` (whole), in id order. */
  readonly granted: readonly MemoryItem[];
  /** Card GV51: the events carries have read since the snapshot was last read whole. */
  readonly carried: number;
  /** Card GV51: the rows it held when it was last read whole. */
  readonly built: number;
}

/**
 * A snapshot whose epoch has passed (card GV51): kept to be brought forward
 * by its events, holding its member scopes' columns and nothing whole, so no
 * content outlives the epoch it was read at (review of card GV4).
 */
type Shell = Omit<PrincipalSnapshot, "items" | "granted">;

/** What a handle holds under a key: a snapshot it may serve, or a shell it may carry. */
type Held =
  | { readonly shell: false; readonly s: PrincipalSnapshot }
  | { readonly shell: true; readonly s: Shell };

/**
 * The key's actor and policy part: the actor's id, level and sorted distinct
 * memberships, and the policy's id, version and read section (the matrix and
 * whether grants are honoured: everything of a policy reach depends on).
 */
export function principalKey(policy: Policy, actor: Actor): string {
  const memberships = [...new Set(actor.memberships)].sort();
  return JSON.stringify([
    actor.id,
    actor.level,
    memberships,
    policy.id,
    policy.version,
    policy.read,
  ]);
}

/** One scope's column rows as the log stood at one epoch (card GV51): shared between askers. */
interface Slice {
  readonly epoch: number;
  readonly ident: string | null;
  readonly rows: readonly MemoryItem[];
}

/** What one handle keeps: its snapshots and shells in least recently used order, its slices, and what it counted. */
interface HandleCache {
  on: boolean;
  /** Card GV51: whether a passed snapshot is kept as a shell and carried (setPrincipalCarry); off by default. */
  carry: boolean;
  /** The trusted epoch the handle's last resolve read (settle); undefined before one, or after an untrusted key. */
  epoch: number | undefined;
  /** That epoch's event identity (ReachKey.ident). */
  ident: string | null;
  /** The rebuild generation the handle's last trusted resolve read (ReachKey.gen); undefined before one. */
  gen: number | undefined;
  map: Map<string, Held>;
  /** Rows the snapshots hold, in all. */
  rows: number;
  /** Rows the shells hold, in all (card GV51). */
  shellRows: number;
  /** Card GV51: each readable scope's rows at the epoch they were read at. */
  slices: Map<string, Slice>;
  sliceRows: number;
  hits: number;
  builds: number;
  carried: number;
  refused: number;
  shared: number;
  /** Snapshots and shells kept at most (PRINCIPAL_SNAPSHOTS_MAX unless setPrincipalBounds says otherwise). */
  maxSnapshots: number;
  /** Rows kept at most, in all, and in slices apart (PRINCIPAL_ROWS_MAX unless setPrincipalBounds says otherwise). */
  maxRows: number;
}

const CACHES = new WeakMap<Db, HandleCache>();

function cacheOf(db: Db): HandleCache {
  let c = CACHES.get(db);
  if (c === undefined) {
    c = {
      on: true,
      carry: false,
      epoch: undefined,
      ident: null,
      gen: undefined,
      map: new Map(),
      rows: 0,
      shellRows: 0,
      slices: new Map(),
      sliceRows: 0,
      hits: 0,
      builds: 0,
      carried: 0,
      refused: 0,
      shared: 0,
      maxSnapshots: PRINCIPAL_SNAPSHOTS_MAX,
      maxRows: PRINCIPAL_ROWS_MAX,
    };
    CACHES.set(db, c);
    // An event that can change reach appended on this handle: no snapshot it
    // holds can be served again; each is dropped, or with the carry on
    // becomes a shell (card GV51); a rebuild on it, or rows found written
    // outside appendEvent, which no event names: nothing is kept (events.ts
    // onReachMove).
    const held = c;
    onReachMove(db, (cause) => {
      if (cause === "event" && held.carry) staleAll(held);
      else clear(held);
    });
  }
  return c;
}

/**
 * Turns every snapshot built at another epoch than the trusted one `now`
 * names (its seq or its event's identity: card GV50, item 3) into a shell,
 * once per epoch the handle sees, and drops everything when `now` is not
 * trusted (review of card GV4): such a snapshot can never be served, and may
 * hold what an event since took away, which another handle or process
 * appended unseen by this handle's listener. A shell holds no content (card
 * GV51). Slices of another epoch are dropped. A rebuild on another handle or
 * process (its generation moved, card GV19) drops everything, shells too: it
 * appends no event, so a shell read before the repair would be carried over
 * it unchanged when the epoch's event is the shell's head (the merge of card
 * GV51 onto card GV19).
 */
function settle(c: HandleCache, now: ReachKey): void {
  if (!trusted(now)) {
    clear(c);
    c.epoch = undefined;
    c.ident = null;
    c.gen = undefined;
    return;
  }
  if (c.gen !== undefined && c.gen !== now.gen) clear(c);
  c.gen = now.gen;
  if (sameEpoch(c, now)) return;
  c.epoch = now.epoch;
  c.ident = now.ident;
  for (const h of [...c.map.values()])
    if (!h.shell && !sameEpoch(h.s, now)) {
      if (c.carry) stale(c, h.s);
      else drop(c, h.s.key);
    }
  for (const [scope, slice] of [...c.slices]) if (!sameEpoch(slice, now)) dropSlice(c, scope);
}

function clear(c: HandleCache): void {
  c.map.clear();
  c.rows = 0;
  c.shellRows = 0;
  c.slices.clear();
  c.sliceRows = 0;
}

function rowsOf(h: Held): number {
  return h.shell ? h.s.columns.length : h.s.items.length;
}

function drop(c: HandleCache, key: string): void {
  const h = c.map.get(key);
  if (h === undefined) return;
  c.map.delete(key);
  if (h.shell) c.shellRows -= rowsOf(h);
  else c.rows -= rowsOf(h);
}

function dropSlice(c: HandleCache, scope: string): void {
  const s = c.slices.get(scope);
  if (s === undefined) return;
  c.slices.delete(scope);
  c.sliceRows -= s.rows.length;
}

/** A snapshot as a shell, in its place in the least recently used order (card GV51). */
function stale(c: HandleCache, s: PrincipalSnapshot): void {
  const shell: Shell = Object.freeze({
    key: s.key,
    epoch: s.epoch,
    ident: s.ident,
    seq: s.seq,
    headId: s.headId,
    scopes: s.scopes,
    columns: s.columns,
    carried: s.carried,
    built: s.built,
  });
  c.map.set(s.key, { shell: true, s: shell });
  c.rows -= s.items.length;
  c.shellRows += shell.columns.length;
}

/** Every snapshot a handle holds as a shell, and its slices dropped: an event that can change reach appended on it. */
function staleAll(c: HandleCache): void {
  for (const h of [...c.map.values()]) if (!h.shell) stale(c, h.s);
  c.slices.clear();
  c.sliceRows = 0;
}

/** Drops the least recently used past the bounds; first in the map's order. */
function fit(c: HandleCache): void {
  for (const oldest of [...c.map.keys()]) {
    if (c.map.size <= c.maxSnapshots && c.rows + c.shellRows <= c.maxRows) break;
    drop(c, oldest);
  }
}

function keep(c: HandleCache, s: PrincipalSnapshot): void {
  drop(c, s.key);
  if (s.items.length > c.maxRows) return;
  c.map.set(s.key, { shell: false, s });
  c.rows += s.items.length;
  fit(c);
}

/** Keeps a slice, the oldest dropped first past the row bound; one larger than the bound is not kept. */
function keepSlice(c: HandleCache, scope: string, slice: Slice): void {
  dropSlice(c, scope);
  if (slice.rows.length > c.maxRows) return;
  c.slices.set(scope, slice);
  c.sliceRows += slice.rows.length;
  for (const oldest of [...c.slices.keys()]) {
    if (c.sliceRows <= c.maxRows) break;
    dropSlice(c, oldest);
  }
}

/**
 * Sets one handle's bounds (each a positive integer; the defaults are
 * PRINCIPAL_SNAPSHOTS_MAX and PRINCIPAL_ROWS_MAX), dropping what no longer
 * fits, least recently used first: an operator's tuning, and how a test
 * shows the row bound without a hundred thousand rows. Shells count against
 * both bounds; slices against the row bound, apart (card GV51).
 */
export function setPrincipalBounds(db: Db, bounds: { snapshots?: number; rows?: number }): void {
  for (const v of [bounds.snapshots, bounds.rows])
    if (v !== undefined && !(Number.isInteger(v) && v > 0))
      throw new RangeError(`setPrincipalBounds: a bound is a positive integer, not ${v}`);
  const c = cacheOf(db);
  c.maxSnapshots = bounds.snapshots ?? c.maxSnapshots;
  c.maxRows = bounds.rows ?? c.maxRows;
  fit(c);
  for (const [key, h] of [...c.map]) if (rowsOf(h) > c.maxRows) drop(c, key);
  for (const scope of [...c.slices.keys()]) {
    if (c.sliceRows <= c.maxRows) break;
    dropSlice(c, scope);
  }
}

/**
 * Turns the principal snapshot on or off for one handle (on by default). Off,
 * a read resolves its reach as it did before card GV4, and nothing is kept:
 * the property's uncached twin, and an operator's switch.
 */
export function setPrincipalSnapshots(db: Db, on: boolean): void {
  const c = cacheOf(db);
  c.on = on;
  if (!on) clear(c);
}

/**
 * Turns the carry on or off for one handle (card GV51; off by default). On,
 * a snapshot whose epoch passes is kept as a shell and the asker's next
 * resolve brings it forward from the events since (carry), instead of
 * reading its reach whole. Off by default because a carry reads every event
 * since the shell's head, those of items outside the asker's reach included,
 * so its work tells how much the log changed, which card GV8's timing parity
 * forbids (a miss there costs the asker's own reach, whatever is hidden): an
 * operator who trades that channel, bounded by the carry's budget, for a
 * resolve that grows with the change turns it on. Off, every shell is dropped.
 */
export function setPrincipalCarry(db: Db, on: boolean): void {
  const c = cacheOf(db);
  c.carry = on;
  if (!on) for (const [key, h] of [...c.map]) if (h.shell) drop(c, key);
}

/**
 * Drops every snapshot, shell and slice a handle keeps; the next read of
 * each actor rebuilds. For a caller that changed the projection outside
 * appendEvent (a fault injected by hand, a repair), which no epoch records.
 */
export function forgetPrincipalSnapshots(db: Db): void {
  clear(cacheOf(db));
}

/** What a handle counted: reads served from a snapshot, snapshots built and carried, snapshots refused under the lock, and what it holds. */
export interface PrincipalStats {
  hits: number;
  builds: number;
  /** Card GV51: snapshots brought forward from a shell by its events, in place of a build. */
  carried: number;
  refused: number;
  /** Card GV51: scope slices another asker's build had read, used by a build. */
  shared: number;
  /** Snapshots held now (shells apart). */
  cached: number;
  /** Reach rows the snapshots hold now, in all. */
  rows: number;
  /** Card GV51: shells held now, and their rows. */
  shells: number;
  shellRows: number;
  /** Card GV51: scope slices held now. */
  slices: number;
}

/** A handle's counts (PrincipalStats); in process only, never served (they count other actors' reads). */
export function principalStats(db: Db): PrincipalStats {
  const c = cacheOf(db);
  let shells = 0;
  for (const h of c.map.values()) if (h.shell) shells++;
  return {
    hits: c.hits,
    builds: c.builds,
    carried: c.carried,
    refused: c.refused,
    shared: c.shared,
    cached: c.map.size - shells,
    rows: c.rows,
    shells,
    shellRows: c.shellRows,
    slices: c.slices.size,
  };
}

/** A read's resolved principal: its reach, and the snapshot it was served from or built. */
export interface Resolved {
  reach: Reach;
  /** The readable scopes the actor is a member of, sorted. */
  scopes: readonly string[];
  /** The snapshot the reach was served from (a hit), with the head it was served at; undefined otherwise. */
  served?: { snapshot: PrincipalSnapshot; head: number };
}

/** Freezes `v` and everything it holds, so a snapshot served again is the snapshot built. */
function frozen<T>(v: T): T {
  if (v !== null && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v as Record<string, unknown>)) frozen(x);
  }
  return v;
}

/** Snapshots read before the lock is taken and found inconsistent, before one is read under it. */
const TRIES = 2;

/** The events a carry may read at least, whatever the snapshot's size (card GV51). */
export const CARRY_EVENTS_MIN = 500;

/** A snapshot from its parts, frozen, its row list's lookup primed (items.ts primeRows). */
function snapshotOf(
  key: string,
  k: ReachKey,
  scopes: readonly string[],
  columns: readonly MemoryItem[],
  granted: readonly MemoryItem[],
  carried: number,
  built: number | undefined,
): PrincipalSnapshot {
  const items = granted.length === 0 ? columns : mergeById(columns, granted);
  frozen(items);
  primeRows(items, { granted });
  return Object.freeze({
    key,
    epoch: k.epoch ?? -1,
    ident: k.ident,
    seq: k.head,
    headId: k.headId,
    scopes: frozen(scopes),
    items,
    columns: frozen(columns),
    granted: frozen(granted),
    carried,
    built: built ?? items.length,
  });
}

/**
 * Card GV51: a shell brought forward to the log as `now` names it, or
 * undefined when it cannot be (then the snapshot is read again whole). The
 * events after the shell's head name every item changed since (every change
 * to an item is an event naming it, events.ts project, as the lock's second
 * look relies on): each is read again by key, kept in the member scopes'
 * columns if it is in one of them now, and dropped otherwise; the granted
 * rows are read again by the grant index (a shell keeps none). Read between
 * two reads of the key, as a build is, and refused unless the key held.
 * Refused too when the log no longer holds the shell's head event (cut back
 * and grown again), when the epoch's event is not one that moves it (rows
 * written outside appendEvent, events.ts), or when the events to read would
 * pass the budget: at least CARRY_EVENTS_MIN, else the rows the snapshot held
 * when last read whole, less the events carried since, so a carry never
 * reads more events than a build reads rows, and a snapshot is read whole
 * again once its carries have read as many.
 */
function carry(
  db: Db,
  policy: Policy,
  actor: Actor,
  shell: Shell,
  now: ReachKey & { epoch: number },
  clear?: ClearSql,
): PrincipalSnapshot | undefined {
  if (now.head < shell.seq) return undefined;
  if (now.epoch < shell.seq && !sameEpoch(shell, now)) return undefined;
  if (shell.seq >= 0 || now.epoch > shell.seq) {
    const rows = db.prepare(CARRY_CHECK_SQL).all(shell.seq, now.epoch);
    const at = (seq: number) => rows.find((r) => Number(r.seq) === seq);
    if (shell.seq >= 0 && String(at(shell.seq)?.id) !== String(shell.headId)) return undefined;
    if (now.epoch > shell.seq) {
      const e = at(now.epoch);
      if (e === undefined) return undefined;
      const moves = changesReach({
        op: String(e.op) as MemoryEvent["op"],
        decision: String(e.decision) as MemoryEvent["decision"],
      });
      if (!moves) return undefined;
    }
  }
  const budget = Math.max(CARRY_EVENTS_MIN, shell.built) - shell.carried;
  if (budget <= 0) return undefined;
  const named = namedAfterWithin(db, shell.seq, budget);
  if (named === undefined) return undefined;
  const member = new Set(shell.scopes);
  const changed = new Set(named.ids);
  const fresh = itemsById(db, named.ids);
  // Card GV10: under clearance, only an item the reader is cleared for (or its own).
  const moved = [...fresh.values()]
    .filter((i) => member.has(i.scope) && (clear === undefined || clearMatches(clear, i)))
    .map(columnsOf)
    .sort((a, b) => byCode(a.id, b.id));
  const columns = mergeById(
    shell.columns.filter((i) => !changed.has(i.id)),
    moved,
  );
  const granted = grantedRows(db, policy, actor, shell.scopes, undefined, clear);
  const after = readKey(db);
  if (after.head !== now.head || !sameEpoch(now, after)) return undefined;
  return snapshotOf(
    shell.key,
    now,
    shell.scopes,
    columns,
    granted,
    shell.carried + named.read,
    shell.built,
  );
}

/**
 * The reach's two parts read for a build (card GV51): each readable member
 * scope's columns from the handle's slice when one was read at `k`'s epoch,
 * the rest by one seek of the scope index, split by scope; and the granted
 * rows. `fresh` holds the slices read here, kept only once the build's key
 * held.
 */
function readParts(
  db: Db,
  policy: Policy,
  actor: Actor,
  scopes: readonly string[],
  c: HandleCache,
  k: ReachKey,
  clear?: ClearSql,
): {
  columns: MemoryItem[];
  granted: MemoryItem[];
  fresh: Map<string, MemoryItem[]>;
  shared: number;
} {
  const usable = (scope: string) => {
    const s = c.slices.get(sliceKey(scope, clear));
    return s !== undefined && trusted(k) && sameEpoch(s, k) ? s : undefined;
  };
  const missing = scopes.filter((s) => usable(s) === undefined);
  const fresh = new Map<string, MemoryItem[]>(missing.map((s) => [s, []]));
  for (const row of columnRows(db, missing, clear)) fresh.get(row.scope)?.push(row);
  let shared = 0;
  const lists = scopes.map((scope) => {
    const slice = usable(scope);
    if (slice !== undefined) shared++;
    return slice?.rows ?? fresh.get(scope) ?? [];
  });
  return {
    // Card GV53 (card GV51's final review): one merge of every scope's list.
    columns: mergeAllById(lists),
    granted: grantedRows(db, policy, actor, scopes, undefined, clear),
    fresh,
    shared,
  };
}

/**
 * The key a scope's slice is kept under (card GV51): the scope alone, or
 * under clearance (card GV10) the scope, the reader and its cleared
 * partitions, since such a slice holds only what that reader is cleared for
 * and its own items.
 */
const sliceKey = (scope: string, clear: ClearSql | undefined): string =>
  clear === undefined ? scope : JSON.stringify([scope, clear.owner, clear.partitions]);

/**
 * The actor's reach for a read (plane/read.ts), from its snapshot when one
 * was built at the epoch the log stands at, else brought forward from its
 * shell by the events since (card GV51), else built now (and kept when the
 * key can be trusted). Off, or with card GV3's oracle reads registered on the
 * handle, the reach is read as reachOf reads it and nothing is kept. `left`,
 * a guard's time left (card GV7's review, its second finding), bounds the
 * wait for the log's lock when the looks before it fall back to reading under
 * it; read only then, and its running out throws DbLockWaitError. `audience`
 * is reachOf's, for the oracle reads alone.
 */
export function resolvePrincipal(
  db: Db,
  policy: Policy,
  actor: Actor,
  clear?: ClearSql,
  left?: () => number,
  audience = false,
): Resolved {
  const c = cacheOf(db);
  const scopes = readableScopes(policy, actor);
  if (!c.on || projectionOverride(db)?.reach !== undefined)
    return { reach: reachOf(db, policy, actor, clear, left, audience), scopes };
  // Card GV10: the reach under clearance holds only what the reader is
  // cleared for, so the clearance (for the read's purpose) joins the key.
  const key =
    clear === undefined
      ? principalKey(policy, actor)
      : JSON.stringify([principalKey(policy, actor), clear.partitions]);
  const now = readKey(db);
  settle(c, now);
  const held = c.map.get(key);
  if (
    held !== undefined &&
    !held.shell &&
    trusted(now) &&
    sameEpoch(held.s, now) &&
    now.head >= held.s.seq
  ) {
    c.hits++;
    // Most recently used: last in the map's order.
    c.map.delete(key);
    c.map.set(key, held);
    return {
      reach: reachFrom(db, policy, actor, now.head, held.s.items, clear),
      scopes: held.s.scopes,
      served: { snapshot: held.s, head: now.head },
    };
  }
  if (held?.shell === true && c.carry && trusted(now)) {
    const carried = carry(db, policy, actor, held.s, now, clear);
    if (carried !== undefined) {
      c.carried++;
      keep(c, carried);
      return { reach: reachFrom(db, policy, actor, carried.seq, carried.items, clear), scopes };
    }
  }
  c.builds++;
  // The rows and the key of one state of the log: the key read before and
  // after the rows, at most TRIES times, else under the lock (as card GV3's
  // reach is read). The epoch moves only when the head does.
  type Read = { key: ReachKey } & ReturnType<typeof readParts>;
  let read: Read | undefined;
  for (let i = 0, before = now; i < TRIES && read === undefined; i++) {
    const parts = readParts(db, policy, actor, scopes, c, before, clear);
    const after = readKey(db);
    if (after.head === before.head && sameEpoch(before, after)) read = { key: after, ...parts };
    else before = after;
  }
  // Card GV51: on the handle's read snapshot where it has one, so no writer
  // is waited for (card GV6's finding on the lock's fallbacks).
  // Card GV7's review: a guard's deadline bounds the wait for the lock when
  // this falls back to it (`left`).
  read ??= consistently(
    db,
    () => {
      const k = readKey(db);
      return { key: k, ...readParts(db, policy, actor, scopes, c, k, clear) };
    },
    left,
  );
  const snapshot = snapshotOf(key, read.key, scopes, read.columns, read.granted, 0, undefined);
  if (trusted(read.key)) {
    c.shared += read.shared;
    for (const [scope, rows] of read.fresh)
      keepSlice(c, sliceKey(scope, clear), {
        epoch: read.key.epoch,
        ident: read.key.ident,
        rows: frozen(rows),
      });
    keep(c, snapshot);
  } else drop(c, key);
  return { reach: reachFrom(db, policy, actor, snapshot.seq, snapshot.items, clear), scopes };
}

/**
 * Card GV21: whether this handle holds a built snapshot for the actor under
 * the policy (and clearance), read from memory alone, no statement. A guard on
 * a backend that pays a round trip per statement then resolves its reach
 * under the log's lock (plane/read.ts), where the key it reads is the head's.
 */
export function holdsSnapshot(db: Db, policy: Policy, actor: Actor, clear?: ClearSql): boolean {
  const c = cacheOf(db);
  if (!c.on || projectionOverride(db)?.reach !== undefined) return false;
  const key =
    clear === undefined
      ? principalKey(policy, actor)
      : JSON.stringify([principalKey(policy, actor), clear.partitions]);
  const held = c.map.get(key);
  return held !== undefined && !held.shell;
}

/**
 * A snapshot refused under the read's lock (confirmUnderLock): thrown inside
 * the read's transaction, so nothing is appended, and caught by the read,
 * which runs again without the snapshot.
 */
export class StaleSnapshotError extends Error {
  constructor() {
    super("principal snapshot refused under the lock: its key is behind the log");
    this.name = "StaleSnapshotError";
  }
}

/**
 * Under the read's lock, before anything is decided: a reach served from a
 * snapshot is used only while its key still holds. An epoch ahead of the head
 * it was served at is an event after it, which the lock's second look reads;
 * an epoch behind the snapshot's, an epoch row missing or ahead of the head,
 * or a head behind the one it was served at is a log rewound: the snapshot
 * is dropped and StaleSnapshotError thrown (fail closed: rebuilt, never
 * served). A reach built for this read needs no check.
 */
export function confirmUnderLock(db: Db, resolved: Resolved): void {
  const served = resolved.served;
  if (served === undefined) return;
  const k = readKey(db);
  const holds =
    trusted(k) && k.head >= served.head && (sameEpoch(served.snapshot, k) || k.epoch > served.head);
  if (holds) return;
  const c = cacheOf(db);
  c.refused++;
  clear(c);
  throw new StaleSnapshotError();
}

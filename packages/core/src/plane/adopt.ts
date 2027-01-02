// Adoption (needed by card E8.2; decision D8 of the review fix pass): bringing
// what a store already holds under the plane. The read path takes its
// candidates from the projection (card E2.2), so a memory written into a
// store before the plane governed it, such as a Claude Code memory file, is
// invisible until the log has a write for it.
//
// adoptStoreItems lists the adapter's items in one scope and runs each one,
// as it stands, through the same write gate as Plane.write, as the given
// actor with source `import` (the caller passes the store's owner, never
// whoever happens to read). An allowed item is recorded at the store_ref it
// already has and its bytes are never rewritten; a denied one leaves its deny
// event, whose reason records the hash of the store's item. Every event's
// reason starts `adopted from store <name>: `. Every decision is one event
// with its reason and policy_id (AGENTS.md rule 3).
//
// The hash (card E2.16, ADR 0039 decision 4). Every adoption event's reason
// ends with a note naming the store item it judged (commit.ts `hashNote`),
// which is how a record denied before, with the same bytes, is left alone.
// Under the log's digest key (PlaneDeps.digest, crypto/digest-key.ts) the
// note is an HMAC-SHA256 under the current key, so a reader of a deny event
// cannot confirm a guess at the record it refused (a short secret, say) by
// hashing guesses; without one it is the plain sha256, as before. A note
// under an earlier key, or a plain one from before the key, still matches,
// so adding or rotating the key gates nothing again. A log that keeps a key
// is never adopted without it.
//
// What adoption records (card RV4, write.ts adoptedItem): it never raises
// trust and never widens grants. A record whose content and provenance are
// as the plane holds them for its id keeps the plane's provenance, so a
// record the plane wrote is no new version (its re-adoption as `import`
// ended here); any other record is the adopter's, of the least trusted kind
// among its claim, the plane's item of that id and `import`, so an agent's
// `model` item stays `model` (ADR 0021, D4). A grant is kept only when the
// plane's item of that id carries it; one the plane never recorded, in a
// record dropped into the store or edited there, is dropped and named in the
// reason (RV-ADP-4).
//
// Review fix pass of PR #58. A record that is the plane's item once its
// unrecorded grants are dropped gets one allow event naming each dropped
// grantee, once per store content (its hash note), so the strip is always
// recorded (I-4); a retired item's record is not re-gated for it. A record
// new to the plane whose content a retired item of the scope holds, or an
// item this adoption retires (the store no longer lists it), takes the least
// trusted of their kinds too, so agent content re-filed under a new id with
// its kind edited stays agent content, in this adoption or a later one (I-5,
// N-2). A search hit whose store record no longer holds the projected
// content is matched over the projected content (read.ts, N-1). A record the gate denies only for the source adoption
// gives it (a hand edit is `import` at most, and the twin profile's team
// scope refuses `import`), which would pass at the plane's kind for its id,
// leaves the plane's item standing: the deny is recorded and nothing is
// retracted (I-3). Two copies of one folder adopted in turn into one scope
// churn: each adoption re-keys the other copy's records and retires them,
// so two folders need two adapter names (docs/dogfood.md) (I-6).
//
// Trust floors (card E2.11, ADR 0040). Under trust.protect_trusted a hand
// edit of a more trusted item (a `user` item's record is adopted as `import`
// at most) is denied (engram/write/downgrade) and the plane keeps the
// version it approved, as for I-3: adoption never retracts an item more
// trusted than `import` because the store's edit of it was denied. The deny
// is recorded once per store content; the owner makes the edit through the
// plane, as user. Retracting what the store no longer lists is unchanged.
//
// A store that gives a record it kept a new id (a moved files folder does):
// a projected item of this store and scope at the ref the store now lists
// another id under, which the listing no longer holds, is retired
// (engram/adopt/retract) in the transaction that adopts the record now at
// its ref, so the ref is recordable (write.ts, Adoption.vacated). The record
// is refused instead (engram/adopt/rekeyed) when that item was retired by
// anything but a retraction and the record holds its content, so a retired
// item is not brought back under a new id; and a record holding content an
// offboarding erased from its scope and left in the store, or whose record
// the offboarding found nowhere at its ref (a folder moved before it ran),
// is refused under any id (engram/adopt/erased, events.ts
// erasedScopeContent, read once per adoption). Holding that content up to
// the merging form (case, width, invisible characters) is holding it, in
// the re-keyed refusal as in the erased one.
//
// Skipped, with no event: an item the projection holds as the store has it
// (status aside, since the gate may land it as a candidate, and the fields
// the store derives from its own bookkeeping aside, Adapter.derivedFields, so
// touching a file is no new version), unless adoption itself retired it; and
// an item whose last write was denied with the same hash, so a denied item is
// not re-gated on every read. The second is a standing refusal: what the store
// holds is not in the log, so each report names it, apart from the unchanged
// (`refused`, `refusals`; card GV54, item 20).
//
// Whether adoption itself retired an item is told by what last changed it,
// never by another's refused act under its id (card GV73): anyone may try to
// write or promote an id, and a deny of theirs must not keep a person's record
// out. A refused record is judged again after any write under its id, refused
// ones too, as the commit protocol's model has it (specs/commit.qnt).
//
// Refused, with one deny event (policy_id engram/adopt/erased) naming no
// content: the record an offboarding erased and left in a store that refuses
// the plane's delete, under that item's id, while it holds the erased content
// up to the merging form (case, width and invisible characters do not make it
// new; events.ts erasedStoreContent; ADR 0010, rechecks of PR #41). It is decided in the
// write queue, so an adoption queued behind an offboarding sees its erase
// events. Edited content, or another person's different file, adopts as any
// other record does.
//
// Across db handles (card E2.6, plane/commit.ts), each record's decision and
// its event are one transaction under the log's lock, in the write queue.
// The listing may be older than what the log holds: a record whose item the
// log changed after the listing began (any write, update, promote, retire or
// evict event, of any decision), or whose person scope an offboarding began
// erasing since, is left to the next adoption with no event, and so is the
// retraction of such an item. Into a person scope an offboarding is erasing
// nothing is adopted (engram/offboard/erasing), and a record under the id of
// an item an offboarding erased is refused (engram/adopt/erased) unless the
// erasure left that record in a store that refuses the plane's delete and
// it has changed since: anything else under that id is a store write that was
// in flight during the erasure, or a restored copy.
//
// Review fix pass of PR #50 (P50-2), as the verification of that pass left
// it (V-5, V-9, V-10). Such a record is also deleted from the store, once the
// deny event is committed, so a writer that threw or crashed between its
// store write and its commit, or whose repair failed, leaves no erased
// content behind for good. So is a record under an id an offboarding's sweep
// took out of the store (engram/offboard/swept). A record that appears in an
// offboarded person scope after its report, under an id the log never
// recorded, is the person's again and adopted as any other (V-5): the sweep
// at the end of the offboarding deleted what was left before the report. The
// deny says the plane deletes the record; when the delete fails, one
// store-failure deny says how, and later adoptions retry the delete quietly,
// recording only a different outcome: an error that changed, or the delete
// succeeding (V-9, V-10).
// A listed record left to the next adoption because the log changed it since
// the listing is counted under `deferred` (P50-7).
//
// Card E1.7. Each purge, a first one or a retry of one an earlier adoption
// decided, checks under the lock just before its delete that the record's
// item has not changed, nor an erasure of its scope begun, since the refusal
// (a retry: since the listing); otherwise the record is left to the next
// adoption and counted under `deferred`. A new write under a swept id is
// refused (write.ts planeRefusal), so nothing the plane commits loses its
// record to a purge. While the scope is being erased nothing is retracted
// (the erasure takes the item out), and a record refused only because its
// scope was being erased is gated again once that erasure has completed.
//
// Card ERASE-RES. The record an erasure left under the erased id itself,
// while it holds the erased content (a store that refused the delete, a
// record found nowhere at its ref because the store moved, a put-back whose
// delete failed), is deleted too, as above, when no projected item holds
// that id or its ref; under shred so is a sealed record there that does not
// open, its key shredded. Until this card adoption only refused it (E18-F7's
// rule), and its bytes stayed in the store. A store that refuses the delete
// for good gets one store-failure deny and a quiet retry per adoption, so a
// person who makes it deletable has it deleted at the next one. Refused and
// kept, as before: the erased content under another id (a moved folder's
// re-keyed file, a copy), and the record under the erased id once the plane
// holds that id again. Edited, it still adopts.
//
// Card CDEL (ADR 0059). Every purge deletes through the store's conditional
// delete (Adapter.deleteIf) when it has one: the record goes only while it is
// still the record the refusal judged, by its digest (recordDigest), so an
// edit the person makes after the listing, up to the store's own compare, is
// kept and judged by the next adoption, and an edit another handle adopts
// meanwhile stays in the store. A store whose compare and removal are not
// one step (capabilities.atomic_conditional_delete false, Mem0) keeps a
// window between them; a store with no conditional delete falls back to
// ERASE-RES's re-read before the delete, whose window is two store calls.
//
// Retracted, with one retire event (policy_id engram/adopt/retract): a
// projected item of this store and scope the store no longer lists, and a
// projected item whose store version the gate just denied, unless that deny
// was only for the source adoption gave it, or the denied record is the
// plane's item with unrecorded grants dropped (review fix pass of PR #58,
// I-3 and I-4): then the plane keeps the version it approved, which the
// store holds edited. Otherwise the plane never serves content the store no
// longer has. When the store reports the entry
// as unreadable (Adapter.diagnostics, such as a file whose frontmatter no
// longer parses), the reason says so and names the store's diagnostic: the
// store cannot serve that entry, and what the plane holds is a version the
// store has since changed into something unreadable. An item retired by
// anything else (an owner, eviction) is not brought back while the store has
// it unchanged.
//
// Card GV59d3 (ADR 0077, store-marks.ts). Over a store that says what changed
// in it, the adoption reads only that: a record the plane has left alone with
// no event, whose file has the stamp it had and whose id no event has named
// since, is counted `unchanged` without being read, and the items the store
// can have stopped holding are the only ones asked about at the end. What is
// read goes through the very steps below, in the store's order, so every
// event, its order, its reason and its rule are those of an adoption that
// listed the whole store. Any other store, and a log that remembers nothing
// of it, is listed whole, as before.
//
// Card GV72 (ADR 0079): a store holds what others wrote in it, so a record is
// judged for its text before anything else is made of it: an owner or a place
// in the store no database keeps as it is, or content nested too deep, is one
// deny event (engram/write/text), once per content as any refusal is, and the
// scope's other records are adopted. Before the card such an owner failed the
// transaction on Postgres, and with it every read of the scope, by anyone.
import { type Actor, InvalidCallError } from "../actor.ts";
import { isNotDeletable, recordDigest } from "../adapter.ts";
import { mergingContentHash } from "../content-hash.ts";
import { keepsDigestKey } from "../crypto/digest-key.ts";
import { parseEvent, parseItem, unopenedRecord } from "../crypto/sealed.ts";
import { logUnavailable } from "../db/unavailable.ts";
import { rowsBySeqSql } from "../db/values.ts";
import {
  appendEvent,
  erasedScopeContent,
  erasedStoreContent,
  eventsByItem,
  keptInStore,
} from "../events.ts";
import { byCode, itemById, itemsById, itemsByStoreRef, projectedInScope } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import { evaluateWrite, STORE_FAILURE_ID } from "../policy/evaluate.ts";
import { keptLabel } from "../policy/label.ts";
import { shields } from "../policy/trust.ts";
import { type MemoryEvent, type MemoryItem, MemoryItem as MemoryItemSchema } from "../schema.ts";
import { TEXT_ID } from "../text.ts";
import {
  ADOPT_ERASED_ID,
  ADOPTION_PREFIX,
  adoptionNotes,
  comparable,
  ERASING_ID,
  erasureBegunSince,
  erasureOpen,
  lastRemoval,
  logHead,
  memoMarks,
  removedAncestor,
  touchedSince,
} from "./commit.ts";
import { declaredLookup } from "./consent.ts";
import { inWriteQueue } from "./queue.ts";
import { storeDelete, storeDeleteIf, storeWrite } from "./store-change.ts";
import {
  breath,
  DEFAULT_CHECKUP,
  JUDGED_A_TURN,
  passOver,
  type Quiet,
  type Standing,
  type StoreCheckup,
  type StorePass,
  type StoreView,
  type WholeCheck,
} from "./store-marks.ts";
import { followed } from "./text-gate.ts";
import { adoptedItem, adoptWrite, refHolders, retiredContent } from "./write.ts";

type Kind = MemoryItem["provenance"]["kind"];

export { ADOPT_ERASED_ID };

/**
 * The policy_id of a refusal of a record the store re-keyed (card RV4): it
 * sits at the ref of an item retired by anything but adoption's own
 * retraction, and holds that item's content, so adopting it would bring a
 * retired item back under a new id.
 */
export const ADOPT_REKEYED_ID = "engram/adopt/rekeyed";

/** What the reason of a refusal whose record adoption deletes says (P50-2, V-10). */
export const PURGE_CLAUSE = "the plane deletes the record from the store";

/** The policy_id of a retire adoption appends when the store no longer has what the plane holds. */
export const ADOPT_RETRACT_ID = "engram/adopt/retract";

/** A record of the store that is not in the log, and the decision that keeps it out. */
export interface RefusedRecord {
  item_id: string;
  /** What in the store holds it: its file, where the store is one of files. */
  key: string;
  reason: string;
  policy_id: string;
}

export interface AdoptReport {
  /** Items the adapter lists in the scope. */
  listed: number;
  allowed: number;
  denied: number;
  /** Listed items with no new event: held by the projection as the store has them. */
  unchanged: number;
  /**
   * Listed items with no new event that are not in the log as the store has
   * them: the gate, or an erasure, refused these very bytes when it last
   * judged them, and judges them again once they change (card GV54, item 20).
   */
  refused: number;
  /** How many of `refused` each rule refused. */
  refused_by_rule: Record<string, number>;
  /**
   * Listed items left to the next adoption, with no event, because the log
   * changed them, or began erasing their scope, after the store was listed.
   */
  deferred: number;
  /** Projected items retired because the store no longer has them as the plane held them. */
  retired: number;
  denials: RefusedRecord[];
  /** The first REFUSALS_TOLD of `refused`, in id order, each by the event that refused it; none when `untold`. */
  refusals: RefusedRecord[];
  /** How many of `refused` are not among `refusals`. */
  refusals_more: number;
  retirements: { item_id: string; reason: string }[];
  /**
   * The events the budget checks of adopted writes appended (ADR 0025):
   * evictions, or a manual rule's ask (review finding P4-10).
   */
  evictions: MemoryEvent[];
}

/** How many standing refusals a report names: each is told at every read, so a folder of them must not fill one. */
export const REFUSALS_TOLD = 50;

/** What an adoption is told besides its scope (card GV59d3); each absent, it runs as it always did. */
export interface AdoptOptions {
  /** Which files are read whatever their stamps say; default DEFAULT_CHECKUP. Without marks every file is read. */
  check?: StoreCheckup;
  /** Told that every file is about to be read, before the first is (store-marks.ts). */
  onWhole?: (whole: WholeCheck) => void;
  /** Nobody waits for this adoption: right after an erasure it keeps what it learns in memory (store-marks.ts). */
  idle?: boolean;
  /** Nobody is shown the report: its standing refusals are counted, and not read from the log. */
  untold?: boolean;
  /** Told the store as this adoption found it, for the read it runs before (ReadQuery.store). */
  onView?: (view: StoreView) => void;
}

export async function adoptStoreItems(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  at: string,
  options: AdoptOptions = {},
): Promise<AdoptReport> {
  const { db, adapter, newId } = deps;
  // A log that keeps a digest key is adopted under it, never without: an
  // adopter with no key would miss every keyed note and gate each denied
  // record again (card E2.16 review, E2.16-2).
  if (deps.digest === undefined && keepsDigestKey(db))
    throw new InvalidCallError(
      "adoptStoreItems: the log keeps a digest key (card E2.16); open it with keepDigestKey or readDigestKeyring and pass it as PlaneDeps.digest",
    );
  const adopter: Actor = { ...actor, source: "import" };
  const prefix = `${ADOPTION_PREFIX}${adapter.name}: `;
  // The log's head before the store is listed: a change the log records
  // after it may postdate what the listing shows (card E2.6).
  const head = logHead(db);
  const pass =
    adapter.survey === undefined
      ? undefined
      : await passOver(deps, head, {
          adopting: { scope, adopter: adopter.id },
          at,
          check: options.check ?? DEFAULT_CHECKUP,
          ...(options.onWhole === undefined ? {} : { onWhole: options.onWhole }),
          ...(options.idle === true ? { idle: true } : {}),
        });
  const listed = pass?.items ?? (await adapter.list(scope));
  /** The store's conditional delete (card CDEL), when it has one; else the purge re-reads. */
  const conditional = storeDeleteIf(deps);
  /** The listing is older than a change the log holds for this item or its scope: leave it to the next. */
  const stale = (itemId: string, itemScope: string, since = head) =>
    touchedSince(db, itemId, since) || erasureBegunSince(db, itemScope, since);
  /**
   * Deletes the record whose purge `policy` decided, and records what
   * happened unless it repeats `previous`, the last event about these bytes:
   * a failure as one store-failure deny naming how (V-10), a success after a
   * failure as one more event saying so. A first success adds nothing: the
   * refusal already said the plane deletes the record.
   *
   * Just before the delete, under the log's lock, the decision is checked
   * again (card E1.7, findings E1.5-8 and E18-F4): if the record's item
   * changed, or an offboarding began erasing its scope, after `since` (the
   * refusal's seq, or the listing's head for a purge an earlier adoption
   * decided), nothing is deleted and `changed` is returned: the record is left
   * to the next adoption, as a listing older than a change is.
   */
  /**
   * Review finding CDEL-11: the store answered "changed", yet holds what the
   * refusal judged as the plane judges it (the same note: status and the
   * fields the store derives aside). Either only those changed, which the
   * next adoption purges, or the store gives the record differently to
   * `list` and to `read`, so its conditional delete never matches and the
   * record would stay with no event. One store-failure deny says so, once
   * per record, as a failed delete's does; later adoptions try again.
   */
  const unmatched = async (
    item: MemoryItem,
    record: MemoryItem,
    policy: string,
    note: string,
    previous: MemoryEvent | null | undefined,
  ) => {
    let fresh: MemoryItem | undefined;
    try {
      fresh = await adapter.read(item.store_ref as NonNullable<MemoryItem["store_ref"]>);
    } catch {
      return;
    }
    if (
      fresh === undefined ||
      recordDigest(fresh) === recordDigest(record) ||
      adoptionNotes(followed(fresh), adapter.derivedFields?.(fresh) ?? [], deps.digest).record !==
        note
    )
      return;
    const reason = `${prefix}the store's conditional delete found the record refused under ${policy} changed, though it holds what was refused but for its status or a field the store derives; a store that lists and reads a record differently never matches, so the record stays refused, and later adoptions try again${note}`;
    if (reason === previous?.reason) return;
    await inWriteQueue(db, () =>
      appendEvent(db, {
        id: newId(),
        ts: at,
        op: "write",
        item_id: item.id,
        actor: adopter.id,
        scope_from: null,
        scope_to: item.scope,
        decision: "deny",
        reason,
        policy_id: STORE_FAILURE_ID,
        schema_version: 1,
      }),
    );
  };
  // `item` is the record as adoption compares it (followed); the store's own
  // compare takes the digest of the record itself.
  const purgeOutcome = async (
    item: MemoryItem,
    record: MemoryItem,
    policy: string,
    note: string,
    previous: MemoryEvent | null | undefined,
    since: number,
  ): Promise<"changed" | "deleted" | "kept"> => {
    const ref = item.store_ref as NonNullable<MemoryItem["store_ref"]>;
    let checked = -1;
    let changed: boolean;
    if (conditional) {
      // Card CDEL (ADR 0059): the store deletes the record only while it is
      // still the one the refusal judged, `item` as listed, in one step where
      // it can (capabilities.atomic_conditional_delete). So nothing is read
      // again here: the check under the lock covers the log (the item
      // changed, an erasure of its scope begun, the plane holding the id or
      // the ref again), and the conditional delete covers the store.
      changed = await inWriteQueue(db, () =>
        db.transaction(() => {
          checked = logHead(db);
          return (
            stale(item.id, item.scope, since) ||
            erasedRefusal(deps, item, scopeErased)?.purge !== true
          );
        }),
      );
    } else {
      // Card ERASE-RES (review finding ERASE-RES-1), for a store with no
      // conditional delete: the record as the store holds it now, read just
      // before the delete. It is deleted only while it is still the bytes the
      // refusal judged and still owed (erasedRefusal, purge): an edit the
      // person made since the listing, or the plane holding the id or the ref
      // again, leaves it to the next adoption, which adopts an edited record.
      // A record already gone is deleted as before (a no-op), so a retry
      // still records its outcome. An edit made between this read and the
      // delete is deleted with no event: the window card CDEL names.
      let fresh: MemoryItem | undefined;
      try {
        fresh = await adapter.read(ref);
      } catch {
        return "changed";
      }
      const owed = (now: MemoryItem) =>
        adoptionNotes(now, adapter.derivedFields?.(now) ?? [], deps.digest).record === note &&
        erasedRefusal(deps, now, scopeErased)?.purge === true;
      changed = await inWriteQueue(db, () =>
        db.transaction(() => {
          checked = logHead(db);
          return (
            stale(item.id, item.scope, since) || (fresh !== undefined && !owed(followed(fresh)))
          );
        }),
      );
    }
    if (changed) return "changed";
    let outcome: { reason: string; policy_id: string } | null = null;
    let deleted = false;
    try {
      if (conditional) {
        // "changed": the person edited the record since the listing, or
        // another handle wrote it; the next adoption judges what is there.
        // "absent": already gone, as a delete of a gone record is a no-op.
        if ((await conditional(ref, recordDigest(record))) === "changed") {
          await unmatched(item, record, policy, note, previous);
          return "changed";
        }
      } else await storeDelete(deps, ref);
      deleted = true;
      if (previous?.policy_id === STORE_FAILURE_ID)
        outcome = {
          reason: `${prefix}the record refused under ${policy} was deleted from the store on a later try${note}`,
          policy_id: policy,
        };
    } catch (e) {
      // The log's own failure is not the store's (db/unavailable.ts).
      if (logUnavailable(e)) throw e;
      const err = e instanceof Error ? e.message : String(e);
      outcome = {
        reason: isNotDeletable(e)
          ? `${prefix}the record refused under ${policy} stays in the store, which refuses the delete for good (${err}); it stays refused${note}`
          : `${prefix}the record refused under ${policy} could not be deleted from the store (${err}); later adoptions try again${note}`,
        policy_id: STORE_FAILURE_ID,
      };
    }
    // Another handle may have adopted a record at this ref between the check
    // and the delete. With no conditional delete that record is deleted; with
    // one, only a record that came back to the refused bytes after such an
    // adoption is. Either way, if the log now holds a change to the item
    // since the check, the projected version is written back, as a stale
    // writer's settle puts the plane's item back (plane/commit.ts), and the
    // purge counts as left to the next adoption.
    if (deleted) {
      const back = await inWriteQueue(db, () =>
        db.transaction(() => {
          if (!touchedSince(db, item.id, checked)) return undefined;
          const held = itemById(db, item.id);
          return held &&
            held.status !== "retired" &&
            held.store_ref?.adapter === ref.adapter &&
            held.store_ref.key === ref.key
            ? held
            : undefined;
        }),
      );
      if (back) {
        try {
          await storeWrite(deps, back);
        } catch (e) {
          if (logUnavailable(e)) throw e;
          const err = e instanceof Error ? e.message : String(e);
          const putBack = back;
          await inWriteQueue(db, () =>
            appendEvent(db, {
              id: newId(),
              ts: at,
              op: "write",
              item_id: putBack.id,
              actor: adopter.id,
              scope_from: null,
              scope_to: putBack.scope,
              decision: "deny",
              reason: `${prefix}the purge of the record refused under ${policy} met a version another handle adopted meanwhile, and writing that version back failed (${err}); the store no longer holds it`,
              policy_id: STORE_FAILURE_ID,
              schema_version: 1,
            }),
          );
        }
        return "changed";
      }
    }
    const ended = deleted ? "deleted" : "kept";
    if (!outcome || outcome.reason === previous?.reason) return ended;
    const recorded = outcome;
    await inWriteQueue(db, () =>
      appendEvent(db, {
        id: newId(),
        ts: at,
        op: "write",
        item_id: item.id,
        actor: adopter.id,
        scope_from: null,
        scope_to: item.scope,
        decision: "deny",
        reason: recorded.reason,
        policy_id: recorded.policy_id,
        schema_version: 1,
      }),
    );
    return ended;
  };
  const report: AdoptReport = {
    listed: listed.length + (pass?.rest ?? 0),
    allowed: 0,
    denied: 0,
    unchanged: (pass?.rest ?? 0) - (pass?.refused.length ?? 0),
    refused: 0,
    refused_by_rule: {},
    deferred: 0,
    retired: 0,
    denials: [],
    refusals: [],
    refusals_more: 0,
    retirements: [],
    evictions: [],
  };
  /** Counts a listed record that an earlier refusal keeps out of the log. */
  const standing: StorePass["refused"][number][] = [...(pass?.refused ?? [])];
  const stands = (record: MemoryItem, by: MemoryEvent) =>
    void standing.push({ id: record.id, key: keyOf(record), seq: by.seq, rule: by.policy_id });
  const keyOf = (record: MemoryItem): string =>
    pass?.keyOf(record) ?? (record.store_ref as NonNullable<MemoryItem["store_ref"]>).key;
  /** Appends one retraction; called only from inside a write queue task. */
  const retire = (item: MemoryItem, why: string) => {
    const reason = `${prefix}${why}`;
    appendEvent(db, {
      id: newId(),
      ts: at,
      op: "retire",
      item_id: item.id,
      actor: adopter.id,
      scope_from: null,
      scope_to: item.scope,
      decision: "allow",
      reason,
      policy_id: ADOPT_RETRACT_ID,
      schema_version: 1,
    });
    report.retired++;
    report.retirements.push({ item_id: item.id, reason });
  };
  const present: ReadonlySet<string> = pass?.present() ?? new Set(listed.map((i) => i.id));
  /** The scope's projected items the store may have stopped listing, by id: every one, or those the marks leave (card GV59d3). */
  const mayBeGone = (): MemoryItem[] =>
    pass?.gone === undefined
      ? projectedInScope(db, scope)
      : [...itemsById(db, pass.gone).values()]
          .filter((i) => i.scope === scope)
          .sort((a, b) => byCode(a.id, b.id));
  /** A projected item of this store and scope that the listing does not hold: the store vacated it. */
  const vacated = (held: MemoryItem) =>
    held.scope === scope && held.store_ref?.adapter === adapter.name && !present.has(held.id);
  // The erased content of this scope, read once per adoption (I-7).
  const scopeErased: ScopeErased = { scope, read: erasedScopeContent(db, scope) };
  // The kinds of what the scope no longer holds, by content: every retired
  // item of the scope, and every item this adoption retires because the
  // store no longer lists it. A record of the same content new to the plane
  // takes the least trusted of their kinds, whether its original went in
  // this adoption or an earlier one (review fix passes of PR #58, I-5, N-2).
  const goneKinds = new Map<string, Kind[]>();
  // The scope's items by the scope index (card GV49), not the whole projection.
  // Over marks only a record new to the plane asks, and only what is retired
  // or may be gone answers (card GV59d3).
  for (const held of pass?.gone === undefined
    ? projectedInScope(db, scope)
    : newToPlane(db, listed)
      ? [...retiredInScope(db, scope), ...mayBeGone().filter((i) => i.status !== "retired")]
      : []) {
    if (held.scope !== scope || (held.status !== "retired" && !vacated(held))) continue;
    const hash = mergingContentHash(held.content);
    goneKinds.set(hash, [...(goneKinds.get(hash) ?? []), held.provenance.kind]);
  }
  const sameContent = (record: MemoryItem) =>
    goneKinds.get(mergingContentHash(record.content)) ?? [];

  for (const [n, record] of listed.entries()) {
    // A long store is judged in turns, so a server answers meanwhile (card GV59d3).
    if (pass !== undefined && n % JUDGED_A_TURN === JUDGED_A_TURN - 1) await breath();
    if (!record.store_ref) {
      throw new Error(`adopt: ${adapter.name} listed item ${record.id} without a store_ref`);
    }
    // Card GV72: content nested deeper than the plane's own hashes follow is
    // compared, hashed and told apart by its text alone; the gate below
    // refuses the record itself, and the others of the scope are adopted.
    const item = followed(record);
    const known = itemById(db, item.id);
    const history = eventsByItem(db, item.id);
    // Card GV62: a record that lost its label is the item as the plane holds it.
    const kept = known === undefined ? item : keptLabel(known, item);
    const [asAdopted] = adoptedItem(adopter, kept, known, sameContent(item));
    const derived = adapter.derivedFields?.(item) ?? [];
    const notes = adoptionNotes(item, derived, deps.digest);
    const note = notes.record;
    // The store's record is what the plane holds once its unrecorded grants
    // are dropped: nothing to adopt, but the strip is recorded once per
    // store content (I-4), and a deny of it leaves the plane's item.
    let stripOnly = false;
    if (known && comparable(known, derived) === comparable(asAdopted, derived)) {
      if (known.status !== "retired" || !retracted(history)) {
        const stripped = asAdopted.grants.length < item.grants.length;
        if (
          !stripped ||
          known.status === "retired" ||
          history.some((e) => notes.matches(e.reason))
        ) {
          report.unchanged++;
          continue;
        }
        stripOnly = true;
      }
    }
    const lastWrite = history.findLast((e) => e.op === "write");
    const purgeable = erasedRefusal(deps, item, scopeErased)?.purge === true;
    // The purge of these bytes was decided already: retry the delete, and
    // record only a new outcome (V-9).
    const decided =
      purgeable &&
      lastWrite?.decision === "deny" &&
      notes.matches(lastWrite.reason) &&
      (lastWrite.policy_id === ADOPT_ERASED_ID || lastWrite.policy_id === STORE_FAILURE_ID) &&
      history.some(
        (e) =>
          e.policy_id === ADOPT_ERASED_ID &&
          notes.matches(e.reason) &&
          e.reason.includes(PURGE_CLAUSE),
      );
    if (decided) {
      // Checked against the listing first: a change the log holds since it
      // leaves the record to the next adoption (E18-F4).
      const ended = await purgeOutcome(item, record, ADOPT_ERASED_ID, note, lastWrite, head);
      if (ended === "changed") report.deferred++;
      else if (ended === "deleted") report.unchanged++;
      else stands(record, lastWrite);
      continue;
    }
    // A record to delete is gated again even when an earlier refusal of the
    // same bytes stands (an erasing refusal, say). So is a record refused
    // only because its scope was being erased, once that erasure has
    // completed: the refusal was for the time being (card E1.7, E18-F2).
    const sameDenied =
      lastWrite?.decision === "deny" &&
      notes.matches(lastWrite.reason) &&
      !(lastWrite.policy_id === ERASING_ID && !erasureOpen(db, scope));
    if (sameDenied && !purgeable) {
      stands(record, lastWrite);
      continue;
    }

    let purge = false;
    const adopted = await adoptWrite(deps, adopter, record, at, {
      ref: record.store_ref,
      prefix,
      suffix: note,
      listed: head,
      refuse: (judged) => {
        const candidate = item === record ? judged : item;
        const refusal =
          erasedRefusal(deps, candidate, scopeErased) ?? rekeyedRefusal(deps, candidate, vacated);
        purge = refusal?.purge === true;
        return refusal;
      },
      vacated,
      sameContent,
      retract: (held, by) =>
        retire(
          held,
          `store ${adapter.name} now lists item ${by.id} at the ref of item ${held.id} (${held.store_ref?.key}) and no longer lists item ${held.id}: the store gave its record a new id (a moved folder does); the plane retires its projected version`,
        ),
    });
    if (adopted === null) {
      report.deferred++;
      continue;
    }
    pass?.acted(item.id);
    const { event, retention } = adopted;
    report.evictions.push(...retention);
    if (event.decision === "allow") {
      report.allowed++;
      continue;
    }
    report.denied++;
    report.denials.push({ ...refusalOf(event, keyOf(record)), item_id: item.id });
    if (purge) {
      // The refusal is committed; now the record goes, unless its item
      // changed since the refusal.
      if ((await purgeOutcome(item, record, event.policy_id, note, null, event.seq)) === "changed")
        report.deferred++;
      continue;
    }
    // In the write queue, like every change to items; the projection is
    // read again there, so a write that landed meanwhile is respected.
    await inWriteQueue(db, () =>
      db.transaction(() => {
        const held = itemById(db, item.id);
        // Changed since this adoption's own deny, by another handle: leave it.
        if (!held || held.status === "retired" || stale(held.id, held.scope, event.seq)) return;
        // Nothing in a person scope an offboarding is erasing changes until
        // it completes, a retraction included: the erasure takes the item
        // out (card E1.7, E18-F1).
        if (erasureOpen(db, held.scope)) return;
        // The store's version, once its unrecorded grants are dropped, is
        // the plane's own (I-4); or it is denied only for the source
        // adoption gives it, which the plane's item does not have (I-3). The
        // deny is recorded and the plane keeps the version it approved.
        if (stripOnly) return;
        if (
          event.policy_id !== TEXT_ID &&
          deniedOnlyForSource(deps, adopter, item, held, at, sameContent)
        )
          return;
        // Under trust.protect_trusted an import-sourced adopter never
        // retires a more trusted item because the store's edit of it was
        // denied: the plane keeps the version it approved (card E2.11).
        if (shields(deps.policy, adopter, "import", held)) return;
        retire(
          held,
          `the store's version of item ${held.id} was denied (${event.policy_id}); the plane retires the version it held, which the store no longer has`,
        );
      }),
    );
  }

  const unreadable = new Map(
    (pass?.diagnostics ?? adapter.diagnostics?.() ?? []).map((d) => [d.key, d.reason]),
  );
  await inWriteQueue(db, () =>
    db.transaction(() => {
      for (const held of mayBeGone()) {
        if (held.scope !== scope || held.status === "retired" || present.has(held.id)) continue;
        if (held.store_ref?.adapter !== adapter.name) continue;
        // Written or changed since the listing, which may predate it.
        if (stale(held.id, held.scope)) continue;
        // Being erased: the erasure takes it out, and until it completes
        // nothing in the scope changes (card E1.7, E18-F1).
        if (erasureOpen(db, held.scope)) continue;
        const diagnostic = unreadable.get(held.store_ref.key);
        retire(
          held,
          diagnostic === undefined
            ? `item ${held.id} is no longer in store ${adapter.name} scope ${scope}; the plane retires its projected version`
            : `store ${adapter.name} can no longer read item ${held.id} (${held.store_ref.key}): ${diagnostic}; the plane retires its projected version, which the store no longer holds in a readable form`,
        );
      }
    }),
  );
  if (pass !== undefined) {
    options.onView?.(pass.view());
    await remember(deps, pass, adopter, scope, scopeErased);
  }
  standing.sort((a, b) => byCode(a.id, b.id) || byCode(a.key, b.key));
  const rules = new Map<string, number>();
  for (const { rule } of standing) rules.set(rule, (rules.get(rule) ?? 0) + 1);
  report.refused = standing.length;
  report.refused_by_rule = Object.fromEntries([...rules].sort(([a], [b]) => byCode(a, b)));
  if (options.untold !== true) report.refusals = refusalsAt(db, standing.slice(0, REFUSALS_TOLD));
  report.refusals_more = standing.length - report.refusals.length;
  return report;
}

const refusalOf = (e: MemoryEvent, key: string): RefusedRecord => ({
  item_id: e.item_id as string,
  key,
  reason: e.reason,
  policy_id: e.policy_id,
});

/** Standing refusals by their events, read at once: a mark tells each by its place in the log alone. */
function refusalsAt(db: PlaneDeps["db"], refused: StorePass["refused"]): RefusedRecord[] {
  if (refused.length === 0) return [];
  const rows = db
    .prepare(rowsBySeqSql(db, "events", ["body"]))
    .all(JSON.stringify([...new Set(refused.map((r) => r.seq))]));
  const events = new Map(rows.map((r) => parseEvent(db, r.body)).map((e) => [e.seq, e]));
  return refused.map((r) => refusalOf(events.get(r.seq) as MemoryEvent, r.key));
}

/** Whether adoption itself retired the item, and nothing allowed changed it since. */
const retracted = (history: readonly MemoryEvent[]): boolean =>
  history.findLast((e) => e.decision === "allow" && RETIRING_OPS.has(e.op))?.policy_id ===
  ADOPT_RETRACT_ID;

/**
 * Reads a store whole and keeps its marks, and does nothing else: no record is
 * adopted, no event is appended (card GV59d3). For the reclaim of an erasure,
 * which compacts the log's file after it (store-marks.ts, after an erasure).
 * Whatever an adoption would act on is left for the next one to find: a record
 * it would judge is remembered as one to read, and when the store no longer
 * holds a memory the log says it does, nothing is kept. Returns whether marks were.
 */
export async function rememberStore(
  deps: PlaneDeps,
  owner: Actor,
  scope: string,
  at: string,
): Promise<boolean> {
  const { db, adapter } = deps;
  if (adapter.survey === undefined) return false;
  const adopter: Actor = { ...owner, source: "import" };
  const pass = await passOver(deps, logHead(db), {
    adopting: { scope, adopter: adopter.id },
    at,
    check: { kind: "whole" },
  });
  if (pass === undefined) return false;
  const present = pass.present();
  const gone = projectedInScope(db, scope).some(
    (i) => i.status !== "retired" && i.store_ref?.adapter === adapter.name && !present.has(i.id),
  );
  if (gone) return false;
  await remember(deps, pass, adopter, scope, { scope, read: erasedScopeContent(db, scope) });
  return true;
}

/** Keeps what a pass learned, judged on the log as this adoption left it; nothing while the scope is being erased. */
function remember(
  deps: PlaneDeps,
  pass: StorePass,
  adopter: Actor,
  scope: string,
  scopeErased: ScopeErased,
): Promise<void> {
  return pass.finish(
    (record, standing) => leftAlone(deps, adopter, record, standing, scopeErased),
    !erasureOpen(deps.db, scope),
  );
}

/** Whether any of `records` is of an id the plane holds no item of: only then does what the scope lost matter (adoptedItem). */
function newToPlane(db: PlaneDeps["db"], records: readonly MemoryItem[]): boolean {
  if (records.length === 0) return false;
  const held = itemsById(
    db,
    records.map((r) => r.id),
  );
  return records.some((r) => !held.has(r.id));
}

/** The scope's retired items, whole, in id order: a seek of the scope index. */
function retiredInScope(db: PlaneDeps["db"], scope: string): MemoryItem[] {
  return db
    .prepare("SELECT body FROM items WHERE scope = ? AND status = 'retired' ORDER BY id")
    .all(scope)
    .map((r) => parseItem(db, r.body));
}

/**
 * Whether the next adoption would leave this record alone with no event while
 * no event names its id and its bytes stay (card GV59d3): the loop's
 * `unchanged`, told only in the cases below, which rest on the item, its own
 * events and the record alone. Any other case answers false, and the record
 * is read and judged again next time.
 *
 * - It is the plane's item as adoption would record it, with no grant to
 *   strip, or with the strip recorded for these bytes; when that item is
 *   retired, by something other than adoption's own retraction. One adoption
 *   retired is gated again when the store has it back, so a refusal then is
 *   told as any other's.
 * - Its last write was refused by the gate for these same bytes, and no
 *   erasure has a word to say about it: a refusal for an erased record is
 *   retried, and one for a scope being erased ends with the erasure, so
 *   neither is remembered. An erasure to come drops every mark. Told by the
 *   refusal's seq, so that it is reported while it stands.
 */
function leftAlone(
  deps: PlaneDeps,
  adopter: Actor,
  stored: MemoryItem,
  { item: known }: Standing,
  scopeErased: ScopeErased,
): Quiet {
  // As the loop above compares and hashes it (card GV72).
  const record = followed(stored);
  const derived = deps.adapter.derivedFields?.(record) ?? [];
  const history = () => eventsByItem(deps.db, record.id);
  if (known !== undefined) {
    const [asAdopted] = adoptedItem(adopter, keptLabel(known, record), known);
    if (
      comparable(known, derived) === comparable(asAdopted, derived) &&
      (known.status !== "retired" || !retracted(history()))
    ) {
      if (known.status === "retired") return true;
      if (asAdopted.grants.length === record.grants.length) return true;
      const notes = adoptionNotes(record, derived, deps.digest);
      return history().some((e) => notes.matches(e.reason));
    }
  }
  const lastWrite = history().findLast((e) => e.op === "write");
  return lastWrite?.decision === "deny" &&
    lastWrite.policy_id !== ERASING_ID &&
    lastWrite.policy_id !== ADOPT_ERASED_ID &&
    lastWrite.policy_id !== STORE_FAILURE_ID &&
    adoptionNotes(record, derived, deps.digest).matches(lastWrite.reason) &&
    erasedRefusal(deps, record, scopeErased) === null
    ? { refused: { seq: lastWrite.seq, rule: lastWrite.policy_id } }
    : false;
}

/**
 * Why adoption refuses a record the store re-keyed, or null (card RV4). The
 * record sits at the ref of a projected item the store no longer lists
 * (`vacated`), which was retired by anything but adoption's own retraction
 * (an owner, a ttl, an eviction), and it holds that item's content: it is
 * that retired item under a new id, so it is not brought back while it
 * holds that content, as the retired item itself is not (adopt.ts header).
 * Edited, it adopts as any other record.
 */
function rekeyedRefusal(
  deps: PlaneDeps,
  candidate: MemoryItem,
  vacated: (held: MemoryItem) => boolean,
): { reason: string; policy_id: string; purge?: boolean } | null {
  if (!candidate.store_ref || itemById(deps.db, candidate.id)) return null;
  for (const held of refHolders(deps, candidate, candidate.store_ref)) {
    if (held.status !== "retired" || !vacated(held)) continue;
    // Compared as the erased refusal compares: case, width and invisible
    // characters do not make content new (I-9).
    if (mergingContentHash(held.content) !== mergingContentHash(candidate.content)) continue;
    const last = eventsByItem(deps.db, held.id)
      .filter((e) => e.decision === "allow" && RETIRING_OPS.has(e.op))
      .at(-1);
    if (last?.policy_id === ADOPT_RETRACT_ID) continue;
    return {
      reason: `the store lists item ${candidate.id} at the ref of item ${held.id}, which it no longer lists and which was retired (${last?.policy_id ?? "written retired"}); the record holds that item's content under a new id, so it is not brought back until it changes`,
      policy_id: ADOPT_REKEYED_ID,
    };
  }
  return null;
}

/** One adoption's scope and its reader of that scope's erased content (events.ts erasedScopeContent). */
interface ScopeErased {
  scope: string;
  read: () => ReadonlySet<string>;
}

/**
 * Whether the gate denies the store's record of `held` only for the source
 * adoption gives it (review fix pass of PR #58, I-3): the gate's check is
 * the source rule or source isolation, and the same record at the kind the
 * plane holds `held` at would pass. A record edited by hand is `import` at
 * most, and a scope whose rule refuses `import` (the twin profile's team
 * scope) would otherwise retire the item the plane approved there, over a
 * kind adoption set. The deny stands; the plane keeps its item.
 */
function deniedOnlyForSource(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  held: MemoryItem,
  at: string,
  sameContent: (item: MemoryItem) => readonly MemoryItem["provenance"]["kind"][],
): boolean {
  const parsed = MemoryItemSchema.safeParse(input);
  if (!parsed.success) return false;
  const [item] = adoptedItem(actor, parsed.data, held, sameContent(parsed.data));
  const retired = retiredContent(deps.db, item.scope);
  // Judged as the adoption's own decision was, the opt-outs the person
  // declared included (card TW40), so a consent refusal is never taken for
  // a refusal of the source alone.
  const options = { declared: declaredLookup(deps.db, memoMarks(deps.db)).lookup };
  const asAdopted = evaluateWrite(deps.policy, actor, item, held, retired, at, options);
  if (asAdopted.decision === "allow") return false;
  if (asAdopted.check !== "source-not-allowed" && asAdopted.check !== "source-isolation")
    return false;
  const kind = held.provenance.kind;
  if (kind === item.provenance.kind) return false;
  const asHeld = { ...item, provenance: { ...item.provenance, kind } } as MemoryItem;
  return (
    evaluateWrite(deps.policy, { ...actor, source: kind }, asHeld, held, retired, at, options)
      .decision === "allow"
  );
}

/** The allowed events that change or retire an item (the projection's own ops). */
const RETIRING_OPS = new Set(["write", "update", "promote", "retire", "evict"]);

/**
 * Why adoption refuses the store's record of `candidate`, or null: it holds
 * an erased item's id and the projection does not hold that id. When the
 * erasure left the record in a store that refuses the plane's delete, the
 * record is refused while it holds the erased content (the merging hashes the
 * erase event names; rechecks of PR #41), and adopted once it changes. When
 * the erasure deleted the record, or there was none, a record under that id
 * can only be a store write that was in flight when the person was erased,
 * or a restored copy, so it is refused whatever it holds (card E2.6): an
 * erased id is never adopted again. Neither reason names content.
 */
function erasedRefusal(
  deps: PlaneDeps,
  candidate: MemoryItem,
  scopeErased: ScopeErased,
): { reason: string; policy_id: string; purge?: boolean } | null {
  const { db } = deps;
  // The record an erasure left under the erased id itself (found nowhere at
  // its ref, refused by the store, or written back by a put-back whose delete
  // failed), while it holds the erased content: refused, and deleted when no
  // projected item holds that id or its ref (card ERASE-RES). Under shred a
  // sealed record there that does not open is that record too: its key went
  // with the erasure (ADR 0051, decision 8).
  const left = erasedStoreContent(db, candidate.id);
  const owed =
    !itemById(db, candidate.id) &&
    !(candidate.store_ref && itemsByStoreRef(db, candidate.store_ref).length > 0);
  if (
    left.has(mergingContentHash(candidate.content)) ||
    (owed && left.size > 0 && unopenedRecord(db, candidate))
  )
    return {
      reason: `the store's record of item ${candidate.id} holds content erased at an offboarding and left in the store; it is not adopted again until it changes${owed ? `, and ${PURGE_CLAUSE}` : ""}`,
      policy_id: ADOPT_ERASED_ID,
      ...(owed ? { purge: true } : {}),
    };
  if (itemById(db, candidate.id)) return null;
  // The same content under an id the plane never held, in a scope an
  // offboarding erased it from and left it in the store: a store that gave
  // the record it kept a new id, such as a moved folder (card RV4).
  // The listing is of one scope; a candidate elsewhere (none, from a
  // conforming store) is checked against its own scope's erasures.
  const erasedHere = candidate.scope === scopeErased.scope ? scopeErased.read() : null;
  if (
    (erasedHere ?? erasedScopeContent(db, candidate.scope)()).has(
      mergingContentHash(candidate.content),
    )
  )
    return {
      reason: `the store's record of item ${candidate.id} holds content erased from ${candidate.scope} at an offboarding and left in the store under another id; it is not adopted again until it changes`,
      policy_id: ADOPT_ERASED_ID,
    };
  const own = lastRemoval(db, candidate.id);
  // A record whose lineage names an erased or swept id carries content traced
  // to it, whatever scope it lies in (verification pass 3 of PR #50, V3-1).
  const ancestor = own ? null : removedAncestor(db, candidate);
  const gone = own ?? (ancestor ? lastRemoval(db, ancestor) : null);
  if (!gone || (own && keptInStore(gone))) return null;
  // A record whose ref a projected item holds (a version shared out of the
  // person scope, review of PR #33) is refused, never deleted: deleting it
  // would delete that item's bytes.
  if (candidate.store_ref && itemsByStoreRef(db, candidate.store_ref).length > 0)
    return {
      reason: `the store holds a record under the id of item ${candidate.id}, which an offboarding took out of its person scope (${gone.policy_id}); an item outside that scope holds the same record, so it is refused and kept`,
      policy_id: ADOPT_ERASED_ID,
    };
  return {
    reason: ancestor
      ? `the store holds a record, item ${candidate.id}, whose lineage names item ${ancestor}, which an offboarding took out of the store (${gone.policy_id}); content traced to it is never adopted, and ${PURGE_CLAUSE}`
      : `the store holds a record under the id of item ${candidate.id}, which an offboarding took out of the store (${gone.policy_id}); that id is never adopted again, and ${PURGE_CLAUSE}`,
    policy_id: ADOPT_ERASED_ID,
    purge: true,
  };
}

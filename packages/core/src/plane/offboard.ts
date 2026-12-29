// Offboarding (card E9.7, ADR 0021 and ADR 0010): when a person leaves, each
// role scope they hold is handed to a successor and their person scope is
// erased, with a deletion report. It runs in one slot of the write queue.
//
// Handover. Every item in a handed-over role scope that the leaver owns, of
// any status, becomes the successor's: a new version in place (same id,
// version plus one, owner the successor), rewritten to the store and recorded
// by one `update` event (`engram/offboard/handover`). Who reads the role is
// unchanged: membership of a scope is the harness's, so the successor reads
// the role once their harness makes them a member (ADR 0006's amendments);
// what changes is who may rewrite its items (a rewrite keeps the owner, D4).
//
// Erasure, the one hard deletion the plane makes (ADR 0010). Every item in the
// person scope, every version and status, is deleted from the store, its
// projection and explanation rows are removed, the content, provenance ref
// and evidence hash it carries in every earlier event are redacted, and one
// `retire` event per item (`engram/offboard/erase`, events.ts) makes replay
// drop it too, so a log rebuilt or replayed never brings it back. The log is
// append-only apart from this redaction, which exists so erasure is real; the
// events themselves, their ids, decisions and reasons stay, so the audit
// trail of what was decided is kept without what was remembered. A store ref
// that an item outside the person scope also holds is not deleted, and the
// report says so (review of PR #33). A lint event (card L1) carries its item
// by id only and its evidence in `reason`, so the reason of every lint event
// about an erased item, or whose evidence names one or its content hash, is
// redacted too, keeping its lint id, severity and rule (post-merge review of
// 2026-11-13). Each erase event says what happened to its item in the store:
// deleted, kept because an item outside the person scope holds the same
// ref, or there was no store record.
//
// A store failure while handing a role over is denied with one event
// (`engram/write/store-failure`) and thrown before anything is erased;
// offboarding again completes it, since what moved is no longer the leaver's.
// A transient store failure while deleting an item's ref leaves that item
// unerased: it stays in the projection, unredacted, with one deny event under
// the same rule naming it, and the report lists it under store_failures;
// offboarding again once the store recovers erases it. The others are erased.
// A permanent refusal (NotDeletableError, adapter.ts: a record the store
// never lets the plane delete, such as a memory file Engram did not write)
// does not hold the item back, since no rerun would succeed: the item is
// erased from the projection and the log, the report lists its ref under
// left_in_store for the person to delete in the store, and its erase event
// names the strict content hashes of every erased version and of the record
// the store still holds, so adoption refuses that record while it holds the
// erased content (a deny event, engram/adopt/erased) and adopts anything else
// normally. Those hashes are the one trace of erased content the log keeps,
// and only for records still in a store, or that may be (ADR 0010, recheck
// of PR #41). A ref the store holds no record at (its read finds none before
// the delete) is not proven deleted (review fix pass of PR #58, I-1): a files
// folder renamed while the plane names its old root still holds every record
// elsewhere. The item is erased all the same; the report lists the ref under
// not_found_in_store, and its erase event carries NOT_FOUND_CLAUSE beside
// LEFT_CONTENT_CLAUSE with the erased versions' hashes, so adoption refuses
// that content in the person scope under any id; a record under the erased
// id itself is refused while it holds that content and adopted once it
// changes, as a left-in-store record is (review fix pass 2, N-3).
//
// The deletion report names what was erased and handed over, by id, and what
// this call cannot reach. It carries no content. One summary event
// (`engram/offboard/report`) records the offboarding in the log.
//
// Person-keyed side tables (card TW40, side-tables.ts). In the transaction
// that appends the report, every registered side table loses its rows naming
// the person (today the consent opt-outs the person declared), and the
// report counts them by table (erased.side_table_rows). The report's reason
// and events are unchanged by it.
//
// Across db handles (card E2.6, plane/commit.ts). The erasure is marked
// before any store record is deleted: one event (engram/offboard/begin),
// appended in the transaction that reads what will be erased and handed
// over, opens it, and the report event closes it. While it is open, every
// write, grant change, promotion and adoption into the person scope is
// refused (engram/offboard/erasing), and one decided before the mark finds
// the mark under the log's lock and deletes what it wrote. So a store write
// for an erased item either lands before the erasure deletes the record, and
// is deleted with it, or lands after, and is deleted by its own writer. If
// offboarding stops between the mark and the report (a crash, a store failure
// during handover), the person scope stays frozen until offboarding runs
// again and completes. Each handover is checked under the lock like any
// store-then-log commit: if the item changed on another handle since it was
// read, the handover of that version is refused (engram/offboard/conflict),
// the store is put back as the log has it, and the item is handed over again
// as it now stands, so an owner's change made meanwhile, such as a grant
// removal, is kept. After the last attempt an item still the leaver's is left
// with one deny event (engram/offboard/not-handed-over), listed in the
// report's not_reached and counted in its reason (review of PR #50, P50-3).
// The report's reason names this offboarding's begin mark, and closes it and
// every mark that was open when it was appended (verification of PR #50,
// V-1): a rerun after an offboarding that stopped after its mark reopens the
// scope, and an offboarding begun later stays open until its own report.
// Before the report, the sweep deletes what the stores still hold that the
// erasure must not leave (engram/offboard/swept; see the sweep below). A
// record that appears in the person scope after the report, under an id the
// log never recorded and with no lineage to erased content, is adopted as
// the person's: the plane cannot tell it from a new memory written then, and
// whether a completed offboarding should refuse such records is an open
// question for the lead (ADR 0010).
//
// Crypto-shredding (card E9.13, ADR 0051). Under `erasure.mode: shred` the
// person scope's content was sealed under its data key wherever Engram wrote
// it (crypto/sealed.ts). Offboarding does all of the above unchanged, and in
// the transaction that appends the report it also shreds the scope's data
// key (keys.ts shredDataKeys), making one first if the scope never held one,
// so a tombstone always stands and the scope is not keyed again. The report's
// reason names the versions shredded, and its not_reached says what the
// shred reaches and what it does not. An item kept back by a store failure
// keeps the key: it is still in the projection, and the rerun that erases it
// needs its content's hashes; that rerun shreds. On SQLite the write-ahead
// log is then checkpointed and truncated (defence in depth, decision 9).
//
// The report after the erasure (card GV69). The transaction that erases
// commits before the report is made, so each step between the two ends in the
// report, whatever the store does: scopes the store cannot list are not swept,
// and records it cannot take back after a stale sweep are counted, one deny
// event for each of the two under the store's rule, in the person scope, and
// a line of not_reached; offboarding again sweeps. The sweep goes over every
// scope of the log, most of them none of the caller's: an event says how many
// and what kind of failure, never which scope, item or path, and the report
// names only the scopes the caller is a member of and counts the rest. Only the log itself (its database, or the operator key the
// shred needs) can still keep the report from being made. The scope then stays
// frozen, and the error says what is erased and stands and that offboarding
// again completes it: UnreportedErasureError, or a lost log's own error with
// the same account. A run after one that stopped there, or that left records
// in a store, reads them from the erase events (erasures.ts): its report names
// the records still in the store (left_in_store) or not there
// (not_found_in_store) with its own, and says which offboarding it completes.
//
// Who may offboard: a user-sourced actor who is a member of the person scope
// and of every role scope handed over, else one deny event
// (`engram/offboard/membership`) and nothing changes. Memberships are the
// harness's and, without authentication, self-asserted (ADR 0027): through
// the CLI this is only as strong as the machine it runs on.
import { createHash } from "node:crypto";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { isNotDeletable, type StoreRef } from "../adapter.ts";
import { mergingContentHash, strictContentHash } from "../content-hash.ts";
import { dataKeyState, ensureDataKey, type KeyProvider, shredDataKeys } from "../crypto/keys.ts";
import {
  forgetDataKeys,
  openEvent,
  prepareSealing,
  sealsStore,
  shredding,
  unopenedRecord,
} from "../crypto/sealed.ts";
import { DbConnectionLostError } from "../db/db.ts";
import { releasePages } from "../db/held-pages.ts";
import { logUnavailable } from "../db/unavailable.ts";
import {
  appendEvent,
  currentItems,
  ERASURE_ID,
  erasedStoreContent,
  erases,
  eventsByItem,
  keptInStore,
  LEFT_CONTENT_CLAUSE,
  NOT_FOUND_CLAUSE,
} from "../events.ts";
import { itemById, itemsByStoreRef } from "../items.ts";
import { refItemId } from "../lint/det.ts";
import { chainManifest, forgetSalts } from "../log/chain.ts";
import { facetCommitter } from "../log/facet-commit.ts";
import { REDACTED, REDACTED_HASH, redacted, redactedLintReason } from "../log/redact.ts";
import { dropSnapshots } from "../log/snapshot.ts";
import type { PlaneDeps } from "../plane.ts";
import { STORE_FAILURE_ID, scopeLevel } from "../policy/evaluate.ts";
import {
  clause,
  type Delegation,
  delegationProblem,
  planRefusal,
  plans,
} from "../policy/person-acts.ts";
import {
  type MemoryEvent,
  type MemoryItem,
  Principal,
  Scope,
  UNLABELLED_VERSION,
} from "../schema.ts";
import { sweepPersonRows } from "../side-tables.ts";
import { idProblem, storable } from "../text.ts";
import { isAsk, mayBeAsk } from "./ask-mark.ts";
import {
  type Basis,
  BEGIN_WORDS,
  closesClause,
  erasureOpen,
  HANDOVER_CONFLICT_ID,
  logHead,
  OFFBOARD_BEGIN_ID,
  OFFBOARD_REPORT_ID,
  OFFBOARD_SWEPT_ID,
  openErasures,
  ownBytes,
  removedAncestor,
  settle,
  staleness,
  touchedSince,
} from "./commit.ts";
import {
  failureKind,
  isErase,
  leftRecords,
  notSweptReason,
  offboardingsBefore,
  outcomeOf,
} from "./erasures.ts";
import { shredClause } from "./former-contents.ts";
import { namedInLog } from "./named-in-log.ts";
import { forgetPrincipalSnapshots } from "./principal.ts";
import { inWriteQueue } from "./queue.ts";
import { recordedFailure, storeDelete, storeWrite } from "./store-change.ts";
import { dropStoreMarks } from "./store-marks.ts";
import { mergeTextIndex } from "./text-index.ts";

export const HANDOVER_ID = "engram/offboard/handover";
/** The rule of the deny left for an item whose handover conflicted on every attempt (P50-3). */
export const NOT_HANDED_OVER_ID = "engram/offboard/not-handed-over";
export const OFFBOARD_MEMBERSHIP_ID = "engram/offboard/membership";
export {
  ERASURE_ID,
  HANDOVER_CONFLICT_ID,
  OFFBOARD_BEGIN_ID,
  OFFBOARD_REPORT_ID,
  OFFBOARD_SWEPT_ID,
};

/** How many times one item's handover is decided again after a conflict before it is left. */
const HANDOVER_ATTEMPTS = 4;

// What an erasure rewrites (REDACTED, redacted, redactedLintReason) lives in
// log/redact.ts, shared with the hash chain's skeleton (ADR 0038).
export { REDACTED };

export interface OffboardRequest {
  /** The person scope to erase, `person:<id>`; its id is the leaver's principal. */
  person: string;
  /** Each role scope the leaver holds and who takes it over. */
  roles: { scope: string; successor: string }[];
}

export interface DeletionReport {
  /** `deny` when the actor may not offboard; nothing changed. */
  decision: "allow" | "deny";
  reason: string;
  person: string;
  handover: { scope: string; successor: string; items: string[] }[];
  erased: {
    /** Every erased item id, every version and status. */
    items: string[];
    /** The store refs deleted. */
    store_refs: StoreRef[];
    /**
     * Refs the store failed to delete, and the items holding them: those
     * items were not erased (one deny event each); offboarding again erases them.
     */
    store_failures: { ref: StoreRef; error: string; items: string[] }[];
    /**
     * Refs the store refuses for good to let the plane delete
     * (NotDeletableError), and the erased items holding them: the record is
     * left in the store for the person to delete there. With them, the
     * records an earlier offboarding of the person left there, or did not
     * find, that are in the store now, or that the store could not read now
     * (card GV69), and the items it erased; `error` says which.
     */
    left_in_store: { ref: StoreRef; error: string; items: string[] }[];
    /**
     * Refs the store held no record at when the erasure went to delete them
     * (a moved store, a record deleted outside the plane), and the erased
     * items holding them: not proven deleted, so their erase events keep the
     * erased content's hashes and adoption refuses that content in the
     * person scope under any id (review fix pass of PR #58, I-1). With them,
     * those an earlier offboarding left or did not find and that are not
     * there now, unless adoption has deleted them since (card GV69).
     */
    not_found_in_store: { ref: StoreRef; items: string[] }[];
    /** Earlier events whose copy of an erased item, or lint evidence about one, was redacted. */
    events_redacted: number;
    /** Explanation rows removed. */
    explanation_rows: number;
    /**
     * Rows of each person-keyed side table (side-tables.ts) that named the
     * person, deleted in the report's transaction (card TW40), by table;
     * every registered table named, 0 when it held none. Empty on a deny.
     */
    side_table_rows: Record<string, number>;
  };
  /** What this erasure does not reach, in words; no content. */
  not_reached: string[];
  /**
   * What the store failed to do that another offboarding does (card GV69):
   * items not erased, scopes not swept, records not deleted by the sweep or
   * not put back. Absent when nothing failed so; a surface that ends with a
   * status fails on it.
   */
  unfinished?: string[];
  /** The events appended, in log order. */
  events: MemoryEvent[];
  /**
   * Under erasure.mode shred only (card E9.13): the data key versions of the
   * person scope this offboarding shredded, none when an earlier one had.
   * Absent when the key was kept (an item not erased) and under redaction.
   */
  shredded?: { versions: number[] };
}

/**
 * An offboarding that erased and could not make its report (card GV69): the
 * erasure is committed and stands, the person scope stays frozen, and
 * offboarding again completes it. `account` says so in the plane's own words,
 * the message with what stopped it as well.
 */
export class UnreportedErasureError extends Error {
  override readonly name = "UnreportedErasureError";
  readonly account: string;
  constructor(account: string, cause: unknown) {
    super(`${account} (what stopped it: ${errorText(cause)})`, { cause });
    this.account = account;
  }
}

/** What a call has erased for good so far, for the error that leaves it without its report. */
interface Progress {
  stands?: string;
  /** What to do about it. */
  next?: string;
}

function checkRequest(request: unknown, named: string | undefined): OffboardRequest {
  const r = request as OffboardRequest;
  const bad = (what: string) => new InvalidCallError(`offboard: ${what}`);
  if (typeof r !== "object" || r === null) throw bad("the request is not an object");
  const held = named !== undefined && r.person === named && named.startsWith("person:");
  if (!held && (!Scope.safeParse(r.person).success || scopeLevel(r.person) !== "person"))
    throw bad(`person ${JSON.stringify(r.person)} is not a person scope`);
  if (!Array.isArray(r.roles)) throw bad("roles is not a list");
  const seen = new Set<string>();
  for (const role of r.roles) {
    if (!Scope.safeParse(role?.scope).success || scopeLevel(role.scope) !== "role")
      throw bad(`${JSON.stringify(role?.scope)} is not a role scope`);
    if (seen.has(role.scope)) throw bad(`${role.scope} is handed over twice`);
    seen.add(role.scope);
    if (!Principal.safeParse(role.successor).success || role.successor === r.person)
      throw bad(`${role.scope}: the successor must be a principal other than the leaver`);
    const problem = idProblem(role.successor);
    if (problem !== null) throw bad(`${role.scope}: the successor's id ${problem}`);
  }
  return r;
}

const items = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const refKey = (r: StoreRef) => `${r.adapter}\u0000${r.key}`;

/** Truncates a SQLite log's write-ahead log; false when it could not be. The report stands by now, so nothing is thrown (card GV69). */
function walTruncated(db: PlaneDeps["db"]): boolean {
  try {
    return Number(db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get()?.busy ?? 0) === 0;
  } catch {
    return false;
  }
}

/**
 * What an offboarding of `person` erases now, as its plan names it (card
 * GV50, item 4, and its review): how many items of the person scope, every
 * version and status, and the sha256 of their ids sorted, so a scope that
 * changes while its count stays (one item moved out, another written in)
 * makes the plan stale. Ids only, from the projection's scope index
 * (items_scope, card GV3); no body is parsed. Sorted here, not by the
 * backend, so both backends word the same plan.
 */
export function offboardSubject(
  db: PlaneDeps["db"],
  person: string,
): { items: number; ids: string } {
  const ids = (
    storable(person) ? db.prepare("SELECT id FROM items WHERE scope = ?").all(person) : []
  )
    .map((r) => String(r.id))
    .sort();
  return {
    items: ids.length,
    ids: `sha256:${createHash("sha256").update(ids.join("\n")).digest("hex")}`,
  };
}

async function run(
  deps: PlaneDeps,
  actor: Actor,
  request: OffboardRequest,
  at: string,
  delegation: Delegation,
  progress: Progress,
): Promise<DeletionReport> {
  const { db, adapter, newId } = deps;
  const { person, roles } = request;
  // The person scope, as an event names it: none for a person an older log
  // names by an id no scope has (card GV72). Such a person never had a scope of
  // their own, so nothing is frozen, listed or shredded for them; what the log
  // holds of them is what they asked others, their items in a role handed over
  // and a mark that names them, each judged by its own text.
  const place = idProblem(person) === null ? person : null;
  const base = {
    ts: at,
    actor: actor.id,
    schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
  };
  const empty = {
    items: [],
    store_refs: [],
    store_failures: [],
    left_in_store: [],
    not_found_in_store: [],
    events_redacted: 0,
    explanation_rows: 0,
    side_table_rows: {},
  };

  const scopes = [person, ...roles.map((r) => r.scope)];
  const outside = scopes.filter((s) => !actor.memberships.includes(s));
  if (actor.source !== "user" || outside.length > 0) {
    const reason =
      actor.source !== "user"
        ? `${actor.id} is not user-sourced; offboarding is made as user, by the person or an agent under their delegated authority, never by a model-sourced actor`
        : `${actor.id} is not a member of ${outside.join(", ")}; only a member may offboard them`;
    const event = appendEvent(db, {
      ...base,
      id: newId(),
      op: "retire",
      item_id: null,
      scope_from: null,
      scope_to: null,
      decision: "deny",
      reason,
      policy_id: OFFBOARD_MEMBERSHIP_ID,
    });
    return {
      decision: "deny",
      reason,
      person,
      handover: [],
      erased: empty,
      not_reached: [],
      events: [event],
    };
  }

  // Card GV50, item 4 (ADR 0071's amendment of 2026-12-23): an offboarding
  // an agent makes under the person's delegated authority names the plan it
  // was confirmed on, core's words for it as it stands (how many items it
  // erases, each role handed over), asked after every other rule, as every
  // other person act asks it; one deny event, nothing erased, otherwise.
  // The person's own offboarding names none and reads as before.
  let ownClause = "";
  if (delegation.delegated === true) {
    const expected = plans.offboard(person, offboardSubject(db, person), roles);
    const refused = planRefusal(actor.id, delegation.plan, expected);
    if (refused !== null) {
      const event = appendEvent(db, {
        ...base,
        id: newId(),
        op: "retire",
        item_id: null,
        scope_from: place,
        scope_to: null,
        decision: "deny",
        reason: refused.reason,
        policy_id: refused.policy_id,
      });
      return {
        decision: "deny",
        reason: refused.reason,
        person,
        handover: [],
        erased: empty,
        not_reached: [],
        events: [event],
      };
    }
    ownClause = clause(actor.id, expected, delegation.asked);
  }

  const events: MemoryEvent[] = [];
  // The mark: what will be erased and handed over is read, and the erasure
  // marked as begun, in one transaction, before any store record is touched.
  const { projected, begun } = db.transaction(() => {
    const projected = currentItems(db);
    const erasing = projected.filter((i) => i.scope === person).length;
    const handing = roles.map((r) => `${r.scope} to ${r.successor}`).join(", ");
    const begun = appendEvent(db, {
      ...base,
      id: newId(),
      op: "retire",
      item_id: null,
      scope_from: place,
      scope_to: null,
      decision: "allow",
      reason: `${BEGIN_WORDS}${person} begun: ${erasing} item${erasing === 1 ? "" : "s"} to erase${handing ? `, handing over ${handing}` : ""}; until it completes, nothing in ${person} may change${ownClause}`,
      policy_id: OFFBOARD_BEGIN_ID,
    });
    return { projected, begun };
  });
  events.push(begun);

  // Handover: the leaver's items in each role become the successor's.
  const handover: DeletionReport["handover"] = [];
  const notHanded: { scope: string; successor: string; item: string }[] = [];
  for (const { scope, successor } of roles) {
    const moved: string[] = [];
    for (const first of projected.filter((i) => i.scope === scope && i.owner === person)) {
      let item: MemoryItem | undefined = first;
      let basis: Basis = { head: begun.seq, items: [first.id], scopes: [scope] };
      for (let attempt = 0; item && attempt < HANDOVER_ATTEMPTS; attempt++) {
        const current: MemoryItem = item;
        const next = { ...current, owner: successor, version: current.version + 1 } as MemoryItem;
        const storeFailed = (problem: string) =>
          // A decision like any other (AGENTS.md rule 3). Nothing is erased:
          // the items handed over so far are the successor's, and offboarding
          // again once the store recovers moves the rest, as it skips what moved.
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "update",
            item_id: current.id,
            scope_from: scope,
            scope_to: scope,
            decision: "deny",
            reason: `the handover of ${scope} to ${successor} (${HANDOVER_ID}) failed in the store: ${problem}; nothing was erased`,
            policy_id: STORE_FAILURE_ID,
          });
        let store_ref: StoreRef;
        try {
          store_ref = await storeWrite(deps, { ...next, store_ref: null } as MemoryItem);
        } catch (e) {
          throw recordedFailure(e, () => storeFailed(errorText(e)));
        }
        const ref = store_ref;
        const decided = basis;
        const out: { stale: string } | { event: MemoryEvent } = db.transaction(() => {
          const stale = staleness(
            db,
            decided,
            ownBytes(deps, { ...next, store_ref: ref } as MemoryItem),
          );
          if (stale) return { stale };
          return {
            event: appendEvent(db, {
              ...base,
              id: newId(),
              op: "update",
              item_id: current.id,
              scope_from: scope,
              scope_to: scope,
              decision: "allow",
              reason: `${scope} handed over from ${person} to ${successor} at offboarding`,
              policy_id: HANDOVER_ID,
              item: { ...next, store_ref: ref },
            }),
          };
        });
        if ("event" in out) {
          events.push(out.event);
          moved.push(current.id);
          break;
        }
        // Stale: the store is put back as the log has it, the refusal
        // recorded, and the item decided again as it now stands.
        const last = attempt === HANDOVER_ATTEMPTS - 1;
        const stale = {
          wrote: { ...next, store_ref: ref } as MemoryItem,
          head: decided.head,
          actor: actor.id,
          at,
        };
        try {
          events.push(
            await settle(deps, current.id, ref, stale, (note) =>
              appendEvent(db, {
                ...base,
                id: newId(),
                op: "update",
                item_id: current.id,
                scope_from: scope,
                scope_to: scope,
                decision: "deny",
                reason: `the handover of ${current.id} in ${scope} to ${successor} was decided on version ${current.version}, but ${out.stale}; that handover is refused and the store is put back as the log has it; ${last ? `this was attempt ${HANDOVER_ATTEMPTS} of ${HANDOVER_ATTEMPTS}, so no further attempt is made` : "the item is handed over again as it now stands if the leaver still owns it"}${note}`,
                policy_id: HANDOVER_CONFLICT_ID,
              }),
            ),
          );
        } catch (e) {
          throw recordedFailure(e, () =>
            storeFailed(
              `the handover was refused (${HANDOVER_CONFLICT_ID}: ${out.stale}) and the store could not be put back: ${errorText(e)}`,
            ),
          );
        }
        const again: { head: number; now: MemoryItem | undefined } = db.transaction(() => ({
          head: logHead(db),
          now: itemById(db, current.id),
        }));
        item = again.now?.scope === scope && again.now.owner === person ? again.now : undefined;
        basis = { head: again.head, items: [current.id], scopes: [scope] };
        if (last && item) {
          // Still the leaver's after every attempt: left, and said so.
          events.push(
            appendEvent(db, {
              ...base,
              id: newId(),
              op: "update",
              item_id: current.id,
              scope_from: scope,
              scope_to: scope,
              decision: "deny",
              reason: `${current.id} in ${scope} was not handed over to ${successor}: it changed on another handle of this log during each of ${HANDOVER_ATTEMPTS} attempts; it stays ${person}'s, and offboarding again hands it over`,
              policy_id: NOT_HANDED_OVER_ID,
            }),
          );
          notHanded.push({ scope, successor, item: current.id });
        }
      }
    }
    handover.push({ scope, successor, items: moved });
  }

  // Erasure: every version in the person scope, from the store first.
  const doomed = projected.filter((i) => i.scope === person);
  // And every question the leaver asked another person (card TW16): the
  // asker's words, in the asked person's scope, go with the asker (the
  // plan's rule 10). A question is kept in the log alone, so it has no store
  // record. Read from the projection read at the mark: the log is asked only
  // for an item that carries the ask's ref and names the leaver as its writer.
  doomed.push(
    ...projected.filter(
      (i) => i.scope !== person && mayBeAsk(i) && i.provenance.actor === person && isAsk(db, i),
    ),
  );
  const doomedIds = new Set(doomed.map((i) => i.id));
  // A ref an item outside the person scope also holds (a version of the same
  // store record, as adoption makes) stays: deleting it would delete that
  // item's bytes from a scope the leaver does not own alone.
  const held = new Set(
    currentItems(db)
      .filter((i) => !doomedIds.has(i.id) && i.store_ref)
      .map((i) => refKey(i.store_ref as StoreRef)),
  );
  const refs = new Map<string, StoreRef>();
  const shared = new Set<string>();
  for (const i of doomed) {
    if (!i.store_ref) continue;
    const key = refKey(i.store_ref);
    if (held.has(key)) shared.add(key);
    else refs.set(key, i.store_ref);
  }
  const deleted: StoreRef[] = [];
  const failed = new Map<string, string>();
  const refused = new Map<string, string>();
  // A ref the store holds no record at: deleting it succeeds under the
  // adapter contract, but proves nothing. The store may have moved (a files
  // folder renamed while the plane names the old root) and still hold the
  // record elsewhere, so its content is kept refused (review fix pass of PR
  // #58, I-1). A read that throws means a record is there: it is deleted.
  const missing = new Set<string>();
  for (const [key, ref] of refs) {
    try {
      const present = await adapter.read(ref).then(
        (r) => r !== undefined,
        () => true,
      );
      if (!present) {
        missing.add(key);
        continue;
      }
      await storeDelete(deps, ref);
      deleted.push(ref);
    } catch (e) {
      // The log's own failure is not the store's (db/unavailable.ts).
      if (logUnavailable(e)) throw e;
      (isNotDeletable(e) ? refused : failed).set(key, errorText(e));
    }
  }
  // An item whose ref the store failed to delete is not erased this time: its
  // bytes are still in the store, so erasing it from the log would let
  // adoption bring it back with nothing recording what happened.
  const keptBack = doomed.filter((i) => i.store_ref && failed.has(refKey(i.store_ref)));
  const toErase = doomed.filter((i) => !keptBack.includes(i));
  const byRef = (errors: Map<string, string>, holders: MemoryItem[]) =>
    [...errors].map(([key, error]) => ({
      ref: refs.get(key) as StoreRef,
      error,
      items: holders
        // An item the log alone holds (a question, card TW16) holds no ref.
        .filter((i) => i.store_ref && refKey(i.store_ref) === key)
        .map((i) => i.id)
        .sort(),
    }));
  const failures: DeletionReport["erased"]["store_failures"] = byRef(failed, keptBack);
  for (const i of keptBack)
    events.push(
      appendEvent(db, {
        ...base,
        id: newId(),
        op: "retire",
        item_id: i.id,
        scope_from: place,
        scope_to: null,
        decision: "deny",
        reason: `the erasure of ${i.id} with ${person} (${ERASURE_ID}) failed in the store: ${failed.get(refKey(i.store_ref as StoreRef))}; it is kept in the store, the projection and the log, and offboarding again once the store recovers erases it`,
        policy_id: STORE_FAILURE_ID,
      }),
    );
  // The content of each record left in the store, as the store holds it now:
  // adoption refuses exactly these bytes (and the erased versions') later.
  const leftContent = new Map<string, Set<string>>();
  for (const i of toErase) {
    if (i.store_ref && missing.has(refKey(i.store_ref))) {
      // No record to read; the erased versions' hashes are added below.
      leftContent.set(i.id, new Set([mergingContentHash(i.content)]));
      continue;
    }
    if (!i.store_ref || !refused.has(refKey(i.store_ref))) continue;
    const hashes = new Set([mergingContentHash(i.content)]);
    try {
      const record = await adapter.read(i.store_ref);
      if (record) hashes.add(mergingContentHash(record.content));
    } catch {
      // The store cannot read it back either; the erased versions still count.
    }
    leftContent.set(i.id, hashes);
  }
  /** What happened to an erased item's bytes in the store. */
  const inStore = (i: MemoryItem) =>
    !i.store_ref
      ? "it had no store record"
      : shared.has(refKey(i.store_ref))
        ? `kept in the store, whose record an item outside ${person} also holds`
        : refused.has(refKey(i.store_ref))
          ? `left in the store, which refuses the plane's delete (${refused.get(refKey(i.store_ref))}); the person deletes it there`
          : missing.has(refKey(i.store_ref))
            ? `${NOT_FOUND_CLAUSE} (the store may have moved, or the record was deleted outside the plane)`
            : "deleted from the store";

  const { erased, redactedEvents, explanationRows } = db.transaction(() => {
    // Erased: what was read at the mark and the projection still holds, as
    // it holds it now. Nothing in the person scope can have changed since
    // the mark but a retirement (no store write); an item a concurrent
    // offboarding on another handle erased already is gone.
    const erased = toErase.flatMap((i) => itemById(db, i.id) ?? []);
    const ids = new Set(erased.map((i) => i.id));
    let redactedEvents = 0;
    let explanationRows = 0;
    // The seqs this erasure redacts: their salts are forgotten and the
    // chain's manifest names them (ADR 0038, decision 3).
    const redactedSeqs: number[] = [];
    const update = db.prepare("UPDATE events SET body = ? WHERE id = ?");
    // What lint evidence about an erased item may hold: its id, and the
    // content and evidence hashes of every version the log carries. A hash a
    // surviving item also holds (its content or its provenance hash), or an
    // evidence hash of a source that survives, is not the erased item's alone:
    // it stays readable in that item, so matching it would only redact
    // findings about surviving items (review of PR #41).
    // The facet commitments (log/facet-commit.ts, the review of card GV49's
    // fix pass): made from each copy before it is redacted, recorded in the
    // item's erase event.
    const committer = facetCommitter(db, person);
    const surviving = currentItems(db).filter((i) => !ids.has(i.id));
    const survivingHashes = new Set(
      surviving.flatMap((i) => [strictContentHash(i.content), i.provenance.hash]),
    );
    const survivingIds = new Set(surviving.map((i) => i.id));
    const hashes = new Set<string>();
    for (const i of erased) hashes.add(strictContentHash(i.content));
    for (const id of ids) {
      for (const row of db.prepare("SELECT seq, id, body FROM events WHERE item_id = ?").all(id)) {
        // The body as stored is what is rewritten, so its marks and the
        // chain's skeleton stay (card E9.13); the hashes are the opened
        // content's. Without sealing the two are one object.
        const event = JSON.parse(String(row.body)) as MemoryEvent;
        if (!event.item) continue;
        const opened = openEvent(db, event).item as MemoryItem;
        committer?.add({ ...event, item: opened }, Number(row.seq));
        hashes.add(strictContentHash(opened.content));
        leftContent.get(id)?.add(mergingContentHash(opened.content));
        const source = refItemId(opened.provenance.ref);
        if (source === null || !survivingIds.has(source)) hashes.add(opened.provenance.hash);
        update.run(JSON.stringify({ ...event, item: redacted(event.item) }), String(row.id));
        redactedSeqs.push(Number(row.seq));
        redactedEvents++;
      }
      explanationRows += Number(
        db.prepare("DELETE FROM explanations WHERE item_id = ?").run(id).changes,
      );
    }
    hashes.delete(REDACTED_HASH);
    const traces = [...ids, ...[...hashes].filter((h) => !survivingHashes.has(h))];
    // Lint events (card L1) carry no item, only an id and evidence in their
    // reason: about an erased item, or naming one, the evidence goes.
    if (ids.size > 0)
      for (const row of db.prepare("SELECT seq, id, body FROM events WHERE op = 'lint'").all()) {
        const event = JSON.parse(String(row.body)) as MemoryEvent;
        const evidence = openEvent(db, event).reason;
        const about = event.item_id !== null && ids.has(event.item_id);
        if (!about && !traces.some((t) => evidence.includes(t))) continue;
        const reason = redactedLintReason(event.reason);
        if (reason === event.reason) continue;
        update.run(JSON.stringify({ ...event, reason }), String(row.id));
        redactedSeqs.push(Number(row.seq));
        redactedEvents++;
      }
    // The redacted events' salts go, whether or not this handle keeps the
    // chain: with its salt a commitment confirms a guess of the content.
    forgetSalts(db, redactedSeqs);
    const eraseSeqs: number[] = [];
    for (const i of erased) {
      const erase = appendEvent(db, {
        ...base,
        id: newId(),
        op: "retire",
        item_id: i.id,
        scope_from: i.scope,
        scope_to: null,
        decision: "allow",
        reason: `erased with ${person} at offboarding: ${i.scope === person ? "" : `a question ${person} asked ${i.scope} (card TW16); `}${inStore(i)}; removed from the projection and redacted in the log's copies${committer?.clause(i.id) ?? ""}${leftContent.has(i.id) ? `; ${LEFT_CONTENT_CLAUSE} (${[...(leftContent.get(i.id) as Set<string>)].sort().join(", ")})` : ""}`,
        policy_id: ERASURE_ID,
      });
      eraseSeqs.push(erase.seq);
      events.push(erase);
    }
    // One manifest per offboarding, chained after its erase events, naming
    // every event it redacted (ADR 0038, decision 3); a handle that keeps no
    // chain appends none.
    chainManifest(db, redactedSeqs, eraseSeqs);
    // Card GV5: each erase event took its item's row out of the text index
    // (events.ts project), and secure-delete its words out of their
    // doclists; on SQLite the segments are merged too, so no word of the
    // erased content survives in a segment's page.
    if (erased.length > 0) mergeTextIndex(db);
    // Card GV19: every projection snapshot holds the erased items as the
    // projection held them, so an erasure deletes every one, in this
    // transaction; the next cut saves a new one.
    if (erased.length > 0 || redactedSeqs.length > 0) dropSnapshots(db);
    // Card GV59d3: what the plane remembers of its stores names items by id,
    // so an erasure forgets all of it; the next read checks the store whole.
    dropStoreMarks(db);
    return { erased, redactedEvents, explanationRows };
  });
  const ids = new Set(erased.map((i) => i.id));
  if (ids.size > 0)
    progress.stands = `${items(ids.size)} of ${person} ${ids.size === 1 ? "is" : "are"} erased, and that stands (${deleted.length} store record${deleted.length === 1 ? "" : "s"} deleted, ${refused.size} store record${refused.size === 1 ? "" : "s"} left in the store, which refuses the delete, ${missing.size} found nowhere, ${keptBack.length} item${keptBack.length === 1 ? "" : "s"} kept back by a store failure)`;
  progress.next = `offboard ${person} again, which completes it and says what is left`;
  const leftInStore: DeletionReport["erased"]["left_in_store"] = byRef(refused, erased);
  const notFound: DeletionReport["erased"]["not_found_in_store"] = byRef(
    new Map([...missing].map((key) => [key, ""])),
    erased,
  ).map(({ ref, items }) => ({ ref, items }));

  // The sweep (verification of PR #50, V-1 and V-5; pass 3, V3-1, V3-2). It
  // deletes, one event each, what a store still holds that no projected item
  // holds and that the erasure must not leave behind: in the person scope, a
  // record under an id the log never allowed (a write that never committed:
  // a writer that crashed, or one decided before an earlier offboarding
  // stopped) or under an erased id whose record the erasure deleted; in every
  // scope the log names, a record whose lineage names an erased or swept id
  // (a promotion's new version that never committed). A record an item
  // outside the person scope holds by its ref stays. Each deletion follows
  // the store-then-log protocol (commit.ts): the log's head is noted before
  // the listing, and if the record's item changed since (a write committed
  // meanwhile, by another handle), the projected item is written back and no
  // swept event is appended; when the item is gone by then, or its scope is
  // being erased, the record is deleted instead (card E1.7). A store that
  // refuses the delete for good leaves the record refused while it holds
  // that content, as an erasure's left-in-store record is (V3-7). A scope the
  // store cannot list is not swept, and the report says so: what was erased
  // has committed, so its report is made all the same (card GV69).
  let swept = 0;
  let sweepFailed = 0;
  let sweepRetry = 0;
  const unswept: { scope: string; error: string; kind: string }[] = [];
  const notPutBack: {
    item: string;
    scope: string;
    held: boolean;
    error: string;
    kind: string;
  }[] = [];
  const others = db
    .prepare(
      `SELECT DISTINCT scope_to AS scope FROM events WHERE scope_to IS NOT NULL
       UNION SELECT DISTINCT scope_from AS scope FROM events WHERE scope_from IS NOT NULL`,
    )
    .all()
    .map((r) => String(r.scope))
    .filter((sc) => sc !== person)
    .sort();
  for (const scope of [...(place === null ? [] : [place]), ...others]) {
    const head = logHead(db);
    let listed: MemoryItem[];
    try {
      listed = await adapter.list(scope);
    } catch (e) {
      // The log's own failure is not the store's (db/unavailable.ts).
      if (logUnavailable(e)) throw e;
      unswept.push({ scope, error: errorText(e), kind: failureKind(e) });
      continue;
    }
    for (const record of listed) {
      const record_ref = record.store_ref;
      if (!record_ref) continue;
      const what = db.transaction((): string | null => {
        if (itemById(db, record.id)) return null;
        // A ref an item outside the person scope holds stays (review of PR #33).
        if (itemsByStoreRef(db, record_ref).length > 0) return null;
        const ancestor = removedAncestor(db, record);
        if (ancestor)
          return `a record, item ${record.id} in ${scope}, whose lineage names item ${ancestor}, which an offboarding of ${person} took out`;
        if (scope !== person) return null;
        const history = eventsByItem(db, record.id);
        const gone = history.filter(erases).at(-1);
        if (gone && keptInStore(gone)) return null;
        if (gone)
          return `a record under the id of item ${record.id}, which this or an earlier offboarding of ${person} erased`;
        if (history.some((e) => e.decision === "allow")) return null;
        return `a record under item id ${record.id}, which no allowed event of the log ever recorded: a write that never committed`;
      });
      if (what === null) continue;
      let failure: string | null = null;
      let forGood = false;
      try {
        await storeDelete(deps, record_ref);
      } catch (e) {
        if (logUnavailable(e)) throw e;
        forGood = isNotDeletable(e);
        failure = forGood
          ? `the store refuses the delete for good: ${errorText(e)}; the record stays there, refused while it holds this content`
          : `the delete failed: ${errorText(e)}; the record stays there, and adoption refuses it and deletes it`;
      }
      const outcome = db.transaction(() => {
        // Committed meanwhile on another handle: the sweep's decision is stale.
        if (touchedSince(db, record.id, head)) return null;
        return appendEvent(db, {
          ...base,
          id: newId(),
          op: "retire",
          item_id: record.id,
          scope_from: scope,
          scope_to: null,
          decision: failure ? "deny" : "allow",
          reason: failure
            ? `${what}, left in the store, was to be deleted at offboarding, but ${failure}${forGood ? `; ${LEFT_CONTENT_CLAUSE} (${mergingContentHash(record.content)})` : ""}`
            : `${what}, left in the store, was deleted at offboarding`,
          policy_id: OFFBOARD_SWEPT_ID,
        });
      });
      if (outcome) {
        events.push(outcome);
        if (failure) sweepFailed++;
        else swept++;
        if (failure && !forGood) sweepRetry++;
        continue;
      }
      // Put back what the log now holds for it, as a stale writer does
      // (commit.ts settle's `wanted`): the projected item when it lives at
      // this ref and its scope is not being erased; otherwise nothing, so the
      // record is deleted. A round whose read finds the item gone, because
      // another offboarding erased it after the last round wrote it back,
      // deletes what that round wrote (card E1.7, finding E1.5-1).
      for (let round = 0; round < 4; round++) {
        const { again, desired } = db.transaction(() => {
          const now = itemById(db, record.id);
          const keep =
            now !== undefined &&
            now.store_ref?.adapter === record_ref.adapter &&
            now.store_ref.key === record_ref.key &&
            !erasureOpen(db, now.scope);
          return { again: logHead(db), desired: keep ? now : null };
        });
        try {
          if (desired) await storeWrite(deps, { ...desired, store_ref: null } as MemoryItem);
          else await storeDelete(deps, record_ref);
        } catch (e) {
          if (logUnavailable(e)) throw e;
          notPutBack.push({
            item: record.id,
            scope,
            held: desired !== null,
            error: errorText(e),
            kind: failureKind(e),
          });
          break;
        }
        if (!db.transaction(() => touchedSince(db, record.id, again))) break;
      }
    }
  }

  // One event for each, in the person scope (card GV69, its review): a store
  // that lists nothing fails for every scope of the log, and none of the
  // people of those scopes may read of this departure.
  const kinds = (failed: readonly { kind: string }[]) =>
    [...new Set(failed.map((f) => f.kind))].sort().join(", ");
  const storeFailed = (reason: string) =>
    events.push(
      appendEvent(db, {
        ...base,
        id: newId(),
        op: "retire",
        item_id: null,
        scope_from: place,
        scope_to: null,
        decision: "deny",
        reason,
        policy_id: STORE_FAILURE_ID,
      }),
    );
  if (unswept.length > 0) storeFailed(notSweptReason(person, unswept.length, kinds(unswept)));
  if (notPutBack.length > 0)
    storeFailed(
      `the sweep at the offboarding of ${person} (${OFFBOARD_SWEPT_ID}) took ${notPutBack.length} store record${notPutBack.length === 1 ? "" : "s"} that another handle changed meanwhile, and the store could not be put back as the log has it (${kinds(notPutBack)})`,
    );
  // The report names a scope to a member of it, and counts the others.
  const named = <T extends { scope: string }>(failed: readonly T[]) =>
    failed.filter((f) => actor.memberships.includes(f.scope));
  const strangers = (n: number) => `${n} scope${n === 1 ? "" : "s"} ${actor.id} is not a member of`;

  // What an earlier erasure of this scope left in a store, or did not find
  // there, as the store holds it now (card GV69): the log's erase events say
  // which, whether or not that offboarding made its report. Nothing is
  // deleted here. A record with other content than was erased is not the
  // erased one: the person put it there since.
  const stillLeft: DeletionReport["erased"]["left_in_store"] = [];
  const unread: DeletionReport["erased"]["left_in_store"] = [];
  let replaced = 0;
  const stillMissing: DeletionReport["erased"]["not_found_in_store"] = [];
  const elsewhere = new Set<string>();
  for (const left of leftRecords(db, person, begun.seq)) {
    if (ids.has(left.item) || itemById(db, left.item)) continue;
    if (left.ref.adapter !== adapter.name) {
      elsewhere.add(left.item);
      continue;
    }
    // A ref a projected item holds is that item's record.
    if (itemsByStoreRef(db, left.ref).length > 0) continue;
    let record: MemoryItem | undefined;
    try {
      record = await adapter.read(left.ref);
    } catch (e) {
      if (logUnavailable(e)) throw e;
      unread.push({
        ref: left.ref,
        error: `${left.why}; the store could not read it now (${errorText(e)}), so whether the record is there is not known`,
        items: [left.item],
      });
      continue;
    }
    if (record === undefined) {
      if (!left.purged) stillMissing.push({ ref: left.ref, items: [left.item] });
    } else if (
      erasedStoreContent(db, left.item).has(mergingContentHash(record.content)) ||
      unopenedRecord(db, record)
    )
      stillLeft.push({
        ref: left.ref,
        error: left.missed ? `${left.why}; it is there now` : left.why,
        items: [left.item],
      });
    else replaced++;
  }
  // The offboardings that erased and made no report, which this one's report
  // closes with its own (commit.ts erasureOpen); looked up only when one is open.
  const open = openErasures(db, person);
  const anotherOpen = [...open].some((mark) => mark !== begun.id);
  const completes = (anotherOpen ? offboardingsBefore(db, person, begun.seq, begun.seq) : [])
    .filter((o) => o.report === null && open.has(o.begin.id))
    .map((o) => ({ at: o.begin.ts, erased: o.events.filter((e) => isErase(e, person)) }))
    .filter((o) => o.erased.length > 0);

  const kept = projected.filter(
    (i) => i.owner === person && i.scope !== person && !roles.some((r) => r.scope === i.scope),
  ).length;
  const not_reached = [
    "the log keeps each erased item's id, scope, owner, class, times and every decision made about it; its content, provenance ref, evidence hash and label (card GV9) are redacted",
    // Under shred, a sealing store's own history is reported by the shred's
    // line below instead (card ERASE-RES, review ERASE-RES-5): what it keeps
    // no longer opens, so the advice to erase it there does not apply.
    ...(adapter.capabilities.native_history &&
    !(shredding(deps.policy) && keptBack.length === 0 && sealsStore(adapter))
      ? [
          `the store ${adapter.name} keeps a history of its own, which may still hold the erased items; erase them there`,
        ]
      : []),
    "copies outside this log are not reached: pi session files that mirrored these events, and any backup of the store or the log",
    ...(kept > 0
      ? [
          `${kept} item${kept === 1 ? "" : "s"} the leaver owns in shared scopes are kept: they are the scope's, not the person's`,
        ]
      : []),
    ...(shared.size > 0
      ? [
          `${shared.size} store ref${shared.size === 1 ? " is" : "s are"} kept in the store: held by an item outside ${person} as well, so deleting ${shared.size === 1 ? "it" : "them"} would delete that item; the log's copies of the erased items are redacted all the same`,
        ]
      : []),
    ...(leftInStore.length > 0
      ? [
          `${leftInStore.length} store record${leftInStore.length === 1 ? " is" : "s are"} left in the store ${adapter.name}, which refuses the plane's delete: see left_in_store; the person deletes ${leftInStore.length === 1 ? "it" : "them"} there; adoption refuses ${leftInStore.length === 1 ? "it" : "them"} while ${leftInStore.length === 1 ? "it holds" : "they hold"} the erased content, and the log keeps that content's hash, which can confirm a guess of short content`,
        ]
      : []),
    ...(stillLeft.length > 0
      ? [
          `${stillLeft.length} store record${stillLeft.length === 1 ? "" : "s"} of ${stillLeft.length === 1 ? "an item" : "items"} an earlier offboarding of ${person} erased ${stillLeft.length === 1 ? "is" : "are"} still in the store ${adapter.name}: see left_in_store; the person deletes ${stillLeft.length === 1 ? "it" : "them"} there; adoption refuses ${stillLeft.length === 1 ? "it" : "them"} while ${stillLeft.length === 1 ? "it holds" : "they hold"} the erased content`,
        ]
      : []),
    ...(stillMissing.length > 0
      ? [
          `${stillMissing.length} store record${stillMissing.length === 1 ? "" : "s"} an earlier offboarding of ${person} left in the store or did not find there ${stillMissing.length === 1 ? "is" : "are"} not in the store ${adapter.name} now, which is not proven deleted: see not_found_in_store; the person may have deleted ${stillMissing.length === 1 ? "it" : "them"} there, or the store may have moved`,
        ]
      : []),
    ...(unread.length > 0
      ? [
          `${unread.length} store record${unread.length === 1 ? "" : "s"} an earlier offboarding of ${person} left in the store ${adapter.name} or did not find there could not be read now, so whether ${unread.length === 1 ? "it is" : "they are"} there is not known: see left_in_store`,
        ]
      : []),
    ...(replaced > 0
      ? [
          `${replaced} store ref${replaced === 1 ? "" : "s"} of ${replaced === 1 ? "an item" : "items"} an earlier offboarding of ${person} erased ${replaced === 1 ? "holds" : "hold"} other content now, put there since: not what was erased, and the person's own`,
        ]
      : []),
    ...(elsewhere.size > 0
      ? [
          `${items(elsewhere.size)} an earlier offboarding of ${person} erased had a record left in another store than ${adapter.name}, which this offboarding did not read`,
        ]
      : []),
    ...(unswept.length > 0
      ? [
          `${unswept.length} scope${unswept.length === 1 ? "" : "s"} could not be listed in the store ${adapter.name}, so what the erasure must not leave there was not swept: ${[
            ...named(unswept).map((u) => `${u.scope} (${u.error})`),
            ...(unswept.length > named(unswept).length
              ? [`${strangers(unswept.length - named(unswept).length)} (${kinds(unswept)})`]
              : []),
          ].join("; ")}; offboarding again sweeps ${unswept.length === 1 ? "it" : "them"}`,
        ]
      : []),
    ...(notPutBack.length > named(notPutBack).length
      ? [
          `${notPutBack.length - named(notPutBack).length} store record${notPutBack.length - named(notPutBack).length === 1 ? "" : "s"} in scopes ${actor.id} is not a member of, which another handle changed while the sweep took them, could not be put back as the log has them`,
        ]
      : []),
    ...named(notPutBack).map(
      (n) =>
        `the record of item ${n.item} in ${n.scope}, which another handle changed while the sweep took it, could not be put back as the log has it (${n.error}): ${n.held ? `the store ${adapter.name} may no longer hold it, and the log does` : `the store ${adapter.name} may still hold it, and adoption refuses and deletes it`}`,
    ),
    ...(swept + sweepFailed > 0
      ? [
          `${swept + sweepFailed} record${swept + sweepFailed === 1 ? "" : "s"} left in the store of ${person} under an erased id or one the log never recorded ${swept + sweepFailed === 1 ? "was" : "were"} swept (${OFFBOARD_SWEPT_ID}): ${swept} deleted, ${sweepFailed} the store would not delete, which adoption refuses`,
        ]
      : []),
    ...(notFound.length > 0
      ? [
          `${notFound.length} store ref${notFound.length === 1 ? " holds" : "s hold"} no record in the store ${adapter.name}, so what was there is not proven deleted: see not_found_in_store; if the store moved (a renamed folder), the records are still there, and the person deletes them; adoption refuses their content in ${person} under any id, and the log keeps that content's hash, which can confirm a guess of short content`,
        ]
      : []),
    ...notHanded.map(
      (n) =>
        `${n.item} in ${n.scope} was not handed over to ${n.successor}: it kept changing on another handle (${NOT_HANDED_OVER_ID}); it stays the leaver's until offboarding runs again`,
    ),
    ...(failures.length > 0
      ? [
          `${failures.length} store ref${failures.length === 1 ? "" : "s"} could not be deleted, so the ${keptBack.length} item${keptBack.length === 1 ? " holding it was" : "s holding them were"} not erased: see store_failures; offboarding again once the store recovers erases ${keptBack.length === 1 ? "it" : "them"}`,
        ]
      : []),
  ];
  const unfinished = [
    ...(keptBack.length > 0 ? [`${items(keptBack.length)} not erased`] : []),
    ...(unswept.length > 0
      ? [`${unswept.length} scope${unswept.length === 1 ? "" : "s"} not swept`]
      : []),
    ...(sweepRetry > 0
      ? [`${sweepRetry} left record${sweepRetry === 1 ? "" : "s"} not deleted by the sweep`]
      : []),
    ...(notPutBack.length > 0
      ? [`${notPutBack.length} store record${notPutBack.length === 1 ? "" : "s"} not put back`]
      : []),
  ];
  const keptClause = keptBack.length > 0 ? `${keptBack.length} kept after a store failure, ` : "";
  const leftClause =
    (notHanded.length > 0 ? `, ${notHanded.length} not handed over` : "") +
    (swept + sweepFailed > 0 ? `, ${swept + sweepFailed} left records swept` : "") +
    (unswept.length > 0
      ? `, ${unswept.length} scope${unswept.length === 1 ? "" : "s"} not swept`
      : "") +
    (notPutBack.length > 0
      ? `, ${notPutBack.length} store record${notPutBack.length === 1 ? "" : "s"} not put back`
      : "") +
    (stillLeft.length > 0 ? `, ${stillLeft.length} erased earlier still in the store` : "") +
    (unread.length > 0 ? `, ${unread.length} erased earlier the store could not read` : "") +
    completes
      .map(({ at: when, erased: done }) => {
        const of = (o: string) => done.filter((e) => outcomeOf(e, "not_found") === o).length;
        return `; completes the offboarding begun at ${when}, which had made no report and had erased ${items(done.length)} (${of("deleted")} deleted from the store, ${of("left_in_store")} left in it, ${of("not_found")} not found there)`;
      })
      .join("");
  const counted = `offboarded ${person}: ${ids.size} items erased, ${keptClause}${handover.reduce((n, h) => n + h.items.length, 0)} handed over in ${roles.length} role scope${roles.length === 1 ? "" : "s"}${leftClause}`;
  // Card E9.13: under shred, the key goes in the report's transaction, so a
  // crash before the report leaves both the key and the frozen scope.
  const shred = shredding(deps.policy) && place !== null;
  const shredNow = shred && keptBack.length === 0;
  const { report, versions, reason, sideRows } = db.transaction(() => {
    // The rows of person-keyed side tables naming the person go with the
    // report (card TW40, side-tables.ts): a crash before it keeps them, with
    // the frozen scope, until a rerun completes.
    const sideRows = sweepPersonRows(db, person);
    // And what a pass over a store made while this ran remembered (card GV59d3).
    dropStoreMarks(db);
    let versions: number[] | null = null;
    if (shredNow) {
      if (dataKeyState(db, person).state === "none")
        ensureDataKey(db, deps.keyProvider as KeyProvider, person, at);
      versions = shredDataKeys(db, person, at);
      forgetDataKeys(db, person);
    }
    const keyGone = versions === null ? "" : shredClause(person, versions);
    const report = appendEvent(db, {
      ...base,
      id: newId(),
      op: "retire",
      item_id: null,
      scope_from: place,
      scope_to: null,
      decision: "allow",
      reason: `${counted}${keyGone}; ${closesClause(begun.id)}`,
      policy_id: OFFBOARD_REPORT_ID,
    });
    return { report, versions, reason: `${counted}${keyGone}`, sideRows };
  });
  events.push(report);
  // Defence in depth (ADR 0051, decision 9): the write-ahead log's frames of
  // what was shredded and redacted are copied back and the file truncated.
  // A reader holding a snapshot keeps the checkpoint from truncating; the
  // report says so rather than claim it (review finding E9.13-4).
  const walKept = shredNow && db.dialect === "sqlite" && !walTruncated(db);
  // Card TW40's review, F4: under redaction the deleted rows of the
  // person-keyed side tables (a declared opt-out's topic) are not sealed, so
  // their bytes stay where any deleted row's do until a reclaim.
  const sideDeleted = Object.values(sideRows).reduce((n, k) => n + k, 0);
  if (!shred && sideDeleted > 0)
    not_reached.push(
      `${sideDeleted} row${sideDeleted === 1 ? "" : "s"} of person-keyed side tables (${Object.entries(
        sideRows,
      )
        .filter(([, k]) => k > 0)
        .map(([t]) => t)
        .join(
          ", ",
        )}) were deleted; under redaction their words (a declared opt-out's topic and carve-outs) are not sealed, so they stay in the log database's free pages and write-ahead log until a reclaim (engram erase --reclaim on SQLite; a vacuum on Postgres)`,
    );
  if (shred)
    not_reached.push(
      ...(shredNow
        ? [
            `the data key of ${person} was shredded: what Engram sealed under it no longer opens anywhere a copy of it lies (the log database's free pages and write-ahead log, a copy or backup of the log${sealsStore(adapter) ? `, the store ${adapter.name}'s records and any copy of them` : ""}); a copy of the key table taken before the shred (a backup, a free page, a write-ahead log, a dead tuple) still opens it with the operator key that wrapped it, until the operator rewraps the live keys under a new operator key and destroys the old one (ADR 0051, decision 9)`,
          ]
        : [
            `the data key of ${person} is kept, since ${keptBack.length} item${keptBack.length === 1 ? " was" : "s were"} not erased; offboarding again erases ${keptBack.length === 1 ? "it" : "them"} and shreds the key`,
          ]),
      // Card ERASE-RES: a sealing store with a history of its own (Letta's
      // git) keeps every version it held of the erased items, their content
      // and label sealed (GV9 review, round 3), the rest of each record in
      // clear.
      ...(shredNow && sealsStore(adapter) && adapter.capabilities.native_history
        ? [
            `the store ${adapter.name}'s own history holds the erased items' versions with their content and label sealed under that key, so those no longer open, and their ids, times, provenance refs and hashes in clear, which only their erasure there reaches; the plane does not rewrite that history`,
          ]
        : []),
      ...(sealsStore(adapter)
        ? []
        : [
            `the store ${adapter.name} is not sealed by Engram: the shred does not reach its copies of the erased items (its own files, history or indexes), which only their deletion there reaches`,
          ]),
      ...(walKept
        ? [
            "the log's write-ahead log could not be truncated after the shred, since another connection was reading or the database refused it: until a later checkpoint it keeps the frames of the wrapped key and of what was redacted",
          ]
        : []),
      "under shred, an item's provenance ref and hash, its label (sensitivity and category, card GV9; sealed with the content in a sealing store, not in the log), the content hashes erase events keep, and content written before erasure.mode was shred are not sealed: earlier copies of them in the log are reached only by the redaction of the live log, those in a store's own history only by their erasure there, and each such hash, unsalted, confirms a guess of short or guessable content, which the shred does not change",
    );
  return {
    decision: "allow",
    reason,
    person,
    handover,
    erased: {
      items: [...ids].sort(),
      store_refs: deleted,
      store_failures: failures,
      left_in_store: [...leftInStore, ...stillLeft, ...unread],
      not_found_in_store: [...notFound, ...stillMissing],
      events_redacted: redactedEvents,
      explanation_rows: explanationRows,
      side_table_rows: sideRows,
    },
    not_reached,
    events,
    ...(unfinished.length > 0 ? { unfinished } : {}),
    ...(versions === null ? {} : { shredded: { versions } }),
  };
}

/**
 * Offboards a person (card E9.7): hands each role scope to its successor and
 * erases the person scope, returning the deletion report. Runs in the write
 * queue. An invalid actor, time or request is refused with InvalidCallError
 * before the log or the store is touched.
 */
export async function offboard(
  deps: PlaneDeps,
  actor: Actor,
  request: OffboardRequest,
  at: string,
  delegation: Delegation = {},
): Promise<DeletionReport> {
  // Card GV72: the person an older log names by an id no call takes any more,
  // whoever offboards them (a member of that name) or themself; no other id.
  const named = namedInLog(deps.db, request?.person);
  checkCall(actor, at, "offboard", named);
  const checked = checkRequest(request, named);
  const problem = delegationProblem("offboard", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  // Card E9.13: shred needs the key provider (InvalidCallError before
  // anything is touched), and the handle seals and opens with it.
  prepareSealing(deps, true);
  const progress: Progress = {};
  try {
    return await inWriteQueue(deps.db, () => run(deps, actor, checked, at, delegation, progress));
  } catch (e) {
    // Card GV69: what is erased stands, whatever kept the report from being made.
    if (progress.stands === undefined) throw e;
    // A connection lost at the report's own commit: whether it was made is not known.
    const unknown = e instanceof DbConnectionLostError && e.in_doubt;
    const account = `${progress.stands}; ${unknown ? "whether the report was made is not known" : `the report was not made, so ${checked.person} stays frozen`}: ${progress.next}`;
    if (!logUnavailable(e)) throw new UnreportedErasureError(account, e);
    e.stands = account;
    throw e;
  } finally {
    // Card GV4's review: every principal snapshot of this handle goes when
    // the offboarding ends, whatever it decided, so none holds what it erased
    // (each erase event drops them too, events.ts onReachMove).
    forgetPrincipalSnapshots(deps.db);
    // Card GV59d1: and every connection of this process lets go of the pages
    // of the log it had read (db/held-pages.ts).
    releasePages();
  }
}

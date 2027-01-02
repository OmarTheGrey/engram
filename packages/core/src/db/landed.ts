// What a call has recorded for good so far (card GV21's third review, B1 and
// B2). A connection lost after a call's commit loses the answer, not the act,
// and the error alone cannot tell the two apart: it knows of the statement it
// met. So each plane call and each served request runs in a landing: appendEvent
// notes every event it appends, and the outermost COMMIT that takes it lands
// it (transaction.ts); a rollback, or a commit whose outcome is not known,
// lands nothing. A loss that ends the call is told which events had landed
// (db/unavailable.ts `inLanding`), whatever method it is and whatever that
// method read after its commit, so no caller is told that an act failed that
// stands in the log. It is a record in memory: it decides nothing, appends
// nothing and runs no statement.
//
// Whose act (the fourth review). A request does more than its asker's act:
// before a read the server adopts its store's memories as the store's owner,
// and a sweep retires what has expired. The first version named every event but
// a sweep's, and so told eve that dana's store held something. An asker is now
// told of its own acts and of nothing else, whatever a request comes to do
// beside them; and nothing says that something was left out. An act is its own by
// the id it was made under. What is made under the asker's id and is not its act
// runs outside its landing (outsideLanding): the adoption of a store before a
// read, whose owner may be the one asking, in a role context of the same id too,
// whose timeline would not show it (card GV54, item 21).
import { AsyncLocalStorage } from "node:async_hooks";

/** What of an event says whose act it was. */
export interface Landed {
  id: string;
  actor: string;
  op: string;
  decision: string;
}

/** One call's landing: its asker, the events of the transaction open now, and those that committed. */
export interface Landing {
  /** Who the call is made as; undefined when that is not known, and then it is told of no event. */
  asker?: string;
  open: Landed[];
  landed: Landed[];
}

const running = new AsyncLocalStorage<Landing>();

/** Runs `fn` in a landing of `asker`'s own, or in the caller's when it runs in one, whose asker stands. */
export function withLanding<T>(asker: string | undefined, fn: (l: Landing) => T): T {
  const now = running.getStore();
  if (now !== undefined) {
    if (now.asker === undefined && asker !== undefined) now.asker = asker;
    return fn(now);
  }
  const own: Landing = { ...(asker === undefined ? {} : { asker }), open: [], landed: [] };
  return running.run(own, () => fn(own));
}

/**
 * Runs `fn` outside any call's landing: what it appends is the process's own
 * record (a policy or a membership change, a store adopted before a read),
 * whoever's id it is recorded under.
 */
export const outsideLanding = <T>(fn: () => T): T => running.exit(fn);

/** An event appended inside the transaction open now (events.ts). */
export function noteAppended({ id, actor, op, decision }: Landed): void {
  running.getStore()?.open.push({ id, actor, op, decision });
}

/** How many events the open transaction holds: where a savepoint, or the transaction, began. */
export const openMark = (): number => running.getStore()?.open.length ?? 0;

/** The transaction, or the savepoint begun at `mark`, was rolled back: its events are gone. */
export function undoOpen(mark: number): void {
  const l = running.getStore();
  if (l !== undefined && l.open.length > mark) l.open.length = mark;
}

/** The transaction begun at `mark` committed: its events stand. */
export function landOpen(mark: number): void {
  const l = running.getStore();
  if (l !== undefined && l.open.length > mark) l.landed.push(...l.open.splice(mark));
}

/**
 * The events of `l` from `from` on that its asker is told of: those it made
 * itself (or its import actor made for it), less a retirement or an eviction
 * under its name, which is what an act or a sweep of its brought about and may
 * be of an item kept from it (visible.ts droppedFor, card GV31).
 */
export function toldOf(l: Landing, from = 0): string[] {
  const { asker } = l;
  if (asker === undefined) return [];
  return l.landed
    .slice(from)
    .filter(
      (e) =>
        (e.actor === asker || e.actor === `import:${asker}`) &&
        !((e.op === "retire" || e.op === "evict") && e.decision === "allow"),
    )
    .map((e) => e.id);
}

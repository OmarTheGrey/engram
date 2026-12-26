// The plane's changes to its store (the review of card GV21). Every write and
// delete the plane makes in the store goes through these three, which first ask
// the log's handle whether it may still write (Db.fence): a server whose writer
// lease another server took is refused before it touches the store, not only
// at the commit, which comes after. A handle with no lease has no fence and
// pays nothing. A server deposed between the fence and the store's own change
// still makes that change; its commit is then refused, and the record is
// judged by the next adoption, as any record the log does not know is
// (docs/postgres.md). test/unit/plane/store-change.test.ts refuses a store
// change made anywhere else in core.
//
// And what is recorded when a store fails (recordedFailure): a deny naming the
// store, unless the failure is the log's own (db/unavailable.ts), which is no
// store failure and is passed on as it is.
import type { ConditionalDeleteOutcome, StoreRef } from "../adapter.ts";
import { logUnavailable } from "../db/unavailable.ts";
import type { PlaneDeps } from "../plane.ts";
import type { MemoryItem } from "../schema.ts";

type Deps = Pick<PlaneDeps, "db" | "adapter">;

/**
 * `change` of the store once the fence admits it: the store's own promise, so
 * a handle with no lease waits for nothing it did not wait for before.
 */
function fenced<T>(deps: Deps, change: () => Promise<T>): Promise<T> {
  try {
    deps.db.fence?.();
  } catch (e) {
    return Promise.reject(e);
  }
  return change();
}

/** `adapter.write`, by a handle that may still write the log. */
export function storeWrite(deps: Deps, item: MemoryItem): Promise<StoreRef> {
  return fenced(deps, () => deps.adapter.write(item));
}

/** `adapter.delete`, by a handle that may still write the log. */
export function storeDelete(deps: Deps, ref: StoreRef): Promise<void> {
  return fenced(deps, () => deps.adapter.delete(ref));
}

/** `adapter.deleteIf` when the store has one, by a handle that may still write the log; else undefined. */
export function storeDeleteIf(
  deps: Deps,
): ((ref: StoreRef, expected: string) => Promise<ConditionalDeleteOutcome>) | undefined {
  const { adapter } = deps;
  if (adapter.deleteIf === undefined) return undefined;
  return (ref, expected) =>
    fenced(deps, () => (adapter as Required<typeof adapter>).deleteIf(ref, expected));
}

/**
 * The error to throw after a store failure `e` that `record` records. A log
 * that cannot answer is no store failure: nothing is recorded, and its own
 * error, which says whether its commit is in doubt, is thrown untouched. A
 * record that fails leaves the failure it was about to be thrown.
 */
export function recordedFailure(e: unknown, record: () => unknown): unknown {
  if (logUnavailable(e)) return e;
  try {
    record();
  } catch {
    // the log could not take the record; `e` is what happened
  }
  return e;
}

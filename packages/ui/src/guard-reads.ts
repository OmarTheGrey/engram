// Which of the viewer's reads were guards (card GV24's recheck): the overview
// counts them apart, since a guard is what an assistant was given before it
// answered and a plain read is not. The plane marks a guard's read in its
// reason; core's readGuard reads the mark, and is too large to ship to a
// browser, so this looks for the same mark, and packages/ui/test/charts.test.ts
// holds the two equal over every form of it. It counts, and decides nothing.
import { type byOp, type Opened, outcomeOf, tally } from "@engram/view";
import type { MemoryEvent } from "./api/index.ts";

/** The mark a guard's read carries: `; guard`, at the reason's end or before another clause. */
const GUARD_MARK = /; guard(?:;|$)/;

export const isGuardRead = (e: Pick<MemoryEvent, "op" | "reason">): boolean =>
  e.op === "read" && GUARD_MARK.test(e.reason);

/** Acts by operation, the guards in a row of their own. */
export const byOperation = (
  events: readonly MemoryEvent[],
  opened: Opened,
): ReturnType<typeof byOp> =>
  tally(
    events.map((e) => ({ key: isGuardRead(e) ? "guard" : e.op, outcome: outcomeOf(e, opened) })),
  );

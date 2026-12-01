// The policy options nothing builds yet (card E2.14 of the second absorb
// plan, ADR 0002's decision D2), and the one check every reader of a policy
// applies. The loader (policy/load.ts) refuses a document that sets one, at
// its line; a reader handed an already-parsed policy object (Plane.simulate's
// candidate, which the HTTP simulate route takes from a request body, and
// exportCedar) refuses it through `notBuiltOptions`, so no path runs or
// exports an option the plane would silently ignore. Pure: no I/O.
//
// Built since: procedures.safety_scan (card D5, lint/procedural.ts), and
// erasure.mode (card E9.13, crypto/sealed.ts), the last row. The table and
// the check stay, empty, for the next option a schema card adds unbuilt.
import type { Policy } from "../schema.ts";

/**
 * Each option with the card that builds it. Absent is the only value
 * accepted until then: every present value is refused, `off` too, and an
 * empty container (`procedures: {}`) holds every option absent. Each card
 * deletes its own row when it lands, with a loader test.
 */
export const NOT_BUILT_YET: readonly { path: readonly string[]; card: string }[] = [];

/** One option a policy sets that nothing builds yet. */
export interface NotBuiltOption {
  path: string[];
  card: string;
  message: string;
}

/**
 * The options `policy` sets that nothing builds yet, in the table's order;
 * empty when none. `table` is NOT_BUILT_YET; a test passes its own, since the
 * shared table is empty (card E9.13's review, E9.13-9).
 */
export function notBuiltOptions(
  policy: Policy,
  table: readonly { path: readonly string[]; card: string }[] = NOT_BUILT_YET,
): NotBuiltOption[] {
  const out: NotBuiltOption[] = [];
  for (const { path, card } of table) {
    const value = path.reduce<unknown>(
      (node, seg) =>
        node !== null && typeof node === "object"
          ? (node as Record<string, unknown>)[seg]
          : undefined,
      policy,
    );
    if (value === undefined) continue;
    out.push({
      path: [...path],
      card,
      message: `${path.join(".")} is not built yet: card ${card} builds it; until then leave it out (absent is today's behaviour)`,
    });
  }
  return out;
}

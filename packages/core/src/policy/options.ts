// The policy options nothing builds yet (card E2.14 of the second absorb
// plan, ADR 0002's decision D2), and the one check every reader of a policy
// applies. The loader (policy/load.ts) refuses a document that sets one, at
// its line; a reader handed an already-parsed policy object (Plane.simulate's
// candidate, which the HTTP simulate route takes from a request body, and
// exportCedar) refuses it through `notBuiltOptions`, so no path runs or
// exports an option the plane would silently ignore. Pure: no I/O.
//
// Built since: procedures.safety_scan (card D5, lint/procedural.ts), and
// erasure.mode (card E9.13, crypto/sealed.ts), the last of card E2.14's rows;
// confirmation (card TW8, policy/confirm.ts), the first of card TW39's;
// procedures.person_content (card TW42, distill/person-content.ts).
//
// Card TW39 of the Twin plan (ADR 0063) refilled the table with the four
// options that plan's cards read. `confirmation`, `purposes` and
// `offboarding` were refused as whole blocks, an empty one too: an empty
// `offboarding: {}` would already mean a thirty-day redirect window (card
// TW28), and each block's content is the option. Card GV9 added the four
// options of the `sensitivity` block, each refused at its own key. Card GV10
// built three of those and `purposes` but for its `forbid` entries.
import type { Policy } from "../schema.ts";

/**
 * Each option with the card that builds it. Absent is the only value
 * accepted until then: every present value is refused, `off` too, and an
 * empty container (`procedures: {}`) holds every option absent. Each card
 * deletes its own row when it lands, with a loader test.
 */
export const NOT_BUILT_YET: readonly { path: readonly string[]; card: string }[] = [
  // Purpose binding of reads (ADR 0063, decision 13): card GV10 built
  // `purposes.list` and `purposes.reach` (policy/clearance.ts); the forbid
  // entries, and the no-evaluation rule with them, stay card TW20's.
  { path: ["purposes", "forbid"], card: "TW20" },
  // The leaver's notice, redirect window and completing actors (ADR 0063, decision 13).
  { path: ["offboarding"], card: "TW28" },
  // Card GV9 (ADR 0072, decisions 10 and 12; ADR 0073, decision 30): the
  // sensitivity block, refused option by option, so an empty block holds
  // every option absent. Card GV10 built the categories, defaults and
  // clearances (policy/clearance.ts); GV11 builds the labellers.
  { path: ["sensitivity", "labellers"], card: "GV11" },
];

/** One option a policy sets that nothing builds yet. */
export interface NotBuiltOption {
  path: string[];
  card: string;
  message: string;
}

/**
 * The options `policy` sets that nothing builds yet, in the table's order;
 * empty when none. `table` is NOT_BUILT_YET; a test may pass its own (card
 * E9.13's review, E9.13-9, written while the shared table was empty).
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

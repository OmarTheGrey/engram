// Acts grouped by the rule each cites (card GV24): the row's name is the
// policy id as the plane gave it, drawn and never read for a meaning, so no
// decision is made on it (AGENTS.md rule 1). It lives here and not in
// @engram/view, whose code the terminal interface shares under a guard that
// lets no decision text be anything but drawn (packages/cli/test/tui/
// no-policy.test.ts).
import { type Breakdown, type Opened, outcomeOf, tally } from "@engram/view";
import type { MemoryEvent } from "./api/index.ts";

/** Counts by the rule (policy id) each event cites, a held write apart from the allowed ones. */
export const byRule = (events: readonly MemoryEvent[], opened: Opened): Breakdown[] =>
  tally(events.map((e) => ({ key: e.policy_id, outcome: outcomeOf(e, opened) })));

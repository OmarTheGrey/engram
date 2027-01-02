// The viewer's acts as the dashboards count them, and grouped by the rule
// each cites (cards GV24 and GV59d4): the policy id is drawn as the plane gave
// it, or told equal to another event's, and never read for a meaning, so no
// decision is made on it (AGENTS.md rule 1). They live here and not in
// @engram/view, whose code the terminal interface shares under a guard that
// lets no decision text be anything but drawn (packages/cli/test/tui/
// no-policy.test.ts).
import { type Acts, type Breakdown, type EventsCounts, tally } from "@engram/view";
import type { MemoryEvent } from "./api/index.ts";

const alike = (
  e: Pick<MemoryEvent, "op" | "decision" | "policy_id" | "actor" | "scope_from" | "scope_to">,
) => JSON.stringify([e.op, e.decision, e.policy_id, e.actor, e.scope_from, e.scope_to]);

/**
 * The viewer's events as every dashboard counts them: each kind the server
 * counted, less the writes among it that opened a request, which are held.
 * `held` is those writes, of the viewer's own timeline (heldAmong), or null
 * while the queue has not said which they are, and then none is told apart.
 */
export function actsOf(counts: EventsCounts, held: readonly MemoryEvent[] | null): Acts[] {
  const apart = new Map<string, number>();
  for (const e of held ?? []) apart.set(alike(e), (apart.get(alike(e)) ?? 0) + 1);
  return counts.rows.flatMap(({ decision, ...row }) => {
    const n = Math.min(row.n, apart.get(alike({ ...row, decision })) ?? 0);
    return [
      { ...row, outcome: decision as string, n: row.n - n },
      { ...row, outcome: "held", n },
    ].filter((a) => a.n > 0);
  });
}

/** Counts by the rule (policy id) each event cites, a held write apart from the allowed ones. */
export const byRule = (acts: readonly Acts[]): Breakdown[] =>
  tally(acts.map((a) => ({ key: a.policy_id, outcome: a.outcome, n: a.n })));

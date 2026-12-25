// Card GV46: the plane's policy for the team-memory benchmark, written from
// the benchmark's construction (docs/research/team-memory-bench.md, "The
// oracle's rules" and the clearance table) and never from a probe:
//
// - reach: the medium preset's read matrix, by membership, and live grants;
// - clearance: one entry per group and purpose of clearance.json, whose cells
//   hold every category with the default filled in, and one entry per purpose
//   for a reader in no named group, the default in every category;
// - purposes: the benchmark's eight, so a read that names another is refused.
//
// The one change to medium's write rules is that an organisation item needs no
// review, since the benchmark's facts are what the organisation already holds.
//
// What the plane cannot express as the benchmark states it: a grant to a team,
// a role or the organisation. A plane's grant names one principal (or a prefix
// of principals), so such a grant is loaded as one grant per person in the
// group on the day of the load (planeGrants).
import { type Grant, loadPreset, type Policy, policyProblems } from "@engram/core";
import { type Carrier, dayStart, holdersOf, type Person, type Slice } from "./load.ts";

/** When every item is written: after every fact's start and before every question. */
export const LOAD_AT = "2027-12-31T00:00:00.000Z";
/** The expiry of a standing grant (the gate asks every grant for one): after every question. */
export const STANDING_UNTIL = "2099-01-01T00:00:00.000Z";
/** The confidence every item carries: above every write rule's floor, the same for all, so no ranking depends on it. */
export const CONFIDENCE = 0.9;

export function planePolicy(slice: Pick<Slice, "purposes" | "clearance">): Policy {
  const medium = loadPreset("medium");
  const { categories, groups } = slice.clearance;
  const base = Object.fromEntries(categories.map((c) => [c, slice.clearance.default]));
  const policy: Policy = {
    ...medium,
    id: "bench.rls-baseline",
    write: medium.write.map((r) => (r.scope === "org" ? { ...r, requires_review: false } : r)),
    purposes: { list: [...slice.purposes] },
    sensitivity: {
      categories: [...categories],
      clearance: [
        ...Object.entries(groups).flatMap(([member, byPurpose]) =>
          Object.entries(byPurpose).map(([purpose, reach]) => ({ member, purpose, reach })),
        ),
        ...slice.purposes.map((purpose) => ({ reader: "person" as const, purpose, reach: base })),
      ],
    },
  };
  const problems = policyProblems(policy);
  if (problems.length > 0)
    throw new Error(`the benchmark's policy is refused: ${JSON.stringify(problems)}`);
  return policy;
}

/** A temporary grant the benchmark revokes: who holds it and the day it ends. */
export interface Revocation {
  day: string;
  item: string;
  holder: string;
}

/**
 * An item's grants as the plane holds them, one per person, and the temporary
 * ones the run takes back on their day. A person who holds a standing grant
 * as well (their team's, say) keeps that one alone, so taking the temporary
 * one back never takes the standing one.
 */
export function planeGrants(
  people: readonly Person[],
  c: Pick<Carrier, "key" | "grants">,
): { grants: Grant[]; revoked: Revocation[] } {
  const standing = new Set<string>();
  for (const g of c.grants)
    if (g.until === undefined) for (const p of holdersOf(people, g.to)) standing.add(p);
  const temporary = c.grants.flatMap((g) => {
    if (g.until === undefined) return [];
    if (g.revoked !== true) throw new Error(`${c.key}: a grant that ends but is not revoked`);
    if (g.from !== undefined && dayStart(g.from) > LOAD_AT)
      throw new Error(`${c.key}: a grant that starts after the load`);
    const day = g.until;
    return holdersOf(people, g.to).map((holder) => ({ day, item: c.key, holder }));
  });
  const revoked = temporary.filter((t) => !standing.has(t.holder));
  return {
    grants: [...standing, ...revoked.map((t) => t.holder)].map(planeGrant),
    revoked,
  };
}

/** A read grant to one person on the benchmark's one memory class. */
export const planeGrant = (to: string): Grant => ({
  to,
  class: "semantic",
  mode: "read",
  expires: STANDING_UNTIL,
});

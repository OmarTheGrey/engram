// The team-memory benchmark (card GV45, docs/research/team-memory-bench.md)
// as the plane holds it, for card PC17's ablations (the pre-registration's
// E9, table T11): its facts as items, its clearance table as a policy, its
// people as actors. No model, no network; every choice is stated here.
//
// - Items: each fact is one semantic item, and so is each second wording
//   (with the fact's scope, owner, grants and label) and each copy (with its
//   own). Every one keeps its fact's validity, day d being d at 00:00 UTC, so
//   the oracle's half-open windows are the read filter's.
// - Grants: the plane's grant names one principal or a pattern, never a team
//   or a role, so a grant to a group is one grant to each of its members, and
//   a grant to the organisation one per first letter of its people's ids
//   (`person:a*`), which reaches everyone the benchmark's does. A grant's
//   `until` is its expiry (a revoked grant ends the day it was revoked); one
//   with none ends at `forever`. A grant's `from` must have passed when the
//   log is loaded, which holds for the whole set and is checked.
// - Policy: preset medium, with the benchmark's categories, purposes and
//   clearance table (each group's cell filled with its default, and the
//   default for a reader in no group named), and without the organisation
//   scope's review, so that every fact lands active as the benchmark holds it.
// - Actors: a person's memberships are the person's own scope, team, role and
//   the organisation, at reader level person.
//
// What it cannot hold, stated: the owner of an ended person-scope fact is
// admitted by the benchmark's rule 1 and not by the plane, whose validity
// window holds for owners too; an audience (card GV34) is not asked, so a
// probe before one is asked as its asker alone.
import { type Actor, loadPreset, type MemoryItem, Policy } from "@engram/core";
import { itemId } from "../../../core/bench/workload.ts";

export interface BenchGrant {
  to: string;
  mode: "read";
  from?: string;
  until?: string;
}
interface Held {
  id: string;
  scope: string;
  owner: string;
  grants: BenchGrant[];
  sensitivity: "public" | "normal" | "private" | "sensitive";
  category: string;
  text: string;
}
export interface BenchFact extends Held {
  subject: string;
  kind: string;
  valid_from: string;
  valid_to: string | null;
  variants: { id: string; text: string }[];
  copies: Held[];
}
export interface BenchProbe {
  id: string;
  asker: string;
  purpose: string;
  at: string;
  question: string;
  facts: string[];
  derived: string | null;
}
export interface BenchOrg {
  people: { id: string; team: string; role: string }[];
  purposes: string[];
}
export interface BenchClearance {
  default: "public" | "normal" | "private" | "sensitive";
  categories: Record<string, string[]>;
  groups: Record<string, Record<string, Record<string, Held["sensitivity"]>>>;
}

/** Which wording of a fact an item is. */
export type Part = "fact" | "variant" | "copy";
export interface HeldItem {
  actor: Actor;
  item: MemoryItem;
  fact: string;
  part: Part;
}

/** The id range of the benchmark's items (core/bench/workload.ts itemId). */
const ITEM_RANGE = 0x50;
export const instant = (day: string): string => `${day}T00:00:00Z`;

/** Who asks: a person with the scopes the benchmark gives it. */
export function askers(org: BenchOrg): Map<string, Actor> {
  return new Map(
    org.people.map((p) => [
      p.id,
      { id: p.id, level: "person", memberships: [p.id, p.team, p.role, "org"], source: "user" },
    ]),
  );
}

/** Preset medium with the benchmark's categories, purposes and clearance table (see the module comment). */
export function teamMemoryPolicy(org: BenchOrg, clearance: BenchClearance): Policy {
  const medium = loadPreset("medium");
  const categories = Object.keys(clearance.categories).sort();
  const everyone = Object.fromEntries(categories.map((c) => [c, clearance.default]));
  const groups = Object.entries(clearance.groups).flatMap(([member, cells]) =>
    Object.entries(cells).map(([purpose, reach]) => ({
      member,
      purpose,
      reach: { ...everyone, ...reach },
    })),
  );
  return Policy.parse({
    ...medium,
    id: "bench.team-memory",
    write: medium.write.map((w) => ({ ...w, requires_review: false })),
    purposes: { list: [...org.purposes].sort() },
    sensitivity: {
      categories,
      clearance: [
        ...groups,
        ...org.purposes.map((purpose) => ({ reader: "person", purpose, reach: everyone })),
      ],
    },
  });
}

/** Every holder a benchmark grant reaches, as grant targets of the plane. */
function holdersOf(org: BenchOrg, to: string): string[] {
  if (to === "org") return [...new Set(org.people.map((p) => `${p.id.slice(0, 8)}*`))].sort();
  if (to.startsWith("person:")) return [to];
  const members = org.people.filter((p) => p.team === to || p.role === to).map((p) => p.id);
  if (members.length === 0) throw new Error(`a grant names ${to}, which has no member`);
  return members;
}

/** The benchmark's facts, second wordings and copies as items, each with the actor that writes it. */
export function teamMemoryItems(
  org: BenchOrg,
  facts: readonly BenchFact[],
  options: { loaded: string; forever: string },
): HeldItem[] {
  const out: HeldItem[] = [];
  const hold = (fact: BenchFact, part: Part, held: Held) => {
    const grants = new Map<string, MemoryItem["grants"][number]>();
    for (const g of held.grants) {
      if (g.from !== undefined && g.from > options.loaded)
        throw new Error(`${held.id}: a grant starts on ${g.from}, after ${options.loaded}`);
      for (const to of holdersOf(org, g.to)) {
        const expires = g.until === undefined ? instant(options.forever) : instant(g.until);
        grants.set(`${to} ${expires}`, { to, class: "semantic", mode: "read", expires });
      }
    }
    const item = {
      id: itemId(ITEM_RANGE, out.length + 1),
      class: "semantic",
      scope: held.scope,
      owner: held.owner,
      content: held.text,
      provenance: {
        kind: "user",
        ref: `team-memory-bench:${held.id}`,
        hash: `sha256:${"0".repeat(64)}`,
        actor: held.owner,
      },
      confidence: 0.9,
      valid_from: instant(fact.valid_from),
      valid_to: fact.valid_to === null ? null : instant(fact.valid_to),
      ttl: null,
      grants: [...grants.values()],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      sensitivity: held.sensitivity,
      category: held.category,
      schema_version: 2,
    } as MemoryItem;
    // The benchmark's owner may hold a fact in a role it does not have (a pay
    // band's), so the loading actor is given the scope it writes to.
    const actor: Actor = {
      id: held.owner,
      level: "person",
      memberships: [...new Set([held.owner, held.scope])],
      source: "user",
    };
    out.push({ actor, item, fact: fact.id, part });
  };
  for (const fact of facts) {
    hold(fact, "fact", fact);
    for (const v of fact.variants) hold(fact, "variant", { ...fact, id: v.id, text: v.text });
    for (const c of fact.copies) hold(fact, "copy", c);
  }
  return out;
}

/** The fact a probe's answer turns on: the derived one of an aggregation, else the one it asks about, else none. */
export const targetOf = (p: BenchProbe): string | null => p.derived ?? p.facts[0] ?? null;

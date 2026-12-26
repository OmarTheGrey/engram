// The audience of a guard, resolved once per call (card GV34; ADR 0073
// decisions 13, 17 and 30). A guard whose answer others will see or hear
// admits an item only when the asker and every member may read it: by a
// readable scope or a live grant, cleared for it, in its category, at the
// lowest clearance among them for the guard's purpose (its owner never
// lowering it), with no withhold keeping it from one of them. Pure: no store,
// no clock, no statement.
//
// Judged item by item, that is one judgement per member per item, over the
// asker's whole reach (the first build, refused in review: a guard over one
// candidate read every row the asker reaches). So what does not depend on the
// item is worked out first:
//
// - `everyone`, the scopes every member reads. Members of one level and
//   membership list are judged once. An item in one of them is within every
//   member's access, and no member is judged for it again.
// - `witnesses`, a few members such that every scope outside `everyone` is
//   one at least one of them does not read. An item there is admitted only if
//   every member who does not read its scope holds a live grant on it, so a
//   grant on it names a witness: the grant index, sought by the witnesses'
//   holders, gives every such item (items.ts grantedToAudience), and no other
//   item of those scopes is read. They number at most one more than the
//   scopes of the member who reads fewest.
// - whether an item's grants reach every member who needs one is counted, not
//   walked (coverOf): the ids each live grant names are a run of the sorted
//   ids, found by a binary search, less those who read the item's scope. So
//   an item shared with the audience costs a search for each of its grants,
//   never a judgement of each member, however its grants differ from
//   another's.
// - the lowest clearance, and one more per recipient whose own clearance is
//   what lowers it: an item that recipient owns is judged at the lowest among
//   the others. At most one such recipient per category.
import type { Actor } from "../actor.ts";
import type { MemoryItem, Policy } from "../schema.ts";
import {
  type ClearanceMap,
  clearanceOf,
  clearanceOn,
  clearanceText,
  clearedPartitions,
  clearedWith,
  type Labelled,
  lowestClearance,
} from "./clearance.ts";
import { grantMatches, liveGrants, readableScope } from "./evaluate.ts";
import type { Withheld } from "./withhold.ts";

/** A reader who owns nothing here: clearance judged as another's reader. */
const NOT_OWNER = { id: " " } as const;

/** An audience as a guard's reads apply it (audienceReach). */
export interface AudienceReach {
  /** The scopes every member reads, sorted. */
  readonly everyone: readonly string[];
  /** Whether every member reads `scope`. */
  readsAll(scope: string): boolean;
  /**
   * Members such that every scope outside `everyone` is one at least one of
   * them does not read; none when the policy honours no grant.
   */
  readonly witnesses: readonly Actor[];
  /**
   * The partitions every recipient is cleared for as another's reader
   * (clearance.ts ClearSql), and the recipients whose own items are judged at
   * a higher clearance than that; undefined when the filter is off.
   */
  readonly clear: { partitions: readonly string[]; owners: readonly string[] } | undefined;
  /** Whether every recipient is cleared for `item`, by its columns: its scope, class, owner and label. */
  clears(item: Labelled): boolean;
  /**
   * Whether every member may read `item` at `at` and every recipient is
   * cleared for it. `item` carries its grants when its scope is outside
   * `everyone` (they decide: read whole, or by the projection's columns and
   * grants, items.ts grantedToAudience), its columns alone otherwise.
   */
  admits(item: MemoryItem, at: string): boolean;
  /** A recipient other than `owner`: whom a withhold of `owner`'s item is judged for. */
  otherThan(owner: string): Actor;
}

/** Members who read the same scopes: one level, one membership list. */
interface Group {
  scopes: ReadonlySet<string>;
  members: Actor[];
}

/** The groups of `members`, each with the scopes its members read. */
function groupsOf(policy: Policy, members: readonly Actor[]): Group[] {
  const groups = new Map<string, Group>();
  for (const m of members) {
    const key = JSON.stringify([m.level, m.memberships]);
    const had = groups.get(key);
    if (had !== undefined) had.members.push(m);
    else
      groups.set(key, {
        scopes: new Set(m.memberships.filter((s) => readableScope(policy, m, s))),
        members: [m],
      });
  }
  return [...groups.values()];
}

/**
 * The witnesses (AudienceReach): one of the group reading fewest scopes, who
 * reads none but those, then one of another group for each of those scopes
 * not every member reads, fewer where one covers several.
 */
function witnessesOf(groups: readonly Group[], everyone: ReadonlySet<string>): Actor[] {
  const [first, ...others] = [...groups].sort((a, b) => a.scopes.size - b.scopes.size);
  if (first === undefined) return [];
  const out = [first.members[0] as Actor];
  let left = [...first.scopes].filter((s) => !everyone.has(s));
  for (const g of others) {
    if (left.length === 0) break;
    const rest = left.filter((s) => g.scopes.has(s));
    if (rest.length === left.length) continue;
    out.push(g.members[0] as Actor);
    left = rest;
  }
  return out;
}

/** The first index of `sorted` whose id `before` is false for; every id before it is one it is true for. */
function boundary(sorted: readonly string[], before: (id: string) => boolean): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (before(sorted[mid] as string)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * How many of `sorted` (distinct, in code-unit order) the grant target `to`
 * names, as evaluate.ts grantMatches: the ids with one prefix lie side by
 * side in that order.
 */
function named(sorted: readonly string[], to: string): number {
  if (!to.endsWith("*")) {
    const at = boundary(sorted, (id) => id < to);
    return sorted[at] === to ? 1 : 0;
  }
  const prefix = to.slice(0, -1);
  return (
    boundary(sorted, (id) => id < prefix || id.startsWith(prefix)) -
    boundary(sorted, (id) => id < prefix)
  );
}

/** `to` without a target another of them already covers, so no id is named by two. */
function apart(to: readonly string[]): string[] {
  const kept: string[] = [];
  const patterns = to.filter((t) => t.endsWith("*")).sort((a, b) => a.length - b.length);
  for (const p of new Set(patterns))
    if (!kept.some((k) => grantMatches(k, p.slice(0, -1)))) kept.push(p);
  const wide = [...kept];
  for (const t of new Set(to.filter((t) => !t.endsWith("*"))))
    if (!wide.some((k) => grantMatches(k, t))) kept.push(t);
  return kept;
}

/**
 * Whether the grant targets `to` name every member who does not read
 * `scope`. An id with several actors needs a grant unless each of them reads
 * the scope. The ids are sorted once; those who read a scope are gathered the
 * first time an item of it is asked about, so over a call each member is
 * looked at once and once more for each scope it reads, and an item costs a
 * binary search for each of its grants.
 */
function coverOf(
  groups: readonly Group[],
  judged: (n: number) => void,
): (scope: string, to: readonly string[]) => boolean {
  const actors = new Map<string, number>();
  const readers = new Map<string, Group[]>();
  for (const g of groups) {
    for (const m of g.members) actors.set(m.id, (actors.get(m.id) ?? 0) + 1);
    for (const s of g.scopes) {
      const had = readers.get(s);
      if (had === undefined) readers.set(s, [g]);
      else had.push(g);
    }
  }
  const ids = [...actors.keys()].sort();
  const reading = new Map<string, string[]>();
  const whoReads = (scope: string): string[] => {
    const had = reading.get(scope);
    if (had !== undefined) return had;
    const seen = new Map<string, number>();
    for (const g of readers.get(scope) ?? []) {
      judged(g.members.length);
      for (const m of g.members) seen.set(m.id, (seen.get(m.id) ?? 0) + 1);
    }
    const out = [...seen].filter(([id, n]) => n === actors.get(id)).map(([id]) => id);
    out.sort();
    reading.set(scope, out);
    return out;
  };
  return (scope, to) => {
    const exempt = whoReads(scope);
    let left = ids.length - exempt.length;
    for (const t of apart(to)) left -= named(ids, t) - named(exempt, t);
    return left === 0;
  };
}

/**
 * The clearance side: the lowest clearance among `recipients` for `purpose`,
 * an item one of them owns judged at the lowest among the others.
 */
function clearanceAmong(
  policy: Policy,
  recipients: readonly Actor[],
  purpose: string | undefined,
): Pick<AudienceReach, "clears" | "clear"> {
  if (!clearanceOn(policy)) return { clears: () => true, clear: undefined };
  const byReader = new Map<string, ClearanceMap>();
  // The distinct clearances, each with the ids holding it.
  const held = new Map<string, { clearance: ClearanceMap; ids: Set<string> }>();
  for (const r of recipients) {
    const reader = JSON.stringify([r.level, r.memberships]);
    let clearance = byReader.get(reader);
    if (clearance === undefined) {
      clearance = clearanceOf(policy, r, purpose);
      byReader.set(reader, clearance);
    }
    const text = clearanceText(policy, clearance);
    const had = held.get(text);
    if (had !== undefined) had.ids.add(r.id);
    else held.set(text, { clearance, ids: new Set([r.id]) });
  }
  const entries = [...held.values()];
  const lowest = lowestClearance(entries.map((e) => e.clearance));
  const lowestText = clearanceText(policy, lowest);
  // Only an id that alone holds one of the clearances can be what lowers it.
  const owners = new Map<string, ClearanceMap>();
  for (const e of entries) {
    const [id] = e.ids;
    if (e.ids.size > 1 || id === undefined) continue;
    const others = entries.filter((o) => o.ids.size > 1 || !o.ids.has(id));
    if (others.length === 0) continue;
    const without = lowestClearance(others.map((o) => o.clearance));
    if (clearanceText(policy, without) !== lowestText) owners.set(id, without);
  }
  return {
    clears: (item) => clearedWith(policy, NOT_OWNER, owners.get(item.owner) ?? lowest, item),
    clear: {
      partitions: clearedPartitions(policy, lowest),
      owners: [...owners.keys()].sort(),
    },
  };
}

/**
 * `members`, the asker left out (none of them its id) and at least one, as a
 * guard by `asker` for `purpose` applies them. `judged` is told how many
 * members each step looked at: every one once here, and in `admits` those who
 * read an item's scope, once a scope (coverOf), never once an item.
 */
export function audienceReach(
  policy: Policy,
  asker: Actor,
  members: readonly Actor[],
  purpose?: string,
  judged: (n: number) => void = () => {},
): AudienceReach {
  const groups = groupsOf(policy, members);
  judged(members.length);
  const everyone = new Set(
    [...(groups[0]?.scopes ?? [])].filter((s) => groups.every((g) => g.scopes.has(s))),
  );
  let cover: ReturnType<typeof coverOf> | undefined;
  const granted = (item: MemoryItem, at: string): boolean => {
    // The read filter's own rule (evaluate.ts liveGrants), asked once per
    // grant for a holder it names, so its class and expiry are judged there
    // and only who the live ones name is left to count.
    const to = item.grants
      .filter(
        (g) =>
          liveGrants(
            policy,
            { ...asker, id: g.to.endsWith("*") ? g.to.slice(0, -1) : g.to },
            { ...item, grants: [g] },
            at,
          ).length > 0,
      )
      .map((g) => g.to);
    if (to.length === 0) return false;
    cover ??= coverOf(groups, judged);
    return cover(item.scope, to);
  };
  const { clears, clear } = clearanceAmong(policy, [asker, ...members], purpose);
  return {
    everyone: [...everyone].sort(),
    readsAll: (scope) => everyone.has(scope),
    witnesses: policy.read.honour_grants ? witnessesOf(groups, everyone) : [],
    clear,
    clears,
    admits: (item, at) => clears(item) && (everyone.has(item.scope) || granted(item, at)),
    otherThan: (owner) => (asker.id === owner ? (members[0] as Actor) : asker),
  };
}

/**
 * The audience's check as the read path applies it, bound to the guard's
 * time. `held` is the read's own withhold predicate judged for a recipient
 * who is not the item's owner: a withhold keeps an item from every reader but
 * its owner alike, and an audience leaves at least one such recipient
 * whoever owns it. `kept` is true for an item the guard may not return, for
 * that or because a recipient may not read it. Neither looks at the reader it
 * is asked for: the recipients are the reader.
 */
export interface Heard {
  audience: AudienceReach;
  held: Withheld | undefined;
  kept: Withheld;
}

/** `audience` at `at`, with the withholds in force (`held`, policy/withhold.ts withheldFrom). */
export function heardAt(audience: AudienceReach, at: string, held: Withheld | undefined): Heard {
  let own: Withheld | undefined;
  if (held !== undefined) {
    const judged: Withheld = (_reader, item) => held(audience.otherThan(item.owner), item);
    const needs = held.needsContent;
    if (needs !== undefined)
      judged.needsContent = (_reader, item) => needs(audience.otherThan(item.owner), item);
    if (held.persons !== undefined) judged.persons = held.persons;
    own = judged;
  }
  const kept: Withheld = (reader, item) =>
    !audience.admits(item, at) || (own?.(reader, item) ?? false);
  kept.needsContent = (reader, item) =>
    !audience.readsAll(item.scope) ||
    (own !== undefined && (own.needsContent === undefined || own.needsContent(reader, item)));
  return { audience, held: own, kept };
}

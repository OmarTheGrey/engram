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
   * cleared for it. `item` is read whole when its scope is outside `everyone`
   * (its grants decide), by its columns otherwise.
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
 * members each step looked at: every one once here, and in `admits` those it
 * asked a grant of, until one held none.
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
  const granted = (item: MemoryItem, at: string): boolean => {
    // The read filter's own rule (evaluate.ts liveGrants), asked once per
    // grant for a holder it names, so its class and expiry are judged there
    // and each member is then only looked up.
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
    const exact = new Set(to);
    const prefixes = to.filter((t) => t.endsWith("*"));
    let n = 0;
    const all = groups.every(
      (g) =>
        g.scopes.has(item.scope) ||
        g.members.every((m) => {
          n++;
          return exact.has(m.id) || prefixes.some((p) => grantMatches(p, m.id));
        }),
    );
    judged(n);
    return all;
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

// Clearance (card GV10; ADR 0072 decisions 4, 8 and 12; ADR 0073 decisions
// 1, 2 and 30): the read filter's sensitivity check, pure. An item carries a
// stated level and category (card GV9's fields, absent on a version 1
// record); a policy declares its categories, a default level and category per
// scope level and class, and a clearance per group, purpose and category.
//
// - The effective level: the highest of the item's stated level and the
//   policy's default for its scope level and class (`sensitivity.defaults`,
//   else `normal`), so a label stated below the default changes nothing.
//   Card GV11 puts a recorded override first.
// - The effective category: the stated one, else the default's, else
//   `general`. A policy without `categories` declares `general` alone.
// - The clearance of a reader for a purpose: for each declared category, the
//   highest level it reaches. The entries for the read's purpose are read (an
//   entry with no purpose applies to reads that declare none); among them the
//   entries naming a group the reader is a member of (`member`) decide, each
//   category at the highest any of them reaches; with none, the entry for
//   the reader's level (`reader`). A category no chosen entry names is
//   reached at no level. A policy without `sensitivity.clearance` gives every
//   reader every category at `sensitive`. A purpose's reach
//   (`purposes.reach`) is a ceiling on that clearance, in its category where
//   an entry names one and in every category where it names none, and never
//   raises it.
// - The check: the owner always reads its own item (a clearance keeps an item
//   from readers other than its owner, as a withhold does, ADR 0069); anyone
//   else reads it only when its effective category is declared and the
//   reader's clearance in that category is at least its effective level. An
//   item whose stored category the policy no longer declares is admitted to
//   no reader but its owner (fail closed).
//
// The filter acts only under a policy that sets `sensitivity.clearance` or
// `purposes.reach` (clearanceOn); without either, nothing here is asked and
// every read decides as before the card. An item the check refuses is out of
// its reader's reach, as a withheld item is (ADR 0069, decision 4): not a
// candidate, not counted in `filtered`, its id unknown to a by-id read,
// who-can-read and explain-absent. So the read path applies it through the
// same predicate shape (policy/withhold.ts Withheld).
//
// The audience (card GV34; ADR 0073 decisions 17 and 30): a guard whose
// answer others will see or hear names them, and an item is admitted only
// when the asker and every member may read it, its clearance judged, in the
// item's category, at the lowest clearance among them for the guard's
// purpose (lowestClearance, clearedForAudience). The owner of an item never
// lowers it, as above. audienceFilter is that check in the withhold's shape,
// composed with the others, so an item the audience excludes is out of the
// guard's reach as a withheld one is.
import type { Actor } from "../actor.ts";
import type { MemoryItem, Policy, SensitivityLevel } from "../schema.ts";
import { readableAt, readableScope, scopeLevel } from "./evaluate.ts";
import type { Withheld } from "./withhold.ts";

/** WeClone's four levels, lowest first (schema.ts SensitivityLevel). */
export const CLEARANCE_LEVELS: readonly SensitivityLevel[] = [
  "public",
  "normal",
  "private",
  "sensitive",
];

/** A level's place, lowest first. */
export const clearanceRank = (level: SensitivityLevel): number => CLEARANCE_LEVELS.indexOf(level);

/** The category every policy that sets categories declares, and the one an item takes when nothing names another. */
export const GENERAL_CATEGORY = "general";

/** The level an item takes when neither its label nor a default names one. */
export const DEFAULT_LEVEL: SensitivityLevel = "normal";

/** The rule a policy test case names when clearance keeps an item from its reader. */
export const CLEARANCE_ID = "engram/read/clearance";

/** The fields of an item the check reads. */
export type Labelled = Pick<MemoryItem, "scope" | "class" | "owner"> &
  Partial<Pick<MemoryItem, "sensitivity" | "category">>;

/** Whether the policy turns the clearance filter on: it sets `sensitivity.clearance` or `purposes.reach`. */
export function clearanceOn(policy: Policy): boolean {
  return policy.sensitivity?.clearance !== undefined || policy.purposes?.reach !== undefined;
}

/** The categories the policy declares: `sensitivity.categories`, else `general` alone. */
export function declaredCategories(policy: Policy): readonly string[] {
  return policy.sensitivity?.categories ?? [GENERAL_CATEGORY];
}

/** The policy's default for the item's scope level and class, if it names one. */
function defaultOf(policy: Policy, item: Pick<MemoryItem, "scope" | "class">) {
  const level = scopeLevel(item.scope);
  return policy.sensitivity?.defaults?.find((d) => d.scope === level && d.class === item.class);
}

/** The item's effective level: the highest of its stated level and the policy's default (`normal` without one). */
export function effectiveLevel(policy: Policy, item: Labelled): SensitivityLevel {
  const floor = defaultOf(policy, item)?.level ?? DEFAULT_LEVEL;
  const stated = item.sensitivity;
  return stated !== undefined && clearanceRank(stated) > clearanceRank(floor) ? stated : floor;
}

/** The item's effective category: its stated one, else the policy's default, else `general`. */
export function effectiveCategory(policy: Policy, item: Labelled): string {
  return item.category ?? defaultOf(policy, item)?.category ?? GENERAL_CATEGORY;
}

/** A reader's clearance for one purpose: the highest level reached, by category; a category absent is reached at no level. */
export type ClearanceMap = ReadonlyMap<string, SensitivityLevel>;

/** Which entries decided a clearance, for a policy test's report and the reason a case shows. */
export interface ClearanceSource {
  /** `member` when entries naming a group the reader belongs to decided, `reader` for the level's entry, `none` when no entry applied, `open` when the policy sets no clearance. */
  by: "member" | "reader" | "none" | "open";
  /** The groups (by `member`) or the level (by `reader`) whose entries decided. */
  keys: string[];
  /** The purpose ceilings applied, as `<category or *>:<level>`. */
  ceilings: string[];
}

/** The reader's clearance for `purpose` (absent: a read declaring none), with what decided it. */
export function clearanceWithSource(
  policy: Policy,
  actor: Pick<Actor, "level" | "memberships">,
  purpose?: string,
): { clearance: ClearanceMap; source: ClearanceSource } {
  const categories = declaredCategories(policy);
  const out = new Map<string, SensitivityLevel>();
  const entries = policy.sensitivity?.clearance;
  let source: ClearanceSource;
  if (entries === undefined) {
    for (const c of categories) out.set(c, "sensitive");
    source = { by: "open", keys: [], ceilings: [] };
  } else {
    const forPurpose = entries.filter((e) => e.purpose === purpose);
    const byMember = forPurpose.filter(
      (e) => e.member !== undefined && actor.memberships.includes(e.member),
    );
    const chosen =
      byMember.length > 0 ? byMember : forPurpose.filter((e) => e.reader === actor.level);
    for (const e of chosen)
      for (const [c, level] of Object.entries(e.reach)) {
        if (!categories.includes(c)) continue;
        const had = out.get(c);
        if (had === undefined || clearanceRank(level) > clearanceRank(had)) out.set(c, level);
      }
    source = {
      by: chosen.length === 0 ? "none" : byMember.length > 0 ? "member" : "reader",
      keys:
        byMember.length > 0
          ? [...new Set(byMember.map((e) => e.member as string))].sort()
          : chosen.length > 0
            ? [actor.level]
            : [],
      ceilings: [],
    };
  }
  if (purpose !== undefined)
    for (const r of policy.purposes?.reach ?? []) {
      if (r.purpose !== purpose) continue;
      source.ceilings.push(`${r.category ?? "*"}:${r.level}`);
      for (const c of r.category === undefined ? [...out.keys()] : [r.category]) {
        const had = out.get(c);
        if (had !== undefined && clearanceRank(r.level) < clearanceRank(had)) out.set(c, r.level);
      }
    }
  return { clearance: out, source };
}

/** The reader's clearance for `purpose` (clearanceWithSource without the source). */
export function clearanceOf(
  policy: Policy,
  actor: Pick<Actor, "level" | "memberships">,
  purpose?: string,
): ClearanceMap {
  return clearanceWithSource(policy, actor, purpose).clearance;
}

/**
 * Whether `actor`, holding `clearance` (clearanceOf), is cleared for `item`
 * under `policy`: its owner always; anyone else when the item's effective
 * category is declared and reached at no lower than its effective level.
 */
export function clearedWith(
  policy: Policy,
  actor: Pick<Actor, "id">,
  clearance: ClearanceMap,
  item: Labelled,
): boolean {
  if (actor.id === item.owner) return true;
  const category = effectiveCategory(policy, item);
  if (!declaredCategories(policy).includes(category)) return false;
  const reached = clearance.get(category);
  return (
    reached !== undefined && clearanceRank(reached) >= clearanceRank(effectiveLevel(policy, item))
  );
}

/** Whether `actor` reading for `purpose` is cleared for `item` (true when the filter is off). */
export function cleared(
  policy: Policy,
  actor: Pick<Actor, "id" | "level" | "memberships">,
  item: Labelled,
  purpose?: string,
): boolean {
  if (!clearanceOn(policy)) return true;
  return clearedWith(policy, actor, clearanceOf(policy, actor, purpose), item);
}

/**
 * The read filter's clearance check as a predicate of the withhold's shape
 * (true: kept from the reader), bound to `actor` and `purpose`; undefined
 * when the filter is off, so a read under a policy without it runs exactly
 * what it ran before the card. It reads an item's columns alone (scope,
 * class, owner and its label), never its content, and may keep any item of
 * the reach, so it names no persons.
 */
export function clearanceFilter(
  policy: Policy,
  actor: Pick<Actor, "id" | "level" | "memberships">,
  purpose?: string,
): Withheld | undefined {
  if (!clearanceOn(policy)) return undefined;
  const clearance = clearanceOf(policy, actor, purpose);
  const kept: Withheld = (reader, item) =>
    reader.id === actor.id
      ? !clearedWith(policy, reader, clearance, item)
      : !cleared(policy, reader, item, purpose);
  kept.needsContent = () => false;
  return kept;
}

/**
 * The lowest of several clearances (card GV34): for each category, the lowest
 * level every one of them reaches; a category one of them does not name is
 * reached at no level. Of no clearance at all, the empty map (no recipient,
 * nothing to clear for), which no caller asks for.
 */
export function lowestClearance(clearances: readonly ClearanceMap[]): ClearanceMap {
  const [first, ...rest] = clearances;
  const out = new Map<string, SensitivityLevel>();
  if (first === undefined) return out;
  for (const [category, level] of first) {
    let low: SensitivityLevel | undefined = level;
    for (const c of rest) {
      const other = c.get(category);
      if (other === undefined) {
        low = undefined;
        break;
      }
      if (low !== undefined && clearanceRank(other) < clearanceRank(low)) low = other;
    }
    if (low !== undefined) out.set(category, low);
  }
  return out;
}

/**
 * Whether every one of `recipients`, reading for `purpose`, is cleared for
 * `item` (card GV34): the item is judged, in its effective category, at the
 * lowest clearance among the recipients other than its owner (who always
 * reads its own item, so never lowers it); an item only its owner receives
 * is cleared. True when the filter is off.
 */
export function clearedForAudience(
  policy: Policy,
  recipients: readonly Pick<Actor, "id" | "level" | "memberships">[],
  item: Labelled,
  purpose?: string,
): boolean {
  if (!clearanceOn(policy)) return true;
  const others = recipients.filter((r) => r.id !== item.owner);
  if (others.length === 0) return true;
  const low = lowestClearance(others.map((r) => clearanceOf(policy, r, purpose)));
  return clearedWith(policy, { id: " " }, low, item);
}

/**
 * The audience's check (card GV34) as a predicate of the withhold's shape
 * (true: kept from the guard), bound to the asker, its `audience` (the
 * actors who will see or hear the answer, the asker left out) and the
 * guard's time and purpose: an item is kept unless every member of the
 * audience may read it at `at`: by a readable scope or a live grant
 * (evaluate.ts readableAt), with no withhold in force keeping it from that
 * member (`held`, the read's own withhold predicate, policy/withhold.ts
 * withheldFrom), and cleared for it, the asker included, at the lowest
 * clearance among them (clearedForAudience). Status, ttl and validity are
 * the item's alone, judged once by the read filter for the asker. Undefined
 * for an empty audience, so a guard without one runs exactly what it ran
 * before the card. It needs an item whole (its grants, or its content for a
 * facet withhold) only where a member does not reach the item's scope or a
 * member's withhold could cover it; it names no persons.
 */
export function audienceFilter(
  policy: Policy,
  asker: Pick<Actor, "id" | "level" | "memberships">,
  audience: readonly Actor[],
  at: string,
  held: Withheld | undefined,
  purpose?: string,
): Withheld | undefined {
  if (audience.length === 0) return undefined;
  const on = clearanceOn(policy);
  const recipients = [asker, ...audience];
  const clearances = on ? recipients.map((r) => clearanceOf(policy, r, purpose)) : [];
  const cleared = (item: Labelled): boolean => {
    if (!on) return true;
    const others = clearances.filter((_, n) => recipients[n]?.id !== item.owner);
    return others.length === 0 || clearedWith(policy, { id: " " }, lowestClearance(others), item);
  };
  const kept: Withheld = (_reader, item) =>
    !audience.every(
      (m) => readableAt(policy, m, item, at) && (held === undefined || !held(m, item)),
    ) || !cleared(item);
  // An item held by its columns alone carries no grants: a member who does
  // not reach its scope is judged on the item read whole, and so is one a
  // facet withhold of its person could cover.
  kept.needsContent = (_reader, item) =>
    audience.some(
      (m) =>
        !readableScope(policy, m, item.scope) ||
        (held !== undefined && (held.needsContent === undefined || held.needsContent(m, item))),
    );
  return kept;
}

/**
 * The clearance filter as the reach's statements apply it (card GV10, so a
 * read's rows never hold an item above its reader's clearance, and its work
 * does not depend on such items): the reader's id, whose own items it always
 * reaches, and every partition it is cleared for as another's reader, each as
 * `<scope level>|<class>|<stated level>|<stated category>` (the empty string
 * for a stated part absent), over every scope level, class, stated level and
 * declared category. Undefined when the filter is off. A function of the
 * policy, the reader's level, memberships and id, and the purpose alone.
 */
export interface ClearSql {
  owner: string;
  partitions: string[];
}

/** An item's partition as ClearSql names it. */
export const clearPartition = (item: Labelled): string =>
  `${scopeLevel(item.scope)}|${item.class}|${item.sensitivity ?? ""}|${item.category ?? ""}`;

/** The scope levels and classes a partition ranges over. */
const SCOPE_LEVELS = ["person", "role", "team", "org"] as const;
const CLASSES = ["episodic", "semantic", "procedural"] as const;

/** The reader's ClearSql for `purpose`, or undefined when the filter is off. */
export function clearSqlOf(
  policy: Policy,
  actor: Pick<Actor, "id" | "level" | "memberships">,
  purpose?: string,
): ClearSql | undefined {
  if (!clearanceOn(policy)) return undefined;
  const clearance = clearanceOf(policy, actor, purpose);
  const partitions: string[] = [];
  for (const level of SCOPE_LEVELS)
    for (const cls of CLASSES)
      for (const sensitivity of [undefined, ...CLEARANCE_LEVELS])
        for (const category of [undefined, ...declaredCategories(policy)]) {
          const item = {
            scope: level === "org" ? "org" : `${level}:x`,
            class: cls,
            owner: "",
            ...(sensitivity === undefined ? {} : { sensitivity }),
            ...(category === undefined ? {} : { category }),
          } as Labelled;
          if (clearedWith(policy, { id: " " }, clearance, item))
            partitions.push(clearPartition(item));
        }
  return { owner: actor.id, partitions };
}

/** Whether ClearSql reaches `item`: its owner's, or in a partition it is cleared for. */
export const clearMatches = (clear: ClearSql, item: Labelled): boolean =>
  item.owner === clear.owner || clear.partitions.includes(clearPartition(item));

/**
 * One predicate keeping an item when either keeps it (a withhold's and the
 * clearance filter's); undefined when neither is given. Content is needed
 * where either needs it, and the persons are named only when both name them.
 */
export function eitherKept(a: Withheld | undefined, b: Withheld | undefined): Withheld | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  const both: Withheld = (reader, item) => a(reader, item) || b(reader, item);
  const needs = (
    w: Withheld,
    reader: Pick<Actor, "id">,
    item: Pick<MemoryItem, "scope" | "owner">,
  ) => (w.needsContent === undefined ? true : w.needsContent(reader, item));
  both.needsContent = (reader, item) => needs(a, reader, item) || needs(b, reader, item);
  if (a.persons !== undefined && b.persons !== undefined)
    both.persons = new Set([...a.persons, ...b.persons]);
  return both;
}

/**
 * Why a read may not declare `purpose` under `policy`, or null when it may:
 * a purpose is one of `purposes.list` (card TW20's closed list), and a policy
 * without the block lets no read declare one.
 */
export function purposeProblem(policy: Policy, purpose: unknown): string | null {
  if (purpose === undefined) return null;
  if (typeof purpose !== "string") return "a purpose is a word, such as payroll";
  const list = policy.purposes?.list;
  if (list === undefined)
    return `policy ${policy.id} lists no purposes (purposes.list), so a read declares none; leave the purpose out`;
  if (!list.includes(purpose))
    return `purpose ${JSON.stringify(purpose)} is not one policy ${policy.id} lists (purposes.list: ${list.join(", ")})`;
  return null;
}

/** Who a clearance admits to an item (who-can-read's clearance block, card GV10). */
export interface ClearanceReaders {
  /** The item's effective level and category under the policy. */
  level: SensitivityLevel;
  category: string;
  /** Whether the category is one the policy declares; when not, no reader but the owner. */
  declared: boolean;
  /**
   * The clearance entries reaching the item, each as `member <scope>` or
   * `reader <level>` with its purpose (null: reads declaring none) and the
   * level it reaches in the item's category; with no clearance in the
   * policy, one entry `every reader`.
   */
  entries: { group: string; purpose: string | null; reaches: SensitivityLevel }[];
  /** The purposes whose reach stops below the item's level in its category, so no read declaring one is admitted. */
  stopped: string[];
}

/**
 * The clearance side of who may read `item` (who-can-read, card GV10):
 * which entries reach it and which purposes stop short of it. An entry is
 * symbolic, as the read matrix's are: a group's members, or readers of a
 * level that no group entry for the same purpose names. Undefined when the
 * filter is off.
 */
export function clearanceReaders(policy: Policy, item: Labelled): ClearanceReaders | undefined {
  if (!clearanceOn(policy)) return undefined;
  const level = effectiveLevel(policy, item);
  const category = effectiveCategory(policy, item);
  const declared = declaredCategories(policy).includes(category);
  const entries = policy.sensitivity?.clearance;
  const reaching: ClearanceReaders["entries"] = !declared
    ? []
    : entries === undefined
      ? [{ group: "every reader", purpose: null, reaches: "sensitive" }]
      : entries.flatMap((e) => {
          const reaches = e.reach[category];
          if (reaches === undefined || clearanceRank(reaches) < clearanceRank(level)) return [];
          return [
            {
              group: e.member !== undefined ? `member ${e.member}` : `reader ${e.reader}`,
              purpose: e.purpose ?? null,
              reaches,
            },
          ];
        });
  const stopped = [
    ...new Set(
      (policy.purposes?.reach ?? [])
        .filter(
          (r) =>
            (r.category === undefined || r.category === category) &&
            clearanceRank(r.level) < clearanceRank(level),
        )
        .map((r) => r.purpose),
    ),
  ].sort();
  return { level, category, declared, entries: reaching, stopped };
}

/** A clearance as a reason or report names it: `<category>:<level>` in the policy's category order, or `nothing`. */
export function clearanceText(policy: Policy, clearance: ClearanceMap): string {
  const parts = declaredCategories(policy).flatMap((c) => {
    const l = clearance.get(c);
    return l === undefined ? [] : [`${c}:${l}`];
  });
  return parts.length === 0 ? "nothing" : parts.join(", ");
}

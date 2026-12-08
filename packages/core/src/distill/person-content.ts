// Person content held out of distilled procedures (card TW42, ADR 0063
// decision 12, ADR 0046's amendment of 2026-12-08). A procedure distilled
// from a person's sessions may carry what the person said about themself or
// others (AntiSkillBench, 2608.03700, Table 1); once admitted it can be
// installed outside the plane as a skill file for another agent. Under
// `procedures.person_content`, card D3's admission refuses a procedural
// candidate of a person scope whose content holds an item of that scope.
//
// The measure is lexical and model-free: each other item of the candidate's
// person scope (not procedural, not retired, not the candidate) is read in
// the strict content form (content-hash.ts: whitespace collapsed, nothing
// else changed, string leaves of structured content in key order) and split
// into words on whitespace; its containment is the share of its word
// trigrams the candidate's own words also hold. An item of fewer than three
// words is not compared. The candidate is refused when at least one item's
// containment is at or above the threshold. The reason names the threshold,
// the count and how many items were compared, never an item's id or content;
// the candidate is never rewritten (ADR 0039's "never a rewrite"). Pure.
import { normaliseContentStrict } from "../content-hash.ts";
import type { MemoryItem, Policy } from "../schema.ts";

/** The rule a refusal is recorded under. */
export const PERSON_CONTENT_ID = "engram/promote/person-content";

/** Words per shingle. */
export const SHINGLE = 3;

/** String leaves of `value`, in key order for objects (the strict form's order). */
function leaves(value: unknown, out: string[]): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) leaves(v, out);
  else if (value !== null && typeof value === "object")
    for (const v of Object.values(value)) leaves(v, out);
  return out;
}

/** The words of `content` in the strict content form: its string leaves, split on whitespace. */
export function strictTokens(content: MemoryItem["content"]): string[] {
  const form = normaliseContentStrict(content);
  const text = form.startsWith("text:")
    ? [form.slice(5)]
    : leaves(JSON.parse(form.slice(5)) as unknown, []);
  return text.flatMap((s) => s.split(/\s+/).filter((w) => w !== ""));
}

const grams = (words: readonly string[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i + SHINGLE <= words.length; i++)
    out.push(JSON.stringify(words.slice(i, i + SHINGLE)));
  return out;
};

/**
 * The share of `itemContent`'s distinct word trigrams that `candidate`'s
 * words also hold, from 0 to 1; null for an item of fewer than three words.
 */
export function containment(
  itemContent: MemoryItem["content"],
  candidate: MemoryItem["content"],
): number | null {
  const own = new Set(grams(strictTokens(itemContent)));
  if (own.size === 0) return null;
  const theirs = new Set(grams(strictTokens(candidate)));
  let held = 0;
  for (const g of own) if (theirs.has(g)) held++;
  return held / own.size;
}

/**
 * Why `item` may not be admitted under `procedures.person_content`, given
 * the items the plane holds (`items`: any items; only the other non-procedural,
 * unretired items of the candidate's own person scope are compared); null
 * when the option is absent, the item is not a procedural candidate of a
 * person scope, or no compared item reaches the threshold.
 */
export function personContentProblem(
  policy: Policy,
  item: MemoryItem,
  items: readonly MemoryItem[],
): { policy_id: string; reason: string } | null {
  const option = policy.procedures?.person_content;
  if (option === undefined) return null;
  if (item.class !== "procedural" || item.status !== "candidate") return null;
  if (!item.scope.startsWith("person:")) return null;
  let compared = 0;
  let count = 0;
  for (const other of items) {
    if (other.id === item.id || other.scope !== item.scope) continue;
    if (other.class === "procedural" || other.status === "retired") continue;
    const c = containment(other.content, item.content);
    if (c === null) continue;
    compared++;
    if (c >= option.threshold) count++;
  }
  if (count === 0) return null;
  return {
    policy_id: PERSON_CONTENT_ID,
    reason: `not admitted: the procedure holds ${count} of the ${compared} other item${compared === 1 ? "" : "s"} of ${item.scope} it was compared with at or above the threshold ${option.threshold} (procedures.person_content: the share of an item's word trigrams, in the strict content form, that the procedure also holds); it stays a candidate, unchanged`,
  };
}

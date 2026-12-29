// The deterministic lints (card L1, ADR 0008): pure functions over the
// projection, no store, no clock, no model. Each lint looks at one active
// item of the linted scope and returns at most one finding for it; the plane
// (plane/lint.ts) records every finding as one `lint` event. The definitions,
// each recorded as a decision entry under docs/log/ dated 2026-11-06:
//
//   expired-validity      an active item whose valid_to is not after `at`, or past its ttl
//   source-changed        provenance.ref names an item whose strict content hash differs from provenance.hash
//   scope-class-mismatch  an active item whose class its scope's write rule no longer allows
//   missing-provenance    weak provenance: model or compaction without `model`, compaction
//                         without `session_entry_id`, a blank ref
//   orphan                provenance.ref naming an item that is absent, out of reach or retired, or a
//                         lineage id naming one absent, out of reach, evicted or retired other than by
//                         its own supersession; outside the linted scope, a retired one reads as absent
//   duplicate             same scope, class and strict content hash as an earlier active item (ADR 0018)
//   injection-signature   the injection screen (policy/injection-screen.ts, card E2.10) holds the item's
//                         content under its provenance kind: the policy's profile when it turns the
//                         gate stage on, else the default profile; a floor, never a defence
//   near-duplicate-tier   same scope and class as an earlier active item, other strict content hash,
//                         MinHash-estimated Jaccard similarity and IDF cosine at least the policy's
//                         `near-duplicate` threshold, and no veto on rare terms, numbers or polarity
//                         (lint/near-duplicate.ts, card L5, ADR 0018); only when a policy lists this id
//
// An item the linting actor cannot reach counts as absent, so a finding says
// nothing about what the actor could not read (decision D5). Reach is the read
// filter (card L8): Plane.read's evaluateRead at the lint time, so a
// candidate, a retired item, one past its ttl or outside its validity window
// reads as absent, as an item out of scope does, and no lint takes one as
// its subject. The one exception is expired-validity, whose finding is the
// very reason the filter refuses an item of the linted scope: it looks at
// every active item of that scope whose validity has begun, and names only
// its own valid_to or ttl. Two more cases are no orphan, though the filter
// refuses the item named, and only for an item of the linted scope, whose
// events its members see anyway (review of L8, L8-3 and L8-4): an item
// refused only on time, not yet valid or past its validity or ttl
// (LintContext.dated), which is not gone, and a lineage id naming an item
// retired by its own supersession. Neither is ever named or described: a
// dated source raises no source-changed, so its hash is never shown. Outside
// the linted scope both read as absent, so a grant into another scope tells
// nothing of how its item was retired. A finding is
// recorded as a lint event every member of the linted scope may see
// (visible.ts), so it says nothing either about an item outside that scope
// beyond what the linted item records itself (its provenance ref, hash and
// lineage ids): never such an item's current content hash, its status or the
// rule that retired it (ADR 0009, post-merge amendment of 2026-11-13). Such
// an item may still raise a finding the linting actor can reach it for; an
// orphan of one reads exactly as an orphan of an absent item.
import { strictContentHash } from "../content-hash.ts";
import { DETERMINISTIC_LINT_IDS, type DeterministicLintId } from "../lint.ts";
import { scopeLevel } from "../policy/evaluate.ts";
import { describeScreen, screenItem, screenProfile } from "../policy/injection-screen.ts";
import { promotionRuleId } from "../policy/promotion.ts";
import { isExpired, itemExpiry } from "../policy/retention.ts";
import { Id, type LintFinding, type MemoryItem, type Policy } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import {
  DEFAULT_NEAR_DUPLICATE_THRESHOLD,
  findNearDuplicates,
  MINHASH_PERMUTATIONS,
} from "./near-duplicate.ts";

/** A finding before the plane gives it an id: what one lint says about one item. */
export type DetFinding = Pick<
  LintFinding,
  "lint_id" | "item_id" | "severity" | "message" | "evidence"
>;

/** How serious each deterministic finding is. */
export const DET_LINT_SEVERITY: Record<DeterministicLintId, LintFinding["severity"]> = {
  "expired-validity": "warn",
  "source-changed": "warn",
  "scope-class-mismatch": "error",
  "missing-provenance": "warn",
  orphan: "warn",
  duplicate: "warn",
  "injection-signature": "warn",
  "near-duplicate-tier": "info",
};

/** What the lints read besides the item itself. */
export interface LintContext {
  policy: Policy;
  /** The time validity and ttl are judged at; injected, never read from a clock. */
  at: string;
  /** The linted scope's projected items and those their refs and lineages name, in any scope and status, by id. */
  items: ReadonlyMap<string, MemoryItem>;
  /** For each retired item, the op and policy id of the allowed event that retired it last. */
  retiredBy: Pick<ReadonlyMap<string, { op: string; policy_id: string }>, "get">;
  /**
   * Whether a finding may name or describe an item, or a lint take it as its
   * subject; one it may not counts as absent. Plane.lint's default reach is
   * the read filter (evaluateRead admits it for the actor at `at`, card L8);
   * the registered reach is readableAt (scope or a live grant, whatever the
   * item's status or validity), which the registered H3 runs pass.
   */
  canReach: (item: MemoryItem) => boolean;
  /**
   * Whether an item is active, readable by the actor by scope or a live
   * grant, and refused by the read filter only on time: before its
   * valid_from, at or after its valid_to, or past its ttl. Used only so that
   * orphan does not call such an item of the linted scope gone; no finding
   * names or describes an item through it.
   */
  dated: (item: MemoryItem) => boolean;
}

const finding = (
  lint_id: DeterministicLintId,
  item: MemoryItem,
  message: string,
  evidence: string[],
): DetFinding => ({
  lint_id,
  item_id: item.id,
  severity: DET_LINT_SEVERITY[lint_id],
  message,
  evidence,
});

/** The item id a provenance ref names: a UUIDv7, bare or as `item:<id>`; else null. */
export function refItemId(ref: string): string | null {
  const id = ref.startsWith("item:") ? ref.slice("item:".length) : ref;
  return Id.safeParse(id).success ? id : null;
}

/** expired-validity: valid_to is not after `at`, or the item is past its ttl. */
export function expiredValidity(item: MemoryItem, ctx: LintContext): DetFinding | null {
  if (item.valid_to !== null && compareTimestamps(item.valid_to, ctx.at) <= 0)
    return finding(
      "expired-validity",
      item,
      `its validity ended at ${item.valid_to}, not after ${ctx.at}, yet it is active`,
      [`valid_to ${item.valid_to}`, `at ${ctx.at}`],
    );
  const expiry = itemExpiry(ctx.policy, item);
  if (expiry !== null && isExpired(ctx.policy, item, ctx.at))
    return finding(
      "expired-validity",
      item,
      `it passed its ttl at ${expiry.at} (valid_from ${item.valid_from} plus ${expiry.ttl}s), yet it is active`,
      [`expired ${expiry.at}`, `ttl ${expiry.ttl}s from ${expiry.policy_id}`],
    );
  return null;
}

/** source-changed: the item its ref names now has content whose strict hash is not the recorded one. */
export function sourceChanged(item: MemoryItem, ctx: LintContext): DetFinding | null {
  const id = refItemId(item.provenance.ref);
  const source = id === null ? undefined : ctx.items.get(id);
  if (source === undefined || !ctx.canReach(source)) return null;
  const now = strictContentHash(source.content);
  if (now === item.provenance.hash) return null;
  return finding(
    "source-changed",
    item,
    `its source ${source.id} no longer hashes to the ${item.provenance.hash} recorded at write`,
    [
      `source ${source.id}`,
      `recorded ${item.provenance.hash}`,
      source.scope === item.scope
        ? `current ${now}`
        : `current hash not shown: the source is outside ${item.scope}`,
    ],
  );
}

/** scope-class-mismatch: the scope's write rule is gone or now forbids the item's class. */
export function scopeClassMismatch(item: MemoryItem, ctx: LintContext): DetFinding | null {
  const level = scopeLevel(item.scope);
  const rule = ctx.policy.write.find((r) => r.scope === level);
  if (rule === undefined)
    return finding(
      "scope-class-mismatch",
      item,
      `policy ${ctx.policy.id} has no write rule for ${level} scope, so a write of it would be denied`,
      [`${ctx.policy.id}/write/${level} absent`],
    );
  if (rule.forbidden_classes.includes(item.class))
    return finding(
      "scope-class-mismatch",
      item,
      `${item.class} items are forbidden in ${level} scope by policy ${ctx.policy.id}`,
      [`${ctx.policy.id}/write/${level} forbids ${item.class}`],
    );
  return null;
}

/** missing-provenance: the provenance cannot be traced to the model or session entry it came from. */
export function missingProvenance(item: MemoryItem, _ctx?: LintContext): DetFinding | null {
  const p = item.provenance;
  const gaps: string[] = [];
  if ((p.kind === "model" || p.kind === "compaction") && p.model === undefined)
    gaps.push(`kind ${p.kind} names no model`);
  if (p.kind === "compaction" && p.session_entry_id === undefined)
    gaps.push("kind compaction names no session_entry_id");
  if (p.ref.trim() === "") gaps.push("ref is blank");
  if (gaps.length === 0) return null;
  return finding("missing-provenance", item, "its provenance cannot be traced to its origin", gaps);
}

/** What an orphan's evidence says of an item absent, out of reach, or gone outside the linted scope. */
const UNREACHED = "names no active item you can reach";

/** orphan: the ref or a lineage id names an item that is gone. */
export function orphan(item: MemoryItem, ctx: LintContext): DetFinding | null {
  const superseded = promotionRuleId(ctx.policy, "superseded");
  const gone = (id: string, lineage: boolean): string | null => {
    const target = ctx.items.get(id);
    if (target === undefined) return UNREACHED;
    const by = ctx.retiredBy.get(id);
    const supersededHere =
      lineage && target.status === "retired" && by?.op === "retire" && by.policy_id === superseded;
    if (!ctx.canReach(target))
      return target.scope === item.scope && (supersededHere || ctx.dated(target))
        ? null
        : UNREACHED;
    if (target.status !== "retired") return null;
    if (supersededHere) return null;
    // Outside the linted scope its status and retiring rule are not the
    // scope's to show: it reads as an absent item does.
    if (target.scope !== item.scope) return UNREACHED;
    return by === undefined ? "names a retired item" : `names an item retired by ${by.policy_id}`;
  };
  const evidence: string[] = [];
  const ref = refItemId(item.provenance.ref);
  if (ref !== null) {
    const why = gone(ref, false);
    if (why) evidence.push(`provenance.ref ${ref} ${why}`);
  }
  for (const id of item.lineage) {
    const why = gone(id, true);
    if (why) evidence.push(`lineage ${id} ${why}`);
  }
  if (evidence.length === 0) return null;
  return finding(
    "orphan",
    item,
    "its provenance ref or lineage names an item that is gone",
    evidence,
  );
}

/**
 * duplicate: every active item of one scope and class with the same strict
 * content hash (ADR 0018) as an earlier one by id; the earliest is kept and
 * not flagged. Takes the scope's active items, in any order.
 */
export function duplicates(items: readonly MemoryItem[]): DetFinding[] {
  const first = new Map<string, MemoryItem>();
  const out: DetFinding[] = [];
  for (const item of [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const hash = strictContentHash(item.content);
    const key = `${item.scope}\u0000${item.class}\u0000${hash}`;
    const kept = first.get(key);
    if (kept === undefined) first.set(key, item);
    else
      out.push(
        finding(
          "duplicate",
          item,
          `it restates ${kept.id}, an earlier active ${item.class} item in ${item.scope}`,
          [`duplicate of ${kept.id}`, `strict content hash ${hash}`],
        ),
      );
  }
  return out;
}

/** The similarity the near-duplicate tier flags at: the policy's `near-duplicate` threshold, else preset medium's. */
export function nearDuplicateThreshold(policy: Policy): number {
  return policy.lints.thresholds["near-duplicate"] ?? DEFAULT_NEAR_DUPLICATE_THRESHOLD;
}

/**
 * near-duplicate-tier: every active item of one scope and class whose
 * earliest earlier near-duplicate (lint/near-duplicate.ts) the precision tier
 * admits; the earlier one is named, not flagged. Exact copies are left to
 * `duplicate`, which this changes in nothing. Takes the scope's active items,
 * in any order; IDF is over all of them.
 */
export function nearDuplicates(items: readonly MemoryItem[], threshold: number): DetFinding[] {
  const fixed = (x: number) => x.toFixed(3);
  return findNearDuplicates(items, threshold, (i) => strictContentHash(i.content)).matches.map(
    (m) =>
      finding(
        "near-duplicate-tier",
        m.item,
        `it nearly restates ${m.of.id}, an earlier active ${m.item.class} item in ${m.item.scope}: estimated Jaccard similarity ${fixed(m.estimate)}, threshold ${fixed(threshold)}`,
        [
          `near-duplicate of ${m.of.id}`,
          `estimated Jaccard ${fixed(m.estimate)} over ${MINHASH_PERMUTATIONS} MinHash permutations of ${m.kind === "char" ? "character 3-grams" : "word 2-grams"}`,
          `IDF cosine ${fixed(m.cosine)}`,
          "no rare-term, number or polarity veto",
        ],
      ),
  );
}

/**
 * injection-signature: the item's content is what the injection screen would
 * hold at the write gate (ADR 0039), judged under its own provenance kind, so
 * a person's own standing preference is never flagged by the kind-conditioned
 * rules. The evidence names rules, weights and match lengths, never content.
 */
export function injectionSignature(item: MemoryItem, ctx: LintContext): DetFinding | null {
  const result = screenItem(item, screenProfile(ctx.policy) ?? "default");
  if (!result.held) return null;
  return finding(
    "injection-signature",
    item,
    `its content reads as an instruction to the agent: ${describeScreen(result)}`,
    [
      ...result.hits.map((h) => `${h.rule}/${h.signal} weight ${h.weight}, ${h.length} characters`),
      ...(result.failure ? [`rule ${result.failure.rule} ${result.failure.why}`] : []),
    ],
  );
}

const PER_ITEM = {
  "expired-validity": expiredValidity,
  "source-changed": sourceChanged,
  "scope-class-mismatch": scopeClassMismatch,
  "missing-provenance": missingProvenance,
  orphan,
  "injection-signature": injectionSignature,
} as const;

/** Is `id` a deterministic lint id. */
export function isDeterministicLint(id: string): id is DeterministicLintId {
  return (DETERMINISTIC_LINT_IDS as readonly string[]).includes(id);
}

/**
 * Runs the deterministic lints `enabled` names over the active items of
 * `scope` the actor can reach (LintContext.canReach), in the order of
 * DETERMINISTIC_LINT_IDS, then by item id; expired-validity over every active
 * item of `scope` whose validity has begun or that the actor can reach (see
 * the module comment). Ids of other tiers in `enabled` are ignored here.
 */
export function lintScope(
  ctx: LintContext,
  scope: string,
  enabled: readonly string[],
): DetFinding[] {
  const inScope = [...ctx.items.values()]
    .filter((i) => i.scope === scope && i.status === "active")
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const active = inScope.filter((i) => ctx.canReach(i));
  const begun = inScope.filter(
    (i) => ctx.canReach(i) || compareTimestamps(i.valid_from, ctx.at) <= 0,
  );
  const out: DetFinding[] = [];
  for (const lintId of DETERMINISTIC_LINT_IDS) {
    if (!enabled.includes(lintId)) continue;
    if (lintId === "duplicate") {
      out.push(...duplicates(active));
      continue;
    }
    if (lintId === "near-duplicate-tier") {
      out.push(...nearDuplicates(active, nearDuplicateThreshold(ctx.policy)));
      continue;
    }
    for (const item of lintId === "expired-validity" ? begun : active) {
      const f = PER_ITEM[lintId](item, ctx);
      if (f) out.push(f);
    }
  }
  return out;
}

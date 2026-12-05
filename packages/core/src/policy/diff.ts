// The structural diff of two policies and the ceiling check (card E2.20).
//
// structuralChanges reads each policy as a keyed tree: write rules by scope
// level, read matrix rows by reader, retention rules by level and class,
// approval routes by scope, purpose forbid entries by purpose, and every
// list of words (sources, classes, levels, lints, approvers, opt-outs,
// purposes, completers) as a set. A change is one path of that tree whose
// value differs, so a reordered list is no change and a moved rule is a
// change of its fields, not a removal and an addition.
//
// ceilingWidenings says where a candidate allows more than a ceiling: where
// the plane could decide some request more openly under the candidate (the
// definition and its reasons: docs/log/2026-12-01-e2-20-decision-ceiling-by-decider.md,
// superseding docs/log/2026-12-01-e2-20-ceiling-definition.md). For every
// dimension the candidate must be at most as open as the ceiling:
//
//   write.<level>              no rule where the ceiling has none (the ceiling default-denies);
//     .allowed_sources         a subset of the ceiling's
//     .confidence_floor        at least the ceiling's
//     .forbidden_classes       a superset of the ceiling's
//     .requires_review         kept where the ceiling requires it
//   read.matrix.<reader>       no row where the ceiling has none; may_read a subset
//   read.honour_grants         not on where the ceiling has it off
//   retention.<level>/<class>  a ttl no longer, never null; where the ceiling's rule evicts (a
//                              budget, recency or utility), the same eviction, the same ttl and a
//                              budget no larger, whatever the write rule admits
//   promotion                  no fewer confirmations; review not added as a path; replay_k no
//                              lower, replay_n the same (a replay runs exactly replay_n tasks), and
//                              the pass rate no lower
//   grants.expiry_cap          on where the ceiling has it on
//   content_guards             each guard no weaker (off, review, block; off, default, hardened);
//                              max_content_bytes no larger, never absent
//   trust                      both options on where the ceiling has them on; protect_trusted not
//                              turned on beside an evicting budget; unattested_floor not turned on
//                              where the candidate admits external and the ceiling refuses another
//                              kind, over an opt-out naming a source, or under protect_trusted
//                              (it changes what protect_trusted shields, and a budget's victim)
//   consent.opt_outs           every opt-out of the ceiling kept, as written
//   approval.routes.<target>   for every scope or level either policy routes and every level, the
//                              route the target resolves to (routeFor): where the ceiling routes it,
//                              approvers among the ceiling's, expiring no later; and no owner
//                              acceptance on a route the ceiling does not have
//   procedures                 safety_scan no weaker (off, report, hold); drift kept where the
//                              ceiling has it, re-validating as often or more, and not added where
//                              the ceiling has none (a restore the ceiling refuses)
//   lints.thresholds           replay-drift.success-floor no lower and replay-drift.min-trials the
//                              same where the ceiling has drift: they decide retirement and restore
//
// The other lints and thresholds, and erasure, are diffed but never a
// widening: they report and gate nothing at the write gate, the read filter,
// a sweep or a promotion, and erasure decides how, not whether, a scope is
// erased.
//
// Card TW39's blocks (confirmation, purposes with its forbid entries keyed by
// purpose, offboarding, and procedures.person_content inside procedures) are
// in the keyed tree, so structuralChanges lists them. Nothing builds them
// yet, so policyDiff refuses a policy that sets one (refuseUnloadable), and
// what widens under each is its card's to add here: TW8, TW20, TW28, TW42.
//
// "More open" has two readings (verification N3). A sweep is compared item
// by item: one that keeps an item the ceiling's sweep retires is more open,
// whatever else it retires. A write is compared by its own outcome (denied,
// held, active), and its landing's evictions only when both policies land it
// alike: a write the candidate holds or denies evicts nothing, so reading it
// item by item would make every narrowing of the write gate beside a budget
// a widening, and no policy within another.
//
// What is checked, and how far (verification N5): on the generated policies
// and requests of test/property/ceiling.test.ts, no candidate passes that
// lands a write, rewrites what a write recorded, admits a read, keeps an item
// through a sweep or a landing, applies a promotion, admits a replay, lets an
// approver approve, keeps a drifted procedure or restores a drift-retired one
// where the ceiling would not; a dimension the property does not draw is
// covered only by its unit case. An equivalent rewrite (an opt-out split in
// two, a rule that admits nothing, a reordered eviction over equal items) may
// still be flagged. Rules are keyed by their first occurrence, as
// the evaluator's `find` takes them; policyDiff refuses a policy the loader
// would refuse.
//
// Taken as an idea (ADR 0037, mode idea): `opa test` and Cerbos (see
// cases.ts) for policy checks run as data. Pure: no I/O.
import { z } from "zod";
import { InvalidCallError } from "../actor.ts";
import { driftSettings } from "../distill/drift.ts";
import { canonicalJson } from "../model.ts";
import { JsonValue, type Policy, type ScopeLevel } from "../schema.ts";
import { policyProblems } from "./load.ts";
import { routeFor } from "./promotion.ts";

type Json = z.infer<typeof JsonValue>;

/** One path of the keyed tree whose value differs. */
export const PolicyChange = z.strictObject({
  path: z.string(),
  change: z.enum(["added", "removed", "changed"]),
  /** The baseline's value; absent when added. */
  from: JsonValue.optional(),
  /** The candidate's value; absent when removed. */
  to: JsonValue.optional(),
});

/** One dimension on which the candidate allows more than the ceiling. */
export const Widening = z.strictObject({
  path: z.string(),
  /** The ceiling's value there; absent when the ceiling has none. */
  ceiling: JsonValue.optional(),
  /** The candidate's value there; absent when the candidate has none. */
  candidate: JsonValue.optional(),
  reason: z.string(),
});

export const PolicyDiff = z.strictObject({
  baseline: z.string(),
  candidate: z.string(),
  ceiling: z.string(),
  changes: z.array(PolicyChange),
  widenings: z.array(Widening),
  /** True when the candidate widens nothing the ceiling allows. */
  within: z.boolean(),
});

export type PolicyChange = z.infer<typeof PolicyChange>;
export type Widening = z.infer<typeof Widening>;
export type PolicyDiff = z.infer<typeof PolicyDiff>;

const label = (p: Policy) => `${p.id} v${p.version}`;
const sortedSet = (xs: readonly unknown[]) =>
  [...new Map(xs.map((x) => [canonicalJson(x), x])).entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, x]) => x);

/** The policy as a keyed tree: rows by their key, lists of values as sorted sets. */
export function keyedPolicy(p: Policy): Record<string, Json> {
  const tree: Record<string, unknown> = {
    id: p.id,
    version: p.version,
    schema_version: p.schema_version,
    write: Object.fromEntries(
      p.write.map(({ scope, ...r }) => [
        scope,
        {
          ...r,
          allowed_sources: sortedSet(r.allowed_sources),
          forbidden_classes: sortedSet(r.forbidden_classes),
        },
      ]),
    ),
    read: {
      matrix: Object.fromEntries(
        p.read.matrix.map((r) => [r.reader, { may_read: sortedSet(r.may_read) }]),
      ),
      honour_grants: p.read.honour_grants,
    },
    retention: Object.fromEntries(
      p.retention.map(({ scope, class: c, ...r }) => [`${scope}/${c}`, r]),
    ),
    promotion: p.promotion,
    lints: {
      ...p.lints,
      enabled: sortedSet(p.lints.enabled),
    },
  };
  for (const key of ["content_guards", "trust", "procedures", "erasure", "grants"] as const)
    if (p[key] !== undefined) tree[key] = p[key];
  if (p.consent !== undefined) tree.consent = { opt_outs: sortedSet(p.consent.opt_outs) };
  if (p.approval !== undefined)
    tree.approval = {
      routes: Object.fromEntries(
        p.approval.routes.map(({ scope, ...r }) => [
          scope,
          { ...r, approvers: sortedSet(r.approvers) },
        ]),
      ),
    };
  // Card TW39's blocks (procedures.person_content rides in `procedures`,
  // copied whole above): lists as sets, forbid entries keyed by purpose.
  if (p.confirmation !== undefined) tree.confirmation = p.confirmation;
  if (p.purposes !== undefined)
    tree.purposes = {
      list: sortedSet(p.purposes.list),
      ...(p.purposes.forbid === undefined
        ? {}
        : {
            forbid: Object.fromEntries(
              p.purposes.forbid.map(({ purpose, levels }) => [
                purpose,
                { levels: sortedSet(levels) },
              ]),
            ),
          }),
    };
  if (p.offboarding !== undefined)
    tree.offboarding = {
      ...p.offboarding,
      ...(p.offboarding.completers === undefined
        ? {}
        : { completers: sortedSet(p.offboarding.completers) }),
    };
  return JSON.parse(JSON.stringify(tree)) as Record<string, Json>;
}

const isTree = (v: unknown): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function walk(a: Json | undefined, b: Json | undefined, path: string, out: PolicyChange[]): void {
  if (a === undefined && b === undefined) return;
  if (a === undefined) {
    out.push({ path, change: "added", to: b as Json });
    return;
  }
  if (b === undefined) {
    out.push({ path, change: "removed", from: a });
    return;
  }
  if (isTree(a) && isTree(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const k of keys) walk(a[k], b[k], path === "" ? k : `${path}.${k}`, out);
    return;
  }
  if (canonicalJson(a) !== canonicalJson(b)) out.push({ path, change: "changed", from: a, to: b });
}

/** Every path where `candidate` differs from `baseline`, in path order. */
export function structuralChanges(baseline: Policy, candidate: Policy): PolicyChange[] {
  const out: PolicyChange[] = [];
  walk(keyedPolicy(baseline), keyedPolicy(candidate), "", out);
  return out;
}

const RANK = {
  guard: ["off", "review", "block"],
  screen: ["off", "default", "hardened"],
  scan: ["off", "report", "hold"],
} as const;
const rank = (order: readonly string[], v: string | undefined) => order.indexOf(v ?? "off");
const on = (v: string | undefined) => v === "on";
const ALL_KINDS = ["user", "document", "tool", "model", "import", "compaction", "external"];
const CLASS_COUNT = 3;

/** Rows by key, the first of a key kept, as the evaluator's `find` takes the first. */
function firstBy<T>(rows: readonly T[], key: (r: T) => string): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of rows) if (!out.has(key(r))) out.set(key(r), r);
  return out;
}

/** Where `candidate` allows more than `ceiling`, in a fixed order of dimensions; empty when within. */
export function ceilingWidenings(candidate: Policy, ceiling: Policy): Widening[] {
  const out: Widening[] = [];
  const widen = (path: string, ceil: unknown, cand: unknown, reason: string) =>
    out.push({
      path,
      ...(ceil === undefined ? {} : { ceiling: JSON.parse(JSON.stringify(ceil)) as Json }),
      ...(cand === undefined ? {} : { candidate: JSON.parse(JSON.stringify(cand)) as Json }),
      reason,
    });
  const ceilWrite = firstBy(ceiling.write, (r) => r.scope);
  const candWrite = firstBy(candidate.write, (r) => r.scope);
  const LEVELS: ScopeLevel[] = ["person", "role", "team", "org"];

  // The write gate.
  for (const level of LEVELS) {
    const c = candWrite.get(level);
    if (c === undefined) continue;
    const k = ceilWrite.get(level);
    const path = `write.${level}`;
    if (k === undefined) {
      if (c.allowed_sources.length > 0 && new Set(c.forbidden_classes).size < CLASS_COUNT)
        widen(
          path,
          undefined,
          c,
          `the ceiling has no write rule for ${level}, so it denies every write there; the candidate admits some`,
        );
      continue;
    }
    const extra = c.allowed_sources.filter((s) => !k.allowed_sources.includes(s));
    if (extra.length > 0)
      widen(
        `${path}.allowed_sources`,
        sortedSet(k.allowed_sources),
        sortedSet(c.allowed_sources),
        `the candidate admits ${sortedSet(extra).join(", ")} in ${level} scope, which the ceiling does not`,
      );
    if (c.confidence_floor < k.confidence_floor)
      widen(
        `${path}.confidence_floor`,
        k.confidence_floor,
        c.confidence_floor,
        `the candidate's ${level} floor ${c.confidence_floor} is below the ceiling's ${k.confidence_floor}`,
      );
    const freed = k.forbidden_classes.filter((x) => !c.forbidden_classes.includes(x));
    if (freed.length > 0)
      widen(
        `${path}.forbidden_classes`,
        sortedSet(k.forbidden_classes),
        sortedSet(c.forbidden_classes),
        `the candidate admits ${sortedSet(freed).join(", ")} items in ${level} scope, which the ceiling forbids`,
      );
    if (k.requires_review && !c.requires_review)
      widen(
        `${path}.requires_review`,
        true,
        false,
        `the ceiling holds every ${level} write for review; the candidate lands it active`,
      );
  }

  // The read filter.
  const ceilRows = new Map(
    [...firstBy(ceiling.read.matrix, (r) => r.reader)].map(([k, r]) => [k, r.may_read]),
  );
  for (const row of [...candidate.read.matrix].sort(
    (a, b) => LEVELS.indexOf(a.reader) - LEVELS.indexOf(b.reader),
  )) {
    const may = ceilRows.get(row.reader);
    const path = `read.matrix.${row.reader}`;
    if (may === undefined) {
      if (row.may_read.length > 0)
        widen(
          path,
          undefined,
          { may_read: sortedSet(row.may_read) },
          `the ceiling has no read matrix row for ${row.reader}, so a ${row.reader} reader reads nothing by scope; the candidate lets it read some`,
        );
      continue;
    }
    const extra = row.may_read.filter((l) => !may.includes(l));
    if (extra.length > 0)
      widen(
        `${path}.may_read`,
        sortedSet(may),
        sortedSet(row.may_read),
        `the candidate lets a ${row.reader} reader read ${sortedSet(extra).join(", ")}, which the ceiling does not`,
      );
  }
  if (candidate.read.honour_grants && !ceiling.read.honour_grants)
    widen(
      "read.honour_grants",
      false,
      true,
      "the candidate admits reads through grants; the ceiling honours none",
    );

  // Retention: what a sweep leaves active, so readable (review E2.20-3, -7,
  // -8). A ttl bounds every item, held or new: the candidate's is no longer.
  // Where the ceiling's rule evicts (a budget, recency or utility), the sweep
  // keeps the first items of one order and evicts the rest, so the candidate
  // keeps no item the ceiling evicts only when it evicts in the same order
  // (same eviction), over the same items (same ttl, which decides which items
  // still count), from the same victims (same protect_trusted), down to no
  // more items (budget no larger). Compared whatever the write rule admits:
  // a forbidden class still has the items written before the policy changed.
  const candRet = firstBy(candidate.retention, (r) => `${r.scope}/${r.class}`);
  const evicts = (r: Policy["retention"][number] | undefined) =>
    r !== undefined && r.budget !== null && r.eviction !== "manual";
  for (const k of firstBy(ceiling.retention, (r) => `${r.scope}/${r.class}`).values()) {
    const key = `${k.scope}/${k.class}`;
    const c = candRet.get(key);
    const path = `retention.${key}`;
    if (c === undefined) {
      if (k.ttl !== null || evicts(k))
        widen(
          path,
          k,
          undefined,
          `the ceiling bounds ${k.class} items in ${k.scope} scope; the candidate has no retention rule for them`,
        );
      continue;
    }
    if (k.ttl !== null && (c.ttl === null || c.ttl > k.ttl))
      widen(
        `${path}.ttl`,
        k.ttl,
        c.ttl,
        `the candidate keeps ${k.class} items in ${k.scope} scope readable ${c.ttl === null ? "with no ttl" : `for ${c.ttl} s`}, past the ceiling's ${k.ttl} s`,
      );
    else if (evicts(k) && c.ttl !== k.ttl)
      widen(
        `${path}.ttl`,
        k.ttl,
        c.ttl,
        `a different ttl beside the ceiling's ${k.eviction} budget changes which ${k.class} items count toward it, so a sweep may keep one the ceiling evicts`,
      );
    if (!evicts(k)) continue;
    if (c.eviction !== k.eviction)
      widen(
        `${path}.eviction`,
        k.eviction,
        c.eviction,
        c.eviction === "manual"
          ? `the candidate evicts nothing over the ${k.class} budget in ${k.scope} scope (manual asks); the ceiling evicts by ${k.eviction}`
          : `the candidate evicts ${k.class} items in ${k.scope} scope by ${c.eviction}, so it may keep one the ceiling's ${k.eviction} order evicts`,
      );
    if (c.budget === null || c.budget > (k.budget as number))
      widen(
        `${path}.budget`,
        k.budget,
        c.budget,
        `the candidate keeps ${c.budget === null ? "unbounded" : c.budget} active ${k.class} items in ${k.scope} scope, past the ceiling's ${k.budget}`,
      );
  }
  // protect_trusted turned on keeps the more trusted part of a budget
  // overage active (PROTECTED_ID), where the ceiling's sweep evicts it.
  const evicting = [...firstBy(ceiling.retention, (r) => `${r.scope}/${r.class}`).values()].filter(
    evicts,
  );
  if (
    !on(ceiling.trust?.protect_trusted) &&
    on(candidate.trust?.protect_trusted) &&
    evicting.length > 0
  )
    widen(
      "trust.protect_trusted",
      ceiling.trust?.protect_trusted,
      "on",
      `the candidate's sweep keeps a more trusted item over a budget the ceiling's sweep evicts (${evicting.map((r) => `${r.scope}/${r.class}`).join(", ")})`,
    );

  // Promotion.
  const cp = candidate.promotion;
  const kp = ceiling.promotion;
  if (cp.episodic_to_semantic.confirmations < kp.episodic_to_semantic.confirmations)
    widen(
      "promotion.episodic_to_semantic.confirmations",
      kp.episodic_to_semantic.confirmations,
      cp.episodic_to_semantic.confirmations,
      "the candidate promotes an episodic item on fewer confirmations",
    );
  if (cp.episodic_to_semantic.or_review && !kp.episodic_to_semantic.or_review)
    widen(
      "promotion.episodic_to_semantic.or_review",
      false,
      true,
      "the candidate lets a reviewer promote an episodic item without its confirmations",
    );
  const { replay_k: ck, replay_n: cn } = cp.procedural;
  const { replay_k: kk, replay_n: kn } = kp.procedural;
  // validationMeets needs at least replay_k passes, at least replay_n runs and
  // the rate; a replay runs exactly replay_n tasks (sizeProblem), so any other
  // replay_n admits a replay the ceiling refuses (review E2.20-1).
  if (ck < kk || cn !== kn || ck * kn < kk * cn)
    widen(
      "promotion.procedural",
      kp.procedural,
      cp.procedural,
      cn !== kn
        ? `the candidate admits a procedure on a replay of ${cn} held-out tasks; the ceiling's replay runs exactly ${kn}`
        : `the candidate admits a procedure at ${ck} of ${cn} replays, below the ceiling's ${kk} of ${kn}`,
    );

  // Grants.
  if (on(ceiling.grants?.expiry_cap) && !on(candidate.grants?.expiry_cap))
    widen(
      "grants.expiry_cap",
      "on",
      candidate.grants?.expiry_cap,
      "the candidate admits grants past 365 days; the ceiling caps them",
    );

  // Content guards.
  const cg = candidate.content_guards;
  const kg = ceiling.content_guards;
  for (const g of ["secrets", "pii"] as const)
    if (rank(RANK.guard, cg?.[g]) < rank(RANK.guard, kg?.[g]))
      widen(
        `content_guards.${g}`,
        kg?.[g],
        cg?.[g],
        `the candidate's ${g} guard is weaker than the ceiling's ${kg?.[g]}`,
      );
  if (rank(RANK.screen, cg?.injection_screen) < rank(RANK.screen, kg?.injection_screen))
    widen(
      "content_guards.injection_screen",
      kg?.injection_screen,
      cg?.injection_screen,
      `the candidate's injection screen is weaker than the ceiling's ${kg?.injection_screen}`,
    );
  const kMax = kg?.max_content_bytes;
  const cMax = cg?.max_content_bytes;
  if (kMax !== undefined && (cMax === undefined || cMax > kMax))
    widen(
      "content_guards.max_content_bytes",
      kMax,
      cMax,
      `the candidate admits content ${cMax === undefined ? "of any size" : `up to ${cMax} bytes`}, past the ceiling's ${kMax}`,
    );

  // Trust.
  if (on(ceiling.trust?.protect_trusted) && !on(candidate.trust?.protect_trusted))
    widen(
      "trust.protect_trusted",
      "on",
      candidate.trust?.protect_trusted,
      "the candidate lets a less trusted source rewrite or retire a more trusted item",
    );
  const ceilFloor = on(ceiling.trust?.unattested_floor);
  const candFloor = on(candidate.trust?.unattested_floor);
  if (ceilFloor && !candFloor)
    widen(
      "trust.unattested_floor",
      "on",
      candidate.trust?.unattested_floor,
      "the candidate records an unattested write at the kind its caller claims; the ceiling floors it",
    );
  if (!ceilFloor && candFloor) {
    // The floor relabels an unattested write as external, so it widens where
    // the candidate admits external and the ceiling refuses some other kind a
    // caller could claim: that write lands under the candidate only.
    const opened = LEVELS.filter((level) => {
      const c = candWrite.get(level);
      const k = ceilWrite.get(level);
      return (
        c?.allowed_sources.includes("external") === true &&
        k !== undefined &&
        ALL_KINDS.some((kind) => kind !== "external" && !k.allowed_sources.includes(kind as never))
      );
    });
    if (opened.length > 0)
      widen(
        "trust.unattested_floor",
        ceiling.trust?.unattested_floor,
        "on",
        `the candidate records an unattested write as external, which it admits in ${opened.join(", ")} scope, where the ceiling refuses some kind the caller could claim`,
      );
    // An opt-out naming a source covers a claimed write the floor relabels as
    // external, which it then no longer covers (review E2.20-6).
    const bySource = (ceiling.consent?.opt_outs ?? []).filter(
      (o) => o.source !== undefined && o.source !== "external",
    );
    if (bySource.length > 0 && candWrite.get("person")?.allowed_sources.includes("external"))
      widen(
        "trust.unattested_floor",
        ceiling.trust?.unattested_floor,
        "on",
        `the candidate records an unattested write as external, which the ceiling's opt-outs naming ${sortedSet(bySource.map((o) => o.source)).join(", ")} no longer cover`,
      );
    // Under protect_trusted the recorded kind decides what is shielded: an
    // item recorded at external is shielded from nothing, so a less trusted
    // source rewrites or retires what the ceiling, recording the claimed
    // kind, shields (verification N1); and the written kind decides which
    // items a budget eviction may take.
    if (on(candidate.trust?.protect_trusted))
      widen(
        "trust.unattested_floor",
        ceiling.trust?.unattested_floor,
        "on",
        "under protect_trusted the floored kind is shielded from no source, so a less trusted source may rewrite or retire an item the ceiling shields, and a budget eviction may take another victim",
      );
  }

  // Consent.
  const candOptOuts = new Set((candidate.consent?.opt_outs ?? []).map(canonicalJson));
  const dropped = (ceiling.consent?.opt_outs ?? []).filter(
    (o) => !candOptOuts.has(canonicalJson(o)),
  );
  if (dropped.length > 0)
    widen(
      "consent.opt_outs",
      sortedSet(ceiling.consent?.opt_outs ?? []),
      sortedSet(candidate.consent?.opt_outs ?? []),
      `the candidate drops ${dropped.length} of the ceiling's opt-outs, so writes they refuse would land`,
    );

  // Approval routes, by the route each target resolves to (routeFor: a
  // scope's own route before its level's), for every scope or level either
  // policy names and every level (review E2.20-2). Where the ceiling routes a
  // target, the candidate routes it too, to approvers among the ceiling's,
  // expiring no later; where the ceiling routes nothing, any eligible
  // reviewer approves with no expiry, and a candidate route only narrows that,
  // but for an owner's acceptance (ADR 0049), flagged as before.
  const targets = [
    ...new Set([
      ...LEVELS,
      ...(ceiling.approval?.routes ?? []).map((r) => r.scope),
      ...(candidate.approval?.routes ?? []).map((r) => r.scope),
    ]),
  ].sort();
  for (const target of targets) {
    const k = routeFor(ceiling, target);
    const c = routeFor(candidate, target);
    const path = `approval.routes.${target}`;
    if (k === undefined) {
      if (c?.approvers.includes("owner") === true && c.scope === target)
        widen(
          path,
          undefined,
          { approvers: sortedSet(c.approvers) },
          `the candidate lets the owner accept in ${target} (ADR 0049), which the ceiling has no route for`,
        );
      continue;
    }
    if (c === undefined) {
      widen(
        path,
        { approvers: sortedSet(k.approvers) },
        undefined,
        `the candidate routes no request into ${target}, so any eligible reviewer approves; the ceiling routes it to ${sortedSet(k.approvers).join(", ")}`,
      );
      continue;
    }
    const extra = c.approvers.filter((a) => !k.approvers.includes(a));
    if (extra.length > 0)
      widen(
        `${path}.approvers`,
        sortedSet(k.approvers),
        sortedSet(c.approvers),
        `the candidate's route for ${target} (${c.scope}) adds ${sortedSet(extra).join(", ")} as approvers`,
      );
    if (
      k.expires_after !== undefined &&
      (c.expires_after === undefined || c.expires_after > k.expires_after)
    )
      widen(
        `${path}.expires_after`,
        k.expires_after,
        c.expires_after,
        `the candidate keeps a request into ${target} open ${c.expires_after === undefined ? "with no expiry" : `for ${c.expires_after} s`}, past the ceiling's ${k.expires_after} s`,
      );
  }

  // Procedures.
  if (
    rank(RANK.scan, candidate.procedures?.safety_scan) <
    rank(RANK.scan, ceiling.procedures?.safety_scan)
  )
    widen(
      "procedures.safety_scan",
      ceiling.procedures?.safety_scan,
      candidate.procedures?.safety_scan,
      "the candidate's procedure safety scan is weaker than the ceiling's",
    );
  // Drift retires an admitted procedure (ADR 0011, card D4): its block and
  // the two lints.thresholds keys judgeDrift reads, which are part of the
  // ceiling though they sit under lints (review E2.20-4).
  const kd = driftSettings(ceiling);
  const cd = driftSettings(candidate);
  if (kd !== null) {
    if (cd === null)
      widen(
        "procedures.drift",
        ceiling.procedures?.drift,
        candidate.procedures?.drift,
        "the candidate never re-validates or retires an admitted procedure (no procedures.drift, or its replay-drift thresholds unset); the ceiling does",
      );
    else {
      if (kd.environment_change && !cd.environment_change)
        widen(
          "procedures.drift.environment_change",
          "on",
          candidate.procedures?.drift?.environment_change,
          "the candidate does not re-validate a procedure when its environment changes",
        );
      if (kd.period !== null && (cd.period === null || cd.period > kd.period))
        widen(
          "procedures.drift.period",
          kd.period,
          cd.period,
          "the candidate re-validates procedures less often than the ceiling",
        );
      if (cd.floor < kd.floor)
        widen(
          "lints.thresholds.replay-drift.success-floor",
          kd.floor,
          cd.floor,
          `the candidate keeps a procedure whose success rate is below the ceiling's floor ${kd.floor}`,
        );
      // More trials keep a drifted procedure longer; fewer restore a
      // drift-retired one sooner (Plane.revalidate restores only after the
      // minimum trials, verification N2): any change opens one of the two.
      if (cd.min_trials !== kd.min_trials)
        widen(
          "lints.thresholds.replay-drift.min-trials",
          kd.min_trials,
          cd.min_trials,
          cd.min_trials > kd.min_trials
            ? `the candidate waits for ${cd.min_trials} trials before retiring a drifted procedure; the ceiling, ${kd.min_trials}`
            : `the candidate restores a drift-retired procedure after ${cd.min_trials} trials; the ceiling waits for ${kd.min_trials}`,
        );
    }
  } else if (cd !== null)
    // Without drift settings Plane.revalidate refuses every restore; with
    // them, a drift-retired procedure held from an earlier policy may be
    // restored (verification N2).
    widen(
      "procedures.drift",
      ceiling.procedures?.drift,
      candidate.procedures?.drift,
      "the candidate restores a drift-retired procedure that reaches its floor; the ceiling has no drift, so it restores none",
    );

  return out;
}

/**
 * Refuses (InvalidCallError, a 400 on the HTTP API) a policy the loader would
 * refuse: a policy object a route takes from a request body never met the
 * loader, and a second rule for a key, which the evaluator resolves by its
 * first, or an option nothing builds would make the diff compare what the
 * plane does not decide by (review E2.20-9).
 */
export function refuseUnloadable(role: string, policy: Policy): void {
  const problems = policyProblems(policy);
  if (problems.length > 0)
    throw new InvalidCallError(
      `${role} ${policy.id}: ${problems.map((p) => `${p.path.join(".")}: ${p.message}`).join("; ")}`,
    );
}

/**
 * The diff of `candidate` against `baseline`, and its widenings against
 * `ceiling`, the baseline when none is named: a candidate that opens anything
 * the policy in force does not is not within it.
 */
export function policyDiff(
  baseline: Policy,
  candidate: Policy,
  ceiling: Policy = baseline,
): PolicyDiff {
  refuseUnloadable("candidate", candidate);
  if (ceiling !== baseline) refuseUnloadable("ceiling", ceiling);
  const widenings = ceilingWidenings(candidate, ceiling);
  return {
    baseline: label(baseline),
    candidate: label(candidate),
    ceiling: label(ceiling),
    changes: structuralChanges(baseline, candidate),
    widenings,
    within: widenings.length === 0,
  };
}

// The structural diff of two policies and the ceiling check (card E2.20).
//
// structuralChanges reads each policy as a keyed tree: write rules by scope
// level, read matrix rows by reader, retention rules by level and class,
// approval routes by scope, and every list of words (sources, classes,
// levels, lints, approvers, opt-outs) as a set. A change is one path of that
// tree whose value differs, so a reordered list is no change and a moved rule
// is a change of its fields, not a removal and an addition.
//
// ceilingWidenings says where a candidate allows more than a ceiling, on the
// dimensions the plane's deciders read (the definition and its reasons:
// docs/log/2026-12-01-e2-20-ceiling-definition.md). For every dimension the
// candidate must be at most as open as the ceiling:
//
//   write.<level>              no rule where the ceiling has none (the ceiling default-denies);
//     .allowed_sources         a subset of the ceiling's
//     .confidence_floor        at least the ceiling's
//     .forbidden_classes       a superset of the ceiling's
//     .requires_review         kept where the ceiling requires it
//   read.matrix.<reader>       no row where the ceiling has none; may_read a subset
//   read.honour_grants         not on where the ceiling has it off
//   retention.<level>/<class>  kept where the ceiling bounds it; ttl no larger, never null; budget
//                              the same where the candidate's gate admits the class at that level
//   promotion                  no fewer confirmations; review not added as a path; replay_k no
//                              lower and the pass rate replay_k/replay_n no lower
//   grants.expiry_cap          on where the ceiling has it on
//   content_guards             each guard no weaker (off, review, block; off, default, hardened);
//                              max_content_bytes no larger, never absent
//   trust                      protect_trusted and unattested_floor on where the ceiling has them on,
//                              and unattested_floor not added where it would admit what the ceiling refuses
//   consent.opt_outs           every opt-out of the ceiling kept, as written
//   approval.routes.<scope>    kept; approvers a subset; expires_after no longer; and no owner
//                              acceptance on a route the ceiling does not have
//   procedures                 safety_scan no weaker (off, report, hold); drift kept
//
// Lints, their thresholds and erasure are diffed but never a widening: the
// lints report and gate nothing at the write gate or the read filter (C5),
// and erasure decides how, not whether, a scope is erased.
//
// The check is sound against the deciders, not complete: no candidate that
// lands a write more openly, or admits a read the ceiling would not, passes
// it (test/property/ceiling.test.ts), while an equivalent rewrite (an
// opt-out split in two, a rule that admits nothing) may still be flagged.
//
// Taken as an idea (ADR 0037, mode idea): `opa test` and Cerbos (see
// cases.ts) for policy checks run as data. Pure: no I/O.
import { z } from "zod";
import { canonicalJson } from "../model.ts";
import { JsonValue, type Policy, type ScopeLevel } from "../schema.ts";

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

/** Does `rule` admit some write of `cls`: it exists, lists a source, and does not forbid the class? */
const admitsClass = (rule: Policy["write"][number] | undefined, cls: string) =>
  rule !== undefined &&
  rule.allowed_sources.length > 0 &&
  !rule.forbidden_classes.includes(cls as never);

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
  const ceilWrite = new Map(ceiling.write.map((r) => [r.scope, r]));
  const candWrite = new Map(candidate.write.map((r) => [r.scope, r]));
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
  const ceilRows = new Map(ceiling.read.matrix.map((r) => [r.reader, r.may_read]));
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

  // Retention: what stays readable, and how much.
  const candRet = new Map(candidate.retention.map((r) => [`${r.scope}/${r.class}`, r]));
  for (const k of ceiling.retention) {
    const key = `${k.scope}/${k.class}`;
    const c = candRet.get(key);
    const path = `retention.${key}`;
    // A budget bounds what writes bring in, so it matters only where the
    // candidate's gate admits the class; a ttl bounds every read of an item
    // already held, so it always does.
    const writable = admitsClass(candWrite.get(k.scope), k.class);
    if (c === undefined) {
      if (k.ttl !== null || (k.budget !== null && writable))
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
    if (writable && k.budget !== null && (c.budget === null || c.budget > k.budget))
      widen(
        `${path}.budget`,
        k.budget,
        c.budget,
        `the candidate keeps ${c.budget === null ? "unbounded" : c.budget} active ${k.class} items in ${k.scope} scope, past the ceiling's ${k.budget}`,
      );
  }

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
  if (ck < kk || ck * kn < kk * cn)
    widen(
      "promotion.procedural",
      kp.procedural,
      cp.procedural,
      `the candidate admits a procedure at ${ck} of ${cn} replays, below the ceiling's ${kk} of ${kn}`,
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

  // Approval routes.
  const candRoutes = new Map((candidate.approval?.routes ?? []).map((r) => [r.scope, r]));
  const ceilRoutes = new Map((ceiling.approval?.routes ?? []).map((r) => [r.scope, r]));
  for (const [scope, k] of [...ceilRoutes].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const c = candRoutes.get(scope);
    const path = `approval.routes.${scope}`;
    if (c === undefined) {
      widen(
        path,
        { approvers: sortedSet(k.approvers) },
        undefined,
        `the candidate drops the ${scope} route, so any eligible reviewer approves there`,
      );
      continue;
    }
    const extra = c.approvers.filter((a) => !k.approvers.includes(a));
    if (extra.length > 0)
      widen(
        `${path}.approvers`,
        sortedSet(k.approvers),
        sortedSet(c.approvers),
        `the candidate adds ${sortedSet(extra).join(", ")} as approvers of ${scope}`,
      );
    if (
      k.expires_after !== undefined &&
      (c.expires_after === undefined || c.expires_after > k.expires_after)
    )
      widen(
        `${path}.expires_after`,
        k.expires_after,
        c.expires_after,
        `the candidate keeps a ${scope} request open ${c.expires_after === undefined ? "with no expiry" : `for ${c.expires_after} s`}, past the ceiling's ${k.expires_after} s`,
      );
  }
  for (const [scope, c] of [...candRoutes].sort(([a], [b]) => (a < b ? -1 : 1)))
    if (!ceilRoutes.has(scope) && c.approvers.includes("owner"))
      widen(
        `approval.routes.${scope}`,
        undefined,
        { approvers: sortedSet(c.approvers) },
        `the candidate lets the owner accept in ${scope} (ADR 0049), which the ceiling has no route for`,
      );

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
  const kd = ceiling.procedures?.drift;
  const cd = candidate.procedures?.drift;
  if (on(kd?.environment_change) && !on(cd?.environment_change))
    widen(
      "procedures.drift.environment_change",
      "on",
      cd?.environment_change,
      "the candidate does not re-validate a procedure when its environment changes",
    );
  if (kd?.period !== undefined && (cd?.period === undefined || cd.period > kd.period))
    widen(
      "procedures.drift.period",
      kd.period,
      cd?.period,
      "the candidate re-validates procedures less often than the ceiling",
    );

  return out;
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

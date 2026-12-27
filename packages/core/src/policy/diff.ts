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
//                              max_content_bytes no larger, never absent; identifier_packs
//                              (TW47) every pack of the ceiling kept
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
//   confirmation.delegated     not open where the ceiling has it off (TW8; TW62: absent is open)
//   purposes                   no purpose the ceiling does not list; every forbid entry of the
//                              ceiling kept with every level; no reach higher than the ceiling's,
//                              a purpose with no reach entry reaching past every level (TW20)
//   offboarding                no completer the ceiling does not name; a redirect window no longer
//                              (none without the block, 30 days in a block that names none) (TW28)
//   procedures.person_content  kept where the ceiling has it, its threshold no higher (TW42)
//
// Card TW39's blocks are in the keyed tree too, so structuralChanges lists
// them. Nothing builds them yet, so policyDiff refuses a policy that sets
// one (refuseUnloadable); their rules are classified now, in the direction
// each building card confirms in its ADR, so lifting a refusal never makes
// the check fail open. POLICY_WIDENING and PROCEDURE_WIDENING classify every
// key of the policy and the procedure options, held to the schema's shape
// by a test.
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
// where the ceiling would not, but for one case: a write the candidate alone
// holds for review is no trusted item yet, so a less trusted source may
// rewrite it, held in its turn, where the ceiling, which landed it, refuses.
// A dimension the property does not draw is covered only by its unit case. An equivalent rewrite (an opt-out split in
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
import {
  JsonValue,
  type Policy,
  type ProcedureOptions,
  type ScopeLevel,
  SensitivityLevel,
} from "../schema.ts";
import { clearanceOn } from "./clearance.ts";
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

/** A clearance entry's key in the keyed tree (card GV10): its group, then its purpose, `*` for none. */
const clearanceKey = (c: { member?: string; reader?: string; purpose?: string }) =>
  `${c.member !== undefined ? `member ${c.member}` : `reader ${c.reader}`}/${c.purpose ?? "*"}`;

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
  // Card TW47: the identifier packs are a set of words, like every other list.
  const packs = p.content_guards?.identifier_packs;
  if (packs !== undefined)
    tree.content_guards = { ...p.content_guards, identifier_packs: sortedSet(packs) };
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
  // copied whole above): lists as sets, forbid and reach entries keyed by
  // purpose.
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
      // Card GV10: a reach keyed by its purpose, and by `<purpose>/<category>`
      // when it names a category.
      ...(p.purposes.reach === undefined
        ? {}
        : {
            reach: Object.fromEntries(
              p.purposes.reach.map(({ purpose, level, category }) => [
                category === undefined ? purpose : `${purpose}/${category}`,
                { level },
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
  // Card GV9's block, keyed by card GV10: the categories as a set, a default
  // by `<scope level>/<class>`, a clearance by its group (`member <scope>` or
  // `reader <level>`) and purpose (`/<purpose>`, `/*` for reads declaring
  // none), its reach by category, so a diff shows each clearance per group,
  // purpose and category; the labellers as written (card GV11's to key).
  if (p.sensitivity !== undefined) {
    const s = p.sensitivity;
    tree.sensitivity = {
      ...s,
      ...(s.categories === undefined ? {} : { categories: sortedSet(s.categories) }),
      ...(s.defaults === undefined
        ? {}
        : {
            defaults: Object.fromEntries(
              s.defaults.map(({ scope, class: c, ...d }) => [`${scope}/${c}`, d]),
            ),
          }),
      ...(s.clearance === undefined
        ? {}
        : {
            clearance: Object.fromEntries(
              s.clearance.map((c) => [clearanceKey(c), { reach: c.reach }]),
            ),
          }),
    };
  }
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
  // Card TW47: a pack of the ceiling the candidate drops holds fewer
  // identifiers; counted whatever the candidate's pii mode, since a pii
  // turned off is its own widening and turning it on again restores the pack.
  const cPacks = new Set(cg?.identifier_packs ?? []);
  const droppedPacks = (kg?.identifier_packs ?? []).filter((p) => !cPacks.has(p));
  if (droppedPacks.length > 0)
    widen(
      "content_guards.identifier_packs",
      kg?.identifier_packs,
      cg?.identifier_packs,
      `the candidate drops the identifier pack${droppedPacks.length === 1 ? "" : "s"} ${[...new Set(droppedPacks)].sort().join(", ")} the ceiling holds`,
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

  // Card TW39's options, classified in the direction each building card
  // confirms in its ADR (TW8, TW20, TW28, TW42). Nothing builds them yet and
  // policyDiff refuses a policy that sets one, so these run only when called
  // directly (load-options.test.ts) until a card lifts its refusal; they are
  // here so that lifting it never makes the check fail open.
  twinWidenings(candidate, ceiling, widen);

  return out;
}

/** WeClone's levels lowest first; a purpose with no reach entry reaches past the highest. */
const REACH_RANK = [...SensitivityLevel.options, "unbounded"] as const;
/**
 * The highest level a purpose's reach lets a read reach in `category` (`*`:
 * a category no entry names), as REACH_RANK's index: the lowest entry that
 * applies there, an entry with no category applying everywhere.
 */
const reachOf = (p: Policy, purpose: string, category = "*") =>
  Math.min(
    REACH_RANK.indexOf("unbounded"),
    ...(p.purposes?.reach ?? [])
      .filter((r) => r.purpose === purpose && (r.category === undefined || r.category === category))
      .map((r) => REACH_RANK.indexOf(r.level)),
  );

/** A clearance entry's reach in `category`, as REACH_RANK's index; -1 for a category it does not name. */
const entryReach = (reach: Record<string, string> | undefined, category: string) =>
  reach?.[category] === undefined ? -1 : REACH_RANK.indexOf(reach[category] as never);

/**
 * Card GV10's clearance against a ceiling: where the candidate lets some
 * group and purpose reach more, in some category, than the ceiling does.
 * Conservative, as the rest of the check is: a group and purpose the ceiling
 * names no entry for reaches nothing there, so a new entry, or a category
 * added to one, widens; a group's entry dropped widens (its members fall
 * back to their reader level's entry); a candidate with no clearance under a
 * ceiling with one opens every category to every reader. A default lowered
 * (or dropped, back to `normal`) widens, and so does a default moved to a
 * category in which some clearance of the candidate admits the default level
 * where it did not in the category before.
 */
function clearanceWidenings(
  candidate: Policy,
  ceiling: Policy,
  widen: (path: string, ceil: unknown, cand: unknown, reason: string) => void,
): void {
  const ceilEntries = ceiling.sensitivity?.clearance;
  const candEntries = candidate.sensitivity?.clearance;
  if (ceilEntries !== undefined && candEntries === undefined)
    widen(
      "sensitivity.clearance",
      Object.fromEntries(ceilEntries.map((c) => [clearanceKey(c), c.reach])),
      undefined,
      "the candidate sets no clearance, so every reader reaches every category at every level; the ceiling clears by group, purpose and category",
    );
  if (ceilEntries !== undefined && candEntries !== undefined) {
    const ceilBy = new Map(ceilEntries.map((c) => [clearanceKey(c), c]));
    const candBy = new Map(candEntries.map((c) => [clearanceKey(c), c]));
    for (const [key, c] of candBy) {
      const k = ceilBy.get(key);
      for (const category of Object.keys(c.reach).sort()) {
        const cr = entryReach(c.reach, category);
        const kr = entryReach(k?.reach, category);
        if (cr > kr)
          widen(
            `sensitivity.clearance.${key}.reach.${category}`,
            kr < 0 ? undefined : REACH_RANK[kr],
            REACH_RANK[cr],
            `the candidate clears ${key.replace(/\/\*$/, "").replace("/", " for ")} to ${REACH_RANK[cr]} in ${category}; the ceiling ${kr < 0 ? "reaches nothing there" : `stops at ${REACH_RANK[kr]}`}`,
          );
      }
    }
    for (const [key, k] of ceilBy)
      if (k.member !== undefined && !candBy.has(key))
        widen(
          `sensitivity.clearance.${key}`,
          k.reach,
          undefined,
          `the candidate drops the clearance of ${key.replace(/\/\*$/, "").replace("/", " for ")}, so its members fall back to their reader level's entry`,
        );
  }
  // Defaults: a lower level, or a category with a lower bar, opens items;
  // under a candidate without the filter they decide nothing.
  if (!clearanceOn(candidate)) return;
  const levelRank = (l: string | undefined) => REACH_RANK.indexOf((l ?? "normal") as never);
  const defaultsOf = (p: Policy) =>
    new Map((p.sensitivity?.defaults ?? []).map((d) => [`${d.scope}/${d.class}`, d]));
  const ceilDefaults = defaultsOf(ceiling);
  const candDefaults = defaultsOf(candidate);
  const admitsAt = (p: Policy, category: string, level: number) =>
    (p.sensitivity?.clearance ?? []).some((e) => entryReach(e.reach, category) >= level);
  for (const key of [...new Set([...ceilDefaults.keys(), ...candDefaults.keys()])].sort()) {
    const k = ceilDefaults.get(key);
    const c = candDefaults.get(key);
    if (levelRank(c?.level) < levelRank(k?.level))
      widen(
        `sensitivity.defaults.${key}.level`,
        k?.level ?? "normal",
        c?.level ?? "normal",
        `the candidate defaults ${key} items to ${c?.level ?? "normal"}; the ceiling to ${k?.level ?? "normal"}`,
      );
    const kc = k?.category ?? "general";
    const cc = c?.category ?? "general";
    const level = Math.max(levelRank(c?.level), levelRank(k?.level));
    if (kc !== cc && admitsAt(candidate, cc, level) && !admitsAt(candidate, kc, level))
      widen(
        `sensitivity.defaults.${key}.category`,
        kc,
        cc,
        `the candidate files ${key} items under ${cc}, where a clearance admits them at ${REACH_RANK[level]}; under ${kc} none does`,
      );
  }
}
/** Days a redirect answers: none without the block, 30 in a block that names none (TW28). */
const redirectDays = (p: Policy) =>
  p.offboarding === undefined ? 0 : (p.offboarding.redirect_days ?? 30);

/** Whether a policy leaves delegated confirmation open (card TW62: open unless `off`). */
const openConfirm = (p: Policy) => p.confirmation?.delegated !== "off";

function twinWidenings(
  candidate: Policy,
  ceiling: Policy,
  widen: (path: string, ceil: unknown, cand: unknown, reason: string) => void,
): void {
  // Confirmation (TW8, ADR 0063 decision 5; card TW62): delegated
  // confirmation lets an agent mint the person's statement; it is open unless
  // a policy sets it off, so a candidate widens a ceiling that closes it.
  if (openConfirm(candidate) && !openConfirm(ceiling))
    widen(
      "confirmation.delegated",
      ceiling.confirmation?.delegated,
      candidate.confirmation?.delegated,
      "the candidate lets an actor with delegated authority confirm a guess as the person's statement; the ceiling does not",
    );

  // Purposes (TW20): a purpose the ceiling does not list is a read it never
  // admits; a forbid is kept whole, every level of it; a reach is no higher.
  // A dropped block drops its forbids, flagged whatever TW20 decides for a
  // read with no purpose; a reach caps only a purpose a read can declare.
  const ceilList = ceiling.purposes?.list ?? [];
  const added = (candidate.purposes?.list ?? []).filter((p) => !ceilList.includes(p));
  if (added.length > 0)
    widen(
      "purposes.list",
      ceiling.purposes === undefined ? undefined : sortedSet(ceilList),
      sortedSet(candidate.purposes?.list ?? []),
      `the candidate lets a read declare ${sortedSet(added).join(", ")}, which the ceiling does not list`,
    );
  for (const k of ceiling.purposes?.forbid ?? []) {
    const c = candidate.purposes?.forbid?.find((f) => f.purpose === k.purpose);
    const lost = k.levels.filter((l) => !(c?.levels ?? []).includes(l));
    if (lost.length > 0)
      widen(
        `purposes.forbid.${k.purpose}`,
        sortedSet(k.levels),
        c === undefined ? undefined : sortedSet(c.levels),
        `the candidate lets a ${k.purpose} read reach ${sortedSet(lost).join(", ")} content, which the ceiling forbids it`,
      );
  }
  // Card GV10: a reach is per category where an entry names one; the cap in
  // a category is the lowest entry that applies there.
  // The categories some reach entry names, and `*` for every other.
  const reachCategories = sortedSet([
    "*",
    ...[...(candidate.purposes?.reach ?? []), ...(ceiling.purposes?.reach ?? [])].flatMap((r) =>
      r.category === undefined ? [] : [r.category],
    ),
  ]) as string[];
  for (const purpose of candidate.purposes?.list ?? []) {
    if (!ceilList.includes(purpose)) continue;
    for (const category of reachCategories) {
      const c = reachOf(candidate, purpose, category);
      const k = reachOf(ceiling, purpose, category);
      if (c > k)
        widen(
          category === "*" ? `purposes.reach.${purpose}` : `purposes.reach.${purpose}/${category}`,
          REACH_RANK[k],
          REACH_RANK[c],
          `the candidate lets a ${purpose} read reach ${REACH_RANK[c]} content${category === "*" ? "" : ` in ${category}`}; the ceiling stops it at ${REACH_RANK[k]}`,
        );
    }
  }
  clearanceWidenings(candidate, ceiling, widen);

  // Offboarding (TW28): a completer may finish another person's offboarding,
  // and the redirect window tells askers the successors.
  const ceilCompleters = ceiling.offboarding?.completers ?? [];
  const extra = (candidate.offboarding?.completers ?? []).filter(
    (c) => !ceilCompleters.includes(c),
  );
  if (extra.length > 0)
    widen(
      "offboarding.completers",
      ceiling.offboarding?.completers === undefined ? undefined : sortedSet(ceilCompleters),
      sortedSet(candidate.offboarding?.completers ?? []),
      `the candidate lets ${sortedSet(extra).join(", ")} complete an offboarding, which the ceiling does not`,
    );
  if (redirectDays(candidate) > redirectDays(ceiling))
    widen(
      "offboarding.redirect_days",
      redirectDays(ceiling),
      redirectDays(candidate),
      `the candidate answers a leaver's redirect for ${redirectDays(candidate)} days; the ceiling, ${redirectDays(ceiling)}`,
    );

  // Person content in procedures (TW42): the check refuses admission above
  // its threshold, so a higher threshold or none admits more.
  const kp = ceiling.procedures?.person_content;
  const cp = candidate.procedures?.person_content;
  if (kp !== undefined && cp === undefined)
    widen(
      "procedures.person_content",
      kp,
      undefined,
      "the candidate admits a procedure without the person-content check the ceiling runs",
    );
  else if (kp !== undefined && cp !== undefined && cp.threshold > kp.threshold)
    widen(
      "procedures.person_content.threshold",
      kp.threshold,
      cp.threshold,
      `the candidate admits a procedure overlapping person content up to ${cp.threshold}; the ceiling, ${kp.threshold}`,
    );
}

/** How ceilingWidenings treats one key of a policy shape. */
export interface WideningClass {
  /** True when ceilingWidenings has a rule for the key; false when it never widens. */
  widens: boolean;
  why: string;
}

/**
 * Every top-level key of the policy, classified (the review of card TW39,
 * 2026-12-05): load-options.test.ts holds this to Policy's shape, so a key
 * the schema gains without a classification fails a test instead of
 * passing the ceiling unchecked.
 */
export const POLICY_WIDENING: Record<keyof Policy, WideningClass> = {
  id: { widens: false, why: "the policy's name, which decides nothing" },
  version: { widens: false, why: "the policy's revision number, which decides nothing" },
  schema_version: { widens: false, why: "the document's format, which decides nothing" },
  write: { widens: true, why: "the write gate: sources, floor, forbidden classes, review" },
  read: { widens: true, why: "the read matrix and grant honouring decide every read" },
  retention: { widens: true, why: "ttl, budget and eviction decide what a sweep keeps" },
  promotion: { widens: true, why: "confirmations, review and replay decide what becomes active" },
  lints: {
    widens: true,
    why: "the replay-drift thresholds decide retirement and restore; other lints report only",
  },
  content_guards: { widens: true, why: "each guard holds or denies writes at the gate" },
  trust: { widens: true, why: "the floors decide a write's kind and what it may displace" },
  procedures: {
    widens: true,
    why: "the safety scan, drift and person-content check decide admission (PROCEDURE_WIDENING)",
  },
  consent: { widens: true, why: "an opt-out denies writes into a person scope" },
  erasure: { widens: false, why: "decides how a scope is erased at offboarding, not whether" },
  approval: { widens: true, why: "routes decide who may approve a held request, and for how long" },
  grants: { widens: true, why: "the expiry cap bounds how long a grant opens an item" },
  confirmation: {
    widens: true,
    why: "delegated confirmation lets an agent mint the person's statement (TW8)",
  },
  purposes: {
    widens: true,
    why: "the list, forbids and reaches decide what a declared purpose reads (TW20)",
  },
  offboarding: {
    widens: true,
    why: "completers finish another's offboarding; the redirect tells askers successors (TW28)",
  },
  sensitivity: {
    widens: true,
    why: "categories, defaults, clearances and labellers decide which labelled items a reader reaches (GV10, GV11)",
  },
};

/** Every key of the procedure options, classified as POLICY_WIDENING is. */
export const PROCEDURE_WIDENING: Record<keyof ProcedureOptions, WideningClass> = {
  safety_scan: { widens: true, why: "a weaker scan holds fewer candidates from admission" },
  drift: { widens: true, why: "drift retires and restores admitted procedures" },
  person_content: {
    widens: true,
    why: "a higher threshold or no check admits procedures carrying person content (TW42)",
  },
};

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

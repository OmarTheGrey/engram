// The guard's statistics (card GV23; ADR 0072 decisions 9 and 11, ADR 0073
// decisions 9, 15 and 19; plan section 10): the operator's view of how long
// each guard's stages take on this server, kept in process since the app
// started. Fixed-bucket histograms per stage (the five stages, the plane's
// whole call and the served time, from the request reaching the app to its
// answer built), counts per bucket and nothing else: no exact time, no sum,
// no maximum, no sample of anything (card GV23's fix pass, its decision on
// what a reader learns). The cold paths kept apart (the first guard after
// start today; a policy reload and a reach epoch's move once a card makes
// them happen); each guard's surface counted; and the guards that released
// nothing because the log could not answer. Never per actor, scope or item.
//
// Who reads them (card GV23's decision entries): a histogram of fetch times
// across all askers moves with what every other asker holds and asks, so the
// statistics are the operator's, never an asker's. A request may read them in
// process (the operator's own process, which holds the log itself), under the
// waiver (which already believes any local caller as any actor), and on a
// server with credentials, or an MCP session over HTTP with credentials, only
// as an actor `--stats-reader` names. Anyone else gets one refusal, the same
// bytes whatever the log holds. What a reader can still infer: STATS_NOTES.
//
// The work each guard costs is kept small and counted by tests: the per
// request plumbing (GuardStats.request) is built only for the guard and the
// statistics routes, whether a request may read them is decided only when
// the statistics route asks, and each stage's bucket is found once, by a
// binary search over the bounds, for the warm and the per-surface histograms
// alike.
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { GuardTimings, PrincipalStats } from "@engram/core";
import type { z } from "zod";
import type { AppAuth } from "./app.ts";
import { type Attestation, currentAttestation } from "./attest.ts";
import type { Principal } from "./auth.ts";
import {
  GUARD_STATS_BUCKETS_MS,
  type GuardBudget,
  type GuardHistogram,
  type GuardStatsResponse,
  type PercentileBound,
  type SloReport,
  STATS_STAGES,
  type StatsSurface,
} from "./contract.ts";

export { GUARD_STATS_BUCKETS_MS, STATS_STAGES };

export type Surface = z.infer<typeof StatsSurface>;
export type Stage = (typeof STATS_STAGES)[number];
export type ColdPath = "first_after_start" | "after_policy_reload" | "after_reach_epoch";
/**
 * The reasons a guard released nothing that this server observes: a log that
 * could not answer, a deadline that left nothing (card GV7), and admission
 * control's refusals (card GV22): an overload (a full queue, or a wait past
 * its bound) and an actor past its rate or its share of the queue. A server built without admission
 * control (the in-process app) counts no refusal, an observed zero.
 */
export type ReleasedNothing = "unavailable" | "deadline" | "overload" | "rate";

/**
 * Card GV7 (proposed, ADR 0073 decision 5): how much later than its deadline
 * a guard may answer before it counts as late. The deadline does not cover
 * the read event's final sync or the work around the plane's call.
 */
export const DEADLINE_TOLERANCE_MS = 5;
type Histogram = z.infer<typeof GuardHistogram>;
type Bound = z.infer<typeof PercentileBound>;
type Budget = z.infer<typeof GuardBudget>;
type Snapshot = z.infer<typeof GuardStatsResponse>;

/** The five stages in the plane's order, as GuardTimings names them. */
const PLANE_STAGES = ["resolve", "fetch", "filter", "rank", "record"] as const;

/**
 * The bucket `v` falls in: the first index whose bound is at least `v`, or
 * `bounds.length` for above the last. A binary search, so at most
 * ceil(log2(bounds.length + 1)) bounds are read (5 for the 22 bounds).
 */
export function bucketIndex(bounds: ArrayLike<number>, v: number): number {
  let lo = 0;
  let hi = bounds.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (v <= (bounds[mid] as number)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * The bucket that holds the q-th quantile of `counts` (nearest rank), as
 * `above_ms` and `at_most_ms`; null for an empty histogram. `counts` has one
 * entry per bound and one more for above the last.
 */
export function percentileBound(
  counts: readonly number[],
  bounds: readonly number[],
  q: number,
): Bound | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const rank = Math.max(1, Math.ceil(q * total));
  let seen = 0;
  for (const [i, c] of counts.entries()) {
    seen += c;
    if (seen >= rank)
      return { above_ms: i === 0 ? 0 : (bounds[i - 1] as number), at_most_ms: bounds[i] ?? null };
  }
  return { above_ms: bounds.at(-1) ?? 0, at_most_ms: null };
}

/** One histogram's running state: a count per bucket, nothing exact. */
class Running {
  readonly counts: number[];
  count = 0;
  constructor(buckets: number) {
    this.counts = Array(buckets).fill(0);
  }
  add(bucket: number) {
    this.counts[bucket] = (this.counts[bucket] as number) + 1;
    this.count++;
  }
  shown(bounds: readonly number[]): Histogram {
    return {
      count: this.count,
      counts: [...this.counts],
      p50_ms: percentileBound(this.counts, bounds, 0.5),
      p99_ms: percentileBound(this.counts, bounds, 0.99),
    };
  }
}

/** A set of histograms, one per stage, in STATS_STAGES' order. */
class Stages {
  readonly by: Running[];
  constructor(buckets: number) {
    this.by = STATS_STAGES.map(() => new Running(buckets));
  }
  /** One guard's buckets, -1 where a stage has no time. */
  add(buckets: readonly number[]) {
    for (let s = 0; s < buckets.length; s++) {
      const b = buckets[s] as number;
      if (b >= 0) (this.by[s] as Running).add(b);
    }
  }
  shown(bounds: readonly number[]) {
    return Object.fromEntries(
      STATS_STAGES.map((s, i) => [s, (this.by[i] as Running).shown(bounds)]),
    ) as Record<Stage, Histogram>;
  }
}

/** The guards of one cold path, or of the warm ones. */
class Group {
  guards = 0;
  readonly surfaces = new Map<Surface, number>();
  readonly stages: Stages;
  readonly bySurface = new Map<Surface, Stages>();
  private readonly buckets: number;
  constructor(buckets: number) {
    this.buckets = buckets;
    this.stages = new Stages(buckets);
  }
  /** One guard, its buckets found once and shared by both histogram sets. */
  add(surface: Surface, buckets: readonly number[]) {
    this.guards++;
    this.surfaces.set(surface, (this.surfaces.get(surface) ?? 0) + 1);
    this.stages.add(buckets);
    let s = this.bySurface.get(surface);
    if (s === undefined) {
      s = new Stages(this.buckets);
      this.bySurface.set(surface, s);
    }
    s.add(buckets);
  }
}

const sortedEntries = <V>(m: Map<Surface, V>): [Surface, V][] =>
  [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/** A time a histogram takes: finite and not negative (a negative one is 0); anything else none. */
const timeOf = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : null;

/** What one guard tells the statistics: its stage times (null without a timer) and its served time. */
export interface GuardObservation {
  surface: Surface;
  timings: GuardTimings | null;
  served_ms: number | null;
  /** Card GV7: the guard's deadline and what it did, when it had one. */
  deadline?: GuardDeadlineReport;
}

/** Card GV7: a guard with a deadline, as the statistics count it. */
export interface GuardDeadlineReport {
  ms: number;
  /** Whether it ran every stage in full. */
  complete: boolean;
  /** Whether the deadline cut it and it returned no item. */
  nothing: boolean;
}

/**
 * What the guard route reports of one guard (routes.ts), before the app adds
 * its served time: its stage times, the only part the statistics keep (card
 * GV49 removed the count released and the complete flag, which nothing read).
 */
export interface GuardReport {
  timings: GuardTimings | null;
  /** Card GV21: the guard's database connection was lost, so it released nothing. */
  lost?: true;
  /** Card GV7: present on a guard with a deadline. */
  deadline?: GuardDeadlineReport;
}

/** The notes every snapshot carries: what the numbers are, what a reader can infer, and what is not measured yet. */
export const STATS_NOTES = [
  "A percentile is the bucket that holds it (nearest rank over fixed buckets): above above_ms and at most at_most_ms; the buckets are buckets_ms, then one for above the last.",
  "served runs from the request reaching the app to its answer built, credential check included; it ends before the response leaves and before the decision export, which is flushed after the response. guard is the plane's own call, the five stages' sum.",
  "No exact time is kept or answered: counts per bucket only, so a reader learns each guard's stage times to its bucket, never to the microsecond.",
  "What a reader can still infer, so trust a stats reader as you would a reader of the export: by polling between guards, each guard's bucket per stage and roughly when it ran; how many guards every asker made and through which surface; and, since fetch and filter grow with how many of the asker's reachable items matched, how much an asker's question matched. Never an actor, a scope, an item or a word.",
  "The first guard after start is kept apart (cold.first_after_start), bucketed like the rest: it pays what the process does once.",
  "after_policy_reload holds the first guard after a start whose open recorded a policy change (engram/policy/change, card GV32b), kept there in place of first_after_start; the server reads its policy once, at start, so it is null unless the start changed the policy.",
  "after_reach_epoch stays null: a guard on the text index, the default, resolves no reach and keeps none, so none is colder than another after a change; with --retrieval store these statistics do not tell the first guard after the reach epoch moved from any other, so one that rebuilt its reach is counted as warm.",
  "The resolve stage of a guard on the text index is its wait for the log's lock and the count of what its asker reaches, and on Postgres the exchange that carries the reads it sends ahead, its fetch among them; with --retrieval store it is the reading of the asker's reach, before the lock, and the wait falls in fetch.",
  "released_nothing.overload counts guards admission control refused as an overload, a full queue or a wait past its bound, and released_nothing.rate those refused for their actor's rate or its share of the queue (card GV22; zero on a server built without admission control, the in-process app); released_nothing.deadline counts guards whose deadline left nothing (card GV7); unavailable counts guards the log could not answer. A refused guard is in no histogram.",
  "deadlines counts the guards with a deadline, the ones cut, and the ones answered later than their deadline plus tolerance_ms on the server's timer: the deadline-miss rate (card GV7).",
] as const;

/** Per request, what the guard and the statistics routes need of the statistics (GuardStats.request). */
export interface StatsPlumbing {
  /** Whether this request may read the statistics (statsAllowed); decided once, when first asked. */
  allowed(): boolean;
  /** The guard route's report of its guard; recorded once the answer is built. */
  observe(report: GuardReport): void;
  /** The answer is built: records the reported guard, if any, with its served time. */
  answered(servedMs: number | null): void;
  /** The route failed with `status`: a guard the log could not answer released nothing. */
  failed(status: number): void;
}

/** What GuardStats.request is told of a request. */
export interface StatsRequest {
  auth: AppAuth | undefined;
  principal: Principal | undefined;
  readers: readonly string[];
  /** The in-process app's surface (AppOptions.surface). */
  inProcess: Surface | undefined;
  /** True for the guard route, whose failures count as unavailable. */
  guard: boolean;
}

/**
 * A server's guard statistics since `since` (see the module comment). One
 * per app; `record` takes each guard as the route answers it.
 */
export class GuardStats {
  readonly since: string;
  private readonly bounds: ArrayLike<number>;
  private readonly shownBounds: readonly number[];
  private readonly buckets: number;
  private readonly warm: Group;
  private readonly cold: Record<ColdPath, Group | null> = {
    first_after_start: null,
    after_policy_reload: null,
    after_reach_epoch: null,
  };
  private next: ColdPath | null = "first_after_start";
  private unavailable = 0;
  /** Card GV22: admission control's refusals. */
  private overload = 0;
  private rate = 0;
  /** Card GV7: the deadline counts. */
  private readonly deadlines = { guards: 0, cut: 0, late: 0, timed: 0, nothing: 0 };

  /**
   * `bounds` are the buckets' upper bounds, GUARD_STATS_BUCKETS_MS unless a
   * test passes its own (a counting proxy, to hold the bucket search to its
   * reads).
   */
  constructor(since: string, bounds: ArrayLike<number> = GUARD_STATS_BUCKETS_MS) {
    this.since = since;
    this.bounds = bounds;
    this.shownBounds = Array.from({ length: bounds.length }, (_, i) => bounds[i] as number);
    this.buckets = bounds.length + 1;
    this.warm = new Group(this.buckets);
  }

  /**
   * Marks the next guard as a cold path's: a later card calls this when its
   * server reloads its policy or the reach epoch moves (cards GV4 and GV32).
   * Card GV32b: the server reads its policy only at start, so a recorded
   * policy change comes with a start; its first guard is the first under the
   * new policy and is kept under after_policy_reload in place of
   * first_after_start, so an operator sees what the first guard after a
   * policy change cost.
   */
  coldNext(path: Exclude<ColdPath, "first_after_start">): void {
    if (this.next === null) this.next = path;
    else if (path === "after_policy_reload" && this.next === "first_after_start") this.next = path;
  }

  /** One guard answered. Each stage's bucket is found once; a time that is no finite number is left out. */
  record(o: GuardObservation): void {
    const found = STATS_STAGES.map(() => -1);
    if (o.timings !== null) {
      let sum = 0;
      for (let i = 0; i < PLANE_STAGES.length; i++) {
        const t = timeOf(o.timings[PLANE_STAGES[i] as (typeof PLANE_STAGES)[number]]);
        if (t === null) {
          sum = Number.NaN;
          continue;
        }
        found[i] = bucketIndex(this.bounds, t);
        sum += t;
      }
      const guard = timeOf(sum);
      if (guard !== null) found[5] = bucketIndex(this.bounds, guard);
    }
    const served = timeOf(o.served_ms);
    if (served !== null) found[6] = bucketIndex(this.bounds, served);
    if (o.deadline !== undefined) {
      const d = this.deadlines;
      d.guards++;
      if (!o.deadline.complete) d.cut++;
      if (o.deadline.nothing) d.nothing++;
      if (served !== null) {
        d.timed++;
        if (served > o.deadline.ms + DEADLINE_TOLERANCE_MS) d.late++;
      }
    }
    const path = this.next;
    this.next = null;
    if (path === null) {
      this.warm.add(o.surface, found);
      return;
    }
    let group = this.cold[path];
    if (group === null) {
      group = new Group(this.buckets);
      this.cold[path] = group;
    }
    group.add(o.surface, found);
  }

  /**
   * One guard that released nothing: the log could not answer, or admission
   * control refused it (card GV22). A deadline that left nothing is counted
   * by record.
   */
  releasedNothing(reason: ReleasedNothing): void {
    if (reason === "unavailable") this.unavailable++;
    else if (reason === "overload") this.overload++;
    else if (reason === "rate") this.rate++;
  }

  /**
   * The plumbing of one request to the guard or the statistics route (the
   * app builds it for no other route). Whether the request may read the
   * statistics is decided only when `allowed` is first called, which only the
   * statistics route does.
   */
  request(r: StatsRequest): StatsPlumbing {
    let report: GuardReport | undefined;
    let decided: boolean | undefined;
    return {
      allowed: () => {
        if (decided === undefined)
          decided = statsAllowed({
            auth: r.auth,
            principal: r.principal,
            attestation: currentAttestation(),
            readers: r.readers,
          });
        return decided;
      },
      observe: (o) => {
        report = o;
      },
      answered: (servedMs) => {
        if (report === undefined) return;
        // Card GV21: a lost connection is an outage, whatever its status: not a
        // guard whose times say anything of the guard.
        if (report.lost) {
          this.releasedNothing("unavailable");
          return;
        }
        this.record({
          surface: surfaceOf({
            auth: r.auth,
            attestation: currentAttestation(),
            inProcess: r.inProcess,
          }),
          timings: report.timings,
          served_ms: servedMs,
          ...(report.deadline === undefined ? {} : { deadline: report.deadline }),
        });
      },
      failed: (status) => {
        // A refused call (400, 403, 501) is no outage (plan rule 5).
        if (r.guard && (status === 500 || status === 503)) this.releasedNothing("unavailable");
      },
    };
  }

  /**
   * The statistics as POST /guard/stats answers them; `adoption` is the
   * background loop's own counts, `principal` the log handle's principal
   * snapshot counts (card GV4; card GV52's row 10), null when not given.
   */
  snapshot(
    adoption?: {
      passes: number;
      failures: number;
      last_error: string | null;
      stopped_hung: boolean;
    },
    principal?: Pick<PrincipalStats, "hits" | "builds" | "carried" | "refused">,
  ): Snapshot {
    const bounds = this.shownBounds;
    const coldShown = (g: Group | null) =>
      g === null
        ? null
        : {
            guards: g.guards,
            surfaces: Object.fromEntries(sortedEntries(g.surfaces)),
            stages: g.stages.shown(bounds),
          };
    const surfaces = new Map<Surface, number>(this.warm.surfaces);
    for (const g of Object.values(this.cold))
      for (const [s, n] of g?.surfaces ?? []) surfaces.set(s, (surfaces.get(s) ?? 0) + n);
    return {
      since: this.since,
      buckets_ms: [...bounds],
      guards: [...surfaces.values()].reduce((a, b) => a + b, 0),
      surfaces: Object.fromEntries(sortedEntries(surfaces)),
      warm: {
        guards: this.warm.guards,
        stages: this.warm.stages.shown(bounds),
        by_surface: Object.fromEntries(
          sortedEntries(this.warm.bySurface).map(([s, st]) => [s, st.shown(bounds)]),
        ),
      },
      cold: {
        first_after_start: coldShown(this.cold.first_after_start),
        after_policy_reload: coldShown(this.cold.after_policy_reload),
        after_reach_epoch: coldShown(this.cold.after_reach_epoch),
      },
      released_nothing: {
        deadline: this.deadlines.nothing,
        overload: this.overload,
        rate: this.rate,
        unavailable: this.unavailable,
      },
      deadlines: {
        guards: this.deadlines.guards,
        cut: this.deadlines.cut,
        late: this.deadlines.late,
        timed: this.deadlines.timed,
        tolerance_ms: DEADLINE_TOLERANCE_MS,
        miss_rate: this.deadlines.timed === 0 ? null : this.deadlines.late / this.deadlines.timed,
      },
      adoption:
        adoption === undefined
          ? null
          : {
              passes: adoption.passes,
              failures: adoption.failures,
              // The class only (Error: message), never the message, which can hold a path.
              last_error:
                adoption.last_error === null
                  ? null
                  : (/^([A-Za-z][A-Za-z0-9]*):/.exec(adoption.last_error)?.[1] ?? "Error"),
              stopped_hung: adoption.stopped_hung,
            },
      snapshot:
        principal === undefined
          ? null
          : {
              hits: principal.hits,
              builds: principal.builds,
              carried: principal.carried,
              refused: principal.refused,
              hit_rate:
                principal.hits + principal.builds + principal.carried === 0
                  ? null
                  : principal.hits / (principal.hits + principal.builds + principal.carried),
            },
      notes: [...STATS_NOTES],
    };
  }
}

/**
 * What --slo prints above its rows (card GV23's decision entries): an
 * observed service time compared with a proposed level the way card GV2's
 * table compares, which is not the level's measurement.
 */
export const SLO_WHAT =
  "observed service times on this server since it started, compared with the proposed service level as the performance budget's table compares them: each stage's median against its proposed share, the served time's median and p99 against the level, a bucket taken as the interval (within when it ends at or under the limit, over when it starts at or above it); served ends when the answer is built, so the response leaving, the transport and the decision export after it are not in it; not the registered measurement, which only that table judges under its workload, its recorded calibration and confirmed quiet limits (research/configs/guard-quiet-limits.json); cold paths left out";

/** The fewest warm guards a percentile needs before its bucket says anything: 2 for p50, 100 for p99. */
export const SLO_NEEDS = { p50: 2, p99: 100 } as const;
const NEEDS = SLO_NEEDS;

/**
 * The warm guards against `budget`, as card GV2's table sets them
 * (research/scripts/perf_budget.py: verdict_of for the level, work_rows'
 * stage medians beside their shares): the served time's p50 and p99 against
 * the level, then each stage's p50 against its proposed share. A row is
 * within when its percentile's bucket ends at or under the limit, over when
 * it starts at or above it (a bucket's lower bound is exclusive, so every
 * guard in it is above the limit), spans when the limit lies inside it,
 * too_few below NEEDS.
 */
export function sloReport(
  s: { buckets_ms: readonly number[]; warm: { guards: number; stages: Record<Stage, Histogram> } },
  budget: Budget,
): z.infer<typeof SloReport> {
  const row = (stage: Stage, quantile: "p50" | "p99", limit: number) => {
    const h = s.warm.stages[stage];
    const observed = percentileBound(h.counts, s.buckets_ms, quantile === "p50" ? 0.5 : 0.99);
    const verdict =
      h.count < NEEDS[quantile] || observed === null
        ? ("too_few" as const)
        : observed.at_most_ms !== null && observed.at_most_ms <= limit
          ? ("within" as const)
          : observed.above_ms >= limit
            ? ("over" as const)
            : ("spans" as const);
    return { stage, quantile, limit_ms: limit, observed, guards: h.count, verdict };
  };
  return {
    what: SLO_WHAT,
    source: budget.source,
    rows: [
      row("served", "p50", budget.p50_ms),
      row("served", "p99", budget.p99_ms),
      ...PLANE_STAGES.map((stage) => row(stage, "p50", budget.stages_ms[stage])),
    ],
  };
}

/** research/configs/perf-budget.json in the checkout this package runs from. */
export const PERF_BUDGET_PATH = resolve(
  import.meta.dirname,
  "../../../research/configs/perf-budget.json",
);

/** A budget file that cannot be used; the CLI reports it as usage. */
export class BudgetFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetFileError";
  }
}

/**
 * Card GV2's proposed level and stage shares from a perf-budget file's guard
 * block (`level.p50_ms`, `level.p99_ms`, `stages_ms`), PERF_BUDGET_PATH by
 * default; `source` names the file as given.
 */
export function readGuardBudget(path?: string, cwd = process.cwd()): Budget {
  const file = path === undefined ? PERF_BUDGET_PATH : isAbsolute(path) ? path : resolve(cwd, path);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new BudgetFileError(
      `${path ?? file}: not a readable JSON file (${(e as Error).message})`,
    );
  }
  const g = (
    raw as { guard?: { level?: Record<string, unknown>; stages_ms?: Record<string, unknown> } }
  ).guard;
  const num = (v: unknown, name: string) => {
    if (typeof v !== "number" || !(v > 0))
      throw new BudgetFileError(
        `${path ?? file}: guard.${name} is not a positive number of milliseconds`,
      );
    return v;
  };
  return {
    p50_ms: num(g?.level?.p50_ms, "level.p50_ms"),
    p99_ms: num(g?.level?.p99_ms, "level.p99_ms"),
    stages_ms: {
      resolve: num(g?.stages_ms?.resolve, "stages_ms.resolve"),
      fetch: num(g?.stages_ms?.fetch, "stages_ms.fetch"),
      filter: num(g?.stages_ms?.filter, "stages_ms.filter"),
      rank: num(g?.stages_ms?.rank, "stages_ms.rank"),
      record: num(g?.stages_ms?.record, "stages_ms.record"),
    },
    source: path ?? "research/configs/perf-budget.json",
  };
}

/** Why the route refuses: one message, naming no caller and no reader. */
export const STATS_REFUSAL =
  "the guard statistics are the operator's: a server with credentials answers them only to the actors its operator named with --stats-reader when starting it (engram serve, engram mcp --http; card GV23); read them in process, or with a reader's credential";

/** A caller the statistics are not shown to (app.ts answers 403 forbidden_actor). */
export class StatsRefusedError extends Error {
  constructor() {
    super(STATS_REFUSAL);
    this.name = "StatsRefusedError";
  }
}

/**
 * Whether a request may read the statistics (see the module comment): on a
 * server with credentials, only a principal `readers` names; under the
 * waiver, anyone; in process, anyone, unless the request is an MCP session
 * over HTTP with a verified actor (its attestation), which must be a reader.
 */
export function statsAllowed(request: {
  auth: AppAuth | undefined;
  principal: Principal | undefined;
  attestation: Attestation | undefined;
  readers: readonly string[];
}): boolean {
  const { auth, principal, attestation, readers } = request;
  if (auth?.mode === "credentials")
    return principal !== undefined && readers.includes(principal.actor.id);
  if (auth?.mode === "insecure-loopback") return true;
  if (attestation?.surface === "mcp_http" && attestation.method !== "insecure_loopback")
    return readers.includes(attestation.actor);
  return true;
}

/** The surface a guard came through, from what the app knows of the request. */
export function surfaceOf(request: {
  auth: AppAuth | undefined;
  attestation: Attestation | undefined;
  inProcess: Surface | undefined;
}): Surface {
  if (request.auth !== undefined) return request.auth.surface === "mcp_http" ? "mcp_http" : "http";
  if (request.attestation?.surface === "mcp_http") return "mcp_http";
  if (request.attestation?.surface === "http") return "http";
  return request.inProcess ?? "in_process";
}

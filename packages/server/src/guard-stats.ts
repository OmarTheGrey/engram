// The guard's statistics (card GV23; ADR 0072 decisions 9 and 11, ADR 0073
// decisions 9, 15 and 19; plan section 10): the operator's view of how long
// each guard's stages take on this server, kept in process since the app
// started. Fixed-bucket histograms per stage (the five stages, the plane's
// whole call and the served time, from the request reaching the app to its
// answer built), no sample of anything but a time; the cold paths kept apart
// (the first guard after start today; a policy reload and a reach epoch's
// move once a card makes them happen); each guard's surface counted; and the
// guards that released nothing, by reason. Never per actor, scope or item.
//
// Who reads them (card GV23's decision entry): a histogram of fetch times
// across all askers moves with what every other asker holds and asks, so the
// statistics are the operator's, never an asker's. statsAllowed answers in
// process (the operator's own process, which holds the log itself), under the
// waiver (which already believes any local caller as any actor), and on a
// server with credentials only to the actors `--stats-reader` names. Anyone
// else gets one refusal, the same bytes whatever the log holds.
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { GuardTimings } from "@engram/core";
import type { z } from "zod";
import type { AppAuth } from "./app.ts";
import type { Attestation } from "./attest.ts";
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
export type ReleasedNothing = "deadline" | "overload" | "unavailable";
type Histogram = z.infer<typeof GuardHistogram>;
type Bound = z.infer<typeof PercentileBound>;
type Budget = z.infer<typeof GuardBudget>;
type Snapshot = z.infer<typeof GuardStatsResponse>;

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

/** One histogram's running state. */
class Running {
  readonly counts: number[] = Array(GUARD_STATS_BUCKETS_MS.length + 1).fill(0);
  count = 0;
  sum = 0;
  max = 0;
  observe(ms: number) {
    const v = Math.max(0, ms);
    const found = GUARD_STATS_BUCKETS_MS.findIndex((b) => v <= b);
    const i = found < 0 ? GUARD_STATS_BUCKETS_MS.length : found;
    this.counts[i] = (this.counts[i] ?? 0) + 1;
    this.count++;
    this.sum += v;
    this.max = Math.max(this.max, v);
  }
  shown(): Histogram {
    return {
      count: this.count,
      sum_ms: this.sum,
      max_ms: this.max,
      counts: [...this.counts],
      p50_ms: percentileBound(this.counts, GUARD_STATS_BUCKETS_MS, 0.5),
      p99_ms: percentileBound(this.counts, GUARD_STATS_BUCKETS_MS, 0.99),
    };
  }
}

/** A set of histograms, one per stage. */
class Stages {
  readonly by = Object.fromEntries(STATS_STAGES.map((s) => [s, new Running()])) as Record<
    Stage,
    Running
  >;
  observe(times: Partial<Record<Stage, number>>) {
    for (const s of STATS_STAGES) {
      const t = times[s];
      if (t !== undefined) this.by[s].observe(t);
    }
  }
  shown() {
    return Object.fromEntries(STATS_STAGES.map((s) => [s, this.by[s].shown()])) as Record<
      Stage,
      Histogram
    >;
  }
}

/** The guards of one cold path, or of the warm ones. */
class Group {
  guards = 0;
  readonly surfaces = new Map<Surface, number>();
  readonly stages = new Stages();
  readonly bySurface = new Map<Surface, Stages>();
  add(surface: Surface, times: Partial<Record<Stage, number>>) {
    this.guards++;
    this.surfaces.set(surface, (this.surfaces.get(surface) ?? 0) + 1);
    this.stages.observe(times);
    let s = this.bySurface.get(surface);
    if (s === undefined) {
      s = new Stages();
      this.bySurface.set(surface, s);
    }
    s.observe(times);
  }
}

const sortedEntries = <V>(m: Map<Surface, V>): [Surface, V][] =>
  [...m.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/** What one guard tells the statistics: its stage times (null without a timer) and its served time. */
export interface GuardObservation {
  surface: Surface;
  timings: GuardTimings | null;
  served_ms: number | null;
}

/** The notes every snapshot carries: what the numbers are, and the cold paths that cannot happen yet. */
export const STATS_NOTES = [
  "A percentile is the bucket that holds it (nearest rank over fixed buckets): above above_ms and at most at_most_ms; the buckets are buckets_ms, then one for above the last.",
  "served runs from the request reaching the app to its answer built, credential check included; guard is the plane's own call, the five stages' sum.",
  "The first guard after start is kept apart (cold.first_after_start): it pays what the process does once.",
  "after_policy_reload stays null: the server reads its policy once, at start, and never reloads it.",
  "after_reach_epoch stays null: there is no reach epoch until card GV4.",
  "Times and counts only, the operator's: never per actor, scope or item, and never in an asker's answer.",
] as const;

/**
 * A server's guard statistics since `since` (see the module comment). One
 * per app; `record` takes each guard as the route answers it.
 */
export class GuardStats {
  readonly since: string;
  private readonly warm = new Group();
  private readonly cold: Record<ColdPath, Group | null> = {
    first_after_start: null,
    after_policy_reload: null,
    after_reach_epoch: null,
  };
  private next: ColdPath | null = "first_after_start";
  private readonly released: Record<ReleasedNothing, number> = {
    deadline: 0,
    overload: 0,
    unavailable: 0,
  };

  constructor(since: string) {
    this.since = since;
  }

  /**
   * Marks the next guard as a cold path's: a later card calls this when its
   * server reloads its policy or the reach epoch moves (cards GV4 and GV32).
   */
  coldNext(path: Exclude<ColdPath, "first_after_start">): void {
    if (this.next === null) this.next = path;
  }

  /** One guard answered. */
  record(o: GuardObservation): void {
    const times: Partial<Record<Stage, number>> = {};
    if (o.timings !== null) {
      let sum = 0;
      for (const stage of ["resolve", "fetch", "filter", "rank", "record"] as const) {
        times[stage] = o.timings[stage];
        sum += o.timings[stage];
      }
      times.guard = sum;
    }
    if (o.served_ms !== null) times.served = o.served_ms;
    const path = this.next;
    this.next = null;
    if (path === null) {
      this.warm.add(o.surface, times);
      return;
    }
    let group = this.cold[path];
    if (group === null) {
      group = new Group();
      this.cold[path] = group;
    }
    group.add(o.surface, times);
  }

  /** One guard that released nothing, by reason. */
  releasedNothing(reason: ReleasedNothing): void {
    this.released[reason]++;
  }

  /** The statistics as POST /guard/stats answers them; `adoption` is the background loop's own counts. */
  snapshot(adoption?: {
    passes: number;
    failures: number;
    last_error: string | null;
    stopped_hung: boolean;
  }): Snapshot {
    const coldShown = (g: Group | null) =>
      g === null
        ? null
        : {
            guards: g.guards,
            surfaces: Object.fromEntries(sortedEntries(g.surfaces)),
            stages: g.stages.shown(),
          };
    const surfaces = new Map<Surface, number>(this.warm.surfaces);
    for (const g of Object.values(this.cold))
      for (const [s, n] of g?.surfaces ?? []) surfaces.set(s, (surfaces.get(s) ?? 0) + n);
    return {
      since: this.since,
      buckets_ms: [...GUARD_STATS_BUCKETS_MS],
      guards: [...surfaces.values()].reduce((a, b) => a + b, 0),
      surfaces: Object.fromEntries(sortedEntries(surfaces)),
      warm: {
        guards: this.warm.guards,
        stages: this.warm.stages.shown(),
        by_surface: Object.fromEntries(
          sortedEntries(this.warm.bySurface).map(([s, st]) => [s, st.shown()]),
        ),
      },
      cold: {
        first_after_start: coldShown(this.cold.first_after_start),
        after_policy_reload: coldShown(this.cold.after_policy_reload),
        after_reach_epoch: coldShown(this.cold.after_reach_epoch),
      },
      released_nothing: { ...this.released },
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
      notes: [...STATS_NOTES],
    };
  }
}

/**
 * What --slo prints above its rows (card GV23's decision entry): an
 * observed service time compared with a proposed level is not the level's
 * measurement, which only card GV2's table judges, under its workload, a
 * recorded calibration and confirmed quiet limits.
 */
export const SLO_WHAT =
  "observed service times on this server since it started, compared with card GV2's proposed level; not the registered measurement, which only card GV2's table judges under its workload, its recorded calibration and confirmed quiet limits (research/configs/guard-quiet-limits.json); cold paths left out";

/** The fewest warm guards a percentile needs before its bucket says anything: 2 for p50, 100 for p99. */
const NEEDS = { p50: 2, p99: 100 } as const;

/**
 * The warm guards' p50 and p99 against `budget`, one row each: the served
 * time's p50 and p99 against the level, then each stage's p99 against its
 * proposed share. A row is within when its percentile's bucket ends at or
 * under the limit, over when it starts at or above it, spans when the limit
 * lies inside it, too_few below NEEDS.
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
      ...(["resolve", "fetch", "filter", "rank", "record"] as const).map((stage) =>
        row(stage, "p99", budget.stages_ms[stage]),
      ),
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
  "the guard statistics are the operator's: a server with credentials answers them only to the actors its --stats-reader flag names (card GV23); read them in process, or with a reader's credential";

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

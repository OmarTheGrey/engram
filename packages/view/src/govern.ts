// The Govern console's view logic (card GV24, docs/design/govern-console.md):
// the console's pages, routes, breadcrumbs and command palette, and the
// dashboards' figures, each from what a route answered the viewer and never
// from a timing run. Pure: no React, no clock (a caller passes the time), and
// the generated client's types only (card E8.15c). It decides no policy
// (AGENTS.md rule 1): every count here is of events the viewer may see, of a
// route's own answer, or of a row the plane admitted.
import type {
  EventsResponse,
  GuardStatsResponse,
  MemoryEvent,
  ViewAsResponse,
  WithheldResponse,
} from "@engram/sdk";

// ---------------------------------------------------------------- navigation

/** The console's sections, in sidebar order. */
export const CONSOLE_SECTIONS = ["Govern", "Memory", "Review", "Audit"] as const;
export type ConsoleSection = (typeof CONSOLE_SECTIONS)[number];

/** One page of the console: where it lives, what it is called, and what it shows. */
export interface ConsolePage {
  id: string;
  hash: string;
  title: string;
  section: ConsoleSection | "People";
  /** One line for the palette and the page's header. */
  summary: string;
  /** The test id of its sidebar link; the inspector's earlier pages keep theirs. */
  testid: string;
  /** Words the palette also matches. */
  keywords?: readonly string[];
  /** The address takes one parameter after the page's own. */
  parameter?: true;
}

/**
 * Every page of the console, which is Engram Govern's alone (the frozen
 * products' are frozen-pages.ts's), in sidebar order within each section.
 * The hashes of the inspector's earlier pages are unchanged.
 */
export const CONSOLE_PAGES: readonly ConsolePage[] = [
  {
    id: "overview",
    hash: "#/govern",
    title: "Overview",
    section: "Govern",
    summary: "Health and decisions over time, allow, deny and ask by rule",
    testid: "nav-overview",
    keywords: ["dashboard", "home", "health"],
  },
  {
    id: "latency",
    hash: "#/govern/latency",
    title: "Guard latency",
    section: "Govern",
    summary: "The guard's recorded stage times against the service level",
    testid: "nav-latency",
    keywords: ["slo", "p99", "median", "stats", "deadline", "snapshot"],
  },
  {
    id: "decisions",
    hash: "#/govern/decisions",
    title: "Decisions",
    section: "Govern",
    summary: "Policy decisions by rule, operation, scope and actor",
    testid: "nav-decisions",
    keywords: ["rules", "policy", "deny", "allow", "ask"],
  },
  {
    id: "view-as",
    hash: "#/govern/view-as",
    title: "View as",
    section: "Govern",
    summary: "What another actor's guard would be given, inside your own read",
    testid: "nav-view-as",
    keywords: ["impersonate", "preview", "guard", "colleague"],
  },
  {
    id: "withheld",
    hash: "#/govern/withheld",
    title: "Withheld recall",
    section: "Govern",
    summary: "What clearance costs recall, per purpose and category",
    testid: "nav-withheld",
    keywords: ["clearance", "purpose", "category", "sensitivity", "leaks"],
  },
  {
    id: "workspace",
    hash: "#/",
    title: "Workspace",
    section: "Memory",
    summary: "Scope lanes, the timeline and each read explained",
    testid: "nav-workspace",
    keywords: ["lanes", "timeline", "read", "explain", "grants"],
  },
  {
    id: "knowledge",
    hash: "#/knowledge",
    title: "Knowledge",
    section: "Memory",
    summary: "Sources, lineage and open conflicts",
    testid: "nav-knowledge",
  },
  {
    id: "diff",
    hash: "#/diff",
    title: "Scope diff",
    section: "Memory",
    summary: "One scope at two points of the log",
    testid: "nav-diff",
  },
  {
    id: "queue",
    hash: "#/queue",
    title: "Approval queue",
    section: "Review",
    summary: "Requests waiting for a reviewer, approved or rejected through the plane",
    testid: "nav-queue",
    keywords: ["approvals", "review", "candidates"],
  },
  {
    id: "findings",
    hash: "#/findings",
    title: "Findings",
    section: "Review",
    summary: "Open lint findings, each resolved through the plane",
    testid: "nav-findings",
    keywords: ["lint"],
  },
  {
    id: "log",
    hash: "#/govern/log",
    title: "Event log and chain",
    section: "Audit",
    summary: "The events you may see, the hash chain's head and its checkpoint",
    testid: "nav-log",
    keywords: ["events", "chain", "verify", "checkpoint", "audit", "integrity"],
  },
  {
    id: "told",
    hash: "#/told",
    title: "Who was told",
    section: "Audit",
    summary: "Each read others made of your items through your grants",
    testid: "nav-told",
    keywords: ["disclosures", "readers", "grants"],
  },
];

/** An item's page, which belongs to the workspace. */
const ITEM = /^#\/item\/[^/]+$/;

/**
 * The console page a location hash names, an item's page being the
 * workspace's; null for an address no page takes, which then shows no page
 * and reads nothing (card GV24's review), whatever it starts with.
 */
export function consolePage(
  hash: string,
  pages: readonly ConsolePage[] = CONSOLE_PAGES,
): ConsolePage | null {
  const bare = hash === "" || hash === "#" ? "#/" : hash;
  const exact = pages.find((p) => p.hash === bare);
  if (exact !== undefined) return exact;
  if (ITEM.test(bare)) return pages.find((p) => p.id === "workspace") ?? null;
  for (const p of pages)
    if (p.parameter === true && bare.startsWith(`${p.hash}/`))
      return /^[^/]*$/.test(bare.slice(p.hash.length + 1)) ? p : null;
  return null;
}

/** The browser tab's title for an address: the page, an item by its id, or that there is none. */
export function pageTitle(hash: string, pages: readonly ConsolePage[] = CONSOLE_PAGES): string {
  const page = consolePage(hash, pages);
  if (page === null) return "No page, Engram";
  if (ITEM.test(hash)) return `Item ${safeDecode(hash.slice("#/item/".length))}, Engram`;
  return `${page.title}, Engram`;
}

/** Whether a hash is one of the Govern pages this card adds (served by the console, not the inspector's earlier views). */
export function isGovernHash(hash: string): boolean {
  return hash === "#/govern" || hash.startsWith("#/govern/");
}

/** One step of the breadcrumbs. */
export interface Crumb {
  title: string;
  hash: string | null;
}

/** The breadcrumbs of a hash: the console, the section, the page, and a parameter when the hash names one. */
export function breadcrumbs(hash: string, pages: readonly ConsolePage[] = CONSOLE_PAGES): Crumb[] {
  const page = consolePage(hash, pages);
  const crumbs: Crumb[] = [{ title: "Engram", hash: "#/govern" }];
  if (page === null) return crumbs;
  crumbs.push({ title: page.section, hash: null }, { title: page.title, hash: page.hash });
  const bare = hash === "" || hash === "#" ? "#/" : hash;
  if (bare.startsWith("#/item/"))
    crumbs.push({ title: `Item ${safeDecode(bare.slice("#/item/".length))}`, hash: null });
  else if (bare !== page.hash && bare.startsWith(`${page.hash}/`))
    crumbs.push({ title: safeDecode(bare.slice(page.hash.length + 1)), hash: null });
  return crumbs;
}

const safeDecode = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * The palette's matches for a query: each page whose title, section, summary
 * or keywords hold the query, or whose title holds its characters in order,
 * best first: a prefix of the title, then a word of it, then any match, then
 * the characters in order, then by sidebar order. An empty query lists every page in sidebar order.
 */
export function paletteMatches(
  query: string,
  pages: readonly ConsolePage[] = CONSOLE_PAGES,
): ConsolePage[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...pages];
  const scored = pages.flatMap((p, order) => {
    const title = p.title.toLowerCase();
    const haystack = [title, p.section, p.summary, ...(p.keywords ?? [])].join(" ").toLowerCase();
    let score: number;
    if (title.startsWith(q)) score = 0;
    else if (title.split(/\s+/).some((w) => w.startsWith(q))) score = 1;
    else if (haystack.includes(q)) score = 2;
    else if (isSubsequence(q, title)) score = 3;
    else return [];
    return [{ p, score, order }];
  });
  return scored.sort((a, b) => a.score - b.score || a.order - b.order).map((s) => s.p);
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (const c of haystack) if (c === needle[i]) i++;
  return i === needle.length;
}

// ---------------------------------------------------------------- decisions

/**
 * How an act ended, as every dashboard counts and draws it (card GV24's
 * review, finding 11): a write that opened a request for review is held, not
 * allowed, though its event says allow, since it let the write in as a
 * candidate only.
 */
export const OUTCOMES = ["allow", "held", "ask", "deny"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** The words an outcome is drawn as. */
export const OUTCOME_TEXT: Record<Outcome, string> = {
  allow: "allowed",
  held: "held",
  ask: "asked",
  deny: "denied",
};

/** Counts by outcome, with their total. */
export interface DecisionCounts {
  allow: number;
  held: number;
  ask: number;
  deny: number;
  total: number;
}

const zero = (): DecisionCounts => ({ allow: 0, held: 0, ask: 0, deny: 0, total: 0 });

function add(c: DecisionCounts, d: string, n: number): void {
  if (d === "allow" || d === "held" || d === "ask" || d === "deny") c[d] += n;
  c.total += n;
}

/** The writes that opened a request, as the queue answered them; null when it gave no answer, and then none is told apart. */
export type Opened = ReadonlySet<string> | null;

/** An event's outcome: held when the queue says it opened a request, else its decision. */
export const outcomeOf = (
  e: Pick<MemoryEvent, "id" | "op" | "decision">,
  opened: Opened,
): string => (heldWrite(e, opened) ? "held" : e.decision);

/** What POST /events counts for the viewer (card GV59d4): how many events it may see, by kind and by time. */
export type EventsCounts = NonNullable<EventsResponse["counts"]>;

/** Events alike in every field a dashboard counts by, how many they are, and how they ended. */
export type Acts = Omit<EventsCounts["rows"][number], "decision"> & { outcome: string };

/** The writes among `events` that the queue says opened a request, or null while it has not said. */
export const heldAmong = (events: readonly MemoryEvent[], opened: Opened): MemoryEvent[] | null =>
  opened === null ? null : events.filter((e) => heldWrite(e, opened));

/** The viewer's events by outcome: the one tally the overview and the decisions page share. */
export function decisionTotals(acts: readonly Acts[]): DecisionCounts {
  const c = zero();
  for (const a of acts) add(c, a.outcome, a.n);
  return c;
}

/** A share in percent with one decimal, or a dash for none. */
export function percent(part: number, whole: number): string {
  return whole === 0 ? "-" : `${((100 * part) / whole).toFixed(1)}%`;
}

/** One bucket of the decisions-over-time series. */
export interface SeriesBucket extends DecisionCounts {
  /** The bucket's start, ISO 8601 UTC. */
  start: string;
  /** Its label on the axis. */
  label: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Events recorded in one hour (`2026-11-02T09`) or on one day (`2026-11-02`), and how they ended. */
export interface Timed {
  at: string;
  outcome: string;
  n: number;
}

/**
 * When the viewer's events were recorded: by the hour where the server counted
 * them so (all of them on two days or fewer), else by the day; of one
 * operation when `op` names it. `held` is the writes that opened a request, or null while the queue has not said.
 */
export function timesOf(
  counts: EventsCounts,
  held: readonly MemoryEvent[] | null,
  op?: string,
): Timed[] {
  const times =
    counts.hours?.map(({ hour, ...h }) => ({ at: hour, ...h })) ??
    counts.days.map(({ day, ...d }) => ({ at: day, ...d }));
  const length = (counts.hours === undefined ? "2026-11-02" : "2026-11-02T09").length;
  const apart = new Map<string, number>();
  for (const e of held ?? []) {
    const key = JSON.stringify([e.ts.slice(0, length), e.op, e.decision]);
    apart.set(key, (apart.get(key) ?? 0) + 1);
  }
  return times
    .filter((t) => op === undefined || t.op === op)
    .flatMap(({ at, op: of, decision, n }) => {
      const h = Math.min(n, apart.get(JSON.stringify([at, of, decision])) ?? 0);
      return [
        { at, outcome: decision as string, n: n - h },
        { at, outcome: "held", n: h },
      ].filter((t) => t.n > 0);
    });
}

/**
 * The decisions over time, in at most `buckets` equal buckets from the first
 * event's to the last's: an hour each where the hours are given and that many
 * cover them, else a day each, or as many days as it takes. Every bucket is
 * present, empty ones as zero, so the axis is continuous. No events: no
 * buckets.
 */
export function decisionSeries(times: readonly Timed[], buckets = 24): SeriesBucket[] {
  const startOf = (at: string) =>
    Date.parse(at.length > 10 ? `${at}:00:00.000Z` : `${at}T00:00:00.000Z`);
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const { at } of times) {
    first = Math.min(first, startOf(at));
    last = Math.max(last, startOf(at));
  }
  if (first > last) return [];
  const byHour = times.every(({ at }) => at.length > 10) && last - first < buckets * HOUR;
  const origin = byHour ? first : Math.floor(first / DAY) * DAY;
  const days = Math.floor((last - origin) / DAY) + 1;
  const width = byHour ? HOUR : Math.ceil(days / buckets) * DAY;
  const count = Math.floor((last - origin) / width) + 1;
  const out: SeriesBucket[] = Array.from({ length: count }, (_, i) => {
    const start = new Date(origin + i * width).toISOString();
    return { ...zero(), start, label: bucketLabel(start, width) };
  });
  for (const { at, outcome, n } of times) {
    const b = out[Math.floor((startOf(at) - origin) / width)];
    if (b !== undefined) add(b, outcome, n);
  }
  return out;
}

function bucketLabel(iso: string, width: number): string {
  // 2026-11-02T09:00:00.000Z: by the day, "11-02"; by the hour, "11-02 09:00".
  const day = iso.slice(5, 10);
  return width >= DAY ? day : `${day} ${iso.slice(11, 16)}`;
}

/** One row of a breakdown: its key and its counts by decision. */
export interface Breakdown extends DecisionCounts {
  key: string;
}

/** Events to count: the row they fall in (null for none), their outcome, and how many they are. */
export interface Counted {
  key: string | null;
  outcome: string;
  /** One when absent. */
  n?: number;
}

/**
 * Counts per row, most events first, then by the row's name. Grouping by the
 * rule an event cites is the console's alone (packages/ui/src/rules.ts): the
 * code the terminal interface shares reads no policy id but to draw it.
 */
export function tally(counted: readonly Counted[]): Breakdown[] {
  const rows = new Map<string, Breakdown>();
  for (const c of counted) {
    if (c.key === null) continue;
    const row = rows.get(c.key) ?? { key: c.key, ...zero() };
    add(row, c.outcome, c.n ?? 1);
    rows.set(c.key, row);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

const tallyBy = (acts: readonly Acts[], key: (a: Acts) => string | null) =>
  tally(acts.map((a) => ({ key: key(a), outcome: a.outcome, n: a.n })));

/** By the operation of each event. */
export const byOp = (acts: readonly Acts[]) => tallyBy(acts, (a) => a.op);
/** By operation, the viewer's guards in a row of their own: what an assistant was given before it answered. */
export const byOperation = (acts: readonly Acts[]) =>
  tallyBy(acts, (a) => (a.guard === undefined ? a.op : "guard"));
/** By the scope an event acts in: where it went, else where it came from. */
export const byScope = (acts: readonly Acts[]) => tallyBy(acts, (a) => a.scope_to ?? a.scope_from);
/** By the actor of each event: the viewer's own timeline, so only events it may see. */
export const byActor = (acts: readonly Acts[]) => tallyBy(acts, (a) => a.actor);

/** The events that opened a request for review, from the approval queue's own answer (POST /approvals). */
export const openedRequests = (requests: readonly { opened_by: string }[]): ReadonlySet<string> =>
  new Set(requests.map((r) => r.opened_by));

/**
 * Whether a write was held for review: the queue names it as the event that
 * opened a request, whatever has become of the request since. The queue is
 * the plane's answer; an event's reason is drawn and never parsed.
 */
export const heldWrite = (e: Pick<MemoryEvent, "id" | "op">, opened: Opened): boolean =>
  e.op === "write" && opened?.has(e.id) === true;

/** One line of what waits for someone: how many, of what, and where it is dealt with. */
export interface Attention {
  id: "requests" | "findings" | "guard";
  count: number;
  text: string;
  hash: string;
  action: string;
}

/**
 * What waits for someone in what the viewer may see: the open requests for
 * review (how many the viewer may decide, how many are past their expiry),
 * the open lint findings, and the guard's service level when a percentile is
 * over it. An input the viewer is not shown is undefined and says nothing;
 * nothing waiting is an empty list.
 */
export function attention(input: {
  requests?: readonly { state: string; due: boolean; may_decide: boolean }[] | undefined;
  findings?: readonly { severity: string | null }[] | undefined;
  level?: ReturnType<typeof serviceLevel> | undefined;
}): Attention[] {
  const out: Attention[] = [];
  const open = (input.requests ?? []).filter((r) => r.state === "pending");
  if (open.length > 0) {
    const mine = open.filter((r) => r.may_decide).length;
    const due = open.filter((r) => r.due).length;
    out.push({
      id: "requests",
      count: open.length,
      text: `${open.length === 1 ? "request waits" : "requests wait"} for review: ${mine} you may decide${due === 0 ? "" : `, ${due} past expiry`}`,
      hash: "#/queue",
      action: "Open the queue",
    });
  }
  const findings = input.findings ?? [];
  if (findings.length > 0) {
    const errors = findings.filter((f) => f.severity === "error").length;
    out.push({
      id: "findings",
      count: findings.length,
      text: `open lint ${findings.length === 1 ? "finding" : "findings"}${errors === 0 ? "" : `, ${errors} at severity error`}`,
      hash: "#/findings",
      action: "Resolve them",
    });
  }
  const over = (["p50", "p99"] as const).filter((q) => input.level?.[q].verdict === "over");
  if (over.length > 0)
    out.push({
      id: "guard",
      count: over.length,
      text: `guard ${over.length === 1 ? "time" : "times"} over the service level: ${over.map((q) => (q === "p50" ? "the median" : "the slowest 1\u00a0in\u00a0100")).join(" and ")}`,
      hash: "#/govern/latency",
      action: "See the stages",
    });
  return out;
}

// ---------------------------------------------------------------- latency

/** The service level the console shows against: a 10 ms median and a 50 ms p99 for the served guard (card GV2's proposed level). */
export const SERVICE_LEVEL = { p50_ms: 10, p99_ms: 50 } as const;
/** Each stage's proposed share of the 50 ms (research/configs/perf-budget.json, guard.stages_ms). */
export const STAGE_SHARES_MS = { resolve: 2, fetch: 15, filter: 5, rank: 10, record: 8 } as const;
/** The budget the console sends with POST /guard/stats, so the server sets its own rows against it. */
export const CONSOLE_BUDGET = {
  ...SERVICE_LEVEL,
  stages_ms: STAGE_SHARES_MS,
  source: "the console's service level, proposed and not yet measured",
} as const;

export type Bound = { above_ms: number; at_most_ms: number | null };

/** A percentile's bucket in words: "1 to 2 ms", "above 10000 ms", "-" for none. */
export function boundText(b: Bound | null | undefined): string {
  if (b === null || b === undefined) return "-";
  return b.at_most_ms === null ? `above ${b.above_ms} ms` : `${b.above_ms} to ${b.at_most_ms} ms`;
}

export type Verdict = "within" | "over" | "spans" | "too_few";

/** The verdict of a percentile's bucket against a limit, as the server's --slo rows judge it. */
export function verdictOf(b: Bound | null | undefined, limit: number, enough: boolean): Verdict {
  if (!enough || b === null || b === undefined) return "too_few";
  if (b.at_most_ms !== null && b.at_most_ms <= limit) return "within";
  if (b.above_ms >= limit) return "over";
  return "spans";
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  within: "within",
  over: "over",
  spans: "cannot say: the bucket spans the limit",
  too_few: "too few guards to say",
};

/** The stages in the order the guard runs them, then the plane's whole call and the served time. */
export const LATENCY_STAGES = [
  "resolve",
  "fetch",
  "filter",
  "rank",
  "record",
  "guard",
  "served",
] as const;

export type LatencyStage = (typeof LATENCY_STAGES)[number];
type Percentile = "p50" | "p99";
/** The fewest warm guards a percentile's bucket says anything from. */
const ENOUGH: Record<Percentile, number> = { p50: 2, p99: 100 };

/**
 * The one limit a stage's percentile is judged against, or null for none: the
 * served time against the service level, a median and a p99; a stage's median
 * against its share; the plane's whole call against none of its own. The
 * headline, the table and the histogram all read it here.
 */
export function limitOf(stage: LatencyStage, q: Percentile): number | null {
  if (stage === "served") return SERVICE_LEVEL[`${q}_ms`];
  if (stage === "guard" || q === "p99") return null;
  return STAGE_SHARES_MS[stage];
}

/** A stage's limits as the histogram marks them. */
export function latencyLimits(stage: LatencyStage): { ms: number; label: string }[] {
  return (["p50", "p99"] as const).flatMap((q) => {
    const ms = limitOf(stage, q);
    return ms === null ? [] : [{ ms, label: `${q} limit ${ms} ms` }];
  });
}

/** A percentile as the table shows it: its bucket, its limit and the verdict, null without a limit. */
export interface JudgedPercentile {
  text: string;
  limit_ms: number | null;
  verdict: Verdict | null;
}

/** One stage's row of the latency table. */
export interface LatencyRow {
  stage: LatencyStage;
  count: number;
  p50: JudgedPercentile;
  p99: JudgedPercentile;
}

/** The warm guards' rows, each percentile against the limit limitOf gives it. */
export function latencyRows(s: GuardStatsResponse): LatencyRow[] {
  return LATENCY_STAGES.map((stage) => {
    const h = s.warm.stages[stage];
    const judged = (q: Percentile): JudgedPercentile => {
      const limit_ms = limitOf(stage, q);
      const b = h[`${q}_ms`];
      return {
        text: boundText(b),
        limit_ms,
        verdict: limit_ms === null ? null : verdictOf(b, limit_ms, h.count >= ENOUGH[q]),
      };
    };
    return { stage, count: h.count, p50: judged("p50"), p99: judged("p99") };
  });
}

/** The headline service level: the served row's own two percentiles. */
export function serviceLevel(s: GuardStatsResponse): {
  p50: { text: string; verdict: Verdict };
  p99: { text: string; verdict: Verdict };
  guards: number;
} {
  const served = latencyRows(s).find((r) => r.stage === "served") as LatencyRow;
  const said = (p: JudgedPercentile) => ({ text: p.text, verdict: p.verdict ?? "too_few" });
  return { p50: said(served.p50), p99: said(served.p99), guards: served.count };
}

/** One bar of a histogram: its bucket's label, its upper bound (null above the last) and its count. */
export interface HistogramBar {
  label: string;
  upper: number | null;
  count: number;
}

/**
 * A stage's histogram as bars, trimmed of the empty buckets before the first
 * and after the last count, but never short of a limit the chart marks (each
 * a bucket's bound): a marker drawn where the axis ends would stand at
 * another time than its own (card GV24's recheck).
 */
export function histogramBars(
  counts: readonly number[],
  buckets: readonly number[],
  limits: readonly number[] = [],
): HistogramBar[] {
  const bars = counts.map((count, i) => {
    const upper = i < buckets.length ? (buckets[i] as number) : null;
    const lower = i === 0 ? 0 : (buckets[i - 1] as number);
    return { label: upper === null ? `>${lower}` : `${upper}`, upper, count };
  });
  let first = bars.findIndex((b) => b.count > 0);
  if (first < 0) return [];
  let last = bars.length - 1;
  while (last > first && (bars[last] as HistogramBar).count === 0) last--;
  for (const limit of limits) {
    const at = bars.findIndex((b) => b.upper !== null && b.upper >= limit);
    if (at < 0) continue;
    first = Math.min(first, at);
    last = Math.max(last, at);
  }
  return bars.slice(first, last + 1);
}

/** The cold paths, kept apart: each one's guards and its served p50; a path this server never met, or does not measure, is a dash and not a zero. */
export function coldRows(
  s: GuardStatsResponse,
): { path: string; guards: string; served: string }[] {
  const names: Record<keyof GuardStatsResponse["cold"], string> = {
    first_after_start: "First guard after start",
    after_policy_reload: "After a policy reload",
    after_reach_epoch: "After the reach epoch moved",
  };
  return (Object.keys(names) as (keyof GuardStatsResponse["cold"])[]).map((k) => {
    const c = s.cold[k];
    return {
      path: names[k],
      guards: c === null ? "-" : String(c.guards),
      served: c === null ? "-" : boundText(c.stages.served.p50_ms),
    };
  });
}

/** The principal snapshot's hit rate in words (card GV52's row 10), or why there is none. */
export function snapshotLine(s: GuardStatsResponse): string {
  const p = s.snapshot;
  if (p === null) return "The server keeps no principal snapshot counts.";
  if (p.hit_rate === null)
    return "No read has resolved its reach yet; a guard on the text index resolves none.";
  return `${(100 * p.hit_rate).toFixed(1)}% of reach resolutions served from a snapshot (${p.hits} hits, ${p.builds} built, ${p.carried} carried, ${p.refused} refused under the lock).`;
}

/**
 * The guards that released nothing, by why (cards GV7 and GV22): a server with
 * admission control counts what it refused, one without it refuses none (zero),
 * and a count a server does not keep is said not to be counted.
 */
export function releasedLine(s: GuardStatsResponse): string {
  const r = s.released_nothing;
  const n = (x: number | null | undefined) => (x == null ? "not counted" : String(x));
  return `${r.unavailable} the log could not answer, ${n(r.deadline)} whose deadline left nothing, ${n(r.overload)} refused as the server was overloaded, ${n(r.rate)} refused as the actor was past its rate or share.`;
}

/** The deadline counts in words (card GV7). */
export function deadlineLine(s: GuardStatsResponse): string {
  const d = s.deadlines;
  if (d.guards === 0) return "No guard has been given a deadline since the server started.";
  return `${d.guards} guards with a deadline: ${d.cut} cut short, ${d.late} of ${d.timed} timed answered later than the deadline plus ${d.tolerance_ms} ms (miss rate ${d.miss_rate === null ? "-" : `${(100 * d.miss_rate).toFixed(1)}%`}).`;
}

// ---------------------------------------------------------------- view as

/** One row of view as, as the page lists it. */
export interface ViewAsLine {
  id: string;
  scope: string;
  text: string;
  level: string;
  category: string;
  rank: number;
  admittedBy: string;
}

/** View as's rows as the page lists them; an item's content as text (structured content shown as JSON). */
export function viewAsLines(v: ViewAsResponse): ViewAsLine[] {
  return v.rows.map((r) => ({
    id: r.item.id,
    scope: r.item.scope,
    text: typeof r.item.content === "string" ? r.item.content : JSON.stringify(r.item.content),
    level: r.level,
    category: r.category,
    rank: r.rank,
    admittedBy: r.admitted_by,
  }));
}

/** What a scope looks like: the contract's own form (core's schema.ts Scope). */
const SCOPE = /^(?:(?:person|role|team):[A-Za-z0-9._\-/]+|org)$/;

/** What is wrong with the first of the scopes that is none, in words, or null. */
export function scopeProblem(scopes: readonly string[]): string | null {
  const wrong = scopes.find((s) => !SCOPE.test(s));
  return wrong === undefined
    ? null
    : `${JSON.stringify(wrong)} is not a scope: write person:<id>, role:<id>, team:<id> or org`;
}

/** Names in a sentence: "a", "a and b", "a, b and c". */
const listed = (names: readonly string[]): string =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * The headline of a view-as answer: what an actor so described would be given.
 * It never says what the person the id names would be given, since the viewer
 * described them and nothing checked it (card GV24's review).
 */
export function viewAsHeadline(v: ViewAsResponse): string {
  const { id, level, memberships } = v.viewed;
  const who = `an actor described as ${id}, level ${level}, member of ${memberships.length === 0 ? "no scope" : listed(memberships)},`;
  const n = v.rows.length;
  const given = n === 0 ? "nothing" : `${n} ${n === 1 ? "item" : "items"}`;
  const why = v.purpose === null ? "" : `, for purpose ${v.purpose}`;
  return `Of what you may read, ${who} would be given ${given} for this question${why}.${n === 0 ? " That says nothing about what they hold beyond you." : ""}`;
}

/** What limits every view-as answer, shown with every answer whether or not each applies. */
export const VIEW_AS_LIMITS: readonly string[] = [
  "You described this actor, and the server did not check this description. With another level or other scopes the answer is another.",
  "Their own guard ranks everything they reach, so it may rank these items below its cap.",
  "An item they reach only through a grant is shown here only when you own it: who an item is granted to is its owner's to know.",
  "Nothing you may not read is named or counted.",
];

/** Counts by level and by category of a view-as answer's rows, for its summary bars. */
export function viewAsMix(v: ViewAsResponse): { levels: Breakdown[]; categories: Breakdown[] } {
  return {
    levels: tally(v.rows.map((r) => ({ key: r.level, outcome: "allow" }))),
    categories: tally(v.rows.map((r) => ({ key: r.category, outcome: "allow" }))),
  };
}

// ---------------------------------------------------------------- withheld

/** One cell of the withheld matrix: a count as the range its step covers, or that it is not shown. */
export interface WithheldCell {
  value: number | null;
  text: string;
}

const cell = (n: number | null, step: number): WithheldCell => ({
  value: n,
  text: n === null ? "not shown" : n === 0 ? "0" : `${n} to ${n + step - 1}`,
});

/** One purpose's row of the withheld panel. */
export interface WithheldLine {
  purpose: string;
  guards: WithheldCell;
  releasedNothing: WithheldCell;
  cut: Record<string, WithheldCell>;
}

/** The withheld panel's rows and columns: one row per purpose, one column per category. */
export function withheldTable(w: WithheldResponse): {
  categories: string[];
  rows: WithheldLine[];
} {
  const categories = [
    ...new Set(w.purposes.flatMap((p) => p.cut_by_clearance.map((c) => c.category))),
  ];
  return {
    categories,
    rows: w.purposes.map((p) => ({
      purpose: p.purpose === null ? "No purpose" : p.purpose,
      guards: cell(p.guards, w.step),
      releasedNothing: cell(p.released_nothing, w.step),
      cut: Object.fromEntries(
        p.cut_by_clearance.map((c) => [c.category, cell(c.items, w.step)] as const),
      ),
    })),
  };
}

// ---------------------------------------------------------------- the chain

/** What the chain page shows of an audit statement's predicate (card E9.15), read defensively from its open shape. */
export interface ChainStatus {
  head: { size: number | null; hash: string | null };
  checkpoint: { n: number; size: number; at: string; signed: boolean } | null;
  headSigned: boolean | null;
  counted: number | null;
  unchained: number | null;
  byDecision: Record<string, number>;
  notes: string[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The chain status from POST /audit/export's statement; a field the server did not answer (the option) is null. */
export function chainStatus(statement: unknown): ChainStatus {
  const p = obj(obj(statement).predicate);
  const log = obj(p.log);
  const head = obj(log.head);
  const cp = log.checkpoint === null || log.checkpoint === undefined ? null : obj(log.checkpoint);
  const events = obj(p.events);
  return {
    head: {
      size: num(head.size),
      hash: typeof head.hash === "string" ? head.hash : null,
    },
    checkpoint:
      cp === null || num(cp.n) === null
        ? null
        : {
            n: num(cp.n) as number,
            size: num(cp.size) ?? 0,
            at: typeof cp.at === "string" ? cp.at : "",
            signed: cp.signed === true,
          },
    headSigned: typeof log.head_signed === "boolean" ? log.head_signed : null,
    counted: num(events.counted),
    unchained: num(events.unchained),
    byDecision: Object.fromEntries(
      Object.entries(obj(p.by_decision)).flatMap(([k, v]) =>
        num(v) === null ? [] : [[k, v as number]],
      ),
    ),
    notes: Array.isArray(p.notes) ? p.notes.filter((n): n is string => typeof n === "string") : [],
  };
}

/** How far the checkpoint lies behind the head, in events, and its age at `now` in hours; null when either is unknown. */
export function checkpointLag(
  c: ChainStatus,
  now: string,
): { events: number | null; hours: number | null } {
  if (c.checkpoint === null) return { events: null, hours: null };
  const at = Date.parse(c.checkpoint.at);
  const t = Date.parse(now);
  return {
    events: c.head.size === null ? null : Math.max(0, c.head.size - c.checkpoint.size),
    hours: Number.isFinite(at) && Number.isFinite(t) ? Math.max(0, (t - at) / HOUR) : null,
  };
}

/** What the chain page says, in words. */
export interface ChainWords {
  links: { value: string; sub: string };
  /** `missing`: the log has no checkpoint, and says so. */
  checkpoint: { value: string; sub: string; missing: boolean };
  /** What only the command on the machine can say, and what it needs. */
  needs: string;
}

/**
 * The chain page's words (card GV24's review, finding 7). The route checks
 * that each link follows from the one before; it cannot see that links were
 * cut off the end, and nobody has checked a signature against a key they
 * trust, so nothing here says the log verifies.
 */
export function chainWords(c: ChainStatus, lag: ReturnType<typeof checkpointLag>): ChainWords {
  const point = c.checkpoint;
  const hidden = c.head.size === null;
  return {
    links: { value: "Links are consistent", sub: "a cut tail is not detectable here" },
    checkpoint:
      point === null
        ? {
            value: hidden ? "not answered" : "none",
            sub: hidden ? "under the server's option" : "make one: engram log checkpoint",
            missing: !hidden,
          }
        : {
            value: `link ${point.size}`,
            sub: `${point.signed ? "carries a signature nobody checked here" : "carries no signature"}; ${lag.events ?? "an unknown number of"} links behind the head`,
            missing: false,
          },
    needs:
      "To say more, run engram log verify --key <public.pem> --checkpoint <file> on the machine that holds the log. It answers OK only with the operator's public key and the latest checkpoint kept outside the log, signed and covering the head: that checkpoint is what shows a cut tail.",
  };
}

/**
 * As of which event the page's check stands, and how it was made (card
 * GV59d4): the server reads the log page after page while others go on
 * writing, so an entry changed after its page was read is not seen, where a
 * signed report checks every entry in one go. Null when the server does not
 * answer the head (the option).
 */
export function checkedAsOf(statement: unknown): string | null {
  const seq = num(obj(obj(obj(obj(statement).predicate).log).head).seq);
  return seq === null
    ? null
    : `Checked as of event ${seq}, page after page while the log may be in use: a change made to an entry after its page was read is not seen here. A signed report (engram audit export) checks every entry in one go.`;
}

/** The log's growth: the viewer's visible events, cumulative over the series' buckets. */
export function growth(series: readonly SeriesBucket[]): { label: string; total: number }[] {
  let total = 0;
  return series.map((b) => {
    total += b.total;
    return { label: b.label, total };
  });
}

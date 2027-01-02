// Card GV24: the Govern console's view logic. The pages, routes, breadcrumbs
// and palette; the dashboards' figures from the viewer's own events and the
// routes' answers; nothing computed from a clock or a timing run.
import type {
  GuardStatsResponse,
  MemoryEvent,
  ViewAsResponse,
  WithheldResponse,
} from "@engram/sdk";
import { describe, expect, test } from "vitest";
import { actsOf } from "../../ui/src/rules.ts";
import { FROZEN_PAGES } from "../src/frozen-pages.ts";
import {
  attention,
  boundText,
  breadcrumbs,
  byActor,
  byOp,
  byScope,
  CONSOLE_BUDGET,
  CONSOLE_PAGES,
  CONSOLE_SECTIONS,
  chainStatus,
  chainWords,
  checkedAsOf,
  checkpointLag,
  coldRows,
  consolePage,
  deadlineLine,
  decisionSeries,
  decisionTotals,
  type EventsCounts,
  growth,
  heldAmong,
  heldWrite,
  histogramBars,
  isGovernHash,
  latencyLimits,
  latencyRows,
  openedRequests,
  pageTitle,
  paletteMatches,
  percent,
  releasedLine,
  scopeProblem,
  serviceLevel,
  snapshotLine,
  timesOf,
  VIEW_AS_LIMITS,
  verdictOf,
  viewAsHeadline,
  viewAsLines,
  viewAsMix,
  withheldTable,
} from "../src/govern.ts";

let n = 0;
function event(over: Partial<MemoryEvent>): MemoryEvent {
  n++;
  return {
    id: `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    seq: n,
    ts: "2026-11-02T09:00:00.000Z",
    op: "write",
    item_id: null,
    actor: "person:dana",
    scope_from: null,
    scope_to: "team:core",
    decision: "allow",
    reason: "r",
    policy_id: "medium/write/team",
    item_ids: [],
    schema_version: 1,
    ...over,
  } as MemoryEvent;
}

const BUCKETS = [0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50];
const histogram = (counts: number[], p50: [number, number | null] | null, p99 = p50) => ({
  count: counts.reduce((a, b) => a + b, 0),
  counts,
  p50_ms: p50 === null ? null : { above_ms: p50[0], at_most_ms: p50[1] },
  p99_ms: p99 === null ? null : { above_ms: p99[0], at_most_ms: p99[1] },
});
function stats(over: Partial<GuardStatsResponse> = {}): GuardStatsResponse {
  const counts = Array.from({ length: BUCKETS.length + 1 }, () => 0);
  counts[4] = 3; // (1, 2]
  counts[8] = 1; // (8, 10]
  const h = histogram(counts, [1, 2], [8, 10]);
  const stages = Object.fromEntries(
    ["resolve", "fetch", "filter", "rank", "record", "guard", "served"].map((s) => [s, h]),
  );
  return {
    since: "2026-11-02T09:00:00.000Z",
    buckets_ms: BUCKETS,
    guards: 5,
    surfaces: { in_process: 5 },
    warm: { guards: 4, stages, by_surface: {} },
    cold: {
      first_after_start: { guards: 1, surfaces: { in_process: 1 }, stages },
      after_policy_reload: null,
      after_reach_epoch: null,
    },
    released_nothing: { deadline: 0, overload: 0, rate: 0, unavailable: 0 },
    deadlines: { guards: 0, cut: 0, late: 0, timed: 0, tolerance_ms: 5, miss_rate: null },
    adoption: null,
    snapshot: { hits: 3, builds: 1, carried: 0, refused: 0, hit_rate: 0.75 },
    notes: [],
    ...over,
  } as GuardStatsResponse;
}

describe("card GV24: the console's pages and routes", () => {
  test("every page has a unique id, hash and test id, in a known section; the inspector's hashes are kept", () => {
    const ids = CONSOLE_PAGES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CONSOLE_PAGES.map((p) => p.hash)).size).toBe(ids.length);
    expect(new Set(CONSOLE_PAGES.map((p) => p.testid)).size).toBe(ids.length);
    for (const p of CONSOLE_PAGES) expect(CONSOLE_SECTIONS).toContain(p.section);
    for (const [hash, testid] of [
      ["#/", "nav-workspace"],
      ["#/queue", "nav-queue"],
      ["#/findings", "nav-findings"],
      ["#/diff", "nav-diff"],
      ["#/knowledge", "nav-knowledge"],
      ["#/told", "nav-told"],
    ])
      expect(CONSOLE_PAGES.find((p) => p.hash === hash)?.testid).toBe(testid);
  });

  test("a hash finds its page, a parameter its page by prefix, and the Govern pages are told apart", () => {
    expect(consolePage("")?.id).toBe("workspace");
    expect(consolePage("#/govern/latency")?.id).toBe("latency");
    expect(consolePage("#/item/abc")?.id).toBe("workspace");
    // The frozen products' pages are no pages of the console, by address or by parameter.
    for (const p of FROZEN_PAGES) {
      expect(consolePage(p.hash), p.hash).toBeNull();
      expect(consolePage(`${p.hash}/x`), p.hash).toBeNull();
      expect(paletteMatches(p.title).map((m) => m.title)).not.toContain(p.title);
    }
    // The build their own tests run on gives them beside the console's.
    const all = [...CONSOLE_PAGES, ...FROZEN_PAGES];
    expect(new Set(all.map((p) => p.hash)).size).toBe(all.length);
    expect(consolePage("#/twin/person:sam", all)?.id).toBe("twin");
    expect(consolePage("#/procedures/019", all)?.id).toBe("procedures");
    expect(consolePage("#/ask/person%3Asam", all)?.id).toBe("ask");
    expect(consolePage("#/twin/a/b", all)).toBeNull();
    expect(breadcrumbs("#/twin/person:sam", all).at(-1)?.title).toBe("person:sam");
    expect(pageTitle("#/twin", all)).toBe("Twin profile, Engram");
    // An address no page takes is no page, whatever it starts with: nothing is read for it.
    for (const hash of [
      "#/nowhere",
      "#/govern/nowhere",
      "#/govern/latency/x",
      "#/queue/extra",
      "#/item/",
      "#/item/a/b",
      "#/twin/a/b",
    ])
      expect(consolePage(hash), hash).toBeNull();
    expect(pageTitle("#/govern/latency")).toBe("Guard latency, Engram");
    expect(pageTitle("#/item/abc")).toBe("Item abc, Engram");
    expect(pageTitle("#/nowhere")).toBe("No page, Engram");
    expect(isGovernHash("#/govern")).toBe(true);
    expect(isGovernHash("#/govern/view-as")).toBe(true);
    expect(isGovernHash("#/governor")).toBe(false);
    expect(isGovernHash("#/")).toBe(false);
  });

  test("breadcrumbs name the console, the section, the page and a parameter", () => {
    expect(breadcrumbs("#/govern/withheld").map((c) => c.title)).toEqual([
      "Engram",
      "Govern",
      "Withheld recall",
    ]);
    expect(breadcrumbs("#/item/a%20b").map((c) => c.title)).toEqual([
      "Engram",
      "Memory",
      "Workspace",
      "Item a b",
    ]);
    // The section has no page of its own: no link.
    expect(breadcrumbs("#/queue")[1]).toEqual({ title: "Review", hash: null });
  });

  test("the palette ranks a title prefix first, then a word, then the rest; an empty query lists every page", () => {
    expect(paletteMatches("").length).toBe(CONSOLE_PAGES.length);
    expect(paletteMatches("lat")[0]?.id).toBe("latency");
    expect(paletteMatches("recall")[0]?.id).toBe("withheld");
    expect(paletteMatches("chain")[0]?.id).toBe("log");
    expect(paletteMatches("slo").map((p) => p.id)).toContain("latency");
    // The title's letters in order still find it; a summary's do not.
    expect(paletteMatches("vwas").map((p) => p.id)).toContain("view-as");
    expect(paletteMatches("rec").map((p) => p.id)).toEqual(["withheld", "latency"]);
    expect(paletteMatches("zzzz")).toEqual([]);
  });
});

/** What POST /events counts of `events`, one row an event. */
function counted(events: readonly MemoryEvent[], hours = true): EventsCounts {
  return {
    total: events.length,
    rows: events.map(({ scope_from, scope_to, op, decision, policy_id, actor }) => ({
      ...{ scope_from, scope_to, op, decision, policy_id, actor },
      n: 1,
    })),
    days: events.map(({ ts, op, decision }) => ({ day: ts.slice(0, 10), op, decision, n: 1 })),
    ...(hours
      ? {
          hours: events.map(({ ts, op, decision }) => ({
            hour: ts.slice(0, 13),
            op,
            decision,
            n: 1,
          })),
        }
      : {}),
  };
}

describe("card GV24: decisions from the viewer's own events", () => {
  const events = [
    event({ decision: "allow", policy_id: "medium/write/team", ts: "2026-11-02T09:10:00.000Z" }),
    event({ decision: "deny", policy_id: "medium/write/org", ts: "2026-11-02T09:20:00.000Z" }),
    event({
      decision: "ask",
      policy_id: "medium/write/org",
      actor: "person:sam",
      ts: "2026-11-02T11:05:00.000Z",
    }),
    event({
      op: "read",
      decision: "allow",
      policy_id: "medium/read/person",
      scope_to: null,
      scope_from: null,
      ts: "2026-11-02T11:30:00.000Z",
    }),
  ];

  test("totals and shares, a held write apart from the allowed ones in every count", () => {
    const counts = counted(events);
    expect(decisionTotals(actsOf(counts, null))).toEqual({
      allow: 2,
      held: 0,
      ask: 1,
      deny: 1,
      total: 4,
    });
    // The write the queue names is held: no count calls it allowed.
    const opened = openedRequests([{ opened_by: events[0]?.id as string }]);
    const held = { allow: 1, held: 1, ask: 1, deny: 1, total: 4 };
    const kept = heldAmong(events, opened);
    const acts = actsOf(counts, kept);
    expect(decisionTotals(acts)).toEqual(held);
    const sum = (rows: readonly { allow: number; held: number; total: number }[]) => ({
      allow: rows.reduce((n, r) => n + r.allow, 0),
      held: rows.reduce((n, r) => n + r.held, 0),
      total: rows.reduce((n, r) => n + r.total, 0),
    });
    const all = { allow: 1, held: 1, total: 4 };
    expect(sum(byOp(acts))).toEqual(all);
    expect(sum(byActor(acts))).toEqual(all);
    expect(sum(decisionSeries(timesOf(counts, kept)))).toEqual(all);
    expect(sum(byScope(acts))).toEqual({ allow: 0, held: 1, total: 3 });
    expect(percent(1, 4)).toBe("25.0%");
    expect(percent(1, 0)).toBe("-");
  });

  test("the series is continuous by the hour, empty hours as zero", () => {
    const s = decisionSeries(timesOf(counted(events), null));
    expect(s.map((b) => [b.label, b.allow, b.deny, b.ask])).toEqual([
      ["11-02 09:00", 1, 1, 0],
      ["11-02 10:00", 0, 0, 0],
      ["11-02 11:00", 1, 0, 1],
    ]);
    expect(decisionSeries([])).toEqual([]);
    // Over days, by the day.
    const week = [
      event({ ts: "2026-11-01T00:00:00.000Z" }),
      event({ ts: "2026-11-05T23:00:00.000Z" }),
    ];
    const days = decisionSeries(timesOf(counted(week, false), null));
    expect(days.map((b) => b.label)).toEqual(["11-01", "11-02", "11-03", "11-04", "11-05"]);
    expect(growth(s).map((g) => g.total)).toEqual([2, 2, 4]);
    // One operation's alone.
    expect(decisionSeries(timesOf(counted(events), null, "read")).map((b) => b.label)).toEqual([
      "11-02 11:00",
    ]);
    // Two days by the hour are more hours than buckets: a day each.
    const two = [
      event({ ts: "2026-11-01T09:00:00.000Z" }),
      event({ ts: "2026-11-02T09:00:00.000Z" }),
    ];
    expect(decisionSeries(timesOf(counted(two), null)).map((b) => b.label)).toEqual([
      "11-01",
      "11-02",
    ]);
    // A hundred days in whole days, at most as many buckets as asked for.
    const long = Array.from({ length: 100 }, (_, d) => ({
      at: new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10),
      outcome: "allow",
      n: 2,
    }));
    const wide = decisionSeries(long);
    expect(wide).toHaveLength(20);
    expect(wide.every((b) => b.total === 10 && b.start.endsWith("T00:00:00.000Z"))).toBe(true);
  });

  test("breakdowns by operation, scope and actor, most first", () => {
    expect(byOp(actsOf(counted(events), null)).map((r) => r.key)).toEqual(["write", "read"]);
    // A read names no scope: it is in no scope's row.
    expect(byScope(actsOf(counted(events), null)).map((r) => [r.key, r.total])).toEqual([
      ["team:core", 3],
    ]);
    expect(byActor(actsOf(counted(events), null)).map((r) => [r.key, r.total])).toEqual([
      ["person:dana", 3],
      ["person:sam", 1],
    ]);
  });

  test("a write is held when the queue says it opened a request, whatever its reason says", () => {
    const write = event({ reason: "stored as a candidate until promoted" });
    const read = event({ op: "read" });
    const opened = openedRequests([{ opened_by: write.id }, { opened_by: read.id }]);
    expect(heldWrite(write, opened)).toBe(true);
    expect(heldWrite(read, opened)).toBe(false);
    expect(heldWrite(write, openedRequests([]))).toBe(false);
    expect(heldWrite(write, null)).toBe(false);
  });
});

describe("card GV24: what waits for someone", () => {
  const request = (over: object) => ({ state: "pending", due: false, may_decide: false, ...over });

  test("open requests, open findings and an over-level guard, each with its page; nothing shown says nothing", () => {
    const level = serviceLevel(stats());
    expect(attention({})).toEqual([]);
    expect(attention({ requests: [request({ state: "approved" })], findings: [], level })).toEqual(
      [],
    );
    const rows = attention({
      requests: [
        request({ may_decide: true }),
        request({ due: true }),
        request({ state: "denied" }),
      ],
      findings: [{ severity: "error" }],
      level: { ...level, p99: { text: "75 to 100 ms", verdict: "over" } },
    });
    expect(rows.map((r) => [r.id, r.count, r.hash])).toEqual([
      ["requests", 2, "#/queue"],
      ["findings", 1, "#/findings"],
      ["guard", 1, "#/govern/latency"],
    ]);
    expect(rows[0]?.text).toBe("requests wait for review: 1 you may decide, 1 past expiry");
    expect(rows[1]?.text).toBe("open lint finding, 1 at severity error");
    expect(rows[2]?.text).toBe("guard time over the service level: the slowest 1\u00a0in\u00a0100");
  });
});

describe("card GV24: guard latency from the recorded statistics", () => {
  test("a bucket's words and its verdict against a limit", () => {
    expect(boundText({ above_ms: 1, at_most_ms: 2 })).toBe("1 to 2 ms");
    expect(boundText({ above_ms: 10000, at_most_ms: null })).toBe("above 10000 ms");
    expect(boundText(null)).toBe("-");
    expect(verdictOf({ above_ms: 1, at_most_ms: 2 }, 10, true)).toBe("within");
    expect(verdictOf({ above_ms: 50, at_most_ms: 75 }, 50, true)).toBe("over");
    expect(verdictOf({ above_ms: 8, at_most_ms: 15 }, 10, true)).toBe("spans");
    expect(verdictOf({ above_ms: 1, at_most_ms: 2 }, 10, false)).toBe("too_few");
  });

  test("the stage rows judge each p50 against its share and the served time against the level", () => {
    const rows = latencyRows(stats());
    expect(rows.map((r) => r.stage)).toEqual([
      "resolve",
      "fetch",
      "filter",
      "rank",
      "record",
      "guard",
      "served",
    ]);
    expect(rows.find((r) => r.stage === "fetch")).toMatchObject({
      count: 4,
      p50: { text: "1 to 2 ms", limit_ms: 15, verdict: "within" },
      p99: { text: "8 to 10 ms", limit_ms: null, verdict: null },
    });
    expect(rows.find((r) => r.stage === "guard")).toMatchObject({
      p50: { limit_ms: null, verdict: null },
      p99: { limit_ms: null, verdict: null },
    });
    // The served time has one stated level per percentile, the headline's own.
    const level = serviceLevel(stats());
    expect(rows.find((r) => r.stage === "served")).toMatchObject({
      p50: { limit_ms: 10, verdict: level.p50.verdict },
      p99: { limit_ms: 50, verdict: level.p99.verdict },
    });
    // The histogram marks the limits the row states, and no other.
    expect(latencyLimits("served")).toEqual([
      { ms: 10, label: "p50 limit 10 ms" },
      { ms: 50, label: "p99 limit 50 ms" },
    ]);
    expect(latencyLimits("fetch")).toEqual([{ ms: 15, label: "p50 limit 15 ms" }]);
    expect(latencyLimits("guard")).toEqual([]);
  });

  test("the headline service level: a p99 needs a hundred warm guards before it says anything", () => {
    const s = serviceLevel(stats());
    expect(s.p50).toEqual({ text: "1 to 2 ms", verdict: "within" });
    expect(s.p99.verdict).toBe("too_few");
    expect(CONSOLE_BUDGET).toMatchObject({ p50_ms: 10, p99_ms: 50 });
  });

  test("the histogram's bars are trimmed to the counted buckets; cold paths, snapshot and deadlines in words", () => {
    const s = stats();
    expect(histogramBars(s.warm.stages.served.counts, s.buckets_ms)).toEqual([
      { label: "2", upper: 2, count: 3 },
      { label: "3", upper: 3, count: 0 },
      { label: "5", upper: 5, count: 0 },
      { label: "8", upper: 8, count: 0 },
      { label: "10", upper: 10, count: 1 },
    ]);
    // The axis reaches every limit it marks, though no guard was that slow or that fast.
    const reach = histogramBars(s.warm.stages.served.counts, s.buckets_ms, [1, 50]);
    expect(reach.map((b) => b.upper)).toEqual([1, 2, 3, 5, 8, 10, 15, 20, 30, 50]);
    expect(reach.filter((b) => b.count > 0).map((b) => b.upper)).toEqual([2, 10]);
    expect(histogramBars([0, 0, 0], [1, 2], [2])).toEqual([]);
    expect(histogramBars([0, 0, 0], [1, 2])).toEqual([]);
    expect(histogramBars([0, 0, 2], [1, 2])).toEqual([{ label: ">2", upper: null, count: 2 }]);
    expect(coldRows(s)[0]).toEqual({
      path: "First guard after start",
      guards: "1",
      served: "1 to 2 ms",
    });
    expect(coldRows(s)[1]).toEqual({ path: "After a policy reload", guards: "-", served: "-" });
    expect(snapshotLine(s)).toMatch(/^75\.0% of reach resolutions/);
    expect(snapshotLine(stats({ snapshot: null }))).toMatch(/no principal snapshot/);
    // Card GV22's refusals are said as counted; "not counted" only of a count the server does not keep.
    expect(
      releasedLine(
        stats({ released_nothing: { deadline: 1, overload: 2, rate: 3, unavailable: 4 } }),
      ),
    ).toBe(
      "4 the log could not answer, 1 whose deadline left nothing, 2 refused as the server was overloaded, 3 refused as the actor was past its rate or share.",
    );
    expect(releasedLine(s)).toMatch(
      / 0 refused as the server was overloaded, 0 refused as the actor/,
    );
    expect(
      releasedLine(
        stats({ released_nothing: { deadline: null, overload: null, rate: 0, unavailable: 0 } }),
      ),
    ).toMatch(/, not counted whose deadline .*, not counted refused as the server/);
    expect(deadlineLine(s)).toMatch(/No guard has been given a deadline/);
    expect(
      deadlineLine(
        stats({
          deadlines: { guards: 4, cut: 1, late: 1, timed: 4, tolerance_ms: 5, miss_rate: 0.25 },
        }),
      ),
    ).toBe(
      "4 guards with a deadline: 1 cut short, 1 of 4 timed answered later than the deadline plus 5 ms (miss rate 25.0%).",
    );
  });
});

describe("card GV24: view as and withheld recall", () => {
  test("a scope typed wrong is told as no scope, with what one looks like", () => {
    expect(scopeProblem(["person:sam", "team:core", "role:lead", "org"])).toBeNull();
    expect(scopeProblem([])).toBeNull();
    for (const wrong of ["tem:core", "team core", "team:", "Org", "person:sam jones"])
      expect(scopeProblem(["person:sam", wrong])).toBe(
        `"${wrong}" is not a scope: write person:<id>, role:<id>, team:<id> or org`,
      );
  });

  const item = (id: string, content: unknown) => ({
    id,
    class: "semantic",
    scope: "team:core",
    owner: "person:dana",
    content,
  });
  const view = {
    viewed: { id: "person:sam", level: "person", memberships: ["person:sam", "team:core"] },
    purpose: "support",
    rows: [
      {
        item: item("a", "deploy runbook"),
        rank: 2,
        explanation: null,
        admitted_by: "medium/read/team",
        level: "normal",
        category: "general",
      },
      {
        item: item("b", { k: "v" }),
        rank: 1,
        explanation: null,
        admitted_by: "medium/read/team",
        level: "private",
        category: "general",
      },
    ],
    decision_id: "r1",
    policy_id: "medium/read/person",
    policy: "medium v1",
  } as unknown as ViewAsResponse;

  test("view as's lines, headline and mix never speak of what the viewer may not read", () => {
    expect(viewAsLines(view).map((l) => [l.id, l.text, l.level, l.rank])).toEqual([
      ["a", "deploy runbook", "normal", 2],
      ["b", '{"k":"v"}', "private", 1],
    ]);
    // Never "person:sam would be given": the description may be false.
    expect(viewAsHeadline(view)).toBe(
      "Of what you may read, an actor described as person:sam, level person, member of person:sam and team:core, would be given 2 items for this question, for purpose support.",
    );
    expect(viewAsHeadline({ ...view, rows: [], purpose: null })).toBe(
      "Of what you may read, an actor described as person:sam, level person, member of person:sam and team:core, would be given nothing for this question. That says nothing about what they hold beyond you.",
    );
    expect(
      viewAsHeadline({ ...view, viewed: { id: "person:x", level: "org", memberships: [] } }),
    ).toContain("an actor described as person:x, level org, member of no scope, would be given");
    expect(VIEW_AS_LIMITS.join(" ")).toMatch(/did not check this description/);
    expect(VIEW_AS_LIMITS.join(" ")).toMatch(/may rank these items below its cap/);
    expect(VIEW_AS_LIMITS.join(" ")).toMatch(/only when you own it/);
    expect(viewAsMix(view).levels.map((r) => [r.key, r.total])).toEqual([
      ["normal", 1],
      ["private", 1],
    ]);
  });

  test("the withheld table: one row per purpose, a column per category, a count as its step, one not shown said so", () => {
    const w: WithheldResponse = {
      minimum: 5,
      step: 5,
      clearance: true,
      purposes: [
        {
          purpose: null,
          shown: true,
          guards: 10,
          released_nothing: 5,
          cut_by_clearance: [
            { category: "general", items: 0 },
            { category: "pay", items: 15 },
          ],
        },
        {
          purpose: "payroll",
          shown: false,
          guards: null,
          released_nothing: null,
          cut_by_clearance: [
            { category: "general", items: 5 },
            { category: "pay", items: null },
          ],
        },
      ],
      notes: [],
      policy: "p v1",
    };
    const t = withheldTable(w);
    expect(t.categories).toEqual(["general", "pay"]);
    expect(t.rows[0]).toMatchObject({
      purpose: "No purpose",
      guards: { value: 10, text: "10 to 14" },
      releasedNothing: { value: 5, text: "5 to 9" },
    });
    // Zero is zero, never "fewer than 5".
    expect(t.rows[0]?.cut.general).toEqual({ value: 0, text: "0" });
    expect(t.rows[0]?.cut.pay).toEqual({ value: 15, text: "15 to 19" });
    expect(t.rows[1]).toMatchObject({
      purpose: "payroll",
      guards: { value: null, text: "not shown" },
    });
    expect(t.rows[1]?.cut.pay).toEqual({ value: null, text: "not shown" });
  });
});

describe("card GV24: the chain from the audit statement", () => {
  const statement = {
    predicate: {
      log: {
        head: { size: 40, hash: "ab12", seq: 39 },
        checkpoint: {
          n: 2,
          size: 30,
          root: "r",
          head: "h",
          at: "2026-11-02T08:00:00.000Z",
          signed: true,
          key: null,
        },
        head_signed: false,
      },
      events: { counted: 38, unchained: 2, first_seq: 0, last_seq: 39 },
      by_decision: { allow: 30, deny: 8 },
      notes: ["a note"],
    },
  };

  test("reads the head, checkpoint and counts, and the checkpoint's lag", () => {
    const c = chainStatus(statement);
    expect(c).toEqual({
      head: { size: 40, hash: "ab12" },
      checkpoint: { n: 2, size: 30, at: "2026-11-02T08:00:00.000Z", signed: true },
      headSigned: false,
      counted: 38,
      unchained: 2,
      byDecision: { allow: 30, deny: 8 },
      notes: ["a note"],
    });
    expect(checkpointLag(c, "2026-11-02T10:30:00.000Z")).toEqual({ events: 10, hours: 2.5 });
  });

  test("a statement under the option, without its head, reads as not answered, never as zero", () => {
    const c = chainStatus({ predicate: { log: {}, events: { counted: 3 }, by_decision: {} } });
    expect(c.head).toEqual({ size: null, hash: null });
    expect(c.checkpoint).toBeNull();
    expect(c.headSigned).toBeNull();
    expect(checkpointLag(c, "2026-11-02T10:30:00.000Z")).toEqual({ events: null, hours: null });
    expect(chainStatus(null).counted).toBeNull();
  });

  test("the page says as of which event it checked, and that a signed report checks in one go", () => {
    const said = checkedAsOf({ predicate: { log: { head: { size: 40, hash: "ab12", seq: 38 } } } });
    expect(said).toMatch(/^Checked as of event 38, page after page/);
    expect(said).toMatch(/signed report .* in one go/);
    expect(checkedAsOf({ predicate: { log: {} } })).toBeNull();
    expect(checkedAsOf(undefined)).toBeNull();
  });

  test("the words never say the chain verifies or a signature was checked", () => {
    const c = chainStatus(statement);
    const w = chainWords(c, checkpointLag(c, "2026-11-02T10:30:00.000Z"));
    expect(w.links).toEqual({
      value: "Links are consistent",
      sub: "a cut tail is not detectable here",
    });
    expect(w.checkpoint).toEqual({
      value: "link 30",
      sub: "carries a signature nobody checked here; 10 links behind the head",
      missing: false,
    });
    const none = chainStatus({
      predicate: { ...statement.predicate, log: { ...statement.predicate.log, checkpoint: null } },
    });
    expect(chainWords(none, checkpointLag(none, "")).checkpoint).toMatchObject({
      value: "none",
      missing: true,
    });
    const hidden = chainStatus({ predicate: { log: {} } });
    expect(chainWords(hidden, checkpointLag(hidden, "")).checkpoint).toMatchObject({
      value: "not answered",
      missing: false,
    });
    expect(w.needs).toContain("engram log verify --key <public.pem> --checkpoint <file>");
    for (const x of [w, chainWords(none, checkpointLag(none, ""))])
      expect(JSON.stringify(x)).not.toMatch(/verifies|verified/i);
  });
});

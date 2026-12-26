// POST /guard/stats (card GV23): the guard's statistics, the operator's
// surface. The server keeps fixed-bucket histograms per stage since it
// started, the first guard after start apart from the rest, each guard's
// surface counted, and counters of the answers that released nothing; never
// per actor, scope or item. Who may read them: the operator's own process (in
// process), any caller under the waiver (which already believes any local
// caller as any actor), and on a server with credentials only the actors it
// names with --stats-reader; anyone else is refused alike, one 403 whatever
// the log holds (card GV23's decision entry).
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  DbConnectionLostError,
  GUARD_STAGES,
  type GuardTimings,
  loadPreset,
  migrate,
  openSqlite,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attested } from "../src/attest.ts";
import { GuardStatsResponse } from "../src/contract.ts";
import {
  bucketIndex,
  GUARD_STATS_BUCKETS_MS,
  GuardStats,
  percentileBound,
  readGuardBudget,
  SLO_NEEDS,
  type StatsPlumbing,
  type StatsRequest,
  sloReport,
} from "../src/guard-stats.ts";
import { ROUTE_ACTS, ROUTES } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";
import { AGENT, credentials, DANA, EVE, tempDir } from "./auth-helpers.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

const REPO = resolve(import.meta.dirname, "../../..");

const STEP = 1.5;

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:platform"],
  source: "user",
};
const eve: Actor = {
  id: "person:eve",
  level: "person",
  memberships: ["person:eve", "team:platform"],
  source: "user",
};

/** An app over an in-memory log whose timer moves by STEP each read, with `auth` and stats readers. */
function statsApp(
  options: { auth?: AppAuth; readers?: string[]; surface?: "mcp_stdio"; step?: number } = {},
) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  let t = 0;
  const step = options.step ?? STEP;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => (t += step),
  });
  const errors: unknown[] = [];
  const app = createApp(workspace, {
    port: PORT,
    now: () => NOW,
    onError: (e) => errors.push(e),
    ...(options.auth === undefined ? {} : { auth: options.auth }),
    ...(options.readers === undefined ? {} : { statsReaders: options.readers }),
    ...(options.surface === undefined ? {} : { surface: options.surface }),
  });
  const send = async (path: string, body: unknown, token?: string) => {
    const response = await app.fetch(
      new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: {
          "content-type": "application/json",
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        },
      }),
    );
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) as Record<string, unknown> };
  };
  return { db, send, errors };
}

/** Writes `count` items of `owner` in its person scope, each holding `words`. */
async function seed(
  send: ReturnType<typeof statsApp>["send"],
  owner: Actor,
  count: number,
  words: string,
  token?: string,
) {
  for (let i = 1; i <= count; i++) {
    const r = await send(
      "/items",
      {
        actor: owner,
        item: itemFor(i + (owner.id === dana.id ? 0 : 100), {
          scope: owner.id,
          owner: owner.id,
          content: `${words} ${i}`,
          provenance: {
            kind: "user",
            ref: "test",
            hash: `sha256:${"0".repeat(64)}`,
            actor: owner.id,
          },
        }),
      },
      token,
    );
    expect(r.status, r.text).toBe(200);
  }
}

describe("the route", () => {
  it("is POST /guard/stats, carrying no actor (acts none)", () => {
    expect(ROUTES.find((r) => r.id === "guardStats")).toMatchObject({
      method: "post",
      path: "/guard/stats",
    });
    expect(ROUTE_ACTS.guardStats).toBe("none");
  });
});

describe("the histograms", () => {
  it("count every stage of every guard since start, the first guard apart, each guard's surface counted", async () => {
    const { send, errors } = statsApp();
    await seed(send, dana, 3, "release freeze");
    for (let i = 0; i < 3; i++)
      expect((await send("/guard", { actor: dana, question: "release freeze" })).status).toBe(200);
    const r = await send("/guard/stats", {});
    expect(r.status, r.text).toBe(200);
    expect(errors).toEqual([]);
    const s = GuardStatsResponse.parse(r.body);
    expect(s.since).toBe(NOW);
    expect(s.buckets_ms).toEqual([...GUARD_STATS_BUCKETS_MS]);
    expect(s.guards).toBe(3);
    expect(s.surfaces).toEqual({ in_process: 3 });
    // The first guard after start is the cold path, kept apart from the warm histograms.
    const cold = s.cold.first_after_start;
    expect(cold?.guards).toBe(1);
    expect(cold?.surfaces).toEqual({ in_process: 1 });
    expect(s.warm.guards).toBe(2);
    for (const stage of GUARD_STAGES) {
      const h = s.warm.stages[stage];
      expect(h.count, stage).toBe(2);
      expect(h.counts.reduce((a, b) => a + b, 0)).toBe(2);
      // A percentile is the bucket that holds it: 1.5 ms is above 1 and at most 2.
      expect(h.p50_ms, stage).toEqual({ above_ms: 1, at_most_ms: 2 });
      expect(h.p99_ms, stage).toEqual({ above_ms: 1, at_most_ms: 2 });
      expect(cold?.stages[stage].count).toBe(1);
      // The cold path is bucketed too: no exact time, even for its one guard.
      expect(cold?.stages[stage].p50_ms).toEqual({ above_ms: 1, at_most_ms: 2 });
      // No exact value is kept or answered (card GV23's fix pass).
      expect(Object.keys(h).sort()).toEqual(["count", "counts", "p50_ms", "p99_ms"]);
    }
    // The plane's whole call is the five stages' sum: 7.5 ms is above 5 and at most 8.
    expect(s.warm.stages.guard.p50_ms).toEqual({ above_ms: 5, at_most_ms: 8 });
    // The served time runs from the request reaching the app to its answer built.
    expect(s.warm.stages.served.count).toBe(2);
    expect(s.warm.stages.served.p50_ms?.above_ms).toBeGreaterThanOrEqual(5);
    expect(s.warm.by_surface.in_process?.resolve.count).toBe(2);
    expect(s.released_nothing).toEqual({ deadline: 0, overload: 0, rate: 0, unavailable: 0 });
    expect(r.text).not.toMatch(/sum_ms|max_ms/);
  });

  it("names the cold paths that cannot happen yet, and why", async () => {
    const { send } = statsApp();
    const s = GuardStatsResponse.parse((await send("/guard/stats", {})).body);
    expect(s.guards).toBe(0);
    expect(s.cold.first_after_start).toBeNull();
    expect(s.cold.after_policy_reload).toBeNull();
    expect(s.cold.after_reach_epoch).toBeNull();
    const notes = s.notes.join("\n");
    expect(notes).toMatch(/reads its policy once/);
    // The epoch exists since card GV4; the statistics do not tell its cold guard apart.
    expect(notes).toMatch(/do not tell the first guard after the reach epoch moved/);
    expect(notes).toMatch(/bucket/);
    // What a reader can still infer is said, and what each released-nothing count counts (card GV22).
    expect(notes).toMatch(/trust a stats reader as you would a reader of the export/);
    expect(notes).toMatch(
      /released_nothing\.rate those refused for their actor's rate or its share of the queue \(card GV22/,
    );
    expect(notes).toMatch(/deadline-miss rate \(card GV7\)/);
    expect(notes).toMatch(/before the response leaves/);
    expect(s.released_nothing).toEqual({ deadline: 0, overload: 0, rate: 0, unavailable: 0 });
    expect(s.deadlines).toEqual({
      guards: 0,
      cut: 0,
      late: 0,
      timed: 0,
      tolerance_ms: 5,
      miss_rate: null,
    });
    for (const stage of [...GUARD_STAGES, "guard", "served"] as const) {
      expect(s.warm.stages[stage].count).toBe(0);
      expect(s.warm.stages[stage].p50_ms).toBeNull();
    }
  });

  it("counts a guard that released nothing because the log could not be reached, and not a refused call", async () => {
    const { send, db, errors } = statsApp();
    // A deadline above a minute is refused (400, card GV7): it released nothing but is no outage.
    expect((await send("/guard", { actor: dana, question: "x", deadline_ms: 60_001 })).status).toBe(
      400,
    );
    expect((await send("/guard", { actor: dana, question: "" })).status).toBe(400);
    db.close();
    const r = await send("/guard", { actor: dana, question: "release" });
    expect(r.status).toBe(500);
    expect(errors.length).toBe(1);
    const s = GuardStatsResponse.parse((await send("/guard/stats", {})).body);
    expect(s.released_nothing).toEqual({ deadline: 0, overload: 0, rate: 0, unavailable: 1 });
    expect(s.guards).toBe(0);
  });

  it("records an MCP session's guard under its surface", async () => {
    const stdio = statsApp({ surface: "mcp_stdio" });
    await stdio.send("/guard", { actor: dana, question: "anything" });
    expect(GuardStatsResponse.parse((await stdio.send("/guard/stats", {})).body).surfaces).toEqual({
      mcp_stdio: 1,
    });
    // An MCP session over HTTP calls the in-process app inside its attestation.
    const http = statsApp({ readers: ["person:dana"] });
    await attested(
      {
        surface: "mcp_http",
        method: "api_key",
        actor: "person:dana",
        issuer: null,
        subject: "k",
      },
      () => http.send("/guard", { actor: dana, question: "anything" }),
    );
    const s = GuardStatsResponse.parse((await http.send("/guard/stats", {})).body);
    expect(s.surfaces).toEqual({ mcp_http: 1 });
  });
});

describe("who may read them", () => {
  it("in process and under the waiver: answered", async () => {
    expect((await statsApp().send("/guard/stats", {})).status).toBe(200);
    const waiver = statsApp({ auth: { mode: "insecure-loopback" } });
    expect((await waiver.send("/guard/stats", {})).status).toBe(200);
  });

  it("with credentials: only the actors --stats-reader names; any other verified actor is refused alike", async () => {
    const dir = await tempDir();
    const { creds, keys } = await credentials(dir);
    const auth: AppAuth = {
      mode: "credentials",
      credentials: creds,
      resource: `http://127.0.0.1:${PORT}`,
    };
    // No reader named: nobody over HTTP.
    const none = statsApp({ auth });
    const refusedNone = await none.send("/guard/stats", {}, keys.dana);
    expect(refusedNone.status).toBe(403);
    expect(refusedNone.body).toMatchObject({ error: { code: "forbidden_actor" } });
    // AGENT named: AGENT's key reads them, DANA's is refused with the same bytes.
    const named = statsApp({ auth, readers: [AGENT.id] });
    expect((await named.send("/guard/stats", {}, keys.agent)).status).toBe(200);
    const refused = await named.send("/guard/stats", {}, keys.dana);
    expect(refused.status).toBe(403);
    expect(refused.text).toBe(refusedNone.text);
    // The refusal names no caller and no reader.
    expect(refused.text).not.toContain(DANA.id);
    expect(refused.text).not.toContain(AGENT.id);
  });

  it("refuses an MCP session over HTTP whose verified actor is not a reader", async () => {
    const { send } = statsApp({ readers: ["person:ops"] });
    const r = await attested(
      { surface: "mcp_http", method: "api_key", actor: "person:dana", issuer: null, subject: "k" },
      () => send("/guard/stats", {}),
    );
    expect(r.status).toBe(403);
    const waived = await attested(
      {
        surface: "mcp_http",
        method: "insecure_loopback",
        actor: "person:dana",
        issuer: null,
        subject: null,
      },
      () => send("/guard/stats", {}),
    );
    expect(waived.status).toBe(200);
  });

  it("a refused caller's answer is the same bytes whatever the log holds and however many guards others made on the same server", async () => {
    // Card GV23's fix pass, finding 1: the busy server is the one asked. Eve,
    // verified by her token, writes and guards on it; Dana's refused call on
    // that same server is compared with her refused call on a quiet one.
    const dir = await tempDir();
    const { creds, keys, iss } = await credentials(dir);
    const resource = `http://127.0.0.1:${PORT}`;
    const auth: AppAuth = { mode: "credentials", credentials: creds, resource };
    const quiet = statsApp({ auth, readers: [AGENT.id] });
    const busy = statsApp({ auth, readers: [AGENT.id] });
    const eveToken = await iss.token("sub-eve", resource);
    await seed(busy.send, EVE, 20, "hidden plans", eveToken);
    for (let i = 0; i < 5; i++) {
      const g = await busy.send("/guard", { actor: EVE, question: "hidden plans" }, eveToken);
      expect(g.status, g.text).toBe(200);
    }
    // The busy server did count Eve's guards: its reader sees them.
    const seen = await busy.send("/guard/stats", {}, keys.agent);
    expect(seen.status, seen.text).toBe(200);
    expect(GuardStatsResponse.parse(seen.body).guards).toBe(5);
    const a = await quiet.send("/guard/stats", {}, keys.dana);
    const b = await busy.send("/guard/stats", {}, keys.dana);
    expect(a.status).toBe(403);
    expect(b.status).toBe(403);
    expect(b.text).toBe(a.text);
  });
});

describe("what they hold", () => {
  it("no item id, actor id, scope, content or question", async () => {
    const { send } = statsApp();
    await seed(send, dana, 3, "zebra quartz");
    await seed(send, eve, 3, "zebra quartz");
    await send("/guard", { actor: dana, question: "zebra quartz" });
    await send("/guard", { actor: eve, question: "zebra quartz" });
    const budget = readGuardBudget();
    const r = await send("/guard/stats", { budget });
    expect(r.status, r.text).toBe(200);
    for (const needle of [
      "person:",
      "team:",
      "zebra",
      "quartz",
      ...Array.from({ length: 200 }, (_, i) => id(i + 1)),
      ...Array.from({ length: 200 }, (_, i) => id(i + 1).replaceAll("-", "")),
    ])
      expect(r.text, needle).not.toContain(needle);
  });
});

describe("the service level comparison", () => {
  it("reads card GV2's proposed level and stage shares from research/configs/perf-budget.json", () => {
    const budget = readGuardBudget();
    expect(budget).toMatchObject({
      p50_ms: 10,
      p99_ms: 50,
      stages_ms: { resolve: 2, fetch: 15, filter: 5, rank: 10, record: 8 },
    });
    expect(budget.source).toMatch(/perf-budget\.json$/);
  });

  it("says within, over or spans per row from the buckets, never met, and says what it is not", async () => {
    // A tenth of a millisecond a timer read: every served time is well under 10 ms.
    const { send } = statsApp({ step: 0.1 });
    await seed(send, dana, 1, "x");
    for (let i = 0; i < 4; i++) await send("/guard", { actor: dana, question: "x" });
    const budget = readGuardBudget();
    const s = GuardStatsResponse.parse((await send("/guard/stats", { budget })).body);
    const slo = s.slo;
    expect(slo).toBeDefined();
    expect(slo?.what).toMatch(/not the registered measurement/);
    // The served boundary is stated: the response leaving is not in it.
    expect(slo?.what).toMatch(/the response leaving, the transport and the decision export/);
    const rows = slo?.rows ?? [];
    // Card GV2's table's rows: the served time's p50 and p99, each stage's median.
    expect(rows.map((r) => `${r.stage} ${r.quantile}`)).toEqual([
      "served p50",
      "served p99",
      ...GUARD_STAGES.map((stage) => `${stage} p50`),
    ]);
    const text = JSON.stringify(slo);
    expect(text).not.toMatch(/\bmet\b/);
    // Three warm guards: enough for a median, too few for a p99.
    expect(rows.find((r) => r.stage === "served" && r.quantile === "p50")?.verdict).toBe("within");
    expect(rows.find((r) => r.stage === "served" && r.quantile === "p99")?.verdict).toBe("too_few");
  });

  it("decides a row by its bucket's bounds: within at or under the limit, over above it, spans across it", () => {
    const bounds = [1, 2, 5, 10];
    // 1.5 is in (1, 2].
    expect(percentileBound([0, 3, 0, 0, 0], bounds, 0.5)).toEqual({ above_ms: 1, at_most_ms: 2 });
    // Above the last bound: no upper end.
    expect(percentileBound([0, 0, 0, 0, 2], bounds, 0.99)).toEqual({
      above_ms: 10,
      at_most_ms: null,
    });
    expect(percentileBound([0, 0, 0, 0, 0], bounds, 0.5)).toBeNull();
    const budget = {
      p50_ms: 2,
      p99_ms: 4,
      stages_ms: { resolve: 2, fetch: 2, filter: 2, rank: 2, record: 2 },
      source: "t",
    };
    const hist = (counts: number[]) => ({
      count: counts.reduce((a, b) => a + b, 0),
      counts,
      p50_ms: percentileBound(counts, bounds, 0.5),
      p99_ms: percentileBound(counts, bounds, 0.99),
    });
    const stages = (counts: number[]) =>
      Object.fromEntries(
        [...GUARD_STAGES, "guard", "served"].map((s) => [s, hist(counts)]),
      ) as Parameters<typeof sloReport>[0]["warm"]["stages"];
    const verdicts = (counts: number[]) =>
      sloReport(
        { buckets_ms: bounds, warm: { guards: 200, stages: stages(counts) } },
        budget,
      ).rows.map((r) => r.verdict);
    // Every guard in (1, 2]: within 2 for p50; p99 against 4 within too.
    expect(verdicts([0, 200, 0, 0, 0])).toEqual(Array(7).fill("within"));
    // Every guard in (2, 5]: the median's bucket spans 4, and is over 2.
    expect(verdicts([0, 0, 200, 0, 0])[0]).toBe("over");
    expect(verdicts([0, 0, 200, 0, 0])[1]).toBe("spans");
  });

  it("agrees with card GV2's rule (research/scripts/perf_budget.py) on the shared fixture", () => {
    // research/tests/test_guard_stats_slo.py holds perf_budget.py to the same expectations.
    const fixture = JSON.parse(
      readFileSync(join(REPO, "fixtures/guard-stats/slo-agreement.json"), "utf8"),
    ) as {
      buckets_ms: number[];
      needs: { p50: number; p99: number };
      budget: Omit<Parameters<typeof sloReport>[1], "source">;
      cases: {
        name: string;
        budget?: Omit<Parameters<typeof sloReport>[1], "source">;
        stages: Record<(typeof GUARD_STAGES)[number], [number, number][]>;
        served: [number, number][];
        expect: Record<string, string>;
      }[];
    };
    const registered = readGuardBudget();
    expect({ ...fixture.budget, source: registered.source }).toEqual(registered);
    // Card GV49: the bounds and floors the Python side reads are the statistics' own.
    expect(fixture.buckets_ms).toEqual([...GUARD_STATS_BUCKETS_MS]);
    expect(fixture.needs).toEqual(SLO_NEEDS);
    // Every verdict the rule can give is exercised, one budget of a case's own among them.
    const verdictsSeen = new Set(fixture.cases.flatMap((c) => Object.values(c.expect)));
    expect([...verdictsSeen].sort()).toEqual(["over", "spans", "too_few", "within"]);
    expect(fixture.cases.some((c) => c.budget !== undefined)).toBe(true);
    const expand = (pairs: [number, number][]) =>
      pairs.flatMap(([v, n]) => Array.from({ length: n }, () => v));
    for (const c of fixture.cases) {
      const stats = new GuardStats(NOW);
      // The first guard is the cold path's, kept out of the warm rows.
      stats.record({ surface: "http", timings: null, served_ms: null });
      const stages = Object.fromEntries(GUARD_STAGES.map((s) => [s, expand(c.stages[s])]));
      const served = expand(c.served);
      served.forEach((ms, i) => {
        stats.record({
          surface: "http",
          timings: Object.fromEntries(
            GUARD_STAGES.map((s) => [s, stages[s]?.[i] as number]),
          ) as unknown as GuardTimings,
          served_ms: ms,
        });
      });
      const rows = sloReport(stats.snapshot(), {
        ...(c.budget ?? fixture.budget),
        source: "fixture",
      }).rows;
      const got = Object.fromEntries(
        rows.map((r) => [r.stage === "served" ? `served_${r.quantile}` : r.stage, r.verdict]),
      );
      expect(got, c.name).toEqual(c.expect);
    }
  });
});

describe("the work a guard costs, counted (card GV23's fix pass, item 8)", () => {
  /** GuardStats counting the plumbing it builds and the readers it decides. */
  class Counting extends GuardStats {
    built = 0;
    decided = 0;
    override request(r: StatsRequest): StatsPlumbing {
      this.built++;
      const p = super.request(r);
      return {
        ...p,
        allowed: () => {
          this.decided++;
          return p.allowed();
        },
      };
    }
  }

  it("builds the statistics' plumbing only for the guard and the statistics routes, and decides a reader only on the second", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    let t = 0;
    let reads = 0;
    const workspace = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => id(++n),
      timer: () => {
        reads++;
        t += STEP;
        return t;
      },
    });
    const counting = new Counting(NOW);
    const app = createApp(workspace, { port: PORT, now: () => NOW, guardStats: counting });
    const post = (path: string, body: unknown) =>
      app.fetch(
        new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "content-type": "application/json" },
        }),
      );
    expect((await post("/read", { actor: dana, text: "x" })).status).toBe(200);
    expect((await post("/scopes", { actor: dana })).status).toBe(200);
    // No other route builds it, nor reads the timer for an arrival.
    expect(counting.built).toBe(0);
    expect(reads).toBe(0);
    expect((await post("/guard", { actor: dana, question: "x" })).status).toBe(200);
    expect(counting.built).toBe(1);
    expect(counting.decided).toBe(0);
    expect((await post("/guard/stats", {})).status).toBe(200);
    expect(counting.built).toBe(2);
    expect(counting.decided).toBe(1);
  });

  it("finds each stage's bucket once, by a binary search, shared by the warm and the per-surface histograms", () => {
    let indexReads = 0;
    const bounds = new Proxy([...GUARD_STATS_BUCKETS_MS], {
      get(target, prop, receiver) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) indexReads++;
        return Reflect.get(target, prop, receiver);
      },
    });
    const stats = new GuardStats(NOW, bounds);
    const timings = { resolve: 0.3, fetch: 4, filter: 0.05, rank: 12, record: 20000 };
    stats.record({ surface: "http", timings, served_ms: 30 });
    indexReads = 0;
    stats.record({ surface: "http", timings, served_ms: 30 });
    // Seven stages, at most ceil(log2(23)) = 5 bounds read each, once for both histogram sets.
    expect(indexReads).toBeGreaterThan(0);
    expect(indexReads).toBeLessThanOrEqual(7 * 5);
    for (const v of [0, 0.1, 0.11, 1, 9.99, 10000, 10001, 1e9])
      expect(bucketIndex(GUARD_STATS_BUCKETS_MS, v), String(v)).toBe(
        ((i) => (i < 0 ? GUARD_STATS_BUCKETS_MS.length : i))(
          GUARD_STATS_BUCKETS_MS.findIndex((b) => v <= b),
        ),
      );
    const s = stats.snapshot();
    expect(s.warm.stages.record.p50_ms).toEqual({ above_ms: 10000, at_most_ms: null });
    expect(s.warm.by_surface.http?.record.counts).toEqual(s.warm.stages.record.counts);
  });

  it("a guard whose database connection was lost (card GV21) answers an empty context, counted as unavailable and never as a guard's times", async () => {
    const { db, send } = statsApp({});
    const transaction = db.transaction;
    db.transaction = () => {
      throw new DbConnectionLostError("lost");
    };
    const { status, body } = await send("/guard", { actor: dana, question: "x" });
    db.transaction = transaction;
    expect(status).toBe(200);
    expect(body).toMatchObject({
      items: [],
      decision_id: null,
      policy_id: "engram/guard/connection-lost",
      complete: false,
      cut: { rule: "engram/guard/connection-lost", stage: "lock", fetched: 0, ranked: 0 },
    });
    const stats = GuardStatsResponse.parse((await send("/guard/stats", {})).body);
    expect(stats.released_nothing.unavailable).toBe(1);
    expect(stats.warm.guards).toBe(0);
    expect(stats.cold.first_after_start).toBeNull();
  });

  it("a time that is no finite number is left out, never poisoning a histogram", async () => {
    const stats = new GuardStats(NOW);
    stats.record({ surface: "http", timings: null, served_ms: null });
    const nan = Number.NaN;
    stats.record({
      surface: "http",
      timings: { resolve: nan, fetch: 1, filter: 1, rank: 1, record: 1 },
      served_ms: nan,
    });
    stats.record({
      surface: "http",
      timings: { resolve: 1, fetch: 1, filter: 1, rank: 1, record: 1 },
      served_ms: Number.POSITIVE_INFINITY,
    });
    const s = GuardStatsResponse.parse(stats.snapshot());
    expect(s.warm.guards).toBe(2);
    expect(s.warm.stages.resolve.count).toBe(1);
    expect(s.warm.stages.fetch.count).toBe(2);
    // The plane's whole call needs every stage: the guard with a NaN stage has none.
    expect(s.warm.stages.guard.count).toBe(1);
    expect(s.warm.stages.served.count).toBe(0);
    // Through the app: a timer answering NaN gives the guard no served time.
    const { send } = statsApp({ step: nan });
    await send("/guard", { actor: dana, question: "x" });
    await send("/guard", { actor: dana, question: "x" });
    const served = GuardStatsResponse.parse((await send("/guard/stats", {})).body);
    expect(served.warm.guards).toBe(1);
    expect(served.warm.stages.served.count).toBe(0);
  });
});

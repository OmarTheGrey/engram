// POST /guard/stats (card GV23): the guard's statistics, the operator's
// surface. The server keeps fixed-bucket histograms per stage since it
// started, the first guard after start apart from the rest, each guard's
// surface counted, and counters of the answers that released nothing; never
// per actor, scope or item. Who may read them: the operator's own process (in
// process), any caller under the waiver (which already believes any local
// caller as any actor), and on a server with credentials only the actors it
// names with --stats-reader; anyone else is refused alike, one 403 whatever
// the log holds (card GV23's decision entry).
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, GUARD_STAGES, loadPreset, migrate, openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attested } from "../src/attest.ts";
import { GuardStatsResponse } from "../src/contract.ts";
import {
  GUARD_STATS_BUCKETS_MS,
  percentileBound,
  readGuardBudget,
  sloReport,
} from "../src/guard-stats.ts";
import { ROUTE_ACTS, ROUTES } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";
import { AGENT, credentials, DANA, tempDir } from "./auth-helpers.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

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
) {
  for (let i = 1; i <= count; i++) {
    const r = await send("/items", {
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
    });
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
      expect(h.sum_ms, stage).toBeCloseTo(2 * STEP, 9);
      expect(h.max_ms, stage).toBe(STEP);
      expect(h.counts.reduce((a, b) => a + b, 0)).toBe(2);
      // A percentile is the bucket that holds it: 1.5 ms is above 1 and at most 2.
      expect(h.p50_ms, stage).toEqual({ above_ms: 1, at_most_ms: 2 });
      expect(h.p99_ms, stage).toEqual({ above_ms: 1, at_most_ms: 2 });
      expect(cold?.stages[stage].count).toBe(1);
    }
    // The plane's whole call is the five stages' sum.
    expect(s.warm.stages.guard.sum_ms).toBeCloseTo(2 * 5 * STEP, 9);
    // The served time runs from the request reaching the app to its answer built.
    expect(s.warm.stages.served.count).toBe(2);
    expect(s.warm.stages.served.max_ms).toBeGreaterThan(5 * STEP);
    expect(s.warm.by_surface.in_process?.resolve.count).toBe(2);
    expect(s.released_nothing).toEqual({ deadline: 0, overload: 0, unavailable: 0 });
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
    expect(notes).toMatch(/GV4/);
    expect(notes).toMatch(/bucket/);
    for (const stage of [...GUARD_STAGES, "guard", "served"] as const) {
      expect(s.warm.stages[stage].count).toBe(0);
      expect(s.warm.stages[stage].p50_ms).toBeNull();
    }
  });

  it("counts a guard that released nothing because the log could not be reached, and not a refused call", async () => {
    const { send, db, errors } = statsApp();
    // Card GV7's deadline is not built: refused (501), which released nothing but is no outage.
    expect((await send("/guard", { actor: dana, question: "x", deadline_ms: 5 })).status).toBe(501);
    expect((await send("/guard", { actor: dana, question: "" })).status).toBe(400);
    db.close();
    const r = await send("/guard", { actor: dana, question: "release" });
    expect(r.status).toBe(500);
    expect(errors.length).toBe(1);
    const s = GuardStatsResponse.parse((await send("/guard/stats", {})).body);
    expect(s.released_nothing).toEqual({ deadline: 0, overload: 0, unavailable: 1 });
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

  it("a refused caller's answer is the same bytes whatever the log holds and however many guards others made", async () => {
    const dir = await tempDir();
    const { creds, keys } = await credentials(dir);
    const auth: AppAuth = {
      mode: "credentials",
      credentials: creds,
      resource: `http://127.0.0.1:${PORT}`,
    };
    const quiet = statsApp({ auth, readers: [AGENT.id] });
    const busy = statsApp({ readers: [AGENT.id] });
    await seed(busy.send, eve, 20, "hidden plans");
    for (let i = 0; i < 5; i++) await busy.send("/guard", { actor: eve, question: "hidden plans" });
    const busyServed = statsApp({ auth, readers: [AGENT.id] });
    const a = await quiet.send("/guard/stats", {}, keys.dana);
    const b = await busyServed.send("/guard/stats", {}, keys.dana);
    expect(a.status).toBe(403);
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
    const rows = slo?.rows ?? [];
    expect(rows.map((r) => `${r.stage} ${r.quantile}`)).toEqual([
      "served p50",
      "served p99",
      ...GUARD_STAGES.map((stage) => `${stage} p99`),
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
      sum_ms: 0,
      max_ms: 0,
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
});

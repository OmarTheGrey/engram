// `engram guard stats` (card GV23, over POST /guard/stats): a running
// server's guard statistics, the operator's. Per stage, counts and the
// buckets that hold p50 and p99 (the output says the bucket bounds), the
// first guard after start apart, each surface counted, and the answers that
// released nothing, by reason; counts and times only, never an item id, an
// actor id or a scope. `--slo` compares the observed p50 and p99 with card
// GV2's proposed level, read from research/configs/perf-budget.json or a file
// `--budget` names, and says plainly that it is not the registered measurement.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createKey, type Listening, listen, openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { cli, logEvents, readArgs, tempDir, testId } from "./helpers.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { db, dir };
}

/** The log served with no store; under the waiver, or with `keys` and the readers named. */
async function served(db: string, options: { keys?: string; readers?: string[] } = {}) {
  let n = 0;
  const workspace = openWorkspace({
    db,
    cwd: dirname(db),
    home: dirname(db),
    env: {},
    newId: () => testId(800_000 + ++n),
  });
  workspace.open();
  const credentials =
    options.keys === undefined
      ? undefined
      : (await import("@engram/server")).openCredentials({ keys: options.keys }, (p) => p);
  const server: Listening = await listen(workspace, {
    port: 0,
    now: () => new Date().toISOString(),
    auth: credentials === undefined ? { insecureLoopback: true } : { credentials },
    ...(options.readers === undefined ? {} : { statsReaders: options.readers }),
    ui: null,
  });
  return {
    url: server.url,
    close: async () => {
      await server.close();
      workspace.close();
    },
  };
}

/** Every item id and actor the log names, and the scopes, as the scan looks for them. */
function namesIn(db: string): string[] {
  const events = logEvents(db);
  const ids = events.flatMap((e) => [e.id, e.item_id ?? "", ...(e.item_ids ?? [])]).filter(Boolean);
  return [
    ...ids,
    ...ids.map((i) => i.replaceAll("-", "")),
    ...events.map((e) => e.actor),
    "person:",
    "team:",
    "role:",
  ];
}

const STAGES = ["resolve", "fetch", "filter", "rank", "record", "guard", "served"];

describe("engram guard stats", () => {
  it("prints per-stage counts and percentiles from a server, the first guard apart, the released-nothing counters, and names nothing", async () => {
    const { db } = await adopted();
    const s = await served(db);
    try {
      for (const q of ["release", "freeze", "runbook", "review"]) {
        const g = await cli(["guard", q, "--owner", "dana", "--server", s.url]);
        expect(g.code, g.err).toBe(0);
      }
      const r = await cli(["guard", "stats", "--server", s.url]);
      expect(r.err).toBe("");
      expect(r.code).toBe(0);
      expect(r.out).toMatch(/^guard statistics of http:\/\/127\.0\.0\.1:\d+ since /m);
      expect(r.out).toMatch(/^guards: 4 \(http 4\)/m);
      expect(r.out).toMatch(/buckets \(ms\): 0\.1, 0\.25, .*, 10000, and above/);
      expect(r.out).toMatch(/warm guards: 3/);
      for (const stage of STAGES) expect(r.out).toMatch(new RegExp(`^  ${stage} +3 `, "m"));
      expect(r.out).toMatch(/first after start: 1 guard \(http 1\)/);
      expect(r.out).toMatch(/after a policy reload: none/);
      expect(r.out).toMatch(/after the reach epoch moves: none/);
      expect(r.out).toMatch(/released nothing: deadline 0, overload 0, unavailable 0/);
      for (const needle of namesIn(db)) expect(r.out, needle).not.toContain(needle);
      const j = await cli(["guard", "stats", "--server", s.url, "--json"]);
      expect(j.code, j.err).toBe(0);
      const body = JSON.parse(j.out) as { guards: number; warm: { guards: number } };
      expect(body.guards).toBe(4);
      expect(body.warm.guards).toBe(3);
      for (const needle of namesIn(db)) expect(j.out, needle).not.toContain(needle);
    } finally {
      await s.close();
    }
  });

  it("--slo reads the budget from research/configs/perf-budget.json and prints a row per stage, saying it is not the registered measurement", async () => {
    const { db } = await adopted();
    const s = await served(db);
    try {
      await cli(["guard", "release", "--owner", "dana", "--server", s.url]);
      await cli(["guard", "freeze", "--owner", "dana", "--server", s.url]);
      const r = await cli(["guard", "stats", "--slo", "--server", s.url]);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toMatch(/research[\\/]configs[\\/]perf-budget\.json/);
      expect(r.out).toMatch(/not the registered measurement/);
      expect(r.out).toMatch(/^ {2}served p50 .* limit 10 ms/m);
      expect(r.out).toMatch(/^ {2}served p99 .* limit 50 ms/m);
      for (const [stage, limit] of [
        ["resolve", 2],
        ["fetch", 15],
        ["filter", 5],
        ["rank", 10],
        ["record", 8],
      ])
        expect(r.out).toMatch(new RegExp(`^  ${stage} p99 .* limit ${limit} ms`, "m"));
      // One warm guard: too few for a p99 to say anything.
      expect(r.out).toMatch(/^ {2}served p99 .*too few guards/m);
      expect(r.out).not.toMatch(/\bmet\b/);
    } finally {
      await s.close();
    }
  });

  it("--budget names another budget file; a level no guard can keep is over", async () => {
    const { db, dir } = await adopted();
    const budget = join(dir, "budget.json");
    writeFileSync(
      budget,
      JSON.stringify({
        guard: {
          level: { p50_ms: 0.0001, p99_ms: 0.0001 },
          stages_ms: {
            resolve: 0.0001,
            fetch: 0.0001,
            filter: 0.0001,
            rank: 0.0001,
            record: 0.0001,
          },
        },
      }),
    );
    const s = await served(db);
    try {
      for (const q of ["release", "freeze", "runbook"])
        await cli(["guard", q, "--owner", "dana", "--server", s.url]);
      const r = await cli(["guard", "stats", "--slo", "--budget", budget, "--server", s.url]);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain(budget);
      expect(r.out).toMatch(/^ {2}served p50 .*over the proposed level/m);
    } finally {
      await s.close();
    }
  });

  it("in process, says that this command's own process served no guard and which surfaces keep them", async () => {
    const r = await cli(["guard", "stats"]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/in process: this command's own process, which served no guard/);
    expect(r.out).toMatch(/--server/);
    expect(r.out).toMatch(/^guards: 0/m);
  });

  it("a server with credentials answers only the actors --stats-reader names; another key is refused, exit 1", async () => {
    const { db, dir } = await adopted();
    const keys = join(dir, "keys.json");
    const expires = new Date(Date.now() + 86_400_000).toISOString();
    const now = new Date().toISOString();
    const ops = createKey(keys, {
      actor: { id: "person:ops", level: "person", memberships: ["person:ops"], source: "user" },
      expires,
      now,
    }).key;
    const dana = createKey(keys, {
      actor: { id: "person:dana", level: "person", memberships: ["person:dana"], source: "user" },
      expires,
      now,
    }).key;
    const s = await served(db, { keys, readers: ["person:ops"] });
    try {
      const ok = await cli(["guard", "stats", "--server", s.url], { env: { ENGRAM_TOKEN: ops } });
      expect(ok.code, ok.err).toBe(0);
      const refused = await cli(["guard", "stats", "--server", s.url], {
        env: { ENGRAM_TOKEN: dana },
      });
      expect(refused.code).toBe(1);
      expect(refused.err).toMatch(/operator's/);
      expect(refused.err).toMatch(/--stats-reader/);
    } finally {
      await s.close();
    }
  });

  it("stats as the first word that is no flag is the subcommand; after -- it is a question", async () => {
    const { db } = await adopted();
    // The subcommand takes no actor: a guard's flag before it is refused as usage.
    const sub = await cli(["guard", "--owner", "dana", "stats"]);
    expect(sub.code).toBe(2);
    const g = await cli(["guard", "--owner", "dana", "--db", db, "--", "stats"]);
    expect(g.code, g.err).toBe(0);
    expect(g.out).toMatch(/^guard \S+ as person:dana/m);
  });
});

// `engram guard stats` (card GV23, over POST /guard/stats): a running
// server's guard statistics, the operator's. Per stage, counts and the
// buckets that hold p50 and p99 (the output says the bucket bounds), the
// first guard after start apart, each surface counted, and the answers that
// released nothing, by reason; counts and times only, never an item id, an
// actor id or a scope. `--slo` compares the observed p50 and p99 with card
// GV2's proposed level, read from research/configs/perf-budget.json or a file
// `--budget` names, and says plainly that it is not the registered measurement.

import { writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { answerFields } from "@engram/mcp";
import { createKey, type Listening, listen, openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { statsAt } from "../src/commands.ts";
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

/** A free loopback port. */
const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });

type RpcResult = {
  isError?: boolean;
  content?: { text: string }[];
  structuredContent?: unknown;
};

/** One JSON-RPC message of a streamable HTTP reply, JSON or a server-sent event, with a bearer key. */
async function rpc(url: string, body: object, s: { id?: string; token: string }) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${s.token}`,
      ...(s.id ? { "mcp-session-id": s.id } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}") as { result?: RpcResult; error?: unknown },
  };
}

/** A session of the MCP server at `url` as the key `token`'s actor, retried until it listens. */
async function session(url: string, token: string): Promise<{ id: string; token: string }> {
  let init: Awaited<ReturnType<typeof rpc>> | undefined;
  for (let i = 0; i < 200 && init === undefined; i++)
    init = await rpc(
      url,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      },
      { token },
    ).catch(async () => {
      await new Promise((wait) => setTimeout(wait, 50));
      return undefined;
    });
  const id = init?.session;
  if (id === undefined) throw new Error(`no MCP session: ${JSON.stringify(init?.message)}`);
  await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, { id, token }).catch(
    () => undefined,
  );
  return { id, token };
}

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
      // Buckets only: no max column, no exact time (card GV23's fix pass).
      expect(r.out).toMatch(/^ {2}stage +count +p50 +p99$/m);
      expect(r.out).toMatch(/no exact time is kept/);
      // The served boundary is said: the response leaving is not in it.
      expect(r.out).toMatch(/^served: from the request reaching .* not in it$/m);
      // The cold path in buckets too, never an exact mean.
      expect(r.out).toMatch(
        /first after start: 1 guard \(http 1\), served (\d|above).* ms, the plane's call (\d|above).* ms$/m,
      );
      expect(r.out).toMatch(/after a policy reload: none/);
      expect(r.out).toMatch(/after the reach epoch moves: none/);
      // Card GV22: admission control's refusals are counted, none on this server.
      expect(r.out).toMatch(/released nothing: unavailable 0, deadline 0, overload 0, rate 0/);
      expect(r.out).toMatch(
        /deadlines \(card GV7\): 0 guards with one, 0 cut short, 0 of 0 timed answered later than the deadline plus 5 ms, miss rate -/,
      );
      // Card GV24 (card GV52's row 10): the principal snapshot's hit rate. Only
      // guards ran here, on the text index, and they use none (card GV59d1).
      expect(r.out).toMatch(
        /principal snapshot \(card GV4\): hit rate -, 0 reads served from one \(a guard on the text index uses none\)/,
      );
      for (const needle of namesIn(db)) expect(r.out, needle).not.toContain(needle);
      const j = await cli(["guard", "stats", "--server", s.url, "--json"]);
      expect(j.code, j.err).toBe(0);
      const body = JSON.parse(j.out) as {
        guards: number;
        warm: { guards: number };
        released_nothing: Record<string, number | null>;
      };
      expect(body.guards).toBe(4);
      expect(body.warm.guards).toBe(3);
      expect(body.released_nothing).toEqual({
        deadline: 0,
        overload: 0,
        rate: 0,
        unavailable: 0,
      });
      expect(j.out).not.toMatch(/sum_ms|max_ms/);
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
      // Card GV2's table: each stage's median beside its share.
      for (const [stage, limit] of [
        ["resolve", 2],
        ["fetch", 15],
        ["filter", 5],
        ["rank", 10],
        ["record", 8],
      ])
        expect(r.out).toMatch(new RegExp(`^  ${stage} p50 .* limit ${limit} ms`, "m"));
      // One warm guard: too few for a p99 to say anything.
      expect(r.out).toMatch(/^ {2}served p99 .*too few guards/m);
      expect(r.out).not.toMatch(/\bmet\b/);
      // The boundary is stated in the header.
      expect(r.out).toMatch(/the response leaving, the transport and the decision export/);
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

  it("stats alone as the first word that is no flag is the subcommand; after -- it is a question", async () => {
    const { db } = await adopted();
    // The subcommand takes no actor: a guard's flag before it is refused as usage.
    const sub = await cli(["guard", "--owner", "dana", "stats"]);
    expect(sub.code).toBe(2);
    const g = await cli(["guard", "--owner", "dana", "--db", db, "--", "stats"]);
    expect(g.code, g.err).toBe(0);
    expect(g.out).toMatch(/^guard \S+ as person:dana/m);
  });

  it("card GV23's fix pass: engram mcp --http with credentials shows memory_guard_stats only to its --stats-reader actors, refusing others in words that name no command", async () => {
    const { db, dir } = await adopted();
    const keys = join(dir, "keys.json");
    const expires = new Date(Date.now() + 86_400_000).toISOString();
    const now = new Date().toISOString();
    const key = (id: string) =>
      createKey(keys, {
        actor: { id, level: "person", memberships: [id], source: "model" },
        expires,
        now,
      }).key;
    const ops = key("person:ops");
    const dana = key("person:dana");
    // Usage: the flag is the credentialed --http transport's alone.
    const stdio = await cli(["mcp", "--as", "person:dana", "--stats-reader", "person:ops"]);
    expect(stdio.code).toBe(2);
    expect(stdio.err).toMatch(/--stats-reader names who a credentialed --http transport/);
    const waived = await cli([
      ...["mcp", "--http", "0", "--insecure-loopback", "--as", "person:dana"],
      ...["--stats-reader", "person:ops"],
    ]);
    expect(waived.code).toBe(2);
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--keys", keys, "--db", db],
        ...["--stats-reader", "person:ops", "--tools", "agent", "--toolsets", "govern"],
      ],
      { stop: stop.signal },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      const danaSession = await session(url, dana);
      const call = (s: { id: string; token: string }, name: string, args: object, n: number) =>
        rpc(
          url,
          { jsonrpc: "2.0", id: n, method: "tools/call", params: { name, arguments: args } },
          s,
        );
      const g = await call(danaSession, "memory_guard", { question: "release freeze" }, 20);
      expect(g.message.result?.isError, JSON.stringify(g.message)).not.toBe(true);
      const refused = await call(danaSession, "memory_guard_stats", {}, 21);
      const text = String(refused.message.result?.content?.[0]?.text ?? "");
      expect(refused.message.result?.isError).toBe(true);
      expect(text).toMatch(/memory_guard_stats: the guard statistics are the operator's/);
      // Its next: line names no command or flag an agent could run to make itself a reader.
      const next = text.split("\n").find((l) => l.startsWith("next:")) ?? "";
      expect(next).toMatch(/the operator of this server can read them/);
      expect(text).not.toMatch(/--stats-reader|engram (serve|mcp)|--keys/);
      const opsSession = await session(url, ops);
      const shown = await call(opsSession, "memory_guard_stats", {}, 22);
      expect(shown.message.result?.isError, JSON.stringify(shown.message)).not.toBe(true);
      const stats = answerFields(shown.message.result ?? {}) as {
        guards: number;
        surfaces: Record<string, number>;
      };
      // Dana's guard, made in her own session, counted under the MCP's HTTP transport.
      expect(stats.guards).toBe(1);
      expect(stats.surfaces).toEqual({ mcp_http: 1 });
    } finally {
      stop.abort();
      const r = await running;
      expect(r.code, r.err).toBe(0);
    }
  });

  it("card GV23's fix pass: stats with more words after it is a guard's question, as before the subcommand", async () => {
    const { db } = await adopted();
    const g = await cli(["guard", "stats", "for", "release", "--owner", "dana", "--db", db]);
    expect(g.code, g.err).toBe(0);
    expect(g.out).toMatch(/^guard \S+ as person:dana/m);
    expect(g.out).not.toMatch(/guard statistics/);
    // The word split decides it, flags and their values aside.
    expect(statsAt(["stats"])).toBe(0);
    expect(statsAt(["--server", "http://x", "stats", "--slo"])).toBe(2);
    expect(statsAt(["stats", "for", "release"])).toBe(-1);
    expect(statsAt(["--k", "3", "stats", "release"])).toBe(-1);
    expect(statsAt(["--", "stats"])).toBe(-1);
    expect(statsAt(["release", "stats"])).toBe(-1);
    // The help says how to ask "stats" itself.
    const help = await cli(["guard", "--help"]);
    expect(`${help.out}${help.err}`).toMatch(/engram guard -- stats/);
  });
});

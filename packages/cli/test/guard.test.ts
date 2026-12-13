// `engram guard <question>` (card GV1, over POST /guard): one client call,
// the first k of what `engram read` returns for the same words, each
// explained, the id of the one read event recorded and each stage's time;
// no sweep and no adoption run first. A purpose or a deadline is refused,
// exit 2, naming the card that builds it.
import { cp } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { readGuard } from "@engram/core";
import { describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, FIXTURE, logEvents, readArgs, tempDir, VALID_FROM } from "./helpers.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { db };
}

function counting() {
  const paths: string[] = [];
  const transport =
    (next: Fetch): Fetch =>
    async (request) => {
      paths.push(`${request.method} ${new URL(request.url).pathname}`);
      return next(request);
    };
  return { paths, transport };
}

const guardArgs = (db: string, ...more: string[]) => [
  "guard",
  ...more,
  "--owner",
  "dana",
  "--db",
  db,
];

describe("engram guard", () => {
  it("answers the first k of what engram read answers, in one call to POST /guard, with one read event", async () => {
    const { db } = await adopted();
    const read = await cli([...readArgs(db, undefined, "the", "--json")]);
    const readItems = (JSON.parse(read.out) as { items: { item: { id: string } }[] }).items;
    expect(readItems.length).toBeGreaterThan(1);
    const before = logEvents(db).length;
    const c = counting();
    const g = await cli(guardArgs(db, "the", "--k", "1", "--json"), { transport: c.transport });
    expect(g.err).toBe("");
    expect(g.code).toBe(0);
    expect(c.paths).toEqual(["POST /api/v1/guard"]);
    const answer = JSON.parse(g.out) as {
      question: string;
      items: { id: string }[];
      decision_id: string;
      complete: boolean;
      adoption: unknown;
    };
    expect(answer.question).toBe("the");
    expect(answer.items.map((i) => i.id)).toEqual([readItems[0]?.item.id]);
    expect(answer.complete).toBe(true);
    // Fix pass, finding 1: no stage timing reaches the asker.
    expect(answer).not.toHaveProperty("timings");
    expect(g.out).not.toContain('"timings"');
    // In process no background adoption runs.
    expect(answer.adoption).toBeNull();
    expect(answer).not.toHaveProperty("event");
    const appended = logEvents(db).slice(before);
    expect(appended.map((e) => [e.op, e.id])).toEqual([["read", answer.decision_id]]);
    expect(readGuard(appended[0] as (typeof appended)[number])).toEqual({
      cut: { k: 1, of: readItems.length },
    });
  });

  it("prints the context, its adoption and the explain command that finds it; no timing", async () => {
    const { db } = await adopted();
    const g = await cli(guardArgs(db, "release", "freeze"));
    expect(g.code, g.err).toBe(0);
    const lines = g.out.split("\n");
    expect(lines[0]).toMatch(
      /^guard \S+ as person:dana \(person\) under preset\.medium v\d+, rule preset\.medium\/read\/person$/,
    );
    expect(lines[1]).toBe("1 item returned, 0 filtered");
    expect(g.out).not.toContain("timings");
    expect(lines[2]).toBe(
      "store adoption: none runs here; engram read adopts a store folder at once",
    );
    expect(g.out).toContain("Lantern release freezes merges");
    expect(g.out).toMatch(/engram explain \S+ --db /);
  });

  it("fix pass, finding 1: --timings prints the stage times in process, said to be this machine's own, and is refused with a server", async () => {
    const { db } = await adopted();
    const before = logEvents(db).length;
    const g = await cli(guardArgs(db, "release", "freeze", "--timings"));
    expect(g.code, g.err).toBe(0);
    expect(g.out).toMatch(
      /\ntimings on this machine \(in process; never in a served answer\): resolve \S+ ms, fetch \S+ ms, filter \S+ ms, rank \S+ ms, record \S+ ms \(\S+ ms in all\)\n/,
    );
    expect(g.out).toContain("Lantern release freezes merges");
    // Still one guard, one read event.
    expect(
      logEvents(db)
        .slice(before)
        .map((e) => e.op),
    ).toEqual(["read"]);
    const json = await cli(guardArgs(db, "release", "--timings", "--json"));
    expect(Object.keys((JSON.parse(json.out) as { timings: object }).timings)).toEqual([
      "resolve",
      "fetch",
      "filter",
      "rank",
      "record",
    ]);
    const served = await cli(["guard", "release", "--timings", "--server", "http://127.0.0.1:1"]);
    expect(served.code).toBe(2);
    expect(served.err).toContain("--timings");
  });

  it("adopts nothing, even with a store folder named", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const g = await cli([
      "guard",
      "release",
      ...["--store", "files", "--root", join(dir, "nowhere"), "--owner", "dana"],
      ...["--import-valid-from", VALID_FROM, "--db", db],
    ]);
    expect(g.code, g.err).toBe(0);
    expect(g.out.split("\n")[1]).toBe("0 items returned, 0 filtered");
    expect(logEvents(db).map((e) => e.op)).toEqual(["read"]);
  });

  it("refuses a missing question, a bad k, and a purpose or deadline naming their cards, exit 2", async () => {
    const { db } = await adopted();
    const missing = await cli(guardArgs(db));
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("give the question");
    for (const k of ["0", "101", "1.5", "ten"]) {
      const bad = await cli(guardArgs(db, "release", "--k", k));
      expect(bad.code, k).toBe(2);
      expect(bad.err, k).toContain(`--k ${k}`);
    }
    const deadline = await cli(guardArgs(db, "release", "--deadline-ms", "20"));
    expect(deadline.code).toBe(2);
    expect(deadline.err).toContain("card GV7");
    const purpose = await cli(guardArgs(db, "release", "--purpose", "audit"));
    expect(purpose.code).toBe(2);
    expect(purpose.err).toContain("card GV10");
  });
});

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

/** One JSON-RPC message of a streamable HTTP reply, JSON or a server-sent event. */
async function rpc(url: string, body: object, session?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(session ? { "mcp-session-id": session } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}"),
  };
}

describe("engram mcp runs the background adoption (fix pass, finding 6)", () => {
  it("over --http: the session's store is adopted outside any request, and memory_guard says how old the adoption is, in words", async () => {
    const dir = await tempDir();
    const root = join(dir, "mem");
    await cp(FIXTURE, root, { recursive: true });
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--insecure-loopback", "--as", "person:dana"],
        ...["--member", "person:dana", "--root", root, "--owner", "dana"],
        ...["--import-valid-from", VALID_FROM, "--db", join(dir, "engram.db")],
      ],
      { stop: stop.signal },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      let init: Awaited<ReturnType<typeof rpc>> | undefined;
      for (let i = 0; i < 200 && init === undefined; i++)
        init = await rpc(url, {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "0" },
          },
        }).catch(async () => {
          await new Promise((wait) => setTimeout(wait, 50));
          return undefined;
        });
      const session = init?.session;
      expect(session).toBeDefined();
      await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session).catch(
        () => undefined,
      );
      // No read has run: only the session's own loop can have adopted the folder.
      let answer:
        | { text: string; adoption: { interval_ms: number; age_ms: number | null } }
        | undefined;
      for (let i = 0; i < 100; i++) {
        const r = await rpc(
          url,
          {
            jsonrpc: "2.0",
            id: 10 + i,
            method: "tools/call",
            params: { name: "memory_guard", arguments: { question: "release freeze" } },
          },
          session,
        );
        const result = r.message.result as {
          content: { text: string }[];
          structuredContent: { adoption: { interval_ms: number; age_ms: number | null } };
        };
        answer = {
          text: result.content[0]?.text ?? "",
          adoption: result.structuredContent.adoption,
        };
        if (answer.adoption.age_ms !== null) break;
        await new Promise((wait) => setTimeout(wait, 50));
      }
      expect(answer?.adoption.interval_ms).toBe(60_000);
      expect(answer?.adoption.age_ms).not.toBeNull();
      expect(answer?.text).toContain("Lantern release freezes merges");
      expect(answer?.text).toMatch(
        /engram: the store is adopted in the background every 60 s; the last pass finished \d+ s ago/,
      );
    } finally {
      stop.abort();
      await running;
    }
  });
});

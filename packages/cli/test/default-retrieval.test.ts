// Card GV67: a question asked in a sentence finds the memory it asks about on
// every surface with no flag. The walk's question of 2026-12-26 is asked of a
// files store through `engram guard`, `engram serve`'s POST /guard and
// `engram mcp`'s memory_guard, on SQLite and embedded Postgres: a member of
// the team is given the memory; someone outside it gets, word for word, the
// answer the same surface gave before the memory existed. `--retrieval store`
// asks the store's own search as before; `--retrieval index`, which an entry
// installed before the card may hold, still works. Existing logs need nothing
// of their user: one made before the index, one whose index is behind, a
// sealed one, and one a server is serving. View as asks what that guard would
// be given, so it finds what it would. `engram read` and memory_read keep
// their match and say so when a sentence finds nothing. Temporary homes only.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, MIGRATIONS, migrate, openSqlite, parsePolicy } from "@engram/core";
import { answerFields } from "@engram/mcp";
import { afterEach, describe, expect, it } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { type AgentWorkspace, agentClient } from "../../mcp/test/agent-helpers.ts";
import { connect } from "../src/connect.ts";
import { type CliOptions, cli, logEvents, REPO, tempDir } from "./helpers.ts";

const QUESTION = "What is the Orion renewal price?";
const MEMORY = "The Orion renewal price is 48,000 dollars.";
const ALICE = ["--as", "person:alice", "--member", "person:alice", "--member", "team:sales"];
const SAM = ["--as", "person:sam", "--member", "person:sam", "--member", "team:sales"];
const BOB = ["--as", "person:bob", "--member", "person:bob"];

const stops: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0).reverse()) await stop();
});

interface Place {
  dir: string;
  db: string;
  root: string;
  /** The workspace flags every command of the walk is given: a files store, no retrieval. */
  ws: string[];
  options: CliOptions;
}

async function place(db?: string): Promise<Place> {
  const dir = await tempDir();
  const root = await tempDir();
  const log = db ?? join(dir, "engram.db");
  return {
    dir,
    db: log,
    root,
    ws: ["--db", log, "--root", root, "--owner", "alice"],
    options: { cwd: dir, home: dir },
  };
}

async function remember(p: Place, content = MEMORY): Promise<void> {
  const w = await cli(
    [
      "write",
      ...p.ws,
      ...ALICE,
      "--scope",
      "team:sales",
      "--class",
      "semantic",
      "--content",
    ].concat(content),
    p.options,
  );
  expect(w.code, w.out + w.err).toBe(0);
}

/** Every server's ids from one count: two servers of one log never make an id twice. */
let ids = 0;

/** Starts a serving command on a free port and returns its URL, stopped after the test. */
async function start(
  args: string[],
  options: CliOptions,
): Promise<{ url: string; said(): string }> {
  const { run } = await import("../src/run.ts");
  const stop = new AbortController();
  let said = "";
  const heard = (s: string) => {
    said += s;
  };
  const running = run([...args, args[0] === "mcp" ? "--http" : "--port", "0"], {
    out: heard,
    err: heard,
    cwd: options.cwd ?? "",
    home: options.home ?? "",
    now: () => new Date().toISOString(),
    newId: () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    env: options.env ?? {},
    nodeVersion: process.versions.node,
    repo: REPO,
    stop: stop.signal,
  });
  stops.push(async () => {
    stop.abort();
    await running;
  });
  const listening = /(http:\/\/127\.0\.0\.1:\d+(?:\/mcp)?)/;
  for (let i = 0; i < 1200 && !listening.test(said); i++)
    await new Promise((r) => setTimeout(r, 25));
  const url = listening.exec(said)?.[1];
  if (url === undefined) throw new Error(`no address: ${said}`);
  return { url, said: () => said };
}

/** One tool call over a fresh streamable HTTP session. */
async function tool(url: string, name: string, args: Record<string, unknown>) {
  const at = url.endsWith("/mcp") ? url : `${url}/mcp`;
  let session: string | undefined;
  const send = async (body: unknown) => {
    const r = await fetch(at, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(session === undefined ? {} : { "mcp-session-id": session }),
      },
      body: JSON.stringify(body),
    });
    session ??= r.headers.get("mcp-session-id") ?? undefined;
    const text = await r.text();
    const data = /^data: (.*)$/m.exec(text)?.[1] ?? text;
    return data === "" ? undefined : JSON.parse(data);
  };
  await send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "gv67", version: "0" },
    },
  });
  await send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const r = await send({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(r.result?.isError, JSON.stringify(r)).not.toBe(true);
  return {
    text: (r.result.content as { text: string }[]).map((c) => c.text).join("\n"),
    structured: answerFields(r.result) as { count: number; items: unknown[] },
  };
}

/** An answer with what one call names of itself taken out: ids, and whether and how long ago the store was looked at. */
const blind = (s: string) =>
  s
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replace(/engram: the store is adopted in the background.*/g, "<adoption>")
    .replace(/"age_ms":(\d+|null)/g, '"age_ms":<n>');

const actorOf = (flags: string[]) => ({
  id: flags[1],
  level: "person",
  memberships: flags.filter((_, i) => flags[i - 1] === "--member"),
});

const pg = postgresUrl();
const BACKENDS: { name: string; db: () => { db?: string; drop: () => void } }[] = [
  { name: "sqlite", db: () => ({ drop: () => undefined }) },
  ...(pg === undefined
    ? []
    : [
        {
          name: "postgres",
          db: () => {
            const schema = freshSchema();
            openInSchema(pg, schema).close();
            return {
              db: `${pg}?search_path=${schema}`,
              drop: () => {
                const admin = openInSchema(pg, schema);
                admin.exec(`DROP SCHEMA ${schema} CASCADE`);
                admin.close();
              },
            };
          },
        },
      ]),
];

describe.each(BACKENDS)("the walk's question with no flag on $name (card GV67)", ({ db }) => {
  it("engram guard gives a member the memory, and someone outside the team what it gave before the memory existed", async () => {
    const at = db();
    stops.push(async () => at.drop());
    const p = await place(at.db);
    const ask = (who: string[]) => cli(["guard", QUESTION, ...p.ws, ...who, "--json"], p.options);
    const nothing = await ask(BOB);
    expect(nothing.code, nothing.err).toBe(0);
    await remember(p);
    const given = await ask(SAM);
    expect(given.code, given.err).toBe(0);
    const answer = JSON.parse(given.out) as {
      items: { content: string }[];
      explanations: { score: { components: Record<string, number> } }[];
    };
    expect(answer.items.map((i) => i.content)).toEqual([MEMORY]);
    expect(Object.keys(answer.explanations[0]?.score.components ?? {})).toEqual(
      expect.arrayContaining(["term:orion", "term:renewal", "term:price"]),
    );
    const outside = await ask(BOB);
    expect(blind(outside.out)).toBe(blind(nothing.out));
    expect(outside.err).toBe(nothing.err);
  });

  it("engram serve and engram mcp do too", async () => {
    const at = db();
    stops.push(async () => at.drop());
    const p = await place(at.db);
    // Each surface is asked before the memory exists and after, started anew
    // between, since one server at a time writes a log.
    const http = async (who: string[]) => {
      const s = await start(["serve", "--insecure-loopback", ...p.ws], p.options);
      const r = await fetch(`${s.url}/api/v1/guard`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: actorOf(who), question: QUESTION }),
      });
      const text = await r.text();
      expect(r.status, text).toBe(200);
      expect(s.said()).toContain("guards on the text index");
      await stops.pop()?.();
      return text;
    };
    const mcp = async (who: string[]) => {
      const s = await start(["mcp", "--insecure-loopback", ...p.ws, ...who], p.options);
      const r = await tool(s.url, "memory_guard", { question: QUESTION });
      await stops.pop()?.();
      return r;
    };
    const [httpNothing, mcpNothing] = [await http(BOB), await mcp(BOB)];
    await remember(p);
    expect((JSON.parse(await http(SAM)) as { items: { content: string }[] }).items).toMatchObject([
      { content: MEMORY },
    ]);
    const given = await mcp(SAM);
    expect(given.text).toContain(MEMORY);
    expect(given.text).toContain("matched by words on the text index: orion, renewal, price");
    expect(blind(await http(BOB))).toBe(blind(httpNothing));
    const outside = await mcp(BOB);
    expect(blind(outside.text)).toBe(blind(mcpNothing.text));
    expect(blind(JSON.stringify(outside.structured))).toBe(
      blind(JSON.stringify(mcpNothing.structured)),
    );
  }, 60_000);
});

describe("--retrieval, now a choice (card GV67)", () => {
  it("store asks the store's own search, which wants every word; index, as before the card, is the default named", async () => {
    const p = await place();
    await remember(p);
    const ask = async (question: string, ...more: string[]) => {
      const r = await cli(["guard", question, ...p.ws, ...SAM, "--json", ...more], p.options);
      expect(r.code, r.err).toBe(0);
      return (JSON.parse(r.out) as { items: unknown[] }).items.length;
    };
    expect(await ask(QUESTION, "--retrieval", "store")).toBe(0);
    expect(await ask("orion renewal", "--retrieval", "store")).toBe(1);
    expect(await ask(QUESTION, "--retrieval", "index")).toBe(1);
    const bad = await cli(["guard", QUESTION, ...p.ws, ...SAM, "--retrieval", "core"], p.options);
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/--retrieval core: give index .* or store/);
  });

  it("engram serve --retrieval store says so and serves the old search", async () => {
    const p = await place();
    await remember(p);
    const s = await start(
      ["serve", "--insecure-loopback", ...p.ws, "--retrieval", "store"],
      p.options,
    );
    expect(s.said()).toContain("guards by the store's own search");
    const ask = async (question: string) =>
      (
        (await (
          await fetch(`${s.url}/api/v1/guard`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ actor: actorOf(SAM), question }),
          })
        ).json()) as { items: unknown[] }
      ).items.length;
    expect(await ask(QUESTION)).toBe(0);
    expect(await ask("orion renewal")).toBe(1);
  });

  it("engram explain --absent --guard explains the guard that is asked: the index's by default, the store's when named", async () => {
    const p = await place();
    await remember(p);
    const id = logEvents(p.db).find((e) => e.op === "write")?.item_id as string;
    const why = async (question: string, ...more: string[]) => {
      const r = await cli(
        ["explain", "--absent", id, question, "--guard", ...p.ws, ...SAM, "--json", ...more],
        p.options,
      );
      expect(r.code, r.err).toBe(0);
      return (JSON.parse(r.out) as { absent: boolean; stage: string | null }).stage;
    };
    expect(await why(QUESTION)).toBeNull();
    expect(await why(QUESTION, "--retrieval", "store")).toBe("match");
    // A word inside a longer word: no match on the index, one in the store's search.
    expect(await why("renew")).toBe("match");
    expect(await why("renew", "--retrieval", "store")).toBeNull();
  });

  it("engram mcp install writes no retrieval flag unless one is given", async () => {
    const p = await place();
    const install = async (...more: string[]) => {
      const r = await cli(
        ["mcp", "install", "claude-code", "--no-skill", "--as", "person:alice", ...more],
        { ...p.options, env: { USERNAME: "Alice" } },
      );
      expect(r.code, r.err).toBe(0);
      const entry = JSON.parse(readFileSync(join(p.dir, ".mcp.json"), "utf8")) as {
        mcpServers: { engram: { args: string[] } };
      };
      return entry.mcpServers.engram.args;
    };
    expect(await install()).not.toContain("--retrieval");
    const store = await install("--retrieval", "store");
    expect(store[store.indexOf("--retrieval") + 1]).toBe("store");
  });
});

describe("a log that exists already needs nothing of its user (card GV67, point 4)", () => {
  it("one made before the index: the first guard builds it once and says so on stderr, the second says nothing", async () => {
    const p = await place();
    await remember(p);
    // The log as an Engram before card GV5 left it: no index, its migrations not applied.
    const db = openSqlite(p.db);
    db.exec("DROP TABLE item_text; DROP TABLE item_text_rows");
    db.exec("DELETE FROM schema_migrations WHERE id = 16");
    db.close();
    const first = await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options);
    expect(first.code, first.err).toBe(0);
    expect(first.out).toContain(MEMORY);
    expect(first.err).toMatch(
      /^engram: this log was made before the text index, so it was built now, once \(\d+(\.\d+)? s\)\n$/,
    );
    const second = await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options);
    expect(second.out).toContain(MEMORY);
    expect(second.err).toBe("");
  });

  it("a new log says nothing of an index", async () => {
    const p = await place();
    const r = await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options);
    expect(r.code).toBe(0);
    expect(r.err).toBe("");
  });

  it("one whose index is behind the log: built again once, and it says so; with --retrieval store it is left alone", async () => {
    const p = await place();
    await remember(p, "The Orion contract is signed.");
    await remember(p);
    const db = openSqlite(p.db);
    const last = db.prepare("SELECT max(id) AS id FROM items").get()?.id as string;
    const n = Number(db.prepare("SELECT n FROM item_text_rows WHERE item_id = ?").get(last)?.n);
    db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
    db.prepare("DELETE FROM item_text_rows WHERE n = ?").run(n);
    db.close();
    const old = await cli(
      ["guard", "orion renewal", ...p.ws, ...SAM, "--retrieval", "store"],
      p.options,
    );
    expect(old.out).toContain(MEMORY);
    expect(old.err).toBe("");
    const g = await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options);
    expect(g.code, g.err).toBe(0);
    expect(g.out).toContain(MEMORY);
    expect(g.err).toMatch(
      /^engram: the text index was behind this log, so it was built again, once/,
    );
    const verified = await cli(["log", "verify", "--db", p.db, "--projection"], p.options);
    expect(verified.out).not.toMatch(/FAILED/);
    expect((await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options)).err).toBe("");
  });

  it("a sealed one: under shred the owner's sentence finds the owner's own sealed note, and no one else's guard does", async () => {
    const p = await place();
    const policy = join(p.dir, "shred.json");
    const medium = join(REPO, "packages/core/policies/medium.yaml");
    writeFileSync(
      policy,
      JSON.stringify({
        ...parsePolicy(readFileSync(medium, "utf8"), medium),
        erasure: { mode: "shred" },
      }),
    );
    const key = join(await tempDir(), "operator.key");
    expect((await cli(["operator-key", "create", "--out", key], p.options)).code).toBe(0);
    const options = { ...p.options, env: { ENGRAM_OPERATOR_KEY: key } };
    const ws = [...p.ws, "--policy", policy];
    const w = await cli(
      [
        "write",
        ...ws,
        ...ALICE,
        "--scope",
        "person:alice",
        "--class",
        "semantic",
        "--content",
      ].concat(MEMORY),
      options,
    );
    expect(w.code, w.out + w.err).toBe(0);
    const own = await cli(["guard", QUESTION, ...ws, ...ALICE], options);
    expect(own.code, own.err).toBe(0);
    expect(own.out).toContain(MEMORY);
    const other = await cli(["guard", QUESTION, ...ws, ...SAM], options);
    expect(other.out).toContain("0 items returned, 0 filtered");
  });

  it("one a server is serving: a guard from the command line beside it is answered, and so is the server's next", async () => {
    const p = await place();
    await remember(p);
    const s = await start(["serve", "--insecure-loopback", ...p.ws], p.options);
    const beside = await cli(["guard", QUESTION, ...p.ws, ...SAM], p.options);
    expect(beside.code, beside.err).toBe(0);
    expect(beside.out).toContain(MEMORY);
    const over = await cli(["guard", QUESTION, ...SAM, "--server", s.url], p.options);
    expect(over.code, over.err).toBe(0);
    expect(over.out).toContain(MEMORY);
  });
});

describe("view as answers what that guard would (card GV67)", () => {
  it("memory_view_as finds, for a colleague's sentence, the memory their guard would be given, and nothing for an outsider", async () => {
    const p = await place();
    await remember(p);
    // As engram mcp over stdio serves it: a self-asserted viewer over HTTP is refused.
    const io = {
      out: () => undefined,
      err: () => undefined,
      cwd: p.dir,
      home: p.dir,
      now: () => new Date().toISOString(),
      newId: () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      env: {},
      nodeVersion: process.versions.node,
      repo: REPO,
    };
    const flags = { db: p.db, root: p.root, owner: "alice" };
    const conn = connect(
      io,
      flags,
      () => ({ ...flags }),
      (ws) => ws.open(),
    );
    stops.push(async () => conn.close());
    const ws = { client: conn.client, newId: io.newId } as AgentWorkspace;
    const { call } = await agentClient(ws, actorOf(ALICE) as Actor);
    const as = async (who: string[]) => {
      const r = await call("memory_view_as", { whose: actorOf(who), question: QUESTION });
      expect(r.isError, r.text).toBe(false);
      return (r.structured.rows as unknown[]).length;
    };
    expect(await as(SAM)).toBe(1);
    expect(await as(BOB)).toBe(0);
  });
});

describe("engram read and memory_read keep their match and say so (card GV67, point 3)", () => {
  it("a sentence that finds nothing says every word was asked for and names the guard, the same for a member, an outsider and an empty log", async () => {
    const p = await place();
    const read = (who: string[], ...query: string[]) =>
      cli(["read", ...query, ...p.ws, ...who], p.options);
    const hintOf = (out: string) => out.split("\n").filter((l) => /every word/.test(l));
    const empty = hintOf((await read(BOB, QUESTION)).out);
    await remember(p);
    const member = hintOf((await read(SAM, QUESTION)).out);
    expect(member).toHaveLength(1);
    expect(member[0]).toContain("engram guard");
    expect(hintOf((await read(BOB, QUESTION)).out)).toEqual(member);
    expect(empty).toEqual(member);
    // Nothing to say of one word, or of a read that found something.
    expect(hintOf((await read(SAM, "zebra")).out)).toEqual([]);
    const found = await read(SAM, "orion", "renewal");
    expect(found.out).toContain(MEMORY);
    expect(hintOf(found.out)).toEqual([]);
  });

  it("memory_read says it to the agent; condition C7's memory_read answers as it always has", async () => {
    const p = await place();
    await remember(p);
    const agent = await start(["mcp", "--insecure-loopback", ...p.ws, ...SAM], p.options);
    const asked = await tool(agent.url, "memory_read", { query: QUESTION });
    expect(asked.structured.count).toBe(0);
    expect(asked.text).toMatch(/every word/);
    expect(asked.text).toContain("memory_guard");
    await stops.pop()?.();
    const c7 = await start(
      ["mcp", "--insecure-loopback", ...p.ws, ...SAM, "--tools", "c7"],
      p.options,
    );
    const plain = await tool(c7.url, "memory_read", { query: QUESTION });
    expect(plain.text).not.toMatch(/every word/);
  });
});

describe("engram <command> --help (card GV67, point 5)", () => {
  it("prints that command's own help: its line, its options and the shared options it takes", async () => {
    const g = await cli(["guard", "--help"]);
    expect(g.code).toBe(0);
    expect(g.err).toBe("");
    expect(g.out).toMatch(/^usage: engram guard <question>/);
    for (const flag of ["--retrieval", "--k <", "--deadline-ms", "--db", "--as", "--json"])
      expect(g.out, flag).toContain(flag);
    expect(g.out).not.toContain("engram log seal");
    expect(g.out).not.toContain("tui options");
    const all = (await cli(["--help"])).out;
    expect(g.out.length).toBeLessThan(all.length / 4);
  });

  it("a subcommand's words choose its own; a command with several lists each; every command has one", async () => {
    const stats = await cli(["guard", "stats", "-h"]);
    expect(stats.out).toMatch(/^usage: engram guard stats/);
    const key = await cli(["key", "--help"]);
    for (const sub of ["  create --keys", "usage: engram key list", "usage: engram key revoke"])
      expect(key.out).toContain(sub);
    expect((await cli(["help", "guard"])).out).toBe((await cli(["guard", "--help"])).out);
    const { REGISTRY } = await import("../src/registry.ts");
    for (const s of REGISTRY) {
      const r = await cli([...s.name.split(" "), "--help"]);
      expect(r.code, s.name).toBe(0);
      expect(r.out, s.name).toContain(s.usage);
      for (const f of Object.keys(s.options)) expect(r.out, `${s.name} --${f}`).toContain(`--${f}`);
    }
  });
});

/** Card GV67 added no migration: the log it opens holds those there are, and no other. */
it("adds no migration", () => {
  const db = openSqlite(":memory:");
  expect(migrate(db)).toHaveLength(MIGRATIONS.length);
  const last = db.prepare("SELECT max(id) AS id FROM schema_migrations").get();
  expect(last?.id).toBe(Math.max(...MIGRATIONS.map((m) => m.id)));
  db.close();
});

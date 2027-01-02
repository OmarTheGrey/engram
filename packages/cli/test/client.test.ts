// Card E8.2 on the client (ADR 0027 decision 3): every command but doctor,
// serve, mcp and hook is exactly one client call, in process unless a server
// is named; --server and ENGRAM_SERVER_URL send the same call to `engram
// serve`; `engram serve` listens on loopback only; `engram retain` sweeps a
// shared scope as a user-sourced member (closing the backlog's retain item).

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { answerFields } from "@engram/mcp";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { toolDisclosure } from "../src/tools/noninterference.ts";
import { cli, HOME, NOW, readArgs, tempDir, testId } from "./helpers.ts";

/** A transport that counts the calls going through it and records their paths. */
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

describe("one client call per command, in process", () => {
  it("read, write, promote, explain, retain, lint and simulate each make exactly one request", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const store = ["--root", root, "--owner", "dana", "--db", db];
    const calls: [string, string[], string][] = [];
    const run = async (args: string[]) => {
      const c = counting();
      const r = await cli(args, { transport: c.transport });
      calls.push([args[0] as string, c.paths, r.err]);
      return r;
    };
    const id = "01920000-0000-7000-8000-00000000c001";
    await run(["write", ...store, "--id", id, "--content", "Dana deploys on Tuesdays."]);
    const read = JSON.parse((await run(["read", ...store, "--json"])).out);
    await run(["explain", read.read_id, "--db", db, "--owner", "dana"]);
    await run(["promote", id, "--to", "person:dana", ...store]);
    await run(["retain", "--scope", "person:dana", "--owner", "dana", "--db", db]);
    await run(["lint", "--scope", "person:dana", "--owner", "dana", "--db", db]);
    await run(["simulate", "--db", db]);
    expect(calls.map(([c, paths]) => [c, paths])).toEqual([
      ["write", ["POST /api/v1/items"]],
      ["read", ["POST /api/v1/read"]],
      ["explain", [`POST /api/v1/explain/${read.read_id}`]],
      ["promote", ["POST /api/v1/promote"]],
      ["retain", ["POST /api/v1/retain"]],
      ["lint", ["POST /api/v1/lint"]],
      ["simulate", ["POST /api/v1/simulate"]],
    ]);
  });

  it("simulate opens no log: its scratch replay touches none", async () => {
    const home = await tempDir();
    const s = await cli(["simulate"], { home });
    expect(s.code).toBe(0);
    const { readdir } = await import("node:fs/promises");
    expect(await readdir(home)).toEqual([]);
  });
});

describe("engram simulate over a guard that named an audience (card GV34)", () => {
  it("refuses the workload, exit 1, rather than replay the guard for its asker alone", async () => {
    const home = await tempDir();
    const file = join(home, "workload.json");
    const dana = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    };
    const step = { op: "guard", as: "dana", at: NOW, question: "release" };
    const run = async (steps: object[]) => {
      await writeFile(file, JSON.stringify({ id: "w", actors: { dana }, steps }));
      return cli(["simulate", "--workload", file], { home });
    };
    expect((await run([step])).code).toBe(0);
    const refused = await run([{ ...step, audience: ["person:sam"] }]);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain("audience");
  });
});

describe("engram lint", () => {
  it("prints each finding with its reason as a member, and refuses a non-member", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const db = join(dir, "engram.db");
    const written = await cli([
      "write",
      ...["--root", root, "--owner", "dana", "--db", db],
      ...["--content", "Dana is on call this week.", "--valid-to", "2026-10-02T00:00:00.000Z"],
      ...["--at", "2026-10-01T00:00:00.000Z", "--test-clock"],
    ]);
    expect(written.code).toBe(0);
    const linted = await cli(["lint", "--scope", "person:dana", "--owner", "dana", "--db", db]);
    expect(linted.code).toBe(1);
    expect(linted.out).toContain(`lint person:dana at ${NOW} as person:dana: allow, 1 finding`);
    expect(linted.out).toMatch(
      /lint allow \S+: expired-validity \(warn\): .*evidence: valid_to 2026-10-02T00:00:00.000Z.*\(preset\.medium\/lint\/expired-validity\)/,
    );
    const refused = await cli(["lint", "--scope", "person:dana", "--db", db, "--as", "person:eve"]);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("person:eve is not a member of person:dana");
  });

  it("needs a scope", async () => {
    const r = await cli(["lint", "--owner", "dana"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--scope");
  });
});

describe("engram retain", () => {
  it("retires expired items in a shared scope as a user-sourced member, and refuses a non-member", async () => {
    const dir = await tempDir();
    const root = await tempDir();
    const db = join(dir, "engram.db");
    const medium = loadPreset("medium");
    const policy = join(dir, "team-ttl.yaml");
    await writeFile(
      policy,
      JSON.stringify({
        ...medium,
        retention: medium.retention.map((r) => (r.scope === "team" ? { ...r, ttl: 86_400 } : r)),
      }),
    );
    const as = ["--as", "person:dana", "--member", "team:platform", "--member", "person:dana"];
    const written = await cli([
      "write",
      ...["--root", root, "--owner", "dana", "--db", db, "--policy", policy, ...as],
      ...["--scope", "team:platform", "--content", "The freeze starts Friday."],
      ...["--at", "2026-10-01T00:00:00.000Z", "--test-clock"],
    ]);
    expect(written.code).toBe(0);
    const swept = await cli([
      "retain",
      "--scope",
      "team:platform",
      "--db",
      db,
      "--policy",
      policy,
      ...as,
    ]);
    expect(swept.code).toBe(0);
    expect(swept.out).toContain(
      `retain team:platform at ${NOW} as person:dana: allow, 1 expired, 0 evicted`,
    );
    expect(swept.out).toMatch(/retire allow \S+: .*\(preset\.medium\/retention\/team/);
    const refused = await cli([
      "retain",
      "--scope",
      "team:platform",
      "--db",
      db,
      "--as",
      "person:eve",
    ]);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain("person:eve is not a member of team:platform");
  });

  it("needs a scope", async () => {
    const r = await cli(["retain", "--owner", "dana"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--scope");
  });
});

describe("--server and ENGRAM_SERVER_URL", () => {
  let server: Listening | undefined;
  let root = "";
  afterAll(async () => server?.close());

  const start = async () => {
    if (server) return server;
    root = await tempDir();
    let n = 0;
    const workspace = openWorkspace({
      root,
      owner: "dana",
      db: ":memory:",
      cwd: root,
      home: HOME,
      env: {},
      newId: () => testId(800_000 + ++n),
    });
    workspace.open();
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    return server;
  };

  it("sends the same one call to a running server", async () => {
    const { url } = await start();
    const c = counting();
    const w = await cli(["write", "--server", url, "--owner", "dana", "--content", "Over HTTP."], {
      transport: c.transport,
    });
    expect(w.err).toBe("");
    expect(w.code).toBe(0);
    expect(w.out).toContain(`log of the server at ${url}`);
    const r = await cli(["read", "HTTP", "--owner", "dana"], {
      env: { ENGRAM_SERVER_URL: url },
      transport: c.transport,
    });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Over HTTP.");
    expect(r.out).toContain(`store files at ${root}`);
    expect(c.paths).toEqual(["POST /api/v1/items", "POST /api/v1/read"]);
  });

  it("refuses the workspace flags, which name the server's own workspace", async () => {
    const { url } = await start();
    const r = await cli(["read", "--server", url, "--owner", "dana", "--db", "x.db"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--db name the workspace");
  });

  it("reports a server that does not answer as an error, exit 1", async () => {
    const r = await cli(["read", "--server", "http://127.0.0.1:9", "--owner", "dana"]);
    expect(r.code).toBe(1);
  });
});

describe("engram serve", () => {
  it("listens on loopback, answers, and stops when told to", async () => {
    const stop = new AbortController();
    const db = join(await tempDir(), "engram.db");
    const running = cli(
      ["serve", "--insecure-loopback", "--port", "0", "--db", db, "--as", "person:dana"],
      {
        stop: stop.signal,
      },
    );
    // A stop that comes before or after the server is up ends it the same way.
    await new Promise((done) => setTimeout(done, 100));
    stop.abort();
    const r = await running;
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^engram serve: listening on http:\/\/127\.0\.0\.1:\d+ \(log /);
    expect(r.out).toContain("viewer person:dana");
    expect(r.out).toContain("engram serve: stopped");
  });

  it("answers its viewer over HTTP", async () => {
    const stop = new AbortController();
    const lines: string[] = [];
    const db = join(await tempDir(), "engram.db");
    const { run } = await import("../src/run.ts");
    const running = run(
      ["serve", "--insecure-loopback", "--port", "0", "--db", db, "--as", "person:dana"],
      {
        out: (s) => lines.push(s),
        err: (s) => lines.push(s),
        cwd: HOME,
        home: HOME,
        now: () => NOW,
        newId: () => testId(900_001),
        env: {},
        nodeVersion: process.versions.node,
        repo: undefined,
        stop: stop.signal,
      },
    );
    let url: string | undefined;
    for (let i = 0; i < 200 && url === undefined; i++) {
      await new Promise((done) => setTimeout(done, 25));
      url = /listening on (\S+)/.exec(lines.join(""))?.[1];
    }
    expect(url).toBeDefined();
    const viewer = await (await fetch(`${url}/api/v1/viewer`)).json();
    stop.abort();
    expect(await running).toBe(0);
    expect(viewer).toEqual({
      viewer: { id: "person:dana", level: "person", memberships: ["person:dana"] },
      // Card E8.8: under the waiver the viewer is --as's, not a credential's.
      credential: false,
      // Card E8.18: no credential, so no key marked for delegation.
      delegate: false,
      // Card TW62's second review: no credential, so no key an agent made.
      minted: false,
      // Card GV53: the mode serve opened its log under, full unless --durability normal.
      durability: "full",
    });
  });

  // Card GV31: --noninterference answers without the declared fields it removes.
  for (const option of [false, true])
    it(`answers a read ${option ? "without" : "with"} the event's seq ${option ? "under" : "without"} --noninterference, and ${option ? "refuses" : "takes"} a page of events after a seq`, async () => {
      const stop = new AbortController();
      const lines: string[] = [];
      const db = join(await tempDir(), "engram.db");
      const { run } = await import("../src/run.ts");
      let n = 0;
      const running = run(
        [
          "serve",
          "--insecure-loopback",
          "--port",
          "0",
          "--db",
          db,
          ...(option ? ["--noninterference"] : []),
        ],
        {
          out: (s) => lines.push(s),
          err: (s) => lines.push(s),
          cwd: HOME,
          home: HOME,
          now: () => NOW,
          newId: () => testId(910_000 + ++n),
          env: {},
          nodeVersion: process.versions.node,
          repo: undefined,
          stop: stop.signal,
        },
      );
      let url: string | undefined;
      for (let i = 0; i < 200 && url === undefined; i++) {
        await new Promise((done) => setTimeout(done, 25));
        url = /listening on (\S+)/.exec(lines.join(""))?.[1];
      }
      expect(url).toBeDefined();
      const actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
      const post = async (path: string, body: unknown) => {
        const r = await fetch(`${url}/api/v1${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        return { status: r.status, body: (await r.json()) as Record<string, unknown> };
      };
      const read = await post("/read", { actor, text: "anything" });
      const page = await post("/events", { actor, after: 0 });
      stop.abort();
      expect(await running).toBe(0);
      expect(read.status).toBe(200);
      const event = read.body.event as Record<string, unknown>;
      expect(event.op).toBe("read");
      if (option) {
        expect(event).not.toHaveProperty("seq");
        expect(page.status).toBe(400);
        expect(JSON.stringify(page.body)).toContain("responses.noninterference");
        expect(lines.join("")).toContain("noninterference: the declared fields removed");
      } else {
        expect(typeof event.seq).toBe("number");
        expect(page.status).toBe(200);
        expect(lines.join("")).not.toContain("noninterference");
      }
    });

  // Card GV31's fix pass: under the option engram events --attestations
  // --server gives each event its own whose-act line, joined by event id, and
  // pages with --after-id where --after is refused.
  it("engram events --attestations --server under --noninterference: each event its own attestation, paged by id", async () => {
    const stop = new AbortController();
    const lines: string[] = [];
    const db = join(await tempDir(), "engram.db");
    const { run } = await import("../src/run.ts");
    let n = 0;
    const running = run(
      ["serve", "--insecure-loopback", "--port", "0", "--db", db, "--noninterference"],
      {
        out: (s) => lines.push(s),
        err: (s) => lines.push(s),
        cwd: HOME,
        home: HOME,
        now: () => NOW,
        newId: () => testId(920_000 + ++n),
        env: {},
        nodeVersion: process.versions.node,
        repo: undefined,
        stop: stop.signal,
      },
    );
    try {
      let url: string | undefined;
      for (let i = 0; i < 200 && url === undefined; i++) {
        await new Promise((done) => setTimeout(done, 25));
        url = /listening on (\S+)/.exec(lines.join(""))?.[1];
      }
      expect(url).toBeDefined();
      const actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
      const read = async (headers: Record<string, string>) => {
        const r = await fetch(`${url}/api/v1/read`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify({ actor, text: "anything" }),
        });
        return ((await r.json()) as { event: { id: string } }).event.id;
      };
      const own = await read({});
      const delegated = await read({ "x-engram-delegated": "mcp" });
      const as = ["--as", "person:dana", "--member", "person:dana", "--server", url as string];
      const all = await cli(["events", "--attestations", ...as], { env: {} });
      expect(all.code, all.err).toBe(0);
      const whose = all.out.split("\n").filter((l) => l.trim().startsWith("whose act:"));
      expect(whose).toHaveLength(2);
      // Joined by seq, both events would show the last one's row.
      expect(whose[0]).not.toBe(whose[1]);
      expect(all.out).toContain(`  ${own} `);
      expect(all.out).toContain(`  ${delegated} `);
      const page = await cli(["events", "--after-id", own, ...as], { env: {} });
      expect(page.code, page.err).toBe(0);
      expect(page.out).toContain(`  ${delegated} `);
      expect(page.out).not.toContain(`  ${own} `);
      const bySeq = await cli(["events", "--after", "0", ...as], { env: {} });
      expect(bySeq.code).toBe(1);
      expect(bySeq.err).toContain("responses.noninterference");
      // A read and a guard under the option: no count the server did not answer, no "undefined".
      for (const args of [
        ["read", "anything"],
        ["guard", "anything"],
      ]) {
        const r = await cli([...args, ...as], { env: {} });
        expect(r.code, `${args[0]}: ${r.err}`).toBe(0);
        expect(r.out, args[0]).not.toContain("undefined");
        expect(r.out, args[0]).not.toContain("filtered");
        expect(r.out, args[0]).toMatch(/\d+ items? returned/);
      }
    } finally {
      stop.abort();
      await running;
    }
  });

  // Card GV31's fix pass: engram mcp takes the option over stdio (its own
  // workspace), and refuses it over --server, whose server owns the option.
  it("engram mcp --noninterference answers a tool's event with no seq over stdio, and is refused over --server", async () => {
    const messages = [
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
      { jsonrpc: "2.0", method: "notifications/initialized" },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "memory_read", arguments: { query: "x" } },
      },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "memory_events", arguments: { limit: 5 } },
      },
      // Card GV31's second fix pass: the listing, and a tool that reads the whole log.
      { jsonrpc: "2.0", id: 4, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "engram_log_verify", arguments: {} },
      },
      // Card GV31's third fix pass: one call of each other class over stdio,
      // a stripped tool, a listed limit and one answering the caller's own data.
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "engram_doctor", arguments: {} },
      },
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "engram_discover", arguments: {} },
      },
      {
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "engram_signing_key_create", arguments: {} },
      },
    ];
    const { Readable, Writable } = await import("node:stream");
    const { run } = await import("../src/run.ts");
    const ask = async (extra: string[]) => {
      // Each session its own log: its ids start again from the same counter.
      const db = join(await tempDir(), "engram.db");
      const stdin = new Readable({ read() {} });
      let out = "";
      const stdout = new Writable({
        write(chunk, _enc, done) {
          out += String(chunk);
          done();
        },
      });
      let n = 0;
      const running = run(
        ["mcp", "--as", "person:dana", "--member", "person:dana", "--db", db, ...extra],
        {
          out: () => undefined,
          err: () => undefined,
          cwd: HOME,
          // Each session its own home, so its signing key's default file is new.
          home: await tempDir(),
          now: () => NOW,
          newId: () => testId(930_000 + ++n),
          env: {},
          nodeVersion: process.versions.node,
          repo: undefined,
          stdin,
          stdout,
        } as Parameters<typeof run>[1],
      );
      // The events are asked for once the read has answered, so its event is among them.
      const wait = async (id: number) => {
        for (let i = 0; i < 200 && !out.includes(`"id":${id}`); i++)
          await new Promise((done) => setTimeout(done, 25));
      };
      for (const m of messages.slice(0, 3)) stdin.push(`${JSON.stringify(m)}\n`);
      await wait(2);
      stdin.push(`${JSON.stringify(messages[3])}\n`);
      await wait(3);
      for (const id of [4, 5, 6, 7, 8]) {
        stdin.push(`${JSON.stringify(messages[id])}\n`);
        await wait(id);
      }
      stdin.push(null);
      await running;
      const answer = out
        .split("\n")
        .filter((l) => l.startsWith("{"))
        .map(
          (l) =>
            JSON.parse(l) as {
              id?: number;
              result?: {
                content?: { text?: string }[];
                structuredContent?: Record<string, unknown>;
                tools?: { name: string }[];
                isError?: boolean;
              };
            },
        );
      const read = answer.find((m) => m.id === 2)?.result;
      const events = answerFields(answer.find((m) => m.id === 3)?.result ?? {})?.events as
        | Record<string, unknown>[]
        | undefined;
      const verify = answer.find((m) => m.id === 5)?.result;
      const called = (id: number) => {
        const r = answer.find((m) => m.id === id)?.result;
        return { error: r?.isError === true, text: r?.content?.[0]?.text ?? "" };
      };
      return {
        doctor: called(6),
        discover: called(7),
        signing: called(8),
        read: answerFields(read ?? {}),
        tag: read?.content?.[0]?.text ?? "",
        events,
        listed: (answer.find((m) => m.id === 4)?.result?.tools ?? []).map((t) => t.name),
        verify: { error: verify?.isError === true, text: verify?.content?.[0]?.text ?? "" },
      };
    };
    const plain = await ask([]);
    expect(plain.read?.filtered).toBe(0);
    expect(plain.tag).toContain('filtered="0"');
    expect(plain.events?.length).toBeGreaterThan(0);
    expect(plain.events?.every((e) => typeof e.seq === "number")).toBe(true);
    const shaped = await ask(["--noninterference"]);
    expect(shaped.read).not.toHaveProperty("filtered");
    expect(shaped.tag).toContain("<engram:memory");
    expect(shaped.tag).not.toContain("filtered=");
    expect(shaped.events?.length).toBeGreaterThan(0);
    expect(shaped.events?.some((e) => "seq" in e)).toBe(false);
    // Every tool the session lists under the option is classed (card GV31's
    // second fix pass), and one that reads the whole log is refused, with a
    // next line, where it answers without the option.
    expect(shaped.listed.length).toBeGreaterThan(80);
    expect(shaped.listed.filter((name) => toolDisclosure(name) === undefined)).toEqual([]);
    expect(plain.verify.error).toBe(false);
    expect(shaped.verify.error).toBe(true);
    expect(shaped.verify.text).toContain("refused under engram mcp --noninterference");
    expect(shaped.verify.text).toContain("next: the operator runs engram log verify");
    // Stripped: doctor answers the declared list and its limits alone under the option.
    expect(plain.doctor.error, plain.doctor.text).toBe(false);
    expect(shaped.doctor.error, shaped.doctor.text).toBe(false);
    expect(shaped.doctor.text).toContain("noninterference");
    expect(shaped.doctor.text).not.toEqual(plain.doctor.text);
    // A listed limit: discover answers in both, from the machine, never the log.
    expect(plain.discover.error, plain.discover.text).toBe(false);
    expect(shaped.discover.error, shaped.discover.text).toBe(false);
    // The caller's own data: a new key pair, answered in both, never its private key.
    for (const s of [plain.signing, shaped.signing]) {
      expect(s.error, s.text).toBe(false);
      expect(s.text).not.toContain("PRIVATE KEY");
    }
    const served = await cli(
      ["mcp", "--as", "person:dana", "--noninterference", "--server", "http://127.0.0.1:1"],
      {
        env: {},
      },
    );
    expect(served.code).toBe(2);
    expect(served.err).toContain("give it to engram serve");
    const c7 = await cli(["mcp", "--as", "person:dana", "--noninterference", "--tools", "c7"], {
      env: {},
    });
    expect(c7.code).toBe(2);
    expect(c7.err).toContain("registered condition");
  });

  it("refuses a host that is not loopback, exit 2", async () => {
    const r = await cli(["serve", "--insecure-loopback", "--host", "0.0.0.0", "--db", ":memory:"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("not a loopback address");
  });
});

describe("read through the client keeps its Gate A output", () => {
  it("prints the adoption and retention lines from the server's sync", async () => {
    const db = join(await tempDir(), "engram.db");
    const r = await cli(readArgs(db));
    expect(r.out).toContain("imported 4 of 4 memories: 4 allowed, 0 denied, 0 already in the log");
    expect(r.out).toContain("retention: 0 expired, 0 evicted");
  });
});

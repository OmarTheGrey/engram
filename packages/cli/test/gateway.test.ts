// `engram gateway` (card GV36): the command as typed, on a loopback socket
// over a log of its own, in front of a scripted upstream: an OpenAI-shaped
// client asks through it with an API key, a client that hangs up ends the
// upstream's call, the upstream's key is in nothing it prints, and every flag
// it will not take is usage before anything is opened. Then doctor's check of
// the upstream, and the MCP tool that asks one question through a running
// gateway as the session's actor and never says what the model did.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createKey } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  chunkOf,
  event,
  fakeUpstream,
  type Script,
  startStream,
} from "../../gateway/test/fake-upstream.ts";
import { runTool, type ToolContext } from "../src/tools/context.ts";
import { GATEWAY_PROBE } from "../src/tools/gateway.ts";
import { uuidv7 } from "../src/uuid.ts";
import { cli, logEvents, NOW, tempDir } from "./helpers.ts";

const KEY = "sk-upstream-77aa10c2";
const EXPIRES = "2027-01-01T00:00:00.000Z";
const NOTE = "The release freeze starts on Monday nonce-gw-31.";
const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};
const EVE = { ...DANA, id: "person:eve", memberships: ["person:eve"] };

const running: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const stop of running.splice(0)) await stop();
});

/** A log holding dana's note, and a key file with her key and eve's. */
async function workspace() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const w = await cli([
    ...["write", "--owner", "dana", "--root", join(dir, "mem"), "--db", db],
    ...["--content", NOTE],
  ]);
  expect(w.code, w.err).toBe(0);
  const keys = join(dir, "keys.json");
  const dana = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW }).key;
  const eve = createKey(keys, { actor: EVE, expires: EXPIRES, now: NOW }).key;
  return { dir, db, keys, dana, eve };
}

/** Runs `engram gateway` with `args` until the test ends or `stop` is called; its URL once it listens. */
async function start(args: string[], env: Record<string, string> = {}) {
  const stopping = new AbortController();
  let out = "";
  let err = "";
  const { run } = await import("../src/run.ts");
  const dir = await tempDir();
  // A deadline no busy machine misses, unless the test names its own.
  const deadline = args.includes("--deadline-ms") ? [] : ["--deadline-ms", "60000"];
  const ended = run(["gateway", "--port", "0", ...deadline, ...args], {
    out: (s) => {
      out += s;
    },
    err: (s) => {
      err += s;
    },
    cwd: dir,
    home: dir,
    now: () => NOW,
    newId: () => uuidv7(),
    env: { ENGRAM_GATEWAY_UPSTREAM_KEY: KEY, ENGRAM_OFFLINE: "1", ...env },
    nodeVersion: process.versions.node,
    repo: undefined,
    stop: stopping.signal,
  });
  const stop = () => {
    stopping.abort();
    return ended;
  };
  running.push(stop);
  let code: number | undefined;
  void ended.then((c) => {
    code = c;
  });
  while (!out.includes("listening on") && code === undefined)
    await new Promise((d) => setTimeout(d, 10));
  const url = /listening on (\S+)/.exec(out)?.[1];
  if (url === undefined) throw new Error(`the gateway did not start: ${err}`);
  return { url, stop, said: () => `${out}${err}` };
}

const ask = (
  url: string,
  key: string,
  over: Record<string, unknown> = {},
  init: RequestInit = {},
) =>
  fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "local-model",
      messages: [{ role: "user", content: "When does the release freeze start?" }],
      ...over,
    }),
    ...init,
  });

describe("engram gateway", () => {
  it("guards a client's question as its key's actor, streams the reply and stops cleanly, its upstream's key printed nowhere", async () => {
    const ws = await workspace();
    const up = await fakeUpstream({ say: ["On ", "Monday."] });
    const g = await start(["--upstream", up.url, "--keys", ws.keys, "--db", ws.db]);
    const r = await ask(g.url, ws.dana, { stream: true });
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).toContain('"engram":{"format":"engram.gateway/1","mode":"annotate"');
    expect(text.trimEnd().endsWith("data: [DONE]")).toBe(true);
    expect(up.seen[0]?.path).toBe("/v1/chat/completions");
    expect(up.seen[0]?.body).toContain("nonce-gw-31");
    expect(up.seen[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
    // Eve's key asks as eve, who may read none of it.
    expect((await ask(g.url, ws.eve)).headers.get("x-engram-released")).toBe("");
    expect(up.seen[1]?.body).not.toContain("nonce-gw-31");
    expect((await ask(g.url, "engram_nobody")).status).toBe(401);
    expect((await fetch(`${g.url}/health`)).status).toBe(200);
    expect((await fetch(`${g.url}/v1/models`)).status).toBe(401);
    expect(await g.stop()).toBe(0);
    const said = g.said();
    expect(said).toContain(`an OpenAI client's base URL is ${g.url}/v1`);
    expect(said).toContain("engram gateway: stopped");
    for (const secret of [KEY, ws.dana, ws.eve, "nonce-gw-31"]) expect(said).not.toContain(secret);
    // One read event per guard, each committed: dana's and eve's.
    expect(
      logEvents(ws.db)
        .filter((e) => e.op === "read")
        .map((e) => e.actor),
    ).toEqual([DANA.id, EVE.id]);
  });

  it("paces each asker, says what it refused, and records the policy and the memberships it ran under (cards GV22 and GV32b)", async () => {
    const ws = await workspace();
    const up = await fakeUpstream({ say: ["Hi."] });
    const g = await start([
      ...["--upstream", up.url, "--keys", ws.keys, "--db", ws.db, "--policy", "strict"],
      ...["--guard-admission", "4/2,0.001/1,60000"],
    ]);
    expect((await ask(g.url, ws.dana)).status).toBe(200);
    const refused = await ask(g.url, ws.dana);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toMatch(/^[1-9]\d*$/);
    expect((await ask(g.url, ws.eve)).status).toBe(200);
    expect(up.seen).toHaveLength(2);
    expect(await g.stop()).toBe(0);
    const said = g.said();
    expect(said).toContain("guard admission 4 held (2 an actor)");
    expect(said).toContain("engram gateway: refused since it started: 0 guards as an overload, 1");
    expect(said).toMatch(/recorded a policy change at seq \d+/);
    // The first read of the key file is what later ones are compared with.
    expect(said).not.toContain("membership change");
    const events = logEvents(ws.db) as (ReturnType<typeof logEvents>[number] & {
      policy_sha256?: string | null;
    })[];
    const guards = events.filter((e) => e.op === "read");
    expect(guards).toHaveLength(2);
    for (const e of guards) expect(e.policy_sha256).toMatch(/^(sha256:)?[0-9a-f]{64}$/);
    // Memberships changed while the gateway is down are recorded when it starts again.
    const file = JSON.parse(readFileSync(ws.keys, "utf8"));
    for (const k of file.keys) if (k.actor.id === EVE.id) k.actor.memberships.push("team:platform");
    writeFileSync(ws.keys, JSON.stringify(file));
    const again = await start([
      ...["--upstream", up.url, "--keys", ws.keys, "--db", ws.db, "--policy", "strict"],
    ]);
    expect(await again.stop()).toBe(0);
    expect(again.said()).toContain("recorded 1 membership change (");
    expect(again.said()).not.toContain("recorded a policy change");
  });

  it("refuses admission limits it cannot read, and a proxy with no keys to count", async () => {
    const base = ["gateway", "--upstream", "http://127.0.0.1:9", "--insecure-loopback"];
    const limits = await cli([...base, "--owner", "dana", "--guard-admission", "lots"]);
    expect(limits.code).toBe(2);
    expect(limits.err).toContain("--guard-admission lots");
    const proxy = await cli([...base, "--owner", "dana", "--trusted-proxy", "127.0.0.1"]);
    expect(proxy.code).toBe(2);
    expect(proxy.err).toContain("--trusted-proxy");
  });

  it("holds the log's writer lease: a second gateway and an engram serve on the log are refused with its name, and one opens after it stops (card GV21)", async () => {
    const ws = await workspace();
    const up = await fakeUpstream({ say: ["Hi."] });
    const args = ["--upstream", up.url, "--keys", ws.keys, "--db", ws.db];
    const g = await start(args);
    expect(g.said()).toContain("engram gateway: holds the log's writer lease, epoch 1");
    const holder = new RegExp(
      `another server holds this log's writer lease: engram gateway pid ${process.pid}, epoch 1`,
    );
    await expect(start(args)).rejects.toThrow(holder);
    const serve = await cli(["serve", "--insecure-loopback", "--port", "0", "--db", ws.db]);
    expect(serve.code).not.toBe(0);
    expect(serve.err).toMatch(holder);
    // It answers all the while, and lets the lease go when it stops.
    expect((await ask(g.url, ws.dana)).status).toBe(200);
    expect(await g.stop()).toBe(0);
    const next = await start(args);
    expect(next.said()).toContain("engram gateway: holds the log's writer lease, epoch 2");
    expect(await next.stop()).toBe(0);
  });

  it("ends the upstream's call when the client hangs up", async () => {
    const ws = await workspace();
    const up = await fakeUpstream({
      answer: (res) => {
        startStream(res);
        res.write(event(chunkOf({ content: "one " })));
      },
    });
    const g = await start(["--upstream", up.url, "--keys", ws.keys, "--db", ws.db]);
    const leave = new AbortController();
    const r = await ask(g.url, ws.dana, { stream: true }, { signal: leave.signal });
    await (r.body as ReadableStream<Uint8Array>).getReader().read();
    leave.abort();
    await up.seen[0]?.aborted;
    expect(g.said()).not.toContain("internal error");
  });

  it("under the waiver asks as the one asker named, and strict withholds what cites no memory", async () => {
    const ws = await workspace();
    const up = await fakeUpstream({ say: ["It is a secret."] });
    const g = await start([
      ...["--upstream", `${up.url}/v1`, "--mode", "strict", "--insecure-loopback"],
      ...["--owner", "dana", "--db", ws.db],
    ]);
    const r = await ask(g.url, "sk-any");
    expect(r.headers.get("x-engram-asker")).toBe(DANA.id);
    const body = await r.text();
    expect(body).not.toContain("secret");
    expect(body).toContain("The answer was withheld: part of it cites nothing");
    expect(g.said()).toContain("every request asks as person:dana");
  });

  it("refuses what it cannot run on, as usage, with no log made and no secret repeated", async () => {
    const dir = await tempDir();
    const db = join(dir, "none.db");
    const waiver = ["--insecure-loopback", "--owner", "dana"];
    const local = ["--upstream", "http://127.0.0.1:9"];
    for (const [args, said] of [
      [waiver, "name the upstream"],
      [[...waiver, "--upstream", "nowhere"], "not a URL"],
      [[...waiver, "--upstream", "http://10.0.0.5:8000"], "must be https"],
      [[...waiver, "--upstream", "https://me:hunter2@example.com"], "carries a credential"],
      [[...waiver, "--upstream", "https://example.com/v1"], "ENGRAM_OFFLINE=1"],
      [local, "needs authentication"],
      [[...local, "--insecure-loopback"], "--as"],
      [[...local, ...waiver, "--mode", "loose"], "--mode loose"],
      [[...local, ...waiver, "--deadline-ms", "60001"], "--deadline-ms"],
      [[...local, ...waiver, "--k", "0"], "--k 0"],
      [[...local, ...waiver, "--host", "0.0.0.0"], "loopback"],
    ] as const) {
      const r = await cli(["gateway", "--db", db, ...args], { env: { ENGRAM_OFFLINE: "1" } });
      expect(r.code, args.join(" ")).toBe(2);
      expect(r.err, args.join(" ")).toContain(said);
      expect(r.err).not.toContain("hunter2");
    }
    const bad = await cli(["gateway", "--db", db, ...local, ...waiver], {
      env: { ENGRAM_GATEWAY_UPSTREAM_KEY: "sk-two\nlines" },
    });
    expect(bad.code).toBe(2);
    expect(bad.err).not.toContain("sk-two");
    expect(existsSync(db)).toBe(false);
  });
});

describe("doctor's check of the gateway's upstream", () => {
  const line = async (args: string[], env: Record<string, string> = {}) => {
    const probes = Object.fromEntries(
      (["adapter mem0", "adapter letta", "adapter mcp-mem"] as const).map((n) => [
        n,
        async () => ["ok", "a fixture probe"] as ["ok", string],
      ]),
    );
    const r = await cli(["doctor", "--json", ...args], { env, doctorProbes: probes });
    const { checks } = JSON.parse(r.out) as {
      checks: { name: string; status: string; detail: string }[];
    };
    return checks.find((c) => c.name === "gateway");
  };

  it("says whether anything answers, sending no key, and only when one is configured", async () => {
    expect(await line([])).toMatchObject({ status: "skip" });
    const up = await fakeUpstream({ say: [] });
    const ok = await line(["--upstream", up.url], { ENGRAM_GATEWAY_UPSTREAM_KEY: KEY });
    expect(ok).toMatchObject({ status: "ok" });
    expect(ok?.detail).toContain("ENGRAM_GATEWAY_UPSTREAM_KEY set");
    expect(up.probes).toHaveLength(1);
    expect(JSON.stringify(up.probes)).not.toContain(KEY);
    expect(ok?.detail).not.toContain(KEY);
    await up.close();
    expect(await line([], { ENGRAM_GATEWAY_UPSTREAM: up.url })).toMatchObject({ status: "warn" });
    expect(
      await line(["--upstream", "https://example.com"], { ENGRAM_OFFLINE: "1" }),
    ).toMatchObject({ status: "skip" });
    expect(await line(["--upstream", "ftp://example.com"])).toMatchObject({ status: "fail" });
  });
});

describe("engram_gateway_probe", () => {
  /** The tool's context for a session of `actor` whose environment is `env`. */
  const context = (actor: typeof DANA, env: Record<string, string | undefined>) =>
    ({
      io: { env, cwd: "", home: "", now: () => NOW },
      launch: {},
      content: { ...actor, source: "model" },
      allowPaths: [],
    }) as unknown as ToolContext;
  const args = { question: "When does the release freeze start?", model: "local-model" };

  async function gateway(script: Script, more: string[] = []) {
    const ws = await workspace();
    const up = await fakeUpstream(script);
    const g = await start([...["--upstream", up.url, "--keys", ws.keys, "--db", ws.db], ...more]);
    return { ...ws, up, g };
  }

  it("answers the mode, the guard, the released ids and the times, never what the model or the memory said", async () => {
    const { g, dana, up } = await gateway({ say: ["The model's own words."] });
    const env = { ENGRAM_TOKEN: dana, ENGRAM_GATEWAY_URL: g.url };
    const r = await runTool(GATEWAY_PROBE, args, context(DANA, env));
    expect(r.ok, r.text).toBe(true);
    expect(r.structured).toMatchObject({
      verdict: "guarded",
      mode: "annotate",
      asker: DANA.id,
      guard: { state: "complete" },
      complete: true,
      timings: { headers_ms: expect.any(Number), first_token_ms: expect.any(Number) },
    });
    expect(r.structured.released).toHaveLength(1);
    const all = JSON.stringify(r);
    for (const s of ["own words", "nonce-gw-31", dana, KEY]) expect(all).not.toContain(s);
    expect(up.seen).toHaveLength(1);
    const strict = await runTool(GATEWAY_PROBE, { ...args, mode: "strict" }, context(DANA, env));
    expect(strict.structured).toMatchObject({ mode: "strict", withheld: "uncited" });
  });

  it("answers nothing of a question the gateway guarded as someone else", async () => {
    const { g, dana } = await gateway({ say: ["Hello."] });
    const env = { ENGRAM_TOKEN: dana, ENGRAM_GATEWAY_URL: `${g.url}/v1` };
    const r = await runTool(GATEWAY_PROBE, args, context(EVE, env));
    expect(r.ok).toBe(false);
    expect(r.text).toContain("someone other than person:eve");
    expect(r.structured).not.toHaveProperty("released");
    expect(JSON.stringify(r)).not.toContain("person:dana");
  });

  it("sends the session's credential only to the gateway the operator named, or its own port here, and takes no URL from an agent", async () => {
    const sent: string[] = [];
    const env = { ENGRAM_TOKEN: "engram_secret", ENGRAM_GATEWAY_URL: "https://gateway.example/v1" };
    const ctx = context(DANA, env);
    ctx.io.fetch = async (request) => {
      sent.push(request.url);
      return new Response(null, { status: 503 });
    };
    for (const url of ["https://evil.example", "http://127.0.0.1:9999"]) {
      const r = await runTool(GATEWAY_PROBE, { ...args, url }, ctx);
      expect(r.ok, url).toBe(false);
      expect(r.text, url).toContain("unknown argument url");
    }
    expect(sent).toEqual([]);
    expect((await runTool(GATEWAY_PROBE, args, ctx)).ok).toBe(false);
    ctx.io.env = { ENGRAM_TOKEN: "engram_secret" };
    expect((await runTool(GATEWAY_PROBE, args, ctx)).ok).toBe(false);
    expect(sent).toEqual([
      "https://gateway.example/v1/chat/completions",
      "http://127.0.0.1:7315/v1/chat/completions",
    ]);
    ctx.io.env = { ENGRAM_TOKEN: "engram_secret", ENGRAM_GATEWAY_URL: "file:///x" };
    expect((await runTool(GATEWAY_PROBE, args, ctx)).text).toContain("ENGRAM_GATEWAY_URL");
    expect(sent).toHaveLength(2);
  });

  it("shows the credential nowhere, whatever answers says it back in", async () => {
    const token = "engram_0123456789ab_c2VjcmV0";
    const ctx = context(DANA, { ENGRAM_TOKEN: token });
    const meta = {
      format: "engram.gateway/1",
      mode: `strict ${token}`,
      label: `for ${token}`,
      guard: { state: token, read_id: token, cut: { rule: token, stage: "x" } },
      released: [{ item_id: `a${token}` }],
      citations: [{ item_id: token, verified: true }],
      complete: true,
    };
    const answers = [
      () => Response.json({ error: { message: `you sent Bearer ${token}` } }, { status: 401 }),
      () =>
        new Response(`data: ${JSON.stringify({ engram: meta })}\n\n`, {
          headers: { "x-engram-asker": DANA.id },
        }),
      () => new Response("x", { headers: { "x-engram-asker": token } }),
      () => {
        throw new Error(`connect failed for ${token}`);
      },
    ];
    for (const answer of answers) {
      ctx.io.fetch = async (request) => {
        expect(request.headers.get("authorization")).toBe(`Bearer ${token}`);
        return answer();
      };
      const r = await runTool(GATEWAY_PROBE, args, ctx);
      expect(JSON.stringify(r)).not.toContain(token);
    }
  });

  it("says so when nothing answers, or what answers is no gateway", async () => {
    const up = await fakeUpstream({ say: ["hi"] });
    const env = { ENGRAM_GATEWAY_URL: up.url };
    const plain = await runTool(GATEWAY_PROBE, args, context(DANA, env));
    expect(plain.text).toContain("is not an Engram gateway");
    await up.close();
    const gone = await runTool(GATEWAY_PROBE, args, context(DANA, env));
    expect(gone.text).toContain("no gateway answered");
    expect(gone.next).toContain("check that engram gateway runs");
  });
});

// Card GV59a: every example of the inventory is one that is answered. Each
// command, hook call, route, MCP request and call in process runs in this
// process on a prepared world (./world.ts), as its entry says to run it, and
// must give a right answer: the exit code, the status, no deny where a
// decision is made. One that uses something up is asked once; any other is
// asked twice, so that a harness may sample it on one world. Not run here:
// the console's pages and controls and the terminal's start, which need a
// browser and a terminal (test/e2e), and the Makefile's targets. No timing.
import { PassThrough, Readable } from "node:stream";
import { uuidv7 } from "@engram/cli";
import { listenGateway } from "@engram/gateway";
import { createMcpServer, serveHttp } from "@engram/mcp";
import { listen } from "@engram/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakeUpstream } from "../../gateway/test/fake-upstream.ts";
import { opened, prepareCall } from "../src/calls.ts";
import type { Entry } from "../src/entry.ts";
import { build } from "../src/inventory.ts";
import { readSources } from "../src/sources.ts";
import { DANA, engram, fill, served, type World } from "../src/world.ts";
import { clock, command, mcp, removeWorlds, worlds } from "./world.ts";

const { entries } = build(await readSources());
const of = (surface: Entry["surface"], by: Entry["run"]["by"]) =>
  entries.filter((e) => e.surface === surface && e.run.by === by).map((e) => [e.id, e] as const);

const { on, start } = worlds();
beforeAll(start, 120_000);
afterAll(removeWorlds);

/** A gateway over a world in front of a scripted upstream: its address, and what ends both. */
async function gatewayOver(w: World) {
  const up = await fakeUpstream({ say: ["The freeze starts on Friday."] });
  const workspace = opened(w);
  const gateway = await listenGateway(workspace, {
    auth: { insecureLoopback: true },
    asker: DANA,
    mode: "annotate",
    upstream: { url: up.url },
    port: 0,
    deadline_ms: 10_000,
    admission: false,
    now: clock,
  });
  const close = async () => {
    await gateway.close();
    workspace.close();
  };
  return { url: gateway.url, close };
}

/** An entry that uses nothing up is asked twice, and must be answered twice: what `fresh` says is so. */
const times = (entry: Entry) => (entry.fresh ? [1] : [1, 2]);

describe("every command's example, through the CLI's own run", () => {
  it.each(of("cli", "process"))("%s", async (_id, entry) => {
    const w = await on(entry);
    let values = w.values;
    let stop = async () => {};
    if (JSON.stringify(entry.run).includes("$server")) {
      const s = served(w, clock);
      const server = await listen(s.workspace, {
        port: 0,
        now: clock,
        auth: { insecureLoopback: true },
      });
      values = { ...values, server: server.url };
      stop = async () => {
        await server.close();
        s.close();
      };
    }
    try {
      for (const time of times(entry)) {
        const r = await command(w, entry, values);
        expect(r.code, `time ${time}: ${r.err}\n${r.out.slice(0, 2000)}`).toBe(
          entry.run.by === "process" ? (entry.run.exit ?? 0) : 0,
        );
      }
    } finally {
      await stop();
    }
  });
});

describe("every hook call's example, by the process that decides", () => {
  it.each(of("hook", "process"))("%s", async (id, entry) => {
    const r = await command(await on(entry), entry);
    expect(r.code, r.err).toBe(0);
    // Only a blocked call, and the record of one, is answered with a deny.
    expect(/"permissionDecision":"deny"/.test(r.out), r.out).toBe(/blocked|record$/.test(id));
  });
});

describe("every route's example, through the served app", () => {
  it.each(
    of("http", "request").filter(([, e]) => e.run.by === "request" && e.run.server === "serve"),
  )("%s", async (_id, entry) => {
    if (entry.run.by !== "request") return;
    const w = await on(entry);
    const { app, close } = served(w, clock, entry.log);
    try {
      for (const time of times(entry)) {
        const { method, path, body, status } = fill(entry.run, w.values);
        const r = await app.fetch(
          new Request(`http://127.0.0.1:7313${path}`, {
            method,
            headers: { host: "127.0.0.1:7313", "content-type": "application/json" },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
        );
        const text = await r.text();
        // The console's files are there once make ui built them, and its metadata with credentials only.
        const only = entry.name.startsWith("serve ") && entry.name !== "serve notFound";
        const said = `time ${time}: ${text.slice(0, 1000)}`;
        expect(only ? [200, 404, 503] : [status ?? 200], said).toContain(r.status);
        if (r.status === 200 && !only && !entry.refused) {
          const answer = JSON.parse(text) as { decision?: string; event?: { decision?: string } };
          expect(answer.decision ?? "allow", said).not.toBe("deny");
          expect(answer.event?.decision ?? "allow", said).not.toBe("deny");
        }
      }
    } finally {
      close();
    }
  });
});

describe("every MCP request's example, through a client", () => {
  it.each(of("mcp", "mcp"))("%s", async (_id, entry) => {
    if (entry.run.by !== "mcp") return;
    const w = await on(entry);
    // A gateway answers this one, and an agent's own voice is learned in the session first.
    const gateway = entry.name.endsWith("_gateway_probe") ? await gatewayOver(w) : undefined;
    const env = gateway === undefined ? w.env : { ...w.env, ENGRAM_GATEWAY_URL: gateway.url };
    const flags = entry.run.flags ?? [];
    const session = await mcp({ ...w, env }, entry.run.profile, flags, entry.log);
    try {
      if (entry.name === "agent/twin_voice_confirm") {
        const learn = entries.find((e) => e.name === "agent/twin_voice_learn") as Entry;
        await session.ask(learn);
      }
      for (const time of times(entry)) {
        const r = await session.ask(entry);
        const said = `time ${time}: ${r.text}`;
        expect(r.refused, said).toBe(entry.refused);
        const { decision, event } = (r.answer ?? {}) as {
          decision?: string;
          event?: { decision?: string };
        };
        if (!entry.refused) expect([decision, event?.decision], said).not.toContain("deny");
      }
    } finally {
      await session.close();
      await gateway?.close();
    }
  });
});

describe("what the gateway's and the MCP server's own apps answer", () => {
  const other = of("http", "request").filter(
    ([, e]) => e.run.by === "request" && e.run.server !== "serve",
  );
  it.each(other)("%s", async (_id, entry) => {
    if (entry.run.by !== "request") return;
    const { server, method, path, headers, body, status } = entry.run;
    const w = await on(entry);
    const init = {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    };
    if (server === "gateway") {
      const gateway = await gatewayOver(w);
      const r = await fetch(`${gateway.url}${path}`, init);
      expect(r.status, await r.text()).toBe(status ?? 200);
      await gateway.close();
      return;
    }
    const app = served(w, clock);
    const makeServer = () =>
      createMcpServer({ client: app.client, actor: DANA, now: clock, newId: () => uuidv7() });
    const http = await serveHttp(makeServer, {
      port: 0,
      auth: { insecureLoopback: true },
      asserted: "person:dana",
    });
    const r = await fetch(http.url, init);
    expect(r.status).toBe(status ?? 200);
    await r.body?.cancel();
    await http.close();
    app.close();
  });
});

describe("each server starts as its entry says, and stops when it is told to", () => {
  // The terminal interface needs a terminal: test/e2e/tui.e2e.test.ts starts it in one.
  const servers = of("process", "lifecycle").filter(([id]) => !id.includes("/tui#"));
  it.each(servers)("%s", async (_id, entry) => {
    if (entry.run.by !== "lifecycle") return;
    const w = await on(entry);
    const stop = new AbortController();
    const said: string[] = [];
    const listen = (text: string) => {
      said.push(text);
      if (/listening on|streamable HTTP on/.test(text)) stop.abort();
    };
    const argv = fill(entry.run.argv, w.values);
    const code = await engram(w, argv, {
      ...{ out: listen, err: listen, stop: stop.signal },
      // Over stdio the client is gone at once: its input ends.
      ...{ stdin: Readable.from([]), stdout: new PassThrough() },
    });
    expect(code.code, said.join("")).toBe(0);
    if (!argv.includes("mcp") || argv.includes("--http"))
      expect(stop.signal.aborted, said.join("")).toBe(true);
  });
});

describe("every call in process: the Plane, the kit, the AI SDK adapter, pi, the stores and the tasks", () => {
  const called = entries.filter((e) => e.run.by === "call").map((e) => [e.id, e] as const);
  it.each(called)("%s", async (_id, entry) => {
    const w = await on(entry);
    const { call, close } = await prepareCall(entry, w);
    try {
      for (const time of times(entry)) {
        if (entry.id === "plane/distill") {
          await expect(call()).rejects.toThrow(/not implemented/);
          continue;
        }
        const answer = await call();
        // A command of pi's, a delete, a flush and a watch with nothing new answer nothing.
        if (["plane", "kit", "ai-sdk"].includes(entry.surface)) expect(answer).toBeDefined();
        const { decision, event, block, isError } = (answer ?? {}) as {
          decision?: string;
          event?: { decision?: string };
          block?: boolean;
          isError?: boolean;
        };
        const said = `time ${time}: ${JSON.stringify(answer)?.slice(0, 1000)}`;
        const denied = [decision, event?.decision].includes("deny");
        expect(denied || block === true || isError === true, said).toBe(entry.refused);
        if (entry.name.endsWith("/deleteIf")) expect(answer).toBe("deleted");
        if (entry.name.endsWith("/list")) expect((answer as unknown[]).length).toBeGreaterThan(0);
      }
    } finally {
      await close();
    }
  });
});

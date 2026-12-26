// The asker is the credential as its file stands at each request (card GV36;
// the question card GV34's review asked of engram mcp --http): over one kept
// connection, an operator who narrows or breaks a key or a subject between
// two requests is obeyed at the second. Nothing of the first request's actor
// is kept, and an audience is resolved from the same files.
import { readFileSync, writeFileSync } from "node:fs";
import { Agent, request } from "node:http";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, type MemoryItem, migrate, openSqlite } from "@engram/core";
import { attestingDb, workspaceOf } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { AGENT, credentials, DANA, EVE, tempDir } from "../../server/test/auth-helpers.ts";
import { id, itemFor, NOW } from "../../server/test/helpers.ts";
import { listenGateway } from "../src/main.ts";
import { fakeUpstream } from "./fake-upstream.ts";
import { OWN_ID, TEAM_ID } from "./helpers.ts";

const open: { close(): unknown }[] = [];
afterEach(async () => {
  for (const o of open.splice(0)) await o.close();
});

async function served() {
  const dir = await tempDir();
  const { creds, keys, iss } = await credentials(dir);
  const raw = openSqlite(":memory:");
  migrate(raw);
  let n = 0;
  const workspace = workspaceOf({
    db: attestingDb(raw),
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => performance.now(),
    retrieval: { pipeline: "index" },
  });
  for (const item of [
    itemFor(1, { scope: "team:platform", content: "the release freeze starts monday" }),
    itemFor(2, { content: "dana's own release freeze notes" }),
  ]) {
    const { event } = await workspace.plane.write(DANA, item as unknown as MemoryItem, NOW);
    if (event.decision !== "allow") throw new Error(`seed: ${event.reason}`);
  }
  const up = await fakeUpstream({ say: ["Hello."] });
  const g = await listenGateway(workspace, {
    auth: { credentials: creds },
    mode: "annotate",
    upstream: { url: up.url },
    port: 0,
    deadline_ms: 60_000,
    admission: false,
    now: () => NOW,
  });
  // One socket, kept: every request of a test goes over the same connection.
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  open.push(g, { close: () => agent.destroy() });
  const sockets = new Set<unknown>();
  const ask = (token: string, audience?: string) =>
    new Promise<{ status: number; released: string[]; text: string }>((done, fail) => {
      const r = request(
        `${g.url}/v1/chat/completions`,
        {
          method: "POST",
          agent,
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
            ...(audience === undefined ? {} : { "x-engram-audience": audience }),
          },
        },
        (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (d: string) => {
            text += d;
          });
          res.on("end", () => {
            const ids = String(res.headers["x-engram-released"] ?? "").split(",");
            done({ status: res.statusCode ?? 0, released: ids.filter(Boolean).sort(), text });
          });
        },
      );
      r.on("socket", (s) => sockets.add(s));
      r.on("error", fail);
      r.end(
        JSON.stringify({ model: "m", messages: [{ role: "user", content: "the release freeze" }] }),
      );
    });
  const token = await iss.token("sub-dana", g.resource as string);
  return { dir, keys, ask, up, sockets, token };
}

/** Rewrites a credential file with `who`'s memberships replaced. */
function narrow(path: string, who: string, memberships: string[]) {
  const file = JSON.parse(readFileSync(path, "utf8")) as {
    keys?: { actor: { id: string } }[];
    subjects?: { actor: { id: string } }[];
  };
  for (const e of [...(file.keys ?? []), ...(file.subjects ?? [])])
    if (e.actor.id === who) e.actor = { ...e.actor, memberships } as typeof e.actor;
  writeFileSync(path, JSON.stringify(file));
}

describe("a credential changed between two requests on one connection", () => {
  it.each(["key", "subject"] as const)(
    "a %s that is narrowed reads by its new memberships at the next request",
    async (kind) => {
      const s = await served();
      const path = kind === "key" ? s.keys.path : join(s.dir, "subjects.json");
      const token = kind === "key" ? s.keys.dana : s.token;
      expect((await s.ask(token)).released).toEqual([TEAM_ID, OWN_ID]);
      narrow(path, DANA.id, [DANA.id]);
      expect(await s.ask(token)).toMatchObject({ status: 200, released: [OWN_ID] });
      expect(s.up.seen[1]?.body).not.toContain("starts monday");
      expect(s.sockets.size).toBe(1);
    },
  );

  it("a subjects file that no longer loads refuses its tokens and every audience, never widening one", async () => {
    const s = await served();
    const both = `${AGENT.id},${EVE.id}`;
    // Eve reads nothing of the team's, so with her nothing is released.
    expect(await s.ask(s.keys.dana, both)).toMatchObject({ status: 200, released: [] });
    expect((await s.ask(s.keys.dana, AGENT.id)).released).toEqual([TEAM_ID]);
    writeFileSync(join(s.dir, "subjects.json"), "{ not json");
    const calls = s.up.seen.length;
    expect((await s.ask(s.token)).status).toBeGreaterThanOrEqual(401);
    // A key alone holds the agent, but what the broken file would say of it is unknown.
    for (const who of [both, AGENT.id]) {
      const r = await s.ask(s.keys.dana, who);
      expect(r.status, `${who}: ${r.text}`).toBeGreaterThanOrEqual(400);
      expect(r.released).toEqual([]);
    }
    expect(s.up.seen).toHaveLength(calls);
    expect(s.sockets.size).toBe(1);
  });
});

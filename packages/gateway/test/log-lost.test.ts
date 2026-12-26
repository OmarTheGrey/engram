// A log the gateway can no longer answer for (card GV36 over card GV21): its
// writer lease another server's, or its database's connection lost. The
// question is refused with the server's own code, 503, no memory released and
// the model never called, so an operator can tell a gateway that must be
// stopped from one that must be asked again; and GET /health is never ok of a
// log this process will not serve again.
import { join } from "node:path";
import { GUARD_CONNECTION_LOST_ID, openSqlite } from "@engram/core";
import { type LocalWorkspace, openWorkspace } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { credentials, DANA, tempDir } from "../../server/test/auth-helpers.ts";
import { BASE, id, NOW, PORT } from "../../server/test/helpers.ts";
import { createGateway } from "../src/app.ts";
import { askGuard } from "../src/guard.ts";
import type { Mode } from "../src/route.ts";
import { createUpstream } from "../src/upstream.ts";
import { fakeUpstream } from "./fake-upstream.ts";

const open: { close(): unknown }[] = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

/** A gateway over a leased log of its own, as `engram gateway` opens one. */
async function leased(mode: Mode) {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const { creds, keys } = await credentials(dir);
  let n = 0;
  const workspace: LocalWorkspace = openWorkspace({
    db,
    cwd: dir,
    home: dir,
    env: {},
    policy: "medium",
    newId: () => id(++n),
    retrieval: "index",
    lease: { holder: "engram gateway pid 101", at: () => NOW },
  });
  open.push(workspace);
  workspace.open();
  const up = await fakeUpstream({ say: ["Hello."] });
  const errors: unknown[] = [];
  const gateway = createGateway(workspace, {
    mode,
    port: PORT,
    now: () => NOW,
    deadline_ms: 60_000,
    admission: false,
    auth: { mode: "credentials", credentials: creds, resource: BASE },
    upstream: createUpstream({ url: up.url }),
    onError: (e) => errors.push(e),
  });
  const ask = (stream: boolean) =>
    gateway.fetch(
      new Request(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${keys.dana}` },
        body: JSON.stringify({
          model: "m",
          stream,
          messages: [{ role: "user", content: "when is the release freeze" }],
        }),
      }),
    );
  const health = async () => {
    const r = await gateway.fetch(new Request(`${BASE}/health`));
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return { db, workspace, up, errors, ask, health };
}

describe("a gateway whose log another server took", () => {
  it.each(["annotate", "strict"] as const)(
    "%s: answers 503 lease_lost, whole and streamed, calls no model, and says so at /health",
    async (mode) => {
      const g = await leased(mode);
      expect(await g.health()).toEqual({
        status: 200,
        body: { status: "ok", service: "engram-gateway", mode },
      });
      // Another server's taking of the lease, as the row shows it.
      const other = openSqlite(g.db);
      open.push(other);
      other.prepare("UPDATE writer_lease SET epoch = epoch + 1").run();
      for (const stream of [false, true]) {
        const r = await g.ask(stream);
        expect(r.status).toBe(503);
        expect(await r.json()).toMatchObject({
          error: {
            type: "server_error",
            code: "lease_lost",
            message: expect.stringMatching(/another server.*the model was not called/),
          },
        });
        expect(r.headers.get("x-engram-released")).toBeNull();
      }
      expect(g.up.seen).toEqual([]);
      expect(await g.health()).toMatchObject({
        status: 503,
        body: {
          error: { code: "lease_lost", message: expect.stringMatching(/another server took/) },
        },
      });
    },
  );

  it("says log_unavailable at /health once its log's handle has closed for good", async () => {
    const g = await leased("annotate");
    g.workspace.ended = () => "log_unavailable";
    expect(await g.health()).toMatchObject({
      status: 503,
      body: {
        error: { code: "log_unavailable", message: expect.stringMatching(/start it again/) },
      },
    });
  });
});

describe("a guard whose log could not answer", () => {
  const actor = { id: DANA.id, level: DANA.level, memberships: DANA.memberships };
  const asked = (body: unknown, status: number) =>
    askGuard(() => Response.json(body, { status }), BASE, actor, null, {
      question: "q",
      deadline_ms: 5,
    });

  it("keeps the server's code and words, and says what became of the question", async () => {
    for (const code of ["lease_lost", "log_unavailable"])
      await expect(
        asked({ error: { code, message: "the server's words" } }, 503),
      ).rejects.toMatchObject({
        status: 503,
        code,
        message: "the server's words; no memory was released and the model was not called",
      });
    // Any other failure keeps the gateway's own code, and quotes nothing.
    await expect(
      asked({ error: { code: "no_store", message: "secret words" } }, 503),
    ).rejects.toMatchObject({
      code: "guard_unavailable",
      message: expect.not.stringContaining("secret"),
    });
  });

  it("lost its connection: 503 log_unavailable, never told as a deadline", async () => {
    const lost = {
      items: [],
      explanations: [],
      filtered: 0,
      decision_id: null,
      policy_id: GUARD_CONNECTION_LOST_ID,
      complete: false,
      cut: { rule: GUARD_CONNECTION_LOST_ID, stage: "lock", fetched: 0, ranked: 0 },
      adoption: null,
      policy: "medium v1",
    };
    await expect(asked(lost, 200)).rejects.toMatchObject({
      status: 503,
      code: "log_unavailable",
      message: expect.stringMatching(/connection.*lost during the guard.*the model was not called/),
    });
  });
});

// Card GV22's limits as the gateway holds them (card GV36). The gateway checks
// each request's credential twice: at its own door, where the socket is, and
// again behind it, where the server's app is called in process with none. So
// what a wrong key costs must be counted at the door, once and against the
// client that sent it; and a caller who leaves while its guard waits for its
// turn must cost no model call and keep no place.
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import {
  Admission,
  attestingDb,
  KeyLimits,
  openKeyStore,
  verifyKeyHash,
  workspaceOf,
} from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { credentials, tempDir } from "../../server/test/auth-helpers.ts";
import { id, NOW } from "../../server/test/helpers.ts";
import { listenGateway } from "../src/main.ts";
import { fakeUpstream } from "./fake-upstream.ts";
import { testGateway } from "./helpers.ts";

const open: { close(): unknown }[] = [];
afterEach(async () => {
  for (const o of open.splice(0)) await o.close();
});

/** Admission whose turns wait until the test gives them. */
class HeldAdmission extends Admission {
  private give: () => void = () => {};
  private readonly given = new Promise<void>((done) => {
    this.give = done;
  });
  waiting = 0;
  giveTurns() {
    this.give();
  }
  override enter(actor: string) {
    const ticket = super.enter(actor);
    if (!ticket.ok) return ticket;
    return {
      ...ticket,
      turn: async () => {
        this.waiting++;
        await this.given;
        return ticket.turn();
      },
    };
  }
}

describe("a caller who leaves while its guard waits for its turn", () => {
  it.each(["annotate", "strict"] as const)(
    "%s: gives its place back at its turn, and the model is never called",
    async (mode) => {
      const admission = new HeldAdmission(
        { queue: 4, share: 1, rate: null, wait_ms: null },
        () => 0,
      );
      const g = await testGateway({ admission, mode });
      const leaving = new AbortController();
      const left = g.ask({ stream: true }, { signal: leaving.signal }).catch(() => undefined);
      while (admission.waiting === 0) await new Promise((d) => setTimeout(d, 1));
      expect(admission.counts().in_flight).toBe(1);
      const before = g.events();
      leaving.abort();
      admission.giveTurns();
      const response = await left;
      await response?.body?.cancel();
      expect(g.up.seen).toEqual([]);
      // Its guard still ran at its turn, as engram serve's does, and its read is on record.
      expect(g.events()).toBe(before + 1);
      expect(admission.counts().in_flight).toBe(0);
      expect(g.errors).toEqual([]);
      // Its share was one: the same asker is answered now.
      expect((await g.ask()).status).toBe(200);
      expect(g.up.seen).toHaveLength(1);
    },
  );
});

describe("wrong keys at the gateway", () => {
  it("count once, against the client that sent them, and a right key is hashed once though it is checked twice", async () => {
    const { creds, keys } = await credentials(await tempDir());
    const limits = new KeyLimits(
      {
        per_id: { max: 2, window_ms: 60_000 },
        per_address: { max: 2, window_ms: 60_000 },
        hashes: 2,
        waiting: 8,
      },
      () => 0,
    );
    let hashes = 0;
    const store = openKeyStore(keys.path, {
      limits,
      verifyHash: (plain, stored) => {
        hashes++;
        return verifyKeyHash(plain, stored);
      },
    });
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
    const up = await fakeUpstream({ say: ["Hello."] });
    const g = await listenGateway(workspace, {
      auth: { credentials: { ...creds, keys: store, trustedProxy: "127.0.0.1" } },
      mode: "annotate",
      upstream: { url: up.url },
      port: 0,
      deadline_ms: 60_000,
      admission: false,
      now: () => NOW,
    });
    open.push(g);
    const ask = (key: string, client: string) =>
      fetch(`${g.url}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          "x-forwarded-for": client,
        },
        body: JSON.stringify({ model: "m", messages: [{ role: "user", content: "the freeze" }] }),
      });
    /** Dana's key id with another secret. */
    const wrong = (end: string) => `${keys.dana.slice(0, -4)}${end}`;
    expect((await ask(wrong("AAAA"), "203.0.113.5")).status).toBe(401);
    expect((await ask(wrong("BBBB"), "203.0.113.5")).status).toBe(401);
    const third = await ask(wrong("CCCC"), "203.0.113.5");
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toMatch(/^[1-9]\d*$/);
    expect(await third.json()).toMatchObject({ error: { code: "too_many_requests" } });
    expect(hashes).toBe(2);
    expect(up.seen).toEqual([]);
    // Another client is kept out by none of it.
    expect((await ask(keys.dana, "203.0.113.9")).status).toBe(200);
    expect(hashes).toBe(3);
    // One name for the wrong keys' client: the call within counted nothing under no client.
    expect(limits.tracked()).toEqual({ ids: 1, clients: 1 });
    expect(up.seen).toHaveLength(1);
  });
});

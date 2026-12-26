// Card GV22 (ADR 0073 decisions 9 and 15; the plan's rules 3, 4 and 5):
// admission control on the served path. A guard past the queue's depth, past
// its actor's rate, or that waited past the wait bound before its plane call
// is refused at once with its reason: an empty context, no decision, nothing
// appended, counted by card GV23's statistics and recorded nowhere else. A
// wrong API key past the limit, per key id and per client address, is refused
// before scrypt runs, alike for a known id and an unknown one and however
// many arrive at once; tokens are not limited. Every
// proof is counted on an injected clock (admitted, refused, held, hashes
// run), never on the wall clock.
import { createFakeAdapter } from "@engram/adapters";
import {
  allEvents,
  GUARD_DEADLINE_ID,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
  loadPreset,
  migrate,
  openSqlite,
  type Plane,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { Admission, DEFAULT_ADMISSION, DEFAULT_KEY_LIMITS, KeyLimits } from "../src/admission.ts";
import { createApp } from "../src/app.ts";
import { openCredentials } from "../src/auth.ts";
import { GuardResponse, GuardStatsResponse } from "../src/contract.ts";
import { createKey, openKeyStore, verifyKeyHash } from "../src/keys.ts";
import { listen } from "../src/listen.ts";
import { type Workspace, workspaceOf } from "../src/workspace.ts";
import { DANA, EVE, ISSUER, issuer, tempDir } from "./auth-helpers.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

const URL_BASE = `http://127.0.0.1:${PORT}/api/v1`;

const dana = { ...DANA, memberships: ["person:dana"] };
const eve = { ...EVE };

/** A workspace with one item dana may read, and a plane whose guards wait on a gate the test opens. */
async function gated() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => 0,
  });
  await workspace.plane.write(
    dana,
    itemFor(1, { content: "release freeze starts friday" }) as never,
    NOW,
  );
  await workspace.plane.write(
    { ...eve, memberships: ["person:eve"] },
    itemFor(2, {
      scope: "person:eve",
      owner: "person:eve",
      content: "release freeze for eve",
      provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: "person:eve" },
    }) as never,
    NOW,
  );
  let open!: () => void;
  let gate = new Promise<void>((r) => {
    open = r;
  });
  let closed = false;
  const plane = new Proxy(workspace.plane, {
    get(target, prop, receiver) {
      if (prop === "guard")
        return async (...args: Parameters<Plane["guard"]>) => {
          if (closed) await gate;
          return target.guard(...args);
        };
      return Reflect.get(target, prop, receiver);
    },
  });
  const served: Workspace = { ...workspace, plane };
  return {
    db,
    served,
    close() {
      closed = true;
      gate = new Promise<void>((r) => {
        open = r;
      });
    },
    open() {
      closed = false;
      open();
    },
  };
}

function appOver(ws: Workspace, admission: Admission | undefined) {
  const app = createApp(ws, {
    port: PORT,
    now: () => NOW,
    ...(admission === undefined ? {} : { admission }),
  });
  const guard = (actor: object, question = "release freeze", more: object = {}) =>
    app.fetch(
      new Request(`${URL_BASE}/guard`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor, question, ...more }),
      }),
    );
  const stats = async () =>
    GuardStatsResponse.parse(
      await (
        await app.fetch(
          new Request(`${URL_BASE}/guard/stats`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          }),
        )
      ).json(),
    );
  return { app, guard, stats };
}

const tick = () => new Promise((r) => setImmediate(r));

describe("card GV22: admission control of the guard", () => {
  it("states its defaults", () => {
    expect(DEFAULT_ADMISSION).toEqual({
      queue: 64,
      share: 8,
      rate: { per_second: 10, burst: 20 },
      wait_ms: 1000,
    });
    expect(DEFAULT_KEY_LIMITS).toEqual({
      per_id: { max: 10, window_ms: 60_000 },
      per_address: { max: 30, window_ms: 60_000 },
      hashes: 2,
      waiting: 256,
    });
  });

  it("past the queue's depth a guard is refused at once with its reason, nothing appended, counted as an overload", async () => {
    const g = await gated();
    const t = 0;
    const admission = new Admission({ queue: 2, share: 100, rate: null, wait_ms: null }, () => t);
    const { guard, stats } = appOver(g.served, admission);
    g.close();
    const held = [guard(dana), guard(dana)];
    while (admission.counts().admitted < 2) await tick();
    expect(admission.counts()).toMatchObject({ admitted: 2, in_flight: 2 });
    const before = allEvents(g.db).length;
    const refused = await guard(dana);
    expect(refused.status).toBe(200);
    expect(refused.headers.get("retry-after")).toBe("1");
    const body = GuardResponse.parse(await refused.json());
    expect(body).toMatchObject({
      items: [],
      explanations: [],
      filtered: 0,
      decision_id: null,
      policy_id: GUARD_OVERLOADED_ID,
      complete: false,
      cut: { rule: GUARD_OVERLOADED_ID, stage: "admission", fetched: 0, ranked: 0 },
    });
    expect(allEvents(g.db).length).toBe(before);
    expect(admission.counts()).toMatchObject({ admitted: 2, overloaded: 1, in_flight: 2 });
    g.open();
    for (const r of await Promise.all(held)) {
      const b = GuardResponse.parse(await r.json());
      expect(b.decision_id).not.toBeNull();
      expect(b.items.map((i) => i.id)).toEqual([id(501)]);
    }
    expect(admission.counts()).toMatchObject({ admitted: 2, in_flight: 0, peak: 2 });
    // Room again: the next guard is admitted and decided.
    const again = GuardResponse.parse(await (await guard(dana)).json());
    expect(again.decision_id).not.toBeNull();
    const s = await stats();
    expect(s.released_nothing).toMatchObject({ overload: 1, rate: 0, unavailable: 0 });
    // The refusal is no guard of the histograms.
    expect(s.guards).toBe(3);
  });

  it("past an actor's rate its guard is refused with its reason; another actor is not, and time refills it", async () => {
    const g = await gated();
    let t = 0;
    const admission = new Admission(
      { queue: 8, share: 100, rate: { per_second: 1, burst: 2 }, wait_ms: null },
      () => t,
    );
    const { guard, stats } = appOver(g.served, admission);
    const answers = [];
    for (let i = 0; i < 3; i++) answers.push(GuardResponse.parse(await (await guard(dana)).json()));
    expect(answers.map((a) => a.policy_id)).toEqual([
      expect.not.stringMatching(/^engram\/guard\//),
      expect.not.stringMatching(/^engram\/guard\//),
      GUARD_RATE_ID,
    ]);
    expect(answers[2]).toMatchObject({
      items: [],
      decision_id: null,
      cut: { rule: GUARD_RATE_ID, stage: "admission" },
    });
    const third = await guard(dana);
    expect(third.headers.get("retry-after")).toBe("1");
    // With a deadline too (card GV35's callers send one), the refusal is the rate's, never the deadline's.
    const dated = GuardResponse.parse(
      await (await guard(dana, "release freeze", { deadline_ms: 50 })).json(),
    );
    expect(dated).toMatchObject({
      policy_id: GUARD_RATE_ID,
      cut: { rule: GUARD_RATE_ID, stage: "admission" },
    });
    // eve has her own bucket.
    const e = GuardResponse.parse(await (await guard(eve)).json());
    expect(e.decision_id).not.toBeNull();
    // A second on the clock refills one guard for dana.
    t += 1000;
    const refilled = GuardResponse.parse(await (await guard(dana)).json());
    expect(refilled.decision_id).not.toBeNull();
    expect(admission.counts()).toMatchObject({ admitted: 4, rate: 3, overloaded: 0 });
    expect((await stats()).released_nothing).toMatchObject({ overload: 0, rate: 3 });
  });

  it("a guard that waited past the wait bound before its plane call is refused as an overload", async () => {
    const g = await gated();
    // Each read of the clock moves it by 150: the guard enters at one reading
    // and is checked at the next, so it has waited 150 against a bound of 100.
    let t = 0;
    const admission = new Admission({ queue: 8, share: 100, rate: null, wait_ms: 100 }, () => {
      t += 150;
      return t;
    });
    const { guard } = appOver(g.served, admission);
    const before = allEvents(g.db).length;
    const r = GuardResponse.parse(await (await guard(dana)).json());
    expect(r).toMatchObject({ decision_id: null, policy_id: GUARD_OVERLOADED_ID });
    expect(allEvents(g.db).length).toBe(before);
    expect(admission.counts()).toMatchObject({ admitted: 0, stale: 1, overloaded: 1 });
    // Within the bound it runs.
    const fine = new Admission(
      { queue: 8, share: 100, rate: null, wait_ms: 1000 },
      () => (t += 150),
    );
    const ok = GuardResponse.parse(await (await appOver(g.served, fine).guard(dana)).json());
    expect(ok.decision_id).not.toBeNull();
  });

  it("over real sockets a backlog fills the queue: each guard waits its turn, so what has arrived is counted and refused", async () => {
    const g = await gated();
    // A guard that blocks the event loop, as a guard on SQLite does.
    const cell = new Int32Array(new SharedArrayBuffer(4));
    const inner = g.served.plane;
    const plane = new Proxy(inner, {
      get(target, prop, receiver) {
        if (prop !== "guard") return Reflect.get(target, prop, receiver);
        return (...args: Parameters<Plane["guard"]>) => {
          Atomics.wait(cell, 0, 0, 5);
          return target.guard(...args);
        };
      },
    });
    const admission = new Admission({ queue: 4, share: 100, rate: null, wait_ms: null }, () => 0);
    const server = await listen(
      { ...g.served, plane },
      { port: 0, auth: { insecureLoopback: true }, now: () => NOW, ui: null, admission },
    );
    try {
      const answers = await Promise.all(
        Array.from({ length: 80 }, async () => {
          const r = await fetch(`${server.url}/api/v1/guard`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ actor: dana, question: "release freeze" }),
          });
          return GuardResponse.parse(await r.json());
        }),
      );
      const c = admission.counts();
      expect(c.peak).toBe(4);
      expect(c.overloaded).toBeGreaterThan(0);
      expect(c.admitted + c.overloaded).toBe(80);
      expect(answers.filter((a) => a.decision_id !== null).length).toBe(c.admitted);
      expect(c.in_flight).toBe(0);
    } finally {
      await server.close();
    }
  });

  it("the time a guard waits for its turn counts against its deadline", async () => {
    const g = await gated();
    // Each read moves the clock by 30: every guard waits 30 for its turn.
    let t = 0;
    const admission = new Admission(
      { queue: 8, share: 100, rate: null, wait_ms: null },
      () => (t += 30),
    );
    const { guard } = appOver(g.served, admission);
    const before = allEvents(g.db).length;
    const late = GuardResponse.parse(
      await (await guard(dana, "release freeze", { deadline_ms: 20 })).json(),
    );
    expect(late).toMatchObject({
      items: [],
      decision_id: null,
      policy_id: GUARD_DEADLINE_ID,
      cut: { rule: GUARD_DEADLINE_ID, stage: "lock" },
    });
    expect(allEvents(g.db).length).toBe(before);
    const inTime = GuardResponse.parse(
      await (await guard(dana, "release freeze", { deadline_ms: 40 })).json(),
    );
    expect(inTime.items.map((i) => i.id)).toEqual([id(501)]);
  });

  it("without admission the app is as before: no refusal, whatever the load", async () => {
    const g = await gated();
    const { guard, stats } = appOver(g.served, undefined);
    const answers = await Promise.all(Array.from({ length: 80 }, () => guard(dana)));
    for (const r of answers) expect(GuardResponse.parse(await r.json()).decision_id).not.toBeNull();
    expect((await stats()).released_nothing).toMatchObject({ overload: 0, rate: 0 });
  });

  it("the actors' buckets are bounded: idle full buckets are dropped first", () => {
    let t = 0;
    const admission = new Admission(
      { queue: 8, share: 100, rate: { per_second: 1, burst: 1 }, wait_ms: null },
      () => t,
      { maxActors: 4 },
    );
    for (let a = 0; a < 10; a++) {
      const e = admission.enter(`person:a${a}`);
      if (!e.ok) throw new Error("refused");
      e.release();
    }
    expect(admission.counts().actors).toBeLessThanOrEqual(4);
    // One still kept is refused; its second back, it enters.
    expect(admission.enter("person:a9").ok).toBe(false);
    t += 1000;
    expect(admission.enter("person:a9").ok).toBe(true);
  });

  it("an actor past its rate takes no place in the queue, and a full queue takes none of an actor's tokens", () => {
    let t = 0;
    const admission = new Admission(
      { queue: 2, share: 100, rate: { per_second: 1, burst: 1 }, wait_ms: null },
      () => t,
    );
    const first = admission.enter("person:noisy");
    for (let i = 0; i < 5; i++)
      expect(admission.enter("person:noisy")).toMatchObject({ ok: false, limit: "rate" });
    expect(admission.counts().in_flight).toBe(1);
    expect(admission.enter("person:dana").ok).toBe(true);
    expect(admission.enter("person:eve")).toMatchObject({ ok: false, limit: "queue" });
    if (first.ok) {
      first.release();
      first.release();
    }
    expect(admission.counts().in_flight).toBe(1);
    // eve's token was not taken by the refusal: with a place free she enters at the same time.
    expect(admission.enter("person:eve").ok).toBe(true);
    t += 1;
  });

  it("an actor holds at most its share of the queue: neither a few actors' bursts nor one actor's hung guards fill it", () => {
    const admission = new Admission(DEFAULT_ADMISSION, () => 0);
    // Four actors send their whole burst of 20 at once, and none ends.
    const got = Array.from({ length: 80 }, (_, i) => admission.enter(`person:burst-${i % 4}`));
    expect(got.filter((e) => e.ok).length).toBe(32);
    expect(got.filter((e) => !e.ok)[0]).toMatchObject({ rule: GUARD_RATE_ID, limit: "share" });
    expect(admission.counts()).toMatchObject({ in_flight: 32, rate: 48, overloaded: 0 });
    // Everyone else still enters, and a place given back is the actor's again.
    expect(admission.enter("person:dana").ok).toBe(true);
    const first = got[0];
    if (first?.ok) first.release();
    expect(admission.enter("person:burst-0").ok).toBe(true);
    expect(admission.enter("person:burst-0")).toMatchObject({ ok: false, limit: "share" });
  });

  it("the share binds before the burst: of 20 guards one actor sends at once, 8 are held", () => {
    const admission = new Admission(DEFAULT_ADMISSION, () => 0);
    const got = Array.from({ length: 20 }, () => admission.enter("person:dana"));
    expect(got.filter((e) => e.ok).length).toBe(8);
    // The burst is what the same actor may send one after another.
    for (const e of got) if (e.ok) e.release();
    let more = 0;
    for (let i = 0; i < 20; i++) {
      const e = admission.enter("person:dana");
      if (e.ok) {
        more++;
        e.release();
      }
    }
    expect(more).toBe(12);
  });

  it("guards whose wait has run out take no turn of their own: all go at once, with the first that can still run", async () => {
    let t = 0;
    const admission = new Admission({ queue: 40, share: 40, rate: null, wait_ms: 100 }, () => t);
    let passes = 0;
    let counting = true;
    const count = () => {
      passes++;
      if (counting) setImmediate(count);
    };
    const ask = async () => {
      const e = admission.enter("person:dana");
      if (!e.ok) throw new Error("refused");
      const turn = await e.turn();
      e.release();
      return { ok: turn.ok, passes };
    };
    const old = Array.from({ length: 30 }, ask);
    t = 200;
    const fresh = ask();
    setImmediate(count);
    const gone = await Promise.all(old);
    const last = await fresh;
    counting = false;
    expect(gone.every((g) => !g.ok)).toBe(true);
    expect(last.ok).toBe(true);
    // Thirty-one turns of one pass each before; two at most now.
    expect(last.passes).toBeLessThanOrEqual(2);
    expect(admission.counts()).toMatchObject({ admitted: 1, stale: 30, in_flight: 0 });
  });

  it("turns come in arrival order, one a pass of the event loop", async () => {
    const admission = new Admission({ queue: 8, share: 100, rate: null, wait_ms: null }, () => 0);
    const order: string[] = [];
    let passes = 0;
    let counting = true;
    const count = () => {
      passes++;
      if (counting) setImmediate(count);
    };
    setImmediate(count);
    const at: number[] = [];
    await Promise.all(
      ["a", "b", "c", "d"].map(async (name) => {
        const e = admission.enter(name);
        if (!e.ok) throw new Error("refused");
        await e.turn();
        order.push(name);
        at.push(passes);
        e.release();
      }),
    );
    counting = false;
    expect(order).toEqual(["a", "b", "c", "d"]);
    expect(new Set(at).size).toBe(4);
  });
});

describe("card GV22: the wrong-key limit, before scrypt", () => {
  async function keyed() {
    const dir = await tempDir();
    const path = `${dir}/keys.json`;
    const { key } = createKey(path, {
      actor: DANA,
      expires: "2027-10-29T12:00:00.000Z",
      now: NOW,
    });
    let t = 0;
    const limits = new KeyLimits(DEFAULT_KEY_LIMITS, () => t);
    let hashes = 0;
    const keys = openKeyStore(path, {
      limits,
      verifyHash: (plain, stored) => {
        hashes++;
        return verifyKeyHash(plain, stored);
      },
    });
    const g = await gated();
    const app = createApp(g.served, {
      port: PORT,
      now: () => NOW,
      auth: {
        mode: "credentials",
        credentials: { keys, trustedProxy: "10.0.0.5" },
        resource: `http://127.0.0.1:${PORT}`,
      },
    });
    const call = async (credential: string, address = "203.0.113.7") => {
      const r = await app.fetch(
        new Request(`${URL_BASE}/guard`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${credential}` },
          body: JSON.stringify({ actor: dana, question: "release freeze" }),
        }),
        { incoming: { socket: { remoteAddress: address } } },
      );
      return { status: r.status, retry: r.headers.get("retry-after"), body: await r.text() };
    };
    const parts = /^egk_([0-9a-f]{12})_(.{32})$/.exec(key) as RegExpExecArray;
    const known = parts[1] as string;
    const wrong = (keyId: string, n: number) => `egk_${keyId}_${String(n).padStart(32, "x")}`;
    return {
      key,
      known,
      wrong,
      call,
      hashes: () => hashes,
      advance: (ms: number) => {
        t += ms;
      },
    };
  }

  it("past the limit for a key id a request is refused before scrypt, for a known id and an unknown one alike", async () => {
    const k = await keyed();
    const unknown = "0123456789ab";
    // Below the limit each wrong key pays one hash, known id or not.
    for (let i = 0; i < 10; i++) {
      const a = await k.call(k.wrong(k.known, i), "192.0.2.1");
      const b = await k.call(k.wrong(unknown, i), "192.0.2.2");
      expect(a.status).toBe(401);
      expect(b.status).toBe(401);
    }
    expect(k.hashes()).toBe(20);
    // Past it: refused at once, no hash, the same bytes for both ids.
    const a = await k.call(k.wrong(k.known, 99), "192.0.2.1");
    const b = await k.call(k.wrong(unknown, 99), "192.0.2.2");
    expect(k.hashes()).toBe(20);
    expect(a.status).toBe(429);
    expect(a).toEqual(b);
    expect(JSON.parse(a.body).error.code).toBe("too_many_requests");
    expect(Number(a.retry)).toBeGreaterThan(0);
    // The window passes: the id may try again (and pays its hash).
    k.advance(60_000);
    expect((await k.call(k.wrong(k.known, 100), "192.0.2.1")).status).toBe(401);
    expect(k.hashes()).toBe(21);
  });

  it("a key already verified still passes while its id is limited; one never verified waits out the window", async () => {
    const k = await keyed();
    expect((await k.call(k.key, "192.0.2.10")).status).toBe(200);
    const paid = k.hashes();
    for (let i = 0; i < 12; i++) await k.call(k.wrong(k.known, i), "192.0.2.10");
    expect(k.hashes()).toBe(paid + 10);
    // The right key, remembered for the process, is not refused and pays nothing.
    expect((await k.call(k.key, "192.0.2.10")).status).toBe(200);
    expect(k.hashes()).toBe(paid + 10);
  });

  it("a right key this process never verified waits out the window while its id is limited", async () => {
    const k = await keyed();
    for (let i = 0; i < 10; i++) await k.call(k.wrong(k.known, i), "192.0.2.12");
    expect((await k.call(k.key, "192.0.2.12")).status).toBe(429);
    k.advance(6_000);
    expect((await k.call(k.key, "192.0.2.12")).status).toBe(200);
  });

  it("wrong keys sent all at once cannot pass the limits: an attempt is counted before its hash, not after", async () => {
    const k = await keyed();
    const byId = await Promise.all(
      Array.from({ length: 40 }, (_, i) => k.call(k.wrong(k.known, i), "203.0.113.8")),
    );
    expect(byId.filter((r) => r.status === 401).length).toBe(10);
    expect(byId.filter((r) => r.status === 429).length).toBe(30);
    expect(k.hashes()).toBe(10);
    const byAddress = await Promise.all(
      Array.from({ length: 60 }, (_, i) =>
        k.call(k.wrong((i + 1).toString(16).padStart(12, "0"), i), "203.0.113.9"),
      ),
    );
    expect(byAddress.filter((r) => r.status === 401).length).toBe(30);
    expect(k.hashes()).toBe(40);
  });

  it("a client's first burst with its right key is one hash, none refused, and costs its limits nothing", async () => {
    const k = await keyed();
    const burst = await Promise.all(Array.from({ length: 15 }, () => k.call(k.key, "192.0.2.13")));
    expect(burst.map((r) => r.status)).toEqual(Array(15).fill(200));
    expect(k.hashes()).toBe(1);
    for (let i = 0; i < 10; i++)
      expect((await k.call(k.wrong(k.known, i), "192.0.2.13")).status).toBe(401);
  });

  it("past the limit for a client address a key from it is refused before scrypt; another address is not", async () => {
    const k = await keyed();
    for (let i = 0; i < 30; i++) {
      const keyId = i.toString(16).padStart(12, "0");
      expect((await k.call(k.wrong(keyId, i), "203.0.113.9")).status).toBe(401);
    }
    const paid = k.hashes();
    const refused = await k.call(k.wrong("fedcba987654", 1), "203.0.113.9");
    expect(refused.status).toBe(429);
    expect(k.hashes()).toBe(paid);
    // Another address still reaches the check.
    expect((await k.call(k.wrong("fedcba987654", 2), "203.0.113.10")).status).toBe(401);
    expect(k.hashes()).toBe(paid + 1);
  });

  it("tokens are not limited: one client's bad tokens behind a shared proxy never lock out another's good one", async () => {
    const dir = await tempDir();
    const { jwks, subjects, token } = await issuer(dir);
    const credentials = openCredentials(
      { issuer: ISSUER, jwks, subjects },
      (p) => p,
      () => 0,
    );
    if (credentials === undefined) throw new Error("no credentials");
    const resource = `http://127.0.0.1:${PORT}`;
    const g = await gated();
    const app = createApp(g.served, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "credentials", credentials, resource },
    });
    const call = async (credential: string) =>
      (
        await app.fetch(
          new Request(`${URL_BASE}/guard`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${credential}` },
            body: JSON.stringify({ actor: dana, question: "release freeze" }),
          }),
          { incoming: { socket: { remoteAddress: "203.0.113.20" } } },
        )
      ).status;
    for (let i = 0; i < 40; i++) expect(await call("a.b.c")).toBe(401);
    expect(await call(await token("sub-dana", resource))).toBe(200);
  });

  it("the ids and clients kept are bounded", async () => {
    const limits = new KeyLimits(DEFAULT_KEY_LIMITS, () => 0, 4);
    for (let i = 0; i < 50; i++) await limits.attempt(`id-${i}`, `10.0.0.${i}`, async () => false);
    expect(limits.tracked()).toEqual({ ids: 4, clients: 4 });
  });
});

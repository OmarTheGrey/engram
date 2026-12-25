// Card GV22's review, findings B1 and B2 and point N5 (ADR 0042 decision 7:
// beyond loopback a TLS proxy stands in front, so every client can share one
// socket address). The wrong-key limits stop guessing and bound what it
// costs, and never keep a right key out: only a key that failed counts, a
// right key waits for hashes still running instead of being refused, the
// client behind a named proxy is told apart by the proxy's own hop, a shared
// address nobody named is not limited as one client, and the hashes run at
// once are capped. The hash is a fake that ends when the test says, so every
// proof is a count.
import { describe, expect, it } from "vitest";
import { clientOf, DEFAULT_KEY_LIMITS, KeyLimits } from "../src/admission.ts";
import { createApp } from "../src/app.ts";
import { openKeyStore, writeKeyFile } from "../src/keys.ts";
import { bindRefusal, unnamedProxyNotice } from "../src/listen.ts";
import { openApiDocument } from "../src/openapi.ts";
import { DANA, tempDir } from "./auth-helpers.ts";
import { NOW, PORT, testWorkspace } from "./helpers.ts";

const ORIGIN = `http://127.0.0.1:${PORT}`;
const hex = (n: number) => n.toString(16).padStart(12, "0");
/** The right key of key id n, and a wrong key for any id. */
const right = (n: number) => `egk_${hex(n)}_${String(n).padStart(32, "r")}`;
const wrong = (id: string, n: number) => `egk_${id}_${String(n).padStart(32, "w")}`;
const fakeHash = (key: string) => `$scrypt$fake$${key}`;

/** A key store of `count` right keys, its hash a fake that takes one turn of the event loop. */
async function store(count: number) {
  const path = `${await tempDir()}/keys.json`;
  writeKeyFile(path, {
    version: 1,
    keys: Array.from({ length: count }, (_, i) => ({
      id: hex(i + 1),
      hash: fakeHash(right(i + 1)),
      tail: right(i + 1).slice(-4),
      actor: { ...DANA, id: `person:p${i + 1}`, memberships: [`person:p${i + 1}`] },
      created: NOW,
      expires: "2027-10-29T12:00:00.000Z",
      revoked: null,
    })),
  });
  let t = 0;
  let hashes = 0;
  let running = 0;
  let peak = 0;
  const limits = new KeyLimits(DEFAULT_KEY_LIMITS, () => t);
  const keys = openKeyStore(path, {
    limits,
    verifyHash: async (plain, stored) => {
      hashes++;
      peak = Math.max(peak, ++running);
      await new Promise((r) => setImmediate(r));
      running--;
      return stored === fakeHash(plain);
    },
  });
  return {
    keys,
    limits,
    hashes: () => hashes,
    peak: () => peak,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

/** The served app over the store: each call answers its status, from a socket peer and with headers. */
function served(keys: Awaited<ReturnType<typeof store>>["keys"], more: object = {}) {
  const { workspace } = testWorkspace();
  const app = createApp(workspace, {
    port: PORT,
    now: () => NOW,
    auth: { mode: "credentials", credentials: { keys, ...more }, resource: ORIGIN },
  });
  return async (key: string, peer: string, headers: Record<string, string> = {}) =>
    (
      await app.fetch(
        new Request(`${ORIGIN}/api/v1/viewer`, {
          headers: { authorization: `Bearer ${key}`, ...headers },
        }),
        { incoming: { socket: { remoteAddress: peer } } },
      )
    ).status;
}

const tally = (statuses: number[]) => ({
  in: statuses.filter((s) => s === 200).length,
  wrong: statuses.filter((s) => s === 401).length,
  limited: statuses.filter((s) => s === 429).length,
});

describe("card GV22, B1: a hash still running is not a wrong key", () => {
  it("60 distinct right keys sent at once from one address all get in", async () => {
    const s = await store(60);
    const call = served(s.keys);
    const got = await Promise.all(
      Array.from({ length: 60 }, (_, i) => call(right(i + 1), "203.0.113.9")),
    );
    expect(tally(got)).toEqual({ in: 60, wrong: 0, limited: 0 });
    expect(s.hashes()).toBe(60);
  });

  it("a burst of wrong keys still passes neither limit: 10 for one id, 30 from one address", async () => {
    const s = await store(1);
    const call = served(s.keys);
    const oneId = await Promise.all(
      Array.from({ length: 40 }, (_, i) => call(wrong(hex(1), i), "203.0.113.9")),
    );
    expect(tally(oneId)).toEqual({ in: 0, wrong: 10, limited: 30 });
    const oneAddress = await Promise.all(
      Array.from({ length: 60 }, (_, i) => call(wrong(hex(1000 + i), i), "203.0.113.10")),
    );
    expect(tally(oneAddress)).toEqual({ in: 0, wrong: 30, limited: 30 });
    expect(s.hashes()).toBe(40);
  });

  it("right keys among a burst of wrong ones: those that arrive before the limit is spent get in", async () => {
    const s = await store(20);
    const call = served(s.keys);
    const got = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        call(i % 2 === 0 ? right(i / 2 + 1) : wrong(hex(1000 + i), i), "203.0.113.9"),
      ),
    );
    expect(tally(got)).toEqual({ in: 20, wrong: 20, limited: 0 });
  });
});

describe("card GV22, B2: a trickle of wrong keys keeps no right key out", () => {
  /** Ten minutes of 5 wrong keys a second, 40 holders trying first once each, 15 s apart. */
  async function trickle(
    s: Awaited<ReturnType<typeof store>>,
    attack: (n: number) => Promise<number>,
    holder: (n: number) => Promise<number>,
  ) {
    const refused: number[] = [];
    let sent = 0;
    for (let n = 1; n <= 40; n++) {
      for (let i = 0; i < 75; i++) {
        s.advance(200);
        await attack(sent++);
      }
      if ((await holder(n)) !== 200) refused.push(n);
    }
    return refused;
  }

  it("from the address of a proxy nobody named, on loopback: every holder gets in at once", async () => {
    const s = await store(40);
    const call = served(s.keys);
    const refused = await trickle(
      s,
      (n) => call(wrong(hex(5000 + n), n), "127.0.0.1"),
      (n) => call(right(n), "127.0.0.1"),
    );
    expect(refused).toEqual([]);
  });

  it("for a known key id from other addresses: its holder gets in at once", async () => {
    const s = await store(40);
    const call = served(s.keys);
    const refused = await trickle(
      s,
      // Fifteen seconds of wrong keys for the very id whose holder comes next.
      (n) => call(wrong(hex(1 + Math.floor(n / 75)), n), `198.51.100.${n % 200}`),
      (n) => call(right(n), "203.0.113.7"),
    );
    expect(refused).toEqual([]);
  });

  it("behind the named proxy: wrong keys count against the client the proxy names, whatever a client writes before it", async () => {
    const s = await store(40);
    const call = served(s.keys, { trustedProxy: "127.0.0.1" });
    // The attacker forges a new earlier hop each time; the proxy appends the real one.
    const attack = (n: number) =>
      call(wrong(hex(5000 + n), n), "::ffff:127.0.0.1", {
        "x-forwarded-for": `203.0.113.${n % 250}, 198.51.100.66`,
      });
    const refused = await trickle(s, attack, (n) =>
      call(right(n), "127.0.0.1", { "x-forwarded-for": `192.0.2.${n}` }),
    );
    expect(refused).toEqual([]);
    // Its burst of 30, then a token every two seconds: most of its 3,000 keys were never hashed.
    expect(s.hashes()).toBeLessThan(30 + 300 + 40 + 5);
    expect(s.limits.refused).toBeGreaterThan(2_600);
  });

  it("the header counts for nothing from any other peer, nor on a server that names no proxy", async () => {
    for (const more of [{ trustedProxy: "10.0.0.5" }, {}]) {
      const s = await store(1);
      const call = served(s.keys, more);
      const got: number[] = [];
      for (let n = 0; n < 40; n++)
        got.push(
          await call(wrong(hex(5000 + n), n), "203.0.113.9", {
            "x-forwarded-for": `198.51.100.${n}`,
          }),
        );
      expect(tally(got)).toEqual({ in: 0, wrong: 30, limited: 10 });
    }
  });

  it("stated, not closed: behind a proxy nobody named, wrong keys for a known id make its holder wait", async () => {
    const s = await store(1);
    const call = served(s.keys);
    for (let n = 0; n < 10; n++) await call(wrong(hex(1), n), "127.0.0.1");
    expect(await call(right(1), "127.0.0.1")).toBe(429);
    s.advance(6_000);
    expect(await call(right(1), "127.0.0.1")).toBe(200);
    // Verified, it no longer waits.
    for (let n = 0; n < 20; n++) await call(wrong(hex(1), n), "127.0.0.1");
    expect(await call(right(1), "127.0.0.1")).toBe(200);
  });
});

describe("card GV22: what a flood of keys costs where no client can be told apart", () => {
  it("two hashes at once, 256 waiting, the rest refused at once; refusals are counted", async () => {
    const s = await store(1);
    const call = served(s.keys);
    const got = await Promise.all(
      Array.from({ length: 400 }, (_, n) => call(wrong(hex(5000 + n), n), "127.0.0.1")),
    );
    expect(s.peak()).toBe(2);
    expect(s.hashes()).toBe(258);
    expect(tally(got)).toEqual({ in: 0, wrong: 258, limited: 142 });
    expect(s.limits.refused).toBe(142);
    // The flood over, a right key gets in at once.
    expect(await call(right(1), "127.0.0.1")).toBe(200);
  });

  it("a hash that throws counts against nobody and gives its place back", async () => {
    const limits = new KeyLimits({ ...DEFAULT_KEY_LIMITS, hashes: 1 }, () => 0);
    for (let i = 0; i < 12; i++)
      await expect(
        limits.attempt("id", "192.0.2.1", async () => {
          throw new Error("the key file cannot be read");
        }),
      ).rejects.toThrow("cannot be read");
    expect(await limits.attempt("id", "192.0.2.1", async () => true)).toEqual({
      ok: true,
      right: true,
    });
  });
});

describe("card GV22, N5: who a client is", () => {
  it("an IPv6 client is its /64, a mapped IPv4 its IPv4, a loopback peer nobody", () => {
    const of = (peer: string) => clientOf(peer, undefined, undefined);
    expect(of("2001:db8:1:2:aaaa::1")).toBe(of("2001:DB8:1:2:bbbb:cccc:dddd:eeee"));
    expect(of("2001:db8:1:2::1")).not.toBe(of("2001:db8:1:3::1"));
    expect(of("fe80::1%eth0")).toBe(of("fe80::2"));
    expect(of("::ffff:203.0.113.9")).toBe("203.0.113.9");
    for (const peer of ["127.0.0.1", "127.8.8.8", "::1", "::ffff:127.0.0.1", "not an address"])
      expect(of(peer), peer).toBeUndefined();
    expect(clientOf(undefined, "203.0.113.9", "127.0.0.1")).toBeUndefined();
  });

  it("a named proxy's last hop, with or without a port; the proxy named by its whole address", () => {
    const of = (forwarded: string | undefined, peer = "10.0.0.5", proxy = "10.0.0.5") =>
      clientOf(peer, forwarded, proxy);
    const plain = clientOf("2001:db8::7", undefined, undefined);
    expect(of("198.51.100.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(of("203.0.113.9:51234")).toBe("203.0.113.9");
    expect(of("[2001:db8::7]:443")).toBe(plain);
    expect(of("2001:db8::7")).toBe(plain);
    // A loopback hop the proxy vouches for is a client; an unreadable one, or none, is not.
    expect(of("127.0.0.1")).toBe("127.0.0.1");
    for (const bad of [undefined, "", "unknown", "203.0.113.9, _hidden"])
      expect(of(bad), String(bad)).toBeUndefined();
    expect(of("203.0.113.9", "2001:db8::5", "2001:0db8:0:0::5")).toBe("203.0.113.9");
    // A neighbour in the proxy's /64 is not the proxy.
    expect(of("203.0.113.9", "2001:db8::6", "2001:db8::5")).toBe("2001:db8:0:0::/64");
  });
});

describe("card GV22, N6: the document names the 429", () => {
  it("on every route that takes a credential, with its Retry-After; not on the health check", () => {
    const doc = openApiDocument() as {
      paths: Record<
        string,
        Record<string, { operationId: string; responses: Record<string, { headers?: object }> }>
      >;
    };
    const operations = Object.values(doc.paths).flatMap((p) => Object.values(p));
    expect(operations.length).toBeGreaterThan(50);
    for (const o of operations)
      if (o.operationId === "health") expect(o.responses).not.toHaveProperty("429");
      else expect(o.responses["429"]?.headers, o.operationId).toHaveProperty("Retry-After");
  });
});

describe("card GV22: --trusted-proxy at start", () => {
  const bind = { host: "127.0.0.1", insecureLoopback: false, credentials: true };

  it("needs API keys and an IP address", () => {
    for (const trustedProxy of ["127.0.0.1", "::1"])
      expect(bindRefusal({ ...bind, trustedProxy, keys: true })).toBeUndefined();
    expect(bindRefusal({ ...bind, trustedProxy: "127.0.0.1", keys: false })).toMatch(
      /needs --keys/,
    );
    for (const trustedProxy of ["proxy.internal", "10.0.0.0/8", ""])
      expect(bindRefusal({ ...bind, trustedProxy, keys: true })).toMatch(/not an IP address/);
  });

  it("a server with keys behind a proxy nobody named is told what that costs", () => {
    const resource = "https://memory.example";
    expect(unnamedProxyNotice({ host: "0.0.0.0", keys: true, resource })).toMatch(
      /one client's wrong API keys/,
    );
    expect(unnamedProxyNotice({ host: "127.0.0.1", keys: true, resource })).toMatch(
      /wrong API keys for a known key id/,
    );
    for (const quiet of [
      { host: "127.0.0.1", keys: true },
      { host: "0.0.0.0", keys: false, resource },
      { host: "0.0.0.0", keys: true, resource, trustedProxy: "10.0.0.5" },
    ])
      expect(unnamedProxyNotice(quiet)).toBeUndefined();
  });
});

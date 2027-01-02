// Card GV21's acceptance test (ADR 0073 decision 12): a guard takes at most
// three round trips to Postgres, counted by the backend (postgres.ts
// postgresWire: each batch the worker is sent and answers), never timed. The
// guard is the one a served log answers: on the plane's text index, its log
// keeping the hash chain, the partitions its asker reads known from an earlier
// call. Its three exchanges: the begin with the log's lock and the reads the
// plane prefetched for it, the bodies of the items it returns, and the record
// with the commit. Merging changes no decision: the same calls on a log whose
// handle prefetches nothing (so every statement costs its own round trip, as
// before the card) answer the same, byte for byte.
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { keepChain } from "../../src/log/chain.ts";
import { createPlane, type Plane } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { freshSchema, openInSchema, postgresUrl } from "../db/backends.ts";
import { type PgProxy, pgProxy } from "../db/pg-proxy.ts";

const url = postgresUrl();
const AT = "2026-12-25T09:00:00Z";
const LATER = "2026-12-25T09:30:00Z";
const ASKER: Actor = {
  id: "person:asker",
  level: "team",
  memberships: ["team:ops", "team:sre"],
  source: "user",
};
const OTHER: Actor = {
  id: "person:other",
  level: "team",
  memberships: ["team:hidden"],
  source: "user",
};

const opened: Db[] = [];
const proxies: PgProxy[] = [];
afterEach(async () => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
  for (const p of proxies.splice(0)) await p.close();
});

function note(n: number, scope: string, owner: string, content: string): MemoryItem {
  return {
    id: `019a0000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    class: "semantic",
    scope,
    owner,
    content,
    provenance: { kind: "user", ref: "gv21", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** `db` without its prefetch: every statement a round trip of its own, as before the card. */
function unprefetched(db: Db): Db {
  return {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    transaction: (fn, options) => db.transaction(fn, options),
    close: () => db.close(),
  };
}

/** A log on the embedded server with 60 notes (20 hidden from the asker), its plane on `wrap(db)`. */
async function seeded(
  wrap: (db: Db) => Db,
  at = url as string,
): Promise<{ raw: Db; plane: Plane }> {
  const raw = openInSchema(at, freshSchema());
  opened.push(raw);
  migrate(raw);
  const db = wrap(raw);
  keepChain(db, { salt: () => new Uint8Array(32).fill(7) });
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `019b0000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    retrieval: { pipeline: "index" },
  });
  for (let i = 0; i < 60; i++) {
    const hidden = i % 3 === 0;
    const scope = hidden ? "team:hidden" : i % 2 === 0 ? "team:ops" : "team:sre";
    const who = hidden ? OTHER : ASKER;
    const words = i % 4 === 0 ? "pager rotation runbook" : "deploy checklist";
    const { event } = await plane.write(who, note(i, scope, who.id, `${words} note ${i}`), AT);
    if (event.decision !== "allow") throw new Error(event.reason);
  }
  return { raw, plane };
}

describe.skipIf(url === undefined)("round trips a guard takes on Postgres", () => {
  // Card GV59d1: an asker's first guard on a handle that has read the log's
  // head, and the one after a write, resolve no reach before the lock, so each
  // costs the partitions' read it could not guess at most, never the reach.
  test("an asker's first guard, and its guard after a write, take no round trip for its reach", async () => {
    const { raw, plane } = await seeded((db) => db);
    const trips = async (who: Actor) => {
      const before = postgresWire(raw)?.roundTrips ?? 0;
      const g = await plane.guard(who, { question: "pager runbook", at: AT, k: 5 });
      expect(g.items.length).toBeGreaterThan(0);
      return (postgresWire(raw)?.roundTrips ?? 0) - before;
    };
    // Its partitions are not yet known, so its fetch is asked by itself.
    expect(await trips(ASKER)).toBe(4);
    expect(await trips(ASKER)).toBe(3);
    await plane.write(ASKER, note(700, "team:ops", ASKER.id, "pager rotation moved"), AT);
    expect(await trips(ASKER)).toBe(3);
    await plane.write(OTHER, note(701, "team:hidden", OTHER.id, "pager runbook hidden"), AT);
    expect(await trips(ASKER)).toBe(3);
  }, 120_000);

  test("a guard on the text index takes at most three round trips once its asker's partitions are known", async () => {
    const { raw, plane } = await seeded((db) => db);
    // The first guard learns the partitions the asker's scopes hold (prefetch.ts).
    await plane.guard(ASKER, { question: "pager runbook", at: AT });
    const trips: number[] = [];
    for (const [question, at] of [
      ["pager runbook", AT],
      ["deploy checklist", AT],
      ["rotation", LATER],
    ] as const) {
      const before = postgresWire(raw);
      const g = await plane.guard(ASKER, { question, at, k: 5 });
      const after = postgresWire(raw);
      expect(g.items.length).toBeGreaterThan(0);
      trips.push((after?.roundTrips ?? 0) - (before?.roundTrips ?? 0));
      expect((after?.prefetchHits ?? 0) - (before?.prefetchHits ?? 0)).toBeGreaterThan(0);
    }
    expect(
      trips.every((t) => t <= 3),
      `round trips per guard: ${trips.join(", ")}`,
    ).toBe(true);
    // The three exchanges, exactly: the begin with its reads, the bodies, the commit.
    expect(trips).toEqual([3, 3, 3]);
  }, 120_000);

  // Card GV59g: each statement is parsed, planned and answered by the server on
  // its own, so their number is a guard's time as its exchanges are.
  test("a guard sends as many statements for ten items as for one, and none that undoes nothing", async () => {
    const { raw, plane } = await seeded((db) => db);
    await plane.guard(ASKER, { question: "pager runbook", at: AT });
    const sent = async (k: number) => {
      const before = postgresWire(raw)?.statements ?? 0;
      const g = await plane.guard(ASKER, { question: "pager runbook", at: AT, k });
      expect(g.items).toHaveLength(k);
      return (postgresWire(raw)?.statements ?? 0) - before;
    };
    // The begin and the twelve reads with it; what is returned, in its savepoint;
    // the release, the event, its projection, its chain, its explanations, the commit.
    const one = await sent(1);
    expect(await sent(10)).toBe(one);
    expect(one).toBeLessThanOrEqual(24);
  }, 120_000);

  // The review of card GV21: the count above is of messages between the main
  // thread and the worker. This one is of the exchanges on the wire, at a TCP
  // proxy that holds every chunk 50 ms each way: what a network's own time is
  // paid for. The driver described each parameterised statement first and
  // waited for the answer, so a warm guard cost 36 exchanges, not 3.
  test("on the wire a warm guard is at most three exchanges with the server, counted at a TCP proxy", async () => {
    const proxy = await pgProxy(url as string);
    proxies.push(proxy);
    const { raw, plane } = await seeded((db) => db, proxy.url);
    await plane.guard(ASKER, { question: "pager runbook", at: AT });
    proxy.delay(50);
    const turns: number[] = [];
    const trips: number[] = [];
    for (const [question, at] of [
      ["pager runbook", AT],
      ["deploy checklist", AT],
      ["rotation", LATER],
    ] as const) {
      const wire = proxy.turns();
      const sent = postgresWire(raw)?.roundTrips ?? 0;
      const g = await plane.guard(ASKER, { question, at, k: 5 });
      expect(g.items.length).toBeGreaterThan(0);
      turns.push(proxy.turns() - wire);
      trips.push((postgresWire(raw)?.roundTrips ?? 0) - sent);
    }
    expect(
      turns.every((t) => t <= 3),
      `exchanges per guard: ${turns.join(", ")}`,
    ).toBe(true);
    // The backend's own count says what the wire does.
    expect(turns).toEqual(trips);
  }, 240_000);

  test("merging the guard's statements changes no answer: the same calls without prefetch answer byte for byte alike", async () => {
    const merged = await seeded((db) => db);
    const plain = await seeded(unprefetched);
    const calls: [Actor, string, string][] = [
      [ASKER, "pager runbook", AT],
      [ASKER, "pager runbook", AT],
      [OTHER, "pager runbook", AT],
      [ASKER, "deploy checklist", LATER],
      [ASKER, "nothing matches this", LATER],
    ];
    for (const [who, question, at] of calls) {
      const a = await merged.plane.guard(who, { question, at, k: 7 });
      const b = await plain.plane.guard(who, { question, at, k: 7 });
      expect(JSON.stringify({ ...a, timings: null })).toBe(JSON.stringify({ ...b, timings: null }));
    }
    // A write between guards moves the asker's reach epoch: still alike.
    for (const p of [merged.plane, plain.plane])
      await p.write(
        ASKER,
        note(500, "team:ops", ASKER.id, "pager rotation moved to friday"),
        LATER,
      );
    const a = await merged.plane.guard(ASKER, { question: "pager rotation", at: LATER, k: 20 });
    const b = await plain.plane.guard(ASKER, { question: "pager rotation", at: LATER, k: 20 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.items.some((i) => i.content === "pager rotation moved to friday")).toBe(true);
  }, 180_000);
});

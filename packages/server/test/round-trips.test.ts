// Card GV21 at the served route (ADR 0073 decision 12): POST /guard over the
// app `engram serve` builds, on embedded Postgres, its log handle as the
// opener makes it for a served log (the writer lease's fence, the attesting
// handle, the hash chain and the digest key) and the plane on the text index.
// Once the asker's principal snapshot is built, each guard takes at most three
// round trips to the database, counted by the backend (postgresWire), never
// timed: the begin with the lease's fence and the reads the plane sent ahead,
// the bodies of the items it returns, and the record with the commit. The
// answers are byte for byte those of the same stack whose handle sends nothing
// ahead, and the log's chain, attestations included, verifies.
import { randomUUID } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  type Db,
  loadPreset,
  type MemoryItem,
  migrate,
  type PlaneDeps,
  postgresWire,
  takeWriterLease,
  verifyChain,
} from "@engram/core";
import { afterEach, describe, expect, test } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { type PgProxy, pgProxy } from "../../core/test/db/pg-proxy.ts";
import { createApp } from "../src/app.ts";
import { attestingDb } from "../src/attest.ts";
import { keepLogChain, keepLogDigestKey, workspaceOf } from "../src/workspace.ts";

const url = postgresUrl();
const NOW = "2026-12-25T09:00:00.000Z";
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
    id: `019c0000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    class: "semantic",
    scope,
    owner,
    content,
    provenance: { kind: "user", ref: "gv21/route", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00.000Z",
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

/** A served log as the opener makes it, with 45 notes (15 hidden from the asker). */
async function served(strip: boolean, at = url as string) {
  const schema = freshSchema();
  const raw = openInSchema(at, schema);
  opened.push(raw);
  migrate(raw);
  const lease = takeWriterLease(raw, {
    token: randomUUID(),
    holder: "engram serve pid 1",
    at: NOW,
    connect: () => {
      const c = openInSchema(url as string, schema);
      opened.push(c);
      return c;
    },
  });
  const db = attestingDb(strip ? unprefetched(lease.db) : lease.db);
  keepLogChain(db);
  const digest = keepLogDigestKey(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    digest,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `019d0000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    retrieval: { pipeline: "index" },
  };
  const workspace = workspaceOf(deps);
  for (let i = 0; i < 45; i++) {
    const hidden = i % 3 === 0;
    const scope = hidden ? "team:hidden" : i % 2 === 0 ? "team:ops" : "team:sre";
    const who = hidden ? OTHER : ASKER;
    const words = i % 4 === 0 ? "pager rotation runbook" : "deploy checklist";
    const { event } = await workspace.plane.write(
      who,
      note(i, scope, who.id, `${words} note ${i}`),
      NOW,
    );
    if (event.decision !== "allow") throw new Error(event.reason);
  }
  // As engram serve --insecure-loopback: each event attested, self-asserted.
  const app = createApp(workspace, {
    port: 7313,
    now: () => NOW,
    auth: { mode: "insecure-loopback" },
  });
  const guard = async (actor: Actor, question: string, k = 5) => {
    const response = await app.fetch(
      new Request("http://127.0.0.1:7313/api/v1/guard", {
        method: "POST",
        body: JSON.stringify({ actor, question, k }),
        headers: { "content-type": "application/json" },
      }),
    );
    return { status: response.status, text: await response.text() };
  };
  return { raw, db, guard };
}

describe.skipIf(url === undefined)("a served guard's round trips on Postgres (card GV21)", () => {
  test("each guard after the first takes at most three round trips, and answers as without prefetch", async () => {
    const merged = await served(false);
    const plain = await served(true);
    const trips: number[] = [];
    const asks: [Actor, string][] = [
      [ASKER, "pager runbook"],
      [ASKER, "pager runbook"],
      [ASKER, "deploy checklist"],
      [OTHER, "pager runbook"],
      [OTHER, "rotation"],
      [ASKER, "rotation"],
    ];
    const warm = new Set<string>();
    for (const [actor, question] of asks) {
      const before = postgresWire(merged.raw)?.roundTrips ?? 0;
      const a = await merged.guard(actor, question);
      const used = (postgresWire(merged.raw)?.roundTrips ?? 0) - before;
      const b = await plain.guard(actor, question);
      expect(a.status, a.text).toBe(200);
      expect(a.text).toBe(b.text);
      // The asker's first guard builds its principal snapshot; every later one is counted.
      if (warm.has(actor.id)) trips.push(used);
      warm.add(actor.id);
    }
    expect(trips.length).toBe(4);
    expect(
      trips.every((t) => t <= 3),
      `round trips per served guard: ${trips.join(", ")}`,
    ).toBe(true);
    // Every event attested, and the chain over them intact.
    for (const s of [merged, plain]) {
      const report = verifyChain(s.db);
      expect(report.first_break, JSON.stringify(report.first_break)).toBeNull();
    }
    expect(
      Number(merged.raw.prepare("SELECT count(*) AS n FROM event_attestations").get()?.n),
    ).toBe(asks.length);
  }, 180_000);

  // The review of card GV21: counted on the wire, at a TCP proxy that holds
  // every chunk 50 ms each way, and not between the main thread and its worker.
  test("on the wire each warm served guard is at most three exchanges with the server", async () => {
    const proxy = await pgProxy(url as string);
    proxies.push(proxy);
    const s = await served(false, proxy.url);
    expect((await s.guard(ASKER, "pager runbook")).status).toBe(200);
    proxy.delay(50);
    const turns: number[] = [];
    for (const question of ["pager runbook", "deploy checklist", "rotation"]) {
      const before = proxy.turns();
      const a = await s.guard(ASKER, question);
      expect(a.status, a.text).toBe(200);
      turns.push(proxy.turns() - before);
    }
    expect(
      turns.every((t) => t <= 3),
      `exchanges per served guard: ${turns.join(", ")}`,
    ).toBe(true);
  }, 240_000);
});

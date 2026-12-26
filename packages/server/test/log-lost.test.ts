// The review of card GV21, at the served routes on embedded Postgres: what a
// caller is told, and what the log then holds, when the database connection is
// lost at a commit. A proxy resets the client's connection there, after the
// server applied the commit or before it saw it, and leaves the server up or
// down (core's test/db/pg-proxy.ts). The words never say more than is known: a
// call of several steps commits each, so losing one says nothing of the
// earlier ones, and a commit in flight may have been applied.
import { randomUUID } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Db,
  LeaseLostError,
  loadPreset,
  type MemoryEvent,
  migrate,
  takeWriterLease,
} from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { afterEach, describe, expect, test } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { type PgProxy, pgProxy } from "../../core/test/db/pg-proxy.ts";
import { createApp } from "../src/app.ts";
import { attestingDb } from "../src/attest.ts";
import { keepLogChain, keepLogDigestKey, type Workspace, workspaceOf } from "../src/workspace.ts";
import { BASE, dana, eve, itemFor, NOW, PORT, testWorkspace } from "./helpers.ts";

const url = postgresUrl();
const user = { ...dana, source: "user" as const };

const opened: Db[] = [];
const proxies: PgProxy[] = [];
afterEach(async () => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // the server is down for it
    }
  for (const p of proxies.splice(0)) await p.close();
});

/** The app over a log reached through the proxy, and the log beside it. */
async function served() {
  const proxy = await pgProxy(url as string);
  proxies.push(proxy);
  const schema = freshSchema();
  const direct = openInSchema(url as string, schema);
  migrate(direct);
  const raw = openInSchema(proxy.url, schema, { timeoutMs: 2_000 });
  opened.push(raw, direct);
  const db = attestingDb(raw);
  keepLogChain(db);
  const digest = keepLogDigestKey(db);
  let n = 0;
  const workspace: Workspace = workspaceOf({
    db,
    digest,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `019e0000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  const errors: unknown[] = [];
  const app = createApp(workspace, { port: PORT, now: () => NOW, onError: (e) => errors.push(e) });
  const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
  const events = () =>
    direct
      .prepare("SELECT body FROM events ORDER BY seq")
      .all()
      .map((r) => JSON.parse(String(r.body)) as MemoryEvent);
  return { proxy, client, events, errors };
}

/** Words that would name the driver, the network or a host. */
const DRIVER = /ECONN|socket|127\.0\.0\.1|postgres:|CONNECTION_/i;

describe.skipIf(url === undefined)("a served call whose connection is lost at a commit", () => {
  for (const after of ["up", "down"] as const)
    test(`POST /items, the commit applied and the server ${after}: 503 says it is not known, the log holds the one write`, async () => {
      const { proxy, client, events, errors } = await served();
      await proxy.cutAtCommit({ text: "fact 1", applied: true, after });
      const { response, error } = await client.POST("/api/v1/items", {
        body: { actor: user, item: itemFor(1) },
      });
      expect(proxy.cuts()).toBe(1);
      expect(response.status).toBe(503);
      expect(error?.error.code).toBe("log_unavailable");
      expect(error?.error.message).toMatch(/whether that step was is not known.*read the log/);
      expect(error?.error.message).not.toMatch(DRIVER);
      expect(errors).toHaveLength(1);
      proxy.heal();
      expect(events().map((e) => [e.op, e.decision])).toEqual([["write", "allow"]]);
    }, 60_000);

  test("POST /twin/facts lost at its second step: the first is committed, and the 503 does not say otherwise", async () => {
    const { proxy, client, events } = await served();
    const fact = (value: string) => ({ facet: "preferences" as const, key: "meetings", value });
    const first = await client.POST("/api/v1/twin/facts", {
      body: {
        actor: user,
        fact: fact("mornings only"),
        valid_from: "2026-10-01T00:00:00.000Z",
      },
    });
    expect(first.data?.outcome).toBe("appended");
    const before = events().length;
    // The new value's write commits; the old value's close is the step cut.
    await proxy.cutAtCommit({ text: "mornings only", applied: false, after: "down" });
    const { response, error } = await client.POST("/api/v1/twin/facts", {
      body: { actor: user, fact: fact("afternoons") },
    });
    expect(proxy.cuts(), JSON.stringify(events().slice(before))).toBe(1);
    expect(response.status).toBe(503);
    expect(error?.error.message).not.toMatch(/nothing of this call/);
    proxy.heal();
    // The step cut is in doubt; the one before it stands, and is named.
    const [stands] = events().slice(before);
    expect(error?.error.recorded).toEqual([stands?.id]);
    expect(error?.error.message).toMatch(
      /is not known.*had recorded before it stands.*read the log/,
    );
    expect(error?.error.message).toContain(stands?.id);
    expect(
      events()
        .slice(before)
        .map((e) => [e.op, e.decision]),
    ).toEqual([["write", "allow"]]);
  }, 60_000);

  test("POST /twin/grants lost at its second fact: the report names the fact granted, the one not known and the ones not tried", async () => {
    const { proxy, client, events } = await served();
    for (const [key, value] of [
      ["languages", "TypeScript"],
      ["databases", "Postgres"],
      ["queues", "NATS"],
    ] as const)
      await client.POST("/api/v1/twin/facts", {
        body: { actor: user, fact: { facet: "expertise", key, value } },
      });
    const grant = {
      to: eve.id,
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2027-01-01T00:00:00Z",
    };
    const planned = await client.POST("/api/v1/twin/grants", {
      body: { actor: user, facet: "expertise", add: [grant] },
    });
    const will = planned.data?.plan.will ?? [];
    expect(will).toHaveLength(3);
    const before = events().length;
    // The second planned fact's own value, which only its grant change sends.
    const second = events().find((e) => e.item?.id === will[1]?.item_id)?.item?.content;
    const text = ["TypeScript", "Postgres", "NATS"].find((v) =>
      JSON.stringify(second).includes(v),
    ) as string;
    await proxy.cutAtCommit({ text, applied: true, after: "down" });
    const acted = await client.POST("/api/v1/twin/grants", {
      body: {
        actor: user,
        facet: "expertise",
        add: [grant],
        planned: will.map(({ item_id, version }) => ({ item_id, version })),
      },
    });
    expect(acted.response.status).toBe(200);
    const done = acted.data?.done;
    expect(done?.entries.map((e) => e.outcome)).toEqual(["granted", "failed", "not_attempted"]);
    expect(done?.entries[1]?.reason).toMatch(/whether it was is not known/);
    expect(JSON.stringify(acted.data)).not.toMatch(DRIVER);
    proxy.heal();
    // The one not known had been applied: two grant changes, no store failure.
    expect(
      events()
        .slice(before)
        .map((e) => e.policy_id),
    ).toEqual(["engram/grant/change", "engram/grant/change"]);
  }, 60_000);
});

test("a server deposed before a call changes neither the store nor the log, and says where to send it", async () => {
  const { db, workspace } = testWorkspace();
  const lease = takeWriterLease(db, { token: randomUUID(), holder: "engram serve pid 1", at: NOW });
  const held = attestingDb(lease.db);
  let stored = 0;
  const store = workspace.deps.adapter;
  const old = workspaceOf({
    ...workspace.deps,
    db: held,
    adapter: {
      ...store,
      write: (item) => {
        stored++;
        return store.write(item);
      },
    },
  });
  const seen: unknown[] = [];
  const app = createApp(old, { port: PORT, now: () => NOW, onError: (e) => seen.push(e) });
  const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
  const write = (n: number) =>
    client.POST("/api/v1/items", { body: { actor: user, item: itemFor(n) } });
  expect((await write(1)).response.status).toBe(200);
  takeWriterLease(db, { token: randomUUID(), holder: "engram serve pid 2", at: NOW });
  const { response, error } = await write(2);
  expect(response.status).toBe(503);
  expect(error?.error.code).toBe("lease_lost");
  expect(error?.error.message).toMatch(
    /another server took it over.*if anything, stands, and nothing after it was committed: read the log on that server/,
  );
  expect(error?.error.recorded).toBeUndefined();
  expect(seen[0]).toBeInstanceOf(LeaseLostError);
  expect(stored).toBe(1);
  expect(db.prepare("SELECT count(*) AS n FROM events").get()).toEqual({ n: 1 });
});

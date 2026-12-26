// A connection lost at a write's COMMIT (the review of card GV21), on embedded
// Postgres through a proxy that resets the client's connection there, after
// the server applied the commit or before it saw it, and leaves the server up
// or down. A lost connection is no failure of the store: nothing is appended
// that says so, on the connection made again, and the error the caller gets is
// the one that says what is known of the commit, never the one a later attempt
// to record something met.
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { type Db, DbConnectionLostError } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { allEvents } from "../../src/events.ts";
import { itemById } from "../../src/items.ts";
import { createPlane, type Plane } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";
import { type PgProxy, pgProxy } from "./pg-proxy.ts";

const url = postgresUrl();
const AT = "2026-12-25T09:00:00Z";
const LATER = "2026-12-25T09:30:00Z";
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:ops"],
  source: "user",
};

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

const ID = "01970000-0000-7000-8000-000000000001";
const WORDS = "the pager rotates on fridays";

function note(content: string, scope = "team:ops", version = 1): MemoryItem {
  return {
    id: ID,
    class: "semantic",
    scope,
    owner: DANA.id,
    content,
    provenance: { kind: "user", ref: "gv21", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A plane whose log is reached through the proxy, and a handle of the same log beside it. */
async function behindProxy(): Promise<{ plane: Plane; proxy: PgProxy; direct: Db; db: Db }> {
  const proxy = await pgProxy(url as string);
  proxies.push(proxy);
  const schema = freshSchema();
  const direct = openInSchema(url as string, schema);
  migrate(direct);
  const db = openInSchema(proxy.url, schema, { timeoutMs: 2_000 });
  opened.push(db, direct);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  return { plane, proxy, direct, db };
}

/** What a call that must fail threw. */
async function thrown(call: Promise<unknown>): Promise<unknown> {
  return call.then(
    (r) => {
      throw new Error(`the call answered: ${JSON.stringify(r)}`);
    },
    (e: unknown) => e,
  );
}

/** The operations whose commit is cut: what runs before, the call, and what the log then holds if it was applied. */
const OPERATIONS: {
  name: string;
  before(p: Plane): Promise<unknown>;
  call(p: Plane): Promise<unknown>;
  op: string;
}[] = [
  {
    name: "Plane.write",
    before: async () => undefined,
    call: (p) => p.write(DANA, note(WORDS), AT),
    op: "write",
  },
  {
    name: "Plane.promote",
    // A candidate its owner accepts.
    before: (p) =>
      p.write(DANA, { ...note(WORDS, "person:dana"), status: "candidate" } as MemoryItem, AT),
    call: (p) => p.promote(DANA, ID, "person:dana", LATER, { review: true }),
    op: "promote",
  },
  {
    name: "Plane.changeGrants",
    before: (p) => p.write(DANA, note(WORDS), AT),
    call: (p) =>
      p.changeGrants(
        DANA,
        ID,
        {
          add: [
            { to: "person:eve", class: "semantic", expires: "2027-01-01T00:00:00Z", mode: "read" },
          ],
        },
        LATER,
      ),
    op: "update",
  },
];

describe.skipIf(url === undefined)("a connection lost at a write's COMMIT", () => {
  for (const o of OPERATIONS)
    for (const after of ["up", "down"] as const) {
      test(`${o.name}, the commit applied and the server ${after}: one event, the outcome not known, nothing said of the store`, async () => {
        const { plane, proxy, direct } = await behindProxy();
        await o.before(plane);
        const before = allEvents(direct).length;
        await proxy.cutAtCommit({ text: WORDS, applied: true, after });
        const e = await thrown(o.call(plane));
        expect(proxy.cuts()).toBe(1);
        expect(e).toBeInstanceOf(DbConnectionLostError);
        expect((e as DbConnectionLostError).in_doubt).toBe(true);
        proxy.heal();
        const events = allEvents(direct).slice(before);
        // The commit was applied: its own events (a promotion that makes a new
        // version also retires the old one), every one an allow.
        expect(events[0]).toMatchObject({ op: o.op, decision: "allow" });
        expect(events.filter((x) => x.decision !== "allow")).toEqual([]);
        expect(events.filter((x) => x.op === o.op)).toHaveLength(1);
        expect(itemById(direct, events[0]?.item_id as string)?.status).toBe("active");
      }, 60_000);

      test(`${o.name}, lost before the server saw the commit and the server ${after}: no event, the outcome not known all the same, and the next call lands`, async () => {
        const { plane, proxy, direct } = await behindProxy();
        await o.before(plane);
        const before = allEvents(direct).length;
        // The COMMIT never reaches the server; the client had sent it, so it
        // cannot tell this from the case above.
        await proxy.cutAtCommit({ text: WORDS, applied: false, after });
        const e = await thrown(o.call(plane));
        expect(e).toBeInstanceOf(DbConnectionLostError);
        expect((e as DbConnectionLostError).in_doubt).toBe(true);
        proxy.heal();
        expect(allEvents(direct)).toHaveLength(before);
        // The next call connects again and lands.
        await o.call(plane);
        expect(allEvents(direct).slice(before)[0]).toMatchObject({ op: o.op, decision: "allow" });
      }, 60_000);
    }

  test("lost before the COMMIT was sent, it is not in doubt, and nothing is recorded", async () => {
    const { plane, proxy, direct } = await behindProxy();
    // The transaction's begin meets a server that has gone.
    proxy.down();
    const e = await thrown(plane.write(DANA, note(WORDS), AT));
    expect(e).toBeInstanceOf(DbConnectionLostError);
    expect((e as DbConnectionLostError).in_doubt).toBe(false);
    proxy.heal();
    expect(allEvents(direct)).toEqual([]);
  }, 60_000);

  test("a store that fails while the log cannot be reached: the store's error stands", async () => {
    const { proxy, direct, db } = await behindProxy();
    const adapter = createFakeAdapter();
    const plane = createPlane({
      db,
      adapter: {
        ...adapter,
        write: async () => {
          proxy.down();
          throw new Error("disk full");
        },
      },
      policy: loadPreset("medium"),
      newId: () => "01980000-0000-7000-8000-0000000000aa",
    });
    expect(await thrown(plane.write(DANA, note(WORDS), AT))).toMatchObject({
      message: "disk full",
    });
    proxy.heal();
    expect(allEvents(direct)).toEqual([]);
  }, 60_000);
});

// Card CDEL: adoption's purge deletes a leftover erased record only while the
// store still holds the bytes the purge refused, through the contract's
// conditional delete (Adapter.deleteIf, ADR 0059), on two handles of one log
// and one store, on SQLite and embedded Postgres.
//
// Card ERASE-RES left a window two store calls long between the purge's
// re-read and its delete (its verification's probes P1 and P2): an edit the
// person made there was deleted with no event naming it, and an edit another
// handle adopted there was lost from the store and retracted by the next
// adoption. On a store with a conditional delete both edits survive; on a
// store without one the purge falls back to the re-read, and the window is
// pinned here as that store's known limit.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import {
  type Adapter,
  type ConditionalDeleteOutcome,
  recordDigest,
  type StoreRef,
} from "../../../src/adapter.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents, appendEvent, eventsByItem } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { PURGE_CLAUSE } from "../../../src/plane/adopt.ts";
import {
  type Actor,
  adoptStoreItems,
  createPlane,
  offboard,
  type PlaneDeps,
} from "../../../src/plane.ts";
import { STORE_FAILURE_ID } from "../../../src/policy/evaluate.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { id, item } from "./helpers.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const twin = () => parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml");
const AT = "2026-12-03T10:00:00Z";
const LATER = "2026-12-03T11:00:00Z";
const PERSON = "person:dana";
const SECRET = "Dana's sister is Mira.";
const EDIT = "Dana moved to Porto, keep this.";

const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const hr: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", PERSON],
  source: "user",
};

interface Pause {
  arrived: Promise<void>;
  release(): void;
}

/**
 * One handle's view of the shared store. `pause("remove")` holds the next
 * removal (a delete, or a conditional delete) just before it reaches the
 * store; `pause("list")` holds a listing just after it. Every conditional
 * delete's expected digest is kept in `expected`.
 */
function pausable(store: Adapter) {
  const armed = new Map<string, { arrive: () => void; gate: Promise<void> }>();
  const expected: string[] = [];
  const at = async (key: string) => {
    const hold = armed.get(key);
    if (!hold) return;
    armed.delete(key);
    hold.arrive();
    await hold.gate;
  };
  const inner = store.deleteIf?.bind(store);
  const adapter: Adapter = Object.assign(Object.create(store) as Adapter, {
    delete: async (ref: StoreRef) => {
      await at("remove");
      await store.delete(ref);
    },
    deleteIf: inner
      ? async (ref: StoreRef, digest: string): Promise<ConditionalDeleteOutcome> => {
          expected.push(digest);
          await at("remove");
          return inner(ref, digest);
        }
      : undefined,
    list: async (scope: string) => {
      const listed = await store.list(scope);
      await at("list");
      return listed;
    },
  });
  const pause = (point: "remove" | "list"): Pause => {
    let arrive = () => {};
    let release = () => {};
    const arrived = new Promise<void>((r) => {
      arrive = r;
    });
    const gate = new Promise<void>((r) => {
      release = r;
    });
    armed.set(point, { arrive, gate });
    return { arrived, release };
  };
  return { adapter, pause, expected };
}

/** The store as the offboarding sees it: item 1's record found nowhere (a moved folder), its bytes kept. */
function moved(store: Adapter): Adapter {
  const hidden = (r: StoreRef) => r.key === id(1);
  return Object.assign(Object.create(store) as Adapter, {
    read: async (r: StoreRef) => (hidden(r) ? undefined : store.read(r)),
    delete: async (r: StoreRef) => (hidden(r) ? undefined : store.delete(r)),
    deleteIf: store.deleteIf
      ? async (r: StoreRef, digest: string) =>
          hidden(r) ? "absent" : (store.deleteIf as NonNullable<Adapter["deleteIf"]>)(r, digest)
      : undefined,
  });
}

function setup(backend: Backend, conditional: boolean) {
  const [mine, theirs] = backend.pair();
  migrate(mine);
  const store = createFakeAdapter({ history: false, deleteIf: conditional });
  const a = pausable(store);
  const b = pausable(store);
  let n = 0;
  const policy = twin();
  const depsMine: PlaneDeps = {
    db: mine,
    adapter: a.adapter,
    policy,
    newId: () => id(800_000 + ++n),
  };
  const depsTheirs: PlaneDeps = {
    db: theirs,
    adapter: b.adapter,
    policy,
    newId: () => id(700_000 + ++n),
  };
  return { mine, theirs, store, a, b, depsMine, depsTheirs };
}
type Env = ReturnType<typeof setup>;

const ref = (env: Env): StoreRef => ({ adapter: env.store.name, key: id(1) });
const personItem = (n: number, content: string) =>
  item(n, { scope: PERSON, owner: PERSON, content });

/** Item 1 written by Dana, then her offboarding, which finds its record nowhere and leaves the bytes. */
async function leftover(env: Env) {
  const w = await createPlane(env.depsMine).write(dana, personItem(1, SECRET), AT);
  expect(w.event.decision).toBe("allow");
  const report = await offboard(
    { ...env.depsMine, adapter: moved(env.store) },
    hr,
    { person: PERSON, roles: [] },
    AT,
  );
  expect(report.erased.not_found_in_store.flatMap((r) => r.items)).toEqual([id(1)]);
  expect((await env.store.read(ref(env)))?.content).toBe(SECRET);
}

forEachBackend((backend) => {
  describe("card CDEL: the purge deletes only the bytes it refused", () => {
    test("probe P1: an edit made between the purge's check and its delete survives, and the next adoption adopts it", async () => {
      const env = setup(backend, true);
      await leftover(env);
      const removing = env.a.pause("remove");
      const purging = adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      await removing.arrived;
      await env.store.write(personItem(1, EDIT));
      removing.release();
      const r = await purging;
      expect(r).toMatchObject({ denied: 1, deferred: 1 });
      expect(r.denials[0]?.reason).toContain(PURGE_CLAUSE);
      expect((await env.store.read(ref(env)))?.content).toBe(EDIT);
      const next = await adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      expect(next).toMatchObject({ allowed: 1, denied: 0 });
      expect(itemById(env.mine, id(1))).toMatchObject({ content: EDIT, status: "active" });
    });

    test("probe P2: an edit another handle lists before the delete and adopts after it stays in the store and is never retracted", async () => {
      const env = setup(backend, true);
      await leftover(env);
      const removing = env.a.pause("remove");
      const purging = adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      await removing.arrived;
      await env.store.write(personItem(1, EDIT));
      const theirsListed = env.b.pause("list");
      const theirs = adoptStoreItems(env.depsTheirs, dana, PERSON, LATER);
      await theirsListed.arrived;
      removing.release();
      expect(await purging).toMatchObject({ denied: 1, deferred: 1 });
      theirsListed.release();
      expect(await theirs).toMatchObject({ allowed: 1 });
      expect((await env.store.read(ref(env)))?.content).toBe(EDIT);
      expect(itemById(env.mine, id(1))).toMatchObject({ content: EDIT, status: "active" });
      const next = await adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      expect(next).toMatchObject({ unchanged: 1, denied: 0, retired: 0 });
      expect(eventsByItem(env.mine, id(1)).map((e) => e.policy_id)).not.toContain(
        "engram/adopt/retract",
      );
    });

    test("the purge asks the store to delete exactly the record it refused, by its digest", async () => {
      const env = setup(backend, true);
      await leftover(env);
      const listed = (await env.store.list(PERSON)).find((i) => i.id === id(1)) as MemoryItem;
      const r = await adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      expect(r).toMatchObject({ denied: 1, deferred: 0 });
      expect(env.a.expected).toEqual([recordDigest(listed)]);
      expect(await env.store.read(ref(env))).toBeUndefined();
    });

    test("known limit, a store with no conditional delete: the re-read leaves the window, and an edit made in it is deleted with no event", async () => {
      const env = setup(backend, false);
      expect(env.store.deleteIf).toBeUndefined();
      await leftover(env);
      const removing = env.a.pause("remove");
      const purging = adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      await removing.arrived;
      await env.store.write(personItem(1, EDIT));
      removing.release();
      expect(await purging).toMatchObject({ denied: 1, deferred: 0 });
      expect(await env.store.read(ref(env))).toBeUndefined();
    });

    test("review CDEL-3: a record edited, adopted elsewhere, then written back to the refused bytes before the delete: the adopted version is written back", async () => {
      const env = setup(backend, true);
      await leftover(env);
      const refused = (await env.store.read(ref(env))) as MemoryItem;
      const removing = env.a.pause("remove");
      const purging = adoptStoreItems(env.depsMine, dana, PERSON, LATER);
      await removing.arrived;
      await env.store.write(personItem(1, EDIT));
      expect(await adoptStoreItems(env.depsTheirs, dana, PERSON, LATER)).toMatchObject({
        allowed: 1,
      });
      // The refused bytes again: the conditional delete matches and deletes them.
      await env.store.write(refused);
      removing.release();
      expect(await purging).toMatchObject({ denied: 1, deferred: 1 });
      expect((await env.store.read(ref(env)))?.content).toBe(EDIT);
      expect(itemById(env.mine, id(1))).toMatchObject({ content: EDIT, status: "active" });
      expect(await adoptStoreItems(env.depsMine, dana, PERSON, LATER)).toMatchObject({
        unchanged: 1,
        retired: 0,
      });
    });

    test("review CDEL-4: the plane comes to hold the record's ref between the refusal and the purge: the check under the lock keeps it", async () => {
      const env = setup(backend, true);
      await leftover(env);
      // Another handle records a team item at the record's ref once the
      // refusal is in the log, before the purge's check (fixture events, as
      // erasure-gaps.test.ts's ref guard builds one).
      let armed = true;
      const base = env.mine;
      const db: Db = {
        dialect: base.dialect,
        exec: (sql) => base.exec(sql),
        prepare: (sql) => base.prepare(sql),
        transaction<T>(fn: () => T): T {
          if (
            armed &&
            eventsByItem(base, id(1)).some((e) => e.policy_id === "engram/adopt/erased")
          ) {
            armed = false;
            const team = item(50, {
              scope: "team:x",
              owner: PERSON,
              content: SECRET,
              store_ref: ref(env),
            });
            appendEvent(base, {
              id: id(990_050),
              ts: AT,
              op: "write",
              item_id: team.id,
              actor: hr.id,
              scope_from: null,
              scope_to: "team:x",
              decision: "allow",
              reason: "fixture: a team item takes the ref after the refusal",
              policy_id: "cdel/fixture",
              item: team,
              schema_version: 1,
            });
          }
          return base.transaction(fn);
        },
        close: () => base.close(),
      };
      const r = await adoptStoreItems({ ...env.depsMine, db }, dana, PERSON, LATER);
      expect(armed).toBe(false);
      expect(r).toMatchObject({ denied: 1, deferred: 1 });
      expect((await env.store.read(ref(env)))?.content).toBe(SECRET);
    });

    test("review CDEL-11: a store that lists a record otherwise than it reads it never matches, and one event says so, once", async () => {
      const env = setup(backend, true);
      await leftover(env);
      const TIED = "2020-01-01T00:00:00.000Z";
      // A store whose list derives valid_from (and says so) while its read
      // and its conditional delete see the stored one.
      const skewed: Adapter = Object.assign(Object.create(env.store) as Adapter, {
        list: async (scope: string) =>
          (await env.store.list(scope)).map((i) => ({ ...i, valid_from: TIED }) as MemoryItem),
        derivedFields: () => ["valid_from"] as (keyof MemoryItem)[],
      });
      const deps = { ...env.depsMine, adapter: skewed };
      const r = await adoptStoreItems(deps, dana, PERSON, LATER);
      expect(r).toMatchObject({ denied: 1, deferred: 1 });
      const last = eventsByItem(env.mine, id(1)).at(-1);
      expect(last).toMatchObject({ decision: "deny", policy_id: STORE_FAILURE_ID });
      expect(last?.reason).toMatch(/lists and reads a record differently never matches/);
      expect((await env.store.read(ref(env)))?.content).toBe(SECRET);
      const n = allEvents(env.mine).length;
      await adoptStoreItems(deps, dana, PERSON, LATER);
      expect(allEvents(env.mine)).toHaveLength(n);
    });
  });

  test("review V-5: a record that changed during the conditional delete and changed back before the purge reads it is no store failure", async () => {
    const env = setup(backend, true);
    await leftover(env);
    const refused = (await env.store.read(ref(env))) as MemoryItem;
    // The person edits the record while the store compares, and restores it after.
    const flicker: Adapter = Object.assign(Object.create(env.store) as Adapter, {
      deleteIf: async (r: StoreRef, expected: string) => {
        await env.store.write(personItem(1, EDIT));
        const done = await (env.store.deleteIf as NonNullable<Adapter["deleteIf"]>)(r, expected);
        await env.store.write(refused);
        return done;
      },
    });
    const r = await adoptStoreItems({ ...env.depsMine, adapter: flicker }, dana, PERSON, LATER);
    expect(r).toMatchObject({ denied: 1, deferred: 1 });
    expect(eventsByItem(env.mine, id(1)).map((e) => e.policy_id)).not.toContain(STORE_FAILURE_ID);
    // The next adoption deletes it.
    await adoptStoreItems(env.depsMine, dana, PERSON, LATER);
    expect(await env.store.read(ref(env))).toBeUndefined();
  });
});

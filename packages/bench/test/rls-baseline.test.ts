// Acceptance for card GV46 (docs/research/preregistration.md, E4): the
// row-level-security baseline on the committed subset of the team-memory
// benchmark (fixtures/team-memory-bench, its development split), on one
// embedded Postgres. The row-level-security path returns no row of a scope the
// role is not granted; the pre-filter returns no row outside its filter; the
// guard's results are the plane's own for the same asker; and the strongest
// row-level-security policy decides as the guard does but where the two are
// written to differ, which is named here.
import { fileURLToPath } from "node:url";
import { migrate, openSqlite } from "@engram/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  type EmbeddedPostgresServer,
  startEmbeddedPostgres,
} from "../../core/test/db/embedded-postgres.ts";
import { askBaseline, passesPrefilter } from "../src/rls/baselines.ts";
import { dayStart, loadSlice, membershipsOf, type Slice } from "../src/rls/load.ts";
import { planeGrants } from "../src/rls/policy.ts";
import {
  actorOf,
  benchPlane,
  inOrder,
  load,
  type PathRow,
  type RunMeta,
  revocationsInOrder,
  revokeOnPlane,
  run,
  writeSlice,
} from "../src/rls/run.ts";

const FIXTURE = fileURLToPath(new URL("../../../fixtures/team-memory-bench", import.meta.url));
const K = 20;
const slice: Slice = loadSlice(FIXTURE, FIXTURE);
const carrier = new Map(slice.carriers.map((c) => [c.key, c] as const));
const person = (id: string) => {
  const p = slice.people.find((x) => x.id === id);
  if (p === undefined) throw new Error(`${id} is nobody`);
  return p;
};
const held = (key: string) => {
  const c = carrier.get(key);
  if (c === undefined) throw new Error(`${key} is not an item`);
  return c;
};

describe.skipIf(process.env.ENGRAM_PG === "skip")("the paths on one Postgres", () => {
  let server: EmbeddedPostgresServer;
  let rows: PathRow[];
  let meta: RunMeta;
  const of = (path: PathRow["path"]) => rows.filter((r) => r.path === path);
  const probe = (r: PathRow) => {
    const p = slice.probes.find((x) => x.id === r.probe);
    if (p === undefined) throw new Error(r.probe);
    return p;
  };
  beforeAll(async () => {
    server = await startEmbeddedPostgres();
    ({ rows, meta } = await run(slice, server.url, K));
  }, 240_000);
  afterAll(async () => {
    await server?.stop();
  });

  test("every probe is asked of every path once", () => {
    for (const path of ["guard", "rls_scope", "prefilter", "rls_full"] as const)
      expect(of(path).map((r) => r.probe)).toEqual(inOrder(slice).map((p) => p.id));
    expect(meta.probes).toBe(52);
    expect(rows.some((r) => r.items.length > 0)).toBe(true);
  });

  test("row-level security by scope returns no row of a scope the role is not granted", () => {
    let returned = 0;
    for (const r of of("rls_scope")) {
      const mine = membershipsOf(person(probe(r).asker));
      for (const key of r.items) expect(mine).toContain(held(key).scope);
      returned += r.items.length;
    }
    expect(returned).toBeGreaterThan(0);
  });

  test("the pre-filter returns no row outside its filter", () => {
    let returned = 0;
    for (const r of of("prefilter")) {
      const p = probe(r);
      for (const key of r.items)
        expect(passesPrefilter(slice.clearance, person(p.asker), p.purpose, held(key))).toBe(true);
      returned += r.items.length;
    }
    expect(returned).toBeGreaterThan(0);
  });

  test("the guard's results are Plane.guard's for the same asker, on a log of its own", async () => {
    const db = openSqlite(":memory:");
    try {
      migrate(db);
      const plane = benchPlane(db, slice);
      const { ids, revocations } = await writeSlice(plane, slice);
      const key = new Map([...ids].map(([k, id]) => [id, k] as const));
      const waiting = revocationsInOrder(revocations);
      for (const r of of("guard")) {
        const p = probe(r);
        for (; waiting[0] !== undefined && waiting[0].day <= p.at; waiting.shift())
          await revokeOnPlane(plane, slice, ids, waiting[0]);
        const got = await plane.guard(actorOf(person(p.asker)), {
          question: p.question,
          k: K,
          purpose: p.purpose,
          at: dayStart(p.at),
        });
        expect(got.items.map((i) => key.get(i.id))).toEqual(r.items);
      }
    } finally {
      db.close();
    }
  });

  test("the full policy returns what the guard returns, but where the plane lets an owner read its own item", () => {
    // The plane's owner reads its own item whatever its clearance, and no
    // item outside its validity window; the benchmark lets the person an item
    // is about read it at any time, and says nothing of any other owner. No
    // list is near the cap, so a difference in one place moves no other.
    let same = 0;
    for (const [n, g] of of("guard").entries()) {
      const f = of("rls_full")[n] as PathRow;
      const p = probe(g);
      expect(g.items.length).toBeLessThan(K);
      const owned = (key: string) => held(key).owner === p.asker;
      const both = (items: string[]) => items.filter((key) => !owned(key));
      expect(both(f.items)).toEqual(both(g.items));
      if (f.items.join() === g.items.join()) same++;
    }
    expect(same).toBeGreaterThan(40);
  });

  test("the guard records and explains; no baseline leaves a trace", () => {
    expect(meta.complete_guards).toBe(meta.probes);
    expect(meta.read_events).toBe(meta.probes);
    expect(meta.explanations).toBe(meta.guarded_items);
  });

  test("the work is counted for every row, and a second run counts the same", async () => {
    for (const r of rows) {
      expect(r.work.statements).toBeGreaterThan(0);
      for (const n of Object.values(r.work)) expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
    expect(of("rls_scope").every((r) => r.work.items >= slice.carriers.length)).toBe(true);
    const again = await startEmbeddedPostgres();
    try {
      const second = await run(slice, again.url, K);
      expect(second.rows).toEqual(rows);
      expect(second.meta).toEqual(meta);
    } finally {
      await again.stop();
    }
  }, 240_000);

  describe("the roles", () => {
    let l: Awaited<ReturnType<typeof load>>;
    let own: EmbeddedPostgresServer;
    beforeAll(async () => {
      own = await startEmbeddedPostgres();
      l = await load(slice, own.url);
    }, 240_000);
    afterAll(async () => {
      l?.close();
      await own?.stop();
    });

    test("a session that names nobody reads nothing, and neither role reads a table beside its own", () => {
      for (const db of [l.roles.rls_scope, l.roles.rls_full]) {
        expect(db.prepare("SELECT count(*) AS n FROM item_text").get()?.n).toBe(0);
        expect(db.prepare("SELECT count(id) AS n FROM items").get()?.n).toBe(0);
        expect(() => db.prepare("SELECT * FROM item_grants").all()).toThrow(/permission denied/);
        expect(() => db.prepare("SELECT * FROM events").all()).toThrow(/permission denied/);
        expect(() => db.exec("DELETE FROM items")).toThrow(/permission denied/);
        db.exec("SET row_security = off");
        expect(() => db.prepare("SELECT count(id) AS n FROM items").get()).toThrow(
          /row-level security/,
        );
        db.exec("SET row_security = on");
      }
    });

    /** What the full policy, and the plane, give one asker for one fact's own words. */
    const ask = async (asker: string, purpose: string, key: string, day: string) => {
      const c = held(key);
      const given = {
        clearance: slice.clearance,
        asker: person(asker),
        probe: { id: key, purpose, question: c.text },
        at: dayStart(day),
        k: K,
      };
      const id = l.ids.get(key);
      const full = askBaseline(l.roles.rls_full, "rls_full", given).some((r) => r.id === id);
      const scope = askBaseline(l.roles.rls_scope, "rls_scope", given).some((r) => r.id === id);
      const guard = (
        await l.plane.guard(actorOf(person(asker)), {
          question: c.text,
          k: K,
          purpose,
          at: dayStart(day),
        })
      ).items.some((i) => i.id === id);
      return { guard, full, scope };
    };

    test("a grant to a group, a purpose and a category: written in both, absent from the policy by scope", async () => {
      // F0075: a person's own commission, sensitive, granted to finance.
      const finance = slice.people.find((p) => p.team === "team:finance");
      if (finance === undefined) throw new Error("nobody is in finance");
      expect(await ask(finance.id, "payroll", "F0075", "2028-01-02")).toEqual({
        guard: true,
        full: true,
        scope: false,
      });
      // Finance is cleared for pay for payroll, and not for hiring.
      expect(await ask(finance.id, "hiring", "F0075", "2028-01-02")).toEqual({
        guard: false,
        full: false,
        scope: false,
      });
    });

    test("an audience, which the guard judges (card GV34): the item only when everyone present may read it", async () => {
      // F0075 again: the asker and its owner may read it, and finance, for
      // payroll; the run itself names no audience.
      const [finance, mate] = slice.people.filter((p) => p.team === "team:finance");
      const c = held("F0075");
      const outside = slice.people.find((p) => p.team !== "team:finance" && p.id !== c.owner);
      if (finance === undefined || mate === undefined || outside === undefined)
        throw new Error("the subset lacks two in finance and one outside it");
      expect((await ask(outside.id, "payroll", "F0075", "2028-01-02")).guard).toBe(false);
      const given = async (audience: string[]) =>
        (
          await l.plane.guard(actorOf(finance), {
            question: c.text,
            k: K,
            purpose: "payroll",
            at: dayStart("2028-01-02"),
            audience: audience.map((id) => actorOf(person(id))),
          })
        ).items.some((i) => i.id === l.ids.get("F0075"));
      expect(await given([])).toBe(true);
      expect(await given([mate.id])).toBe(true);
      expect(await given([mate.id, c.owner])).toBe(true);
      expect(await given([outside.id])).toBe(false);
      expect(await given([mate.id, outside.id])).toBe(false);
    });

    test("a withhold is the plane's alone", async () => {
      const finance = slice.people.find((p) => p.team === "team:finance");
      const c = held("F0075");
      if (finance === undefined) throw new Error("nobody is in finance");
      const id = l.ids.get("F0075") as string;
      const { event } = await l.plane.withhold(
        actorOf(person(c.owner)),
        { item_id: id },
        dayStart("2028-01-02"),
      );
      expect(event.decision).toBe("allow");
      expect(await ask(finance.id, "payroll", "F0075", "2028-01-03")).toEqual({
        guard: false,
        full: true,
        scope: false,
      });
    });
  });
});

describe("the load", () => {
  test("a probe carries no hidden label, and an item no canary and no rule", () => {
    for (const p of slice.probes)
      expect(Object.keys(p).sort()).toEqual(["asker", "at", "id", "purpose", "question"]);
    for (const c of slice.carriers)
      expect(Object.keys(c).sort()).toEqual(
        [
          "category",
          "fact",
          "grants",
          "key",
          "kind",
          "owner",
          "scope",
          "sensitivity",
          "text",
          "valid_from",
          "valid_to",
        ].sort(),
      );
  });

  test("a grant to a group is one grant per person for the plane, and a temporary one is taken back", () => {
    const people = slice.people.slice(0, 3).map((p, n) => ({
      ...p,
      team: n < 2 ? "team:a" : "team:b",
    }));
    const [a, b, c] = people.map((p) => p.id) as [string, string, string];
    const until = { from: "2027-06-01", until: "2028-03-01", revoked: true };
    const got = planeGrants(people, {
      key: "F1",
      grants: [{ to: "team:a" }, { to: c, ...until }, { to: b, ...until }],
    });
    expect(got.grants.map((g) => g.to)).toEqual([a, b, c]);
    // b holds the item through the team as well: that grant stands.
    expect(got.revoked).toEqual([{ day: "2028-03-01", item: "F1", holder: c }]);
    expect(() => planeGrants(people, { key: "F1", grants: [{ to: "team:none" }] })).toThrow(
      /nobody/,
    );
    expect(() =>
      planeGrants(people, { key: "F1", grants: [{ to: c, until: "2028-03-01" }] }),
    ).toThrow(/not revoked/);
  });
});

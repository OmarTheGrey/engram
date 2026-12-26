// Card GV21's third review (B2), at the plane: what a call had recorded before
// the log's database went away is known to the error that ends it, and an act
// whose commit was answered is never told as failed. The routes are held to it
// one by one in packages/server/test/after-commit.test.ts; here the batch acts,
// whose entries word each step's failure, and the record itself.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { type Db, DbConnectionLostError } from "../../../src/db/db.ts";
import { outsideLanding, toldOf, withLanding } from "../../../src/db/landed.ts";
import { LeaseLostError } from "../../../src/db/lease.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { inLanding, logUnavailableWords, lostStepWords } from "../../../src/db/unavailable.ts";
import { allEvents, appendEvent } from "../../../src/events.ts";
import { ingestRef } from "../../../src/ingest.ts";
import { itemById } from "../../../src/items.ts";
import { acceptBatch, planBatch, rejectBatch } from "../../../src/plane/approvals.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import { importedWrite } from "../../../src/portable.ts";
import type { Policy } from "../../../src/schema.ts";

const AT = "2026-12-25T09:00:00Z";
const DANA: Actor & { source: "user" } = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const id = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const lost = (doubt = false) =>
  new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432", doubt);

/** A log whose next statement fails once, just after the next transaction `when` says to. */
function cutting(when: (real: Db) => number) {
  const real = openSqlite(":memory:");
  migrate(real);
  const state = { armed: false, away: false };
  let depth = 0;
  const alive = () => {
    if (!state.away) return;
    state.away = false;
    throw lost();
  };
  const db: Db = {
    ...real,
    prepare(sql) {
      const s = real.prepare(sql);
      return {
        run: (...p) => {
          alive();
          return s.run(...p);
        },
        get: (...p) => {
          alive();
          return s.get(...p);
        },
        all: (...p) => {
          alive();
          return s.all(...p);
        },
      };
    },
    transaction: (fn, options) => {
      alive();
      const before = depth === 0 ? when(real) : 0;
      depth++;
      try {
        const out = real.transaction(fn, options);
        if (depth === 1 && state.armed && when(real) > before) {
          state.armed = false;
          state.away = true;
        }
        return out;
      } finally {
        depth--;
      }
    },
  };
  return { real, db, state };
}

async function batch(act: "accept" | "reject") {
  const decided = (real: Db) =>
    allEvents(real).filter((e) =>
      act === "accept"
        ? e.op === "promote" && e.decision === "allow"
        : e.policy_id === "engram/approval/refused",
    ).length;
  const { real, db, state } = cutting(decided);
  let n = 0;
  const policy = {
    ...loadPreset("medium"),
    approval: { routes: [{ scope: "person", approvers: ["owner"] }] },
  } as Policy;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  };
  const plane = createPlane(deps);
  for (const k of [1, 2]) {
    const { actor, item } = importedWrite(
      DANA,
      {
        class: "semantic",
        content: `Dana reads the changelog, note ${k}.`,
        confidence: 0.7,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        status: "active",
        provenance: { kind: "user" },
        ref: ingestRef({
          batch: "b1",
          source: "codex",
          sha256: "a".repeat(64),
          locator: `file:s.jsonl/line:${k}`,
        }),
      } as never,
      { id: id(k), scope: "person:dana", lineage: [] },
    );
    await plane.write(actor, item, AT);
  }
  const { will: planned } = planBatch(deps, DANA, { batch: "b1" }, AT);
  state.armed = true;
  const done = await (act === "accept"
    ? acceptBatch(plane, deps, DANA, { batch: "b1", planned }, AT)
    : rejectBatch(plane, deps, DANA, { batch: "b1", planned, reason: "not now" }, AT)
  ).catch((e: unknown) => e as Error);
  return {
    done,
    statuses: [1, 2].map((k) => itemById(real, id(k))?.status),
    decided: decided(real),
  };
}

describe("a batch act whose connection goes just after a step's commit", () => {
  test.each(["accept", "reject"] as const)(
    "%s: no entry says that a decision which stands failed",
    async (act) => {
      const { done, statuses, decided } = await batch(act);
      if (done instanceof Error) {
        // The rows' own record could not be read either: the error names what stands.
        expect((done as DbConnectionLostError).recorded.length).toBe(decided);
        return;
      }
      expect(decided).toBeGreaterThan(0);
      const landed = done.entries.filter(
        (_, k) => statuses[k] === (act === "accept" ? "active" : "retired"),
      );
      expect(landed.length).toBe(decided);
      for (const e of landed) {
        expect(e.outcome).toBe(act === "accept" ? "accepted" : "rejected");
        expect(e.event_id).not.toBeNull();
      }
      expect(JSON.stringify(done)).not.toMatch(/10\.0\.0\.5/);
    },
  );
});

describe("what a call had recorded", () => {
  const event = (n: number) =>
    ({
      id: id(n),
      ts: AT,
      op: "gate",
      item_id: null,
      actor: DANA.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: `step ${n}`,
      policy_id: "test/step",
      schema_version: 1,
    }) as Parameters<typeof appendEvent>[1];
  const log = () => {
    const db = openSqlite(":memory:");
    migrate(db);
    return db;
  };
  const failing = (call: () => void) => {
    try {
      inLanding(DANA.id, call);
    } catch (e) {
      return e as DbConnectionLostError;
    }
    throw new Error("it did not fail");
  };

  test("is what committed: not a rolled back transaction's, nor a rolled back savepoint's", () => {
    const db = log();
    const e = failing(() => {
      db.transaction(() => {
        appendEvent(db, event(1));
        try {
          db.transaction(() => {
            appendEvent(db, event(2));
            throw new Error("the savepoint's");
          });
        } catch {
          // rolled back to it
        }
        appendEvent(db, event(3));
      });
      try {
        db.transaction(() => {
          appendEvent(db, event(4));
          throw new Error("the transaction's");
        });
      } catch {
        // rolled back
      }
      throw lost();
    });
    expect(e.recorded).toEqual([id(1), id(3)]);
    expect(allEvents(db).map((x) => x.id)).toEqual([id(1), id(3)]);
  });

  test("a call inside another is told its own part, and the outer call the whole", () => {
    const db = log();
    let inner: readonly string[] = [];
    const e = failing(() => {
      appendEvent(db, event(1));
      try {
        inLanding(DANA.id, () => {
          appendEvent(db, event(2));
          throw lost();
        });
      } catch (x) {
        inner = [...(x as DbConnectionLostError).recorded];
        throw x;
      }
    });
    expect(inner).toEqual([id(2)]);
    expect(e.recorded).toEqual([id(1), id(2)]);
  });

  test("two calls at once keep their own", async () => {
    const db = log();
    const call = (n: number) =>
      inLanding(DANA.id, async () => {
        await Promise.resolve();
        appendEvent(db, event(n));
        await Promise.resolve();
        throw lost();
      }).catch((e: DbConnectionLostError) => e.recorded);
    expect(await Promise.all([call(1), call(2)])).toEqual([[id(1)], [id(2)]]);
  });

  test("only the asker's own acts are told: not another's beside them, nor what an act or a sweep retired, nor the process's own record", () => {
    const db = log();
    const as = (n: number, over: object) => appendEvent(db, { ...event(n), ...over } as never);
    const all = (asker: string | undefined) => {
      let told: string[] = [];
      withLanding(asker, (l) => {
        db.transaction(() => {
          as(1, {});
          as(2, { actor: "person:sam" });
          as(3, { op: "retire", item_id: id(90), scope_to: DANA.id });
          as(4, { op: "evict", item_id: id(91), scope_to: DANA.id });
          as(5, { op: "retire", item_id: id(92), scope_to: DANA.id, decision: "deny" });
          as(6, { actor: `import:${DANA.id}` });
          outsideLanding(() => as(7, {}));
        });
        told = toldOf(l);
      });
      db.exec("DELETE FROM events");
      return told;
    };
    expect(all(DANA.id)).toEqual([id(1), id(5), id(6)]);
    expect(all("person:sam")).toEqual([id(2)]);
    // Whose call it is is not known: nothing is told.
    expect(all(undefined)).toEqual([]);
  });

  test("the plane's own sweep is one: an expired item's retirement is not named to who caused it", async () => {
    const { real, db, state } = cutting(
      (r) => allEvents(r).filter((x) => x.op === "retire").length,
    );
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    });
    const item = {
      id: id(1),
      class: "semantic",
      scope: DANA.id,
      owner: DANA.id,
      content: "a short-lived note",
      provenance: { kind: "user", ref: "x", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
      confidence: 0.9,
      valid_from: "2026-10-01T00:00:00Z",
      valid_to: null,
      ttl: 60,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    } as never;
    await plane.write(DANA, item, AT);
    state.armed = true;
    const e = await inLanding(DANA.id, async () => {
      await plane.retain(DANA, DANA.id, "2026-12-26T09:00:00Z");
      return db.prepare("SELECT 1 AS n").get();
    }).catch((x: unknown) => x as DbConnectionLostError);
    expect(itemById(real, id(1))?.status).toBe("retired");
    expect((e as DbConnectionLostError).recorded).toEqual([]);
  });

  test("outside any call nothing is kept", () => {
    const db = log();
    appendEvent(db, event(1));
    expect(withLanding(DANA.id, (l) => l.landed)).toEqual([]);
  });

  test("the words: what stands is named, nothing that stands is said not to be committed, and no address is told", () => {
    const at = (e: DbConnectionLostError | LeaseLostError, recorded: string[]) =>
      Object.assign(e, { recorded });
    const many = Array.from({ length: 8 }, (_, k) => id(k + 1));
    for (const words of [logUnavailableWords, lostStepWords]) {
      const after = words(at(lost(), [id(1)]));
      expect(after).toContain(id(1));
      expect(after).toMatch(/stands/);
      // None named: a step says it was not committed; a whole call allows for a sweep's events.
      expect(words(at(lost(), []))).toMatch(
        words === lostStepWords
          ? /it was not committed/
          : /if anything, stands, and nothing after it/,
      );
      expect(words(at(lost(true), [id(1)]))).toMatch(/not known.*stands/);
      expect(words(at(new LeaseLostError("epoch 1"), [id(1)]))).toMatch(/stands/);
      expect(words(at(lost(), many))).toMatch(/and 3 more/);
      expect(words(at(lost(), many), { ids: false })).not.toMatch(/0197|more|\d/);
      for (const e of [lost(), lost(true)])
        expect(words(at(e, many))).not.toMatch(/10\.0\.0\.5|postgres:/);
    }
    expect(lostStepWords(at(lost(), [id(1)]))).not.toMatch(/not committed/);
    expect(logUnavailableWords(at(new DbConnectionLostError("x", false, true), []))).toMatch(
      /still working on an earlier step.*nothing of this call was done.*ask again/,
    );
  });
});

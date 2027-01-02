// Card GV59d4 (ADR 0080): how the timeline's tables of an older log are filled
// behind the answers of a process that keeps it open. A batch ends by its time
// and not by a number of events alone, so a guard that meets one waits little
// whatever the events cost to go over; its commit asks for no sync of its own
// and leaves the log's setting as it was; and one that fails is tried again,
// ever more rarely, until whatever stopped it is over.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { tempFolder } from "../../../../../scripts/test/temp.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { timeline } from "../../../src/plane/timeline.ts";
import { fillStep, startTimelineFill } from "../../../src/plane/timeline-fill.ts";
import { clearTimeline, fillTimeline, timelineGap } from "../../../src/plane/timeline-table.ts";
import { forEachBackend } from "../../db/backends.ts";
import { at, DANA, POLICY, planeOn } from "../../helpers/whole-log.ts";
import { id, item } from "./helpers.ts";

/** A log of `events` lints after a few writes, its tables empty, as one an older Engram wrote. */
async function older(db: Db, events: number): Promise<Db> {
  migrate(db);
  const { plane } = planeOn(db);
  for (const n of [1, 2])
    await plane.write(DANA, item(n, { scope: "team:x", owner: DANA.id }), at(n));
  const last = db.prepare("SELECT seq, body FROM events ORDER BY seq DESC LIMIT 1").get();
  const from = Number(last?.seq) + 1;
  const { item: _, ...body } = JSON.parse(String(last?.body));
  const add = db.prepare(
    "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, 'lint', NULL, ?, NULL, 'team:x', 'allow', ?)",
  );
  db.transaction(() => {
    for (let k = 0; k < events; k++) {
      const one = {
        ...body,
        seq: from + k,
        id: id(50_000 + k),
        op: "lint",
        item_id: null,
        decision: "allow",
      };
      add.run(
        from + k,
        one.id,
        DANA.id,
        JSON.stringify({ ...one, scope_from: null, scope_to: "team:x" }),
      );
    }
    db.prepare("UPDATE projection_head SET seq = ?, event_id = ?").run(
      from + events - 1,
      id(50_000 + events - 1),
    );
  });
  clearTimeline(db);
  return db;
}

/** `db`, with some of what it does done otherwise. */
const altered = (db: Db, by: Partial<Record<keyof Db, unknown>>): Db =>
  new Proxy(db, {
    get: (on, name) => {
      if (Object.hasOwn(by, name)) return by[name as keyof Db];
      const value = Reflect.get(on, name) as unknown;
      return typeof value === "function" ? value.bind(on) : value;
    },
  });

test("a log that keeps no write-ahead log is filled at its own setting", async () => {
  const dir = tempFolder("engram-timeline-fill-");
  try {
    const db = openSqlite(join(dir, "engram.db"));
    await older(db, 40);
    // As on a file system with no shared memory, where SQLite keeps this mode when it is asked for WAL.
    expect(db.prepare("PRAGMA journal_mode = DELETE").get()?.journal_mode).toBe("delete");
    const setting = () => Number(db.prepare("PRAGMA synchronous").get()?.synchronous);
    expect(setting()).toBe(2);
    const during: number[] = [];
    const seen = altered(db, {
      transaction: (fn: () => unknown) =>
        db.transaction(() => {
          during.push(setting());
          return fn();
        }),
    });
    expect(fillTimeline(seen, { batch: 10, alone: true })).toBe(true);
    expect(during.length).toBeGreaterThan(3);
    expect(new Set(during)).toEqual(new Set([2]));
    expect(setting()).toBe(2);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

forEachBackend((backend) => {
  describe("a batch of the fill", () => {
    test("holds the log no longer than its time, whatever the events cost", async () => {
      const db = await older(backend.migrated(), 3000);
      // A clock that statements move: each a little, each row read some, more after a while, each commit its own.
      let now = 0;
      let slow = 0.02;
      const timed = altered(db, {
        prepare: (sql: string) => {
          const s = db.prepare(sql);
          return {
            run: (...p: never[]) => {
              now += 0.2;
              return s.run(...p);
            },
            get: (...p: never[]) => {
              now += 0.05;
              return s.get(...p);
            },
            all: (...p: never[]) => {
              const rows = s.all(...p);
              now += 0.05 + rows.length * slow;
              return rows;
            },
          };
        },
        transaction: (fn: () => unknown) => {
          const from = now;
          const out = db.transaction(fn);
          now += 2;
          held.push(now - from);
          return out;
        },
      });
      const held: number[] = [];
      fillTimeline(timed, {
        hold: 15,
        timer: () => now,
        between: (done) => {
          // The second half of the log is five times as slow to go over.
          if (done > 1500) slow = 0.1;
          return true;
        },
      });
      expect(timelineGap(db).ready).toBe(true);
      expect(Math.max(...held.slice(2))).toBeLessThanOrEqual(20);
      // And it does not creep: a batch goes over as much as its time lets it.
      expect(held.length).toBeLessThan(200);
      expect([...held].sort((a, b) => a - b)[held.length >> 1]).toBeGreaterThan(8);
      db.close();
    });

    test("goes by numbers alone where no timer is given, the same each time, and learns nothing for the timed ones", async () => {
      const walk = async () => {
        const db = await older(backend.open(), 7_000);
        const steps: number[] = [];
        const open = { within: 200, between: (done: number) => steps.push(done) > 0 };
        // An open's share, a step behind the answers, then the rest.
        expect(fillTimeline(db, open)).toBe(false);
        const first = steps.length;
        expect(fillStep(db)).toBe(true);
        const gap = timelineGap(db);
        expect(fillTimeline(db, { between: open.between })).toBe(true);
        db.close();
        return { steps, first, gap };
      };
      const once = await walk();
      expect(once.first).toBe(10);
      expect(once.steps[9]).toBe(5_000);
      expect(once.gap.scoped).toBeGreaterThan(0);
      // A timed fill between two of them, slow as can be, moves neither.
      const slow = await older(backend.open(), 300);
      let now = 0;
      fillTimeline(slow, { hold: 15, timer: () => (now += 40) });
      slow.close();
      expect(await walk()).toEqual(once);
    });

    test("asks for no sync of its own, and leaves the log's setting as it was", async () => {
      // A log in a file, which keeps a write-ahead log on SQLite.
      const [file, other] = backend.pair();
      other.close();
      const db = await older(file, 40);
      const setting = () =>
        db.dialect === "sqlite"
          ? Number(db.prepare("PRAGMA synchronous").get()?.synchronous)
          : String(db.prepare("SHOW synchronous_commit").get()?.synchronous_commit);
      const was = setting();
      expect(was).toBe(db.dialect === "sqlite" ? 2 : "on");
      const during: unknown[] = [];
      const seen = altered(db, {
        transaction: (fn: () => unknown) =>
          db.transaction(() => {
            const out = fn();
            during.push(setting());
            return out;
          }),
      });
      // One made for an answer syncs as any commit does: it may be in the transaction of an act.
      expect(fillTimeline(seen, { batch: 10 })).toBe(true);
      expect(new Set(during)).toEqual(new Set([was]));
      db.transaction(() => {
        clearTimeline(db);
        timeline({ db, policy: POLICY }, DANA, at(500), { limit: 1 });
        expect(timelineGap(db).ready).toBe(true);
        expect(setting()).toBe(was);
      });
      clearTimeline(db);
      during.length = 0;
      expect(fillTimeline(seen, { batch: 10, alone: true })).toBe(true);
      expect(new Set(during)).toEqual(new Set([db.dialect === "sqlite" ? 1 : "off"]));
      expect(setting()).toBe(was);
      // Nor does one that fails leave it otherwise.
      clearTimeline(db);
      const fails = altered(db, {
        transaction: (fn: () => unknown) =>
          db.transaction(() => {
            fn();
            throw new Error("disk full");
          }),
      });
      expect(() => fillTimeline(fails, { batch: 10, alone: true })).toThrow("disk full");
      expect(setting()).toBe(was);
      db.close();
    });
  });

  describe("the fill behind the answers", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    test("tries one that failed again, ever more rarely, and is never given up", async () => {
      vi.useRealTimers();
      const db = await older(backend.migrated(), 400);
      vi.useFakeTimers();
      let broken = true;
      const tries: number[] = [];
      const from = Date.now();
      const fill = startTimelineFill(() => {
        tries.push((Date.now() - from) / 1000);
        if (broken) throw new Error("disk full");
        return db;
      });
      await vi.advanceTimersByTimeAsync(6 * 3_600_000);
      const gaps = tries.slice(1).map((t, n) => Math.round(t - (tries[n] as number)));
      expect(gaps.slice(0, 7)).toEqual([30, 60, 120, 240, 480, 960, 1920]);
      // Once an hour from there on.
      expect(gaps.length).toBeGreaterThan(9);
      expect(new Set(gaps.slice(7))).toEqual(new Set([3600]));
      expect(timelineGap(db).ready).toBe(false);
      // What stopped it is over: the next goes on to the end.
      broken = false;
      await vi.advanceTimersByTimeAsync(3_600_000 + 60_000);
      expect(timelineGap(db).ready).toBe(true);
      // And one that fails after that begins with a short wait again.
      broken = true;
      const since = tries.length;
      await vi.advanceTimersByTimeAsync(200_000);
      const later = tries.slice(since);
      expect(Math.round((later[1] as number) - (later[0] as number))).toBe(30);
      fill.stop();
      const stopped = tries.length;
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(tries).toHaveLength(stopped);
      db.close();
    });
  });
});

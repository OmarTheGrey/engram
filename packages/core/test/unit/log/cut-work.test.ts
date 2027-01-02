// What a cut asks of its log (card GV59g; GV54 items 1 and 2), counted on
// SQLite and embedded Postgres: its statements grow with its pages and not with
// its reads or the words of its items; its files are, byte for byte before they
// are compressed, those the code before wrote; on Postgres its session is not
// taken for one that stopped, and one that did stop is still ended.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, inject, onTestFinished, test } from "vitest";
import type { Db } from "../../../src/db/db.ts";
import type { PostgresOptions } from "../../../src/db/postgres.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { onProgress } from "../../../src/progress.ts";
import { forEachBackend, freshSchema, openInSchema } from "../../db/backends.ts";
import { seededKeeper } from "../../helpers/chain.ts";
import { cutBoth, cutLog, cutting, shredPolicy } from "../../helpers/cut-log.ts";
import { AT, id } from "../plane/helpers.ts";

/** The files the code before card GV59g wrote of cutLog's log: each one's name, and the length and sha256 of its text. */
const BEFORE = [
  "35a20727a01c8dca-rollup-000001.json.zst 3165175 2014a3135c5f83fb865794918c4c6f946640429f8a29b87bd975181e49c2139e",
  "35a20727a01c8dca-rollup-000002.json.zst 10675423 f4ae7e4b066d409c4c402f277bf524062ce233596a159fd8c4b975415fa5b0fa",
  "35a20727a01c8dca-rollup-000003.json.zst 27577 4de0bda6b29ef500ca5df0c8d54b62eba54858aa69b1b77e9a17f8e88e9c1a9d",
  "35a20727a01c8dca-segment-000001.json.zst 153341 7f4ba31ad8a4f5cb30ebca5a75d1b18bf51fc82760efbf923b1ca51c48a0ad99",
  "35a20727a01c8dca-segment-000002.json.zst 91087 6a24e85325b4f962dc1a901c1f6fc5600e463be3171fa72ff8aceccf36ca1c38",
];

/** `db`, its chain kept on the handle returned, each statement sent counted by its text. */
function counted(db: Db) {
  const sent = new Map<string, number>();
  const note = (sql: string) => sent.set(sql, (sent.get(sql) ?? 0) + 1);
  const handle = Object.assign(Object.create(db) as Db, {
    exec: (sql: string) => {
      note(sql);
      db.exec(sql);
    },
    prepare: ((sql) => {
      const s = db.prepare(sql);
      return {
        run: (...p) => {
          note(sql);
          return s.run(...p);
        },
        get: (...p) => {
          note(sql);
          return s.get(...p);
        },
        all: (...p) => {
          note(sql);
          return s.all(...p);
        },
      };
    }) satisfies Db["prepare"],
  });
  keepChain(handle, seededKeeper(60));
  const total = (of: RegExp = /./) =>
    [...sent].reduce((n, [sql, times]) => n + (of.test(sql) ? times : 0), 0);
  return { handle, total };
}

forEachBackend((backend) => {
  describe("a cut", () => {
    test("writes the files it wrote before, and leaves a log that verifies", () => {
      const db = backend.open();
      cutLog(db);
      expect(cutBoth(db)).toEqual(BEFORE);
      expect(verifyChain(db).first_break).toBeNull();
      expect(verifyProjection(db).verdict).toBe("OK");
    }, 120_000);

    test("asks as much of four hundred reads as of two hundred, but for a page of each kind", () => {
      const asked = (reads: number) => {
        const db = backend.open();
        cutLog(db, { reads, wide: 20 });
        const { handle, total } = counted(db);
        rollupReads(handle, cutting().options);
        // A statement is a call on SQLite and an exchange on Postgres, so the stubs are set there a page at a time.
        const stubs = total(/^UPDATE events SET body/);
        if (db.dialect === "postgres") expect(stubs).toBe(Math.ceil(reads / 200));
        expect(total(/octet_length\(x\.body\)/)).toBe(1);
        return total() - stubs;
      };
      const few = asked(200);
      expect(asked(400) - few).toBeLessThanOrEqual(8);
      expect(few).toBeLessThan(160);
    }, 120_000);

    test("ends a page of reads before one too wide to share it", () => {
      const db = backend.open();
      // Two of these reads hold wide rows: of 3 million characters, and of 4.5, more than a page may.
      cutLog(db, { reads: 190 });
      const { handle, total } = counted(db);
      rollupReads(handle, cutting().options);
      expect(total(/^SELECT seq, id, body FROM events WHERE op = 'read'/)).toBe(3);
    }, 120_000);

    test("looks for the words of its items by the page, however many there are", () => {
      const words = (items: number) => {
        const db = backend.open();
        cutLog(db, { items, reads: 10, wide: 20 });
        const { handle, total } = counted(db);
        rollupReads(handle, cutting().options);
        return total(/item_text\b|engram_verify/);
      };
      // Each item holds a word of its own.
      expect(words(400)).toBe(words(40));
    }, 120_000);
  });
});

test("SQLite's file is read in place for the run of a cut alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-cut-work-"));
  const db = openSqlite(join(dir, "log.db"));
  onTestFinished(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  cutLog(db, { reads: 20, wide: 20 });
  const mapped = () => Number(db.prepare("PRAGMA mmap_size").get()?.mmap_size ?? 0);
  const during: number[] = [];
  const { options } = cutting();
  rollupReads(db, {
    ...options,
    write: () => {
      during.push(mapped());
    },
  });
  expect(during[0]).toBeGreaterThan(0);
  expect(mapped()).toBe(0);
  expect(() =>
    rollupReads(db, {
      ...options,
      through: 1_000_000,
    }),
  ).toThrow(/beyond the log's last chained event/);
  expect(mapped()).toBe(0);
});

const pg = inject("engramPostgres");

describe.skipIf(!("url" in pg))(
  "a cut on Postgres, whose server ends a session idle in its transaction",
  () => {
    const url = "url" in pg ? pg.url : "";
    const LIMIT = 1_500;
    const open: Db[] = [];
    const keep = (db: Db) => {
      open.push(db);
      return db;
    };
    afterEach(() => {
      for (const db of open.splice(0)) db.close();
    });
    const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const append = (db: Db, n: number) =>
      appendEvent(db, {
        ...{ id: id(900_000 + n), ts: AT, op: "read", item_id: null, actor: "person:dana" },
        ...{ scope_from: null, scope_to: null, decision: "allow", reason: "later" },
        ...{ policy_id: "engram/read/matrix", item_ids: [], schema_version: 1 },
      });
    /** A log of more items than one page holds, on a handle of a short limit, and a second handle beside it. */
    const log = (options: PostgresOptions) => {
      const schema = freshSchema();
      const other = keep(openInSchema(url, schema));
      cutLog(other, { items: 1_700, reads: 20, wide: 20 });
      const db = keep(openInSchema(url, schema, options));
      keepChain(db, seededKeeper(61));
      return { db, other };
    };

    test("is not ended while its replay takes longer than the limit, a rollup's nor a seal's", () => {
      const { db, other } = log({ timeoutMs: LIMIT });
      // Each step takes most of the limit, and together they take several times it.
      const slept: string[] = [];
      onProgress(db, ({ what }) => {
        if (what === "chain entries checked") return;
        slept.push(what);
        sleep(LIMIT * 0.6);
      });
      const { files, options } = cutting();
      rollupReads(db, options);
      const words = slept.filter((w) => w === "items' words found again").length;
      expect(words).toBeGreaterThanOrEqual(3);
      sealSegment(db, { ...options, policy: shredPolicy() });
      expect(files).toHaveLength(2);
      expect(verifyChain(other).first_break).toBeNull();
    }, 120_000);

    test("is ended when it stops, and lets go of the log's lock with nothing cut", () => {
      const { db, other } = log({ timeoutMs: LIMIT });
      onProgress(db, ({ what }) => {
        if (what === "items' words found again") sleep(LIMIT * 2);
      });
      const { options } = cutting();
      expect(() => rollupReads(db, options)).toThrow(/idle in a transaction/);
      expect(other.prepare("SELECT count(*)::int AS n FROM rollups").get()).toEqual({ n: 0 });
      append(other, 1);
      expect(verifyChain(other).first_break).toBeNull();
    }, 120_000);
  },
);

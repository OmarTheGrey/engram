// Card GV59d2 (ADR 0078): no one waits for the approval queue's tables. A log
// from before them opens with the tables empty; a command fills a little of
// them each time it opens the log, a server a page at a time between its
// requests, and stops when it is done or closed. Until they are whole, and
// after, the queue answers the same.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Actor,
  appendEvent,
  approvalsReady,
  type MemoryItem,
  MIGRATIONS,
  type Migration,
  migrate,
  openSqlite,
} from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { openWorkspace } from "../src/workspace.ts";

const root = mkdtempSync(join(tmpdir(), "engram-approval-fill-"));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
const MIGRATION = MIGRATIONS.find((m) => m.name.includes("former contents")) as Migration;
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const AT = "2026-12-01T00:00:00Z";
const ADA: Actor = {
  id: "person:ada",
  level: "person",
  memberships: ["person:ada", "team:x"],
  source: "user",
};

/** A log of `items` writes, each twice, one in ten held, as it was before the migration. */
function before(name: string, items: number): string {
  const path = join(root, `${name}.db`);
  const db = openSqlite(path);
  migrate(
    db,
    MIGRATIONS.filter((m) => m.id < MIGRATION.id),
  );
  let seq = 0;
  db.transaction(() => {
    for (let n = 0; n < items * 2; n++) {
      const item = {
        id: id(n % items),
        class: "semantic",
        scope: "team:x",
        owner: "person:bob",
        content: `note ${n}`,
        provenance: {
          kind: "user",
          ref: "doc",
          hash: `sha256:${"0".repeat(64)}`,
          actor: "person:bob",
        },
        confidence: 0.9,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        grants: [],
        version: n < items ? 1 : 2,
        lineage: [],
        status: n % 10 === 0 ? "candidate" : "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem;
      appendEvent(db, {
        id: id(500_000 + ++seq),
        ts: AT,
        op: "write",
        item_id: item.id,
        actor: item.owner,
        scope_from: null,
        scope_to: item.scope,
        decision: "allow",
        reason: "planted",
        policy_id: "test/write/team",
        item,
        schema_version: 1,
      });
    }
  });
  db.close();
  return path;
}

const open = (path: string, more: Partial<Parameters<typeof openWorkspace>[0]> = {}) => {
  let n = 900_000;
  return openWorkspace({
    db: path,
    env: {},
    cwd: root,
    home: root,
    newId: () => id(++n),
    ...more,
  });
};

describe("a log from before the approval queue's tables", () => {
  test("a server answers at once, and fills them a page at a time between its requests", async () => {
    const path = before("served", 400);
    let tick: (() => void) | undefined;
    let stopped = 0;
    const fill = {
      every: (_ms: number, run: () => void) => {
        tick = run;
        return () => {
          stopped++;
          tick = undefined;
        };
      },
    };
    const ws = open(path, { fill, adoption: {} });
    const { db } = ws.open();
    const first = await ws.plane.approvals(ADA, AT);
    expect(first.length).toBeGreaterThan(40);
    let pages = 0;
    while (!approvalsReady(db)) {
      expect(tick).toBeDefined();
      tick?.();
      pages++;
      if (pages % 3 === 0) expect(await ws.plane.approvals(ADA, AT)).toEqual(first);
    }
    // 800 events, 100 a page, and one page that finds none.
    expect(pages).toBeGreaterThan(7);
    expect(stopped).toBe(1);
    expect(await ws.plane.approvals(ADA, AT)).toEqual(first);
    ws.close();
  });

  test("one closed before it is done stops, and the next open goes on from there", () => {
    const path = before("closed", 400);
    const ticks: (() => void)[] = [];
    let stopped = 0;
    const fill = {
      every: (_ms: number, run: () => void) => {
        ticks.push(run);
        return () => void stopped++;
      },
    };
    const ws = open(path, { fill, adoption: {} });
    ws.open();
    ticks[0]?.();
    ticks[0]?.();
    ws.close();
    expect(stopped).toBe(1);
    const at = () => {
      const db = openSqlite(path);
      try {
        return db.prepare("SELECT item_id, seq FROM approval_fill").get();
      } finally {
        db.close();
      }
    };
    const mark = at();
    expect(String(mark?.item_id)).not.toBe("");
    // A page asked for after the close, or on a log that ended, does no harm.
    expect(() => ticks[0]?.()).not.toThrow();
    expect(at()).toEqual(mark);
  });

  test("what an older Engram appends meanwhile is in the next answer, and the server's fill begins again", async () => {
    const path = before("older", 40);
    let tick: (() => void) | undefined;
    let begun = 0;
    const fill = {
      every: (_ms: number, run: () => void) => {
        begun++;
        tick = run;
        return () => {
          tick = undefined;
        };
      },
    };
    const finish = () => {
      for (let pages = 0; tick !== undefined && pages < 50; pages++) tick();
    };
    const ws = open(path, { fill, adoption: {} });
    const { db } = ws.open();
    finish();
    expect(approvalsReady(db)).toBe(true);
    expect(begun).toBe(1);
    const was = await ws.plane.approvals(ADA, AT);
    expect(tick).toBeUndefined();
    // Another process, whose Engram does not know the tables: the event, its item and the head as it writes them.
    const other = openSqlite(path);
    const at = (sql: string) => String(other.prepare(sql).get()?.v);
    const mark = at("SELECT approvals AS v FROM projection_head WHERE k = 0");
    const like = was[0]?.item_id as string;
    const held = JSON.parse(
      String(other.prepare("SELECT body FROM items WHERE id = ?").get(like)?.body),
    ) as MemoryItem;
    appendEvent(other, {
      id: id(600_001),
      ts: AT,
      op: "write",
      item_id: id(7_777),
      actor: "person:bob",
      scope_from: null,
      scope_to: "team:x",
      decision: "allow",
      reason: "written by the older Engram",
      policy_id: "test/write/team",
      item: { ...held, id: id(7_777), version: 1 },
      schema_version: 1,
    });
    other.prepare("DELETE FROM approval_events WHERE item_id = ?").run(id(7_777));
    other.prepare("UPDATE projection_head SET approvals = ? WHERE k = 0").run(mark);
    other.close();
    const now = await ws.plane.approvals(ADA, AT);
    expect(now.map((r) => r.item_id)).toEqual([...was.map((r) => r.item_id), id(7_777)]);
    expect(begun).toBe(2);
    expect(tick).toBeDefined();
    finish();
    expect(approvalsReady(db)).toBe(true);
    expect(await ws.plane.approvals(ADA, AT)).toEqual(now);
    expect(begun).toBe(2);
    ws.close();
  });

  test("a fill that fails, on a full disk say, fails no open, and the queue answers", async () => {
    const path = before("full", 40);
    const db = openSqlite(path);
    migrate(db);
    db.exec(
      "CREATE TRIGGER full BEFORE INSERT ON approval_events BEGIN SELECT raise(ABORT, 'database or disk is full'); END",
    );
    db.close();
    const ws = open(path);
    expect(approvalsReady(ws.open().db)).toBe(false);
    expect((await ws.plane.approvals(ADA, AT)).length).toBeGreaterThan(3);
    ws.close();
  });

  test("a command fills some of them as it opens the log, until they are whole", async () => {
    const path = before("command", 60);
    let opens = 0;
    for (;;) {
      const ws = open(path);
      const { db } = ws.open();
      opens++;
      expect((await ws.plane.approvals(ADA, AT)).length).toBeGreaterThan(5);
      const done = approvalsReady(db);
      ws.close();
      if (done) break;
      expect(opens).toBeLessThan(50);
    }
    // A new log has none to fill, and asks for nothing.
    const ws = open(join(root, "new.db"), {
      adoption: {},
      fill: { every: () => expect.unreachable() },
    });
    expect(approvalsReady(ws.open().db)).toBe(true);
    ws.close();
  });
});

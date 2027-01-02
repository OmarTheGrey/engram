// Card GV59d4 (ADR 0080): POST /events by the page, with counts, and the
// timeline's tables of an older log filled by whoever opens it, with nobody
// waiting for them. What a page holds is core's (packages/core/test/property/timeline-tables.test.ts);
// here is what the route passes on, and what an older caller still gets.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  allEvents,
  clearTimeline,
  countShown,
  fillTimeline,
  openSqlite,
  timelineGap,
} from "@engram/core";
import { createEngramClient, type EventsRequest } from "@engram/sdk";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { openWorkspace, type WorkspaceOptions } from "../src/workspace.ts";
import { BASE, dana, eve, id, itemFor, NOW, PORT } from "./helpers.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const user = { ...dana, source: "user" as const };

/** A workspace over a log in `dir`. */
function opened(dir: string, options: Pick<WorkspaceOptions, "timeline" | "responses"> = {}) {
  let n = 0;
  const ws = openWorkspace({
    db: join(dir, "engram.db"),
    cwd: dir,
    home: dir,
    env: {},
    newId: () => id(500 + ++n),
    ...options,
  });
  ws.open();
  const app = createApp(ws, { port: PORT, now: () => NOW });
  const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
  return { ws, client };
}
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv59d4-"));
  dirs.push(dir);
  return dir;
};

describe("a page of the events", () => {
  async function log() {
    const at = opened(folder());
    for (let k = 1; k <= 6; k++)
      await at.client.POST("/api/v1/items", {
        body: { actor: user, item: itemFor(k, { content: `note ${k}` }) },
      });
    const refused = await at.client.POST("/api/v1/items", {
      body: { actor: user, item: itemFor(7, { scope: eve.id, owner: eve.id }) },
    });
    expect(refused.data?.event.decision).toBe("deny");
    const ask = async (body: Omit<EventsRequest, "actor"> = {}) =>
      at.client.POST("/api/v1/events", { body: { actor: user, ...body } });
    return { ...at, ask };
  }

  it("answers an older caller as before, and a page by its limit, order, cursor and filter", async () => {
    const { ws, ask } = await log();
    const whole = (await ask()).data;
    expect(Object.keys(whole ?? {})).toEqual(["events"]);
    const all = whole?.events ?? [];
    expect(all.length).toBeGreaterThan(5);
    const first = (await ask({ limit: 2 })).data;
    expect(first).toEqual({ events: all.slice(0, 2), more: true });
    expect((await ask({ limit: 500, after_id: all[1]?.id as string })).data).toEqual({
      events: all.slice(2),
      more: false,
    });
    expect((await ask({ limit: 3, order: "newest" })).data?.events).toEqual(
      [...all].reverse().slice(0, 3),
    );
    const one = all[2] as (typeof all)[number];
    expect(one.item_id).not.toBeNull();
    // One item's events, alone and by the page: the same events.
    const item_id = one.item_id as string;
    expect((await ask({ item_id })).data).toEqual({ events: [one] });
    expect((await ask({ item_id, limit: 5 })).data).toEqual({ events: [one], more: false });
    expect((await ask({ item_id, filter: { op: "read" } })).data?.events).toEqual([]);
    const counted = (await ask({ limit: 1, counts: true })).data;
    expect(counted?.counts).toEqual(countShown(all as never));
    expect(counted?.events).toEqual(all.slice(0, 1));
    ws.close();
  });

  it("refuses a cursor it may not see as one the log never held", async () => {
    const { ws, ask } = await log();
    for (const field of ["after_id", "before_id"] as const) {
      const none = await ask({ [field]: id(99_999), limit: 1 });
      expect(none.response.status).toBe(400);
      expect(JSON.stringify(none.error)).toContain(`${field} `);
    }
    ws.close();
  });

  it("names whose act each event of a page was, by the page's ids", async () => {
    const { ws, client, ask } = await log();
    const page = (await ask({ limit: 3, order: "newest" })).data?.events ?? [];
    const { data } = await client.POST("/api/v1/events/attestations", {
      body: { actor: user, event_ids: [...page.map((e) => e.id), id(99_999)] },
    });
    expect(data?.attestations.map((a) => a.event_id)).toEqual(page.map((e) => e.id).reverse());
    ws.close();
  });
});

describe("the timeline's tables of a log written before them", () => {
  /** Longer than an open fills whole; and one several commands each give a moment. */
  const MORE = 20_050;
  const LONG = 60_050;
  /** A log an older Engram wrote: a long one, its events in no table. */
  async function older(more = MORE) {
    const dir = folder();
    const first = opened(dir);
    await first.client.POST("/api/v1/items", { body: { actor: user, item: itemFor(1) } });
    first.ws.close();
    const db = openSqlite(join(dir, "engram.db"));
    const last = allEvents(db).at(-1);
    db.prepare(
      `WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < ?)
       INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body)
       SELECT e.seq + n, e.id || '-' || n, 'lint', NULL, e.actor, NULL, e.scope_to, 'allow',
         json_set(json_remove(e.body, '$.item'), '$.seq', e.seq + n, '$.id', e.id || '-' || n, '$.op', 'lint',
           '$.item_id', NULL, '$.scope_from', NULL, '$.decision', 'allow')
       FROM events e, k WHERE e.seq = ?`,
    ).run(more, last?.seq as number);
    db.prepare("UPDATE projection_head SET seq = seq + ?").run(more);
    clearTimeline(db);
    db.close();
    return dir;
  }
  const gapOf = (dir: string) => {
    const db = openSqlite(join(dir, "engram.db"));
    const gap = timelineGap(db);
    db.close();
    return gap;
  };
  const counted = async (client: ReturnType<typeof opened>["client"]) => {
    const { data } = await client.POST("/api/v1/events", {
      body: { actor: user, limit: 1, counts: true, filter: { op: "lint" } },
    });
    expect(data?.more).toBe(true);
    return data?.counts?.rows.find((r) => r.op === "lint")?.n;
  };

  it("are filled a little by each command, and no answer waits or differs", async () => {
    const dir = await older(LONG);
    const start = gapOf(dir);
    expect(start).toMatchObject({ ready: false });
    // A hook leaves them to others.
    opened(dir, { timeline: "leave" }).ws.close();
    expect(gapOf(dir)).toEqual(start);
    // A batch is bounded, so one open goes over some of a long log and says nothing false.
    let opens = 0;
    for (let gap = start; !gap.ready && opens < 200; opens++) {
      const one = opened(dir);
      expect(await counted(one.client)).toBe(LONG);
      one.ws.close();
      const now = gapOf(dir);
      expect(now.scoped + now.own).toBeLessThan(gap.scoped + gap.own);
      gap = now;
    }
    // Far less than the whole at each: no open waited for it.
    expect(opens).toBeGreaterThan(2);
    expect(gapOf(dir).ready).toBe(true);
  }, 120_000);

  it("are filled behind the answers of a process that keeps the log open", async () => {
    const dir = await older();
    const start = gapOf(dir);
    const kept = opened(dir, { timeline: "behind" });
    // The open itself fills nothing, and what is asked meanwhile is answered.
    expect(gapOf(dir)).toEqual(start);
    expect(await counted(kept.client)).toBe(MORE);
    await expect.poll(() => gapOf(dir).ready, { timeout: 60_000, interval: 100 }).toBe(true);
    expect(await counted(kept.client)).toBe(MORE);
    kept.ws.close();
  }, 120_000);

  it("are said to be still being made, but not by a server whose answers tell nothing of the log's length", async () => {
    const dir = await older();
    for (const noninterference of [false, true]) {
      const { ws, client } = opened(dir, {
        timeline: "leave",
        ...(noninterference ? { responses: { noninterference } } : {}),
      });
      const ask = async (body: Omit<EventsRequest, "actor">) =>
        (await client.POST("/api/v1/events", { body: { actor: user, ...body } })).data;
      for (const body of [{ limit: 2 }, { counts: true }])
        expect((await ask(body))?.preparing, JSON.stringify(body)).toBe(
          noninterference ? undefined : true,
        );
      // What asks for neither is answered as it was before there were any.
      expect(Object.keys((await ask({})) ?? {})).toEqual(["events"]);
      ws.close();
    }
    const db = openSqlite(join(dir, "engram.db"));
    expect(fillTimeline(db)).toBe(true);
    db.close();
    const { ws, client } = opened(dir);
    const { data } = await client.POST("/api/v1/events", { body: { actor: user, limit: 2 } });
    expect(Object.keys(data ?? {})).toEqual(["events", "more"]);
    ws.close();
  }, 60_000);

  it("are left by one that is closed half way, for the next to go on with", async () => {
    const dir = await older();
    const kept = opened(dir, { timeline: "behind" });
    await expect.poll(() => gapOf(dir).scoped < MORE, { timeout: 30_000, interval: 5 }).toBe(true);
    kept.ws.close();
    const left = gapOf(dir);
    await new Promise((r) => setTimeout(r, 200));
    expect(gapOf(dir)).toEqual(left);
  }, 60_000);
});

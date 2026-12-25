// POST /guard with a deadline (card GV7; ADR 0073 decision 5). The deadline
// bounds the whole call: with a second handle holding the log's lock, the
// guard waits for it no longer than the time left, then answers an empty
// context with the deadline's rule, records nothing, and the statistics count
// it as a deadline that released nothing. The proof is counted, not timed
// (no multi-hour or wall-clock runs this round): the wait the route hands the
// backend is the time left on the plane's injected timer, the backend's own
// wait comes back after it, and the statistics count every guard with a
// deadline, the cut ones, and those answered past the deadline plus the
// stated tolerance on the same timer. The wall-clock check of "answers within
// 20 ms plus 5 ms" is a measurement, in Backlog.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  type Db,
  forwardSnapshot,
  GUARD_DEADLINE_ID,
  loadPreset,
  migrate,
  openSqlite,
  readGuard,
  type TransactionOptions,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { GuardResponse, GuardStatsResponse } from "../src/contract.ts";
import { DEADLINE_TOLERANCE_MS } from "../src/guard-stats.ts";
import { workspaceOf } from "../src/workspace.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

const dirs: string[] = [];
const handles: Db[] = [];
afterAll(() => {
  // Windows keeps an open SQLite file: close every handle before the folder goes.
  for (const h of handles) h.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};

/**
 * A served workspace over a SQLite file, a second handle on the same file,
 * and a timer the test moves: each transaction the plane begins first moves
 * it by `lockCost`, the time a wait for the lock took.
 */
function served(options: { index?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv7-"));
  dirs.push(dir);
  const path = join(dir, "log.sqlite");
  const raw = openSqlite(path);
  migrate(raw);
  const holder = openSqlite(path);
  handles.push(raw, holder);
  let t = 0;
  let lockCost = 0;
  const waits: (number | undefined)[] = [];
  const db: Db = {
    dialect: raw.dialect,
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => raw.prepare(sql),
    transaction: <T>(fn: () => T, o?: TransactionOptions): T => {
      waits.push(o?.waitMs);
      t += lockCost;
      return raw.transaction(fn, o);
    },
    ...forwardSnapshot(raw),
    close: () => raw.close(),
  };
  let n = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => t,
    ...(options.index === true ? { retrieval: { pipeline: "index" as const } } : {}),
  });
  const app = createApp(workspace, { port: PORT, now: () => NOW });
  const post = async (path: string, body: unknown) => {
    const response = await app.fetch(
      new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  return {
    raw,
    holder,
    workspace,
    post,
    waits,
    setLockCost: (ms: number) => {
      lockCost = ms;
    },
  };
}

async function seeded(options: { index?: boolean } = {}) {
  const s = served(options);
  for (let i = 1; i <= 6; i++)
    await s.workspace.plane.write(
      dana,
      itemFor(i, { content: `release freeze note ${i}` }) as never,
      NOW,
    );
  return s;
}

describe("POST /guard with deadline_ms (card GV7)", () => {
  it("with the log's lock held by another handle: waits the time left, answers an empty context with the deadline's rule, records nothing", async () => {
    const s = await seeded();
    const before = s.workspace.plane.events().length;
    s.holder.exec("BEGIN IMMEDIATE");
    let r: Awaited<ReturnType<typeof s.post>>;
    try {
      r = await s.post("/guard", { actor: dana, question: "release freeze", deadline_ms: 20 });
    } finally {
      s.holder.exec("COMMIT");
    }
    expect(r.status).toBe(200);
    expect(GuardResponse.safeParse(r.body).success).toBe(true);
    expect(r.body).toMatchObject({
      items: [],
      explanations: [],
      filtered: 0,
      decision_id: null,
      policy_id: GUARD_DEADLINE_ID,
      complete: false,
      cut: { rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 },
    });
    // The wait handed to the backend is the whole deadline: the injected timer has not moved.
    expect(s.waits.at(-1)).toBe(20);
    // Nothing recorded: no record is held only in memory (ADR 0073, decision 9).
    expect(s.workspace.plane.events().length).toBe(before);
    // The backend's own wait is back for every later call.
    expect(Number(Object.values(s.raw.prepare("PRAGMA busy_timeout").get() ?? {})[0])).toBe(5000);
    // Free again, the same guard answers in full.
    const again = await s.post("/guard", {
      actor: dana,
      question: "release freeze",
      deadline_ms: 20,
    });
    expect(again.body).toMatchObject({ complete: true, cut: null });
    expect(typeof again.body.decision_id).toBe("string");
  });

  it("the deadline passed during the wait: the fetch takes nothing, the filter still runs, the reason records the cut by counts alone", async () => {
    const s = await seeded({ index: true });
    s.setLockCost(30);
    const r = await s.post("/guard", { actor: dana, question: "release freeze", deadline_ms: 20 });
    expect(r.body).toMatchObject({ items: [], complete: false });
    const cut = r.body.cut as { rule: string; stage: string; fetched: number; ranked: number };
    expect(cut.rule).toBe(GUARD_DEADLINE_ID);
    const event = s.workspace.plane.events().find((e) => e.id === r.body.decision_id);
    if (event === undefined) throw new Error("no read event");
    expect(readGuard(event)?.deadline).toEqual({ ranked: cut.ranked, fetched: cut.fetched });
    expect(event.reason).toMatch(/; cut at deadline after \d+ of \d+ fetched/);
    expect(event.reason).not.toMatch(/01930000-/);
  });

  it("refuses a deadline that is not a time, or above the longest, before the log is touched", async () => {
    const s = await seeded();
    for (const deadline_ms of [-1, 60_001, "soon"]) {
      const r = await s.post("/guard", { actor: dana, question: "release", deadline_ms });
      expect(r.status, String(deadline_ms)).toBe(400);
    }
    // 0 is a deadline: an empty context at once.
    const zero = await s.post("/guard", { actor: dana, question: "release", deadline_ms: 0 });
    expect(zero.body).toMatchObject({ decision_id: null, complete: false });
  });

  it("the statistics report the deadline-miss rate: guards with a deadline, cut, released nothing, and answered past the deadline plus the tolerance", async () => {
    const s = await seeded({ index: true });
    expect(DEADLINE_TOLERANCE_MS).toBe(5);
    // 1. In time and in full.
    expect(
      (await s.post("/guard", { actor: dana, question: "release", deadline_ms: 20 })).body,
    ).toMatchObject({ complete: true });
    // 2. The lock held: released nothing, answered at once on the timer.
    s.holder.exec("BEGIN IMMEDIATE");
    try {
      await s.post("/guard", { actor: dana, question: "release", deadline_ms: 20 });
    } finally {
      s.holder.exec("COMMIT");
    }
    // 3. The wait took 30 ms of a 20 ms deadline: cut, released nothing, answered late.
    s.setLockCost(30);
    await s.post("/guard", { actor: dana, question: "release", deadline_ms: 20 });
    // 4. No deadline: not counted among them.
    await s.post("/guard", { actor: dana, question: "release" });
    s.setLockCost(0);
    const stats = await s.post("/guard/stats", {});
    expect(stats.status).toBe(200);
    expect(GuardStatsResponse.safeParse(stats.body).success).toBe(true);
    expect(stats.body.released_nothing).toMatchObject({ deadline: 2 });
    expect(stats.body.deadlines).toEqual({
      guards: 3,
      cut: 2,
      late: 1,
      timed: 3,
      tolerance_ms: 5,
      miss_rate: 1 / 3,
    });
  });
});

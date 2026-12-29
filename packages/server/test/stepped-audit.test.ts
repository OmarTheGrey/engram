// Card GV59d4, after its review: a check of the chain taken in steps is one
// page's own. A page opened after an edit is not told by a check begun before
// it; one pinned to a key is not told by a check pinned to another; one no page
// goes on with is dropped; a step keeps to its time, the counting of the events
// among them; and under responses.noninterference there are no steps, whose
// number would tell how long the log is, on SQLite and on embedded Postgres.
import { createFakeAdapter } from "@engram/adapters";
import { type Db, loadPreset, migrate, openSqlite, writeCheckpoint } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { fixedSigner } from "../../core/test/helpers/chain.ts";
import { createApp } from "../src/app.ts";
import { CHECKS_MOST, checksOf, IDLE_MS, stepAudit } from "../src/stepped-audit.ts";
import { keepLogChain, workspaceOf } from "../src/workspace.ts";
import { BASE, dana, eve, id, NOW, PORT } from "./helpers.ts";

const user = { ...dana, source: "user" as const };
const WINDOW = { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
/** Reads enough for several pages of the chain and of the events. */
const READS = 1300;

async function served(db: Db, noninterference = false, reads = READS) {
  migrate(db);
  keepLogChain(db);
  let n = 0;
  const workspace = workspaceOf(
    { db, adapter: createFakeAdapter(), policy: loadPreset("medium"), newId: () => id(++n) },
    noninterference ? { responses: { noninterference: true } } : {},
  );
  for (let k = 0; k < reads; k++) await workspace.plane.read(user, { at: NOW });
  const app = createApp(workspace, { port: PORT, now: () => NOW });
  const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
  const ask = async (
    more: { within_ms?: number; check?: string; pin?: string } = {},
    actor = dana,
  ) => client.POST("/api/v1/audit/export", { body: { actor, ...WINDOW, ...more } });
  /** Asks until it is told a statement or refused, giving back what each answer named. */
  const whole = async (more: { pin?: string } = {}) => {
    let check: string | undefined;
    const told: { read: number; of: number; counted: number }[] = [];
    for (;;) {
      const answer = await ask({
        ...more,
        within_ms: 1,
        ...(check === undefined ? {} : { check }),
      });
      if (answer.data?.progress === undefined) return { answer, told };
      const { check: next, ...at } = answer.data.progress;
      if (check !== undefined) expect(next).toBe(check);
      check = next;
      told.push(at);
    }
  };
  return { db, workspace, ask, whole };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a check of the chain taken in steps", () => {
  it("is one page's own: a page opened after an edit is told of it", async () => {
    const { db, ask, whole } = await served(openSqlite(":memory:"));
    const first = await ask({ within_ms: 1 }, eve);
    expect(first.data?.progress?.read).toBeGreaterThan(0);
    const row = db.prepare("SELECT body FROM events WHERE seq = 5").get();
    const edited = { ...JSON.parse(String(row?.body)), reason: "edited by hand" };
    db.prepare("UPDATE events SET body = ? WHERE seq = 5").run(JSON.stringify(edited));
    const { answer } = await whole();
    expect(answer.data).toBeUndefined();
    expect(answer.error).toMatchObject({ error: { code: "broken_chain" } });
    expect(answer.error).toEqual((await ask()).error);
    // Eve's own goes on by its id, and an id nobody was given begins anew.
    const check = first.data?.progress?.check as string;
    const on = await ask({ within_ms: 1, check }, eve);
    expect(on.data?.progress?.check).toBe(check);
    const none = await ask({ within_ms: 1, check: "no such check" });
    expect(none.data?.progress?.check).not.toBe("no such check");
    expect(none.data?.progress?.read).toBeLessThanOrEqual(first.data?.progress?.read ?? 0);
    db.close();
  });

  it("answers what the whole statement does, its events counted in steps too", async () => {
    const { db, ask, whole } = await served(openSqlite(":memory:"));
    const { answer, told } = await whole();
    expect(answer.data).toEqual((await ask()).data);
    expect(told.filter((t) => t.read < t.of).length).toBeGreaterThan(0);
    expect(told.filter((t) => t.counted > 0).length).toBeGreaterThan(0);
    // Each says more than the one before it.
    for (const [n, t] of told.entries())
      expect(t.read + t.counted, `step ${n}`).toBeGreaterThan(
        n === 0 ? 0 : (told[n - 1]?.read ?? 0) + (told[n - 1]?.counted ?? 0) - 1,
      );
    db.close();
  });

  it("is never gone on with under another pinned key", async () => {
    const { db, ask, whole } = await served(openSqlite(":memory:"));
    const signer = fixedSigner();
    writeCheckpoint(db, NOW, signer);
    const wrong = "MCowBQYDK2VwAyEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    const refused = (await ask({ pin: wrong })).error;
    expect(refused).toMatchObject({ error: { code: "broken_chain" } });
    const begun = await ask({ within_ms: 1 });
    const check = begun.data?.progress?.check as string;
    // The unpinned check's id, given with the wrong key: a new check, which refuses.
    let next: string | undefined = check;
    let last: Awaited<ReturnType<typeof ask>>;
    do {
      last = await ask({ within_ms: 1, pin: wrong, check: next as string });
      if (last.data?.progress) expect(last.data.progress.check).not.toBe(check);
      next = last.data?.progress?.check;
    } while (next !== undefined);
    expect(last.error).toEqual(refused);
    expect((await whole({ pin: signer.key })).answer.data?.statement).toBeDefined();
    db.close();
  });

  it("is dropped when no page goes on with it, and a log keeps so many and no more", async () => {
    const { db } = await served(openSqlite(":memory:"));
    vi.useFakeTimers();
    const begin = () => {
      const got = stepAudit(db, undefined, 0);
      if (!("progress" in got)) throw new Error("one page was the whole log");
      return got.progress.check;
    };
    const check = begin();
    expect(checksOf(db)).toBe(1);
    vi.advanceTimersByTime(IDLE_MS - 1);
    const on = stepAudit(db, undefined, 0, check);
    expect("progress" in on && on.progress.check).toBe(check);
    // A request puts the drop off, and no request brings it.
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(checksOf(db)).toBe(1);
    vi.advanceTimersByTime(1);
    expect(checksOf(db)).toBe(0);
    const again = stepAudit(db, undefined, 0, check);
    expect("progress" in again && again.progress.check).not.toBe(check);
    const all = Array.from({ length: CHECKS_MOST + 3 }, begin);
    expect(checksOf(db)).toBe(CHECKS_MOST);
    const newest = stepAudit(db, undefined, 0, all.at(-1));
    expect("progress" in newest && newest.progress.check).toBe(all.at(-1));
    db.close();
  });

  it("keeps each step to its time, by a clock that says a page took it all", async () => {
    const { db } = await served(openSqlite(":memory:"));
    let now = 0;
    const clock = () => now++;
    const sizes: number[] = [];
    let check: string | undefined;
    for (;;) {
      const got = stepAudit(db, undefined, 1, check, clock);
      if (!("progress" in got)) break;
      check = got.progress.check;
      sizes.push(got.progress.read + got.progress.counted);
    }
    // The chain's pages and the events' alike, one or two a step.
    const steps = sizes.map((s, n) => s - (sizes[n - 1] ?? 0));
    expect(steps.length).toBeGreaterThan(4);
    expect(Math.max(...steps)).toBeLessThanOrEqual(1024);
    db.close();
  });

  const url = postgresUrl();
  for (const backend of ["sqlite", "postgres"] as const)
    it.skipIf(backend === "postgres" && url === undefined)(
      `has no steps under responses.noninterference, on ${backend}`,
      async () => {
        const db =
          backend === "sqlite"
            ? openSqlite(":memory:")
            : openInSchema(url as string, freshSchema());
        const { ask } = await served(db, true, 700);
        const stepped = await ask({ within_ms: 1 });
        expect(stepped.data).not.toHaveProperty("progress");
        expect(stepped.data).toEqual((await ask()).data);
        expect(checksOf(db)).toBe(0);
        db.close();
      },
      120_000,
    );
});

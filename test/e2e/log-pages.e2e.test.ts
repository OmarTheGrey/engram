// Card GV59d4 in a real browser: on a log longer than a page, the console's
// event log shows the first of it with the counts of all, asks for more as it
// is scrolled, has the server order it by time and filter it, and loads the
// rest before a sort, a filter by whose act or the End key goes over all of
// it; and the decisions page counts from the server's counts and shows the
// newest refusals first. Each request the page makes is held to its size.
import type { Page, Request } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clearTimeline, fillTimeline } from "../../packages/core/src/index.ts";
import { builtUi, longLogWorkspace, UI_DIST } from "../../packages/ui/test/workspace.ts";
import { consoleSuite, go, launch } from "./console.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the log's pages skipped: ${skip}\n`);

const WRITES = 900;
const REFUSED = 260;

describe.skipIf(skip !== undefined)("the event log, a page at a time", () => {
  const { browser } = launched as Exclude<typeof launched, { skip: string }>;
  const suite = consoleSuite(browser);
  let log: Awaited<ReturnType<typeof longLogWorkspace>>;
  let page: Page;
  let ids: string[];
  /** The events of them that were refused, and those that were refused or asked about. */
  let denied: number;
  let flagged: number;
  /** The bodies the page has sent to POST /events since it was last emptied. */
  const asked: Record<string, unknown>[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    log = await longLogWorkspace(WRITES);
    // Refused: dana is no member of sam's own scope.
    for (let k = 0; k < REFUSED; k++) {
      const { event } = await log.workspace.plane.write(
        log.viewer,
        {
          ...(log.workspace.plane.events().find((e) => e.item)?.item as object),
          id: `01990000-0000-7000-8000-9${String(k).padStart(11, "0")}`,
          scope: "org",
        } as never,
        log.now,
      );
      expect(event.decision, event.reason).toBe("deny");
    }
    const shown = log.timelineOf(log.viewer);
    ids = shown.map((e) => e.id);
    denied = shown.filter((e) => e.decision === "deny").length;
    flagged = shown.filter((e) => e.decision !== "allow").length;
    expect(denied).toBeGreaterThanOrEqual(REFUSED);
    expect(ids.length).toBeGreaterThan(800);
    const at = await suite.serve(log.workspace, { now: log.now, viewer: log.viewer });
    page = await suite.signedIn(at);
    page.on("request", (r: Request) => {
      if (r.url().endsWith("/api/v1/events") && r.method() === "POST")
        asked.push(r.postDataJSON() as Record<string, unknown>);
    });
  }, 120_000);
  afterAll(async () => {
    await suite.close();
    expect(suite.failures).toEqual([]);
  });

  const rows = () => page.getByTestId("log-timeline-row");
  const count = () => page.getByTestId("log-timeline-count").textContent();
  const firstRow = () => rows().first().getAttribute("data-id");
  const bottom = () =>
    page.getByTestId("log-timeline-scroll").evaluate((e) => {
      e.scrollTop = e.scrollHeight;
    });

  it("shows the first page with the counts of all, and asks for the next as it is reached", async () => {
    asked.length = 0;
    await go(page, "#/govern/log", "log-timeline-row");
    expect(await count()).toBe(`${ids.length} of ${ids.length} events`);
    expect(await firstRow()).toBe(ids[0]);
    expect(asked).toEqual([expect.objectContaining({ limit: 200, counts: true })]);
    expect(await page.getByTestId("log-whose-legend").textContent()).toContain(
      "of the 200 loaded so far",
    );
    await bottom();
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]).toMatchObject({ limit: 200, after_id: ids[199] });
    await expect
      .poll(() => page.getByTestId("log-whose-legend").textContent())
      .toContain("of the 400 loaded so far");
  });

  it("has the server order it by time and filter it, a page each", async () => {
    asked.length = 0;
    const time = page.getByTestId("log-sort-time");
    await time.click();
    await time.click();
    await expect.poll(firstRow).toBe(ids.at(-1));
    expect(asked.every((a) => a.limit === 200)).toBe(true);
    expect(asked.at(-1)).toMatchObject({ order: "newest" });
    await page.getByTestId("log-filter-decision").selectOption("deny");
    await expect.poll(count).toBe(`${denied} of ${ids.length} events`);
    await expect
      .poll(() => asked.at(-1))
      .toMatchObject({ filter: { decisions: ["deny"] }, limit: 200 });
    await page.getByTestId("log-filter-decision").selectOption("");
    await expect.poll(firstRow).toBe(ids.at(-1));
  });

  it("loads the rest before the End key and before another column's sort", async () => {
    await go(page, "#/govern", "overview-columns");
    await go(page, "#/govern/log", "log-timeline-row");
    asked.length = 0;
    await page.locator('[data-testid="log-timeline-row"][tabindex="0"]').focus();
    await page.keyboard.press("End");
    await expect.poll(() => page.evaluate("document.activeElement?.dataset.id")).toBe(ids.at(-1));
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toHaveProperty("limit");
    // Everything is here: a sort asks nothing more.
    await page.getByTestId("log-sort-actor").click();
    await page.waitForTimeout(200);
    expect(asked).toHaveLength(1);
    expect(await count()).toBe(`${ids.length} of ${ids.length} events`);
  });

  // The review of the card: the count of a chip's events was that of all of them until the rest was here.
  it("says it is loading the rest before it counts the acts of one kind, and then their number", async () => {
    await go(page, "#/govern", "overview-columns");
    await go(page, "#/govern/log", "log-timeline-row");
    expect(await count()).toBe(`${ids.length} of ${ids.length} events`);
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route("**/api/v1/events", async (route) => {
      await held;
      await route.continue();
    });
    const chip = page.getByTestId("log-whose-chip").first();
    await chip.click();
    await expect.poll(count).toBe(`loading the rest of ${ids.length} events to count them`);
    expect(await page.getByTestId("log-whose-legend").textContent()).toContain(
      "of the 200 loaded so far; the rest is loading",
    );
    release();
    await expect.poll(count).toMatch(new RegExp(`^\\d+ of ${ids.length} events$`));
    await page.unroute("**/api/v1/events");
    const told = await chip.locator(".whose-count").textContent();
    expect(await count()).toBe(`${told} of ${ids.length} events`);
    expect(Number(told)).toBeGreaterThan(200);
    expect(await page.getByTestId("log-whose-legend").textContent()).not.toContain("so far");
  });

  it("counts the decisions from the server's counts, and shows the newest refusals until asked for all", async () => {
    asked.length = 0;
    await go(page, "#/govern/decisions", "decisions-flagged-table");
    const table = page.getByTestId("decisions-flagged-table");
    expect(await table.textContent()).toContain(`the first 200 of ${flagged} rows`);
    // One call for the newest refusals and the counts of all.
    expect(asked).toEqual([expect.objectContaining({ limit: 200, counts: true })]);
    await page.getByTestId("decisions-flagged-table-rest").click();
    await expect.poll(() => table.textContent()).toContain(`${flagged} rows`);
    await expect.poll(() => page.getByTestId("decisions-flagged-table-rest").count()).toBe(0);
    expect(await table.textContent()).not.toContain("the first 200");
  });

  it("says so while the totals of an older log are still being made, and that what it shows is right", async () => {
    // A log an earlier Engram wrote, longer than one asking goes over itself.
    const older = await longLogWorkspace(5);
    const { db } = older.workspace.deps;
    db.prepare(
      `WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < 20050)
       INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body)
       SELECT e.seq + n, e.id || '-' || n, 'lint', NULL, e.actor, NULL, e.scope_to, 'allow',
         json_set(json_remove(e.body, '$.item'), '$.seq', e.seq + n, '$.id', e.id || '-' || n, '$.op', 'lint',
           '$.item_id', NULL, '$.scope_from', NULL, '$.decision', 'allow')
       FROM events e, k WHERE e.seq = (SELECT max(seq) FROM events)`,
    ).run();
    db.prepare(
      "UPDATE projection_head SET (seq, event_id) = (SELECT seq, id FROM events ORDER BY seq DESC LIMIT 1)",
    ).run();
    clearTimeline(db);
    const at = await suite.serve(older.workspace, { now: older.now, viewer: older.viewer });
    const page = await suite.signedIn(at);
    for (const [hash, ready] of [
      ["#/govern", "overview-columns"],
      ["#/govern/decisions", "decisions-rule-table"],
      ["#/govern/log", "log-timeline-row"],
    ] as const) {
      await go(page, hash, ready);
      expect(await page.getByTestId("totals-preparing").textContent(), hash).toContain(
        "complete and right",
      );
    }
    const before = await page.getByTestId("log-timeline-count").textContent();
    expect(fillTimeline(db)).toBe(true);
    await page.getByTestId("refresh").click();
    await expect.poll(() => page.getByTestId("totals-preparing").count()).toBe(0);
    expect(await page.getByTestId("log-timeline-count").textContent()).toBe(before);
  });

  // A log that fits one page is all here, so the table orders it by itself; then
  // it outgrows the page. The review of the card found the newest events missing.
  it("of a log that outgrows a page shows its newest events first after a refresh, and has every one for another order", async () => {
    const grown = await longLogWorkspace(120);
    const at = await suite.serve(grown.workspace, { now: grown.now, viewer: grown.viewer });
    const page = await suite.signedIn(at);
    const asked: Record<string, unknown>[] = [];
    page.on("request", (r: Request) => {
      if (r.url().endsWith("/api/v1/events") && r.method() === "POST")
        asked.push(r.postDataJSON() as Record<string, unknown>);
    });
    const firstRow = () => page.getByTestId("log-timeline-row").first().getAttribute("data-id");
    const count = () => page.getByTestId("log-timeline-count").textContent();
    const shown = () => grown.timelineOf(grown.viewer).map((e) => e.id);
    await go(page, "#/govern/log", "log-timeline-row");
    const few = shown();
    expect(few.length).toBeLessThan(200);
    await page.getByTestId("log-sort-time").click();
    await page.getByTestId("log-sort-time").click();
    await expect.poll(firstRow).toBe(few.at(-1));
    expect(asked).toHaveLength(1);
    // Others write on.
    const more = async (from: number) => {
      const one = grown.workspace.plane.events().find((e) => e.item)?.item as object;
      for (let k = 0; k < 150; k++)
        await grown.workspace.plane.write(
          grown.viewer,
          {
            ...one,
            id: `01990000-0000-7000-8000-8${String(from + k).padStart(11, "0")}`,
          } as never,
          grown.now,
        );
    };
    await more(0);
    const many = shown();
    expect(many.length).toBeGreaterThan(200);
    await page.getByTestId("refresh").click();
    await expect.poll(count).toBe(`${many.length} of ${many.length} events`);
    expect(await firstRow()).toBe(many.at(-1));
    expect(asked.at(-1)).toMatchObject({ order: "newest", limit: 200 });
    // The oldest first again is the server's answer too.
    await page.getByTestId("log-sort-time").click();
    await expect.poll(firstRow).toBe(many[0]);
    // By actor, every event is needed, after a refresh as before.
    await page.getByTestId("log-sort-actor").click();
    await expect.poll(() => asked.at(-1)).not.toHaveProperty("limit");
    await more(1000);
    const all = shown();
    await page.getByTestId("refresh").click();
    await expect.poll(count).toBe(`${all.length} of ${all.length} events`);
    expect(asked.at(-1)).not.toHaveProperty("limit");
  });
});

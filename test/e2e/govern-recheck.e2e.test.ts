// Card GV24's recheck in a real browser: the seven faults its reviewer found
// after the first round of fixes, held fixed, and what one product owes its
// reader: one name a page, the requests before the tools over them, the words
// of an item before its buttons, and never an error beside "loading".
import type { Page, Route } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approvalsWorkspace,
  builtUi,
  governWorkspace,
  provenanceWorkspace,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";
import { CONSOLE_PAGES } from "../../packages/view/src/index.ts";
import { consoleSuite, type Fixture, go, launch } from "./console.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the Govern console's recheck skipped: ${skip}\n`);

const API = "**/api/v1";
const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});
const focused = (page: Page, what: string) => page.evaluate(`document.activeElement?.${what}`);

describe.skipIf(skip !== undefined)("the Govern console's recheck", () => {
  const { browser } = launched as Exclude<typeof launched, { skip: string }>;
  const suite = consoleSuite(browser);
  let fixture: Fixture;
  let at: { url: string; key: string };
  let page: Page;

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await governWorkspace();
    at = await suite.serve(fixture.workspace, {
      now: fixture.workload.now,
      viewer: fixture.viewer,
    });
    // The served app counts its own guards: a cold one, then two warm, all well under 50 ms.
    for (let i = 0; i < 3; i++)
      await fetch(`${at.url}/api/v1/guard`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${at.key}` },
        body: JSON.stringify({ actor: fixture.viewer, question: "release" }),
      });
    page = await suite.signedIn(at);
    await page.getByTestId("overview-columns").waitFor();
  });
  afterAll(async () => {
    await suite.close();
    expect(suite.failures).toEqual([]);
  });

  it("1: a Workspace read that failed is said on the Workspace alone, and goes when it answers again", async () => {
    await page.route(`${API}/read`, (r) => r.abort("connectionrefused"));
    await go(page, "#/", "state-down");
    await go(page, "#/govern/decisions", "decisions-rule-table");
    expect(await page.getByTestId("state-down").count()).toBe(0);
    await page.unroute(`${API}/read`);
    await go(page, "#/", "lane-item");
    expect(await page.getByTestId("state-down").count()).toBe(0);
  });

  it("2: a recorded reason is drawn as recorded, a card number in a reviewer's own words too", async () => {
    const words = "refused by the reviewer (card V1234): see ADR 0042, (cards V1 and V2)";
    const event = {
      id: "01950000-0000-7000-8000-000000000001",
      seq: 0,
      ts: "2026-11-02T09:00:00.000Z",
      op: "write",
      item_id: null,
      actor: "person:lead",
      scope_from: null,
      scope_to: "team:core",
      decision: "deny",
      reason: words,
      policy_id: "p/write/team",
      item_ids: [],
      schema_version: 1,
    };
    const { op, decision, policy_id, actor, scope_from, scope_to } = event;
    const counts = {
      total: 1,
      rows: [{ op, decision, policy_id, actor, scope_from, scope_to, n: 1 }],
      days: [{ day: "2026-11-02", op, decision, n: 1 }],
    };
    await page.route(`${API}/events`, (r) => r.fulfill(json({ events: [event], counts })));
    await page.route(`${API}/events/attestations`, (r) => r.fulfill(json({ attestations: [] })));
    await go(page, "#/govern/log", "log-timeline-row");
    expect(await page.getByTestId("log-timeline-row").locator(".reason").textContent()).toBe(words);
    await go(page, "#/govern/decisions", "decisions-flagged-table");
    const flagged = page.getByTestId("decisions-flagged-table");
    expect(await flagged.locator("td.prose").textContent()).toBe(words);
    await page.unroute(`${API}/events`);
    await page.unroute(`${API}/events/attestations`);
  });

  it("3: the event table is one tab stop, walked by the arrow keys, Home and End", async () => {
    await go(page, "#/govern", "overview-columns");
    await go(page, "#/govern/log", "log-timeline-row");
    const rows = page.getByTestId("log-timeline-row");
    expect(await rows.count()).toBeGreaterThan(5);
    const stops = () => page.locator('[data-testid="log-timeline-row"][tabindex="0"]').count();
    expect(await stops()).toBe(1);
    const first = await rows.first().getAttribute("data-id");
    const second = await rows.nth(1).getAttribute("data-id");
    await page.locator('[data-testid="log-timeline-row"][tabindex="0"]').focus();
    expect(await focused(page, "dataset.id")).toBe(first);
    await page.keyboard.press("ArrowDown");
    expect(await focused(page, "dataset.id")).toBe(second);
    expect(await stops()).toBe(1);
    await page.keyboard.press("End");
    const last = fixture.timelineOf(fixture.viewer).at(-1)?.id;
    await expect.poll(() => focused(page, "dataset.id")).toBe(last);
    // Tab leaves the table: the next stop is no row of it.
    await page.keyboard.press("Tab");
    expect(await focused(page, "dataset.testid")).not.toBe("log-timeline-row");
  });

  it("the chain page says how far its check is, and that what it shows is the check before's until the new one ends", async () => {
    const p = await suite.signedIn(at);
    const asked: { check?: string }[] = [];
    // Two answers of a check under way, then the server's own.
    const steps = [
      { read: 1, of: 9, counted: 0, check: "one" },
      { read: 9, of: 9, counted: 500, check: "one" },
    ];
    let hold: (() => void) | undefined;
    await p.route(`${API}/audit/export`, async (r) => {
      asked.push(r.request().postDataJSON() as { check?: string });
      const step = steps[asked.length - 1];
      if (hold === undefined) await new Promise<void>((go) => (hold = go));
      return step === undefined ? r.continue() : r.fulfill(json({ progress: step }));
    });
    const progress = p.getByTestId("chain-progress");
    await go(p, "#/govern/log", "log-timeline-row");
    await expect.poll(() => asked.length).toBe(1);
    // Nothing is said of a check before the first.
    expect(await progress.count()).toBe(0);
    hold?.();
    await p.getByTestId("chain-stats").waitFor();
    expect(asked.map((a) => a.check)).toEqual([undefined, "one", "one"]);
    expect(await progress.count()).toBe(0);
    // Refresh: a check of its own, and the figures of the last one are said to be its.
    asked.length = 0;
    hold = undefined;
    await p.getByTestId("refresh").click();
    await progress.waitFor();
    expect(await progress.textContent()).toContain("is of the check before this one");
    expect(await p.getByTestId("chain-stats").count()).toBe(1);
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).not.toHaveProperty("check");
    (hold as (() => void) | undefined)?.();
    await progress.waitFor({ state: "detached" });
    await p.close();
  });

  it("4: below 900 px Escape closes the menu, and a page chosen from it takes the focus at its heading", async () => {
    const p = await suite.signedIn(at, "#/govern", { width: 360, height: 740 });
    await p.getByTestId("overview-columns").waitFor();
    const nav = p.getByRole("navigation", { name: "Pages" });
    await p.getByTestId("menu").click();
    await nav.getByTestId("nav-queue").focus();
    await p.keyboard.press("Escape");
    expect(await nav.isVisible()).toBe(false);
    expect(await focused(p, "dataset.testid")).toBe("menu");
    await p.getByTestId("menu").click();
    for (const [link, title] of [
      ["nav-withheld", "Withheld recall"],
      ["nav-workspace", "Workspace"],
      // The page one is on: the menu closes and its heading takes the focus all the same.
      ["nav-workspace", "Workspace"],
    ] as const) {
      if (!(await nav.isVisible())) await p.getByTestId("menu").click();
      await nav.getByTestId(link).click();
      expect(await nav.isVisible()).toBe(false);
      await expect
        .poll(() =>
          p.evaluate("[document.activeElement?.tagName, document.activeElement?.textContent]"),
        )
        .toEqual(["H1", title]);
    }
    await p.close();
  });

  it("every page chosen from the menu or the palette keeps the focus at its heading once it has loaded", async () => {
    const lost: string[] = [];
    // Below 900 px the menu closes over the page it opened, so its link cannot keep the focus.
    const p = await suite.signedIn(at, "#/findings", { width: 360, height: 740 });
    const at1 = "[document.activeElement?.tagName, document.activeElement?.textContent].join(' ')";
    // Loaded: the address named, and every call it made answered and drawn.
    const calls = new Set<unknown>();
    p.on("request", (r) => calls.add(r));
    p.on("requestfinished", (r) => calls.delete(r));
    p.on("requestfailed", (r) => calls.delete(r));
    const loaded = async (hash: string) => {
      await p.waitForFunction(`window.location.hash === ${JSON.stringify(hash)}`);
      for (let quiet = 0; quiet < 3; quiet = calls.size === 0 ? quiet + 1 : 0)
        await p.waitForTimeout(30);
    };
    for (const c of CONSOLE_PAGES) {
      for (const by of ["menu", "palette"] as const) {
        // From another page each time, so the page chosen is drawn from its loading state.
        const from = c.hash === "#/govern" ? "#/findings" : "#/govern";
        await go(p, from, "breadcrumbs");
        await loaded(from);
        if (by === "menu") {
          await p.getByTestId("menu").click();
          await p.getByTestId(c.testid).click();
        } else {
          await p.keyboard.press("Control+k");
          await p.getByTestId("palette-input").fill(c.title);
          await p.keyboard.press("Enter");
        }
        await loaded(c.hash);
        const where = await p.evaluate(at1);
        if (where !== `H1 ${c.title}`) lost.push(`${c.title} by the ${by}: ${where}`.slice(0, 90));
      }
    }
    expect(lost).toEqual([]);
    await p.close();
  });

  it("on a phone the Workspace says what each short value is: source and rank are labelled", async () => {
    const p = await suite.signedIn(at, "#/", { width: 360, height: 740 });
    await p.getByTestId("lane-item").first().waitFor();
    const label = (name: string) =>
      p.evaluate(
        `getComputedStyle(document.querySelector('[data-testid="lane-item"] [data-label="${name}"]'), "::before").content`,
      );
    expect(await p.locator('[data-testid="lane-item"] [data-label]').count()).toBeGreaterThan(1);
    expect(await label("source")).toContain("source");
    expect(await label("rank")).toContain("rank");
    await p.close();
  });

  it("5: the histogram's axis reaches each limit it marks, though no guard was that slow", async () => {
    await go(page, "#/govern/latency", "latency-histogram-chart");
    const chart = page.getByTestId("latency-histogram-chart");
    const limits = await chart
      .locator("g[data-limit]")
      .evaluateAll((g) => g.map((x) => x.getAttribute("data-limit")));
    expect(limits).toEqual(["10", "50"]);
    // Each marker stands at the right edge of the bucket that ends at its limit.
    for (const ms of ["10", "50"]) {
      const [line, bar] = (await page.evaluate(
        `(() => {
          const c = document.querySelector('[data-testid="latency-histogram-chart"]');
          const l = c.querySelector('g[data-limit="${ms}"] line').getBoundingClientRect();
          const bars = [...c.querySelectorAll('g[data-upper]')];
          const at = bars.findIndex((b) => b.dataset.upper === "${ms}");
          const r = bars[at]?.querySelector('rect').getBoundingClientRect();
          const next = bars[at + 1]?.querySelector('rect').getBoundingClientRect();
          return [l.left, r === undefined ? null : [r.right, next?.left ?? Infinity]];
        })()`,
      )) as [number, [number, number] | null];
      expect(bar, `a bucket ends at ${ms} ms`).not.toBeNull();
      expect(line).toBeGreaterThanOrEqual((bar?.[0] ?? 0) - 1);
      expect(line).toBeLessThanOrEqual((bar?.[1] ?? 0) + 1);
    }
  });

  it("6: the Workspace and an item's page say they are loading, as every page does", async () => {
    let release = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    await go(page, "#/govern", "overview-columns");
    await page.route(`${API}/read`, async (r: Route) => {
      await held;
      await r.continue();
    });
    await go(page, "#/", "state-loading");
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Workspace");
    release();
    await page.getByTestId("lane-item").first().waitFor();
    expect(await page.getByTestId("state-loading").count()).toBe(0);
    await page.unroute(`${API}/read`);
  });

  it("7: at 360 px every name beside a bar is read whole, so no two look alike", async () => {
    const p = await suite.signedIn(at, "#/govern", { width: 360, height: 740 });
    for (const [hash, ready] of [
      ["#/govern", "overview-columns"],
      ["#/govern/decisions", "decisions-rule-table"],
    ] as const) {
      await go(p, hash, ready);
      const cut = await p
        .locator(".barlist-key")
        .evaluateAll((keys) =>
          keys
            .filter((k) => k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1)
            .map((k) => k.textContent),
        );
      expect(cut, hash).toEqual([]);
      expect(await p.locator(".barlist-key").count()).toBeGreaterThan(3);
    }
    await p.close();
  });

  it("one name a page: the menu, the breadcrumb and the one h1 say the same", async () => {
    const wrong: string[] = [];
    for (const c of CONSOLE_PAGES) {
      await page.evaluate(`window.location.hash = ${JSON.stringify(c.hash)}`);
      await page.waitForLoadState("networkidle");
      const h1 = await page.getByRole("heading", { level: 1 }).allTextContents();
      const crumb = await page
        .getByTestId("breadcrumbs")
        .locator('[aria-current="page"]')
        .textContent();
      const menu = await page.getByTestId(c.testid).textContent();
      if (h1.length !== 1 || h1[0] !== c.title || crumb !== c.title || menu !== c.title)
        wrong.push(`${c.hash}: h1 ${JSON.stringify(h1)}, breadcrumb ${crumb}, menu ${menu}`);
    }
    expect(wrong).toEqual([]);
  });

  it("the overview gives guards a figure of their own, and its axes count in whole numbers", async () => {
    await go(page, "#/govern", "overview-columns");
    const mine = fixture.timelineOf(fixture.viewer).filter((e) => e.op === "read");
    const guards = mine.filter((e) => /; guard(;|$)/.test(e.reason));
    const of = (id: string) => page.getByTestId(id).locator(".stat-value").textContent();
    await expect.poll(() => of("stat-guards")).toBe(String(guards.length));
    expect(guards.length).toBeGreaterThan(0);
    expect(await of("stat-reads")).toBe(String(mine.length - guards.length));
    expect(await page.getByTestId("stat-guards").textContent()).toContain(
      `${guards.filter((e) => e.item_ids?.length === 0).length} given nothing`,
    );
    const ticks = await page.getByTestId("overview-columns").locator("g > .tick").allTextContents();
    for (const t of ticks.filter((x) => !x.includes("-"))) expect(t).toMatch(/^\d+$/);
  });

  it("the approval queue puts its requests first, each decided from a phone, every field named", async () => {
    const f = await approvalsWorkspace();
    const p = await suite.signedIn(
      await suite.serve(f.workspace, { now: f.workload.now, viewer: f.viewer }),
      "#/queue",
      { width: 360, height: 740 },
    );
    await p.getByTestId("queue-request").first().waitFor();
    for (const id of ["queue-approve", "queue-reject", "queue-reason"]) {
      const box = await p.getByTestId(id).first().boundingBox();
      expect(box, id).not.toBeNull();
      expect(box?.x, id).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 999), id).toBeLessThanOrEqual(360);
    }
    const nameless = await p.locator("main input, main select, main textarea").evaluateAll((all) =>
      all
        .filter((e) => {
          const f = e as unknown as { labels: { length: number } | null };
          return (f.labels?.length ?? 0) === 0 && e.getAttribute("aria-label") === null;
        })
        .map((e) => e.getAttribute("data-testid")),
    );
    expect(nameless).toEqual([]);
    await p.close();
  });

  it("an item's page gives its words before its buttons", async () => {
    const f = await provenanceWorkspace();
    const p = await suite.signedIn(
      await suite.serve(f.workspace, { now: f.workload.now, viewer: f.viewer }),
      "#/",
    );
    await p.getByTestId("lane-item-open").first().click();
    await p.getByTestId("item-page").waitFor();
    const top = async (id: string) => (await p.getByTestId(id).boundingBox())?.y ?? 0;
    expect(await top("item-summary")).toBeLessThan(await top("who-can-read-ask"));
    expect(await top("item-summary")).toBeLessThan(await top("told-panel-ask"));
    await p.close();
  });

  it("the event log keeps what the check proves in sight, and its technical notes in a block below the events", async () => {
    await go(page, "#/govern/log", "log-timeline-row");
    // The check is asked for once the events are in sight (card GV59d4).
    await page.getByTestId("chain-needs").waitFor();
    const notes = page.locator("details", { has: page.getByTestId("chain-notes") });
    expect(await notes.count()).toBe(1);
    expect(await page.getByTestId("chain-notes").isVisible()).toBe(false);
    const y = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())?.y ?? 0;
    expect(await y(notes)).toBeGreaterThan(await y(page.getByTestId("log-timeline-scroll")));
  });

  it("after a failure no page says it is still reading, and Refresh clears the failure once the server answers", async () => {
    const wrong: string[] = [];
    for (const c of CONSOLE_PAGES) {
      await go(page, "#/govern", "overview-columns");
      await page.route(`${API}/**`, (r) => r.abort("connectionrefused"));
      await page.evaluate(`window.location.hash = ${JSON.stringify(c.hash)}`);
      await page.getByTestId("refresh").click();
      const failed = page.locator('main [role="alert"]').first();
      await failed.waitFor();
      await page.waitForTimeout(100);
      const text = String(await page.locator("main").innerText());
      if (/\b(Reading|Loading) /.test(text)) wrong.push(`${c.hash} says both`);
      await page.unroute(`${API}/**`);
      await page.getByTestId("refresh").click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(100);
      if ((await page.locator('main [role="alert"]').count()) > 0)
        wrong.push(`${c.hash} keeps its failure`);
    }
    expect(wrong).toEqual([]);
  }, 120_000);

  it("a mistyped scope in View as is told as a scope that is none, by the page and by the server's answer", async () => {
    await go(page, "#/govern/view-as", "view-as-form");
    await page.getByTestId("view-as-id").fill("person:sam");
    await page.getByTestId("view-as-memberships").fill("person:sam, tem:core");
    await page.getByTestId("view-as-question").fill("release");
    await page.getByTestId("view-as-submit").click();
    const problem = await page.getByTestId("view-as-problem").textContent();
    expect(problem).toContain('"tem:core" is not a scope');
    expect(problem).toContain("team:<id>");
    // What the page lets through and the server refuses is told as a request to correct.
    await page.route(`${API}/guard/view-as`, (r) =>
      r.fulfill(json({ error: { code: "invalid_call", message: "the id is no actor's" } }, 400)),
    );
    await page.getByTestId("view-as-memberships").fill("team:core");
    await page.getByTestId("view-as-submit").click();
    const state = page.getByTestId("state-invalid");
    await state.waitFor();
    expect(await state.textContent()).toContain("the id is no actor's");
    expect(await state.textContent()).not.toMatch(/Not answered on this server/);
    await page.unroute(`${API}/guard/view-as`);
  });

  it("withheld recall says a reader can arrange the crossing itself", async () => {
    await go(page, "#/govern/withheld", "withheld-table");
    const text = String(await page.getByTestId("withheld").innerText());
    expect(text).toMatch(/guards of your own/);
    expect(text).toMatch(/exact count/);
  });

  it("the Workspace is dense rows on the shared table", async () => {
    await go(page, "#/", "lane-item");
    // An item's own facts are one row of a table, under one heading each.
    const heads = await page.getByTestId("lane").first().locator("thead th").allTextContents();
    expect(heads).toContain("Item");
    expect(heads).toContain("Status");
    const row = await page.getByTestId("lane-item").first().boundingBox();
    expect(row?.height).toBeLessThan(90);
  });
});

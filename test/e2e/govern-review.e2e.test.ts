// Card GV24's independent review in a real browser: each fault it reproduced,
// held fixed. The skip link stays on the page; no page of the operator's
// figures mounts before the session is known, and a refusal, a missing key
// and a down server read apart; every page fits a phone and a tablet; a log
// with its tail cut is never said to verify; twenty thousand events stay
// usable, and a page that fails to draw leaves the shell standing; the
// palette keeps the keyboard; a late answer never replaces a newer one; a
// held write is never drawn as allowed; an unknown address reads nothing.
// Then what every page owes a reader: a title, a main landmark, a refresh, a
// time its figures are of, and no card or decision number in its words.
import type { Page, Request, Route } from "playwright";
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
if (skip) process.stderr.write(`[e2e] the Govern console's review skipped: ${skip}\n`);

const id = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const API = "**/api/v1";
const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});
const hashOf = (page: Page) => page.evaluate("window.location.hash");
const focused = (page: Page) => page.evaluate("document.activeElement?.id");

/** `n` made events as the server answers them, one in four denied, a long reason on each. */
const events = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `01950000-0000-7000-8000-${String(i).padStart(12, "0")}`,
    seq: i,
    ts: new Date(Date.UTC(2026, 9, 1) + i * 60_000).toISOString(),
    op: i % 2 === 0 ? "write" : "read",
    item_id: null,
    actor: `person:p${i % 7}`,
    scope_from: null,
    scope_to: i % 2 === 0 ? "team:core" : null,
    decision: i % 4 === 0 ? "deny" : "allow",
    reason: `reason ${i}: ${"the plane says why at some length ".repeat(6)}end ${i}`,
    policy_id: `p/write/${i % 5}`,
    item_ids: [],
    schema_version: 1,
  }));

/** POST /events over `all`, as the server answers it: a page by its filter, order and limit, and the counts of all (card GV59d4). */
const served = (all: ReturnType<typeof events>) => async (route: Route) => {
  const { limit, order, filter, event_ids, counts } = route.request().postDataJSON() as {
    limit?: number;
    order?: string;
    filter?: { decisions?: string[] };
    event_ids?: string[];
    counts?: boolean;
  };
  const kept = all.filter(
    (e) =>
      (filter?.decisions === undefined || filter.decisions.includes(e.decision)) &&
      (event_ids === undefined || event_ids.includes(e.id)),
  );
  if (order === "newest") kept.reverse();
  const tally = (keyOf: (e: (typeof all)[number]) => object) => {
    const rows = new Map<string, { n: number }>();
    for (const e of all) {
      const key = JSON.stringify(keyOf(e));
      rows.set(key, { ...JSON.parse(key), n: (rows.get(key)?.n ?? 0) + 1 });
    }
    return [...rows.values()];
  };
  await route.fulfill(
    json({
      events: kept.slice(0, limit ?? kept.length),
      ...(limit === undefined ? {} : { more: kept.length > limit }),
      ...(counts !== true
        ? {}
        : {
            counts: {
              total: all.length,
              rows: tally(({ scope_from, scope_to, op, decision, policy_id, actor }) => ({
                ...{ scope_from, scope_to, op, decision, policy_id, actor },
              })),
              days: tally(({ ts, op, decision }) => ({ day: ts.slice(0, 10), op, decision })),
            },
          }),
    }),
  );
};

describe.skipIf(skip !== undefined)("the Govern console's review", () => {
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
    // The served app counts its own guards: a cold one, then two warm.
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

  it("finding 4: the skip link moves the focus to the page's content and stays on the page", async () => {
    await go(page, "#/govern/withheld", "withheld-table");
    await page.locator(".skip").focus();
    await page.keyboard.press("Enter");
    expect(await hashOf(page)).toBe("#/govern/withheld");
    expect(await focused(page)).toBe("console-content");
    expect(await page.getByTestId("withheld-table").count()).toBe(1);
  });

  it("finding 5: no page mounts before the session is known, so a key typed at a deep link shows its figures", async () => {
    for (const [hash, ready] of [
      ["#/govern/latency", "latency-stage-table"],
      ["#/govern/withheld", "withheld-table"],
    ] as const) {
      const p = await browser.newPage();
      const asked: string[] = [];
      p.on("request", (r) => asked.push(new URL(r.url()).pathname));
      await p.goto(`${at.url}/${hash}`);
      await p.getByTestId("key-input").waitFor();
      expect(asked.filter((a) => a.includes("/guard/"))).toEqual([]);
      await p.getByTestId("key-input").fill(at.key);
      await p.getByTestId("key-apply").click();
      await p.getByTestId(ready).waitFor();
      await p.close();
    }
  });

  it("finding 5: a refusal, a missing key, a down server and a fault are told apart, on the panel and on the overview", async () => {
    const p = await suite.signedIn(at, "#/govern/latency");
    await p.getByTestId("latency-stage-table").waitFor();
    const answers = [
      [
        "key",
        /needs a key/i,
        (r: Route) =>
          r.fulfill(json({ error: { code: "unauthorized", message: "expired key" } }, 401)),
      ],
      [
        "refused",
        /not shown to this viewer/i,
        (r: Route) =>
          r.fulfill(json({ error: { code: "forbidden_actor", message: "the operator's" } }, 403)),
      ],
      [
        "unanswered",
        /not answered on this server/i,
        (r: Route) =>
          r.fulfill(json({ error: { code: "invalid_call", message: "under the option" } }, 400)),
      ],
      ["down", /the server is not answering/i, (r: Route) => r.abort("connectionrefused")],
      [
        "error",
        /could not load/i,
        (r: Route) =>
          r.fulfill(json({ error: { code: "internal", message: "internal error" } }, 500)),
      ],
    ] as const;
    const said = new Set<string>();
    for (const [state, words, answer] of answers) {
      await p.route(`${API}/guard/stats`, answer);
      await go(p, "#/govern/latency", "latency");
      await p.getByTestId("refresh").click();
      const panel = p.getByTestId(`state-${state}`);
      await panel.waitFor();
      expect(await panel.textContent()).toMatch(words);
      await go(p, "#/govern", "overview-columns");
      const stat = p.getByTestId("stat-guard");
      await expect.poll(() => stat.textContent()).not.toContain("loading");
      said.add((await stat.textContent()) ?? "");
      await p.unroute(`${API}/guard/stats`);
    }
    expect([...said], "the overview says each apart").toHaveLength(answers.length);
    await p.close();
  });

  it("finding 6: at 360 and 768 px every page fits its window, its title in the first screen and the pages behind a menu", async () => {
    const lanes = await provenanceWorkspace();
    const queue = await approvalsWorkspace();
    const served = [
      { at, hashes: CONSOLE_PAGES.map((p) => p.hash) },
      {
        at: await suite.serve(lanes.workspace, { now: lanes.workload.now, viewer: lanes.viewer }),
        hashes: ["#/"],
      },
      {
        at: await suite.serve(queue.workspace, { now: queue.workload.now, viewer: queue.viewer }),
        hashes: ["#/queue"],
      },
    ];
    const wide: string[] = [];
    for (const width of [360, 768])
      for (const s of served) {
        const p = await suite.signedIn(s.at, "#/govern", { width, height: 740 });
        await p.getByTestId("overview-columns").waitFor();
        // The pages are behind a menu button that opens and closes them.
        const nav = p.getByRole("navigation", { name: "Pages" });
        expect(await nav.isVisible()).toBe(false);
        await p.getByTestId("menu").click();
        await nav.getByTestId("nav-decisions").click();
        await p.getByTestId("decisions-rule-table").waitFor();
        expect(await nav.isVisible()).toBe(false);
        for (const hash of s.hashes) {
          await p.evaluate(`window.location.hash = ${JSON.stringify(hash)}`);
          await p.waitForLoadState("networkidle");
          await p.waitForTimeout(150);
          const over = Number(
            await p.evaluate(
              "document.documentElement.scrollWidth - document.documentElement.clientWidth",
            ),
          );
          const top = Number(
            await p.evaluate(
              "document.querySelector('#console-content').getBoundingClientRect().top",
            ),
          );
          // A row's reason is inside its frame, not past its edge.
          const cut = Number(
            await p.evaluate(
              "[...document.querySelectorAll('.event-table .reason, .datatable td.prose')].filter((e) => e.getBoundingClientRect().right > e.closest('.table-scroll, .datatable-scroll').getBoundingClientRect().right + 1).length",
            ),
          );
          if (cut > 0) wide.push(`${hash} at ${width}: ${cut} reasons past the frame`);
          if (over > 0) wide.push(`${hash} at ${width}: ${over} px too wide`);
          if (top > 740 / 2) wide.push(`${hash} at ${width}: its content starts at ${top} px`);
        }
        await p.close();
      }
    expect(wide).toEqual([]);
  }, 180_000);

  it("finding 7: a log with its tail cut is never said to verify; the page says what it cannot see and what would", async () => {
    const cut = await governWorkspace();
    const db = cut.workspace.deps.db;
    const from = Number(db.prepare("SELECT max(seq) AS seq FROM events").get()?.seq) - 2;
    for (const table of ["explanations"])
      db.prepare(
        `DELETE FROM ${table} WHERE read_id IN (SELECT id FROM events WHERE seq >= ?)`,
      ).run(from);
    db.prepare("DELETE FROM event_attestations WHERE seq >= ?").run(from);
    db.prepare("DELETE FROM events WHERE seq >= ?").run(from);
    db.prepare("DELETE FROM chain_salts WHERE seq >= ?").run(from);
    // The head written back to the last link kept, as whoever cut the tail would.
    db.prepare("DELETE FROM chain WHERE seq >= ?").run(from);
    const last = db.prepare("SELECT pos, hash, seq FROM chain ORDER BY pos DESC LIMIT 1").get();
    db.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
      Number(last?.pos) + 1,
      String(last?.hash),
      Number(last?.seq),
    );
    const p = await suite.signedIn(
      await suite.serve(cut.workspace, { now: cut.workload.now, viewer: cut.viewer }),
      "#/govern/log",
    );
    const chain = p.getByTestId("chain-verified");
    await chain.waitFor();
    expect(await chain.textContent()).toMatch(/links are consistent/i);
    expect(await chain.textContent()).toMatch(/cut tail is not detectable here/i);
    expect(await chain.getAttribute("class")).toContain("tone-neutral");
    expect(await p.getByTestId("chain-stats").textContent()).not.toMatch(/verif/i);
    const needs = (await p.getByTestId("chain-needs").textContent()) ?? "";
    expect(needs).toContain("engram log verify --key");
    expect(needs).toContain("--checkpoint");
    await p.getByText("Technical notes on the check above").click();
    expect(await p.getByTestId("chain-notes").getByRole("listitem").count()).toBeGreaterThan(0);
    await p.close();
  });

  it("finding 8: twenty thousand events stay usable: few rows drawn, every row reached by the keyboard, sorted and filtered", async () => {
    const many = events(20_000);
    const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    p.on("pageerror", (e) => suite.failures.push(String(e)));
    await p.route(`${API}/events`, served(many));
    await p.route(`${API}/events/attestations`, (r) => r.fulfill(json({ attestations: [] })));
    await p.goto(`${at.url}/#/govern/decisions`);
    await p.getByTestId("key-input").fill(at.key);
    await p.getByTestId("key-apply").click();
    const table = p.getByTestId("decisions-flagged-table");
    await table.locator("tbody tr[data-key]").first().waitFor();
    const drawn = () => table.locator("tbody tr[data-key]").count();
    expect(await drawn()).toBeLessThan(200);
    // The newest first, and every one once it is asked for.
    await p.getByTestId("decisions-flagged-table-rest").click();
    await expect
      .poll(() => table.locator("table").getAttribute("aria-rowcount"), { timeout: 10_000 })
      .toBe("5001");
    expect(await drawn()).toBeLessThan(200);
    await table.locator("tbody tr[data-key]").first().focus();
    await p.keyboard.press("End");
    // Newest first, so the last is the first denial, reached and focused.
    const oldest = many[0]?.id as string;
    await expect
      .poll(() => p.evaluate("document.activeElement?.getAttribute('data-key')"))
      .toBe(oldest);
    expect(await drawn()).toBeLessThan(200);
    await p.keyboard.press("Home");
    await expect
      .poll(() => p.evaluate("document.activeElement?.getAttribute('data-key')"))
      .toBe(many[19_996]?.id);
    await p.getByTestId("decisions-flagged-table-filter").fill("end 4000");
    await expect.poll(drawn).toBe(1);
    // The overview and the log draw the same events.
    await go(p, "#/govern", "overview-columns");
    await go(p, "#/govern/log", "log-timeline-row");
    expect(await p.getByTestId("log-timeline-row").count()).toBeLessThan(200);
    // The reason is read in full in its row, not cut with an ellipsis.
    const reason = p.getByTestId("log-timeline-row").first().locator(".reason");
    expect(await reason.textContent()).toMatch(/end \d+$/);
    expect(
      await reason.evaluate(
        (e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight,
      ),
    ).toBe(true);
    await p.close();
  }, 120_000);

  it("finding 8: a page that fails to draw says so inside the shell, and the next page works", async () => {
    const p = await browser.newPage();
    const counts = { total: 2, rows: [{ op: 1, n: 1 }, null], days: [] };
    await p.route(`${API}/events`, (r) => r.fulfill(json({ events: [{ op: 1 }, null], counts })));
    await p.goto(`${at.url}/#/govern/decisions`);
    await p.getByTestId("key-input").fill(at.key);
    await p.getByTestId("key-apply").click();
    const fault = p.getByTestId("page-fault");
    await fault.waitFor();
    expect(await fault.getAttribute("role")).toBe("alert");
    await go(p, "#/govern/withheld", "withheld-table");
    expect(await p.getByTestId("page-fault").count()).toBe(0);
    await p.close();
  });

  it("finding 9: the palette keeps the keyboard: Escape after Tab, the selected option in view, the focus given back", async () => {
    await go(page, "#/govern/withheld", "withheld-table");
    await page.getByTestId("withheld-minimum").focus();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Go to a page" });
    await dialog.waitFor();
    for (let i = 0; i < CONSOLE_PAGES.length - 1; i++) await page.keyboard.press("ArrowDown");
    const last = dialog.getByRole("option", { selected: true });
    expect(await last.getAttribute("data-page")).toBe(CONSOLE_PAGES.at(-1)?.id);
    expect(
      await last.evaluate((e) => {
        const box = e.getBoundingClientRect();
        const list = e.parentElement?.getBoundingClientRect() ?? box;
        return box.top >= list.top - 1 && box.bottom <= list.bottom + 1;
      }),
    ).toBe(true);
    await page.keyboard.press("Tab");
    expect(await page.evaluate("document.activeElement?.closest('[role=dialog]') !== null")).toBe(
      true,
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    expect(await page.evaluate("document.activeElement?.getAttribute('data-testid')")).toBe(
      "withheld-minimum",
    );
  });

  it("finding 10: view as: an answer that comes late never replaces a newer one", async () => {
    await go(page, "#/govern/view-as", "view-as-form");
    let n = 0;
    await page.route(`${API}/guard/view-as`, async (r) => {
      n++;
      if (n === 1) await new Promise((done) => setTimeout(done, 1200));
      await r.continue();
    });
    await page.getByTestId("view-as-id").fill("person:slow");
    await page.getByTestId("view-as-memberships").fill("team:core");
    await page.getByTestId("view-as-question").fill("release");
    await page.getByTestId("view-as-submit").click();
    await page.getByTestId("view-as-id").fill("person:sam");
    await page.getByTestId("view-as-submit").click();
    const headline = page.getByTestId("view-as-headline");
    await expect.poll(() => headline.textContent()).toContain("person:sam");
    await page.waitForTimeout(1500);
    expect(n).toBe(2);
    expect(await headline.textContent()).toContain("person:sam");
    await page.unroute(`${API}/guard/view-as`);
  });

  it("finding 10: scope diff: a comparison of the scope left behind never lands under the scope chosen", async () => {
    await page.route(`${API}/diff`, async (r) => {
      const { scope } = r.request().postDataJSON() as { scope: string };
      if (scope !== "team:core") await new Promise((done) => setTimeout(done, 1000));
      await r.continue();
    });
    await go(page, "#/diff", "scope-diff");
    const scopes = page.getByLabel("Scope", { exact: true });
    expect(await scopes.inputValue()).not.toBe("team:core");
    await scopes.selectOption("team:core");
    await page.waitForTimeout(1500);
    // Nothing of the first scope's comparison, which answered after the change.
    expect(await page.getByTestId("scope-diff-answer").count()).toBe(0);
    await page.unroute(`${API}/diff`);
  });

  it("finding 11: a held write is counted apart from the allowed ones, alike on the overview and on decisions", async () => {
    await go(page, "#/govern", "overview-columns");
    const writes = page.getByTestId("stat-writes");
    await expect.poll(() => writes.textContent()).toMatch(/held/);
    const held = await fixture.workspace.plane.approvals(
      fixture.viewer as never,
      fixture.workload.now,
    );
    expect(held.length).toBeGreaterThan(0);
    const mine = fixture.timelineOf(fixture.viewer).filter((e) => e.op === "write");
    const opened = new Set(held.map((r) => r.opened_by));
    const heldN = mine.filter((e) => opened.has(e.id)).length;
    const denied = mine.filter((e) => e.decision === "deny").length;
    const allowed = mine.length - heldN - denied;
    expect(await writes.textContent()).toContain(
      `${allowed} allowed, ${heldN} held, ${denied} denied`,
    );
    // The bars and columns draw the held one apart too.
    expect(
      await page.getByTestId("overview-columns").locator("rect.seg-held").count(),
    ).toBeGreaterThan(0);
    await go(page, "#/govern/decisions", "decisions-rule-table");
    const org = page
      .getByTestId("decisions-rule-table")
      .locator('tr[data-key="fixture.govern/write/org"] td');
    const cells = await org.allTextContents();
    // Rule, allowed, held, asked, denied, total.
    expect(cells.slice(0, 6)).toEqual(["fixture.govern/write/org", "0", "1", "0", "0", "1"]);
  });

  it("the overview leads with writes: reads are nearly always allowed and stand apart", async () => {
    await go(page, "#/govern", "overview-columns");
    const labels = await page
      .getByTestId("overview-stats")
      .locator(".stat-label")
      .allTextContents();
    expect(labels[0]).toBe("Writes");
    expect(labels).toContain("Reads");
    const panels = await page.getByTestId("overview").locator(".panel h2").allTextContents();
    expect(panels[0]).toBe("Writes over time");
    // The guards are reads counted apart (card GV24's recheck): the two are every read.
    const reads = fixture.timelineOf(fixture.viewer).filter((e) => e.op === "read").length;
    const of = async (id: string) =>
      Number(await page.getByTestId(id).locator(".stat-value").textContent());
    expect((await of("stat-reads")) + (await of("stat-guards"))).toBe(reads);
  });

  it("served is judged against one stated level per percentile, the same in the table and the histogram", async () => {
    await go(page, "#/govern/latency", "latency-stage-table");
    const served = page.getByTestId("latency-stage-table").locator('tr[data-key="served"]');
    const text = (await served.textContent()) ?? "";
    expect(text).toContain("10 ms");
    expect(text).toContain("50 ms");
    const chart = page.getByTestId("latency-histogram-chart");
    expect(await chart.getAttribute("aria-label")).toMatch(/p50 limit 10 ms.*p99 limit 50 ms/);
  });

  it("an unknown address shows no page and records no read", async () => {
    await go(page, "#/govern", "overview-columns");
    const before = fixture.workspace.plane.events().length;
    for (const hash of ["#/nowhere", "#/govern/nowhere", "#/queue/extra", "#/item/a/b"]) {
      await go(page, hash, "no-page");
      await page.waitForTimeout(150);
    }
    expect(fixture.workspace.plane.events()).toHaveLength(before);
  });

  it("every page has a title, one main landmark, a refresh and an as-of time, and names no card or decision record", async () => {
    const numbered: string[] = [];
    for (const p of CONSOLE_PAGES) {
      await page.evaluate(`window.location.hash = ${JSON.stringify(p.hash)}`);
      await expect.poll(() => page.title()).toBe(`${p.title}, Engram`);
      await page.waitForLoadState("networkidle");
      expect(await page.getByRole("main").count(), p.hash).toBe(1);
      await expect
        .poll(() => page.getByTestId("as-of").textContent(), { message: p.hash })
        .toMatch(/\d\d:\d\d/);
      expect(await page.getByTestId("refresh").count(), p.hash).toBe(1);
      const text = String(await page.evaluate("document.body.innerText"));
      const titles = String(
        await page.evaluate(
          "[...document.querySelectorAll('[title],[aria-label]')].map((e) => e.getAttribute('title') + ' ' + e.getAttribute('aria-label')).join('\\n')",
        ),
      );
      for (const m of `${text}\n${titles}`.matchAll(
        /\b(?:cards? [A-Z]+\d|ADR \d{4}|[A-Z]{2,3}\d+\b.{0,20})/g,
      ))
        if (/^(card|ADR|GV|TW|RV|OKP|PC)/.test(m[0])) numbered.push(`${p.hash}: ${m[0]}`);
      // The routes a page reads are kept in its details, not under its title.
      if (p.hash.startsWith("#/govern")) {
        expect(await page.locator("details.page-about").count(), p.hash).toBe(1);
        expect(text, p.hash).not.toMatch(/(POST|GET) \//);
      }
    }
    expect(numbered).toEqual([]);
  }, 90_000);

  it("an item's page, drawn from the workspace's read, keeps that read's time", async () => {
    await go(page, "#/", "lane-item-open");
    const time = () => page.getByTestId("as-of").textContent();
    await expect.poll(time).toMatch(/\d\d:\d\d/);
    await page.getByTestId("lane-item-open").first().click();
    await page.getByTestId("item-page").waitFor();
    expect(await time()).toMatch(/\d\d:\d\d/);
  });

  it("refresh reads the page again and moves its as-of time, keeping what was typed", async () => {
    await go(page, "#/govern/view-as", "view-as-form");
    await page.getByTestId("view-as-question").fill("half typed");
    await page.getByTestId("refresh").click();
    expect(await page.getByTestId("view-as-question").inputValue()).toBe("half typed");
    await go(page, "#/govern/decisions", "decisions-rule-table");
    const before = fixture.workspace.plane.events().length;
    let asked = 0;
    // Its counts are asked for once; the writes the queue holds are asked for by their ids beside them.
    const count = (r: Request) => {
      if (r.url().endsWith("/api/v1/events") && r.postDataJSON().counts === true) asked++;
    };
    page.on("request", count);
    await page.getByTestId("refresh").click();
    await expect.poll(() => asked).toBe(1);
    page.off("request", count);
    expect(fixture.workspace.plane.events()).toHaveLength(before);
  });

  it("times read as a person writes them, the exact UTC on hover and on focus", async () => {
    await go(page, "#/govern/log", "log-timeline-row");
    const time = page.getByTestId("log-timeline-row").first().locator("time");
    expect(await time.textContent()).toMatch(/^\d{1,2} [A-Z][a-z]{2} 2026, \d\d:\d\d$/);
    expect(await time.getAttribute("title")).toMatch(/^2026-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} UTC$/);
    await page.getByTestId("log-timeline-row").first().focus();
    expect(
      await page.evaluate(
        "getComputedStyle(document.querySelector('[data-testid=log-timeline-row] time'), '::after').content",
      ),
    ).toContain("UTC");
  });

  it("no old figure stands after the viewer changes: a waiver's viewer switched while the next answer is held back", async () => {
    const { listen } = await import("../../packages/ui/test/workspace.ts");
    const s = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    const p = await browser.newPage();
    await p.goto(`${s.url}/#/queue`);
    const as = async (who: string, scopes: string) => {
      await p.getByTestId("viewer-id").fill(who);
      await p.getByTestId("viewer-memberships").fill(scopes);
      await p.getByTestId("viewer-apply").click();
    };
    await as("person:lead", "person:lead, team:core, org");
    for (const [hash, shown] of [
      ["#/queue", "queue-request"],
      ["#/govern", "overview-columns"],
    ] as const) {
      await go(p, hash, shown);
      await p.route(`${API}/**`, async (r) => {
        await new Promise((done) => setTimeout(done, 700));
        await r.continue().catch(() => undefined);
      });
      // The same id with fewer scopes is another viewer.
      await as("person:lead", "person:lead");
      await p.waitForTimeout(150);
      expect(await p.getByTestId(shown).count(), hash).toBe(0);
      await p.unroute(`${API}/**`);
      await p.waitForTimeout(800);
      await as("person:lead", "person:lead, team:core, org");
    }
    await p.close();
    await s.close();
  });

  it("the chain's break is told by the answer's code, whatever its words", async () => {
    const p = await suite.signedIn(at, "#/govern/withheld");
    await p.route(`${API}/audit/export`, (r) =>
      r.fulfill(json({ error: { code: "broken_chain", message: "autre chose" } }, 400)),
    );
    await go(p, "#/govern/log", "chain-broken");
    await p.unroute(`${API}/audit/export`);
    await p.route(`${API}/audit/export`, (r) =>
      r.fulfill(json({ error: { code: "invalid_call", message: "the log does not verify" } }, 400)),
    );
    await p.getByTestId("refresh").click();
    await p.getByTestId("state-unanswered").waitFor();
    expect(await p.getByTestId("chain-broken").count()).toBe(0);
    await p.close();
    void id;
  });
});

// Layer 6 (docs/conventions/testing.md), card GV24 in a real browser: the
// Govern console on its fixture workspace (fixtures/workspaces/govern/), the
// lead viewing by an API key on a server with credentials, named a stats
// reader. The shell (sidebar, breadcrumbs, palette, deep links), each of the
// console's pages, and what none of them may show: sam reaches a pay team the
// lead is not in, and nothing of its item, no id, no word, no count, reaches
// any page. Then what each page says when it is refused (the waiver, a viewer
// who is no stats reader), not answered (responses.noninterference), or bad
// news (a log whose chain does not verify). The latency page's times are the
// fixture's scripted timer's and measure nothing.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  builtUi,
  createKey,
  governWorkspace,
  type Listening,
  listen,
  openCredentials,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";

const id = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** The pay team's item: its id and a word only it holds. */
const HIDDEN = [id(105), "canary"];

async function launch(): Promise<{ browser: Browser } | { skip: string }> {
  try {
    return { browser: await chromium.launch() };
  } catch (e) {
    const reason = `Chromium is not available (${String(e).split("\n")[0]}); run pnpm exec playwright install chromium`;
    if (process.env.CI) throw new Error(reason);
    return { skip: reason };
  }
}

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
// Written to stderr directly: vitest drops console output of a file whose tests all skip.
if (skip) process.stderr.write(`[e2e] the Govern console skipped: ${skip}\n`);

type Fixture = Awaited<ReturnType<typeof governWorkspace>>;
type HeldActor = Parameters<typeof createKey>[1]["actor"];

/** The rows of a console table, by the key each carries. */
const keys = (page: Page, table: string) =>
  page
    .getByTestId(table)
    .locator("tbody tr[data-key]")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-key")));

describe.skipIf(skip !== undefined)("the Govern console", () => {
  const { browser } = launched as { browser: Browser };
  const dir = mkdtempSync(join(tmpdir(), "engram-e2e-govern-"));
  const open: Listening[] = [];
  const failures: string[] = [];
  let fixture: Fixture;
  let server: Listening;
  let page: Page;
  let key: string;

  /** A server over `workspace` whose keys are the lead's and sam's, the lead a stats reader. */
  async function serve(workspace: Fixture["workspace"], now: string) {
    const file = join(dir, `keys-${open.length}.json`);
    const made = (actor: unknown) =>
      createKey(file, { actor: actor as HeldActor, expires: "2026-12-31T00:00:00.000Z", now }).key;
    const { lead, sam } = fixture.workload.actors;
    const held = { lead: made(lead), sam: made(sam) };
    const credentials = openCredentials({ keys: file }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    const s = await listen(workspace, {
      port: 0,
      now: () => now,
      auth: { credentials },
      statsReaders: ["person:lead"],
    });
    open.push(s);
    return { server: s, held };
  }

  /** A page at `hash`, signed in with `key`; a page error or an unexpected console error fails the suite. */
  async function signedIn(url: string, credential: string, hash = "#/govern") {
    const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    p.on("pageerror", (e) => failures.push(String(e)));
    await p.goto(`${url}/${hash}`);
    await p.getByTestId("key-input").fill(credential);
    await p.getByTestId("key-apply").click();
    await p.getByTestId("viewer-current").waitFor();
    return p;
  }

  const go = async (hash: string, ready: string) => {
    await page.evaluate(`window.location.hash = ${JSON.stringify(hash)}`);
    await page.getByTestId(ready).waitFor();
  };

  /** Nothing of the pay team's item in the whole document. */
  const clean = async (p = page) => {
    const html = await p.content();
    for (const h of HIDDEN) expect(html, `the page names ${h}`).not.toContain(h);
  };

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await governWorkspace();
    const s = await serve(fixture.workspace, fixture.workload.now);
    server = s.server;
    key = s.held.lead;
    // The served app counts its own guards: these seven, the first kept apart as cold.
    for (let i = 0; i < 7; i++) {
      const r = await fetch(`${server.url}/api/v1/guard`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ actor: fixture.viewer, question: "release" }),
      });
      expect(r.status).toBe(200);
    }
    page = await signedIn(server.url, key);
  });

  afterAll(async () => {
    await browser.close();
    for (const s of open) await s.close();
    rmSync(dir, { recursive: true, force: true });
    expect(failures).toEqual([]);
  });

  it("opens at a deep link, inside a shell that says where one is and as whom", async () => {
    await page.getByTestId("overview").waitFor();
    expect(await page.getByTestId("viewer-current").textContent()).toBe("person:lead");
    expect(await page.getByTestId("topbar-policy").textContent()).toContain("fixture.govern v1");
    const crumbs = page.getByRole("navigation", { name: "Breadcrumbs" });
    expect(await crumbs.getByRole("listitem").allTextContents()).toEqual([
      "Engram",
      "Govern",
      "Overview",
    ]);
    const pages = page.getByRole("navigation", { name: "Pages" });
    expect(await pages.locator('[aria-current="page"]').textContent()).toBe("Overview");
    // The sidebar stands beside the page, not under it (the inspector's old
    // stylesheet once placed it there).
    const side = await page.locator(".sidebar").boundingBox();
    const main = await page.locator(".console-main").boundingBox();
    expect(side?.x).toBe(0);
    expect(side?.y).toBe(0);
    expect(main?.x).toBeGreaterThanOrEqual(side?.width ?? 0);
    // Arriving at the console's own pages records no read of the viewer's.
    const reads = () =>
      fixture.workspace.plane.events().filter((e) => e.op === "read" && !/; guard/.test(e.reason));
    const before = reads().length;
    await go("#/govern/decisions", "decisions-rule-table");
    await go("#/govern/log", "chain-stats");
    await go("#/govern", "overview-columns");
    expect(reads()).toHaveLength(before);
  });

  it("the overview counts what the lead may see and says what waits", async () => {
    const own = fixture.timelineOf(fixture.viewer).length;
    await go("#/govern", "overview-columns");
    const of = (id: string) => page.getByTestId(id).locator(".stat-value").textContent();
    await expect.poll(() => of("stat-held")).toBe("1");
    // Writes, other changes, guards and other reads are the whole of what the lead may see.
    const parts = await Promise.all(
      ["stat-writes", "stat-others", "stat-guards", "stat-reads"].map(of),
    );
    expect(parts.reduce((n, p) => n + Number(p), 0)).toBe(own);
    await expect.poll(() => page.getByTestId("attention-row").count()).toBeGreaterThan(0);
    const waits = page.locator('[data-testid="attention-row"][data-id="requests"]');
    expect(await waits.textContent()).toContain("waits for review");
    await waits.getByRole("link", { name: "Open the queue" }).click();
    await page.getByTestId("queue").waitFor();
    await clean();
  });

  it("the palette finds a page by the keyboard, and closes on Escape", async () => {
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Go to a page" });
    await dialog.waitFor();
    await page.keyboard.type("slo");
    expect(await dialog.getByRole("option").first().getAttribute("data-page")).toBe("latency");
    await page.keyboard.press("Enter");
    await page.getByTestId("latency-stage-table").waitFor();
    expect(await page.evaluate("window.location.hash")).toBe("#/govern/latency");
    await page.keyboard.press("Control+k");
    await dialog.waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  });

  it("guard latency shows the recorded stages with their verdicts, the cold guard apart, and the hit rate", async () => {
    await go("#/govern/latency", "latency-stage-table");
    expect(await keys(page, "latency-stage-table")).toEqual([
      "resolve",
      "fetch",
      "filter",
      "rank",
      "record",
      "guard",
      "served",
    ]);
    const verdicts = await page
      .getByTestId("latency-stage-table")
      .locator("[data-verdict]")
      .evaluateAll((v) => v.map((x) => x.getAttribute("data-verdict")));
    // Five stages' medians, and the served time's median and p99.
    expect(verdicts).toHaveLength(7);
    for (const v of verdicts) expect(["within", "over", "spans", "too_few"]).toContain(v);
    // Six warm guards say nothing about a p99, and the page says so.
    expect(await page.getByTestId("latency-p99").textContent()).toContain("needs 100 warm guards");
    expect(await page.getByTestId("latency-cold").textContent()).toContain(
      "First guard after start1",
    );
    expect(await page.getByTestId("latency-snapshot").textContent()).toMatch(/\d+\.\d%/);
    await page.getByTestId("latency-stage").selectOption("fetch");
    const chart = page.getByRole("img", { name: /^fetch time: 6 guards .*p50 limit 15 ms$/ });
    await chart.waitFor();
  });

  it("decisions: every breakdown, a sorted and filtered table, and a row opened by the keyboard", async () => {
    await go("#/govern/decisions", "decisions-rule-table");
    const rules = page.getByTestId("decisions-rule-table");
    expect((await keys(page, "decisions-rule-table"))[0]).toBe("fixture.govern/read/person");
    const total = rules.getByRole("columnheader", { name: "Total" });
    expect(await total.getAttribute("aria-sort")).toBe("descending");
    await total.getByRole("button").click();
    expect(await total.getAttribute("aria-sort")).toBe("ascending");
    // Per actor: the acts of sam's the lead may see, and none in the pay team.
    expect(await page.getByTestId("decisions-scopes").textContent()).not.toContain("team:pay");
    await clean();
    const flagged = page.getByTestId("decisions-flagged-table");
    expect(await flagged.locator("tbody tr[data-key]").count()).toBe(2);
    await flagged.locator("tbody tr[data-key]").first().focus();
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate("document.activeElement?.textContent")).toContain("denied");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate("window.location.hash")).toBe(`#/item/${id(108)}`);
  });

  it("view as sam: the lead's own items sam would be given, with level and category, and nothing of the pay team", async () => {
    await go("#/govern/view-as", "view-as-form");
    const before = fixture.workspace.plane.events().length;
    await page.getByTestId("view-as-id").fill("person:sam");
    await page.getByTestId("view-as-memberships").fill("person:sam, team:core, team:pay");
    await page.getByTestId("view-as-question").fill("release");
    await page.getByTestId("view-as-submit").click();
    await page.getByTestId("view-as-table").waitFor();
    expect((await keys(page, "view-as-table")).sort()).toEqual([101, 102, 103, 104].map(id));
    const pay = page.getByTestId("view-as-table").locator(`tr[data-key="${id(103)}"]`);
    expect(await pay.textContent()).toMatch(/sensitive.*pay/);
    await clean();
    // One read, the lead's, naming sam; none in sam's name.
    const added = fixture.workspace.plane.events().slice(before);
    expect(added.map((e) => [e.op, e.actor])).toEqual([["read", "person:lead"]]);
    expect(added[0]?.reason).toMatch(/; viewing as person:sam \(level person, member of .+\)$/);
    // Under support sam is cleared to normal, in general alone.
    await page.getByTestId("view-as-purpose").selectOption("support");
    await page.getByTestId("view-as-submit").click();
    await expect
      .poll(async () => (await keys(page, "view-as-table")).sort())
      .toEqual([101, 102].map(id));
    expect(await page.getByTestId("view-as-headline").textContent()).toContain("purpose support");
    await clean();
  });

  it("withheld recall: counts per purpose and category, a small one not told, no id, actor or scope", async () => {
    await go("#/govern/withheld", "withheld-table");
    const row = (purpose: string) =>
      page
        .locator(`[data-testid="withheld-row"][data-purpose="${purpose}"]`)
        .locator("td")
        .allTextContents();
    // This server counts seven guards, so six for support would say one was not: not shown.
    expect((await row("support"))[0]).toBe("not shown");
    for (let i = 0; i < 5; i++)
      await fetch(`${server.url}/api/v1/guard`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ actor: fixture.viewer, question: "release" }),
      });
    await page.getByTestId("refresh").click();
    await expect.poll(async () => (await row("support"))[0]).toBe("5 to 9");
    // Guards, found nothing, then the items cut per category.
    expect(await row("support")).toEqual([
      "5 to 9",
      "not shown",
      "not shown",
      "not shown",
      "not shown",
    ]);
    expect((await row("payroll"))[0]).toBe("not shown");
    const text = (await page.getByTestId("withheld").textContent()) ?? "";
    expect(text).not.toMatch(/person:|team:|0194/);
    // It never claims to say nothing of one person, and a higher minimum hides more.
    expect(text).toContain("One act can still move a count across a step");
    expect(text).not.toMatch(/nothing about one person|fewer than/);
    await page.getByTestId("withheld-minimum").selectOption("10");
    await expect.poll(async () => (await row("support"))[0]).toBe("not shown");
  });

  it("the log page says the links are consistent, that no checkpoint vouches for the end, and lists the lead's events", async () => {
    await go("#/govern/log", "chain-stats");
    expect(await page.getByTestId("chain-verified").textContent()).toContain(
      "Links are consistent",
    );
    expect(await page.getByTestId("chain-checkpoint").textContent()).toContain("none");
    expect(await page.getByTestId("chain-as-of").textContent()).toMatch(/^Checked as of event \d+/);
    await page.getByTestId("log-timeline-row").first().click();
    await page.getByTestId("log-detail").waitFor();
    await clean();
  });

  it("a narrow window keeps every page reachable and scrolls nothing sideways", async () => {
    await page.setViewportSize({ width: 420, height: 900 });
    for (const [hash, ready] of [
      ["#/govern", "overview-columns"],
      ["#/govern/latency", "latency-stage-table"],
      ["#/govern/withheld", "withheld-table"],
    ] as const) {
      await go(hash, ready);
      const over = await page.evaluate(
        "document.documentElement.scrollWidth - document.documentElement.clientWidth",
      );
      expect(over, `${hash} is wider than the window`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1360, height: 900 });
  });

  it("a viewer who is no stats reader is told so, and sees its own decisions all the same", async () => {
    const { server: s, held } = await serve(fixture.workspace, fixture.workload.now);
    const other = await signedIn(s.url, held.sam);
    await other.getByTestId("overview-columns").waitFor();
    await expect
      .poll(() => other.getByTestId("stat-guard").textContent())
      .toContain("not shown to this viewer");
    for (const hash of ["#/govern/latency", "#/govern/withheld"]) {
      await other.goto(`${s.url}/${hash}`);
      await other.getByTestId("state-refused").waitFor();
      expect(await other.getByTestId("state-refused").textContent()).toContain("--stats-reader");
    }
    await other.close();
  });

  it("under the noninterference option the operator's counts and the head are said to be not answered, never zero", async () => {
    const { server: s, held } = await serve(
      { ...fixture.workspace, responses: { noninterference: true } },
      fixture.workload.now,
    );
    const other = await signedIn(s.url, held.lead);
    await other.getByTestId("topbar-noninterference").waitFor();
    await other.getByTestId("overview-columns").waitFor();
    for (const [hash, table] of [
      ["#/govern/latency", "latency-stage-table"],
      ["#/govern/withheld", "withheld-table"],
    ] as const) {
      await other.evaluate(`window.location.hash = ${JSON.stringify(hash)}`);
      await other.getByTestId("state-unanswered").waitFor();
      expect(await other.getByTestId(table).count()).toBe(0);
    }
    await other.evaluate('window.location.hash = "#/govern/log"');
    await other.getByTestId("chain-stats").waitFor();
    expect(await other.getByTestId("chain-head").textContent()).toContain("not answered");
    expect(await other.getByTestId("chain-checkpoint").textContent()).toContain("not answered");
    await clean(other);
    await other.close();
  });

  it("under --insecure-loopback view as is refused with what to do instead", async () => {
    const s = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    open.push(s);
    const other = await browser.newPage();
    await other.goto(`${s.url}/#/govern/view-as`);
    await other.getByTestId("view-as-id").fill("person:sam");
    await other.getByTestId("view-as-question").fill("release");
    await other.getByTestId("view-as-submit").click();
    await other.getByTestId("state-refused").waitFor();
    expect(await other.getByTestId("state-refused").textContent()).toContain("--keys");
    await other.close();
  });

  // Last: it breaks its own log.
  it("a log edited behind the plane is told as a broken chain, in an alert", async () => {
    const broken = await governWorkspace();
    broken.workspace.deps.db
      .prepare("UPDATE events SET body = replace(body, 'passes', 'passed') WHERE seq = 0")
      .run();
    const { server: s, held } = await serve(broken.workspace, broken.workload.now);
    const other = await signedIn(s.url, held.lead, "#/govern/log");
    await other.getByTestId("chain-broken").waitFor();
    const alert = other.getByRole("alert").filter({ hasText: "does not verify" });
    expect(await alert.textContent()).toContain("engram log verify");
    expect(await other.getByTestId("chain-stats").count()).toBe(0);
    await other.close();
  });
});

// The frozen products' pages keep what the console promises of every page
// (cards GV24's review and rechecks), on the one build that has them
// (packages/ui/src/frozen/types.ts, make ui-frozen). The console that ships
// has none of them (govern-only.e2e.test.ts); their code is kept, so its
// tests are too: these are the cases the console's own suites held of them.
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtUi, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  approvalsWorkspace,
  governWorkspace,
  proceduresReviewWorkspace,
  twinAskWorkspace,
  twinProfileWorkspace,
} from "../../packages/ui/test/workspace.ts";
import { FROZEN_PAGES } from "../../packages/view/src/index.ts";
import { consoleSuite, type Fixture, go, launch } from "./console.ts";
import { raw, times } from "./times.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the frozen products' pages skipped: ${skip}\n`);

const API = "**/api/v1";

describe.skipIf(skip !== undefined)(
  "the frozen products' pages, in the build that has them",
  () => {
    const { browser } = launched as Exclude<typeof launched, { skip: string }>;
    const suite = consoleSuite(browser);
    let at: { url: string; key: string };
    let page: Page;
    const over = async (make: () => Promise<unknown>, hash: string, as?: string) => {
      const f = (await make()) as Fixture;
      const viewer = as === undefined ? f.viewer : f.workload.actors[as];
      const to = await suite.serve(f.workspace, { now: f.workload.now, viewer, ui: UI_DIST });
      return suite.signedIn(to, hash);
    };
    /** Follows a page's calls: resolves once it is at `hash` and all it asked is answered. */
    const follow = (p: Page) => {
      const calls = new Set<unknown>();
      p.on("request", (r) => calls.add(r));
      p.on("requestfinished", (r) => calls.delete(r));
      p.on("requestfailed", (r) => calls.delete(r));
      return async (hash: string) => {
        await p.waitForFunction(`window.location.hash === ${JSON.stringify(hash)}`);
        for (let quiet = 0; quiet < 3; quiet = calls.size === 0 ? quiet + 1 : 0)
          await p.waitForTimeout(30);
      };
    };

    beforeAll(async () => {
      if (builtUi() === null)
        throw new Error(
          `the console with the frozen pages is not in ${UI_DIST}; run make ui-frozen`,
        );
      const f = await governWorkspace();
      at = await suite.serve(f.workspace, { now: f.workload.now, viewer: f.viewer, ui: UI_DIST });
      page = await suite.signedIn(at);
      await page.getByTestId("overview-columns").waitFor();
    });
    afterAll(async () => {
      await suite.close();
      expect(suite.failures).toEqual([]);
    });

    it("each has one name in the menu, the breadcrumb, its one h1 and the tab, one landmark and a time, and numbers no card", async () => {
      const loaded = follow(page);
      const wrong: string[] = [];
      for (const c of FROZEN_PAGES) {
        await page.evaluate(`window.location.hash = ${JSON.stringify(c.hash)}`);
        await loaded(c.hash);
        const h1 = await page.getByRole("heading", { level: 1 }).allTextContents();
        const crumb = await page
          .getByTestId("breadcrumbs")
          .locator('[aria-current="page"]')
          .textContent();
        const menu = await page.getByTestId(c.testid).textContent();
        if (h1.length !== 1 || h1[0] !== c.title || crumb !== c.title || menu !== c.title)
          wrong.push(`${c.hash}: h1 ${JSON.stringify(h1)}, breadcrumb ${crumb}, menu ${menu}`);
        expect(await page.title()).toBe(`${c.title}, Engram`);
        expect(await page.getByRole("main").count(), c.hash).toBe(1);
        expect(await page.getByTestId("refresh").count(), c.hash).toBe(1);
        const text = String(await page.evaluate("document.body.innerText"));
        if (/\b(?:cards? [A-Z]+\d|ADR \d{4})/.test(text)) wrong.push(`${c.hash} names a card`);
      }
      expect(wrong).toEqual([]);
    });

    it("each fits 360 and 768 px, and keeps the focus at its heading once chosen and loaded", async () => {
      const wrong: string[] = [];
      for (const width of [360, 768]) {
        const p = await suite.signedIn(at, "#/govern", { width, height: 740 });
        const loaded = follow(p);
        for (const c of FROZEN_PAGES) {
          await go(p, "#/govern", "overview-columns");
          await p.keyboard.press("Control+k");
          await p.getByTestId("palette-input").fill(c.title);
          await p.keyboard.press("Enter");
          await loaded(c.hash);
          const where = await p.evaluate(
            "[document.activeElement?.tagName, document.activeElement?.textContent].join(' ')",
          );
          if (where !== `H1 ${c.title}`)
            wrong.push(`${c.title} at ${width}: ${where}`.slice(0, 90));
          const past = Number(
            await p.evaluate(
              "document.documentElement.scrollWidth - document.documentElement.clientWidth",
            ),
          );
          if (past > 0) wrong.push(`${c.title} at ${width} is ${past} px too wide`);
        }
        await p.close();
      }
      expect(wrong).toEqual([]);
    });

    it("after a failure none says it is still reading, and Refresh clears it once the server answers", async () => {
      const wrong: string[] = [];
      for (const c of FROZEN_PAGES.filter((x) => x.hash !== "#/ask")) {
        await go(page, "#/govern", "overview-columns");
        await page.route(`${API}/**`, (r) => r.abort("connectionrefused"));
        await page.evaluate(`window.location.hash = ${JSON.stringify(c.hash)}`);
        await page.getByTestId("refresh").click();
        await page.locator('main [role="alert"]').first().waitFor();
        await page.waitForTimeout(100);
        const text = String(await page.locator("main").innerText());
        if (/\b(Reading|Loading) /.test(text)) wrong.push(`${c.hash} says both`);
        await page.unroute(`${API}/**`);
        await page.getByTestId("refresh").click();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(200);
        if ((await page.locator('main [role="alert"]').count()) > 0)
          wrong.push(`${c.hash} keeps its failure`);
      }
      expect(wrong).toEqual([]);
    });

    it("the queue's further sections come after its requests, and a lane's three tools stand in one line", async () => {
      const queue = await over(approvalsWorkspace, "#/queue");
      await queue.getByTestId("queue-batch").waitFor();
      const order = await queue
        .locator('[data-testid="queue-request"], [data-testid="queue-batch"]')
        .evaluateAll((all) => all.map((e) => e.getAttribute("data-testid")));
      expect(order[0]).toBe("queue-request");
      expect(order.lastIndexOf("queue-request")).toBeLessThan(order.indexOf("queue-batch"));
      await queue.close();
      await go(page, "#/", "lane-item");
      const tools = page.getByTestId("lane-tools");
      expect(await tools.count()).toBe(1);
      const ys = [];
      for (const id of ["profile-open", "interview-open", "voice-open"])
        ys.push(Math.round((await tools.getByTestId(id).boundingBox())?.y ?? -1));
      expect(new Set(ys).size, "the three buttons stand in one line").toBe(1);
    });

    it("times: Procedures and a procedure's page", async () => {
      const procedures = await over(proceduresReviewWorkspace, "#/procedures");
      const open = procedures.getByTestId("procedure-open");
      await open.first().waitFor();
      expect(await raw(procedures)).toBe("");
      const hrefs = await open.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      for (const href of hrefs) {
        await go(procedures, href, "procedure-page");
        expect(await raw(procedures), href).toBe("");
      }
      await procedures.close();
    });

    it("the twin's pages: the profile, not recorded, and the Workspace's tools", async () => {
      const page = await over(twinProfileWorkspace, "#/twin");
      await page.getByTestId("twin-line").first().waitFor();
      await page.getByTestId("twin-readers").first().waitFor();
      expect(await raw(page)).toBe("");
      expect(await times(page)).toBeGreaterThan(3);
      await go(page, "#/consent", "consent");
      await page.getByTestId("consent-incognito").selectOption("120");
      await page.getByTestId("consent-declare").click();
      await page.locator('[data-testid="consent-declared"] time').first().waitFor();
      expect(await raw(page)).toBe("");
      await go(page, "#/", "lane-tools");
      for (const [button, ready] of [
        ["profile-open", "profile-body"],
        ["voice-open", "voice-summary"],
      ] as const) {
        await page.getByTestId(button).first().click();
        await page.getByTestId(ready).waitFor();
      }
      expect(await raw(page)).toBe("");
      await page.close();
    });

    it("times: Ask a twin", async () => {
      const ask = await over(twinAskWorkspace, "#/ask", "sam");
      await ask.getByTestId("twin-ask-person").fill("person:dana");
      await ask.getByTestId("twin-ask-question").fill("written standups");
      await ask.getByTestId("twin-ask-submit").click();
      await ask.getByTestId("twin-ask-item").first().waitFor();
      expect(await raw(ask)).toBe("");
      expect(await times(ask)).toBeGreaterThan(0);
      await ask.close();
    });
  },
);

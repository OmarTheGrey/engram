// Card GV24's polish in a real browser: the console reads as one product. A
// request is approved or rejected side by side, and never rejected without a
// reason; what waits stands before what was decided, with how long is left; an
// id is short on the page and whole to copy, to hover and to a screen reader;
// a read's long reason opens from its first line; and every table, heading and
// control on every page is drawn alike.
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approvalsWorkspace,
  builtUi,
  findingsWorkspace,
  governWorkspace,
  knowledgeWorkspace,
  provenanceWorkspace,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";
import { consoleSuite, type Fixture, go, launch } from "./console.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the console's polish skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the console reads as one product", () => {
  const { browser } = launched as Exclude<typeof launched, { skip: string }>;
  const suite = consoleSuite(browser);
  const over = async (make: () => Promise<unknown>, hash: string, ready: string) => {
    const f = (await make()) as Fixture;
    const at = await suite.serve(f.workspace, { now: f.workload.now, viewer: f.viewer });
    const page = await suite.signedIn(at, hash);
    // What is left until an expiry is told by the page's clock: the fixture's.
    await page.clock.setFixedTime(new Date(f.workload.now));
    await page.reload();
    await page.getByTestId("key-input").fill(at.key);
    await page.getByTestId("key-apply").click();
    await page.getByTestId(ready).first().waitFor();
    return { f, page };
  };

  beforeAll(() => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
  });
  afterAll(async () => {
    await suite.close();
    expect(suite.failures).toEqual([]);
  });

  it("the queue: Reject without a reason takes the person to the field and decides nothing; with one it decides once", async () => {
    const { f, page } = await over(approvalsWorkspace, "#/queue", "queue-request");
    const events = () => f.workspace.plane.events().length;
    const before = events();
    const row = page.locator('[data-testid="queue-request"][data-state="pending"]').first();
    const [approve, reject] = [row.getByTestId("queue-approve"), row.getByTestId("queue-reject")];
    // Side by side: one line, Approve first, and the two told apart by more than their words.
    const [a, r] = [await approve.boundingBox(), await reject.boundingBox()];
    expect(Math.abs((a?.y ?? 0) - (r?.y ?? 9))).toBeLessThan(1);
    expect((a?.x ?? 0) + (a?.width ?? 0)).toBeLessThan(r?.x ?? 0);
    expect(await approve.getAttribute("class")).toBe("primary");
    expect(await reject.getAttribute("class")).toBe("danger");
    await reject.click();
    expect(await page.evaluate("document.activeElement?.dataset.testid")).toBe("queue-reason");
    expect(await row.getByTestId("queue-reason").getAttribute("aria-invalid")).toBe("true");
    expect(await row.getByTestId("queue-reason-needed").textContent()).toContain("Say why");
    // A reason of spaces is none.
    await row.getByTestId("queue-reason").fill("   ");
    await page.keyboard.press("Enter");
    expect(events()).toBe(before);
    await row.getByTestId("queue-reason").fill("not for the whole team");
    expect(await row.getByTestId("queue-reason-needed").count()).toBe(0);
    await reject.click();
    await page.getByTestId("queue-outcome").waitFor();
    const added = f.workspace.plane.events().slice(before);
    expect(added.map((e) => [e.op, e.policy_id])).toEqual([["retire", "engram/approval/refused"]]);
    expect(added[0]?.reason).toContain("not for the whole team");
    await page.close();
  });

  it("the queue: what waits is first, the soonest to expire first, with what is left; what was decided is after", async () => {
    const { page } = await over(approvalsWorkspace, "#/queue", "queue-request");
    const states = await page
      .getByTestId("queue-request")
      .evaluateAll((rows) => rows.map((x) => x.getAttribute("data-state")));
    expect(states).toEqual(["pending", "pending", "expired"]);
    expect(await page.getByTestId("queue-left").allTextContents()).toEqual([
      "in 30 min",
      "in 40 min",
    ]);
    expect(await page.locator("main h2").allTextContents()).toEqual([
      "Waiting",
      "Decided and expired",
    ]);
    await page.close();
  });

  it("an id is short, on one line and like no other, whole in its text, its title and the clipboard", async () => {
    const { page } = await over(approvalsWorkspace, "#/queue", "queue-request");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const ids = page.locator("main .id");
    const drawn = (await ids.evaluateAll((all) =>
      all.map((e) => ({
        whole: e.textContent,
        title: e.getAttribute("title"),
        short: [e.firstChild?.textContent, e.lastChild?.textContent].join("…"),
        lines: e.getClientRects().length,
      })),
    )) as { whole: string; title: string; short: string; lines: number }[];
    expect(drawn.length).toBeGreaterThan(2);
    for (const d of drawn) {
      expect(d.title).toBe(d.whole);
      expect(d.short.length).toBeLessThan(d.whole.length - 10);
      expect(d.lines, d.whole).toBe(1);
    }
    expect(new Set(drawn.map((d) => d.short)).size).toBe(new Set(drawn.map((d) => d.whole)).size);
    const copy = page.getByTestId("copy-id").first();
    const whole = drawn[0]?.whole ?? "";
    expect(await copy.getAttribute("aria-label")).toBe(`Copy ${whole}`);
    await copy.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByTestId("copy-said").first().textContent()).toBe("Copied");
    expect(await page.evaluate("navigator.clipboard.readText()")).toBe(whole);
    await page.close();
  });

  it("the event log: a long reason shows its first line, opens by mouse and keyboard, and is the log's own text throughout", async () => {
    const { f, page } = await over(governWorkspace, "#/govern/log", "log-timeline-row");
    const read = page.locator('[data-testid="log-timeline-row"][data-op="read"]').first();
    const id = await read.getAttribute("data-id");
    const kept = f.timelineOf(f.viewer).find((e) => e.id === id)?.reason;
    const reason = read.locator(".reason");
    const height = async () => (await reason.boundingBox())?.height ?? 0;
    expect(await reason.textContent()).toBe(kept);
    const one = await height();
    expect(one).toBeLessThan(24);
    const more = read.getByTestId("reason-more");
    expect(await more.getAttribute("aria-expanded")).toBe("false");
    await more.click();
    expect(await more.getAttribute("aria-expanded")).toBe("true");
    expect(await height()).toBeGreaterThan(one * 1.8);
    expect(await reason.textContent()).toBe(kept);
    // Opening a reason chooses no event.
    expect(await page.getByTestId("log-detail").count()).toBe(0);
    await more.focus();
    await page.keyboard.press("Enter");
    expect(await height()).toBe(one);
    // The rows are still one stop of the Tab key, and its own button the next.
    expect(await page.locator('[data-testid="reason-more"][tabindex="0"]').count()).toBeLessThan(2);
    await page.close();
  });

  it("a finding marks the usual action as recommended and chooses none", async () => {
    const { page } = await over(findingsWorkspace, "#/findings", "finding");
    const findings = page.getByTestId("finding");
    for (let i = 0; i < (await findings.count()); i++) {
      expect(await findings.nth(i).getByTestId("resolve-recommended").count()).toBe(1);
      expect(await findings.nth(i).locator("input[type=radio]:checked").count()).toBe(0);
    }
    await page.close();
  });

  it("every table, heading and control is drawn alike on every page, and no page is a card in a card", async () => {
    const seen = new Map<string, Set<string>>();
    const look = async (p: Page, where: string) => {
      const found = (await p.evaluate(`(() => {
        const s = (e) => getComputedStyle(e);
        const out = [];
        for (const th of document.querySelectorAll("main thead th")) {
          const c = s(th), b = th.querySelector(".sort");
          out.push(["a table's head", [c.backgroundColor, c.fontWeight, c.fontSize, b ? s(b).padding : c.padding].join(" ")]);
        }
        for (const td of document.querySelectorAll("main tbody td:not([colspan])"))
          if (!td.closest(".lane-table, .spacer")) out.push(["a table's cell", s(td).padding + " " + s(td).fontSize]);
        for (const h of document.querySelectorAll("main h1, main h2, main h3, main h4"))
          out.push([h.tagName, s(h).fontSize]);
        for (const c of document.querySelectorAll("main select, main input:not([type=radio]):not([type=checkbox])"))
          out.push(["a control's height", String(Math.round(c.getBoundingClientRect().height) || "")]);
        return out;
      })()`)) as [string, string][];
      for (const [what, how] of found)
        if (how !== "") seen.set(what, (seen.get(what) ?? new Set()).add(how));
      expect(
        await p.locator("main button.primary:visible").count(),
        `${where}: a primary for each task, not each button`,
      ).toBeLessThan(4);
    };
    const { page } = await over(governWorkspace, "#/govern", "overview-columns");
    for (const [hash, ready] of [
      ["#/govern", "overview-columns"],
      ["#/govern/latency", "latency-stage-table"],
      ["#/govern/decisions", "decisions-flagged-table"],
      ["#/govern/withheld", "withheld-table"],
      ["#/govern/log", "log-timeline-row"],
      ["#/", "lane-item"],
    ] as const) {
      await go(page, hash, ready);
      await look(page, hash);
    }
    await page.close();
    for (const [make, hash, ready] of [
      [approvalsWorkspace, "#/queue", "queue-request"],
      [findingsWorkspace, "#/findings", "finding"],
      [knowledgeWorkspace, "#/knowledge", "conflict"],
      [provenanceWorkspace, "#/", "lane-item"],
    ] as const) {
      const one = await over(make, hash, ready);
      await look(one.page, hash);
      await one.page.close();
    }
    const unlike = [...seen].filter(([, hows]) => hows.size > 1).map(([k, v]) => [k, ...v]);
    expect(unlike).toEqual([]);
    expect([
      ...(seen.get("H1") ?? []),
      ...(seen.get("H2") ?? []),
      ...(seen.get("H3") ?? []),
    ]).toEqual(["18px", "15px", "13px"]);
  });
});

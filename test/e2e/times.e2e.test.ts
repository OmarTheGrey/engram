// Every time on every page of the console as a person writes it (card GV24's
// third look): in UTC, which the page states, with the exact value in the
// element's `datetime` and its title. No page shows a raw ISO time, not in its
// text, a control's label, a title or an option, outside the text the log
// recorded (marked `data-recorded`, drawn as the log keeps it) and what a
// person types into a field. Each page over the fixture that fills it, with
// what a click opens open.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approvalsWorkspace,
  builtUi,
  diffWorkspace,
  findingsWorkspace,
  governWorkspace,
  knowledgeWorkspace,
  provenanceWorkspace,
  twinAskWorkspace,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";
import { consoleSuite, type Fixture, go, launch } from "./console.ts";
import { raw, rawNarrow, times } from "./times.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the console's times skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the times on every page of the console", () => {
  const { browser } = launched as Exclude<typeof launched, { skip: string }>;
  const suite = consoleSuite(browser);
  /** A page over `make`'s fixture, signed in as its viewer or the actor named. */
  const over = async (make: () => Promise<unknown>, hash: string, as?: string) => {
    const f = (await make()) as Fixture;
    const viewer = as === undefined ? f.viewer : f.workload.actors[as];
    const at = await suite.serve(f.workspace, { now: f.workload.now, viewer });
    return suite.signedIn(at, hash);
  };

  beforeAll(() => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
  });
  afterAll(async () => {
    await suite.close();
    expect(suite.failures).toEqual([]);
  });

  it("the console's own pages, and an event's detail", async () => {
    const page = await over(governWorkspace, "#/govern");
    await page.getByTestId("overview-columns").waitFor();
    for (const [hash, ready] of [
      ["#/govern", "overview-columns"],
      ["#/govern/latency", "latency-level"],
      ["#/govern/decisions", "decisions-rule-table"],
      ["#/govern/view-as", "view-as-form"],
      ["#/govern/withheld", "withheld-table"],
      ["#/govern/log", "log-timeline-row"],
    ] as const) {
      await go(page, hash, ready);
      expect(await raw(page), hash).toBe("");
      expect(await rawNarrow(page), hash).toBe("");
    }
    await page.getByTestId("log-timeline-row").first().click();
    await page.getByTestId("event-detail").waitFor();
    expect(await raw(page)).toBe("");
    await page.close();
  });

  it("the Workspace: its items, its explained read, its timeline and an event", async () => {
    const page = await over(provenanceWorkspace, "#/");
    await page.getByTestId("lane-item").first().waitFor();
    await page.locator('[data-testid="timeline-row"][data-op="read"]').first().click();
    await page.getByTestId("explain-row").first().waitFor();
    expect(await raw(page)).toBe("");
    expect(await rawNarrow(page)).toBe("");
    expect(await times(page)).toBeGreaterThan(10);
    await page.close();
  });

  it("an item's page: the graph, the graph as a list, who can read it, who was told", async () => {
    const page = await over(provenanceWorkspace, "#/");
    await page.getByTestId("lane-item-open").first().click();
    await page.locator('[data-testid="graph-node"][data-kind="event"]').first().waitFor();
    await page.getByTestId("who-can-read-ask").click();
    await page.getByTestId("who-can-read-answer").waitFor();
    await page.getByTestId("item-timeline-row").first().click();
    await page.getByTestId("event-detail").waitFor();
    expect(await raw(page)).toBe("");
    expect(
      await page.locator('[data-testid="graph-list-item"][data-kind="event"] time').count(),
    ).toBeGreaterThan(0);
    expect(
      await page.locator('[data-testid="graph-node"][data-kind="event"] time').count(),
    ).toBeGreaterThan(0);
    await page.close();
  });

  it("Knowledge: a source's lineage, a conflict and its question", async () => {
    const page = await over(knowledgeWorkspace, "#/knowledge");
    await page.getByTestId("source").first().click();
    await page.getByTestId("lineage-version").first().waitFor();
    expect(
      await page.getByTestId("lineage-version").first().locator("time").count(),
    ).toBeGreaterThan(0);
    const supersede = page.locator('[data-testid="conflict-supersede"]:enabled').first();
    await supersede.click();
    await page.getByTestId("conflict-question").waitFor();
    expect(await raw(page)).toBe("");
    await page.close();
  });

  it("Scope diff: its two points and its changed fields", async () => {
    const page = await over(diffWorkspace, "#/diff");
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    const from = page.getByRole("group", { name: "From" });
    await from.getByLabel("Kind").selectOption("at");
    await from.getByLabel("Time (UTC)").fill("2026-11-01T00:00:00.000Z");
    await page.getByRole("button", { name: "Compare" }).click();
    await page.getByTestId("scope-diff-side-from").locator("time").first().waitFor();
    expect(await raw(page)).toBe("");
    await page.close();
  });

  it("the approval queue and Findings", async () => {
    const queue = await over(approvalsWorkspace, "#/queue");
    await queue.getByTestId("queue-request").first().waitFor();
    expect(await raw(queue)).toBe("");
    expect(await rawNarrow(queue)).toBe("");
    expect(await times(queue)).toBeGreaterThan(1);
    await queue.close();

    const findings = await over(findingsWorkspace, "#/findings");
    await findings.getByTestId("finding").first().waitFor();
    expect(await raw(findings)).toBe("");
    expect(await times(findings)).toBeGreaterThan(0);
    await findings.close();
  });

  it("Who was told", async () => {
    const told = await over(twinAskWorkspace, "#/told");
    await told.getByTestId("told-row").first().waitFor();
    expect(await raw(told)).toBe("");
    expect(await rawNarrow(told)).toBe("");
    expect(await times(told)).toBeGreaterThan(1);
    await told.close();
  });
});

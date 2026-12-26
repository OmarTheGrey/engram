// Layer 6 (docs/conventions/testing.md), card E8.10 in a real browser: the
// inspector's diff screen at `#/diff`, on the diff fixture workspace
// (fixtures/workspaces/diff/, team:core's known history). Dana compares
// team:core between 2026-11-01 and now: two items added, two removed, one
// changed (its content as a text diff), one unchanged; the note valid only
// between the points and the held candidate are in no count, nor anything of
// another scope. Her next visit starts from the time this one compared to,
// and a comparison up to an earlier point leaves it as it was. A from after
// to is refused. A viewer whose level may not read the scope is refused.
// Opening the screen and comparing append no event: the screen reads no lanes.
// The controls are reached by their labels and roles, each name distinct.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  builtUi,
  diffWorkspace,
  type Listening,
  listen,
  longLogWorkspace,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";

const id = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Dana's kept visit to team:core's diff, as the screen keeps it, and its key. */
const KEPT = "2026-11-05T12:00:00.000Z";
const VISIT_KEY = "engram.diff.visit:person:dana:team:core";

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
if (skip) process.stderr.write(`[e2e] scope diff skipped: ${skip}\n`);

/** The counts the screen shows, by kind. */
async function counts(page: Page) {
  const out: Record<string, string | null> = {};
  for (const k of ["added", "removed", "changed", "unchanged"])
    out[k] = await page.getByTestId(`scope-diff-count-${k}`).getAttribute("data-count");
  return out;
}

/** The entries the screen lists, as [change, id]. */
const entries = (page: Page) =>
  page
    .getByTestId("scope-diff-entry")
    .evaluateAll((rs) => rs.map((r) => [r.getAttribute("data-change"), r.getAttribute("data-id")]));

describe.skipIf(skip !== undefined)("the inspector's diff screen", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof diffWorkspace>>;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];
  /** Set once the test of a reversed comparison asks for its 400. */
  let refusedOnce = false;

  /** Compares team:core from `from` (a UTC time) to now, through the form. */
  async function compareFrom(from: string) {
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    const first = page.getByRole("group", { name: "From" });
    await first.getByLabel("Kind").selectOption("at");
    await first.getByLabel("Time (UTC)").fill(from);
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() =>
        page.getByTestId("scope-diff-side-from").locator("time").first().getAttribute("datetime"),
      )
      .toBe(from);
  }

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await diffWorkspace();
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    // The reversed comparison's 400 is the one answer the browser logs as an error.
    page.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !(refusedOnce && m.text().includes("status of 400")) &&
        failures.push(m.text()),
    );
  });

  afterAll(async () => {
    await page?.close();
    await server?.close();
  });

  it("opening #/diff directly appends no event: the screen reads no lanes (E8.10-6)", async () => {
    const logged = fixture.workspace.plane.events().length;
    await page.goto(`${server.url}/#/diff`);
    await page.getByTestId("scope-diff-answer").waitFor();
    expect(fixture.workspace.plane.events()).toHaveLength(logged);
    // Every point control has its own name (E8.10-8).
    for (const name of ["From: Kind", "To: Kind"])
      expect(await page.getByLabel(name, { exact: true }).count()).toBe(1);
  });

  it("opens from the nav on a first visit: a day before now to now, nothing changed", async () => {
    await page.goto(`${server.url}/`);
    await page.getByTestId("nav-diff").click();
    await page.getByTestId("scope-diff").waitFor();
    // The viewer's first member scope is person:dana; team:core is chosen next.
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() => page.getByTestId("scope-diff-side-from").textContent())
      .toContain("at 4 Nov 2026, 12:00 UTC");
    expect(await counts(page)).toEqual({ added: "0", removed: "0", changed: "0", unchanged: "4" });
  });

  it("counts two added, two removed and one changed item between 2026-11-01 and now", async () => {
    const logged = fixture.workspace.plane.events().length;
    await compareFrom("2026-11-01T00:00:00.000Z");
    expect(await counts(page)).toEqual({ added: "2", removed: "2", changed: "1", unchanged: "1" });
    expect(await entries(page)).toEqual([
      ["added", id(5)],
      ["added", id(9)],
      ["removed", id(3)],
      ["removed", id(4)],
      ["changed", id(1)],
    ]);
    for (const [name, n] of [
      ["Added (2)", 2],
      ["Removed (2)", 2],
      ["Changed (1)", 1],
    ] as const)
      expect(await page.getByRole("region", { name }).getByTestId("scope-diff-entry").count()).toBe(
        n,
      );
    // Comparing appends nothing.
    expect(fixture.workspace.plane.events()).toHaveLength(logged);
  });

  it("never counts an item the viewer could read at neither point, nor another scope's", async () => {
    const shown = await entries(page);
    for (const n of [2, 6, 7, 8, 10]) expect(shown.map(([, i]) => i)).not.toContain(id(n));
    const text = (await page.getByTestId("scope-diff-answer").textContent()) ?? "";
    for (const words of ["Hack week", "monorepo", "late on-call", "private note"])
      expect(text).not.toContain(words);
  });

  it("shows the changed item's content as a text diff and its version as two values", async () => {
    const changed = page.locator(`[data-testid="scope-diff-entry"][data-id="${id(1)}"]`);
    // Marked word by word: "Friday" gone, "Monday, after the security review" come.
    expect(await changed.getByTestId("diff-removed").allTextContents()).toEqual(["Friday"]);
    expect((await changed.getByTestId("diff-added").allTextContents()).join("")).toContain(
      "Monday, after the security review",
    );
    const version = changed.locator('[data-testid="scope-diff-field"][data-field="version"]');
    expect(await version.locator("td").allTextContents()).toEqual(["1", "2"]);
  });

  it("names why a removed item went, and withholds its version closed now", async () => {
    const retired = page.locator(`[data-testid="scope-diff-entry"][data-id="${id(3)}"]`);
    expect(await retired.getByTestId("scope-diff-cause").textContent()).toBe(
      "not active at the second point (a candidate, or retired)",
    );
    expect(await retired.getByTestId("scope-diff-withheld").count()).toBe(1);
    expect(await retired.getByTestId("scope-diff-content").count()).toBe(0);
    const added = page.locator(`[data-testid="scope-diff-entry"][data-id="${id(5)}"]`);
    expect(await added.getByTestId("scope-diff-cause").textContent()).toBe(
      "outside its validity window at the first point",
    );
    expect(await added.getByTestId("scope-diff-content").textContent()).toBe(
      "Incidents go to the ops-fire channel.",
    );
  });

  it("starts the next visit from the time the last one compared to", async () => {
    await page.reload();
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    const first = page.getByRole("group", { name: "From" });
    expect(await first.getByLabel("Time (UTC)").inputValue()).toBe("2026-11-05T12:00:00.000Z");
  });

  it("keeps the last visit when a comparison ends at an earlier point (E8.10-5)", async () => {
    const first = page.getByRole("group", { name: "From" });
    await first.getByLabel("Time (UTC)").fill("2026-11-01T00:00:00.000Z");
    const second = page.getByRole("group", { name: "To" });
    await second.getByLabel("Kind").selectOption("at");
    await second.getByLabel("Time (UTC)").fill("2026-11-03T00:00:00.000Z");
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() => page.getByTestId("scope-diff-side-to").textContent())
      .toContain("at 3 Nov 2026, 00:00 UTC");
    await page.reload();
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    expect(
      await page.getByRole("group", { name: "From" }).getByLabel("Time (UTC)").inputValue(),
    ).toBe("2026-11-05T12:00:00.000Z");
  });

  it("refuses a from that lies after to, saying so (E8.10-4)", async () => {
    const first = page.getByRole("group", { name: "From" });
    await first.getByLabel("Time (UTC)").fill("2026-11-04T00:00:00.000Z");
    const second = page.getByRole("group", { name: "To" });
    await second.getByLabel("Kind").selectOption("at");
    await second.getByLabel("Time (UTC)").fill("2026-11-02T00:00:00.000Z");
    refusedOnce = true;
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() => page.getByTestId("scope-diff-problem").textContent())
      .toContain("lies after");
  });

  it("a refused comparison from the kept visit is shown, and From and the kept visit stay (V-2)", async () => {
    await page.reload();
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    const first = page.getByRole("group", { name: "From" });
    expect(await first.getByLabel("Time (UTC)").inputValue()).toBe(KEPT);
    const second = page.getByRole("group", { name: "To" });
    await second.getByLabel("Kind").selectOption("at");
    await second.getByLabel("Time (UTC)").fill("2026-11-05T00:00:00.000Z");
    refusedOnce = true;
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() => page.getByTestId("scope-diff-problem").textContent())
      .toContain("lies after");
    expect(await first.getByLabel("Time (UTC)").inputValue()).toBe(KEPT);
    expect(await page.evaluate(`window.localStorage.getItem(${JSON.stringify(VISIT_KEY)})`)).toBe(
      KEPT,
    );
  });

  it("forgets a kept visit the server refuses as after now, and compares from its default (V-2)", async () => {
    await page.evaluate(
      `window.localStorage.setItem(${JSON.stringify(VISIT_KEY)}, "2026-11-06T00:00:00.000Z")`,
    );
    // The arrival comparison is of the viewer's first scope; choose team:core's after.
    await page.reload();
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    await page.getByRole("button", { name: "Compare" }).click();
    await expect
      .poll(() => page.getByTestId("scope-diff-side-from").textContent())
      .toContain("at 4 Nov 2026, 12:00 UTC");
    // The refused visit is gone; the comparison up to now that replaced it is kept.
    expect(await page.evaluate(`window.localStorage.getItem(${JSON.stringify(VISIT_KEY)})`)).toBe(
      KEPT,
    );
    expect(await page.getByTestId("scope-diff-problem").count()).toBe(0);
  });

  it("refuses a viewer whose level may not read the scope", async () => {
    await page.goto(`${server.url}/`);
    await page.getByTestId("viewer-id").fill("team:ops");
    await page.getByTestId("viewer-level").selectOption("team");
    await page.getByTestId("viewer-memberships").fill("person:dana");
    await page.getByTestId("viewer-apply").click();
    await expect.poll(() => page.getByTestId("viewer-current").textContent()).toContain("team:ops");
    await page.getByTestId("nav-diff").click();
    await page.getByTestId("scope-diff-refused").waitFor();
    expect(await page.getByTestId("scope-diff-refused").textContent()).toBe(
      "team:ops cannot diff person:dana: the plane answers only for a scope its asker may read as a member",
    );
    expect(await page.getByTestId("scope-diff-entry").count()).toBe(0);
  });

  it("raised no error on the page", () => {
    expect(failures).toEqual([]);
  });
});

/**
 * How the diff scales (card E8.10): on card E8.11's 20,000-event log (200
 * items written, the rest denied), the route folds the whole log once and
 * the screen lists every item it added. Times are printed, as the item
 * page's long log prints its own; the bounds are loose, for a shared machine.
 */
const LONG_LOG = 20_000;

describe.skipIf(skip !== undefined)("the diff screen on a long log", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof longLogWorkspace>>;
  let server: Listening;
  let page: Page;

  const timed = async <T>(what: string, work: () => Promise<T>) => {
    const start = performance.now();
    const out = await work();
    const ms = Math.round(performance.now() - start);
    process.stderr.write(`[e2e] scope diff, long log: ${what} in ${ms} ms
`);
    return { out, ms };
  };

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await longLogWorkspace(LONG_LOG);
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.now,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage();
  }, 240_000);

  afterAll(async () => {
    await page?.close();
    await server?.close();
  });

  it("folds the whole log once per call: every allowed team write added from before the first event", async () => {
    const body = JSON.stringify({ actor: fixture.viewer, scope: "team:core", from: { seq: -1 } });
    const call = () =>
      fetch(`${server.url}/api/v1/diff`, {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      }).then((r) => r.json() as Promise<{ counts: Record<string, number>; to: { seq: number } }>);
    await call();
    const { out, ms } = await timed("POST /diff, 200 items over 20,000 events", call);
    expect(out.counts).toEqual({ added: 200, removed: 0, changed: 0, unchanged: 0 });
    expect(out.to.seq).toBe(LONG_LOG - 1);
    expect(ms).toBeLessThan(15_000);
  });

  it("lists every added item on the screen", async () => {
    await page.goto(`${server.url}/#/diff`);
    await page.getByTestId("scope-diff").waitFor();
    await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
    const first = page.getByRole("group", { name: "From" });
    await first.getByLabel("Kind").selectOption("seq");
    await first.getByLabel("Seq").fill("-1");
    const { ms } = await timed("the screen's compare, 200 rows", async () => {
      await page.getByRole("button", { name: "Compare" }).click();
      await expect.poll(() => page.getByTestId("scope-diff-entry").count()).toBe(200);
    });
    expect(ms).toBeLessThan(30_000);
  });
});

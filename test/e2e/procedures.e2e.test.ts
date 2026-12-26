// Layer 6 (docs/conventions/testing.md), card E9.6 in a real browser: the
// inspector's Procedures screens at `#/procedures`, on the procedures fixture
// workspace (fixtures/workspaces/procedures/: card D2's candidates and card
// D3's replays). On a server with credentials (ADR 0042) the owner sees the
// candidates with the validation record the log holds; loading D3's replay
// file for a candidate shows the counts the plane derives and the gate's
// decision with no event; Admit writes one promote event, the gate's, with
// its reason and rule. The candidate D3 admitted is admitted and leaves the
// queue; one whose replay fails is refused, shown with its reason, and stays
// a candidate. Under the loopback waiver an outsider sees no procedure, and
// an admission is refused (ADR 0046, decision 7) with nothing written. On
// the review fixture (fixtures/workspaces/procedures-review/) ada, a lead the
// approval route names, admits omar's procedure as a reviewer, rejects
// another with the Reject button, and releases a held one with a reason
// (card E9.6's review, E9.6-4).
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  createKey,
  type Listening,
  openCredentials,
  passingReplay,
  proceduresReviewWorkspace,
  proceduresWorkspace,
  replayFile,
} from "../../packages/ui/test/workspace.ts";

const PASSING = "edit-a-file-and-check-the-edit";
const FAILING = "inspect-a-source-file-before-changing-it";
const replayPath = (name: string) => replayFile(`replays/${name}.json`);
const itemOf = (name: string) =>
  (JSON.parse(readFileSync(replayPath(name), "utf8")) as { item_id: string }).item_id;
const PASSING_ID = itemOf(PASSING);
const FAILING_ID = itemOf(FAILING);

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
if (skip) process.stderr.write(`[e2e] procedures skipped: ${skip}\n`);

/** The queue's rows as the page shows them: item, status and the k the log records. */
async function rows(page: Page, table: string) {
  return page
    .locator(`[data-testid="${table}"] [data-testid="procedure"]`)
    .evaluateAll((rs) =>
      rs.map((r) => [
        r.getAttribute("data-item"),
        r.getAttribute("data-status"),
        r.getAttribute("data-k"),
      ]),
    );
}

/** Opens a procedure's page from the queue and loads its replay file. */
async function loadReplay(page: Page, itemId: string, name: string) {
  await page
    .locator(`[data-testid="procedure"][data-item="${itemId}"] [data-testid="procedure-open"]`)
    .click();
  await page.locator(`[data-testid="procedure-page"][data-item="${itemId}"]`).waitFor();
  await page.getByTestId("replay-file").setInputFiles(replayPath(name));
  await page.getByTestId("replay-check").waitFor();
}

describe.skipIf(skip !== undefined)("the inspector's Procedures screens", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof proceduresWorkspace>>;
  let server: Listening;
  let page: Page;
  let dir: string;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    fixture = await proceduresWorkspace();
    dir = mkdtempSync(join(tmpdir(), "engram-e2e-procedures-"));
    const keys = join(dir, "keys.json");
    const owner = fixture.workload.actors.fixture as Parameters<typeof createKey>[1]["actor"];
    const { key } = createKey(keys, {
      actor: owner,
      expires: "2026-12-31T00:00:00.000Z",
      now: fixture.workload.now,
    });
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { credentials },
    });
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    // The key as the address's fragment: taken, and the address loses it (card E8.8).
    await page.goto(`${server.url}/#key=${encodeURIComponent(key)}`);
    await page.getByTestId("viewer-current").filter({ hasText: "person:fixture" }).waitFor();
    await page.getByTestId("nav-procedures").click();
    await page.getByTestId("procedures-queue").waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  });

  it("shows the owner D3's candidates, each with the validation record the log holds", async () => {
    expect(await rows(page, "procedures-queue")).toEqual([
      [PASSING_ID, "candidate", ""],
      [FAILING_ID, "candidate", "2"],
      [itemOf("run-a-command-then-read-what-it-points-at"), "candidate", "3"],
      [itemOf("raise-the-fetch-timeout-from-5-to-10-seconds"), "candidate", "1"],
      [itemOf("rename-parserow-to-parserecord-everywhere"), "candidate", "0"],
    ]);
    expect(await page.getByTestId("procedures-policy").textContent()).toBe("fixture.procedures v1");
    const record = page.locator(
      `[data-testid="procedure"][data-item="${FAILING_ID}"] [data-testid="procedure-record"]`,
    );
    expect(await record.textContent()).toBe(
      "2 of 5 held-out tasks passed (2 of 5 without it); admission needs 4 of 5",
    );
  });

  it("a replay that fails validation cannot be admitted: the gate refuses it, shown with its reason, and it stays a candidate", async () => {
    await loadReplay(page, FAILING_ID, FAILING);
    const check = page.getByTestId("replay-check");
    expect([await check.getAttribute("data-k"), await check.getAttribute("data-n")]).toEqual([
      "2",
      "5",
    ]);
    expect(await page.getByTestId("replay-decision").getAttribute("data-decision")).toBe("deny");
    // The log already judged this very replay when the owner presented it.
    const judged = fixture.workspace.plane
      .events()
      .find((e) => e.item_id === FAILING_ID && e.op === "promote");
    expect(await page.getByTestId("replay-judged").textContent()).toContain(judged?.id ?? "none");
    expect(await page.getByTestId("replay-trust").textContent()).toContain(
      "cannot verify the rewards",
    );
    const logged = fixture.workspace.plane.events().length;
    await page.getByTestId("procedure-admit").click();
    const outcome = page.getByTestId("procedure-outcome");
    await outcome.waitFor();
    expect(await outcome.getAttribute("data-decision")).toBe("deny");
    expect(await outcome.getAttribute("data-policy")).toBe("engram/promote/no-evidence");
    expect(await page.getByTestId("procedure-outcome-reason").textContent()).toContain(
      "does not meet 4 of 5",
    );
    const added = fixture.workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id, e.policy_id])).toEqual([
      ["promote", "deny", "person:fixture", FAILING_ID, "engram/promote/no-evidence"],
    ]);
    expect(added[0]?.reason).toContain("the validation record 2 of 5 held-out tasks pass");
    await expect.poll(() => page.getByTestId("procedure-state").textContent()).toBe("candidate");
    await expect.poll(() => page.getByTestId("procedure-presentation").count()).toBe(2);
  });

  it("admitting the candidate D3's replay passes writes one promote event, with its reason and rule, and it leaves the queue", async () => {
    await page.getByTestId("procedures-back").click();
    await page.getByTestId("procedures-queue").waitFor();
    await loadReplay(page, PASSING_ID, PASSING);
    expect(await page.getByTestId("procedure-skill").textContent()).toContain(
      "# Edit a file and check the edit",
    );
    expect(await page.getByTestId("procedure-session").count()).toBe(10);
    expect(await page.getByTestId("replay-check").getAttribute("data-k")).toBe("4");
    expect(await page.getByTestId("replay-task").count()).toBe(5);
    expect(await page.getByTestId("replay-decision").getAttribute("data-decision")).toBe("allow");
    const logged = fixture.workspace.plane.events().length;
    await page.getByTestId("procedure-admit").click();
    await expect
      .poll(() => page.getByTestId("procedure-outcome").getAttribute("data-decision"))
      .toBe("allow");
    const outcome = page.getByTestId("procedure-outcome");
    expect(await outcome.getAttribute("data-op")).toBe("promote");
    expect(await outcome.getAttribute("data-policy")).toBe(
      "fixture.procedures/promotion/procedural",
    );
    const added = fixture.workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id, e.policy_id])).toEqual([
      ["promote", "allow", "person:fixture", PASSING_ID, "fixture.procedures/promotion/procedural"],
    ]);
    expect(added[0]?.reason).toContain(
      "the validation record 4 of 5 held-out tasks pass with the procedure",
    );
    expect(added[0]?.reason).toContain("meets 4 of 5");
    expect(await outcome.getAttribute("data-event")).toBe(added[0]?.id);
    await expect.poll(() => page.getByTestId("procedure-state").textContent()).toBe("active");
    await page.getByTestId("procedures-back").click();
    await page.getByTestId("procedures-others").waitFor();
    const queued = (await rows(page, "procedures-queue")).map(([id]) => id);
    expect(queued).not.toContain(PASSING_ID);
    expect(queued).toHaveLength(4);
    expect(await rows(page, "procedures-others")).toEqual([[PASSING_ID, "active", "4"]]);
  });

  it("under the loopback waiver an outsider sees no procedure, and an admission is refused with nothing written", async () => {
    const loopback = await proceduresWorkspace();
    const waived = await listen(loopback.workspace, {
      port: 0,
      now: () => loopback.workload.now,
      auth: { insecureLoopback: true },
    });
    try {
      const other = await browser.newPage();
      other.on("pageerror", (e) => failures.push(String(e)));
      // The served viewer is the owner; an admission carries a replay its actor only asserts.
      await other.goto(`${waived.url}/#/procedures`);
      await other.getByTestId("procedures-queue").waitFor();
      const logged = loopback.workspace.plane.events().length;
      await loadReplay(other, PASSING_ID, PASSING);
      await other.getByTestId("procedure-admit").click();
      await other.getByTestId("procedures-problem").waitFor();
      // The refusal in plain words: a page names no card or decision record (card GV24's review).
      const refusal = await other.getByTestId("procedures-problem").textContent();
      expect(refusal).toContain("admits only from a verified user-sourced actor: this server");
      expect(refusal).not.toMatch(/ADR \d|card [A-Z]/);
      expect(loopback.workspace.plane.events()).toHaveLength(logged);
      // An outsider: nothing of anyone's procedures.
      await other.getByTestId("viewer-id").fill("person:eve");
      await other.getByTestId("viewer-memberships").fill("person:eve");
      await other.getByTestId("viewer-apply").click();
      await expect.poll(() => other.getByTestId("viewer-current").textContent()).toContain("eve");
      await other.getByTestId("nav-procedures").click();
      await other.getByTestId("procedures-empty").waitFor();
      expect(await other.getByTestId("procedure").count()).toBe(0);
      expect(await other.content()).not.toContain("Edit a file and check the edit");
      await other.close();
    } finally {
      await waived.close();
    }
  });

  it("a reviewer the route names admits, rejects and releases from the screens (E9.6-4)", async () => {
    const review = await proceduresReviewWorkspace();
    const keys = join(dir, "review-keys.json");
    const ada = review.workload.actors.ada as Parameters<typeof createKey>[1]["actor"];
    const { key } = createKey(keys, {
      actor: ada,
      expires: "2026-12-31T00:00:00.000Z",
      now: review.workload.now,
    });
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    const served = await listen(review.workspace, {
      port: 0,
      now: () => review.workload.now,
      auth: { credentials },
    });
    const items = review.workload.steps.flatMap((s) =>
      s.op === "write"
        ? [s.item as { id: string; content: { body: string; tools: string[] } }]
        : [],
    );
    const [first, second, held] = items as [
      (typeof items)[0],
      (typeof items)[0],
      (typeof items)[0],
    ];
    const replayOf = (item: (typeof items)[0]) => ({
      name: "replay.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(passingReplay(item))),
    });
    const events = () => review.workspace.plane.events();
    try {
      const p = await browser.newPage();
      p.on("pageerror", (e) => failures.push(String(e)));
      await p.goto(`${served.url}/#key=${encodeURIComponent(key)}`);
      await p.getByTestId("viewer-current").filter({ hasText: "person:ada" }).waitFor();
      await p.getByTestId("nav-procedures").click();
      await p.getByTestId("procedures-queue").waitFor();
      expect((await rows(p, "procedures-queue")).map(([id]) => id)).toEqual(items.map((i) => i.id));

      // Admit as a reviewer: the route names ada, so the gate allows it.
      await p
        .locator(
          `[data-testid="procedure"][data-item="${first.id}"] [data-testid="procedure-open"]`,
        )
        .click();
      expect(await p.getByTestId("procedure-admission").textContent()).toContain("as a reviewer");
      await p.getByTestId("replay-file").setInputFiles(replayOf(first));
      await p.getByTestId("replay-check").waitFor();
      expect(await p.getByTestId("replay-decision").getAttribute("data-decision")).toBe("allow");
      let logged = events().length;
      await p.getByTestId("procedure-admit").click();
      await expect
        .poll(() => p.getByTestId("procedure-outcome").getAttribute("data-decision"))
        .toBe("allow");
      expect(
        events()
          .slice(logged)
          .map((e) => [e.op, e.decision, e.actor, e.item_id]),
      ).toEqual([["promote", "allow", "person:ada", first.id]]);
      expect(events().at(-1)?.reason).toContain("approved by person:ada");

      // Reject: the approver's refusal of its request, with her reason.
      await p.getByTestId("procedures-back").click();
      await p
        .locator(
          `[data-testid="procedure"][data-item="${second.id}"] [data-testid="procedure-open"]`,
        )
        .click();
      await p.getByLabel("Why you reject it").fill("it hides a flaky test");
      logged = events().length;
      await p.getByTestId("procedure-reject").click();
      await expect
        .poll(() => p.getByTestId("procedure-outcome").getAttribute("data-op"))
        .toBe("retire");
      const refused = events().slice(logged);
      expect(refused.map((e) => [e.op, e.decision, e.policy_id, e.item_id])).toEqual([
        ["retire", "allow", "engram/approval/refused", second.id],
      ]);
      expect(refused[0]?.reason).toContain("it hides a flaky test");
      await expect.poll(() => p.getByTestId("procedure-state").textContent()).toBe("retired");

      // Release: the safety scan holds the third until a reason releases it.
      await p.getByTestId("procedures-back").click();
      await p
        .locator(`[data-testid="procedure"][data-item="${held.id}"] [data-testid="procedure-open"]`)
        .click();
      expect(await p.getByTestId("procedure-scan").textContent()).toContain("finds 1 critical");
      await p.getByTestId("replay-file").setInputFiles(replayOf(held));
      await p.getByTestId("replay-check").waitFor();
      expect(await p.getByTestId("replay-decision").getAttribute("data-policy")).toBe(
        "engram/promote/safety-scan",
      );
      await p.getByTestId("replay-release").fill("the installer is our own, pinned");
      logged = events().length;
      await p.getByTestId("procedure-admit").click();
      await expect
        .poll(() => p.getByTestId("procedure-outcome").getAttribute("data-item"))
        .toBe(held.id);
      expect(await p.getByTestId("procedure-outcome").getAttribute("data-decision")).toBe("allow");
      const released = events().slice(logged);
      expect(released.map((e) => [e.op, e.decision, e.item_id])).toEqual([
        ["promote", "allow", held.id],
      ]);
      expect(released[0]?.reason).toContain("the installer is our own, pinned");
      await p.close();
    } finally {
      await served.close();
    }
  });

  it("raised no error on the page but the 403 the waiver answers an admission", () => {
    expect(failures.filter((f) => !f.includes("403"))).toEqual([]);
  });
});

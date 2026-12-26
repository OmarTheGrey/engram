// Layer 6 (docs/conventions/testing.md), card E8.7 in a real browser: the
// inspector's findings view at `#/findings`, on the findings fixture
// workspace (fixtures/workspaces/findings/: writes under one policy, lints
// under a stricter one). dana sees three open findings grouped by lint and
// scope; sam, a team member, sees the team's two and is refused a move of
// dana's item, which writes a deny event and leaves the finding open; dana
// then resolves one finding with each action (retire, move to a scope, add
// provenance), each writing one write event the plane allowed, and each
// finding leaves the open list; an outsider sees none. Every control is
// reached by the keyboard for the retire.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  builtUi,
  findingsWorkspace,
  type Listening,
  listen,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [DUPLICATE, EPISODE, AGENT] = [id(2), id(3), id(4)];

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
if (skip) process.stderr.write(`[e2e] findings view skipped: ${skip}\n`);

/** The open findings as the page lists them: group, item and whether its content is shown. */
async function listed(page: Page) {
  await page.getByTestId("findings").waitFor();
  return page
    .getByTestId("finding")
    .evaluateAll((fs) =>
      fs.map((f) => [
        f.closest('[data-testid="finding-group"]')?.getAttribute("data-lint") ?? "",
        f.closest('[data-testid="finding-group"]')?.getAttribute("data-scope") ?? "",
        f.getAttribute("data-item"),
        f.querySelector('[data-testid="finding-subject"]')?.getAttribute("data-readable") ?? "",
      ]),
    );
}

const card = (page: Page, item: string) =>
  page.locator(`[data-testid="finding"][data-item="${item}"]`);

async function viewAs(page: Page, who: string, memberships: string) {
  await page.getByTestId("viewer-id").fill(who);
  await page.getByTestId("viewer-memberships").fill(memberships);
  await page.getByTestId("viewer-apply").click();
  await expect.poll(() => page.getByTestId("viewer-current").textContent()).toContain(who);
}

describe.skipIf(skip !== undefined)("the inspector's findings view", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof findingsWorkspace>>;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  /** The events appended since `from`: op, decision, actor, item and the item's status and scope. */
  const added = (from: number) =>
    fixture.workspace.plane
      .events()
      .slice(from)
      .map((e) => [e.op, e.decision, e.actor, e.item_id]);

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await findingsWorkspace();
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  it("shows dana each open finding, grouped by lint and scope, the most serious first", async () => {
    await page.goto(`${server.url}/`);
    await page.getByTestId("nav-findings").click();
    await card(page, AGENT).waitFor();
    expect(await listed(page)).toEqual([
      ["scope-class-mismatch", "team:core", EPISODE, "true"],
      ["duplicate", "team:core", DUPLICATE, "true"],
      ["missing-provenance", "person:dana", AGENT, "true"],
    ]);
    expect(await page.getByTestId("findings-policy").textContent()).toBe("fixture.findings v2");
    // Nothing is preselected (review finding E8.7-2): no action is checked,
    // the button waits for a choice, and the note names the usual answer.
    for (const item of [EPISODE, DUPLICATE, AGENT]) {
      expect(await card(page, item).locator('input[type="radio"]:checked').count()).toBe(0);
      expect(await card(page, item).getByTestId("resolve-submit").isDisabled()).toBe(true);
    }
    expect(
      await card(page, EPISODE)
        .getByTestId("resolve-recommended")
        .locator("xpath=..")
        .textContent(),
    ).toContain("Move to scope");
    // Said once: the line under the choice does not repeat it.
    expect(await card(page, EPISODE).getByTestId("resolve-note").textContent()).toBe(
      "Choose an action.",
    );
  });

  it("shows sam the team's findings only, and his move of dana's item is the plane's deny: the finding stays", async () => {
    await viewAs(page, "person:sam", "person:sam, team:core");
    await card(page, DUPLICATE).waitFor();
    expect((await listed(page)).map(([, , item]) => item)).toEqual([EPISODE, DUPLICATE]);
    const logged = fixture.workspace.plane.events().length;
    await card(page, EPISODE).getByTestId("resolve-kind-edit-scope").check();
    await card(page, EPISODE).getByTestId("resolve-scope").selectOption("person:sam");
    await card(page, EPISODE).getByTestId("resolve-submit").click();
    const outcome = page.getByTestId("findings-outcome");
    await expect.poll(() => outcome.getAttribute("data-decision")).toBe("deny");
    expect(await outcome.getAttribute("data-op")).toBe("write");
    expect(await page.getByTestId("findings-outcome-policy").textContent()).toBe(
      "engram/write/move",
    );
    expect(added(logged)).toEqual([["write", "deny", "person:sam", EPISODE]]);
    await card(page, EPISODE).waitFor();
  });

  it("retire, by the keyboard: one write event the plane allows, the item retired, the finding gone", async () => {
    await viewAs(page, "person:dana", "person:dana, team:core");
    await card(page, DUPLICATE).waitFor();
    const logged = fixture.workspace.plane.events().length;
    const active = () =>
      page.evaluate("document.activeElement && document.activeElement.dataset.testid");
    // Space picks Retire; Tab moves from the action radios to the button; Enter asks first.
    await card(page, DUPLICATE).getByTestId("resolve-kind-retire").focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    expect(await active()).toBe("resolve-submit");
    await page.keyboard.press("Enter");
    // The question names the item and its owner and takes the focus (review finding E8.7-10).
    const question = card(page, DUPLICATE).getByTestId("resolve-question");
    await question.waitFor();
    expect(await question.textContent()).toContain(
      `Retire item ${DUPLICATE} (owned by person:sam)?`,
    );
    expect(await active()).toBe("resolve-confirm-yes");
    // Keep it writes nothing; asking again and answering Retire it does.
    await card(page, DUPLICATE).getByTestId("resolve-confirm-no").click();
    expect(fixture.workspace.plane.events()).toHaveLength(logged);
    await card(page, DUPLICATE).getByTestId("resolve-submit").click();
    await card(page, DUPLICATE).getByTestId("resolve-confirm-yes").waitFor();
    expect(await active()).toBe("resolve-confirm-yes");
    await page.keyboard.press("Enter");
    const outcome = page.getByTestId("findings-outcome");
    await expect.poll(() => outcome.getAttribute("data-finding")).not.toBeNull();
    await expect.poll(() => outcome.getAttribute("data-action")).toBe("retire");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    // The decision takes the focus.
    expect(await active()).toBe("findings-outcome");
    expect(added(logged)).toEqual([["write", "allow", "person:dana", DUPLICATE]]);
    const [event] = fixture.workspace.plane.events().slice(logged);
    expect(event?.item).toMatchObject({ status: "retired", version: 2 });
    expect(await outcome.getAttribute("data-event")).toBe(event?.id);
    await expect.poll(() => card(page, DUPLICATE).count()).toBe(0);
  });

  it("move to a scope: one write event the plane allows, the item in its new scope, the finding gone", async () => {
    const logged = fixture.workspace.plane.events().length;
    await card(page, EPISODE).getByTestId("resolve-kind-edit-scope").check();
    await card(page, EPISODE).getByTestId("resolve-scope").selectOption("person:dana");
    await card(page, EPISODE).getByTestId("resolve-submit").click();
    const outcome = page.getByTestId("findings-outcome");
    await expect.poll(() => outcome.getAttribute("data-action")).toBe("edit-scope");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    expect(added(logged)).toEqual([["write", "allow", "person:dana", EPISODE]]);
    const [event] = fixture.workspace.plane.events().slice(logged);
    expect(event).toMatchObject({ scope_to: "person:dana" });
    expect(event?.item).toMatchObject({ scope: "person:dana", version: 2 });
    await expect.poll(() => card(page, EPISODE).count()).toBe(0);
  });

  it("add provenance: one write event the plane allows, the ref recorded, the finding gone", async () => {
    const logged = fixture.workspace.plane.events().length;
    // An empty ref is the form's problem, before any call.
    await card(page, AGENT).getByTestId("resolve-kind-add-provenance").check();
    await card(page, AGENT).getByTestId("resolve-submit").click();
    await card(page, AGENT).getByTestId("resolve-problem").waitFor();
    expect(fixture.workspace.plane.events()).toHaveLength(logged);
    await card(page, AGENT).getByTestId("resolve-ref").fill("doc/build-notes");
    await card(page, AGENT).getByTestId("resolve-model").fill("openai/gpt-6.1-terra");
    await card(page, AGENT).getByTestId("resolve-submit").click();
    const outcome = page.getByTestId("findings-outcome");
    await expect.poll(() => outcome.getAttribute("data-action")).toBe("add-provenance");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    expect(added(logged)).toEqual([["write", "allow", "person:dana", AGENT]]);
    const [event] = fixture.workspace.plane.events().slice(logged);
    // The agent's note stays model-kind, now naming its model (review finding E8.7-4).
    expect(event?.item?.provenance).toMatchObject({
      ref: "doc/build-notes",
      kind: "model",
      model: "openai/gpt-6.1-terra",
      actor: "person:dana",
    });
    await page.getByTestId("findings-empty").waitFor();
    expect(await page.getByTestId("finding").count()).toBe(0);
  });

  it("shows an outsider no finding", async () => {
    await viewAs(page, "person:eve", "person:eve");
    await page.getByTestId("findings-empty").waitFor();
    expect(await page.getByTestId("finding").count()).toBe(0);
  });

  it("raised no error on the page", () => {
    expect(failures).toEqual([]);
  });
});

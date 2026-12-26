// Layer 6, card TW40: what is not recorded, in the inspector in a real
// browser. Dana's agent declares an opt-out for her under delegated
// authority (the MCP agent profile in process); the inspector is then
// served under the loopback waiver with dana as its viewer. Its page "Not
// recorded" lists the agent's opt-out; dana declares Incognito for two
// hours from the page's form, and withdraws the agent's opt-out with its
// button; each change shows the plane's decision and its rule, and the list
// is read again. The timeline badges the agent's declaration as her agent's
// act. Card TW40's review: the agent also declares every write for an hour,
// a notice at the top of the page with a Seen button that only dana's own
// act clears (F6); each row says whose act it was; the form says a topic
// matches whole words only (F7). A screenshot is written to
// .engram/e2e/consent.png. Chromium as for the inspector's other tests.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agentClient } from "../../packages/mcp/test/agent-helpers.ts";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  attestingDb,
  clientOf,
  createApp,
  createFakeAdapter,
  type Listening,
  loadPreset,
  migrate,
  openSqlite,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const SHOT = join(REPO, ".engram", "e2e", "consent.png");
const NOW = "2026-12-05T12:00:00.000Z";
const DANA = { id: "person:dana", level: "person" as const, memberships: ["person:dana"] };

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
if (skip) process.stderr.write(`[e2e] consent skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the inspector shows and changes what is not recorded", () => {
  const browser = (launched as { browser: Browser }).browser;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    const raw = openSqlite(":memory:");
    migrate(raw);
    let n = 0;
    const newId = () => `01980000-0000-7000-8000-2${String(++n).padStart(11, "0")}`;
    const workspace = workspaceOf(
      { db: attestingDb(raw), adapter: createFakeAdapter(), policy: loadPreset("medium"), newId },
      { viewer: DANA },
    );
    const inProcess = createApp(workspace, { port: 7313, now: () => NOW });
    const agent = await agentClient({ client: clientOf(inProcess), newId } as never, DANA);
    const declared = await agent.call("memory_consent_declare", {
      topic: "salary",
      for_minutes: 600,
    });
    expect(declared.isError, declared.text).toBe(false);
    const every = await agent.call("memory_consent_declare", { for_minutes: 60 });
    expect(every.isError, every.text).toBe(false);
    await agent.mcp.close();
    mkdirSync(join(REPO, ".engram", "e2e"), { recursive: true });
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await page.goto(`${server.url}/`);
    await page.getByTestId("whose-cell").first().waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  it("badges the agent's declaration on the timeline as dana's agent's act", async () => {
    expect(await page.getByTestId("whose-badge").first().textContent()).toBe("your agent");
  });

  it("lists the agent's opt-out, declares Incognito from the form, and withdraws with a button", async () => {
    await page.getByTestId("nav-consent").click();
    const rows = page.getByTestId("consent-declared");
    await rows.first().waitFor();
    expect(await rows.count()).toBe(2);
    expect(await rows.first().textContent()).toContain('topic "salary"');
    expect(await rows.nth(1).textContent()).toContain("every write");
    expect(await page.getByTestId("consent-whose").first().textContent()).toContain("your agent");
    expect(await page.getByTestId("consent-topic-note").textContent()).toContain(
      "whole words only",
    );
    const notice = page.getByTestId("consent-notice");
    expect(await notice.textContent()).toContain("Your agent declared an opt-out of every write");
    await rows.nth(1).getByTestId("consent-seen").click();
    const outcome = page.getByTestId("consent-outcome");
    await expect.poll(() => outcome.textContent()).toContain("engram/consent/seen");
    await expect.poll(() => notice.count()).toBe(0);
    expect(await page.getByTestId("consent-declare").isDisabled()).toBe(true);

    await page.getByTestId("consent-incognito").selectOption("120");
    await page.getByTestId("consent-declare").click();
    await expect.poll(() => outcome.textContent()).toContain("engram/consent/declare");
    expect(await outcome.getAttribute("data-decision")).toBe("allow");
    await expect.poll(() => rows.count()).toBe(3);
    await page.locator(".consent").screenshot({ path: SHOT });

    await rows.first().getByTestId("consent-withdraw").click();
    await expect.poll(() => outcome.textContent()).toContain("engram/consent/withdraw");
    await expect.poll(() => rows.count()).toBe(2);
    expect(await rows.first().textContent()).toContain("until");
    expect(failures).toEqual([]);
  });
});

// Layer 6, card TW4 (ADR XXXX): whose act it was, in the inspector in a real
// browser. A workspace whose log attests (attestingDb) is served under the
// loopback waiver with dana as the inspector's viewer; dana writes once as a
// self-asserted caller, once through the delegation header an MCP agent
// session sends (`delegated`), and once in process (no row: `unattested`).
// The timeline shows each event's badge, the legend counts and filters each
// kind, and the selected event's "Whose act" panel says how its actor was
// verified. Chromium as for the inspector's other tests; no Docker.
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import {
  attestingDb,
  DELEGATION_HEADER,
  type Listening,
  listen,
  workspaceOf,
} from "@engram/server";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtUi, UI_DIST } from "../../packages/ui/test/workspace.ts";

const NOW = "2026-12-05T12:00:00.000Z";
const DANA = { id: "person:dana", level: "person", memberships: ["person:dana"] } as const;
const item = (n: number, content: string) => ({
  id: `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`,
  class: "semantic",
  scope: "person:dana",
  owner: DANA.id,
  content,
  provenance: { kind: "user", ref: "e2e", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
  confidence: 0.9,
  valid_from: "2026-12-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
});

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
if (skip) process.stderr.write(`[e2e] whose act skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("the inspector shows whose act each event was", () => {
  const browser = (launched as { browser: Browser }).browser;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    const raw = openSqlite(":memory:");
    migrate(raw);
    let n = 0;
    const workspace = workspaceOf(
      {
        db: attestingDb(raw),
        adapter: createFakeAdapter(),
        policy: loadPreset("medium"),
        newId: () => `01980000-0000-7000-8000-1${String(++n).padStart(11, "0")}`,
      },
      { viewer: DANA },
    );
    // In process: no served surface, no row.
    await workspace.plane.write(
      { ...DANA, source: "user" },
      item(1, "Typed at a terminal.") as never,
      NOW,
    );
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${server.url}/api/v1/items`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: server.url, ...headers },
        body: JSON.stringify(body),
      });
    expect(
      (await post({ actor: { ...DANA, source: "user" }, item: item(2, "Said over HTTP.") })).status,
    ).toBe(200);
    expect(
      (
        await post(
          { actor: { ...DANA, source: "model" }, item: item(3, "Noted by the agent.") },
          { [DELEGATION_HEADER]: "mcp" },
        )
      ).status,
    ).toBe(200);
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await page.goto(`${server.url}/`);
    await page.getByTestId("whose-cell").first().waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  const kinds = () =>
    page
      .getByTestId("whose-cell")
      .evaluateAll((cells) => cells.map((c) => c.getAttribute("data-kind")));

  it("badges each event: unattested in process, self-asserted under the waiver, your agent when delegated", async () => {
    // The three writes, then the lanes' read the inspector made (served, self-asserted).
    expect(await kinds()).toEqual(["unattested", "self-asserted", "delegated", "self-asserted"]);
    const labels = await page.getByTestId("whose-badge").allTextContents();
    expect(labels).toEqual(["unattested", "self-asserted", "your agent", "self-asserted"]);
    expect(failures).toEqual([]);
  });

  it("counts each kind in the legend, and a chip filters the timeline to it", async () => {
    expect(await page.getByTestId("whose-chip-delegated").textContent()).toBe("delegated 1");
    expect(await page.getByTestId("whose-chip-self-asserted").textContent()).toBe(
      "self-asserted 2",
    );
    await page.getByTestId("whose-chip-delegated").click();
    expect(await page.getByTestId("whose-chip-delegated").getAttribute("aria-pressed")).toBe(
      "true",
    );
    await expect.poll(kinds).toEqual(["delegated"]);
    await page.getByTestId("whose-chip-delegated").click();
    await expect.poll(async () => (await kinds()).length).toBe(4);
  });

  it("says in the event's detail how a delegated act's actor was verified, and that its content is the model's", async () => {
    await page.locator('[data-testid="whose-cell"][data-kind="delegated"]').click();
    const panel = page.getByTestId("whose-act");
    await panel.waitFor();
    expect(await panel.getAttribute("data-kind")).toBe("delegated");
    const sentence = await page.getByTestId("whose-act-sentence").textContent();
    expect(sentence).toContain("An agent's act on your delegated authority");
    expect(await panel.textContent()).toContain("source model");
    // Under the waiver nobody verified the viewer: no credential id is shown.
    expect(await panel.textContent()).not.toContain("credential");
  });
});

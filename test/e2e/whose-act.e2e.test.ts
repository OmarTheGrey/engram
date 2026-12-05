// Layer 6, card TW4 (ADR XXXX) and its review (finding 5): whose act it was,
// in the inspector in a real browser, on real acts. One log that attests
// (attestingDb) holds: dana's act at a terminal (in process, no row), her
// write with her own API key over the HTTP API (`api_key`), and her agent
// over stdio as `engram mcp` makes it, the agent profile in process: a
// content write (no row, the model's) and a grant under delegated authority
// (`delegated`, an allowed governance act). The inspector is then served
// under the loopback waiver with dana as its viewer, so its own lanes' read is
// `self-asserted`. The timeline badges each, the legend's chips carry the
// badges' own words and filter by them, and the "Whose act" panel explains
// the delegated grant. A screenshot of the timeline is written to
// .engram/e2e/whose-act.png. Chromium as for the inspector's other tests.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agentClient } from "../../packages/mcp/test/agent-helpers.ts";
import {
  attestingDb,
  builtUi,
  clientOf,
  createApp,
  createFakeAdapter,
  createKey,
  type Listening,
  listen,
  loadPreset,
  migrate,
  openCredentials,
  openSqlite,
  UI_DIST,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const SHOT = join(REPO, ".engram", "e2e", "whose-act.png");
const NOW = "2026-12-05T12:00:00.000Z";
const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
};
const itemId = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, content: string) => ({
  id: itemId(n),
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
  const keyDir = mkdtempSync(join(tmpdir(), "engram-e2e-whose-"));

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    const raw = openSqlite(":memory:");
    migrate(raw);
    let n = 0;
    const newId = () => `01980000-0000-7000-8000-1${String(++n).padStart(11, "0")}`;
    const workspace = workspaceOf(
      { db: attestingDb(raw), adapter: createFakeAdapter(), policy: loadPreset("medium"), newId },
      { viewer: DANA },
    );
    // 1. At a terminal: the CLI's act, in process, no row.
    await workspace.plane.write(
      { ...DANA, source: "user" },
      item(1, "Typed at a terminal.") as never,
      NOW,
    );
    // 2. With her own API key, over the HTTP API.
    const keys = join(keyDir, "keys.json");
    mkdirSync(join(REPO, ".engram", "e2e"), { recursive: true });
    const { key } = createKey(keys, {
      actor: { ...DANA, source: "user" },
      expires: "2026-12-29T12:00:00.000Z",
      now: NOW,
    });
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    const keyed = createApp(workspace, {
      port: 7313,
      now: () => NOW,
      auth: { mode: "credentials", credentials, resource: "http://127.0.0.1:7313" },
    });
    const byKey = await keyed.fetch(
      new Request("http://127.0.0.1:7313/api/v1/items", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ actor: DANA, item: item(2, "Said with her key.") }),
      }),
    );
    expect(byKey.status).toBe(200);
    // 3 and 4. Her agent over stdio: a content write, then a grant under delegated authority.
    const inProcess = createApp(workspace, { port: 7313, now: () => NOW });
    const agent = await agentClient({ client: clientOf(inProcess), newId } as never, DANA);
    const wrote = await agent.call("memory_write", {
      scope: "person:dana",
      content: "Noted by the agent.",
      ref: "session:e2e",
    });
    expect(wrote.isError, wrote.text).toBe(false);
    const granted = await agent.act("memory_grants", {
      item_id: itemId(2),
      add: [
        { to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-29T00:00:00.000Z" },
      ],
    });
    expect(granted.isError, granted.text).toBe(false);
    await agent.mcp.close();
    server = await listen(workspace, {
      port: 0,
      now: () => NOW,
      auth: { insecureLoopback: true },
    });
    page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await page.goto(`${server.url}/`);
    await page.getByTestId("whose-cell").first().waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
    rmSync(keyDir, { recursive: true, force: true });
  });

  const labels = () => page.getByTestId("whose-badge").allTextContents();

  it("badges each real act with its own word, a person's and an agent's apart", async () => {
    // In log order: the terminal act, the keyed write, the agent's content
    // write, its delegated grant, and the lanes' read the inspector made.
    expect(await labels()).toEqual([
      "you, unverified",
      "your key",
      "agent, unverified",
      "your agent",
      "self-asserted",
    ]);
    const kinds = await page
      .getByTestId("whose-cell")
      .evaluateAll((cells) => cells.map((c) => c.getAttribute("data-kind")));
    expect(kinds).toEqual([
      "person-unverified",
      "verified",
      "agent-unverified",
      "delegated",
      "self-asserted",
    ]);
    await page.locator(".timeline").screenshot({ path: SHOT });
    expect(failures).toEqual([]);
  });

  it("names each legend chip with its badges' word, counts it, and filters by it", async () => {
    const chips = page.getByTestId("whose-chip");
    expect(await chips.allTextContents()).toEqual([
      "your key 1",
      "your agent 1",
      "you, unverified 1",
      "agent, unverified 1",
      "self-asserted 1",
    ]);
    const agentChip = page.locator('[data-testid="whose-chip"][data-label="your agent"]');
    await agentChip.click();
    expect(await agentChip.getAttribute("aria-pressed")).toBe("true");
    await expect.poll(labels).toEqual(["your agent"]);
    await agentChip.click();
    await expect.poll(async () => (await labels()).length).toBe(5);
  });

  it("explains the delegated grant in the event's detail: an agent's act on dana's authority, the person's source", async () => {
    await page.locator('[data-testid="whose-cell"][data-kind="delegated"]').click();
    const panel = page.getByTestId("whose-act");
    await panel.waitFor();
    expect(await panel.getAttribute("data-kind")).toBe("delegated");
    const sentence = await page.getByTestId("whose-act-sentence").textContent();
    expect(sentence).toContain("An agent's act on your delegated authority");
    expect(sentence).toContain("the MCP server over stdio");
    expect(await panel.textContent()).toContain(
      "an allowed governance act keeps the person's source",
    );
    // Under the waiver nobody verified the viewer: no credential id is shown.
    expect(await panel.textContent()).not.toContain("credential");
  });
});

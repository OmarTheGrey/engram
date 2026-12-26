// Layer 6 (docs/conventions/testing.md), card TW24's review in a real
// browser: the batch panel of the inspector's queue at `#/queue`. Dana's
// three staged rows, one of them an agent's words (never grantable): the
// plan lists each row it would accept one by one with its words, quoted as
// text, and the never-grantable id apart; Accept writes one promote per
// planned row and shows what each did. A kind filter narrows the plan.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importedWrite, ingestRef } from "../../packages/core/src/index.ts";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  createFakeAdapter,
  type Listening,
  loadPreset,
  migrate,
  openSqlite,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";

const NOW = "2026-11-19T12:00:00.000Z";
const id = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const dana = { id: "person:dana", level: "person" as const, memberships: ["person:dana"] };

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
if (skip) process.stderr.write(`[e2e] batch review skipped: ${skip}\n`);

async function staged() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 100;
  const workspace = workspaceOf(
    { db, adapter: createFakeAdapter(), policy: loadPreset("medium"), newId: () => id(++n) },
    { viewer: dana },
  );
  const rows: [number, string, "user" | "model"][] = [
    [1, "I keep the release notes short.", "user"],
    [2, "<b>I review</b> pull requests before lunch.", "user"],
    [3, "A summary the agent wrote.", "model"],
  ];
  for (const [k, content, kind] of rows) {
    const { actor, item } = importedWrite(
      { ...dana, source: "user" },
      {
        class: "semantic",
        content,
        confidence: 0.7,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        status: "active",
        provenance: { kind },
        ref: ingestRef({
          batch: "b1",
          source: "codex",
          sha256: "c".repeat(64),
          locator: `file:s.jsonl/line:${k}`,
        }),
      },
      { id: id(k), scope: "person:dana", lineage: [] },
    );
    await workspace.plane.write(actor, item, NOW);
  }
  return workspace;
}

describe.skipIf(skip !== undefined)("the inspector's batch review", () => {
  const browser = (launched as { browser: Browser }).browser;
  let workspace: Awaited<ReturnType<typeof staged>>;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    workspace = await staged();
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    page = await browser.newPage();
    page.on("pageerror", (e) => failures.push(String(e)));
    page.on("console", (m) => m.type() === "error" && failures.push(m.text()));
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
  });

  it("plans a batch with each row's words, lists what it would accept one by one, the never-grantable id apart", async () => {
    await page.goto(`${server.url}/#/queue`);
    await page.getByTestId("queue-batch-id").fill("b1");
    await page.getByTestId("queue-batch-plan").click();
    await page.getByTestId("queue-batch-planned").waitFor();
    const will = await page
      .getByTestId("queue-batch-will")
      .locator("li")
      .evaluateAll((ls) => ls.map((l) => l.getAttribute("data-item")));
    expect(will).toEqual([id(1), id(2), id(3)]);
    expect(await page.getByTestId("queue-batch-never").textContent()).toContain(id(3));
    const words = await page.getByTestId("queue-batch-words").allTextContents();
    expect(words).toContain("<b>I review</b> pull requests before lunch.");
    // The owner's words are text, never markup.
    expect(await page.getByTestId("queue-batch-planned").locator("b").count()).toBe(0);
    expect(failures).toEqual([]);
  });

  it("a kind narrows the plan; Accept writes one promote per planned row", async () => {
    await page.getByTestId("queue-batch-kind").selectOption("model");
    await page.getByTestId("queue-batch-plan").click();
    await expect
      .poll(() =>
        page
          .getByTestId("queue-batch-will")
          .locator("li")
          .evaluateAll((ls) => ls.map((l) => l.getAttribute("data-item"))),
      )
      .toEqual([id(3)]);
    const logged = workspace.plane.events().length;
    await page.getByTestId("queue-batch-accept").click();
    await page.getByTestId("queue-batch-done").waitFor();
    const added = workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.item_id])).toEqual([["promote", "allow", id(3)]]);
    expect(failures).toEqual([]);
  });
});

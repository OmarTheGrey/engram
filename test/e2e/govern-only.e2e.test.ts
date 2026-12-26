// The console is Engram Govern (the lead's words of 2026-12-26: "omit
// anything to do with the twin and distill products since theyre currently
// frozen"). On the build that ships: every page, an item's page, the queue
// with a frozen product's requests in it, the menu, the breadcrumbs, the
// palette and what hover and a screen reader are told hold none of their
// words; their old addresses are no page; and the bundle holds none of their
// code. The words are the console's own: what a person or the log wrote, and
// a policy's own name, are data and are taken out first.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approvalsWorkspace,
  builtUi,
  createFakeAdapter,
  findingsWorkspace,
  governWorkspace,
  knowledgeWorkspace,
  loadPreset,
  migrate,
  openSqlite,
  provenanceWorkspace,
  twinAskWorkspace,
  UI_DIST,
  workspaceOf,
} from "../../packages/ui/test/workspace.ts";
import { CONSOLE_PAGES, FROZEN_PAGES } from "../../packages/view/src/index.ts";
import { consoleSuite, type Fixture, go, launch } from "./console.ts";

const launched = await launch();
const skip = "skip" in launched ? launched.skip : undefined;
if (skip) process.stderr.write(`[e2e] the console is Govern's alone, skipped: ${skip}\n`);

const WORDS =
  /\btwins?\b|\bfacets?\b|\binterview|\bvoice|\bingest|\bconsent|\bwithhold|\bopt-outs?\b|\bprocedures?\b|\bdistill|\breplay|\bheld answers?\b|\breview first\b|\breview a batch\b/i;

/** What the console itself says on the page: its text, labels, titles, placeholders and options. */
const SAID = `(() => {
  const data = "[data-recorded], [data-testid=topbar-policy], [data-testid=lanes-policy], code, .prose, .told-content, script, style";
  const out = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement;
    if (el.closest(data) === null) out.push(walk.currentNode.data);
  }
  for (const el of document.querySelectorAll("[title], [aria-label], [placeholder]"))
    if (el.closest(data) === null)
      for (const a of ["title", "aria-label", "placeholder"]) out.push(el.getAttribute(a) ?? "");
  for (const a of document.querySelectorAll("a[href]")) out.push(a.getAttribute("href"));
  out.push(document.title);
  return out.filter((s) => s.trim() !== "");
})()`;

describe.skipIf(skip !== undefined)("the console that ships is Engram Govern alone", () => {
  const { browser } = launched as Exclude<typeof launched, { skip: string }>;
  const suite = consoleSuite(browser);
  const found: string[] = [];
  const look = async (p: Page, where: string) => {
    for (const s of (await p.evaluate(SAID)) as string[])
      if (WORDS.test(s)) found.push(`${where}: ${s.trim().slice(0, 140)}`);
  };
  const over = async (make: () => Promise<unknown>, hash: string, ready: string, as?: string) => {
    const f = (await make()) as Fixture;
    const viewer = as === undefined ? f.viewer : f.workload.actors[as];
    const at = await suite.serve(f.workspace, { now: f.workload.now, viewer });
    const p = await suite.signedIn(at, hash);
    await p.getByTestId(ready).first().waitFor();
    return p;
  };

  beforeAll(() => {
    if (builtUi() === null)
      throw new Error(`the console is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
  });
  afterAll(async () => {
    await suite.close();
    expect(suite.failures).toEqual([]);
  });

  it("no page, nor the menu, the breadcrumbs or the palette, names a frozen product", async () => {
    const p = await over(governWorkspace, "#/govern", "overview-columns");
    for (const c of CONSOLE_PAGES) {
      await p.evaluate(`window.location.hash = ${JSON.stringify(c.hash)}`);
      await p.getByRole("heading", { level: 1, name: c.title }).waitFor();
      await p.waitForTimeout(250);
      await p.evaluate("for (const d of document.querySelectorAll('main details')) d.open = true");
      await look(p, c.hash);
    }
    expect(await p.locator(".sidebar nav a").count()).toBe(CONSOLE_PAGES.length);
    expect(await p.locator(".nav-heading").allTextContents()).toEqual([
      "Govern",
      "Memory",
      "Review",
      "Audit",
    ]);
    await p.keyboard.press("Control+k");
    await p.getByTestId("palette-option").first().waitFor();
    expect(await p.getByTestId("palette-option").count()).toBe(CONSOLE_PAGES.length);
    await look(p, "the palette");
    for (const f of FROZEN_PAGES) {
      await p.getByTestId("palette-input").fill(f.title);
      expect(await p.locator(`[data-page="${f.id}"]`).count(), f.title).toBe(0);
    }
    await p.close();
    expect(found).toEqual([]);
  });

  it("nor where there is something to show: an item, a lane, a finding, a conflict, a request, a reader", async () => {
    const item = await over(provenanceWorkspace, "#/", "lane-item");
    await item.locator('[data-testid="timeline-row"][data-op="read"]').first().click();
    await item.getByTestId("explain-row").first().waitFor();
    await item.evaluate("for (const d of document.querySelectorAll('main details')) d.open = true");
    await look(item, "the Workspace");
    await item.getByTestId("lane-item-open").first().click();
    await item.getByTestId("told-panel-ask").click();
    await item.getByTestId("told-panel-answer").waitFor();
    await item.getByTestId("who-can-read-ask").click();
    await item.getByTestId("who-can-read-answer").waitFor();
    await look(item, "an item's page");
    await item.close();
    for (const [make, hash, ready] of [
      [approvalsWorkspace, "#/queue", "queue-request"],
      [findingsWorkspace, "#/findings", "finding"],
      [knowledgeWorkspace, "#/knowledge", "conflict"],
    ] as const) {
      const p = await over(make, hash, ready);
      await look(p, hash);
      await p.close();
    }
    // A person whose items were read through a grant, and a person who reads them: the lanes and the record.
    const told = await over(twinAskWorkspace, "#/told", "told-row");
    await look(told, "Who was told");
    await go(told, "#/", "lane-item");
    await look(told, "the owner's Workspace");
    await told.close();
    const reader = await over(twinAskWorkspace, "#/", "lane-item", "sam");
    await look(reader, "a reader's Workspace");
    await reader.close();
    expect(found).toEqual([]);
  });

  it("a frozen product's own request is listed, never hidden, and says where it is decided", async () => {
    const NOW = "2026-12-08T10:00:00.000Z";
    const person = (name: string) => ({
      id: `person:${name}`,
      level: "person" as const,
      memberships: [`person:${name}`],
      source: "user" as const,
    });
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const workspace = workspaceOf(
      {
        db,
        adapter: createFakeAdapter(),
        policy: {
          ...loadPreset("medium"),
          approval: {
            routes: [{ scope: "person" as const, approvers: ["owner"], expires_after: 86_400 }],
          },
        },
        newId: () => `01980000-0000-7000-8000-9${String(++n).padStart(11, "0")}`,
      },
      { viewer: person("dana") },
    );
    await workspace.plane.askPerson(person("sam"), "person:dana", "When is the freeze?", NOW);
    const p = await suite.signedIn(
      await suite.serve(workspace, { now: NOW, viewer: person("dana") }),
      "#/queue",
    );
    const row = p.getByTestId("queue-request");
    await row.waitFor();
    expect(await row.count()).toBe(1);
    expect(await row.textContent()).toContain("decided with the command line, not on this page");
    expect(await p.getByTestId("queue-approve").count()).toBe(0);
    await look(p, "the queue");
    await p.close();
    expect(found).toEqual([]);
  });

  it("a frozen page's old address is no page, reads nothing, and leads to the Overview", async () => {
    const f = await governWorkspace();
    const at = await suite.serve(f.workspace, { now: f.workload.now, viewer: f.viewer });
    const p = await suite.signedIn(at);
    await p.getByTestId("overview-columns").waitFor();
    const before = f.workspace.plane.events().length;
    for (const hash of [
      ...FROZEN_PAGES.map((x) => x.hash),
      "#/twin/person:sam",
      "#/ask/person:sam",
      "#/procedures/019",
    ]) {
      await go(p, hash, "no-page");
      expect(await p.getByRole("heading", { level: 1 }).textContent(), hash).toBe("No page here");
      await look(p, "a page that is gone");
      await p.getByTestId("no-page-overview").click();
      await p.getByTestId("overview-columns").waitFor();
    }
    expect(f.workspace.plane.events()).toHaveLength(before);
    // The address itself is the one word that may stand: a link someone kept.
    expect(found.filter((x) => !x.includes("#/"))).toEqual([]);
    await p.close();
  });

  it("the bundle holds none of their code: no page, no part, no call but the record of reads", () => {
    const dir = join(UI_DIST, "assets");
    const text = readdirSync(dir)
      .filter((x) => /\.(js|css)$/.test(x))
      .map((x) => readFileSync(join(dir, x), "utf8"))
      .join("\n")
      // The one route under this name the console calls: who was told, which records reads (Told.tsx).
      .replaceAll("/api/v1/twin/disclosures", "");
    for (const f of FROZEN_PAGES) expect(text, f.hash).not.toContain(`${f.hash}\``);
    expect(
      text.match(
        /.{0,40}(?:\btwin|interview|\bvoice|ingest|consent|withhold|procedures|distill).{0,40}/gi,
      ),
    ).toBeNull();
  });
});

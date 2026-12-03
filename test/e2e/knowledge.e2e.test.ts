// Layer 6 (docs/conventions/testing.md), card E9.3 in a real browser: the
// inspector's Knowledge screens at `#/knowledge`, on the Knowledge fixture
// workspace (fixtures/workspaces/knowledge/: one document whose two revisions
// gave two team items that a scripted judge finds contradict, a note in
// dana's person scope, reads by dana and sam, under the Knowledge profile).
// dana follows the lineage from the source to an item to her read of it,
// which is the read event in the log that returned that item; sam is shown
// the same source without dana's note or read, an outsider nothing. dana
// then settles the conflict by superseding the earlier item, by the
// keyboard: one write event the plane allows (held for review, as the
// profile holds every team write), and the conflict is gone from the list
// and from the findings view.
//
// Chromium comes from `pnpm exec playwright install chromium`. Locally a
// missing browser skips with the reason printed; under CI (CI set) it fails.
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  builtUi,
  knowledgeWorkspace,
  type Listening,
  listen,
  UI_DIST,
} from "../../packages/ui/test/workspace.ts";

const id = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [FRIDAY, THURSDAY, CHECKLIST] = [id(1), id(2), id(3)];
const DOC = "docs/release-policy.md";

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
if (skip) process.stderr.write(`[e2e] Knowledge screens skipped: ${skip}\n`);

const lineageItem = (page: Page, item: string) =>
  page.locator(`[data-testid="lineage-item"][data-id="${item}"]`);

async function viewAs(page: Page, who: string, memberships: string) {
  await page.getByTestId("viewer-id").fill(who);
  await page.getByTestId("viewer-memberships").fill(memberships);
  await page.getByTestId("viewer-apply").click();
  await expect.poll(() => page.getByTestId("viewer-current").textContent()).toContain(who);
}

/** Opens a source's lineage and answers the ids of the items it lists. */
async function openSource(page: Page, ref: string) {
  await page.locator(`[data-testid="source"][data-ref="${ref}"]`).click();
  await page.locator(`[data-testid="lineage"][data-ref="${ref}"]`).waitFor();
  return page
    .getByTestId("lineage-item")
    .evaluateAll((items) => items.map((i) => i.getAttribute("data-id")));
}

describe.skipIf(skip !== undefined)("the inspector's Knowledge screens", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof knowledgeWorkspace>>;
  let server: Listening;
  let page: Page;
  const failures: string[] = [];

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
    fixture = await knowledgeWorkspace();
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

  it("lineage from source to item to read: dana's read of the item, the read event that returned it", async () => {
    await page.goto(`${server.url}/`);
    await page.getByTestId("nav-knowledge").click();
    await page.locator(`[data-testid="source"][data-ref="${DOC}"]`).waitFor();
    expect(
      await page.getByTestId("source").evaluateAll((s) => s.map((x) => x.getAttribute("data-ref"))),
    ).toEqual(["docs/on-call.md", DOC]);
    // Source: the document's items, from both its revisions, dana's own note among them.
    expect(await openSource(page, DOC)).toEqual([FRIDAY, THURSDAY, CHECKLIST]);
    // Item: the Thursday revision supersedes the Friday one, which names its successor.
    const thursday = lineageItem(page, THURSDAY);
    expect(await thursday.locator("h3").textContent()).toBe(
      "The release freeze starts on Thursday.",
    );
    expect(await thursday.textContent()).toContain("From revision 2 of 2");
    expect(await thursday.getByTestId("lineage-supersedes").getAttribute("data-id")).toBe(FRIDAY);
    expect(
      await lineageItem(page, FRIDAY).getByTestId("lineage-superseded-by").getAttribute("data-id"),
    ).toBe(THURSDAY);
    // Read: each of dana's reads whose answer returned this item, as the log
    // holds them: the fixture's read, then the read the inspector's lanes made
    // as dana when the page opened; no one else's.
    const danaRead = fixture.reads.get("dana")?.event;
    const returned = (who: string, item: string) =>
      fixture.workspace.plane
        .events()
        .filter((e) => e.op === "read" && e.actor === who && (e.item_ids ?? []).includes(item));
    const read = thursday.getByTestId("lineage-read");
    const listedReads = await read.evaluateAll((rs) => rs.map((r) => r.getAttribute("data-event")));
    expect(listedReads).toEqual(returned("person:dana", THURSDAY).map((e) => e.id));
    expect(listedReads[0]).toBe(danaRead?.id);
    expect(listedReads).not.toContain(fixture.reads.get("sam")?.event.id);
    expect(await read.first().textContent()).toContain(
      `returned it at rank ${(danaRead?.item_ids ?? []).indexOf(THURSDAY) + 1}`,
    );
    expect(await page.getByTestId("lineage-reads-note").textContent()).toContain(
      "Only your own reads are listed",
    );
    // The item's page with its provenance graph is one step on (card E8.11).
    expect(await thursday.getByTestId("lineage-item-open").getAttribute("href")).toBe(
      `#/item/${THURSDAY}`,
    );
  });

  it("shows sam the document's team items and his own read, never dana's note or read; an outsider nothing", async () => {
    await viewAs(page, "person:sam", "person:sam, team:core");
    await page.locator(`[data-testid="source"][data-ref="${DOC}"]`).waitFor();
    expect(await openSource(page, DOC)).toEqual([FRIDAY, THURSDAY]);
    const reads = await page
      .getByTestId("lineage-read")
      .evaluateAll((rs) => rs.map((r) => r.getAttribute("data-event")));
    const samReads = new Set(
      fixture.workspace.plane
        .events()
        .filter((e) => e.op === "read" && e.actor === "person:sam")
        .map((e) => e.id),
    );
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) expect(samReads.has(r as string)).toBe(true);
    expect(reads).toContain(fixture.reads.get("sam")?.event.id);
    const shown = (await page.getByTestId("knowledge").textContent()) ?? "";
    expect(shown).not.toContain(fixture.reads.get("dana")?.event.id);
    expect(shown).not.toContain("My checklist");
    expect(shown).not.toContain(CHECKLIST);
    await viewAs(page, "person:eve", "person:eve");
    await page.getByTestId("sources-empty").waitFor();
    await page.getByTestId("conflicts-empty").waitFor();
    expect(await page.getByTestId("conflict").count()).toBe(0);
  });

  it("supersede, by the keyboard: one write event the plane allows, the conflict and its finding gone", async () => {
    await viewAs(page, "person:dana", "person:dana, team:core");
    await page.locator(`[data-testid="source"][data-ref="${DOC}"]`).waitFor();
    expect(await openSource(page, DOC)).toEqual([FRIDAY, THURSDAY, CHECKLIST]);
    const conflict = page.getByTestId("conflict");
    await conflict.waitFor();
    expect(await conflict.count()).toBe(1);
    expect(await conflict.getAttribute("data-flagged")).toBe(THURSDAY);
    expect(await conflict.getAttribute("data-other")).toBe(FRIDAY);
    expect(await conflict.getByTestId("conflict-other").textContent()).toContain(
      "The release freeze starts on Friday.",
    );
    expect(await conflict.getByTestId("conflict-flagged").textContent()).toContain(
      "The release freeze starts on Thursday.",
    );
    const findingId = (await conflict.getAttribute("data-finding")) as string;
    const logged = fixture.workspace.plane.events().length;
    const active = () =>
      page.evaluate("document.activeElement && document.activeElement.dataset.testid");
    // Enter on the focused button asks first; the question names both items and takes the focus.
    await conflict.getByTestId("conflict-supersede").focus();
    await page.keyboard.press("Enter");
    const question = conflict.getByTestId("conflict-question");
    await question.waitFor();
    expect(await question.textContent()).toContain(`Supersede item ${FRIDAY} by item ${THURSDAY}?`);
    expect(await active()).toBe("conflict-confirm-yes");
    // Keep both writes nothing.
    await page.keyboard.press("Tab");
    expect(await active()).toBe("conflict-confirm-no");
    await page.keyboard.press("Enter");
    expect(fixture.workspace.plane.events()).toHaveLength(logged);
    await conflict.getByTestId("conflict-supersede").focus();
    await page.keyboard.press("Enter");
    await conflict.getByTestId("conflict-confirm-yes").waitFor();
    await page.keyboard.press("Enter");
    const outcome = page.getByTestId("knowledge-outcome");
    await expect.poll(() => outcome.getAttribute("data-decision")).toBe("allow");
    expect(await outcome.getAttribute("data-resolution")).toBe("supersede");
    expect(await outcome.getAttribute("data-finding")).toBe(findingId);
    expect(await outcome.getAttribute("data-op")).toBe("write");
    expect(await outcome.getAttribute("data-item")).toBe(FRIDAY);
    expect(await active()).toBe("knowledge-outcome");
    // One event: the earlier item's close, written through the gate and held for review.
    const added = fixture.workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id])).toEqual([
      ["write", "allow", "person:dana", FRIDAY],
    ]);
    expect(added[0]?.item).toMatchObject({
      valid_to: "2026-11-10T00:00:00.000Z",
      status: "candidate",
    });
    expect(await outcome.getAttribute("data-event")).toBe(added[0]?.id);
    // The conflict is gone; the findings view lists no open finding either.
    await page.getByTestId("conflicts-empty").waitFor();
    // The lineage, read again, lists the later item; the held close is named by id only.
    await expect.poll(() => lineageItem(page, FRIDAY).count()).toBe(0);
    expect(
      await lineageItem(page, THURSDAY)
        .getByTestId("lineage-supersedes")
        .getAttribute("data-listed"),
    ).toBe("false");
    await page.getByTestId("nav-findings").click();
    await page.getByTestId("findings-empty").waitFor();
  });

  it("raised no error on the page", () => {
    expect(failures).toEqual([]);
  });
});

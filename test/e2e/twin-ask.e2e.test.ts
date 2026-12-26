// Layer 6, card TW43: a colleague asks a person's twin from the inspector,
// in a real browser (ADR 0063, decisions 6 to 9; the plan's section 3, step
// 4). The twin fixture workspace (fixtures/workspaces/twin/workload.json,
// under packages/pi-package/profiles/twin.yaml with an approval route for
// person scopes to their owner added at test time, since the profile is not
// edited before card TW30) is served with a keys file made in a temporary
// folder: Sam's key and Dana's. Sam opens Ask a twin, names Dana and asks;
// the answer shows card TW15's label first, then each cited item with the
// rule that admitted it, its content escaped (a note of markup stays text).
// A question about what Dana did not share and one about a person who does
// not exist show the same refusal, word for word and element for element.
// From the refusal, Ask the person sends the question as card TW16's
// request, and Dana's approval queue then shows it. Under the loopback
// waiver the page says plainly that asking needs a server with credentials.
// The page fetches nothing but its own server. A screenshot is written to
// .engram/e2e/twin-ask.png. Chromium as for the inspector's other tests.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { twinLabel } from "../../packages/tag/src/index.ts";
import { builtUi, listen, UI_DIST } from "../../packages/ui/test/frozen.ts";
import {
  createKey,
  type Listening,
  openCredentials,
  twinAskWorkspace,
} from "../../packages/ui/test/workspace.ts";

const REPO = resolve(fileURLToPath(import.meta.url), "../../..");
const SHOT = join(REPO, ".engram", "e2e", "twin-ask.png");
const STANDUPS = "01970000-0000-7000-8000-000000000002";
const MIRA = "01970000-0000-7000-8000-000000000001";
const MARKUP = "01970000-0000-7000-8000-000000000043";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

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
if (skip) process.stderr.write(`[e2e] twin ask skipped: ${skip}\n`);

describe.skipIf(skip !== undefined)("a colleague asks a twin from the inspector", () => {
  const browser = (launched as { browser: Browser }).browser;
  let fixture: Awaited<ReturnType<typeof twinAskWorkspace>>;
  let server: Listening;
  let waived: Listening;
  let page: Page;
  let dir = "";
  const keys = { sam: "", dana: "" };
  const outside: string[] = [];
  const failures: string[] = [];

  /** A page acting as the key given in its address, watched for errors and outside requests. */
  async function open(url: string, key?: string, init?: string): Promise<Page> {
    const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    if (init !== undefined) await p.addInitScript(init);
    p.on("request", (r) => {
      if (!r.url().startsWith(`${url}/`)) outside.push(r.url());
    });
    p.on("pageerror", (e) => failures.push(String(e)));
    p.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await p.goto(key === undefined ? `${url}/` : `${url}/#key=${encodeURIComponent(key)}`);
    return p;
  }

  /** Asks `person`'s twin `question` on the open page and waits for the answer. */
  async function ask(person: string, question: string, on: Page = page) {
    const page = on;
    await page.getByTestId("twin-ask-person").fill(person);
    await page.getByTestId("twin-ask-question").fill(question);
    const before = await page
      .getByTestId("twin-ask-answer")
      .getAttribute("data-read")
      .catch(() => null);
    await page.getByTestId("twin-ask-submit").click();
    await expect
      .poll(() =>
        page
          .getByTestId("twin-ask-answer")
          .getAttribute("data-read")
          .catch(() => null),
      )
      .not.toBe(before);
    return page.getByTestId("twin-ask-answer");
  }

  beforeAll(async () => {
    if (builtUi() === null)
      throw new Error(
        `the inspector is not built in ${UI_DIST}; run make ui-frozen (make test-e2e does)`,
      );
    fixture = await twinAskWorkspace();
    dir = mkdtempSync(join(tmpdir(), "engram-tw43-e2e-"));
    const file = join(dir, "keys.json");
    const make = (name: "sam" | "dana") =>
      createKey(file, {
        actor: fixture.workload.actors[name] as never,
        expires: "2026-12-31T00:00:00.000Z",
        now: fixture.workload.now,
      }).key;
    keys.sam = make("sam");
    keys.dana = make("dana");
    const credentials = openCredentials({ keys: file }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    server = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { credentials },
    });
    waived = await listen(fixture.workspace, {
      port: 0,
      now: () => fixture.workload.now,
      auth: { insecureLoopback: true },
    });
    mkdirSync(join(REPO, ".engram", "e2e"), { recursive: true });
    page = await open(server.url, keys.sam);
    await page.getByTestId("nav-ask").click();
    await page.getByTestId("twin-ask-form").waitFor();
  });

  afterAll(async () => {
    await browser.close();
    await server?.close();
    await waived?.close();
    if (dir !== "") rmSync(dir, { recursive: true, force: true });
  });

  it("answers sam with card TW15's label first, then each cited item with the rule that admitted it", async () => {
    const answer = await ask("person:dana", "written standups");
    expect(await answer.getAttribute("data-outcome")).toBe("evidence");
    expect(await page.getByTestId("twin-ask-label").textContent()).toBe(
      twinLabel("evidence", "dana"),
    );
    // The label comes before anything else the answer shows.
    const first = await answer.evaluate((el) => el.firstElementChild?.getAttribute("data-testid"));
    expect(first).toBe("twin-ask-label");
    const items = page.getByTestId("twin-ask-item");
    expect(
      (await items.evaluateAll((els) => els.map((e) => e.getAttribute("data-id")))).sort(),
    ).toEqual([STANDUPS, MARKUP].sort());
    const standups = page.locator(`[data-testid="twin-ask-item"][data-id="${STANDUPS}"]`);
    expect(await standups.textContent()).toContain("Dana prefers written standups.");
    expect(await standups.getByTestId("twin-ask-item-admitted").textContent()).toBe(
      "by person:dana's grant to person:sam until 31 Dec 2026, 00:00 UTC",
    );
    expect(await standups.getAttribute("data-rule")).not.toBe("");
    expect(await standups.getByTestId("twin-ask-item-rule").textContent()).toBe(
      await standups.getAttribute("data-rule"),
    );
    expect(await standups.getByTestId("twin-ask-item-trust").textContent()).toContain(
      "dana's own words",
    );
    expect(await page.getByTestId("twin-ask-disclosure").textContent()).toContain(
      "Evidence from person:dana's twin, read as person:sam",
    );
    expect(await page.getByTestId("twin-ask-stamp").textContent()).toContain("cites 2 items");
    // No responder answered (card TW17): no prose is shown.
    expect(await page.getByTestId("twin-ask-prose").count()).toBe(0);
    // Nothing Dana kept is on the page.
    const body = (await page.getByTestId("twin-ask").textContent()) ?? "";
    expect(body).not.toContain("Mira");
    expect(body).not.toContain(MIRA);
    expect(body).not.toContain("sounded tired");
  });

  it("shows a note of markup as text, never as markup", async () => {
    const markup = page.locator(`[data-testid="twin-ask-item"][data-id="${MARKUP}"]`);
    expect(await markup.textContent()).toContain('<img src=x onerror="window.__tw43=1">');
    expect(await markup.locator("img").count()).toBe(0);
    expect(await markup.locator("b").count()).toBe(0);
    expect(await page.evaluate("window.__tw43")).toBeUndefined();
  });

  it("refuses alike what dana did not share and a person who does not exist, in the same words and layout", async () => {
    const shown = async (person: string, name: string) => {
      const answer = await ask(person, "When does Mira visit?");
      expect(await answer.getAttribute("data-outcome")).toBe("refused");
      const html = await answer.evaluate((el) => el.outerHTML);
      return html.replaceAll(person, "<person>").replaceAll(name, "<name>").replace(UUID, "<read>");
    };
    const notShared = await shown("person:dana", "dana");
    expect(await page.getByTestId("twin-ask-refusal").textContent()).toContain(
      "does not say whether",
    );
    expect(await page.getByTestId("twin-ask-label").textContent()).toBe(
      twinLabel("refusal", "dana"),
    );
    expect(await page.getByTestId("twin-ask-item").count()).toBe(0);
    const unknown = await shown("person:nobody", "nobody");
    expect(unknown.replace(/<read>/g, "")).toBe(notShared.replace(/<read>/g, ""));
  });

  it("sends the refused question to the person, whose queue then shows it", async () => {
    await ask("person:dana", "When does Mira visit?");
    await page.getByTestId("twin-ask-person-open").click();
    const form = page.getByTestId("twin-ask-person-form");
    expect(await form.getByTestId("twin-ask-person-question").inputValue()).toBe(
      "When does Mira visit?",
    );
    await form.getByTestId("twin-ask-person-send").click();
    const result = page.getByTestId("twin-ask-person-result");
    await result.waitFor();
    expect(await result.getAttribute("data-decision")).toBe("allow");
    // Sam's own questions list it, waiting.
    await expect
      .poll(() =>
        page
          .getByTestId("twin-asks-row")
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-state"))),
      )
      .toEqual(["pending"]);
    await page.screenshot({ path: SHOT, fullPage: true });
    // Dana's queue, with her own key: Sam's question, his words, waiting for her.
    const dana = await open(server.url, keys.dana);
    await dana.evaluate(`location.hash = "#/queue"`);
    const question = dana.getByTestId("queue-question");
    await question.first().waitFor();
    expect(await question.count()).toBe(1);
    expect(await question.first().textContent()).toContain("person:sam");
    expect(await question.first().textContent()).toContain("When does Mira visit?");
    await dana.close();
  });

  // Card TW43's fix pass, finding 5: the validity time, and the links to Ask a twin.
  it("asks with a validity time, judged before Dana's notes began, and is refused", async () => {
    await page.getByTestId("twin-ask-at").fill("2026-10-15T00:00:00.000Z");
    const sent = page.waitForRequest((r) => r.url().endsWith("/api/v1/twin/ask"));
    const answer = await ask("person:dana", "written standups");
    expect((await sent).postDataJSON().at).toBe("2026-10-15T00:00:00.000Z");
    expect(await answer.getAttribute("data-outcome")).toBe("refused");
    await page.getByTestId("twin-ask-at").fill("");
  });

  it("links to Ask a twin from Dana's profile and from her lane, the person filled in", async () => {
    await page.getByTestId("nav-workspace").click();
    const lane = page.locator('[data-testid="lane"][data-scope="person:dana"]');
    await lane.waitFor();
    expect(await lane.getByTestId("lane-ask").getAttribute("href")).toBe("#/ask/person%3Adana");
    await page.evaluate(`location.hash = "#/twin/person%3Adana"`);
    await page.getByTestId("twin-ask-link").click();
    await page.getByTestId("twin-ask-form").waitFor();
    expect(await page.getByTestId("twin-ask-person").inputValue()).toBe("person:dana");
  });

  /**
   * A script for a fresh page that hands `mutate` (the source of a function
   * of the answer's JSON) each POST /twin/ask answer before the inspector
   * reads it, as card TW17's route will carry more. It runs in the browser
   * (the test process reaches no socket under ENGRAM_OFFLINE=1), wrapping the
   * fetch the generated client takes when the page loads.
   */
  const carrying = (mutate: string) => `(() => {
    const mutate = ${mutate};
    const fetched = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const r = await fetched(input, init);
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/v1/twin/ask") || !r.ok) return r;
      const j = await r.clone().json();
      mutate(j);
      return new Response(JSON.stringify(j), { status: r.status, headers: r.headers });
    };
  })();`;

  /** A page as Sam on Ask a twin whose answers `mutate` changes. */
  async function carried(mutate: string) {
    const p = await open(server.url, keys.sam, carrying(mutate));
    await p.getByTestId("nav-ask").click();
    await p.getByTestId("twin-ask-form").waitFor();
    return p;
  }

  // Findings 2 and 6, on the answer as the route will carry it once card
  // TW17 adds the label and the responder's prose.
  it("shows the label the route carries, and a responder's prose under its label, its citations linking to the rows", async () => {
    const proseLabel = twinLabel("answer", "dana");
    const p = await carried(`(j) => {
      const ids = j.evidence.items.map((i) => i.item_id);
      const stamp = { format: "engram.twin.stamp/1", ai_system: true, model: null, generated: false,
        on_behalf_of: j.evidence.person, audience: j.evidence.asker, read_id: j.evidence.read_id,
        cited_item_ids: ids, owner_reviewed: false, review_ref: null, labelled: true };
      j.answer = { path: "evidence", label: "The route's own label for this evidence.", body: "", text: "",
        citations: ids.map((id) => ({ item_id: id, trust: "stated" })), gaps: [], conflicts: [],
        stamp: { ...stamp, path: "evidence" } };
      const cited = ${JSON.stringify([STANDUPS, MARKUP])};
      j.prose = { path: "answer", label: ${JSON.stringify(proseLabel)},
        body: "Dana's twin: standups are written [" + cited[0] + "], from a template <b>here</b> [" + cited[1] + "].",
        citations: cited.map((id) => ({ item_id: id, trust: "stated" })), gaps: [], conflicts: [],
        stamp: { ...stamp, path: "answer", generated: true, model: "scripted/model", cited_item_ids: cited } };
    }`);
    await ask("person:dana", "written standups", p);
    expect(await p.getByTestId("twin-ask-label").textContent()).toBe(
      "The route's own label for this evidence.",
    );
    const prose = p.getByTestId("twin-ask-prose");
    expect(await prose.getByTestId("twin-ask-prose-label").textContent()).toBe(proseLabel);
    expect(await prose.textContent()).toContain("<b>here</b>");
    expect(await prose.locator("b").count()).toBe(0);
    const cites = prose.getByTestId("twin-ask-prose-cite");
    expect(await cites.evaluateAll((els) => els.map((e) => e.getAttribute("data-id")))).toEqual([
      STANDUPS,
      MARKUP,
    ]);
    await cites.first().click();
    expect(await p.evaluate("document.activeElement?.getAttribute('data-id')")).toBe(STANDUPS);
    expect(p.url()).toContain("#/ask");
    await p.close();
  });

  it("shows why, and nothing of the answer, when the label the route carries is not its own", async () => {
    const p = await carried(`(j) => {
      j.answer = { path: "evidence", label: "A label for another person.", body: "", text: "",
        citations: [], gaps: [], conflicts: [],
        stamp: { format: "engram.twin.stamp/1", path: "evidence", ai_system: true, generated: false,
          model: null, on_behalf_of: "person:lee", audience: j.evidence.asker,
          read_id: j.evidence.read_id, cited_item_ids: [], owner_reviewed: false,
          review_ref: null, labelled: true } };
    }`);
    await p.getByTestId("twin-ask-person").fill("person:dana");
    await p.getByTestId("twin-ask-question").fill("written standups");
    await p.getByTestId("twin-ask-submit").click();
    const alert = p.locator('[data-testid="twin-ask"] [role="alert"]');
    await alert.waitFor();
    expect(await alert.textContent()).toContain("on behalf of person:lee");
    expect(await p.getByTestId("twin-ask-answer").count()).toBe(0);
    await p.close();
  });

  it("says plainly, under the loopback waiver, that asking needs a server with credentials", async () => {
    const p = await open(waived.url);
    await p.getByTestId("nav-ask").click();
    await p.getByTestId("twin-ask-person").fill("person:dana");
    await p.getByTestId("twin-ask-question").fill("written standups");
    await p.getByTestId("twin-ask-submit").click();
    const note = p.getByTestId("twin-ask-unverified");
    await note.waitFor();
    expect(await note.textContent()).toContain("credentials");
    expect(await p.getByTestId("twin-ask-answer").count()).toBe(0);
    await p.close();
    // The 403 the waiver answers is the browser's console error for that call, and only that.
    const rest = failures.filter((f) => !/403/.test(f));
    failures.length = 0;
    failures.push(...rest);
  });

  it("fetched nothing but its own server and raised no error on the page", () => {
    expect(outside).toEqual([]);
    expect(failures).toEqual([]);
  });
});

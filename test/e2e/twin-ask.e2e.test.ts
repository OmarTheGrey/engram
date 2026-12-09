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
import {
  builtUi,
  createKey,
  type Listening,
  listen,
  openCredentials,
  twinAskWorkspace,
  UI_DIST,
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
  async function open(url: string, key?: string): Promise<Page> {
    const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    p.on("request", (r) => {
      if (!r.url().startsWith(`${url}/`)) outside.push(r.url());
    });
    p.on("pageerror", (e) => failures.push(String(e)));
    p.on("console", (m) => m.type() === "error" && failures.push(m.text()));
    await p.goto(key === undefined ? `${url}/` : `${url}/#key=${encodeURIComponent(key)}`);
    return p;
  }

  /** Asks `person`'s twin `question` on the open page and waits for the answer. */
  async function ask(person: string, question: string) {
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
      throw new Error(`the inspector is not built in ${UI_DIST}; run make ui (make test-e2e does)`);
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
      "by person:dana's grant to person:sam until 2026-12-31T00:00:00.000Z",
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

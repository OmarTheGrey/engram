// The console's entries in Chromium (card GV59a): each page opened and each
// control acted on as its entry says, on the server it names over the
// prepared world. Used by test/e2e/speed-list.e2e.test.ts, which runs once
// make ui and make ui-frozen have built both consoles. Nothing is timed.
import { join } from "node:path";
import { listen, openCredentials } from "@engram/server";
import type { Browser, Page, Response } from "playwright";
import { opened } from "../src/calls.ts";
import type { Act, Entry } from "../src/entry.ts";
import { type Answered, refusedBy } from "../src/run/refusals.ts";
import { DANA, fill, REPO, type World } from "../src/world.ts";
import { type asker, clock, gained } from "./world.ts";

export interface Seen {
  text: string;
  /** Whether acting changed what is drawn, a field's value, or the address. */
  changed: boolean;
  /** What the log gained, reads aside. */
  appended: Record<string, number>;
  /** Errors the page threw. */
  errors: string[];
  /** What the server or the page itself refused of the act, or of the opening. */
  refused?: string;
}

/** What the page shows and holds: its markup, its fields, its address. */
const STATE = `document.body.innerHTML + JSON.stringify([...document.querySelectorAll("input,select,textarea")]
  .map((f) => [f.value, f.checked])) + location.href`;

/** The page's own words for a refusal (../src/run/console.ts). */
const ALERTS = `[...document.querySelectorAll('[role="alert"], .error, [data-decision="deny"]')]
  .map((e) => (e.textContent ?? "").replace(/\\s+/g, " ").trim()).filter((t) => t !== "")`;

/** A field in the page, as far as a test reads it: this package has no DOM types. */
interface Field {
  tagName: string;
  type: string;
  value: string;
  options: Iterable<{ value: string }>;
}

async function act(page: Page, a: Act): Promise<void> {
  const found = page.locator(a.selector).first();
  await found.waitFor({ state: a.selector === "body" ? "attached" : "visible", timeout: 5000 });
  if (a.event === "submit") {
    await found.evaluate(((form: { requestSubmit(): void }) => form.requestSubmit()) as never);
  } else if (a.event === "keydown") {
    if (a.selector !== "body") await found.focus();
    await page.keyboard.press(a.text ?? "Enter");
  } else if (a.event === "click") await found.click({ timeout: 5000 });
  else {
    const kind = (await found.evaluate(
      ((f: Field) => `${f.tagName} ${f.type}`) as never,
    )) as string;
    if (kind.startsWith("SELECT"))
      await found.selectOption(
        a.text ??
          ((await found.evaluate(
            ((f: Field) =>
              [...f.options].filter((o) => o.value !== f.value).at(-1)?.value) as never,
          )) as string),
      );
    else if (/checkbox|radio/.test(kind)) await found.click();
    else if (kind.endsWith("file")) await found.setInputFiles(a.text as string);
    else await found.fill(a.text ?? "2");
  }
  await quiet(page);
}

/** How many of a page's requests are not answered yet. */
const waiting = new WeakMap<Page, number>();

/** Waits until the page asks nothing more, for a tenth of a second, and has drawn. */
async function quiet(page: Page): Promise<void> {
  for (let still = 0; still < 4; still = waiting.get(page) === 0 ? still + 1 : 0)
    await page.waitForTimeout(25);
}

/** The frozen products' console over a world, which no command serves: its folder handed to the server itself. */
async function frozen(w: World, entry: Entry) {
  const workspace = opened(w, entry.log, { viewer: DANA });
  const credentials = openCredentials({ keys: String(w.values.keys) }, (p) => p);
  const server = await listen(workspace, {
    port: 0,
    now: clock,
    ui: join(REPO, "packages/ui/dist-frozen"),
    auth:
      entry.server?.name === "keys" && credentials !== undefined
        ? { credentials }
        : { insecureLoopback: true },
  });
  const close = async () => {
    await server.close();
    workspace.close();
  };
  return { url: server.url, close };
}

/** Opens an entry's page, takes its steps, and acts. */
export async function visit(
  browser: Browser,
  ask: ReturnType<typeof asker>,
  w: World,
  entry: Entry,
): Promise<Seen> {
  if (entry.run.by !== "page") throw new Error(`${entry.id} is no page`);
  const { build, hash, steps = [], act: last, width = 1360 } = fill(entry.run, w.values);
  if (build === "frozen") await ask.close();
  const own = build === "frozen" ? await frozen(w, entry) : undefined;
  const url = own?.url ?? String((await ask.values(w, entry)).server);
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let answers: Response[] = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) answers.push(r);
  });
  waiting.set(page, 0);
  const count = (by: number) => () => void waiting.set(page, (waiting.get(page) ?? 0) + by);
  page.on("request", count(1));
  page.on("requestfinished", count(-1));
  page.on("requestfailed", count(-1));
  try {
    await page.goto(`${url}/${hash}`);
    await quiet(page);
    for (const s of steps) {
      // What the page was told before it was signed in to is no answer to what follows.
      answers = [];
      await act(page, s);
    }
    // A page draws once its own code and what it reads have come: until then it says so.
    const says = entry.answer.says;
    for (let i = 0; says !== undefined && i < 100; i++) {
      if (new RegExp(says).test(await page.locator("body").innerText())) break;
      await page.waitForTimeout(50);
    }
    const was = await page.evaluate(STATE);
    const before = (await page.evaluate(ALERTS)) as string[];
    if (last !== undefined) answers = [];
    const { appended } = await gained(w, entry, async () => {
      if (last !== undefined) await act(page, last);
    });
    const now = await page.evaluate(STATE);
    delete appended.read;
    const said: Answered[] = [];
    for (const r of answers)
      said.push({
        ...{ method: r.request().method(), path: new URL(r.url()).pathname, status: r.status() },
        text: await r.text().catch(() => ""),
      });
    const alerts = (await page.evaluate(ALERTS)) as string[];
    const refused =
      refusedBy(said) ?? alerts.find((a) => last !== undefined && !before.includes(a));
    return {
      ...(refused === undefined ? {} : { refused }),
      text: await page.locator("body").innerText(),
      changed: was !== now,
      appended,
      errors,
    };
  } catch (e) {
    const text = await page
      .locator("main")
      .first()
      .innerText()
      .catch(() => "");
    throw new Error(`${(e as Error).message.slice(0, 300)}\n${text.slice(0, 600)}`);
  } finally {
    await page.close();
    await own?.close();
  }
}

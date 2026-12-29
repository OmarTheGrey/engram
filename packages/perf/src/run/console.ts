// The console's entries in a real Chromium (card GV59b): the page opened on
// the server its entry names, its steps taken, and its one act done as a
// person does it. The clock is the page's own, read by a script put in before
// anything of the console: from the opening of the address, or from the event
// itself, to the last change the page made before it was still, so neither
// the harness nor the browser's own remote control is in a time.
import { join } from "node:path";
import type { Browser, BrowserContext, Page, Response } from "playwright";
import type { Act, Entry, Server } from "../entry.ts";
import { fill } from "../world.ts";
import {
  type Bench,
  type Cell,
  type Drivers,
  logOf,
  now,
  type Outcome,
  type Taken,
  warmBreakdown,
} from "./bench.ts";
import { decided } from "./enough.ts";
import { gained, last } from "./log.ts";
import type { KeptWorld } from "./prepared.ts";
import { countsOf } from "./processes.ts";
import type { Profile } from "./profile.ts";
import { type Answered, refusedBy } from "./refusals.ts";
import { percentile } from "./stats.ts";

/** What the script keeps in the page. */
interface Clock {
  /** When what the page must say was first drawn. */
  seen: number | null;
  /** The event timed, its first change and the last. */
  from: number | null;
  first: number | null;
  last: number | null;
  /** The first frame after the event, for an act that changes no markup. */
  frame: number | null;
}

/** Put into every page first. It reads the text once a frame at most, and only until it has been seen. */
const CLOCK = `(() => {
  const c = (window.engramPerf = { says: null, armed: false, seen: null, from: null, first: null, last: null, frame: null });
  let asked = false;
  const look = () => {
    asked = false;
    if (c.says !== null && c.seen === null && document.body !== null && new RegExp(c.says).test(document.body.innerText)) c.seen = performance.now();
  };
  c.look = look;
  new MutationObserver(() => {
    const t = performance.now();
    if (c.from !== null && c.first === null) c.first = t;
    c.last = t;
    if (!asked && c.seen === null) { asked = true; requestAnimationFrame(look); }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  for (const e of ["click", "keydown", "input", "change", "submit"])
    window.addEventListener(e, () => {
      if (!c.armed || c.from !== null) return;
      c.from = performance.now();
      requestAnimationFrame(() => requestAnimationFrame((t) => { c.frame = t; }));
    }, true);
})()`;

/** What the page shows and holds: its markup, its fields, its address. */
const STATE = `document.body.innerHTML + JSON.stringify([...document.querySelectorAll("input,select,textarea")]
  .map((f) => [f.value, f.checked])) + location.href`;

interface Field {
  tagName: string;
  type: string;
  value: string;
  options: Iterable<{ value: string }>;
}

async function act(page: Page, a: Act): Promise<void> {
  const found = page.locator(a.selector).first();
  await found.waitFor({ state: a.selector === "body" ? "attached" : "visible", timeout: 30_000 });
  if (a.event === "submit")
    await found.evaluate(((form: { requestSubmit(): void }) => form.requestSubmit()) as never);
  else if (a.event === "keydown") {
    if (a.selector !== "body") await found.focus();
    await page.keyboard.press(a.text ?? "Enter");
  } else if (a.event === "click") await found.click({ timeout: 30_000 });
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
}

/** A page with a count of what it still waits for. */
interface Watched {
  page: Page;
  context: BrowserContext;
  waiting: number;
  requests: number;
  errors: string[];
  /** What the server's API answered since the last act or opening began. */
  answers: Response[];
}

/** The page's own words for a refusal, a form's among them that asked no server. */
const ALERTS = `[...document.querySelectorAll('[role="alert"], .error, [data-decision="deny"]')]
  .map((e) => (e.textContent ?? "").replace(/\\s+/g, " ").trim()).filter((t) => t !== "")`;
const alerts = (page: Page) => page.evaluate(ALERTS) as Promise<string[]>;

/** Throws when what was asked of the page was refused, by the server or by the page itself, unless its entry says so. */
async function held(w: Watched, entry: Entry, before: readonly string[]): Promise<void> {
  if (entry.refused) return;
  const answers: Answered[] = [];
  for (const r of w.answers)
    answers.push({
      ...{ method: r.request().method(), path: new URL(r.url()).pathname, status: r.status() },
      text: await r.text().catch(() => ""),
    });
  const right = entry.answer.fails;
  const why = refusedBy(answers) ?? (await alerts(w.page)).find((text) => !before.includes(text));
  if (why !== undefined && (right === undefined || !new RegExp(right).test(why)))
    throw new Error(`it was refused: ${why}`);
}

async function watched(browser: Browser, width: number): Promise<Watched> {
  // A context of its own: nothing another page fetched is in its cache.
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.addInitScript(CLOCK);
  const page = await context.newPage();
  const w: Watched = { page, context, waiting: 0, requests: 0, errors: [], answers: [] };
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) w.answers.push(r);
  });
  page.on("pageerror", (e) => w.errors.push(String(e)));
  page.on("request", () => {
    w.waiting++;
    w.requests++;
  });
  page.on("requestfinished", () => w.waiting--);
  page.on("requestfailed", () => w.waiting--);
  return w;
}

const clock = (page: Page) => page.evaluate("({ ...window.engramPerf })") as Promise<Clock>;

/** Waits until the page waits for nothing and has changed nothing for a tenth of a second. */
async function still(w: Watched): Promise<void> {
  for (let quiet = 0, was: number | null = -1, i = 0; quiet < 4 && i < 24_000; i++) {
    await w.page.waitForTimeout(25);
    const { last: is } = await clock(w.page);
    quiet = w.waiting <= 0 && is === was ? quiet + 1 : 0;
    was = is;
  }
}

/** Waits until the page has said what it must: asked from outside, since the console's own policy runs no text as code. */
async function seen(page: Page): Promise<void> {
  for (const until = now() + 60_000; (await clock(page)).seen === null; )
    if (now() > until)
      throw new Error(`it never said it: ${await page.locator("body").innerText()}`);
    else await page.waitForTimeout(20);
}

/** Where a later page is come from: another one, that says nothing of what the next will. */
const FROM = { hash: "#/latency", says: "Served median" };

/** One console entry, sampled: pages brought to its state a few at a time, then acted on one after another. */
export async function page(
  bench: Bench,
  drive: Drivers,
  browser: Browser,
  w: KeptWorld,
  cell: Cell,
): Promise<Outcome> {
  const { entry } = cell;
  if (entry.run.by !== "page") throw new Error(`${entry.id} is no page`);
  const { build, hash, steps = [], act: act_, width = 1360 } = fill(entry.run, w.world.values);
  const says = entry.answer.says;
  const kind = act_ !== undefined ? "act" : entry.class === "console-first" ? "first" : "later";
  const log = logOf(w, entry.log);
  const samples: number[] = [];
  const firsts: number[] = [];
  const bytes: number[] = [];
  const asked: number[] = [];
  const open: Watched[] = [];
  try {
    if (w.used) await drive.fresh(w);
    const until = now() + cell.seconds * 1000;
    // Several pages wait at their state together; only one is acted on at a time.
    // One server answers them all in turn: more at once only wait longer.
    const together = entry.fresh ? 1 : Math.min(2, cell.want);
    const enough = () => samples.length >= cell.want || decided(cell, samples);
    while (!enough() && (samples.length < cell.least || now() < until)) {
      if (entry.fresh && w.used) await drive.fresh(w);
      const server = build === "frozen" ? frozen(entry, cell) : (entry.server as Server);
      const main = build === "frozen" ? FROZEN_HOST : undefined;
      const { url } = await drive.up.server(w, server, cell, w.world.values, false, main);
      const pages = await Promise.all(
        Array.from({ length: kind === "first" ? 1 : together }, () => watched(browser, width)),
      );
      open.push(...pages);
      if (kind !== "first")
        await Promise.all(
          pages.map(async (p) => {
            const at = kind === "act" ? hash : hash === FROM.hash ? "#/log" : FROM.hash;
            await p.page.goto(`${url}/${at}`);
            await still(p);
            for (const s of steps) {
              await act(p.page, s);
              await still(p);
            }
            if (kind === "later" && steps.length > 0) {
              await p.page.evaluate(`location.hash = ${JSON.stringify(at)}`);
              await still(p);
            }
          }),
        );
      for (const p of pages) {
        if (enough()) break;
        const { requests } = p;
        p.answers.length = 0;
        const said = kind === "act" ? await alerts(p.page) : [];
        if (kind === "first") {
          await p.context.addInitScript(`window.engramPerf.says = ${JSON.stringify(says ?? null)}`);
          await p.page.goto(`${url}/${hash}`);
        } else if (kind === "later")
          await p.page.evaluate(
            `(() => { const c = window.engramPerf; Object.assign(c, { says: ${JSON.stringify(says ?? null)}, seen: null, first: null, last: null, from: performance.now() }); location.hash = ${JSON.stringify(hash)}; })()`,
          );
        const was = kind === "act" ? ((await p.page.evaluate(STATE)) as string) : "";
        const looks = kind === "act" && !entry.fresh;
        const seq = looks ? last(log) : 0;
        if (act_ !== undefined) {
          await p.page.evaluate(
            "Object.assign(window.engramPerf, { armed: true, from: null, first: null, last: null, frame: null })",
          );
          await act(p.page, act_);
        }
        if (kind !== "act" && says !== undefined) await seen(p.page);
        await still(p);
        const c = await clock(p.page);
        if (p.errors.length > 0) throw new Error(`the page threw: ${p.errors[0]}`);
        await held(p, entry, said);
        if (kind === "act") {
          const changed = ((await p.page.evaluate(STATE)) as string) !== was;
          if (entry.answer.changes === true && !changed)
            throw new Error("nothing it draws has changed");
          const wrote = looks ? Object.keys(gained(log, seq)).filter((op) => op !== "read") : [];
          if (wrote.length > 0)
            throw new Error(`it wrote ${wrote.join(", ")}, and its entry says it uses nothing up`);
          const from = c.from as number;
          samples.push(Math.max(c.last ?? 0, c.frame ?? 0, from) - from);
          firsts.push((c.first ?? c.frame ?? from) - from);
        } else {
          const from = kind === "first" ? 0 : (c.from as number);
          const seen = (c.seen ?? c.last ?? 0) - from;
          samples.push(kind === "first" ? seen : Math.max(seen, (c.last ?? 0) - from));
          firsts.push(kind === "first" ? await painted(p.page) : (c.first ?? 0) - from);
        }
        asked.push(p.requests - requests);
        bytes.push(
          (await p.page.evaluate(
            `[...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")].reduce((n, e) => n + e.transferSize, 0)`,
          )) as number,
        );
      }
      await Promise.all(pages.map((p) => p.context.close()));
      if (entry.fresh) w.used = true;
    }
    const taken: Taken = {
      until:
        kind === "first"
          ? "what the page must say, drawn"
          : "the last change of the page before it was still",
      samples_ms: samples,
      first_ms: firsts,
      ...(kind === "first" ? { cost: { sent_bytes: Math.round(mean(bytes)) } } : {}),
      counts: { requests: Math.round(mean(asked) * 100) / 100 },
      missing: {
        cost: "Chromium's processes serve every page of the run, so none is one entry's",
        statements: "they are its requests', whose entries have them",
        breakdown:
          "the browser's own profile is part e's; its requests' entries have the server's part",
      },
      note:
        kind === "first"
          ? "first_ms is the browser's first contentful paint"
          : "first_ms is the first change of the page",
    };
    // What a person waits a second for is its server's: that is counted and profiled, over the same page once more.
    if (cell.detail && build === "console" && percentile(samples, 0.5) > 1000) {
      if (entry.fresh) await drive.fresh(w);
      const { url, pid } = await drive.up.server(
        w,
        entry.server as Server,
        cell,
        w.world.values,
        true,
      );
      const p = await watched(browser, width);
      open.push(p);
      if (kind !== "first") {
        await p.page.goto(
          `${url}/${kind === "act" ? hash : hash === FROM.hash ? "#/log" : FROM.hash}`,
        );
        await still(p);
        for (const s of steps) {
          await act(p.page, s);
          await still(p);
        }
      }
      p.answers.length = 0;
      const said = kind === "act" ? await alerts(p.page) : [];
      const was = (await p.page.evaluate(STATE)) as string;
      await bench.control.ask(pid, "reset");
      await bench.control.ask(pid, "profile");
      const from = now();
      if (kind === "first") await p.page.goto(`${url}/${hash}`);
      else if (kind === "later") await p.page.evaluate(`location.hash = ${JSON.stringify(hash)}`);
      else if (act_ !== undefined) await act(p.page, act_);
      await still(p);
      const ms = now() - from;
      const counted = await bench.control.ask(pid, "report");
      const profile = (await bench.control.ask(pid, "profiled")) as Profile;
      // Held to its entry as a timed one is: one that failed counted something else.
      const wrongly = await (async () => {
        await held(p, entry, said);
        if (kind !== "act" && says !== undefined) {
          const text = await p.page.locator("body").innerText();
          if (!new RegExp(says).test(text)) throw new Error(`it does not say /${says}/`);
        } else if (entry.answer.changes === true && (await p.page.evaluate(STATE)) === was)
          throw new Error("nothing it draws has changed");
      })().then(
        () => undefined,
        (e: unknown) => (e as Error).message.replace(/\s+/g, " ").slice(0, 300),
      );
      if (wrongly === undefined) {
        const { requests } = taken.counts ?? {};
        taken.counts = {
          ...countsOf([counted], false),
          ...(requests === undefined ? {} : { requests }),
        };
        taken.breakdown = warmBreakdown([profile], ms, 1);
        taken.missing = { cost: taken.missing?.cost ?? "" };
        taken.note +=
          "; its causes are its server's, and waiting is the browser's part and the still tenth of a second after";
      } else taken.missing = { ...taken.missing, breakdown: `the counted run failed: ${wrongly}` };
    }
    if (kind === "act" && !entry.fresh) w.used = false;
    return { taken };
  } catch (e) {
    w.used = true;
    return { why: (e as Error).message.replace(/\s+/g, " ").slice(0, 600) };
  } finally {
    for (const p of open) await p.context.close().catch(() => undefined);
  }
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const painted = (p: Page) =>
  p.evaluate(
    `performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? performance.now()`,
  ) as Promise<number>;

/** The frozen products' console, which no command serves: ./frozen-host.ts hands its folder to the server itself. */
const frozen = (entry: Entry, cell: Cell): Server => ({
  name: "frozen",
  argv: [
    String(entry.server?.name),
    "$db",
    "$policy",
    cell.store === "none" ? "" : "$mem",
    "$keys",
    "$shredDb",
    "$shredPolicy",
    cell.store === "none" ? "" : "$shredMem",
    entry.log,
  ],
  ready: "frozen console on http",
});
export const FROZEN_HOST = join(import.meta.dirname, "frozen-host.ts");

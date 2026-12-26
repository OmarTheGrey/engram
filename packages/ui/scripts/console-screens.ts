// `make console-screens` (card GV24): every page of the Govern console in
// Chromium, light and dark, into docs/design/console/. The real inspector
// build served by the real app on a loopback port of the machine's choosing.
// The console's own pages are taken over the Govern fixture workspace
// (fixtures/workspaces/govern/) after two scripted weeks of the same three
// people's acts, so the dashboards have something to show; the inspector's
// earlier pages each over the fixture made for them. Names of pages given as
// arguments take those alone. Six pages are taken at 360 and 768 px too, as
// a phone and a tablet show them. Everything is synthetic: the people, the memories, the
// clock and, on the latency page, the times, which come from the fixture's
// scripted timer (packages/ui/test/workspace.ts guardTimer) and measure
// nothing. Each viewer is the fixture's, by an API key made for the run in a
// temporary folder, deleted after. No model, no network beyond loopback.
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeCheckpoint } from "@engram/core";
import { type Browser, chromium, type Page } from "playwright";
import {
  approvalsWorkspace,
  builtUi,
  createKey,
  diffWorkspace,
  findingsWorkspace,
  governWorkspace,
  knowledgeWorkspace,
  listen,
  openCredentials,
  provenanceWorkspace,
  type Step,
} from "../test/workspace.ts";

const OUT = fileURLToPath(new URL("../../../docs/design/console/", import.meta.url));
const VIEWPORT = { width: 1360, height: 900 };

/** Two weeks of the three people's work before the workload, from fixed tables. */
export function busyWeeks(): Step[] {
  const notes = [
    ["team:core", "Release branch cut moves to Tuesdays."],
    ["team:core", "The staging database is reset every Sunday night."],
    ["team:core", "Ask for a second reviewer on any schema change."],
    ["team:core", "The release captain rotates each fortnight."],
    ["team:core", "Rollbacks need a note in the release channel."],
    ["team:core", "The load test runs before every minor release."],
    ["team:core", "Feature flags older than a quarter are removed."],
    ["team:core", "On-call handover happens at ten on Mondays."],
  ] as const;
  const questions = ["release", "deploy checklist", "schema change", "on-call handover", "parking"];
  const steps: Step[] = [];
  let id = 200;
  for (let day = 0; day < 13; day++) {
    const date = `2026-11-${String(7 + day).padStart(2, "0")}`;
    const weekend = day % 7 === 0 || day % 7 === 1;
    const at = (h: number, m = 0) =>
      `${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;
    const writes = weekend ? 1 : 2 + (day % 3);
    for (let i = 0; i < writes; i++) {
      const [scope, content] = notes[(day * 3 + i) % notes.length] as (typeof notes)[number];
      steps.push({
        op: "write",
        as: i % 2 === 0 ? "lead" : "sam",
        at: at(9, i * 7),
        item: {
          id: `01940000-0000-7000-8000-${String(++id).padStart(12, "0")}`,
          scope,
          content: `${content} (${date.slice(5)})`,
          valid_from: `${date}T00:00:00.000Z`,
          // One in five is a guess below the team's floor, which the gate denies.
          ...((day + i) % 5 === 4 ? { confidence: 0.4 } : {}),
          ...((day + i) % 4 === 3
            ? { sensitivity: "private", category: "general", schema_version: 2 }
            : {}),
        },
      });
    }
    // Eve is in no core team: her write there is refused for membership.
    if (day % 4 === 2)
      steps.push({
        op: "write",
        as: "eve",
        at: at(11),
        item: {
          id: `01940000-0000-7000-8000-${String(++id).padStart(12, "0")}`,
          scope: "team:core",
          content: `Leave cover for the release (${date.slice(5)}).`,
          valid_from: `${date}T00:00:00.000Z`,
        },
      });
    // A company-wide note waits for review.
    if (day % 5 === 3)
      steps.push({
        op: "write",
        as: "lead",
        at: at(12),
        item: {
          id: `01940000-0000-7000-8000-${String(++id).padStart(12, "0")}`,
          scope: "org",
          content: `Company update about the release (${date.slice(5)}).`,
          valid_from: `${date}T00:00:00.000Z`,
        },
      });
    const guards = weekend ? 6 : 24 + ((day * 7) % 17);
    for (let i = 0; i < guards; i++) {
      const purpose = [undefined, "support", undefined, "payroll", "support"][(day + i) % 5];
      steps.push({
        op: "guard",
        as: i % 3 === 0 ? "sam" : "lead",
        at: at(13 + Math.floor(i / 20), (i * 3) % 60),
        question: questions[(day + i * 2) % questions.length] as string,
        ...(purpose === undefined ? {} : { purpose }),
      });
    }
  }
  return steps;
}

/** Two notes of the lead's own, one granted to each of two colleagues, and their reads of them. */
export function grantedReads(): Step[] {
  const note = (n: number, content: string, to: string, at: string): Step => ({
    op: "write",
    as: "lead",
    at,
    item: {
      id: `01940000-0000-7000-8000-${String(900 + n).padStart(12, "0")}`,
      scope: "person:lead",
      content,
      valid_from: at,
      grants: [{ to, class: "semantic", mode: "read", expires: "2026-12-31T00:00:00.000Z" }],
    },
  });
  return [
    note(
      1,
      "The release train leaves at 15:00 UTC on Thursdays.",
      "person:sam",
      "2026-11-12T09:00:00.000Z",
    ),
    note(2, "I review the hotfix list before lunch.", "person:sam", "2026-11-12T09:05:00.000Z"),
    note(3, "The office is closed on the 27th.", "person:eve", "2026-11-12T09:10:00.000Z"),
    { op: "read", as: "sam", at: "2026-11-13T10:00:00.000Z", text: "release train" },
    { op: "read", as: "sam", at: "2026-11-17T08:30:00.000Z", text: "hotfix list" },
    { op: "read", as: "eve", at: "2026-11-18T14:20:00.000Z", text: "office closed" },
  ];
}

/** One picture: the page's address, what shows it is ready, and what to do on it first. */
interface Shot {
  name: string;
  title: string;
  hash: string;
  ready: string;
  act?: (page: Page) => Promise<void>;
  /** The window alone, for a page that runs long or a dialog over one. */
  window?: true;
  /** Taken at a phone's and a tablet's width too. */
  narrow?: true;
}

/** A phone's and a tablet's width. */
const NARROW = [360, 768] as const;

type Fixture = Awaited<ReturnType<typeof governWorkspace>>;
type HeldActor = Parameters<typeof createKey>[1]["actor"];

/** The pages, by the fixture they are taken on. */
const SETS: {
  fixture: () => Promise<Fixture>;
  /** The actor who views, by its name in the workload; the fixture's viewer otherwise. */
  viewer?: string;
  prepare?: (served: { url: string; key: string; fixture: Fixture }) => Promise<void>;
  shots: Shot[];
}[] = [
  {
    fixture: async () => {
      const f = await governWorkspace({ before: busyWeeks() });
      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      writeCheckpoint(f.workspace.deps.db, "2026-11-24T18:00:00.000Z", {
        key: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
        sign: (note) => sign(null, note, privateKey).toString("base64"),
      });
      return f;
    },
    // The served app counts its own guards: as many as a p99 needs.
    prepare: async ({ url, key, fixture }) => {
      for (let i = 0; i < 110; i++)
        await fetch(`${url}/api/v1/guard`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({
            actor: fixture.viewer,
            question: ["release", "schema change", "handover"][i % 3],
            ...(i % 4 === 0 ? { deadline_ms: i % 32 === 0 ? 6 : 50 } : {}),
          }),
        });
    },
    shots: [
      {
        name: "overview",
        title: "Overview",
        hash: "#/govern",
        ready: "overview-columns",
        narrow: true,
      },
      {
        name: "latency",
        title: "Guard latency",
        hash: "#/govern/latency",
        ready: "latency-histogram-chart",
      },
      {
        name: "decisions",
        title: "Decisions",
        hash: "#/govern/decisions",
        ready: "decisions-rule-table",
        narrow: true,
      },
      {
        name: "view-as",
        title: "View as",
        hash: "#/govern/view-as",
        ready: "view-as-form",
        act: async (page) => {
          await page.getByTestId("view-as-id").fill("person:sam");
          await page.getByTestId("view-as-memberships").fill("person:sam, team:core, team:pay");
          await page.getByTestId("view-as-question").fill("release");
          await page.getByTestId("view-as-submit").click();
          await page.getByTestId("view-as-table").waitFor();
        },
      },
      {
        name: "withheld",
        title: "Withheld recall",
        hash: "#/govern/withheld",
        ready: "withheld-table",
      },
      {
        name: "log",
        title: "Event log and chain",
        hash: "#/govern/log",
        ready: "log-growth-chart",
        narrow: true,
      },
      {
        name: "palette",
        title: "The command palette",
        hash: "#/govern",
        ready: "overview-columns",
        window: true,
        act: async (page) => {
          await page.keyboard.press("Control+k");
          await page.getByTestId("palette-input").fill("rec");
        },
      },
    ],
  },
  {
    fixture: provenanceWorkspace,
    shots: [
      { name: "workspace", title: "Workspace", hash: "#/", ready: "lane-item", narrow: true },
      {
        name: "item",
        title: "An item's page",
        narrow: true,
        hash: "",
        ready: "lane-item",
        act: async (page) => {
          await page.getByTestId("lane-item-open").first().click();
          await page.getByTestId("item-page").waitFor();
        },
      },
    ],
  },
  {
    fixture: knowledgeWorkspace,
    shots: [{ name: "knowledge", title: "Knowledge", hash: "#/knowledge", ready: "knowledge" }],
  },
  {
    fixture: diffWorkspace,
    shots: [
      {
        name: "diff",
        title: "Scope diff",
        hash: "#/diff",
        ready: "scope-diff",
        act: async (page) => {
          // The team's scope from before the log's first event to now.
          await page.getByLabel("Scope", { exact: true }).selectOption("team:core");
          const from = page.getByRole("group", { name: "From" });
          await from.getByLabel("Kind").selectOption("at");
          await from.getByLabel("Time (UTC)").fill("2026-11-01T00:00:00.000Z");
          await page.getByRole("button", { name: "Compare" }).click();
          await page.getByTestId("scope-diff-entry").first().waitFor();
        },
      },
    ],
  },
  {
    fixture: approvalsWorkspace,
    shots: [
      {
        name: "queue",
        title: "Approval queue",
        hash: "#/queue",
        ready: "queue-request",
        narrow: true,
      },
    ],
  },
  {
    fixture: findingsWorkspace,
    shots: [{ name: "findings", title: "Findings", hash: "#/findings", ready: "findings" }],
  },
  {
    // Sam read what the lead granted, so the lead's record has something to say.
    fixture: () => governWorkspace({ before: grantedReads() }),
    shots: [{ name: "told", title: "Who was told", hash: "#/told", ready: "told-row" }],
  },
];

/** Signs in to one served fixture and takes its pictures in one scheme. */
async function take(
  browser: Browser,
  scheme: "light" | "dark",
  served: { url: string; key: string; now: string },
  shots: readonly Shot[],
  width?: number,
): Promise<void> {
  const page = await browser.newPage({
    viewport: width === undefined ? VIEWPORT : { width, height: 780 },
    colorScheme: scheme,
    reducedMotion: "reduce",
  });
  // The checkpoint's age is told by the page's clock: the fixture's.
  await page.clock.setFixedTime(new Date(served.now));
  await page.goto(`${served.url}/#/findings`);
  await page.getByTestId("key-input").fill(served.key);
  await page.getByTestId("key-apply").click();
  await page.getByTestId("viewer-current").waitFor();
  for (const s of shots) {
    await page.evaluate((h) => {
      window.location.hash = h;
    }, s.hash);
    await page.getByTestId(s.ready).first().waitFor();
    await s.act?.(page);
    // Nothing is drawn as the pointer over it draws it.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    // The port is the machine's choice: the header shows a fixed one.
    await page.evaluate(() => {
      const chip = document.querySelector('[data-testid="topbar-workspace"] .fact-value');
      if (chip !== null) chip.textContent = "127.0.0.1:7313";
    });
    await page.screenshot({
      path: join(OUT, `${s.name}${width === undefined ? "" : `-${width}`}-${scheme}.png`),
      fullPage: s.window !== true,
    });
    if (s.name === "palette") await page.keyboard.press("Escape");
  }
  await page.close();
}

async function main(): Promise<void> {
  if (builtUi() === null) throw new Error("the console is not built; run make ui");
  const only = process.argv.slice(2);
  const dir = mkdtempSync(join(tmpdir(), "engram-console-screens-"));
  const browser = await chromium.launch();
  mkdirSync(OUT, { recursive: true });
  try {
    for (const [n, set] of SETS.entries()) {
      const shots = set.shots.filter((s) => only.length === 0 || only.includes(s.name));
      if (shots.length === 0) continue;
      const fixture = await set.fixture();
      const { now, actors } = fixture.workload;
      const viewer = (set.viewer === undefined ? fixture.viewer : actors[set.viewer]) as HeldActor;
      const keys = join(dir, `keys-${n}.json`);
      const { key } = createKey(keys, { actor: viewer, expires: "2027-12-31T00:00:00.000Z", now });
      const credentials = openCredentials({ keys }, (p) => p);
      if (credentials === undefined) throw new Error("no credentials");
      const server = await listen(fixture.workspace, {
        port: 0,
        now: () => now,
        auth: { credentials },
        statsReaders: [viewer.id],
      });
      try {
        await set.prepare?.({ url: server.url, key, fixture });
        for (const scheme of ["light", "dark"] as const) {
          await take(browser, scheme, { url: server.url, key, now }, shots);
          const narrow = shots.filter((s) => s.narrow === true);
          if (narrow.length > 0)
            for (const width of NARROW)
              await take(browser, scheme, { url: server.url, key, now }, narrow, width);
        }
      } finally {
        await server.close();
      }
    }
    writeFileSync(join(OUT, "index.md"), index());
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The folder's index: what each picture is, and that its data is synthetic. */
function index(): string {
  return [
    "# The Govern console in pictures",
    "",
    "Written by `make console-screens` (packages/ui/scripts/console-screens.ts, card GV24), every page of the console, light and dark: its own pages over the Govern fixture workspace, the inspector's earlier ones each over the fixture made for it. Everything in them is synthetic. Six pages are taken at 360 and 768 px too. The latency page's times come from the fixture's scripted timer and measure nothing: the guard's latency is card GV2's table, and no figure here is a result.",
    "",
    ...SETS.flatMap((s) => s.shots).flatMap((s) => [
      `## ${s.title}`,
      "",
      `![${s.title}, light](${s.name}-light.png)`,
      "",
      `![${s.title}, dark](${s.name}-dark.png)`,
      "",
      ...(s.narrow === true
        ? NARROW.flatMap((w) =>
            (["light", "dark"] as const).flatMap((c) => [
              `![${s.title} at ${w} px, ${c}](${s.name}-${w}-${c}.png)`,
              "",
            ]),
          )
        : []),
    ]),
  ].join("\n");
}

await main();

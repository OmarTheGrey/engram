// What the inventory says of what a person sees: the console's pages and
// controls, and the terminal interface's screens, buttons and keys. The
// pages, controls, screens and keys themselves are read from their sources;
// here is what each page or screen shows, so what its cost grows with, and
// how a harness reaches it.
import type { Input } from "../budgets.ts";

export interface PageSpec {
  inputs: readonly Input[];
  /** What follows the page's hash when it takes a parameter. */
  parameter?: string;
}

/** The console's pages (CONSOLE_PAGES and FROZEN_PAGES of packages/view), by id. */
export const PAGES: Readonly<Record<string, PageSpec>> = {
  overview: { inputs: ["events", "requests", "findings", "results"] },
  latency: { inputs: [] },
  decisions: { inputs: ["events", "results"] },
  "view-as": { inputs: ["scopes"] },
  withheld: { inputs: ["events", "items"] },
  workspace: { inputs: ["items", "events", "grants", "scopes", "records", "results"] },
  knowledge: { inputs: ["items", "findings", "events", "results"] },
  diff: { inputs: ["scopes"] },
  queue: { inputs: ["requests", "items", "events"] },
  findings: { inputs: ["findings", "events"] },
  log: { inputs: ["events", "segments", "results"] },
  told: { inputs: ["events", "grants", "items"] },
  procedures: { inputs: ["items", "events"], parameter: "/$procedure" },
  twin: { inputs: ["items", "facts", "events"], parameter: "/person%3Adana" },
  consent: { inputs: ["marks"] },
  ask: { inputs: [], parameter: "/person%3Asam" },
};

/** Pages an address opens that no list names: packages/view/src/govern.ts gives an item's to the workspace. */
export const UNLISTED_PAGES: Readonly<Record<string, PageSpec & { hash: string; source: string }>> =
  {
    item: {
      hash: "#/item/$item",
      inputs: ["items", "events", "versions", "grants", "results"],
      source: "packages/ui/src/ItemPage.tsx",
    },
  };

/** Where each console file with a control is shown: a page, by id. */
export const CONTROL_FILES: Readonly<Record<string, string>> = {
  "App.tsx": "workspace",
  "Consent.tsx": "consent",
  "Disclosures.tsx": "item",
  "EventTable.tsx": "log",
  "Findings.tsx": "findings",
  "HeldAnswers.tsx": "queue",
  "Interview.tsx": "workspace",
  "ItemPage.tsx": "item",
  "Knowledge.tsx": "knowledge",
  "Latency.tsx": "latency",
  "Procedures.tsx": "procedures",
  "Profile.tsx": "workspace",
  "ProvenanceGraph.tsx": "item",
  "Queue.tsx": "queue",
  "ScopeDiff.tsx": "diff",
  "Told.tsx": "item",
  "TwinAsk.tsx": "ask",
  "TwinProfile.tsx": "twin",
  "ViewAs.tsx": "view-as",
  "Voice.tsx": "workspace",
  "WhoCanRead.tsx": "item",
  "Withheld.tsx": "withheld",
  "console/DataTable.tsx": "decisions",
  "console/Id.tsx": "log",
  "console/Shell.tsx": "overview",
  "frozen/QueueSections.tsx": "queue",
};

/** The console files only the frozen products' build carries (docs/design/frozen-products.md). */
export const FROZEN_FILES: ReadonlySet<string> = new Set([
  "Consent.tsx",
  "Disclosures.tsx",
  "HeldAnswers.tsx",
  "Interview.tsx",
  "Procedures.tsx",
  "Profile.tsx",
  "TwinAsk.tsx",
  "TwinProfile.tsx",
  "Voice.tsx",
  "frozen/QueueSections.tsx",
]);

/** How a browser finds the few controls whose source gives them no test id. */
export const SELECTORS: Readonly<Record<string, string>> = {
  "ItemPage.tsx/button.click": '[data-testid="graph-list-item"] button',
  "ScopeDiff.tsx/input.change": '[data-testid="scope-diff-from"]',
  "Voice.tsx/textarea.change": "#voice-draft",
  "Voice.tsx/input.change": "#voice-to",
  "Voice.tsx/input.change~2": "#voice-model",
  "console/DataTable.tsx/button.click": ".datatable th button.sort",
  "console/DataTable.tsx/tr.click": ".datatable tbody tr[data-index]",
  "console/Shell.tsx/a.click": "a.skip",
  "console/Shell.tsx/a.click~2": "#console-pages a",
};

const CTRL_S = "ctrl+s";

export interface ViewSpec {
  /** The command whose screen it is; absent for Home and the screens with no command. */
  open?: string;
  /** Keys pressed first, by the key table's names: a run, so its result is there. */
  before?: readonly string[];
  /** The flags `engram tui` is started with to begin on it. */
  start?: readonly string[];
  inputs: readonly Input[];
  note?: string;
}

/**
 * The key table's screens and overlays (packages/cli/src/tui/keys.ts), and how
 * each is reached. A screen that runs its command shows the answer: the
 * command's own time is its entry's; here is the drawing of it.
 */
export const VIEWS: Readonly<Record<string, ViewSpec>> = {
  home: { inputs: ["commands"] },
  "first-run": { inputs: [], start: ["--screen", "first-run", "--no-saved"] },
  loop: {
    inputs: [],
    start: ["--screen", "first-run", "--no-saved"],
    note: "the first loop follows a first run whose workspace is usable",
  },
  workspace: { inputs: [], start: ["--screen", "workspace"] },
  form: { open: "check", inputs: [] },
  result: { open: "scopes", before: [CTRL_S, "y"], inputs: ["results"] },
  read: { open: "read", before: [CTRL_S, "y"], inputs: ["results", "scopes"] },
  explain: { open: "explain", inputs: ["results"] },
  item: { open: "read --item", inputs: ["versions", "events", "results"] },
  write: { open: "write", inputs: ["text"] },
  promote: { open: "promote", inputs: [] },
  grants: { open: "grants", inputs: ["grants"] },
  events: { open: "events", inputs: ["events", "results"] },
  policy: { open: "policy", inputs: ["rules"] },
  who: { open: "who-can-read", inputs: ["grants", "rules"] },
  supersede: { open: "supersede", inputs: ["versions"] },
  "why-not": { open: "explain --absent", inputs: [] },
  review: { open: "review list", inputs: ["requests"] },
  profile: { open: "twin profile", inputs: ["facts"] },
  interview: { open: "twin interview", inputs: ["facts"] },
  consent: { open: "consent list", inputs: ["marks"] },
  withhold: { open: "withhold list", inputs: ["marks"] },
  "twin-ask": { open: "twin ask", inputs: ["results"] },
  "twin-answer": { open: "twin answer", inputs: ["requests"] },
  voice: { open: "twin voice", inputs: ["text"] },
  surface: { open: "lint", inputs: ["findings", "results"] },
  "too-small": { inputs: [], note: "any screen under 80 columns or 24 rows" },
  help: { before: ["?"], inputs: ["commands"] },
  palette: { before: [";"], inputs: ["commands"] },
  confirm: { open: "retain", before: [CTRL_S], inputs: [] },
};

/** The frozen products' screens of the key table. */
export const FROZEN_VIEWS: ReadonlySet<string> = new Set([
  ...["profile", "interview", "consent", "withhold", "twin-ask", "twin-answer", "voice"],
]);

/** The hand-made screens' own actions: on which command's screen each acts (packages/cli/src/tui/screens, ownActions). */
export const SURFACE_ACTIONS: Readonly<Record<string, string>> = {
  stop: "serve",
  open: "serve",
  keys: "serve",
  "guard-stats": "serve",
  gateway: "serve",
  "new-key": "key list",
  revoke: "key list",
  try: "mcp",
  all: "simulate",
};

/** The command whose screen each file's buttons are on; `view <name>` for a screen with no command. */
export const BUTTON_FILES: Readonly<Record<string, Readonly<Record<string, string>> | string>> = {
  "data.ts": {
    "button:audit-export": "log verify",
    "button:audit-ropa": "log verify",
    "button:audit-verify": "log verify",
    "button:checkpoint": "log verify",
    "button:rebuild": "log verify",
    "button:rollup": "log verify",
    "button:seal": "log verify",
    "button:verify-receipt": "log verify",
    "button:erase": "export",
    "button:subject-export": "export",
    "button:new": "key list",
    "button:revoke": "key list",
    "button:run": "export",
  },
  "events.ts": "policy",
  "machine.ts": "doctor",
  "policy.ts": "retain",
  "profile.ts": "twin profile",
  "serve.ts": "serve",
  "setup.ts": {
    "button:copy": "hook claude-code",
    "button:copy-codex": "mcp",
    "button:copy-mcp": "mcp",
    "button:install": "mcp",
    "button:key": "mcp",
    "button:start": "mcp",
    "button:stop": "mcp",
    "button:try": "mcp",
  },
  "surface.ts": "lint",
  "twin-answer.ts": "twin answer",
  "twin-ask.ts": "twin ask",
  "who.ts": "who-can-read",
  "consent.ts": "consent list",
  "grants.ts": "grants",
  "interview.ts": "twin interview",
  "review.ts": "review list",
  "rich.ts": "read",
  "voice.ts": "twin voice",
  "withhold.ts": "withhold list",
  "workspace.ts": "view workspace",
  "write.ts": {
    submit: "write",
    check: "write",
    retry: "write",
    event: "write",
    new: "write",
    "change-class": "write",
    "change-scope": "write",
    "open-policy": "write",
    switch: "promote",
    handoff: "promote",
  },
};

/** The buttons of a frozen product on a screen of Govern's. */
export const FROZEN_BUTTONS: ReadonlySet<string> = new Set([
  ...["review.ts/answer", "review.ts/release", "review.ts/edit", "grants.ts/facet"],
  "events.ts/button:consent",
  "events.ts/button:withholds",
  "who.ts/button:twin-profile",
]);

/** A key as a terminal sends it, by the key table's name for it. */
export function bytesOf(key: string): string {
  const named: Readonly<Record<string, string>> = {
    enter: "\r",
    escape: "\x1b",
    tab: "\t",
    "shift+tab": "\x1b[Z",
    space: " ",
    up: "\x1b[A",
    down: "\x1b[B",
    right: "\x1b[C",
    left: "\x1b[D",
    home: "\x1b[H",
    end: "\x1b[F",
    pageUp: "\x1b[5~",
    pageDown: "\x1b[6~",
    f1: "\x1bOP",
  };
  if (named[key] !== undefined) return named[key];
  const ctrl = /^ctrl\+([a-z])$/.exec(key);
  if (ctrl !== null) return String.fromCharCode((ctrl[1] as string).charCodeAt(0) - 96);
  const alt = /^alt\+(.)$/.exec(key);
  if (alt !== null) return `\x1b${alt[1]}`;
  const shift = /^shift\+([a-z])$/.exec(key);
  if (shift !== null) return (shift[1] as string).toUpperCase();
  if ([...key].length === 1) return key;
  throw new Error(`no bytes for the key ${key}`);
}

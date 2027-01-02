// What the inventory says of what a person sees: the console's pages and
// controls, and the terminal interface's screens, buttons and keys. The
// pages, controls, screens and keys themselves are read from their sources;
// here is what each page or screen shows, so what its cost grows with, and
// how a harness reaches it.
import { RICH } from "@engram/cli/tui/keys";
import type { Input } from "../budgets.ts";
import type { Act, Log, Step } from "../entry.ts";
import { ROTATES } from "./routes.ts";
import { type ServerName, workspaceFlags } from "./servers.ts";

export interface PageSpec {
  inputs: readonly Input[];
  /** What the page says once what it reads is drawn: with no viewer, no key or an error it says none of it. */
  says: string;
  /** What follows the page's hash when it takes a parameter. */
  parameter?: string;
  /** The server it is opened on; the plain one, whose viewer is dana, when absent. */
  server?: ServerName;
}

/** The console's pages (CONSOLE_PAGES and FROZEN_PAGES of packages/view), by id. */
export const PAGES: Readonly<Record<string, PageSpec>> = {
  overview: {
    inputs: ["events", "requests", "findings", "results"],
    says: "[1-9]\\d*\\s+writes waiting",
  },
  latency: { inputs: [], says: "Served median" },
  decisions: { inputs: ["events", "results"], says: "[1-9]\\d* rows" },
  // The plain server refuses it, whose viewer only says who they are.
  "view-as": { inputs: ["scopes"], server: "keys", says: "What another actor" },
  withheld: { inputs: ["events", "items"], says: "No purpose" },
  workspace: {
    inputs: ["items", "events", "grants", "scopes", "records", "results"],
    says: "The release freeze starts on Friday",
  },
  knowledge: {
    inputs: ["items", "findings", "events", "results"],
    says: "items? from \\d+ revision",
  },
  diff: { inputs: ["scopes"], says: "[1-9]\\d* added" },
  queue: { inputs: ["requests", "items", "events"], says: "pending" },
  findings: { inputs: ["findings", "events"], says: "[1-9]\\d* findings? in" },
  log: { inputs: ["events", "segments", "results"], says: "Links are consistent" },
  told: { inputs: ["events", "grants", "items"], says: "person:sam" },
  procedures: { inputs: ["items", "events"], parameter: "/$procedure", says: "candidate" },
  twin: {
    inputs: ["items", "facts", "events"],
    parameter: "/person%3Adana",
    says: "[1-9]\\d* lines: ",
  },
  consent: { inputs: ["marks"], says: 'topic "salary"' },
  ask: { inputs: [], parameter: "/person%3Asam", server: "keys", says: "Ask a twin" },
};

/** Pages an address opens that no list names: packages/view/src/govern.ts gives an item's to the workspace. */
export const UNLISTED_PAGES: Readonly<Record<string, PageSpec & { hash: string; source: string }>> =
  {
    item: {
      hash: "#/item/$versioned",
      says: "The retro is on Thursdays",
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
  "console/Id.tsx": "queue",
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

/** How a browser finds the few controls whose source gives them no test id, or whose first is not one that acts. */
export const SELECTORS: Readonly<Record<string, string>> = {
  "ItemPage.tsx/button.click(ItemPage)": '[data-testid="graph-list-item"] button',
  "ScopeDiff.tsx/input.change(PointField)": '[data-testid="scope-diff-from"]',
  "Voice.tsx/textarea.change(voice-draft)": "#voice-draft",
  "Voice.tsx/input.change(voice-to)": "#voice-to",
  "Voice.tsx/input.change(voice-model)": "#voice-model",
  "console/DataTable.tsx/button.click(sort)": ".datatable th button.sort",
  "console/DataTable.tsx/tr.click(DataTable)": ".datatable tbody tr.openable",
  "ProvenanceGraph.tsx/provenance-graph":
    '[data-testid="provenance-graph"] .react-flow__node[tabindex="0"]',
  "console/Shell.tsx/a.click(skip)": "a.skip",
  "console/Shell.tsx/a.click(Shell)": "#console-pages a:not([aria-current])",
};

const id = (testid: string) => `[data-testid="${testid}"]`;
const click = (testid: string): Step => ({ selector: id(testid), event: "click" });
const change = (testid: string, text?: string): Step => ({
  selector: id(testid),
  event: "change",
  ...(text === undefined ? {} : { text }),
});
const submit = (testid: string): Step => ({ selector: id(testid), event: "submit" });
/** Signing in on a server with credentials, as its page asks: before anything else on it. */
export const SIGN_IN: readonly Step[] = [change("key-input", "$danaKey"), submit("key-form")];

/** What a control needs that its source does not say. */
export interface ControlSpec {
  /** Done first, so that the control is on the page and can be used. */
  steps?: readonly Step[];
  /** Typed, pressed, chosen or given (Act.text). */
  text?: string;
  /** What a person does to it, when its handler is not what tells. */
  event?: Act["event"];
  /** Its sample uses something of the world up. */
  fresh?: true;
  server?: ServerName;
  log?: Log;
  width?: number;
  /** The world cannot bring it onto the page, and why. */
  cannot?: string;
  /** Acting on it draws nothing new, and why that is right. */
  nothing?: string;
}
const resolving = (kind: string) => ({ steps: [click(`resolve-kind-${kind}`)] });
const question = [click("interview-open")];
const voice = [click("voice-open")];
const profile = [click("profile-open")];
const batch = [
  change("queue-batch-id", "$batch"),
  { selector: `form:has(${id("queue-batch-id")})`, event: "submit" } as Act,
];
const asked = [
  change("twin-ask-person", "person:sam"),
  change("twin-ask-question", "payroll"),
  submit("twin-ask-form"),
];
const correcting: Step[] = [{ selector: `${id("twin-act")}[data-act="correct"]`, event: "click" }];

/** The controls whose source does not say all a harness needs, by name. */
export const CONTROLS: Readonly<Record<string, ControlSpec>> = {
  "App.tsx/key-form": { server: "keys", steps: [change("key-input", "$danaKey")] },
  "App.tsx/key-input": { server: "keys", text: "$danaKey" },
  "App.tsx/form.submit(viewer-id)": { steps: [change("viewer-id", "person:sam")] },
  "App.tsx/viewer-id": { text: "person:sam" },
  "App.tsx/viewer-memberships": { text: "team:x" },
  ...Object.fromEntries(
    (
      [
        ["form.submit(grant-to)", undefined],
        ["grant-to", "person:lee"],
        ["grant-class", undefined],
        ["grant-mode", undefined],
        ["grant-expires", "2030-01-01"],
      ] as const
    ).map(([name, text]): [string, ControlSpec] => [
      `App.tsx/${name}`,
      {
        ...(name.startsWith("form") ? { fresh: true as const } : {}),
        steps: [
          { selector: `${id("grant-add")} summary`, event: "click" },
          ...(name.startsWith("form")
            ? [change("grant-to", "person:lee"), change("grant-expires", "$later")]
            : []),
        ],
        ...(text === undefined ? {} : { text }),
      },
    ]),
  ),
  "Findings.tsx/form.submit(*resolve-kind-*)": resolving("retire"),
  "Findings.tsx/resolve-scope": resolving("edit-scope"),
  "Findings.tsx/resolve-ref": { ...resolving("add-provenance"), text: "docs/a.md" },
  "Findings.tsx/resolve-model": { ...resolving("add-provenance"), text: "scripted/model" },
  "Findings.tsx/resolve-session": { ...resolving("add-provenance"), text: "s1" },
  "Findings.tsx/resolve-confirm-no": {
    steps: [
      click("resolve-kind-retire"),
      { selector: `form:has(${id("resolve-kind-retire")})`, event: "submit" },
    ],
  },
  "ItemPage.tsx/button.click(ItemPage)": { steps: [click("graph-list-open")] },
  "Knowledge.tsx/conflict-confirm-yes": { fresh: true, steps: [click("conflict-supersede")] },
  "Knowledge.tsx/conflict-confirm-no": { steps: [click("conflict-supersede")] },
  "ProvenanceGraph.tsx/provenance-graph": { text: "Enter" },
  "Queue.tsx/form.submit(queue-approve)": {
    fresh: true,
    steps: [change("queue-reason", "unclear")],
  },
  "Queue.tsx/queue-approve": { fresh: true },
  "App.tsx/grant-remove": { fresh: true },
  "Queue.tsx/queue-reason": { text: "unclear" },
  "ScopeDiff.tsx/input.change(PointField)": {
    steps: [change("scope-diff-from-kind", "at")],
    text: "2026-06-01",
  },
  "ViewAs.tsx/view-as-form": {
    steps: [
      change("view-as-id", "person:sam"),
      change("view-as-memberships", "person:sam, team:x"),
      change("view-as-question", ROTATES),
    ],
  },
  "ViewAs.tsx/view-as-id": { text: "person:sam" },
  "ViewAs.tsx/view-as-memberships": { text: "team:x" },
  "ViewAs.tsx/view-as-question": { text: ROTATES },
  "ViewAs.tsx/view-as-k": { text: "5" },
  "console/DataTable.tsx/*-filter*": { text: "retire" },
  "console/DataTable.tsx/*-rest*": {
    cannot:
      "it is under the first 200 of a longer table, and no table of the world has as many; test/e2e/log-pages.e2e.test.ts presses it",
  },
  "console/Shell.tsx/keys onKey": { text: "Control+k" },
  "console/Shell.tsx/keys keys": { steps: [click("palette-open")], text: "Escape" },
  "console/Shell.tsx/a.click(skip)": {
    // It is off the screen until the keyboard comes to it.
    event: "keydown",
    text: "Enter",
    nothing: "it moves the keyboard to the page's content, past the navigation",
  },
  "console/Shell.tsx/menu": { width: 640 },

  "console/Shell.tsx/palette-input": { steps: [click("palette-open")], text: "queue" },
  "console/Shell.tsx/palette-option": { steps: [click("palette-open")] },
  // The frozen products'.
  "Consent.tsx/form.submit(consent-every)": {
    fresh: true,
    steps: [change("consent-topic", "holiday")],
  },
  "Consent.tsx/consent-withdraw": { fresh: true },
  "Consent.tsx/consent-seen": {
    cannot:
      "it is beside an agent's opt-out of every write, which would refuse each other write of the world",
  },
  "Consent.tsx/consent-topic": { text: "holiday" },
  "Consent.tsx/consent-until": { text: "2030-01-01T00:00" },
  "Consent.tsx/consent-except": { text: "travel" },
  "HeldAnswers.tsx/held-edit-text": { steps: [click("held-edit")], text: "In other words." },
  "HeldAnswers.tsx/held-edit-save": { fresh: true, steps: [click("held-edit")] },
  "HeldAnswers.tsx/held-release": { fresh: true },
  "HeldAnswers.tsx/hold-unmark": { fresh: true },
  "HeldAnswers.tsx/held-edit-cancel": { steps: [click("held-edit")] },
  "HeldAnswers.tsx/held-decline-reason": { text: "later" },
  "HeldAnswers.tsx/held-decline": { fresh: true, steps: [change("held-decline-reason", "later")] },
  "HeldAnswers.tsx/hold-mark-form": { fresh: true, steps: [change("hold-mark-kind", "facet")] },
  "HeldAnswers.tsx/hold-mark-facet": { steps: [change("hold-mark-kind", "facet")] },
  "HeldAnswers.tsx/hold-mark-asker": {
    steps: [change("hold-mark-kind", "asker")],
    text: "person:sam",
  },
  "Interview.tsx/interview-question": {
    fresh: true,
    steps: [...question, change("interview-answer", "lead")],
  },
  "Interview.tsx/interview-answer(input)": { steps: question, text: "lead" },
  "Interview.tsx/interview-answer(textarea)": {
    steps: [...question, ...Array.from({ length: 2 }, () => click("interview-skip"))],
    text: "caching",
  },
  "Interview.tsx/interview-skip": { steps: question },
  "Interview.tsx/interview-back": { steps: [...question, click("interview-skip")] },
  "Procedures.tsx/replay-file": { text: "$replayFile" },
  "Procedures.tsx/replay-release": {
    cannot: "only a candidate the content scan holds has it, and the world's is not one",
  },
  // A replay is admitted from an actor the server has verified, and from no other.
  "Procedures.tsx/procedure-admit": {
    fresh: true,
    server: "keys",
    steps: [...SIGN_IN, change("replay-file", "$replayFile")],
  },
  ...Object.fromEntries(
    ["form.submit(procedure-reason)", "procedure-reason"].map((name): [string, ControlSpec] => [
      `Procedures.tsx/${name}`,
      { cannot: "a refusal answers a request, and the world's procedure waits on none" },
    ]),
  ),
  "Profile.tsx/profile-at": { text: "2026-06-01T00:00" },
  "Profile.tsx/profile-confirm-open": { steps: profile },
  "Profile.tsx/profile-confirm": {
    fresh: true,
    steps: [...profile, click("profile-confirm-open")],
  },
  "Profile.tsx/profile-confirm-cancel": { steps: [...profile, click("profile-confirm-open")] },
  "TwinAsk.tsx/twin-ask-prose-cite": {
    cannot: "it is on an answer in prose, and the page's own ask answers with evidence",
  },
  "TwinAsk.tsx/twin-ask-form": { steps: asked.slice(0, 2) },
  "TwinAsk.tsx/twin-ask-person": { text: "person:lee" },
  "TwinAsk.tsx/twin-ask-question": { text: "Who runs payroll?" },
  "TwinAsk.tsx/twin-ask-at": { text: "2026-06-01T00:00" },
  "TwinAsk.tsx/twin-ask-person-open": { steps: asked },
  "TwinAsk.tsx/twin-ask-person-question": {
    steps: [...asked, click("twin-ask-person-open")],
    text: "Who runs payroll?",
  },
  "TwinAsk.tsx/twin-ask-person-form": {
    fresh: true,
    steps: [...asked, click("twin-ask-person-open"), change("twin-ask-person-question", "Who?")],
  },
  "TwinProfile.tsx/form.submit(twin-person)": { steps: [change("twin-person", "person:sam")] },
  "TwinProfile.tsx/twin-person": { text: "person:sam" },
  "TwinProfile.tsx/twin-at": { text: "2026-06-01T00:00" },
  "TwinProfile.tsx/twin-correct-value": { steps: correcting, text: "another value" },
  "TwinProfile.tsx/twin-dialog-go": {
    fresh: true,
    steps: [...correcting, change("twin-correct-value", "x")],
  },
  "TwinProfile.tsx/twin-dialog-cancel": { steps: correcting },
  "Voice.tsx/voice-lock": { fresh: true, steps: voice },
  "Voice.tsx/voice-seen": { fresh: true, steps: voice, log: "shred" },
  "Voice.tsx/voice-label": {
    steps: [
      ...voice,
      { selector: "#voice-draft", event: "change", text: "Hi Sam, Thursday." },
      { selector: "#voice-to", event: "change", text: "person:sam" },
      { selector: "#voice-model", event: "change", text: "scripted/model" },
    ],
  },
  "Voice.tsx/textarea.change(voice-draft)": { steps: voice, text: "Hi Sam, Thursday." },
  "Voice.tsx/input.change(voice-to)": { steps: voice, text: "person:sam" },
  "Voice.tsx/input.change(voice-model)": { steps: voice, text: "scripted/model" },
  "frozen/QueueSections.tsx/queue-answer-note": { text: "The platform team." },
  "frozen/QueueSections.tsx/queue-answer-grant": { text: "$shared" },
  "frozen/QueueSections.tsx/queue-answer-expires": { text: "2030-01-01T00:00" },
  "frozen/QueueSections.tsx/queue-answer": {
    fresh: true,
    steps: [change("queue-answer-note", "The platform team.")],
  },
  "frozen/QueueSections.tsx/queue-decline-reply": { text: "not mine" },
  "frozen/QueueSections.tsx/queue-decline": {
    fresh: true,
    steps: [change("queue-decline-reply", "not mine")],
  },
  "frozen/QueueSections.tsx/form.submit(queue-batch-id)": { steps: batch.slice(0, 1) },
  "frozen/QueueSections.tsx/queue-batch-id": { text: "$batch" },
  "frozen/QueueSections.tsx/queue-batch-source": { text: "import" },
  "frozen/QueueSections.tsx/queue-batch-accept": { fresh: true, steps: batch },
  "frozen/QueueSections.tsx/queue-batch-reason": { steps: batch, text: "unclear" },
  "frozen/QueueSections.tsx/queue-batch-reject": {
    fresh: true,
    steps: [...batch, change("queue-batch-reason", "unclear")],
  },
};

const CTRL_S = "ctrl+s";

/** How a screen is come to: the flags engram tui starts with, then what is typed and pressed. */
export interface Way {
  /** `--screen`'s value: a command's name, or a screen with none; Home when absent. */
  screen?: string;
  /** The keys by the key table's names, `type <text>`, `focus <id>` or `size <w>x<h>`. */
  before?: readonly string[];
  /** What the press's right answer shows that is marked as a failure (Answer.fails). */
  fails?: string;
}
export interface ViewSpec extends Way {
  inputs: readonly Input[];
  /** What to focus so that a letter acts and is not typed, when the screen opens in a text field. */
  outside?: string;
  /** Its list, focused before a key that moves in one, which starts at the end the key moves from; "" when it has the focus always. */
  list?: string;
  /** One of its choices, focused before a key that chooses. */
  choice?: string;
  note?: string;
}

/** The line that starts the terminal interface on a screen; the first run is one with no workspace. */
export const tuiOn = (screen?: string): readonly string[] => [
  ...["tui", "--no-saved", ...(screen === undefined ? [] : ["--screen", screen])],
  ...(screen === "first-run" ? [] : workspaceFlags("main")),
];
/** A whole command line typed into the palette, which opens its screen with it filled in. */
const line = (text: string) => [";", `type ${text}`, "enter"];

/**
 * The key table's screens and overlays (packages/cli/src/tui/keys.ts), and how
 * each is reached. A screen that runs its command shows the answer: the
 * command's own time is its entry's; here is the drawing of it.
 */
export const VIEWS: Readonly<Record<string, ViewSpec>> = {
  home: { inputs: ["commands"], list: "" },
  "first-run": { inputs: [], screen: "first-run" },
  loop: {
    inputs: [],
    screen: "first-run",
    // The log's default place, whose items they are, the store's folder; then its first step run.
    before: ["enter", "type dana", "enter", "type $mem", "enter", "enter", "enter"],
    list: "",
    note: "the first loop, which follows a first run",
  },
  workspace: { inputs: [], screen: "workspace", outside: "policy", choice: "connection" },
  form: { screen: "check", inputs: [], outside: "class", choice: "class" },
  result: {
    before: [...line("policy diff --candidate strict"), CTRL_S],
    inputs: ["results"],
    list: "",
  },
  read: { screen: "read", before: [CTRL_S, "y"], inputs: ["results", "scopes"], list: "lanes" },
  explain: { before: [...line("explain $read"), "enter"], inputs: ["results"], list: "rows" },
  item: {
    before: [...line("read --item $versioned"), "y"],
    inputs: ["versions", "events", "results"],
    list: "events",
  },
  write: { screen: "write", inputs: ["text"], outside: "class", choice: "class" },
  promote: { screen: "promote", inputs: [], outside: "review", choice: "review" },
  grants: { before: line("grants $shared"), inputs: ["grants"], outside: "class", choice: "class" },
  events: {
    screen: "events",
    inputs: ["events", "results"],
    list: "events",
    choice: "filter:scope",
  },
  policy: { screen: "policy", inputs: ["rules"], list: "tree" },
  who: { before: line("who-can-read $shared"), inputs: ["grants", "rules"] },
  supersede: { before: line("supersede $new"), inputs: ["versions"], choice: "proposals" },
  "why-not": { before: line("explain --absent $item figures"), inputs: [] },
  review: { screen: "review list", inputs: ["requests"], list: "requests" },
  // Home offers none of the twin's, so --screen does not either: their lines are typed.
  profile: { before: [...line("twin profile"), "enter", "y"], inputs: ["facts"], list: "lines" },
  interview: {
    before: [...line("twin interview"), "enter", "y"],
    inputs: ["facts"],
    outside: "save",
  },
  consent: { before: line("consent list"), inputs: ["marks"], list: "declared" },
  withhold: { before: line("withhold list"), inputs: ["marks"] },
  "twin-ask": {
    before: [...line("twin ask person:sam stand-up"), "enter", "y"],
    inputs: ["results"],
    outside: "button:ask",
  },
  "twin-answer": {
    before: [...line("twin answer"), "focus button:asks", "enter", "down"],
    inputs: ["requests"],
    outside: "button:asks",
  },
  voice: { before: line("twin voice"), inputs: ["text"] },
  surface: {
    screen: "lint",
    before: ["type person:dana", CTRL_S, "y"],
    inputs: ["findings", "results"],
    outside: "button:run",
    choice: "fold:more",
    // A lint that finds something ends with 1.
    fails: "exit 1",
  },
  "too-small": {
    inputs: [],
    before: ["size 70x20"],
    note: "any screen under 80 columns or 24 rows",
  },
  help: { before: ["?"], inputs: ["commands"] },
  palette: { before: [";"], inputs: ["commands"] },
  confirm: { screen: "retain", before: [CTRL_S], inputs: [] },
};

/** A grant filled in on an item that has none like it: with an expiry, since the policy takes no other. */
const GRANTED = [
  ...line("grants $item"),
  ...["focus to", "type person:sam", "focus expires", "type $later"],
];
/** Whether a key's screen is one whose command runs with a store alone: with none, the y that would answer its question is typed into its field. */
export const needsStore = (run: { argv: readonly string[]; before: readonly string[] }) =>
  / --screen read( |$)/.test(run.argv.join(" ")) ||
  run.before.some((what) => /^type (read --item|twin interview)( |$)/.test(what));
/** A server's fields: a key file, or it starts on nothing, and any free port. */
const SERVES = ["focus keys", "type $keys", "focus port", "type 0"];
/** A write, a promotion and a grant that ran and were answered. */
const RAN = {
  write: [...line("write --content hi"), CTRL_S, "y"],
  promote: [...line("promote $item --to org"), CTRL_S, "y"],
  grants: [...GRANTED, "focus apply", "enter", CTRL_S, "y"],
};

/** Where a key or a button needs more done first than its screen does, by `<screen>/<action>` or `<file>/<id>`. */
export const WAYS: Readonly<Record<string, Way>> = {
  "home/back": { screen: "policy", before: ["escape"] },
  "home/group-1": { before: ["end"] },
  // A window in which the help does not fit.
  "help/down": { screen: "review list", before: ["size 80x24", "?"] },
  "help/up": { screen: "review list", before: ["size 80x24", "?", "down"] },
  "interview/up": {
    before: [...line("twin interview"), "enter", "y", "focus skip", "enter", "focus answer"],
  },
  "interview.ts/back": {
    before: [...line("twin interview"), "enter", "y", "focus skip", "enter"],
  },
  "profile/accept": { before: [...line("twin profile"), "enter", "y", "focus person"] },
  "twin-ask/accept": {
    before: [...line("twin ask person:sam stand-up"), "enter", "y", "focus pos:person"],
  },
  "twin-answer.ts/button:answer": {
    before: [
      ...line("twin answer"),
      ...["focus button:asks", "enter", "focus asks", "enter"],
      ...["focus pos:question", `type ${ROTATES}`],
    ],
  },
  "who.ts/head": { before: line("supersede $old") },
  "palette/up": { before: [";", "down"] },
  "first-run/prev": { screen: "first-run", before: ["tab"] },
  "form/prev": { screen: "check", before: ["tab"] },
  "form/submit": { screen: "check", before: ["focus content", "type The freeze is on Friday."] },
  "form/field-up": { screen: "check", before: ["down"] },
  "write/up": { screen: "write", before: ["down"] },
  "promote/up": { screen: "promote", before: ["down"] },
  "grants/up": { before: [...line("grants $shared"), "down"] },
  "grants/undo": { before: RAN.grants },
  // An answer to show plain or as JSON.
  ...Object.fromEntries(
    Object.entries(RAN).flatMap(([screen, before]): [string, Way][] => [
      [`${screen}/plain`, { before }],
      [`${screen}/json`, { before }],
    ]),
  ),
  "write/submit": { before: line("write --content hi") },
  "write.ts/submit": { before: line("write --content hi") },
  "promote/submit": { before: line("promote $item --to org") },
  "grants/submit": { before: GRANTED },
  "grants.ts/apply": { before: GRANTED },
  // The log's last read, and its last write of an item, by what each one's reason says.
  "events/explain": {
    screen: "events",
    before: ["focus find", "type returned", "focus events"],
  },
  "events/item": {
    screen: "events",
    before: ["focus find", "type semantic item", "focus events"],
  },
  "result/act-plan": { before: [...line("review approve --batch $batch"), CTRL_S] },
  "data.ts/button:run": { before: line("export --out '$out/of-a-key.json'") },
  ...Object.fromEntries(
    ["surface/revoke", "data.ts/button:revoke"].map((name): [string, Way] => [
      name,
      {
        screen: "key list",
        before: [
          ...["focus keys", "type $keys", "focus button:run", "enter", "focus key:$keyId"],
          ...(name === "surface/revoke" ? [] : ["enter"]),
        ],
      },
    ]),
  ),
  // Out of the fields they open in, where a letter is typed.
  "surface/new-key": { screen: "key list", before: ["focus button:run"] },
  // Rows that do not differ are left out once it has run, in a window too narrow for all.
  "surface/all": {
    before: [
      ...line("simulate --workload '$workload' --candidate strict"),
      ...[CTRL_S, "focus button:run", "size 90x36"],
    ],
  },
  "surface/try": { screen: "mcp", before: ["focus button:try"] },
  ...Object.fromEntries(
    ["interview/submit", "interview/toggle", "interview.ts/save"].map((name): [string, Way] => [
      name,
      {
        before: [
          ...[...line("twin interview"), "enter", "y", "focus answer", "type lead"],
          ...(name === "interview/toggle" ? ["focus save"] : []),
        ],
      },
    ]),
  ),
  // Of the first line, once it is withheld.
  "profile/twin-release": {
    before: [...line("twin profile"), "enter", "y", "focus lines", "w", "y"],
  },
  // The guess is the second line of the world's own.
  "profile/twin-confirm": {
    before: [...line("twin profile"), "enter", "y", "focus lines", "down"],
  },
  "serve.ts/button:start": { screen: "serve", before: SERVES },
  ...Object.fromEntries(
    ["stop", "open"].map((key): [string, Way] => [
      `surface/${key}`,
      { screen: "serve", before: [...SERVES, "focus button:start", "enter"] },
    ]),
  ),
  "who.ts/apply": { before: [...line("supersede $new"), "focus proposals", "space"] },
  "supersede/submit": { before: [...line("supersede $new"), "focus proposals", "space"] },
  "policy/accept": { screen: "policy", before: ["down", "down"] },
  "who/accept": { before: [...line("who-can-read $shared"), "focus button:twin-profile"] },
  "why-not/accept": { before: [...line("explain --absent $item figures"), "focus pos:query"] },
  "supersede/accept": {
    before: [...line("supersede $new"), "focus proposals", "space", "focus apply"],
  },
  "review/submit": { screen: "review list", before: ["focus refusal", "type unclear"] },
  "review/reject": {
    screen: "review list",
    before: ["focus refusal", "type unclear", "focus requests"],
  },
  "review.ts/reject": { screen: "review list", before: ["focus refusal", "type unclear"] },
  "grants.ts/send": { before: [...GRANTED, "focus apply", "enter"] },
  // The world's question and its held answer are the queue's fifth and fourth.
  "review.ts/answer": {
    screen: "review list",
    before: [
      ...["focus requests", "down", "down", "down", "down"],
      ...["focus refusal", "type The platform team."],
    ],
  },
  "review.ts/release": {
    screen: "review list",
    before: ["focus requests", "down", "down", "down"],
  },
  "review.ts/edit": {
    screen: "review list",
    before: [
      ...["focus requests", "down", "down", "down"],
      ...["focus refusal", "type On Friday [$decision]"],
    ],
  },
  "consent.ts/declare": { before: [...line("consent list"), "focus topic", "type holiday"] },
  "consent/declare": {
    before: [...line("consent list"), "focus topic", "type holiday", "focus declared"],
  },
  "withhold.ts/withhold": { before: [...line("withhold list"), "focus facet", "type expertise"] },
  "withhold/withhold": {
    before: [...line("withhold list"), "focus facet", "type expertise", "focus held"],
  },
  ...Object.fromEntries(
    ["voice.ts/label", "voice/voice-label"].map((name): [string, Way] => [
      name,
      {
        before: [
          ...line("twin voice"),
          ...["focus draft", "type Hi Sam, Thursday.", "focus model", "type scripted/model"],
          ...(name === "voice.ts/label" ? [] : ["focus lock"]),
        ],
      },
    ]),
  ),
  "surface/accept": {
    screen: "lint",
    before: ["type person:dana", "focus button:run"],
    fails: "exit 1",
  },
  // A window its findings do not fit.
  ...Object.fromEntries(
    ["page-down", "page-up"].map((key): [string, Way] => [
      `surface/${key}`,
      {
        fails: "exit 1",
        screen: "lint",
        before: [
          ...["size 80x24", "type person:dana", CTRL_S, "y", "focus button:run"],
          ...(key === "page-up" ? ["pageDown"] : []),
        ],
      },
    ]),
  ),
  // Its button is there once the preview, asked for at once, says the gate denies it.
  ...Object.fromEntries(
    ["change-class", "change-scope", "open-policy"].map((b): [string, Way] => [
      `write.ts/${b}`,
      { before: [...line("write --content hi --scope org"), "focus check", "enter"] },
    ]),
  ),
  ...Object.fromEntries(
    ["retry", "event", "new"].map((b): [string, Way] => [
      `write.ts/${b}`,
      { before: [...line("write --content hi --scope org"), CTRL_S, "y"] },
    ]),
  ),
  "write.ts/handoff": { before: [...line("promote $item --to org"), CTRL_S, "y"] },
  "write.ts/switch": {
    before: [
      ...line("promote $item --to org"),
      ...[CTRL_S, "y", "focus handoff", "enter"],
      ...["focus reviewer", "type person:lee"],
    ],
  },
  "workspace.ts/switch-back": {
    before: [
      ...line("promote $item --to org"),
      ...[CTRL_S, "y", "focus handoff", "enter"],
      ...["focus reviewer", "type person:lee", "focus switch", "enter", "y", "ctrl+o"],
    ],
  },
  "serve.ts/button:stop": {
    screen: "serve",
    before: [...SERVES, "focus button:start", "enter"],
  },
  ...Object.fromEntries(
    ["key", "start", "stop"].map((b): [string, Way] => [
      `setup.ts/button:${b}`,
      {
        screen: "mcp",
        before: [
          ...["focus choice:transport", "right"],
          // Over HTTP it starts with a key file, or not at all.
          ...(b === "key" ? [] : ["focus keys", "type $keys", "focus http", "type 0"]),
          ...(b === "stop" ? ["focus button:start", "enter"] : []),
        ],
      },
    ]),
  ),
};

/** The keys that change nothing where the key table lists them, by why that is right: each screen's actions. */
const NOTHINGS: readonly (readonly [why: string, on: Readonly<Record<string, string>>])[] = [
  [
    "the key table gives it to every screen of its kind, and on this one it moves nothing: what it shows fits, or its list moves a line at a time",
    {
      supersede: "up down page-up page-down first last",
      withhold: "up down page-up page-down first last",
      "twin-ask": "up down page-up page-down first last",
      voice: "up page-up page-down first last",
      who: "down page-up page-down first last",
      "why-not": "down page-up page-down first last",
      explain: "page-up page-down first last",
      item: "page-up page-down first last",
      write: "page-up page-down first last",
      promote: "page-up page-down first last",
      grants: "page-up page-down first last",
      review: "page-up page-down",
      interview: "page-up page-down first last",
      consent: "page-up page-down",
      "twin-answer": "up down page-up page-down first last",
    },
  ],
  [
    "the key table gives it to every screen of its kind, and this one has nothing to choose with it",
    {
      surface: "choose-prev choose-next",
      read: "toggle choose-prev choose-next",
      explain: "toggle choose-prev choose-next",
      item: "toggle choose-prev choose-next",
      policy: "toggle choose-prev choose-next",
      who: "toggle choose-prev choose-next",
      "why-not": "toggle choose-prev choose-next",
      review: "toggle choose-prev choose-next",
      profile: "toggle choose-prev choose-next",
      consent: "toggle choose-prev choose-next",
      withhold: "toggle choose-prev choose-next",
      supersede: "choose-prev choose-next",
      interview: "choose-prev choose-next",
      "twin-ask": "choose-prev choose-next",
      "twin-answer": "choose-prev choose-next",
      voice: "choose-prev choose-next",
    },
  ],
  [
    "the key table gives it to every screen of its kind, and this one's acts have letters and buttons of their own",
    {
      item: "accept submit",
      explain: "submit",
      consent: "submit",
      withhold: "submit",
      voice: "submit",
    },
  ],
  [
    "it asks again of a log that has not changed, and draws the same answer: it is timed until that is drawn",
    {
      result: "rerun",
      explain: "rerun",
      events: "rerun",
      policy: "rerun",
      item: "rerun",
      supersede: "rerun",
      review: "rerun",
      consent: "rerun",
      withhold: "rerun",
      "twin-answer": "rerun",
      voice: "rerun",
    },
  ],
  ["there is no screen behind this one", { home: "back", "first-run": "back" }],
  ["it is the screen the key opens", { workspace: "workspace" }],
  ["the result is shown plain already", { result: "plain" }],
  ["the twin has one guess, so the next is the same", { profile: "next-guess" }],
];

/** Those keys, each with why, by `<screen>/<action>`; a redraw changes nothing on any screen. */
export const NOTHING: Readonly<Record<string, string>> = Object.fromEntries(
  NOTHINGS.flatMap(([why, on]) =>
    Object.entries(on).flatMap(([screen, actions]) =>
      actions.split(" ").map((action) => [`${screen}/${action}`, why] as const),
    ),
  ),
);

/** The screens the mouse's wheel moves something on (WHEELED of packages/cli/src/tui/app.ts). */
export const WHEELED: readonly string[] = ["home", "result", "loop", "surface", ...RICH];

/** A screen with a text field, and the field typed in. */
export const TYPED: Readonly<Record<string, string>> = {
  workspace: "db",
  form: "content",
  read: "pos:query",
  explain: "pos:readId",
  write: "content",
  promote: "to",
  grants: "to",
  events: "find",
  policy: "find",
  who: "scope",
  supersede: "pos:itemId",
  "why-not": "pos:query",
  review: "refusal",
  profile: "person",
  interview: "answer",
  consent: "topic",
  withhold: "item",
  "twin-ask": "pos:question",
  "twin-answer": "pos:question",
  voice: "draft",
  surface: "scope",
};

/** The mouse as a terminal sends it, its row and column from 1. */
export const mouse = (button: number, row: number, up = false) =>
  `\x1b[<${button};10;${row}${up ? "m" : "M"}`;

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
  "profile.ts": "view profile",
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
  "twin-answer.ts": "view twin-answer",
  "twin-ask.ts": "view twin-ask",
  "who.ts": {
    "button:twin-profile": "view who",
    apply: "view supersede",
    head: "view supersede",
  },
  "consent.ts": "view consent",
  "grants.ts": "view grants",
  "interview.ts": "view interview",
  "review.ts": "review list",
  "rich.ts": "write",
  "voice.ts": "view voice",
  "withhold.ts": "view withhold",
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

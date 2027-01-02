// What the inventory says of the hooks, of each long-running process's start
// and stop, of the work that runs beside a call, and of the Makefile.
import type { Frozen, Json, Spec } from "../entry.ts";
import { type ServerName, serverOn, sessionOn, workspaceFlags } from "./servers.ts";

/** A call of a tool, as a harness gives it to its PreToolUse hook. */
const call = (tool_name: string, tool_input: Json, more: Record<string, Json> = {}): Json => ({
  hook_event_name: "PreToolUse",
  session_id: "s1",
  cwd: "$dir",
  tool_name,
  tool_input,
  ...more,
});
/** The hook of a harness on one call; `log` when the call is blocked, so recorded. */
const on = (harness: string, stdin: Json, log = false): Spec["run"] => ({
  by: "process",
  argv: ["hook", harness, "--root", "$mem", ...(log ? ["--db", "$db"] : [])],
  stdin,
});
const claude = (tool: string, input: Json, log = false) =>
  on("claude-code", call(tool, input), log);
/** Codex names its turn and its model beside the call. */
const codex = (tool: string, input: Json, log = false) =>
  on(
    "codex",
    call(tool, input, {
      turn_id: "turn-1",
      model: "scripted",
      transcript_path: null,
      permission_mode: "default",
    }),
    log,
  );
const recorded = {
  inputs: ["text", "events"] as const,
  note: "a third process records it in the log",
};
/** A command line about as long as an agent writes: a script passed inline. */
const LONG = `python - <<'EOF'\n${"print('row', 1, 2, 3)\n".repeat(200)}EOF`;
/** A file of a few hundred lines, as an agent writes one whole. */
const FILE = "export const row = [1, 2, 3];\n".repeat(400);
const patch = (path: string) =>
  `*** Begin Patch\n*** Add File: ${path}\n+one line\n+another line\n*** End Patch\n`;

/**
 * The two hooks as a harness runs them: a process that watches, and lets a
 * call it can prove harmless go on itself (packages/cli/src/hook-short.ts),
 * and one that decides the rest (hook-guard.ts), with each kind of call that takes
 * another path; and the hook's own processes, by the words its handler takes.
 */
export const HOOKS: Readonly<Record<string, Spec>> = {
  "claude-code": {
    class: "hook",
    inputs: ["text"],
    run: claude("Bash", { command: "ls" }),
    note: "a harmless command, the common case: one process (card GV59c); a blocked one starts a second",
    variants: {
      long: { run: claude("Bash", { command: LONG }) },
      powershell: { run: claude("PowerShell", { command: "Get-ChildItem | Select-Object Name" }) },
      read: { run: claude("Read", { file_path: "$dir/draft.txt" }) },
      edit: {
        run: claude("Edit", { file_path: "$dir/draft.txt", old_string: "Hi", new_string: "Hello" }),
      },
      write: { run: claude("Write", { file_path: "$dir/new.ts", content: FILE }) },
      "own-tool": { run: claude("mcp__engram__memory_read", { query: "freeze" }) },
      blocked: { ...recorded, run: claude("Bash", { command: "cat $mem/note_0.md" }, true) },
      "blocked-write": {
        ...recorded,
        run: claude("Write", { file_path: "$mem/note_9.md", content: "a note" }, true),
      },
    },
  },
  codex: {
    class: "hook",
    inputs: ["text"],
    run: codex("Bash", { command: "ls" }),
    variants: {
      powershell: { run: codex("Bash", { command: "Get-ChildItem | Select-Object Name" }) },
      patch: { run: codex("apply_patch", { command: patch("new.ts") }) },
      blocked: { ...recorded, run: codex("Bash", { command: "cat $mem/note_0.md" }, true) },
      "blocked-patch": {
        ...recorded,
        run: codex("apply_patch", { command: patch("$mem/note_9.md") }, true),
      },
    },
  },
  decide: {
    class: "hook",
    inputs: ["text"],
    note: "the second of the two processes, by itself",
    run: {
      by: "process",
      argv: ["hook", "decide", "claude-code", "--root", "$mem"],
      stdin: call("Bash", { command: "ls" }),
    },
    variants: {
      blocked: {
        ...recorded,
        note: "it records the block itself, in the place of a third process; the hook waits 5 s for it at most",
        run: {
          by: "process",
          argv: ["hook", "decide", "claude-code", "--root", "$mem", "--db", "$db"],
          stdin: call("Bash", { command: "cat $mem/note_0.md" }),
        },
      },
    },
  },
  late: {
    class: "hook",
    inputs: ["events"],
    note: "records a call refused unread, once its time was up; nothing waits for it",
    run: {
      by: "process",
      argv: ["hook", "late", "claude-code", "--db", "$db"],
      stdin: call("Bash", { command: "ls" }),
    },
  },
};

/** Where each lifecycle's line comes from: a server of ./servers.ts, or a session. */
const of = (name: ServerName) => serverOn(name, "main").argv;
const STDIO = sessionOn("agent", [], "main");
const TUI = ["tui", "--no-saved", ...workspaceFlags("main")];
const start = (
  argv: readonly string[],
  probe: string,
  inputs: Spec["inputs"] = ["events", "records", "items"],
  more: Partial<Spec> = {},
): Spec => ({
  class: "start",
  inputs,
  run: { by: "lifecycle", argv, phase: "start", probe },
  answer: { judged: `the answer of ${probe} is right` },
  ...more,
});
/** Every process that is told to stop ends by itself, and as one that did what it was asked. */
const ENDS = { judged: "it exits 0" };
const stop = (
  argv: readonly string[],
  probe = "an interrupt, to the process's end",
  flight?: { entry: string; requests: number },
): Spec => ({
  class: "start",
  inputs: ["records"],
  answer:
    flight === undefined
      ? ENDS
      : {
          judged:
            "it exits 0, and each request in flight is answered rightly or refused as a stopping server does",
        },
  run: {
    by: "lifecycle",
    argv,
    phase: "stop",
    probe,
    ...(flight === undefined ? {} : { flight }),
  },
});
const GUARD = "http/POST /guard";
const terminal = (argv: readonly string[], phase: "start" | "stop", probe: string): Spec => ({
  class: "tui-first",
  inputs: phase === "start" ? ["commands", "events", "records"] : [],
  answer: phase === "start" ? { judged: `${probe}, whole` } : ENDS,
  run: { by: "lifecycle", argv, phase, probe },
});

/**
 * Each command that runs until it is stopped (the registry's `writes` says
 * process), from its launch to the first right answer of the entry its probe
 * names, and from the signal to its end. Card GV59's table gives a start half
 * a second; a stop is held to the same.
 */
export const PROCESSES: Readonly<Record<string, Readonly<Record<string, Spec>>>> = {
  serve: {
    start: start(of("waiver"), GUARD),
    "start-with-keys": start(of("keys"), `${GUARD}#key-first`, [
      ...["events", "records", "items", "keys"],
    ] as Spec["inputs"]),
    stop: stop(of("waiver")),
    "stop-busy": stop(of("waiver"), undefined, { entry: GUARD, requests: 8 }),
  },
  gateway: {
    start: start(of("gateway"), "http/gateway post CHAT_PATH#whole"),
    stop: stop(of("gateway")),
    "stop-busy": stop(of("gateway"), undefined, {
      entry: "http/gateway post CHAT_PATH",
      requests: 8,
    }),
  },
  mcp: {
    start: start(STDIO, "mcp/agent/memory_guard", ["events", "records", "items", "tools"], {
      note: "over stdio, as a harness launches it",
    }),
    "start-c7": start(sessionOn("c7", [], "main"), "mcp/c7/memory_read"),
    "start-http": start(of("mcp"), "mcp/http/memory_guard", [
      ...["events", "records", "items", "tools"],
    ] as Spec["inputs"]),
    stop: stop(STDIO, "its standard input closed, to the process's end"),
    "stop-busy": stop(STDIO, "its standard input closed, to the process's end", {
      entry: "mcp/agent/memory_guard",
      requests: 8,
    }),
  },
  tui: {
    start: terminal(TUI, "start", "Home drawn"),
    "start-line": terminal([...TUI, "--line"], "start", "the first prompt of line mode"),
    "start-first-run": terminal(
      ["tui", "--no-saved", "--screen", "first-run"],
      "start",
      "the first run screen drawn",
    ),
    stop: terminal(TUI, "stop", "q, to the session's summary and the process's end"),
  },
};

/** A piece of work beside the calls: where it is, and the timer that starts it, when one does. */
export interface TaskSpec extends Spec {
  /** The file and a name in it, checked against the source. */
  at: { source: string; name: string };
  /** What runs it again and again, as ./scan.ts names each (`repeats`). */
  timers?: readonly string[];
}

const task = (
  source: string,
  name: string,
  inputs: Spec["inputs"],
  cls: Spec["class"],
  args: Json,
  more: Partial<TaskSpec> = {},
): TaskSpec => ({
  class: cls,
  inputs,
  at: { source, name },
  run: { by: "call", module: source, call: name, args },
  ...more,
});
const WORKSPACE = "packages/server/src/workspace.ts";
const none = (why: string, standsIn: string | null): Spec["run"] => ({ by: "none", why, standsIn });

export const TASKS: Readonly<Record<string, TaskSpec>> = {
  "sync before a read": task(
    "packages/core/src/plane/before-read.ts",
    "syncBeforeRead",
    ["records", "items", "events"],
    "served",
    "an unchanged store folder, as the owner reads",
    {
      note: "what POST /read adds to Plane.read: the reader waits for it",
      variants: {
        changed: {
          fresh: true,
          run: {
            by: "call",
            module: "packages/core/src/plane/before-read.ts",
            call: "syncBeforeRead",
            args: "one file of the folder edited since the last",
          },
        },
      },
    },
  ),
  "background adoption": task(
    WORKSPACE,
    "backgroundAdoption",
    ["records", "items", "events"],
    "whole",
    "one pass over an unchanged folder",
    {
      timers: ["server/src/workspace.ts REAL_CLOCK", "server/src/workspace.ts backgroundAdoption"],
      note: "every 60 s in a server with a store; no call waits for it, but its lock and its processor time are the guards'",
      variants: {
        first: {
          fresh: true,
          run: {
            by: "call",
            module: WORKSPACE,
            call: "backgroundAdoption",
            args: "the first pass over a folder the log has never seen",
          },
        },
      },
    },
  ),
  "retention sweep": task(
    "packages/core/src/plane/retention.ts",
    "retain",
    ["items", "events", "rules"],
    "served",
    "one scope with nothing due",
    { note: "before a read, in each adoption pass and before each prompt of a pi session" },
  ),
  "guard batch flush": task(
    "packages/core/src/plane/batch.ts",
    "checkBatch",
    ["events"],
    "guard",
    "guards that arrive together, one commit",
    { run: none("it is a guard's own commit under --guard-batch", "http/POST /guard#batch") },
  ),
  "decision export": task(
    "packages/server/src/export.ts",
    "startExport",
    ["events", "bytes"],
    "served",
    "the spans of one guard's event, to a JSON lines file",
    { note: "after the answer, so it takes the serving thread's time and no asker's" },
  ),
  "membership watch": task(
    "packages/server/src/governance.ts",
    "watchMemberships",
    ["keys", "events"],
    "served",
    "one look at an unchanged key file",
    {
      timers: ["server/src/governance.ts REAL_EVERY", "server/src/governance.ts watchMemberships"],
    },
  ),
  "writer lease look": task(WORKSPACE, "LEASE_CHECK_MS", [], "served", "one look at the lease", {
    timers: ["server/src/workspace.ts watch"],
    note: "on Postgres alone, every 10 s",
    run: none(
      "it is a timer inside an opened Postgres workspace and nothing calls it from outside",
      null,
    ),
  }),
  "refusal report": task(
    "packages/cli/src/serve.ts",
    "refusalReport",
    [],
    "served",
    "a minute with no refusal",
    {
      timers: ["cli/src/serve.ts everyMinute"],
      run: none(
        "it prints a count this process already holds, and nothing when there is none",
        null,
      ),
    },
  ),
  "text index built at open": task(
    "packages/core/src/index.ts",
    "catchUpTextIndex",
    ["items"],
    "whole",
    "a log whose index lacks its last items",
    { fresh: true, note: "once, by the first surface that opens a log an older Engram wrote to" },
  ),
  "approval tables filled at open": task(
    "packages/core/src/index.ts",
    "fillApprovals",
    ["events"],
    "served",
    "a command's part of them, on a log from before them",
    {
      fresh: true,
      note: "each command's open, until they are whole; the queue is read from the events until then",
      variants: {
        whole: {
          class: "whole",
          run: {
            by: "call",
            module: "packages/core/src/index.ts",
            call: "fillApprovals",
            args: "all of them at once, which nothing does",
          },
        },
      },
    },
  ),
  "approval tables filled beside a server": task(
    WORKSPACE,
    "fillBeside",
    ["events"],
    "served",
    "one page of a hundred events",
    {
      timers: ["server/src/workspace.ts fillBeside"],
      fresh: true,
      note: "every 40 ms from the first open of a log from before them until they are whole, on the serving thread and under the log's lock",
      run: {
        by: "call",
        module: "packages/core/src/index.ts",
        call: "fillApprovals",
        args: "one page of a hundred events",
      },
    },
  ),
  "timeline's tables, filled at open": task(
    "packages/core/src/plane/timeline-fill.ts",
    "fillOnOpen",
    ["events"],
    "served",
    "a log written before them: what one command gives the fill",
    {
      fresh: true,
      note: "about 200 ms of a long log at each open until they are filled, a short one whole; a log whose tables are filled is one statement",
    },
  ),
  "timeline's tables, filled behind the answers": task(
    "packages/core/src/plane/timeline-fill.ts",
    "startTimelineFill",
    ["events"],
    "served",
    "one step of the fill",
    {
      fresh: true,
      timers: ["core/src/plane/timeline-fill.ts step"],
      note: "in a process that keeps the log open, until the tables of an older log are filled, then a look a minute; no call waits for it, but its lock and its processor time are the guards'",
    },
  ),
  "migrations at open": task(
    "packages/core/src/db/migrate.ts",
    "migrate",
    ["events", "items"],
    "whole",
    "the world's log one version behind, its rows in it",
    {
      fresh: true,
      note: "every open asks which are missing; a current log has none. An older version of the log than the last is a harness's own to load",
      variants: {
        current: {
          class: "served",
          inputs: [],
          run: {
            by: "call",
            module: "packages/core/src/db/migrate.ts",
            call: "migrate",
            args: "a log that is current",
          },
        },
      },
    },
  ),
  "projection from its snapshot at open": task(
    "packages/core/src/events.ts",
    "openProjection",
    ["events", "items", "segments"],
    "whole",
    "a cut log whose projection is behind",
    {
      note: "every other open asks one row and goes on",
      run: none(
        "only a restore without its projection leaves a log so, and the rebuild is the command's",
        "cli/log rebuild",
      ),
    },
  ),
  "policy recorded at open": task(
    "packages/core/src/plane/governance.ts",
    "recordPolicyNow",
    ["events", "rules"],
    "served",
    "the policy the log already records",
  ),
  "workspace opened": task(
    WORKSPACE,
    "openWorkspace",
    ["events", "items", "scopes"],
    "start",
    "the world's log and store, opened as every surface opens them",
    {
      note: "every step of ./processes.ts OPENING in one: what each command, server and session pays before it answers",
      variants: {
        shred: {
          log: "shred",
          run: {
            by: "call",
            module: WORKSPACE,
            call: "openWorkspace",
            args: "a log under erasure.mode shred: its keys unwrapped with the operator key",
          },
        },
      },
    },
  ),
  "terminal log check": task(
    "packages/cli/src/tui/log-check.ts",
    "checkLogInChild",
    ["events"],
    "command",
    "the log of the workspace, by a child process",
    {
      note: "the terminal starts it for a Postgres log alone, after Home is drawn; it takes a process's start",
    },
  ),
  "terminal events follow": task(
    "packages/cli/src/tui/screens/events.ts",
    "FOLLOW_MS",
    ["events", "results"],
    "served",
    "one poll with nothing new",
    {
      timers: ["cli/src/tui/screens/events.ts onKey"],
      note: "every 2 s while the events screen follows",
      run: none(
        "each poll is `engram events --after` in the terminal's own process",
        "cli/events#after",
      ),
    },
  ),
  "terminal server check": task(
    "packages/cli/src/tui/screens/serve.ts",
    "Running",
    [],
    "served",
    "one look at the server it runs",
    {
      timers: ["cli/src/tui/screens/serve.ts start"],
      run: none("it asks the server its health", "http/GET /health"),
    },
  ),
  "terminal busy line": task(
    "packages/cli/src/tui/app.ts",
    "REAL_TIMERS",
    [],
    "tui-key",
    "one redraw of the busy line",
    {
      timers: ["cli/src/tui/app.ts REAL_TIMERS"],
      run: none("it redraws one line while a command runs", "tui/key home/redraw"),
    },
  ),
};

/**
 * What opening a workspace calls (./scan.ts reads it from the source), each
 * with the task its time is in; in brackets, why it is in none.
 */
export const OPENING: Readonly<Record<string, string>> = {
  openDb: "workspace opened",
  openLog: "workspace opened",
  attestingDb: "workspace opened",
  durabilityReport: "workspace opened",
  keepLogChain: "workspace opened",
  keepLogDigestKey: "workspace opened",
  holdsItems: "workspace opened",
  stampHandle: "workspace opened",
  outsideRequest: "workspace opened",
  policySha256: "workspace opened",
  randomUUID: "workspace opened",
  letGo: "(it is called when the log cannot be opened)",
  takeWriterLease: "workspace opened",
  leaseRow: "writer lease look",
  watch: "writer lease look",
  take: "writer lease look",
  holdsWrappedKeys: "workspace opened#shred",
  keyHint: "workspace opened#shred",
  liveOperatorKeys: "workspace opened#shred",
  loadOperatorKey: "workspace opened#shred",
  checkLiveOperatorKey: "workspace opened#shred",
  useSealing: "workspace opened#shred",
  openProjection: "projection from its snapshot at open",
  catchUpTextIndex: "text index built at open",
  approvalsReady: "workspace opened",
  onApprovalsBehind: "workspace opened",
  fillApprovals: "approval tables filled at open",
  fillBeside: "approval tables filled beside a server",
  fillOnOpen: "timeline's tables, filled at open",
  startTimelineFill: "timeline's tables, filled behind the answers",
  recordPolicyNow: "policy recorded at open",
};

/**
 * The Makefile's targets that need something named to run, or cannot be run
 * for a timing: why, and what stands in. Every other target is `make <name>`.
 */
export const MAKE_VARS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "test-one": { T: "packages/view/test/govern.test.ts" },
  bench: { BENCH: "gatemem" },
  run: { CONFIG: "research/configs/rn1-gatemem-probe.json" },
  engram: { ARGS: "--help" },
  "fault-workspace": { FAULT: "orphan.flag" },
  "clean-temp": { DRY: "1" },
  "dogfood-report": { ARGS: "--as person:dana --db $db" },
  "l3-variance": { FIXTURE: "1" },
  "h3-lint-delta": { FIXTURE: "1" },
  "nli-scores": { CONFIG: "research/configs/l3-lint-nli-fixture.json" },
  "results-register": { CHECK: "1" },
  "results-page": { CHECK: "1" },
  "claims-ledger": { CHECK: "1" },
  speed: { LIST: "1" },
};

const LIVE = "it reads a live run's rows, and no live run is made for a timing";
const NETWORK = "it needs the network, or weights not on this disk";
export const NEEDS_WEIGHTS =
  "it hashes an installed model's weights, and none may be fetched for a timing: with one installed, make local-model's file, it is the plain doctor and the hash of 2.5 GB";
const MEASURES = "it is itself a measurement: its time is what it was asked to run";
export const MAKE_CANNOT: Readonly<Record<string, { why: string; standsIn: string | null }>> = {
  "fetch-cassettes": { why: NETWORK, standsIn: null },
  fixtures: {
    why: "it refuses without a message and with one rewrites the committed fixtures, so it is never run in place; card GV59b may run it in a clone",
    standsIn: null,
  },
  interim: { why: "it calls a model over the network", standsIn: "make/run" },
  "h1-table": { why: LIVE, standsIn: "make/analysis-hash" },
  "h1-thesis-table": { why: LIVE, standsIn: "make/analysis-hash" },
  "h2-table": { why: LIVE, standsIn: "make/analysis-hash" },
  "h4-table": { why: LIVE, standsIn: "make/analysis-hash" },
  "residual-leaks": { why: LIVE, standsIn: "make/analysis-hash" },
  "instruction-arm": { why: LIVE, standsIn: "make/analysis-hash" },
  "f2-figure": { why: LIVE, standsIn: "make/analysis-hash" },
  "guard-baselines": { why: LIVE, standsIn: "make/analysis-hash" },
  "judge-check": { why: LIVE, standsIn: "make/analysis-hash" },
  "h1-figure": { why: LIVE, standsIn: "make/analysis-hash" },
  "analysis-freeze": {
    why: "it writes the freeze milestone, which is the lead's word",
    standsIn: "make/analysis-hash",
  },
  "local-model": { why: NETWORK, standsIn: null },
  "local-model-speed": { why: NETWORK, standsIn: null },
  "local-model-demo": { why: NETWORK, standsIn: null },
  "nli-determinism": { why: NETWORK, standsIn: null },
  "guard-surfaces": { why: MEASURES, standsIn: null },
  "guard-load": { why: MEASURES, standsIn: null },
  "gateway-ttft": { why: MEASURES, standsIn: null },
  ablations: { why: MEASURES, standsIn: null },
};

/** The targets that work on a frozen product alone. */
export const MAKE_FROZEN: Readonly<Record<string, Frozen>> = { "ui-frozen": "twin" };

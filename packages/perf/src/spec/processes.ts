// What the inventory says of the hooks, of each long-running process's start
// and stop, of the work that runs beside a call, and of the Makefile.
import type { Frozen, Json, Spec } from "../entry.ts";
import { QUESTION } from "./routes.ts";

/** A Claude Code call of a tool, as its PreToolUse hook is given it. */
const call = (tool_name: string, tool_input: Json): Json => ({
  hook_event_name: "PreToolUse",
  session_id: "s1",
  cwd: "$dir",
  tool_name,
  tool_input,
});
const hook = (harness: string, stdin: Json, more: Partial<Spec> = {}): Spec => ({
  class: "hook",
  inputs: ["text"],
  run: { by: "process", argv: ["hook", harness, "--root", "$mem"], stdin },
  ...more,
});
/** A command line about as long as an agent writes: a script passed inline. */
const LONG = `python - <<'EOF'\n${"print('row', 1, 2, 3)\n".repeat(200)}EOF`;

/**
 * The two hooks as a harness runs them: a process that watches and one that
 * decides (packages/cli/src/hook-guard.ts), with each kind of call that takes
 * another path; and the hook's own processes, by the words its handler takes.
 */
export const HOOKS: Readonly<Record<string, Spec>> = {
  "claude-code": hook("claude-code", call("Bash", { command: "ls" }), {
    note: "a harmless command, the common case: two processes",
    variants: {
      long: {
        run: {
          by: "process",
          argv: ["hook", "claude-code", "--root", "$mem"],
          stdin: call("Bash", { command: LONG }),
        },
      },
      file: {
        run: {
          by: "process",
          argv: ["hook", "claude-code", "--root", "$mem"],
          stdin: call("Read", { file_path: "$dir/draft.txt" }),
        },
      },
      "own-tool": {
        run: {
          by: "process",
          argv: ["hook", "claude-code", "--root", "$mem"],
          stdin: call("mcp__engram__memory_read", { query: "freeze" }),
        },
      },
      blocked: {
        inputs: ["text", "events"],
        note: "a third process records it in the log",
        run: {
          by: "process",
          argv: ["hook", "claude-code", "--root", "$mem", "--db", "$db"],
          stdin: call("Bash", { command: "cat $mem/note_0.md" }),
        },
      },
    },
  }),
  codex: hook("codex", call("Bash", { command: "ls" }), {
    variants: {
      blocked: {
        inputs: ["text", "events"],
        run: {
          by: "process",
          argv: ["hook", "codex", "--root", "$mem", "--db", "$db"],
          stdin: call("Bash", { command: "cat $mem/note_0.md" }),
        },
      },
    },
  }),
  decide: {
    class: "hook",
    inputs: ["text"],
    note: "the second of the two processes, by itself",
    run: {
      by: "process",
      argv: ["hook", "decide", "claude-code", "--root", "$mem"],
      stdin: call("Bash", { command: "ls" }),
    },
  },
  record: {
    class: "hook",
    inputs: ["events"],
    note: "the process that records a block; the hook waits 5 s for it at most",
    run: {
      by: "process",
      argv: ["hook", "record", "--db", "$db"],
      stdin: {
        found: { command: "cat $mem/note_0.md", store: "engram", route: "command" },
        actor: "$danaAgent",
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

const lifecycle = (
  argv: readonly string[],
  phase: "start" | "stop",
  probe: string,
): Spec["run"] => ({ by: "lifecycle", argv, phase, probe });
const PROBE = `POST /api/v1/guard as dana: ${QUESTION}`;
const WORLD_FLAGS = ["--db", "$db", "--policy", "$policy", "--root", "$mem", "--owner", "dana"];
const SERVE = ["serve", "--insecure-loopback", "--port", "0", ...WORLD_FLAGS];
const GATEWAY = [
  ...["gateway", "--insecure-loopback", "--port", "0", "--upstream", "http://127.0.0.1:9/v1"],
  ...WORLD_FLAGS,
];
const MCP = ["mcp", ...WORLD_FLAGS, "--member", "person:dana"];
const TUI = ["tui", "--no-saved", ...WORLD_FLAGS];
const TOOLS = "initialize, tools/list, then tools/call memory_guard";
const stop = "an interrupt, to the process's end";

/**
 * Each command that runs until it is stopped (the registry's `writes` says
 * process), from its launch to the first right answer, and from the signal to
 * its end. Card GV59's table gives a start half a second; a stop is held to
 * the same.
 */
export const PROCESSES: Readonly<Record<string, Readonly<Record<string, Spec>>>> = {
  serve: {
    start: {
      class: "start",
      inputs: ["events", "records", "items"],
      run: lifecycle(SERVE, "start", PROBE),
    },
    "start-with-keys": {
      class: "start",
      inputs: ["events", "records", "items", "keys"],
      run: lifecycle(
        ["serve", "--keys", "$keys", "--port", "0", ...WORLD_FLAGS],
        "start",
        `${PROBE}, with a key`,
      ),
    },
    stop: { class: "start", inputs: ["records"], run: lifecycle(SERVE, "stop", stop) },
  },
  gateway: {
    start: {
      class: "start",
      inputs: ["events", "records", "items"],
      run: lifecycle(GATEWAY, "start", "GET /health"),
    },
    stop: { class: "start", inputs: ["records"], run: lifecycle(GATEWAY, "stop", stop) },
  },
  mcp: {
    start: {
      class: "start",
      inputs: ["events", "records", "items", "tools"],
      run: lifecycle(MCP, "start", TOOLS),
      note: "over stdio, as a harness launches it",
    },
    "start-c7": {
      class: "start",
      inputs: ["events", "records", "items"],
      run: lifecycle(
        [...MCP, "--tools", "c7"],
        "start",
        "initialize, tools/list, then tools/call memory_read",
      ),
    },
    "start-http": {
      class: "start",
      inputs: ["events", "records", "items", "tools"],
      run: lifecycle([...MCP, "--http", "0", "--insecure-loopback"], "start", TOOLS),
    },
    stop: {
      class: "start",
      inputs: ["records"],
      run: lifecycle(MCP, "stop", "its standard input closed, to the process's end"),
    },
  },
  tui: {
    start: {
      class: "tui-first",
      inputs: ["commands", "events", "records"],
      run: lifecycle(TUI, "start", "Home drawn"),
    },
    "start-line": {
      class: "tui-first",
      inputs: ["commands"],
      run: lifecycle([...TUI, "--line"], "start", "the first prompt of line mode"),
    },
    "start-first-run": {
      class: "tui-first",
      inputs: [],
      run: lifecycle(
        ["tui", "--no-saved", "--screen", "first-run"],
        "start",
        "the first run screen drawn",
      ),
    },
    stop: {
      class: "tui-first",
      inputs: [],
      run: lifecycle(TUI, "stop", "q, to the session's summary and the process's end"),
    },
  },
};

/** A piece of work beside the calls: where it is, and the timer that starts it, when one does. */
export interface TaskSpec extends Spec {
  /** The file and a name in it, checked against the source. */
  at: { source: string; name: string };
  /** The `setInterval` that runs it, as ./scan.ts names it. */
  timer?: string;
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
      timer: "server/src/workspace.ts REAL_CLOCK",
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
    { run: none("it is a guard's own commit under --guard-batch", "http/POST /guard") },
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
    { timer: "server/src/governance.ts REAL_EVERY" },
  ),
  "writer lease look": task(WORKSPACE, "LEASE_CHECK_MS", [], "served", "one look at the lease", {
    timer: "server/src/workspace.ts watch",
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
      timer: "cli/src/serve.ts everyMinute",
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
  "migrations at open": task(
    "packages/core/src/db/migrate.ts",
    "migrate",
    ["events", "items"],
    "whole",
    "an empty log one version behind",
    {
      fresh: true,
      note: "every open asks which are missing; a current log has none. With rows in it an older log is the harness's own to load, before the last migration",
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
  "terminal events follow": task(
    "packages/cli/src/tui/screens/events.ts",
    "FOLLOW_MS",
    ["events", "results"],
    "served",
    "one poll with nothing new",
    {
      timer: "cli/src/tui/screens/events.ts onKey",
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
      timer: "cli/src/tui/screens/serve.ts start",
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
      timer: "cli/src/tui/app.ts REAL_TIMERS",
      run: none("it redraws one line while a command runs", "tui/key home/redraw"),
    },
  ),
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
const MEASURES = "it is itself a measurement: its time is what it was asked to run";
export const MAKE_CANNOT: Readonly<Record<string, { why: string; standsIn: string | null }>> = {
  "fetch-cassettes": { why: NETWORK, standsIn: null },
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

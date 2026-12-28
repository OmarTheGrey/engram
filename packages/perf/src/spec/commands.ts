// What the inventory says of each command of packages/cli/src/registry.ts.
// The workspace's flags (--db, --policy, --root, --owner, --member) are not
// written here: the inventory adds each one the command's own registry entry
// takes, so a command line here is what a person types after setting up.
import { MCP_HARNESSES } from "@engram/cli/mcp-install";
import type { Input } from "../budgets.ts";
import type { Json, Run, Spec, Variant } from "../entry.ts";
import { NEEDS_WEIGHTS } from "./processes.ts";
import { ANSWER, EDITED, QUESTION, ROTATES } from "./routes.ts";

/** Runs `engram <words>`; a command that is not one line of words gives its own object. */
const run = (words: string, more: { exit?: number; stdin?: Json } = {}): Run => ({
  by: "process",
  argv: words.split(" "),
  ...more,
});
/** `run` with arguments that hold spaces after the words. */
const say = (words: string, ...rest: string[]): Run => ({
  by: "process",
  argv: [...words.split(" "), ...rest],
});

/** A command on one item, one actor or one page, which this budget holds to half a second, whole. */
const one = (inputs: readonly Input[], r: Run, more: Partial<Spec> = {}): Spec => ({
  class: "command",
  inputs,
  run: r,
  ...more,
});
/** One of the twin's, which take no work (ADR 0072). */
const twin = (inputs: readonly Input[], r: Run, more: Partial<Spec> = {}): Spec =>
  one(inputs, r, more);
/** A command that must read or rewrite everything it is given. */
const whole = (inputs: readonly Input[], r: Run, more: Partial<Spec> = {}): Spec => ({
  class: "whole",
  inputs,
  run: r,
  ...more,
});
/** A command that runs until it is stopped: its start and stop are the process surface's. */
const process = (name: string): Spec => ({
  class: "start",
  inputs: [],
  run: {
    by: "none",
    why: "it runs until it is stopped, so the command is measured by its start and its stop",
    standsIn: `process/${name}#start`,
  },
});
const used = { fresh: true } as const;

const READ: readonly Input[] = ["items", "events", "grants", "scopes", "records", "results"];
const GUARD: readonly Input[] = [...READ.filter((i) => i !== "records"), "partitions", "text"];
const WRITE: readonly Input[] = ["items", "text", "rules", "marks"];
const ACT: readonly Input[] = ["items", "grants", "rules"];
const AS_SAM = ["--as", "person:sam", "--member", "person:sam", "--member", "team:x"];
const TO_SAM = "person:sam,mode=read,expires=$later";
const NOTE = ["write", "--content", "The build queue drains at noon on Sundays."];
const SERVED =
  "over a running server: the same path for every command that asks a route, so three stand for them";

export const COMMANDS: Readonly<Record<string, Spec>> = {
  read: one([...READ, "text"], run("read release freeze"), {
    note: "with the store folder, so the sweep and the adoption before the read are in it",
    variants: {
      everything: { run: run("read") },
      purpose: { run: run("read release freeze --purpose support") },
      server: { run: run("read release freeze --server $server"), note: SERVED },
      letta: {
        run: run("read Sundays --store letta --root $out/memfs"),
        before: [[...NOTE, "--store", "letta", "--root", "$out/memfs"]],
        note: "a MemFS repository: opening it starts git",
      },
      "mcp-memory": {
        run: run("read Sundays --store mcp-memory --root $out/memory.jsonl"),
        before: [[...NOTE, "--store", "mcp-memory", "--root", "$out/memory.jsonl"]],
      },
    },
  }),
  "read --item": one(["items", "grants", "records"], run("read --item $item")),
  guard: one(GUARD, say("guard", QUESTION), {
    variants: {
      store: {
        inputs: [...GUARD, "records"],
        run: say("guard", "release freeze", "--retrieval", "store"),
      },
      audience: {
        inputs: [...GUARD, "audience", "keys"],
        run: say("guard", ROTATES, "--audience", "person:sam", "--audience-keys", "$keys"),
      },
      otlp: {
        run: say("guard", QUESTION, "--otlp", "$upstream/traces"),
        note: "the decision sent to a collector on this machine: the command ends once it is",
      },
      candidates: {
        inputs: ["candidates", "grants", "scopes"],
        run: say("guard", QUESTION, "--candidate", "$item", "--candidate", "$shared"),
      },
      server: { run: say("guard", QUESTION, "--server", "$server"), note: SERVED },
      deadline: { run: say("guard", QUESTION, "--deadline-ms", "50", "--timings") },
      batch: { run: say("guard", QUESTION, "--guard-batch", "5") },
    },
  }),
  "guard stats": one([], run("guard stats --server $server"), {
    note: "asks a running server; in process there is no guard to count",
    variants: { slo: { run: run("guard stats --slo --server $server") } },
  }),
  write: one(
    WRITE,
    { by: "process", argv: NOTE },
    {
      variants: {
        server: { run: { by: "process", argv: [...NOTE, "--server", "$server"] }, note: SERVED },
        export: {
          run: { by: "process", argv: [...NOTE, "--export-jsonl", "$out/spans.jsonl"] },
          note: "the decision exported: the command ends once it is sent",
        },
        letta: {
          run: { by: "process", argv: [...NOTE, "--store", "letta", "--root", "$out/memfs"] },
          note: "each write is a git commit",
        },
        "mcp-memory": {
          run: {
            by: "process",
            argv: [...NOTE, "--store", "mcp-memory", "--root", "$out/memory.jsonl"],
          },
        },
        fact: {
          frozen: "twin",
          fresh: true,
          inputs: [...WRITE, "facts"],
          run: run("write --facet expertise --key caching --content invalidation"),
        },
      },
    },
  ),
  check: one(WRITE, say("check --content", "The build queue drains at noon on Sundays.")),
  promote: one(
    [...ACT, "events", "versions"],
    run("promote $candidate --to person:dana --review"),
    {
      ...used,
    },
  ),
  supersede: one(["items", "versions"], run("supersede $new"), {
    variants: { accept: { fresh: true, run: run("supersede $new --accept $old") } },
  }),
  grants: one(ACT, run(`grants $item --add person:sam,class=semantic,mode=read,expires=$later`), {
    ...used,
  }),
  "grants --facet": twin(
    ["items", "facts", "grants"],
    run(`grants --facet expertise --add ${TO_SAM}`),
    {
      variants: {
        confirm: {
          fresh: true,
          run: run(`grants --facet expertise --add ${TO_SAM} --confirm $facetPlan`),
        },
      },
    },
  ),
  "review list": one(["requests", "items", "events"], run("review list"), {
    variants: { batch: { frozen: "twin", run: run("review list --batch $batch") } },
  }),
  "review approve": one([...ACT, "requests"], run("review approve $queued --to team:x"), {
    ...used,
    variants: {
      batch: {
        frozen: "twin",
        run: run("review approve --batch $batch --confirm $batchPlan"),
      },
    },
  }),
  "review reject": one([...ACT, "requests"], run("review reject $queued --note unclear"), used),
  "review answer": twin(
    ["requests", "items"],
    say("review answer $ask --note", "The platform team."),
    {
      ...used,
    },
  ),
  explain: one(["events", "results"], run("explain $read")),
  "explain --absent": one(
    ["items", "events", "grants", "text"],
    say("explain --absent $item", "quarterly figures"),
    { variants: { guard: { run: say("explain --absent $item", "quarterly figures", "--guard") } } },
  ),
  events: one(["events", "results", "scopes"], run("events"), {
    variants: {
      attestations: { run: run("events --attestations") },
      after: { run: run("events --after 5") },
    },
  }),
  "consent list": twin(["marks"], run("consent list")),
  "consent declare": twin(["marks"], run("consent declare --topic holiday"), used),
  "consent withdraw": twin(["marks"], run("consent withdraw $optOut"), used),
  "consent seen": twin(["marks"], run("consent seen $agentOptOut"), used),
  "withhold list": twin(["marks"], run("withhold list")),
  "withhold set": twin(["marks", "items"], run("withhold set --facet tone --for 1d"), used),
  "withhold release": twin(["marks"], run("withhold release $withhold"), used),
  pause: twin(["marks"], run("pause --for 1d"), used),
  resume: twin(["marks"], run("resume"), {
    ...used,
    before: [["pause", "--for", "1d"]],
  }),
  "notices list": twin(["requests", "events"], run("notices list")),
  "notices seen": twin(["requests"], run("notices seen $notice"), used),
  retain: one(["items", "events", "rules"], run("retain --scope person:dana")),
  lint: whole(["items", "rules", "findings"], run("lint --scope person:dana", { exit: 1 }), {
    note: "exit 1: the world's scope has findings",
  }),
  simulate: whole(["steps", "rules"], run("simulate --workload $workload --candidate strict")),
  policy: one(["rules"], run("policy")),
  "policy test": one(["cases", "rules"], run("policy test $suite --policy medium")),
  "policy diff": one(
    ["rules"],
    run("policy diff --candidate strict --policy medium", { exit: 1 }),
    {
      note: "exit 1: strict allows something medium does not",
    },
  ),
  "policy history": one(["events"], run("policy history --audit-scope role:lead"), {
    note: "every change of policy, which a member of the audit scope alone is shown",
  }),
  export: whole(["items", "events", "bytes"], run("export --out $out/bundle.jsonl"), {
    ...used,
    variants: {
      portable: { run: run("export --portable --explain --out $out/portable.jsonl") },
      encrypted: {
        run: run("export --passphrase-file $passphrase --out $out/bundle.age"),
        note: "a passphrase is stretched with scrypt first",
      },
      recipient: { run: run("export --recipient $recipient --out $out/bundle.age") },
    },
  }),
  "export --subject": whole(
    ["items", "events", "bytes"],
    run("export --subject person:dana --out $out/subject.jsonl"),
    used,
  ),
  import: whole(["bytes", "items", "rules"], run("import $bundle"), {
    ...used,
    variants: { claude: { run: run("import --claude $claudeMemory") } },
  }),
  erase: whole(["items", "events", "bytes"], run("erase --person person:dana"), {
    ...used,
    log: "plain",
    variants: {
      reclaim: {
        run: run(
          "erase --person person:dana --receipt $out/receipt.json --key $signingKey --reclaim",
        ),
      },
    },
  }),
  "who-can-read": one(["grants", "rules"], run("who-can-read $item"), {
    variants: { scope: { run: run("who-can-read --scope team:x") } },
  }),
  scopes: one(["items", "grants", "scopes", "records"], run("scopes")),
  "twin profile": twin(["items", "facts", "events"], run("twin profile")),
  "twin confirm": twin(["items", "facts"], run("twin confirm $guess"), {
    ...used,
    variants: { check: { run: run("twin confirm $guess --check") } },
  }),
  "twin voice": twin(["items", "text"], run("twin voice write --file $voiceFile"), {
    ...used,
    variants: {
      show: { run: run("twin voice") },
      lock: { run: run("twin voice lock") },
      unlock: { run: run("twin voice unlock"), before: [["twin", "voice", "lock"]] },
      seen: { log: "shred", run: run("twin voice seen") },
      prompt: { run: say("twin voice prompt --intent", "say the numbers come on Thursday") },
      label: { run: run("twin voice label --draft $draft --to person:sam --model scripted/model") },
    },
  }),
  "twin ask": twin(["items", "facts", "grants", "text"], say("twin ask dana", ROTATES, ...AS_SAM)),
  "twin disclosures": one(["events", "grants", "items"], run("twin disclosures")),
  "twin answer": twin(["events", "items", "text"], say("twin answer $askRead", ROTATES), {
    variants: {
      waiting: { inputs: ["events", "requests"], run: run("twin answer") },
      reply: {
        fresh: true,
        run: say("twin answer $askRead", "--reply", ANSWER, "--model", "scripted/model"),
      },
    },
  }),
  "twin ask-person": twin(["requests"], say("twin ask-person sam", "Who runs the stand-up?"), used),
  "twin asks": twin(["requests", "events"], say("twin asks", ...AS_SAM)),
  "twin interview": twin(["facts"], run("twin interview --question skills --answer caching"), {
    ...used,
    variants: {
      list: { run: run("twin interview --list") },
      "dry-run": { run: run("twin interview --dry-run") },
      typed: {
        run: { by: "process", argv: ["twin", "interview"], stdin: "platform lead\n/quit\n" },
      },
    },
  }),
  "twin hold list": twin(["marks"], run("twin hold list")),
  "twin hold mark": twin(["marks"], run("twin hold mark --facet expertise"), used),
  "twin hold unmark": twin(["marks"], run("twin hold unmark $mark"), used),
  "twin held list": twin(["requests", "events"], run("twin held list")),
  "twin held release": twin(["requests"], run("twin held release $held"), used),
  "twin held edit": twin(["requests", "text"], say("twin held edit $held --answer", EDITED), used),
  "twin held decline": twin(["requests"], run("twin held decline $held --note later"), used),
  "twin delivered": twin(["events"], say("twin delivered", ...AS_SAM)),
  serve: process("serve"),
  gateway: process("gateway"),
  mcp: process("mcp"),
  tui: { ...process("tui"), class: "tui-first" },
  "mcp install": one(["files"], run("mcp install claude-code --as person:dana --project $dir"), {
    ...used,
    // Every harness has its own files; each is a path of its own.
    variants: Object.fromEntries(
      MCP_HARNESSES.filter((h) => h !== "claude-code").map((h): [string, Variant] => [
        h,
        { run: run(`mcp install ${h} --as person:dana --project $dir --print`) },
      ]),
    ),
  }),
  "hook claude-code": {
    class: "hook",
    inputs: ["text"],
    run: {
      by: "none",
      why: "a harness runs it once a tool call, with the call on standard input: the hook surface has each kind of call",
      standsIn: "hook/claude-code",
    },
  },
  "hook codex": {
    class: "hook",
    inputs: ["text"],
    run: {
      by: "none",
      why: "a harness runs it once a tool call, with the call on standard input: the hook surface has each kind of call",
      standsIn: "hook/codex",
    },
  },
  "hook install": one(["files"], run("hook install claude-code --project $dir"), {
    ...used,
    variants: { codex: { run: run("hook install codex --project $dir") } },
  }),
  "key create": one(
    ["keys"],
    run("key create --keys $keys --as person:dana --source model --expires $later"),
    used,
  ),
  "key list": one(["keys"], run("key list --keys $keys")),
  "key revoke": one(["keys"], run("key revoke $keyId --keys $keys"), used),
  "operator-key create": one([], run("operator-key create --out $home/another.key"), used),
  "operator-key rotate": one(["scopes"], run("operator-key rotate --out $home/another.key"), {
    ...used,
    log: "shred",
    note: "it rewraps one data key a person scope, and no item",
  }),
  doctor: one(["files", "events", "keys"], run("doctor"), {
    variants: {
      "rehash-models": {
        class: "whole",
        inputs: ["bytes"],
        run: { by: "none", why: NEEDS_WEIGHTS, standsIn: "cli/doctor" },
        note: "without a model installed it hashes nothing and is the plain doctor",
      },
      serve: { run: run("doctor --keys $keys") },
      gateway: { run: run("doctor --upstream $upstream") },
    },
  }),
  discover: one(["files"], run("discover --home $home --project $dir")),
  "ingest scan": whole(["files", "bytes"], run("ingest scan $sessions"), {}),
  "ingest stage": whole(
    ["files", "bytes", "items", "rules"],
    run("ingest stage $unstaged --allow-outside"),
    {
      ...used,
      variants: { "dry-run": { run: run("ingest stage $unstaged --allow-outside --dry-run") } },
    },
  ),
  "log verify": whole(["events", "segments"], run("log verify", { exit: 3 }), {
    note: "exit 3, UNSIGNED: with no checkpoint kept outside, no verification is OK",
    variants: {
      signed: {
        run: run("log verify --key $publicKey --checkpoint $checkpoint"),
        fresh: true,
        note: "OK only while no event is later than the checkpoint, and a read appends one",
      },
      projection: {
        inputs: ["events", "items"],
        run: run("log verify --projection"),
      },
    },
  }),
  "log checkpoint": whole(
    ["events", "segments"],
    run("log checkpoint --key $signingKey --out $out/checkpoint.txt"),
    used,
  ),
  "log rollup": whole(["events", "segments"], run("log rollup --key $signingKey --out $out"), used),
  "log seal": whole(["events", "segments"], run("log seal --key $signingKey --out $out"), {
    ...used,
    log: "shred",
  }),
  "log rebuild": whole(["events", "items"], run("log rebuild"), {
    variants: {
      full: { run: run("log rebuild --full") },
      fast: { run: run("log rebuild --fast") },
    },
  }),
  "audit export": whole(
    ["events", "bytes"],
    run("audit export --from $past --to $later --key $signingKey --out $out/report.json"),
    used,
  ),
  "audit verify": whole(["events", "bytes"], run("audit verify --report $report --key $publicKey")),
  "audit ropa": one(["items", "rules"], run("audit ropa")),
  "verify-receipt": whole(
    ["events", "bytes", "records"],
    run("verify-receipt --receipt $receipt --key $publicKey"),
    { log: "erased" },
  ),
};

/**
 * Other spellings a command answers to (`engram consent` is `engram consent
 * list`), and what the binary answers with no command at all. The registry
 * holds none of these: packages/perf/test/inventory.test.ts runs every word
 * that begins a command's name and fails on one that answers and is not here.
 */
export const ALIASES: Readonly<Record<string, string>> = {
  consent: "consent list",
  withhold: "withhold list",
  notices: "notices list",
  "twin hold": "twin hold list",
  "twin held": "twin held list",
};

/** The help and the refusals, each a path of its own through packages/cli/src/run.ts. */
export const HELP: Readonly<Record<string, Spec>> = {
  "(no command)": one(["commands"], { by: "process", argv: [], exit: 2 }),
  "--help": one(["commands"], run("--help")),
  "-h": one(["commands"], run("-h")),
  help: one(["commands"], run("help")),
  "help <command>": one(["commands"], run("help guard")),
  "<command> --help": one(["commands"], run("mcp --help"), {
    note: "one path for every command; mcp has the most flags of those with a section",
  }),
  "<command> -h": one(["commands"], run("guard -h")),
  "(unknown command)": one(["commands"], run("raed", { exit: 2 })),
  "(unknown flag)": one(["commands"], run("read --polciy medium", { exit: 2 })),
};

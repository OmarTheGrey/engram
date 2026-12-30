// The command registry (card E8.15a, docs/design/tui.md section 6.1): the one
// description of the CLI. Every command is one CommandSpec: its name, the
// line and the options block HELP prints, its group on the TUI's Home, its
// positionals, its flags (the parseArgs config its handler parses with, plus
// what a generated form needs), its exit codes, what it writes, and its
// handler. `run.ts` builds HELP and its command table from REGISTRY; the
// handlers parse with the option objects defined here; the TUI (cards
// E8.15b to E8.15e) builds its menus, palette, forms and parity test from it.
//
// Nothing here decides anything about policy (AGENTS.md rule 1): `writes`
// says what kind of change a command can make, so the TUI knows when to ask
// first (section 9.5); the plane still decides every call.
//
// The handlers are reached through a dynamic import, so this module imports
// no command module and the command modules may import their option objects
// from here without an import cycle.
import {
  FACETS,
  GUARD_AUDIENCE_MAX,
  GUARD_CANDIDATES_MAX,
  INTERVIEW_QUESTIONS,
  PROVENANCE_KINDS,
  READER_NAMES,
  SCOPE_LEVELS,
  SERVER_URL_ENV,
} from "./choices.ts";
import type { Io } from "./run.ts";

/** A flag's control in a generated form (docs/design/tui.md 3.2). */
export type Control = "text" | "scope" | "time" | "number" | "choice" | "file" | "list" | "toggle";

/**
 * One flag: the parseArgs option (`type`, `multiple`) the handler parses
 * with, plus what a form shows. parseArgs reads only `type`, `multiple`,
 * `short` and `default`, so the other fields ride along unread; this file
 * never sets `short` or `default`, which would change what the CLI parses.
 */
export interface OptionSpec {
  type: "string" | "boolean";
  multiple?: true;
  /** The form field's label, in the inspector's words where it has them. */
  label: string;
  /** One line on what the flag does, for the form's help and the palette. */
  help: string;
  control: Control;
  /** The values a choice offers; a choice may also take a path where its help says so. */
  choices?: readonly string[];
  /** The default as the CLI applies it, in words; absent when none. */
  defaultText?: string;
  /** Shown under "advanced" in a form. */
  advanced?: true;
  /** The card that added the flag, where it is recent enough to matter. */
  card?: string;
}

export interface PositionalSpec {
  name: string;
  label: string;
  required: boolean;
  /** Words joined by spaces, as read's query. */
  variadic?: true;
  /** Where a form offers values from: the session's last read, its reads, a scope, a file. */
  picker?: "item" | "read" | "scope" | "file";
}

/** Home's six groups, keys 1 to 6 (docs/design/tui.md 8.1). */
export const GROUPS = ["memory", "policy", "audit", "data", "surfaces", "machine"] as const;
export type Group = (typeof GROUPS)[number];

/**
 * What a command can change (docs/design/tui.md 9.5), which decides the
 * TUI's confirmation: none; audit, appending events only; state, writing or
 * changing items or a key; retire, retiring items for good; erase, a change
 * that cannot be taken back; file, a file outside the log; process, a
 * server that runs until stopped.
 */
export const WRITES = ["none", "audit", "state", "retire", "erase", "file", "process"] as const;
export type Writes = (typeof WRITES)[number];

/** Parsed flag values, a form's or a command line's. */
export type Values = Readonly<Record<string, string | boolean | readonly string[] | undefined>>;

export interface CommandSpec {
  /** The full name: "read", "hook claude-code", "key create". Its first word dispatches. */
  name: string;
  /** A plain-language title, as Home lists it. */
  title: string;
  /** The left column of HELP's commands list: "read [query]". */
  usage: string;
  /** The right column of HELP's commands list, verbatim. */
  summary: string;
  /** False when HELP's commands list shows this command on another entry's line. */
  listed: boolean;
  /**
   * False when Home reaches this command from another entry's screen, not a
   * row of its own (Home fits 120x40, docs/design/tui.md 8.1): the Codex hook
   * and the installer are on the hook setup screen (card E8.17). The palette
   * and a typed command line still name it, and card TUI-W's reach test
   * (packages/cli/test/tui/reach.test.ts) fails until a screen reaches it.
   */
  home?: false;
  group: Group;
  positionals: PositionalSpec[];
  /** The flags a form for this command offers, each as the handler parses it (see OptionSpec). */
  options: Readonly<Record<string, OptionSpec>>;
  /**
   * The parseArgs config the handler parses with, when it is more than
   * `options`: the key subcommands parse as one, and read with --item.
   */
  parse?: Readonly<Record<string, OptionSpec>>;
  /** Whether the handler's parse allows positionals (the subcommand word counts as one). */
  allowPositionals: boolean;
  /** The "<name> options:" block of HELP, verbatim, without its trailing blank line; empty for none. */
  helpSection: readonly string[];
  /**
   * The HELP block this command's section follows, when not the one of the
   * command before it in the registry (who-can-read's follows lint's).
   */
  helpAfter?: string;
  /** Which shared HELP blocks name this command in their heading's list (store, actor, export). */
  listedIn: readonly SharedList[];
  exitCodes: readonly { code: number; when: string }[];
  /**
   * What the command can change, from the values a form or a command line
   * gives and the workspace's flags (`ws`); a read with a store folder
   * adopts it and may sweep, one without appends a read event only.
   */
  writes: (values: Values, ws: Values) => Writes;
  /** Runs the command on its arguments after the name's first word, as `run` does. */
  handler: (args: string[], io: Io) => Promise<number>;
  /**
   * The environment variables the command reads, by name (the TUI's
   * workspace screen shows each with its source, never a secret's value).
   */
  env: readonly string[];
  /** A file naming more variables it reads by name only: doctor's provider keys. */
  envFrom?: string;
  /**
   * The card a command belongs to while that card is in flight; Home marks
   * its row with it. Removed once the card merges (card TUI-W removed the
   * last merged ones).
   */
  card?: string;
}

/** The shared blocks of HELP whose heading lists the commands that take them. */
export type SharedList = "store" | "actor" | "export";

// The flags. One OptionSpec each, composed into each command's options below.

const flag = <O extends OptionSpec>(o: O) => o;

export const EXPORT_OPTIONS = {
  otlp: flag({
    type: "string",
    label: "Decision export: OTLP endpoint",
    help: "send each decision as an OpenTelemetry span to this OTLP/HTTP traces endpoint",
    control: "text",
    defaultText: "$ENGRAM_OTLP_URL, else none",
    advanced: true,
    card: "E8.13",
  }),
  "export-jsonl": flag({
    type: "string",
    label: "Decision export: JSON lines file",
    help: "append each decision as one JSON span a line to this file",
    control: "file",
    defaultText: "$ENGRAM_EXPORT_JSONL, else none",
    advanced: true,
    card: "E8.13",
  }),
};

const STORE_KIND = flag({
  type: "string",
  label: "Store kind",
  help: "the store adapter",
  control: "choice",
  choices: ["files", "letta", "mcp-memory"],
  defaultText: "files",
});
const ROOT = flag({
  type: "string",
  label: "Store folder",
  help: "a Claude Code memory folder (files), a MemFS repository or an empty folder (letta), or the MCP memory server's memory.jsonl (mcp-memory)",
  control: "file",
});
const OWNER = flag({
  type: "string",
  label: "Owner",
  help: "the person whose folder it is; also the actor person:<id> when --as is absent",
  control: "text",
});
const IMPORT_VALID_FROM = flag({
  type: "string",
  label: "Imported valid from",
  help: "valid_from for imported memories",
  control: "time",
  defaultText: "each file's mtime",
  advanced: true,
});
const POLICY = flag({
  type: "string",
  label: "Policy",
  help: "a preset or a policy YAML file",
  control: "choice",
  choices: ["strict", "medium", "permissive"],
  defaultText: "medium",
});
const DB = flag({
  type: "string",
  label: "Event log",
  help: "a SQLite file, :memory: for none, or postgres://...",
  control: "file",
  defaultText: "$ENGRAM_DB_URL, else <home>/.engram/engram.db",
});
const JSON_OUT = flag({
  type: "boolean",
  label: "JSON output",
  help: "machine-readable output",
  control: "toggle",
});

export const STORE_OPTIONS = {
  ...EXPORT_OPTIONS,
  store: STORE_KIND,
  root: ROOT,
  owner: OWNER,
  "import-valid-from": IMPORT_VALID_FROM,
  policy: POLICY,
  db: DB,
  json: JSON_OUT,
};

const AS = flag({
  type: "string",
  label: "Acting as",
  help: "who acts: a principal such as person:dana",
  control: "text",
  defaultText: "person:<owner>",
});
const LEVEL = flag({
  type: "string",
  label: "Level",
  help: "the level the actor reads as",
  control: "choice",
  choices: SCOPE_LEVELS,
  defaultText: "the actor's own level",
});
const MEMBER = flag({
  type: "string",
  multiple: true,
  label: "Member of",
  help: "a scope the actor belongs to; repeatable",
  control: "list",
  defaultText: "the actor's own scope",
});

const AT = flag({
  type: "string",
  label: "At",
  help: "read: the time validity windows are judged at; elsewhere the call's clock, with --test-clock only",
  control: "time",
});

export const ACTOR_OPTIONS = {
  as: AS,
  level: LEVEL,
  member: MEMBER,
  at: { ...AT, advanced: true as const },
  // For tests and fixtures only: lets --at set the clock of an in-process
  // call that is not a read (review fix pass of PR #59, RV5-3).
  "test-clock": flag({
    type: "boolean",
    label: "Test clock",
    help: "for tests and fixtures only: --at sets the clock of an in-process call that is not a read",
    control: "toggle",
    advanced: true,
  }),
};

/** A server to call instead of the in-process app (or ENGRAM_SERVER_URL). */
export const CLIENT_OPTIONS = {
  server: flag({
    type: "string",
    label: "Connection: server",
    help: "call engram serve at this URL instead of the workspace in process",
    control: "text",
    defaultText: "$ENGRAM_SERVER_URL, else in process",
  }),
};

/** Card GV23: who a served surface with credentials shows its guard statistics to. */
const STATS_READER = flag({
  type: "string",
  multiple: true,
  label: "Guard statistics reader",
  help: "with credentials: an actor shown the guard statistics (engram guard stats, memory_guard_stats) and the withheld-recall counts (memory_withheld_counts), all askers' guard counts, stage buckets and purposes, so trusted as a reader of the decision export; repeatable; none by default",
  control: "list",
  advanced: true,
  card: "GV23",
});

/** Cards GV5 and GV67: how a guard finds its candidates; absent, by the plane's text index. */
const RETRIEVAL = (help: string) =>
  flag({
    type: "string",
    label: "Guard retrieval",
    help,
    control: "choice" as const,
    choices: ["index", "store"],
    defaultText: "index",
    advanced: true,
    card: "GV5",
  });

/** Card GV6: the durability mode the log commits under; absent, full, as before. */
const DURABILITY = (help: string) =>
  flag({
    type: "string",
    label: "Durability",
    help,
    control: "choice" as const,
    choices: ["full", "normal"],
    defaultText: "full",
    advanced: true,
    card: "GV6",
  });

/** Card GV6: guards decided on one read snapshot and committed in a batch; absent, each alone. */
const GUARD_BATCH = (help: string) =>
  flag({
    type: "string",
    label: "Guard batch",
    help,
    control: "text" as const,
    defaultText: "each guard committed alone",
    advanced: true,
    card: "GV6",
  });

/** Card GV22: the served guard's admission control; on with its defaults when absent. */
const GUARD_ADMISSION = (help: string) =>
  flag({
    type: "string",
    label: "Guard admission",
    help,
    control: "text" as const,
    defaultText: "64/8,10/20,1000",
    advanced: true,
    card: "GV22",
  });

/** Card GV34: the key file an audience's ids resolve from on a workspace with no credentials. */
const AUDIENCE_KEYS = (help: string) =>
  flag({
    type: "string",
    label: "Audience key file",
    help,
    control: "file" as const,
    advanced: true,
    card: "GV34",
  });

const SCOPE = (help: string) =>
  flag({ type: "string", label: "Scope", help, control: "scope" as const });

export const WRITE_OPTIONS = {
  content: flag({ type: "string", label: "Content", help: "the item's content", control: "text" }),
  file: flag({
    type: "string",
    label: "From file",
    help: "a JSON item; the flags and defaults fill the fields it leaves out",
    control: "file",
  }),
  id: flag({
    type: "string",
    label: "Id",
    help: "the item id, a UUIDv7",
    control: "text",
    defaultText: "a fresh UUIDv7",
    advanced: true,
  }),
  scope: flag({
    type: "string",
    label: "Scope",
    help: "the item's scope",
    control: "scope",
    defaultText: "the owner's person scope, else the actor",
  }),
  class: flag({
    type: "string",
    label: "Class",
    help: "the item's class",
    control: "choice",
    choices: ["episodic", "semantic"],
    defaultText: "semantic",
  }),
  confidence: flag({
    type: "string",
    label: "Confidence",
    help: "a number from 0 to 1",
    control: "number",
    defaultText: "0.9",
  }),
  "valid-from": flag({
    type: "string",
    label: "Valid from",
    help: "the start of the item's validity window",
    control: "time",
    defaultText: "now",
  }),
  "valid-to": flag({
    type: "string",
    label: "Valid to",
    help: "the end of the item's validity window",
    control: "time",
    defaultText: "open",
  }),
  // Card TW6: a twin profile fact, {facet, key, value: the content}.
  facet: flag({
    type: "string",
    label: "Twin facet",
    help: "with --key: a twin profile fact under this facet, its value the content",
    control: "choice",
    choices: FACETS,
    advanced: true,
    card: "TW6",
  }),
  key: flag({
    type: "string",
    label: "Fact key",
    help: "with --facet: the fact's key, lower-case words joined by _ such as work_skills",
    control: "text",
    advanced: true,
    card: "TW6",
  }),
};

/** The credential flags of a served surface (ADR 0042), shared by serve, mcp and doctor. */
export const AUTH_OPTIONS = {
  "insecure-loopback": flag({
    type: "boolean",
    label: "Insecure loopback",
    help: "no authentication: loopback only, actors self-asserted",
    control: "toggle",
    card: "E8.12",
  }),
  keys: flag({
    type: "string",
    label: "Key file",
    help: "accept the API keys in this key file (engram key)",
    control: "file",
    card: "E8.12",
  }),
  issuer: flag({
    type: "string",
    label: "Token issuer",
    help: "accept JWT access tokens of this issuer",
    control: "text",
    card: "E8.12",
  }),
  jwks: flag({
    type: "string",
    label: "Issuer keys",
    help: "the issuer's keys, a URL or a file",
    control: "file",
    card: "E8.12",
  }),
  subjects: flag({
    type: "string",
    label: "Subjects file",
    help: "the actor each subject of the issuer acts as",
    control: "file",
    card: "E8.12",
  }),
  audience: flag({
    type: "string",
    label: "Audience",
    help: "the audience a token must carry",
    control: "text",
    defaultText: "the resource URL",
    advanced: true,
    card: "E8.12",
  }),
  "trusted-proxy": flag({
    type: "string",
    label: "Trusted proxy",
    help: "with --keys behind a TLS proxy: the address it connects from; a wrong key is then counted against the client the proxy names (the last hop of X-Forwarded-For), never against everyone behind it",
    control: "text",
    advanced: true,
    card: "GV22",
  }),
  resource: flag({
    type: "string",
    label: "Resource URL",
    help: "the server's public URL",
    control: "text",
    defaultText: "http://<host>:<port>",
    advanced: true,
    card: "E8.12",
  }),
};

const HOST = flag({
  type: "string",
  label: "Host",
  help: "127.0.0.1, ::1 or localhost; another host only with credentials and an https --resource",
  control: "text",
  defaultText: "127.0.0.1",
});

// A read's --at is its own field, the time validity windows are judged at.
const READ_OPTIONS = {
  ...STORE_OPTIONS,
  ...ACTOR_OPTIONS,
  at: { ...AT, label: "Judge validity windows at" },
  ...CLIENT_OPTIONS,
  item: flag({
    type: "string",
    label: "Item",
    help: "read one item by its id instead of a query",
    control: "text",
    card: "E8.15a",
  }),
  "full-check": flag({
    type: "boolean",
    label: "Check every file",
    help: "read every file of the store before the read, whatever its stamp says",
    control: "toggle",
    advanced: true,
    card: "GV59d3",
  }),
  purpose: flag({
    type: "string",
    label: "Purpose",
    help: "why the read is made: one of the policy's purposes.list, selecting your clearance for it (it can only lower what you reach)",
    control: "text",
    advanced: true,
    card: "GV10",
  }),
};

const ITEM_ACTOR_OPTIONS = { ...STORE_OPTIONS, ...ACTOR_OPTIONS, ...CLIENT_OPTIONS };

/** The flags that shape what `engram mcp` serves (its opt-in tools, its profile, its authority, its toolsets); `mcp install` carries them. */
const MCP_OFFERS = {
  supersede: flag({
    type: "boolean",
    label: "Offer memory_supersede",
    help: "also list the memory_supersede tool (off by default)",
    control: "toggle",
    card: "L6",
  }),
  "why-not": flag({
    type: "boolean",
    label: "Offer memory_why_not",
    help: "also list the memory_why_not tool: why an item is not in a read (off by default)",
    control: "toggle",
    card: "E2.17",
  }),
  review: flag({
    type: "boolean",
    label: "Offer the approval tools",
    help: "also list memory_approvals, memory_approve and memory_reject: the approval queue (off by default)",
    control: "toggle",
    card: "E8.8",
  }),
  tools: flag({
    type: "string",
    label: "Tool profile",
    help: "agent: every operation of the plane as a tool, with instructions and resources; c7: condition C7's four tools",
    control: "choice",
    choices: ["agent", "c7"],
    defaultText: "agent",
    advanced: true,
    card: "E8.18",
  }),
  authority: flag({
    type: "string",
    label: "Governance authority",
    help: "delegated: governance acts as the launch principal with source user, content still as model; model: everything as model",
    control: "choice",
    choices: ["delegated", "model"],
    defaultText: "delegated (agent profile)",
    advanced: true,
    card: "E8.18",
  }),
  toolsets: flag({
    type: "string",
    label: "Toolsets",
    help: "list only these toolsets beside core, comma-separated: govern, versions, audit, review, quality, procedures, policy, twin, data, keys, machine",
    control: "text",
    defaultText: "all",
    advanced: true,
    card: "E8.18",
  }),
  "allow-path": flag({
    type: "string",
    multiple: true,
    label: "Allowed folders",
    help: "a folder the agent profile's file tools may also read and write, beside the project, the workspace's .engram folder and ~/.engram-keys; repeatable",
    control: "list",
    advanced: true,
    card: "E8.20",
  }),
};

/** `engram mcp install`'s own flags (card E8.19). */
const MCP_INSTALL_OWN = {
  project: flag({
    type: "string",
    label: "Project folder",
    help: "the project whose config files take the entry",
    control: "file",
    defaultText: "the current folder",
    card: "E8.19",
  }),
  user: flag({
    type: "boolean",
    label: "User level",
    help: "the harness's user-level files, not the project's",
    control: "toggle",
    card: "E8.19",
  }),
  print: flag({
    type: "boolean",
    label: "Print only",
    help: "write nothing; print the entry and the files a run would write",
    control: "toggle",
    card: "E8.19",
  }),
  "no-skill": flag({
    type: "boolean",
    label: "Without the skill",
    help: "do not install the Engram skill folder",
    control: "toggle",
    card: "E8.19",
  }),
  "no-rules": flag({
    type: "boolean",
    label: "Without the rules pointer",
    help: "do not write the always-loaded rules file or block",
    control: "toggle",
    card: "E8.19",
  }),
  hook: flag({
    type: "boolean",
    label: "With the hook",
    help: "claude-code and codex: also install the PreToolUse hook (engram hook install)",
    control: "toggle",
    card: "E8.19",
  }),
  json: JSON_OUT,
};

/** Card GV32b: the scope whose members are shown every recorded policy and membership change. */
const AUDIT_SCOPE = flag({
  type: "string",
  label: "Audit scope",
  help: "the scope whose members are shown every policy and membership change (engram policy history)",
  control: "text",
  defaultText: "role:audit",
  advanced: true,
  card: "GV32b",
});

/** The parse config of each command's handler (keyed by its first word for key and hook). */
export const OPTIONS = {
  read: READ_OPTIONS,
  // Card GV1: the guard. No store is adopted on its way; the store flags name the workspace.
  guard: {
    ...STORE_OPTIONS,
    ...ACTOR_OPTIONS,
    k: flag({
      type: "string",
      label: "How many items (k)",
      help: "the most admitted items returned, 1 to 100",
      control: "text",
      defaultText: "10",
      card: "GV1",
    }),
    candidate: flag({
      type: "string",
      multiple: true,
      label: "Candidate ids (your retriever's)",
      help: `an item id your own retriever found, in its order; repeatable, at most ${GUARD_CANDIDATES_MAX}; the guard then returns only those the actor may read, in that order`,
      control: "list",
      advanced: true,
      card: "GV40",
    }),
    purpose: flag({
      type: "string",
      label: "Purpose",
      help: "why the context is wanted: one of the policy's purposes.list, selecting your clearance for it (it can only lower what you reach)",
      control: "text",
      advanced: true,
      card: "GV10",
    }),
    audience: flag({
      type: "string",
      multiple: true,
      label: "Audience (actor ids)",
      help: `who will see or hear the answer, such as person:ana,person:li (comma-separated or repeated, at most ${GUARD_AUDIENCE_MAX}): only what you and every one of them may read is returned, at the lowest clearance among you; each id is resolved from the credentials the workspace holds, and one it cannot resolve refuses the guard`,
      control: "list",
      advanced: true,
      card: "GV34",
    }),
    "audience-keys": AUDIENCE_KEYS(
      "in process only: the key file whose active keys' actors an --audience id resolves to (it authenticates nothing); with --server the server resolves from its own credentials",
    ),
    "deadline-ms": flag({
      type: "string",
      label: "Deadline (ms)",
      help: "the time the whole call may take, 0 to 60000 ms: it bounds the wait for the log's lock, the fetch and the rank, never the filter (card GV7)",
      control: "text",
      advanced: true,
      card: "GV7",
    }),
    timings: flag({
      type: "boolean",
      label: "Stage timings (this machine)",
      help: "in process only: print each stage's time on this machine, which no served answer carries",
      control: "toggle",
      advanced: true,
      card: "GV1",
    }),
    retrieval: RETRIEVAL(
      "in process only: index (the default) finds the candidates by the plane's text index, a stated word match over the scopes you read, each item's matched words in its explanation (term:<word>, or for an item whose content may be sealed term#<n>, the word's place in the question, printed with the word beside it); store asks the store's own search, which wants every word of the question; with --server give it to engram serve",
    ),
    durability: DURABILITY(
      "in process only: how the log commits; full survives a power loss, on Postgres only if the server syncs (fsync and full_page_writes on), normal (SQLite synchronous NORMAL, Postgres synchronous_commit off) an application crash only; with --server give it to engram serve",
    ),
    "guard-batch": GUARD_BATCH(
      "in process only: on, <max_wait_ms> or <max_wait_ms>,<max_size>: guards decided on one read snapshot and committed together, each answered once its read event has committed; with --server give it to engram serve",
    ),
    ...CLIENT_OPTIONS,
  },
  // Card GV23: a running server's guard statistics, the operator's. No actor, no workspace flag.
  "guard stats": {
    slo: flag({
      type: "boolean",
      label: "Against the proposed level",
      help: "compare the warm guards with card GV2's proposed level as its table does (served p50 and p99, each stage's p50); not the registered measurement",
      control: "toggle",
      card: "GV23",
    }),
    budget: flag({
      type: "string",
      label: "Budget file",
      help: "with --slo: a perf-budget file whose guard block states the level and the stage shares",
      control: "file",
      defaultText: "research/configs/perf-budget.json",
      advanced: true,
      card: "GV23",
    }),
    json: JSON_OUT,
    ...CLIENT_OPTIONS,
  },
  write: {
    ...STORE_OPTIONS,
    ...ACTOR_OPTIONS,
    ...WRITE_OPTIONS,
    // Card TW7: a fact written with --facet and --key is a keyed write.
    replaces: flag({
      type: "string",
      multiple: true,
      label: "Replaces",
      help: "with --facet: a fact of the slot this one replaces (a list-valued key); repeatable",
      control: "list",
      advanced: true,
      card: "TW7",
    }),
    "keep-both": flag({
      type: "boolean",
      label: "Keep both",
      help: "with --facet: write the fact as a plain write beside the slot's facts, closing nothing",
      control: "toggle",
      advanced: true,
      card: "TW7",
    }),
    ...CLIENT_OPTIONS,
  },
  check: { ...STORE_OPTIONS, ...ACTOR_OPTIONS, ...WRITE_OPTIONS, ...CLIENT_OPTIONS },
  promote: {
    ...ITEM_ACTOR_OPTIONS,
    to: flag({ type: "string", label: "To scope", help: "the target scope", control: "scope" }),
    review: flag({
      type: "boolean",
      label: "Approve as reviewer",
      help: "approve as a reviewer: a member of the target who does not own the item; or, as its owner, accept a semantic candidate in your own person scope (ADR 0049)",
      control: "toggle",
    }),
  },
  supersede: {
    ...ITEM_ACTOR_OPTIONS,
    accept: flag({
      type: "string",
      multiple: true,
      label: "Accept the close of",
      help: "apply the proposed close of this ancestor, one write through the gate; repeatable",
      control: "list",
      card: "L6",
    }),
  },
  grants: {
    ...ITEM_ACTOR_OPTIONS,
    add: flag({
      type: "string",
      multiple: true,
      label: "Add a grant",
      help: "<to>[,class=<class>][,mode=read|read_write][,expires=<date or time>]; repeatable",
      control: "list",
      card: "E8.15a",
    }),
    remove: flag({
      type: "string",
      multiple: true,
      label: "Remove a grant",
      help: "a grant exactly as the item carries it, written as for --add; repeatable",
      control: "list",
      card: "E8.15a",
    }),
    facet: flag({
      type: "string",
      label: "Every fact of a facet",
      help: "instead of an item: every fact of this twin facet you own, one grant change each, after a plan",
      control: "choice",
      choices: FACETS,
      advanced: true,
      card: "TW12",
    }),
    revoke: flag({
      type: "string",
      label: "Revoke a holder",
      help: "with --facet, instead of --add and --remove: every grant to this holder on each fact, whatever its expiry, class or mode",
      control: "text",
      advanced: true,
      card: "TW12",
    }),
    "include-closed": flag({
      type: "boolean",
      label: "Closed facts too",
      help: "with --facet: also the facet's closed facts (a value a later one replaced), each marked closed",
      control: "toggle",
      advanced: true,
      card: "TW12",
    }),
    confirm: flag({
      type: "string",
      label: "Confirm the facet plan",
      help: "with --facet: the plan code the plan printed; the act runs only while the plan is unchanged",
      control: "text",
      advanced: true,
      card: "TW12",
    }),
  },
  // Card TW40: a person's consent opt-outs. One parse config for the three subcommands, as review's.
  consent: {
    ...ITEM_ACTOR_OPTIONS,
    scope: { ...SCOPE("the person scope to list: your own when absent"), card: "TW40" },
    topic: flag({
      type: "string",
      label: "Topic",
      help: "whole words of the content not to record, as a phrase: salary, bank account; plurals and paraphrase get through",
      control: "text",
      card: "TW40",
    }),
    source: flag({
      type: "string",
      label: "Source",
      help: "only writes of this provenance kind: model for your agents' notes",
      control: "choice",
      choices: ["user", "document", "tool", "model", "import", "compaction", "external"],
      card: "TW40",
    }),
    since: flag({
      type: "string",
      label: "From",
      help: "the window's start, inclusive, a UTC date or time",
      control: "time",
      defaultText: "the beginning",
      card: "TW40",
    }),
    until: flag({
      type: "string",
      label: "Until",
      help: "the window's end, exclusive: do not record until then, a UTC date or time",
      control: "time",
      defaultText: "open",
      card: "TW40",
    }),
    for: flag({
      type: "string",
      label: "For",
      help: "Incognito from now for this long: 30m, 2h, 1d or 1w (sets --since and --until)",
      control: "text",
      card: "TW40",
    }),
    except: flag({
      type: "string",
      multiple: true,
      label: "Except topic",
      help: "a topic the opt-out does not cover; repeatable",
      control: "list",
      card: "TW40",
    }),
    all: flag({
      type: "boolean",
      label: "Every write",
      help: "an opt-out with no topic, source or window: nothing is recorded in your scope",
      control: "toggle",
      card: "TW40",
    }),
  },
  // Card TW11: what a person keeps back. One parse config for the three
  // withhold subcommands, as consent's; pause takes its own.
  withhold: {
    ...ITEM_ACTOR_OPTIONS,
    item: flag({
      type: "string",
      label: "Item id",
      help: "an item of your own person scope to keep from every reader but you",
      control: "text",
      card: "TW11",
    }),
    facet: flag({
      type: "string",
      label: "Facet",
      help: "a facet of your profile: every item whose record names it",
      control: "choice",
      choices: [...FACETS],
      card: "TW11",
    }),
    // Not --level, which names the actor's reading level (ACTOR_OPTIONS).
    sensitivity: flag({
      type: "string",
      label: "Sensitivity",
      help: "WeClone's level: normal (for a while, with an end), private (the default) or sensitive (no end, whatever grant exists)",
      control: "choice",
      choices: ["normal", "private", "sensitive"],
      defaultText: "private",
      card: "TW11",
    }),
    until: flag({
      type: "string",
      label: "Until",
      help: "the end, exclusive, a UTC date or time: kept back until then",
      control: "time",
      defaultText: "until released",
      card: "TW11",
    }),
    for: flag({
      type: "string",
      label: "For",
      help: "kept back from now for this long: 30m, 2h, 1d or 1w",
      control: "text",
      card: "TW11",
    }),
  },
  pause: {
    ...ITEM_ACTOR_OPTIONS,
    until: flag({
      type: "string",
      label: "Until",
      help: "the end, exclusive, a UTC date or time: paused until then",
      control: "time",
      defaultText: "until resumed",
      card: "TW11",
    }),
    for: flag({
      type: "string",
      label: "For",
      help: "paused from now for this long: 30m, 2h, 1d or 1w",
      control: "text",
      card: "TW11",
    }),
  },
  resume: { ...ITEM_ACTOR_OPTIONS },
  // Card TW62: the notices of an agent's acts for its person. One parse config for both subcommands.
  notices: { ...ITEM_ACTOR_OPTIONS },
  // Card E8.8: the approval queue. One parse config for the three subcommands, as key's.
  review: {
    ...ITEM_ACTOR_OPTIONS,
    to: flag({
      type: "string",
      label: "Into scope",
      help: "the request's target, as the queue names it; reject takes the item's own scope's request without it",
      control: "scope",
      card: "E8.8",
    }),
    // Not --reason: the TUI's guard keeps that name for a decision's own field (no-policy.test.ts).
    note: flag({
      type: "string",
      label: "Reason",
      help: "why the request is refused, in your words; the refusal's event records them",
      control: "text",
      card: "E8.8",
    }),
    "reviewed-version": flag({
      type: "string",
      label: "Reviewed version",
      help: "the item version you reviewed: a decision on any other version is refused",
      control: "number",
      defaultText: "the current version, unpinned",
      card: "E8.8",
    }),
    // Card TW24: an ingest batch as a filter on the queue, its plan and its act.
    batch: flag({
      type: "string",
      label: "Ingest batch",
      help: "instead of an item: the requests of this ingest batch (the batch id engram ingest stage printed), your own items only",
      control: "text",
      advanced: true,
      card: "TW24",
    }),
    source: flag({
      type: "string",
      label: "Ingest reader",
      help: "instead of an item: the requests staged by this reader (claude-code, codex, pi, chatgpt-export, claude-export)",
      control: "text",
      advanced: true,
      card: "TW24",
    }),
    facet: flag({
      type: "string",
      label: "Twin facet",
      help: "instead of an item: the requests on profile facts of this twin facet",
      control: "choice",
      choices: FACETS,
      advanced: true,
      card: "TW24",
    }),
    kind: flag({
      type: "string",
      label: "Provenance kind",
      help: "instead of an item: the requests on items of this provenance kind (import for staged rows, model for an agent's words)",
      control: "choice",
      choices: ["user", "document", "tool", "model", "import", "compaction", "external"],
      advanced: true,
      card: "TW24",
    }),
    confirm: flag({
      type: "string",
      label: "Confirm the batch plan",
      help: "with --batch, --source, --facet or --kind: the plan code the plan printed; the act runs only while the plan is unchanged",
      control: "text",
      advanced: true,
      card: "TW24",
    }),
  },
  // Card TW16: the owner answers a question asked of them.
  "review answer": {
    ...ITEM_ACTOR_OPTIONS,
    note: flag({
      type: "string",
      label: "Answer",
      help: "answer with this note: written as yours to your person scope and granted to the asker",
      control: "text",
      card: "TW16",
    }),
    grant: flag({
      type: "string",
      label: "Grant item",
      help: "answer with a time-boxed grant of this item of yours instead of a note",
      control: "text",
      card: "TW16",
    }),
    class: flag({
      type: "string",
      label: "Note class",
      help: "the note's class, which its grant names",
      control: "choice",
      choices: ["semantic", "episodic"],
      defaultText: "semantic",
      card: "TW16",
    }),
    expires: flag({
      type: "string",
      label: "Grant ends",
      help: "when the asker's grant ends, a UTC date or time; at most a year from now under the policy's grant cap",
      control: "time",
      defaultText: "30 days from now",
      card: "TW16",
    }),
  },
  explain: {
    db: DB,
    policy: POLICY,
    json: JSON_OUT,
    owner: { ...OWNER, help: "names the actor person:<id> when --as is absent" },
    as: AS,
    level: LEVEL,
    member: MEMBER,
    ...CLIENT_OPTIONS,
    // Card E2.17: explain --absent <id> [query], why an item is not in a read.
    absent: flag({
      type: "string",
      label: "Item",
      help: "why this item is not in the read the query would make now",
      control: "text",
      card: "E2.17",
    }),
    at: { ...AT, label: "Validity at" },
    // The store a read with the same flags would search, opened read-only (review finding E2.17-5).
    store: STORE_KIND,
    root: ROOT,
    "import-valid-from": IMPORT_VALID_FROM,
    // Card GV7: why not in a guard's answer, its own match and its cuts.
    guard: flag({
      type: "boolean",
      label: "Explain the guard",
      help: "with --absent: explain engram guard's answer to the query instead: its own match (whole words, unless --retrieval store), the fetch's cut and the cap's; your own guard, so not what an --audience kept out",
      control: "toggle",
      advanced: true,
      card: "GV7",
    }),
    k: flag({
      type: "string",
      label: "Guard cap",
      help: "with --guard: the cap engram guard was given, 1 to 100 (default 10)",
      control: "text",
      advanced: true,
      card: "GV7",
    }),
    retrieval: RETRIEVAL(
      "with --guard, in process only: index (the default) explains a guard on the plane's text index, store one on the store's own search; with --server give it to engram serve",
    ),
    // Card GV10's review: the read explained is made for a purpose, as memory_why_not's.
    purpose: flag({
      type: "string",
      label: "Purpose",
      help: "with --absent: the purpose the read explained is made for, one of the policy's purposes.list, selecting your clearance for it",
      control: "text",
      advanced: true,
      card: "GV10",
    }),
  },
  events: {
    db: DB,
    policy: POLICY,
    json: JSON_OUT,
    owner: { ...OWNER, help: "names the actor person:<id> when --as is absent" },
    as: AS,
    level: LEVEL,
    member: MEMBER,
    after: flag({
      type: "string",
      label: "After seq",
      help: "only the events with a seq above this one",
      control: "number",
      defaultText: "every event",
      card: "E8.15a",
    }),
    "after-id": flag({
      type: "string",
      label: "After event",
      help: "only the events after the one with this id among those you may see: a page cursor naming no seq, which a server under --noninterference takes",
      control: "text",
      advanced: true,
      card: "GV31",
    }),
    attestations: flag({
      type: "boolean",
      label: "Whose act",
      help: "beside each event, how its actor was verified: the method, a delegated act told apart, the source where the event states it",
      control: "toggle",
      card: "TW4",
    }),
    ...CLIENT_OPTIONS,
  },
  retain: {
    ...ITEM_ACTOR_OPTIONS,
    scope: SCOPE("the scope to sweep, as a user-sourced member of it"),
  },
  lint: {
    ...ITEM_ACTOR_OPTIONS,
    scope: SCOPE("the scope to lint, as a member of it"),
  },
  simulate: {
    db: DB,
    policy: {
      ...POLICY,
      label: "Baseline policy",
      help: "the baseline: a preset or a policy file",
    },
    json: JSON_OUT,
    workload: flag({
      type: "string",
      label: "Workload",
      help: "a recorded workload: {id, actors, steps}",
      control: "file",
      defaultText: "empty",
    }),
    candidate: flag({
      type: "string",
      label: "Candidate",
      help: "the policy to compare with: a preset or a policy file",
      control: "choice",
      choices: ["strict", "medium", "permissive"],
      defaultText: "the baseline",
    }),
    ...CLIENT_OPTIONS,
  },
  policy: {
    policy: POLICY,
    json: JSON_OUT,
    ...CLIENT_OPTIONS,
  },
  // Card GV32b: who governs is governed.
  "policy history": {
    db: DB,
    policy: POLICY,
    json: JSON_OUT,
    owner: { ...OWNER, help: "names the actor person:<id> when --as is absent" },
    as: AS,
    level: LEVEL,
    member: MEMBER,
    "audit-scope": AUDIT_SCOPE,
    ...CLIENT_OPTIONS,
  },
  // Card E2.20: policy as code.
  "policy test": {
    policy: {
      ...POLICY,
      help: "the policy the cases run against: a preset or a policy file",
      defaultText: "the suite's own policy, else the workspace's",
      card: "E2.20",
    },
    json: JSON_OUT,
    ...CLIENT_OPTIONS,
  },
  "policy diff": {
    policy: {
      ...POLICY,
      label: "Baseline policy",
      help: "the baseline the candidate is diffed against: a preset or a policy file",
      card: "E2.20",
    },
    candidate: flag({
      type: "string",
      label: "Candidate",
      help: "the policy diffed against the baseline: a preset or a policy file",
      control: "choice",
      choices: ["strict", "medium", "permissive"],
      card: "E2.20",
    }),
    ceiling: flag({
      type: "string",
      label: "Ceiling",
      help: "the policy the candidate must stay within: a preset or a policy file",
      control: "choice",
      choices: ["strict", "medium", "permissive"],
      defaultText: "the baseline",
      card: "E2.20",
    }),
    json: JSON_OUT,
    ...CLIENT_OPTIONS,
  },
  // Card TW6: a person's twin profile, read as the actor.
  "twin profile": {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    at: { ...AT, label: "Judge validity windows at" },
    person: flag({
      type: "string",
      label: "Person",
      help: "whose profile: person:<id>",
      control: "scope",
      defaultText: "the actor",
      card: "TW6",
    }),
    budget: flag({
      type: "string",
      label: "Budget",
      help: "the most characters of content the profile holds",
      control: "number",
      defaultText: "8000",
      card: "TW6",
    }),
    ...CLIENT_OPTIONS,
  },
  // Card TW8: the person confirms a guess as their own statement.
  "twin confirm": {
    ...ITEM_ACTOR_OPTIONS,
    check: flag({
      type: "boolean",
      label: "Check only",
      help: "the decision a confirmation would get now: nothing written, no event",
      control: "toggle",
      card: "TW8",
    }),
  },
  // Card TW19: the voice profile, the person's own.
  "twin voice": {
    ...ITEM_ACTOR_OPTIONS,
    file: flag({
      type: "string",
      label: "Profile file",
      help: "write: the voice profile as JSON {greetings, sign_off, length, formality, habits, avoid, exemplars}",
      control: "file",
      card: "TW19",
    }),
    sample: flag({
      type: "string",
      multiple: true,
      label: "Sample files",
      help: "write: a file of your own sent mail, repeatable; its id, which an exemplar cites, is its name without the extension",
      control: "list",
      card: "TW19",
    }),
    intent: flag({
      type: "string",
      label: "Intent",
      help: "prompt: what the draft is to say",
      control: "text",
      card: "TW19",
    }),
    thread: flag({
      type: "string",
      label: "Thread file",
      help: "prompt: a file holding the thread the draft answers",
      control: "file",
      card: "TW19",
    }),
    audience: flag({
      type: "string",
      label: "Audience",
      help: "prompt: whose greeting the voice uses",
      control: "choice",
      choices: ["team", "contact", "other"],
      defaultText: "other",
      card: "TW19",
    }),
    draft: flag({
      type: "string",
      label: "Draft file",
      help: "label: a file holding the draft's body",
      control: "file",
      card: "TW19",
    }),
    to: flag({
      type: "string",
      label: "To",
      help: "label: who the draft goes to, a principal id",
      control: "text",
      card: "TW19",
    }),
    model: flag({
      type: "string",
      label: "Model",
      help: "label: the model that wrote the draft, provider/model-id",
      control: "text",
      card: "TW19",
    }),
    "hide-label": flag({
      type: "boolean",
      label: "Hide the label",
      help: "label: hide the AI label, only on a draft to yourself alone",
      control: "toggle",
      advanced: true,
      card: "TW19",
    }),
  },
  // Card TW13: ask a person's twin, read as the actor.
  "twin ask": {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    at: { ...AT, label: "Judge validity windows at" },
    ...CLIENT_OPTIONS,
  },
  // Card TW14: the owner's record of what was told to whom.
  "twin disclosures": {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    item: flag({
      type: "string",
      label: "Item id",
      help: "only this item's rows: who was told it, when and under which grant",
      control: "text",
      card: "TW14",
    }),
    ...CLIENT_OPTIONS,
  },
  // Card TW17: the twin responder: an ask's evidence, and an answer submitted.
  "twin answer": {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    reply: flag({
      type: "string",
      label: "The answer's prose",
      help: "the prose composed from the ask's evidence, each claim citing its item id as [<item_id>]; without it, the evidence and the prompt are shown",
      control: "text",
      card: "TW17",
    }),
    model: flag({
      type: "string",
      label: "The model that wrote it",
      help: "provider/model-id, named in the answer's stamp; required with --reply",
      control: "text",
      card: "TW17",
    }),
    check: flag({
      type: "boolean",
      label: "Check only",
      help: "the citation check, the label and the stamp: nothing recorded, nothing given",
      control: "toggle",
      card: "TW17",
    }),
    supersedes: flag({
      type: "string",
      label: "Supersedes",
      help: "the record id of the latest answer to this ask, which this one replaces (one answer per ask otherwise)",
      control: "text",
      card: "TW17",
    }),
    ...CLIENT_OPTIONS,
  },
  // Card TW16: ask a person directly, and list the questions asked.
  "twin ask-person": ITEM_ACTOR_OPTIONS,
  "twin asks": ITEM_ACTOR_OPTIONS,
  // Card TW18: the person's review-first marks. One parse config for list, mark and unmark.
  "twin hold": {
    ...ITEM_ACTOR_OPTIONS,
    facet: flag({
      type: "string",
      label: "Facet",
      help: "mark: hold every answer whose ask's evidence holds a fact of this facet",
      control: "choice",
      choices: [...FACETS],
      card: "TW18",
    }),
    asker: flag({
      type: "string",
      label: "Asker",
      help: "mark: hold every answer to this asker, a principal id such as person:sam",
      control: "text",
      card: "TW18",
    }),
    all: flag({
      type: "boolean",
      label: "Every answer",
      help: "mark: hold every answer of your twin",
      control: "toggle",
      card: "TW18",
    }),
  },
  // Card TW18: the answers held for the person. One parse config for list, release, edit and decline.
  "twin held": {
    ...ITEM_ACTOR_OPTIONS,
    answer: flag({
      type: "string",
      label: "New prose",
      help: "edit: the answer in your words, each claim citing its item id as [<item_id>]",
      control: "text",
      card: "TW18",
    }),
    model: flag({
      type: "string",
      label: "Model of the edit",
      help: "edit: the model that wrote the new prose, when one did",
      control: "text",
      defaultText: "the held answer's own",
      advanced: true,
      card: "TW18",
    }),
    // Not --reason: the TUI's guard keeps that name for a decision's own field, as review's --note.
    note: flag({
      type: "string",
      label: "Reason",
      help: "decline: why, in your words; the event records it and the asker is never shown it",
      control: "text",
      card: "TW18",
    }),
    "reviewed-version": flag({
      type: "string",
      label: "Reviewed version",
      help: "the version of the answer you reviewed: a decision on any other version is refused",
      control: "number",
      defaultText: "the current version, unpinned",
      card: "TW18",
    }),
  },
  // Card TW18: the asker's deliveries.
  "twin delivered": ITEM_ACTOR_OPTIONS,
  // Card TW9: the twin interview, typed by the person.
  "twin interview": {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    question: flag({
      type: "string",
      label: "Question",
      help: "with --answer: answer this one question (role, team, skills, ...) and stop",
      control: "choice",
      choices: INTERVIEW_QUESTIONS,
      card: "TW9",
    }),
    answer: flag({
      type: "string",
      multiple: true,
      label: "Answer",
      help: "with --question: your answer, verbatim; repeatable, one entry each, for a list",
      control: "list",
      card: "TW9",
    }),
    seen: flag({
      type: "string",
      label: "Seen",
      help: "with --question: the earlier answer you saw this one replaces, <item-id>@<version> or none; nothing is written if it moved",
      control: "text",
      advanced: true,
      card: "TW9",
    }),
    list: flag({
      type: "boolean",
      label: "List",
      help: "list the questions with the answers your profile holds, and write nothing",
      control: "toggle",
      card: "TW9",
    }),
    again: flag({
      type: "boolean",
      label: "Ask again",
      help: "ask the answered questions too; a new answer replaces the earlier one",
      control: "toggle",
      card: "TW9",
    }),
    candidate: flag({
      type: "boolean",
      label: "Hold as candidates",
      help: "hold each answer as a candidate for you to accept, instead of landing it active",
      control: "toggle",
      advanced: true,
      card: "TW9",
    }),
    "dry-run": flag({
      type: "boolean",
      label: "Dry run",
      help: "show the questions only: no log is opened and nothing is written",
      control: "toggle",
      card: "TW9",
    }),
    ...CLIENT_OPTIONS,
  },
  scopes: {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    ...CLIENT_OPTIONS,
  },
  export: {
    db: DB,
    policy: POLICY,
    owner: { ...OWNER, help: "names the actor person:<id> when --as is absent" },
    as: AS,
    level: LEVEL,
    member: MEMBER,
    ...CLIENT_OPTIONS,
    out: flag({
      type: "string",
      label: "Out",
      help: "write the bundle to this file",
      control: "file",
      defaultText: "stdout",
      card: "E9.8",
    }),
    recipient: flag({
      type: "string",
      multiple: true,
      label: "Encrypt to",
      help: "encrypt with age to this public key (age1...); repeatable",
      control: "list",
      card: "E9.8",
    }),
    "passphrase-file": flag({
      type: "string",
      label: "Passphrase file",
      help: "encrypt with age and the passphrase on this file's first line",
      control: "file",
      card: "E9.8",
    }),
    subject: flag({
      type: "string",
      label: "Subject",
      help: "a subject access export: the subject's own id (person:<id>), also the actor; needs --out, and prints the closure report of derived items",
      control: "text",
      card: "E9.16",
    }),
    portable: flag({
      type: "boolean",
      label: "Portable only",
      help: "keep the provided and observed rows only: leave out what a model inferred, anyone else made, or adoption found in a store and you never took up",
      control: "toggle",
      card: "TW31",
    }),
    explain: flag({
      type: "boolean",
      label: "Explain what is left out",
      help: "with --portable: list each row left out, with its class, why, and for an adopted memory the step that makes it yours",
      control: "toggle",
      card: "TW31",
    }),
  },
  import: {
    ...STORE_OPTIONS,
    ...ACTOR_OPTIONS,
    ...CLIENT_OPTIONS,
    claude: flag({
      type: "string",
      label: "Claude memory list",
      help: "instead of a bundle, a memory list Claude showed you, pasted as text",
      control: "file",
      card: "E9.8",
    }),
    scope: {
      ...SCOPE("write every row there"),
      defaultText: "each row's own scope; for --claude, the importer's person scope",
    },
    confidence: flag({
      type: "string",
      label: "Confidence",
      help: "--claude only: each memory's confidence, 0 to 1",
      control: "number",
      defaultText: "0.7",
      card: "E9.8",
    }),
    identity: flag({
      type: "string",
      multiple: true,
      label: "Identity files",
      help: "an age identity file to decrypt with; repeatable",
      control: "list",
      card: "E9.8",
    }),
    "passphrase-file": flag({
      type: "string",
      label: "Passphrase file",
      help: "the passphrase to decrypt with, on the file's first line",
      control: "file",
      card: "E9.8",
    }),
  },
  erase: {
    person: flag({
      type: "string",
      label: "Person",
      help: "the person scope to erase, person:<id>",
      control: "scope",
      card: "E9.14",
    }),
    handover: flag({
      type: "string",
      multiple: true,
      label: "Hand over",
      help: "a role scope and its successor, role:<name>=<principal>; repeatable",
      control: "list",
      card: "E9.14",
    }),
    store: STORE_KIND,
    root: ROOT,
    owner: OWNER,
    "import-valid-from": IMPORT_VALID_FROM,
    policy: { ...POLICY, help: "the policy the offboarding runs under" },
    db: { ...DB, help: "the event log; it must exist" },
    as: { ...AS, help: "who offboards: a user-sourced member of the person scope" },
    level: LEVEL,
    member: {
      ...MEMBER,
      help: "a scope the actor belongs to; repeatable: the person scope and every role handed over",
    },
    receipt: flag({
      type: "string",
      label: "Receipt file",
      help: "write a signed, content-free receipt of the erasure to this file",
      control: "file",
      card: "E9.14",
    }),
    key: flag({
      type: "string",
      label: "Private key",
      help: "the operator's Ed25519 private key (PEM) the receipt is signed with",
      control: "file",
      card: "E9.14",
    }),
    reclaim: flag({
      type: "boolean",
      label: "Reclaim the log",
      help: "SQLite only: after erasing, secure_delete, VACUUM and a truncating checkpoint, so no erased byte stays in the log's file",
      control: "toggle",
      card: "E9.14",
    }),
    json: JSON_OUT,
  },
  "who-can-read": {
    ...ITEM_ACTOR_OPTIONS,
    scope: SCOPE("a scope, asked about by the read matrix, instead of an item"),
  },
  serve: {
    ...STORE_OPTIONS,
    ...AUTH_OPTIONS,
    host: HOST,
    port: flag({
      type: "string",
      label: "Port",
      help: "the port to listen on",
      control: "number",
      defaultText: "7313",
    }),
    as: { ...AS, label: "Viewer", help: "the viewer the inspector shows", defaultText: "none" },
    level: LEVEL,
    member: MEMBER,
    "stats-reader": STATS_READER,
    noninterference: flag({
      type: "boolean",
      label: "Noninterference",
      help: "answer without the declared fields that can change without moving a decision (no seq, no chain head); refuse a request naming a log position",
      control: "toggle",
      advanced: true,
      card: "GV31",
    }),
    retrieval: RETRIEVAL(
      "index (the default): every guard (POST /guard) finds its candidates by the plane's text index, a stated word match over the asker's scopes, each item's matched words in its explanation (term:<word>, or term#<n>, the word's place in the question, for an item whose content may be sealed); store: by the store's own search, which wants every word of the question; reads are the same under both",
    ),
    durability: DURABILITY(
      "how the log commits: full (the default) survives a power loss, on Postgres only if the server syncs (fsync and full_page_writes on); normal (SQLite synchronous NORMAL, Postgres synchronous_commit off) survives an application crash, not a power loss; engram doctor states the mode",
    ),
    "guard-batch": GUARD_BATCH(
      "on, <max_wait_ms> or <max_wait_ms>,<max_size> (defaults 2 and 32): guards that arrive together are decided on one read snapshot outside the log's lock and committed in one transaction, each answered only once its read event has committed; reads are unchanged",
    ),
    "guard-admission": GUARD_ADMISSION(
      "off, or <queue>[/<share>],<rate a second>[/<burst>],<wait ms>: at most <queue> guards held at once and <share> of them one actor's, each actor's guards paced by a token bucket, a guard that waited past <wait ms> refused; a refusal is an empty context with engram/guard/overloaded or engram/guard/rate, nothing recorded, counted by engram guard stats",
    ),
    // Card GV32b: who is shown every recorded policy and membership change.
    "audit-scope": AUDIT_SCOPE,
    "audience-keys": AUDIENCE_KEYS(
      "under --insecure-loopback only: the key file whose active keys' actors a guard's audience ids resolve to (it authenticates nothing); a server with credentials resolves an audience from them",
    ),
  },
  // Card GV36: engram serve's workspace and credential flags, and the gateway's own.
  gateway: {
    ...STORE_OPTIONS,
    ...AUTH_OPTIONS,
    upstream: flag({
      type: "string",
      label: "Upstream",
      help: "the base URL of the OpenAI-compatible server the guarded request goes to; https, or http on loopback; its key is read from $ENGRAM_GATEWAY_UPSTREAM_KEY",
      control: "text",
      defaultText: "$ENGRAM_GATEWAY_UPSTREAM",
      card: "GV36",
    }),
    mode: flag({
      type: "string",
      label: "Mode",
      help: "annotate (the default) passes the reply, its citations checked; strict gives the whole reply when each sentence cites a released item (not that the item supports it), else withholds it",
      control: "choice",
      choices: ["annotate", "strict"],
      defaultText: "annotate",
      card: "GV36",
    }),
    host: HOST,
    port: flag({
      type: "string",
      label: "Port",
      help: "the port to listen on",
      control: "number",
      defaultText: "7315",
      card: "GV36",
    }),
    as: {
      ...AS,
      label: "Asker",
      help: "under --insecure-loopback only: who every request asks as",
      defaultText: "person:<owner>",
    },
    level: LEVEL,
    member: MEMBER,
    "deadline-ms": flag({
      type: "string",
      label: "Guard deadline",
      help: "the milliseconds each guard may take, 0 to 60000: one cut short releases less, never more, and the reply's headers say so",
      control: "number",
      defaultText: "50",
      card: "GV36",
    }),
    k: flag({
      type: "string",
      label: "Items at most",
      help: "the most items a guard releases to the model, 1 to 100",
      control: "number",
      defaultText: "10",
      advanced: true,
      card: "GV36",
    }),
    "upstream-timeout-ms": flag({
      type: "string",
      label: "Upstream timeout",
      help: "the longest the upstream may stay silent, before its reply and within it, in milliseconds, at most 300000",
      control: "number",
      defaultText: "300000",
      advanced: true,
      card: "GV36",
    }),
    noninterference: flag({
      type: "boolean",
      label: "Noninterference",
      help: "guard without the counts that can change without moving a decision: the memory tag then carries no filtered count (card GV31)",
      control: "toggle",
      advanced: true,
      card: "GV36",
    }),
    "guard-admission": GUARD_ADMISSION(
      "off, or <queue>[/<share>],<rate a second>[/<burst>],<wait ms>, admission control of the guards, as engram serve's: one refused is 503 (the queue or the wait) or 429 (its asker's rate or share) with Retry-After, no memory released and the upstream not called",
    ),
    durability: DURABILITY(
      "how the log commits: full (the default) survives a power loss, on Postgres only if the server syncs (fsync and full_page_writes on); normal survives an application crash, not a power loss",
    ),
    "audience-keys": AUDIENCE_KEYS(
      "under --insecure-loopback only: the key file whose active keys' actors an x-engram-audience header's ids resolve to (it authenticates nothing)",
    ),
  },
  mcp: {
    ...STORE_OPTIONS,
    as: { ...AS, help: "the one actor every tool call is made as, with source model" },
    level: LEVEL,
    member: MEMBER,
    ...CLIENT_OPTIONS,
    ...AUTH_OPTIONS,
    http: flag({
      type: "string",
      label: "Transport: HTTP port",
      help: "serve streamable HTTP on 127.0.0.1:<port> instead of stdio",
      control: "number",
      defaultText: "stdio",
    }),
    // Card GV23's fix pass: as engram serve's, for the sessions of --http with credentials.
    "stats-reader": STATS_READER,
    noninterference: flag({
      type: "boolean",
      label: "Noninterference",
      help: "answer every route without the declared fields that can change without moving a decision (no seq, no chain head), over stdio or --http; refuse a request naming a log position and the tools that read the whole log",
      control: "toggle",
      advanced: true,
      card: "GV31",
    }),
    retrieval: RETRIEVAL(
      "index (the default): memory_guard finds its candidates by the plane's text index, a stated word match over the actor's scopes, each item's matched words in its explanation; store: by the store's own search, which wants every word of the question; other tools are the same under both; with --server give it to engram serve",
    ),
    durability: DURABILITY(
      "how the log this process opens commits: full survives a power loss, on Postgres only if the server syncs (fsync and full_page_writes on), normal an application crash only; with --server give it to engram serve",
    ),
    "guard-batch": GUARD_BATCH(
      "on, <max_wait_ms> or <max_wait_ms>,<max_size>: memory_guard calls that arrive together are decided on one read snapshot and committed together; other tools are unchanged; with --server give it to engram serve",
    ),
    "guard-admission": GUARD_ADMISSION(
      "with --http: off, or <queue>[/<share>],<rate a second>[/<burst>],<wait ms>, admission control of memory_guard across the sessions, as engram serve's; over stdio no guard is refused",
    ),
    // Card GV32b: who memory_policy_history shows every recorded change.
    "audit-scope": AUDIT_SCOPE,
    "audience-keys": AUDIENCE_KEYS(
      "over stdio, or --http under --insecure-loopback: the key file whose active keys' actors memory_guard's audience ids resolve to (it authenticates nothing); over --http with credentials they resolve from those; with --server give it to engram serve",
    ),
    ...MCP_OFFERS,
  },
  // Card E8.19: every flag of `engram mcp` but its transport and credentials, each carried
  // into the entry as given (mcp-install.ts's CARRIED; a test keeps the two lists equal),
  // and the installer's own; --json prints the installer's report.
  "mcp install": {
    ...STORE_OPTIONS,
    as: {
      ...AS,
      help: "the one actor the server acts as, with source model",
      defaultText: "person:<the OS user name>",
      card: "E8.19",
    },
    level: LEVEL,
    member: { ...MEMBER, card: "E8.19" },
    ...CLIENT_OPTIONS,
    ...MCP_OFFERS,
    // Card GV31's fix pass: carried into the harness's entry, as engram mcp takes it.
    noninterference: flag({
      type: "boolean",
      label: "Noninterference",
      help: "the entry launches engram mcp --noninterference: every route answered without the declared fields that can change without moving a decision, the tools that read the whole log refused",
      control: "toggle",
      advanced: true,
      card: "GV31",
    }),
    // Card GV5: carried into the harness's entry, as engram mcp takes it.
    retrieval: RETRIEVAL(
      "the entry launches engram mcp --retrieval with this value; without it memory_guard finds its candidates by the plane's text index all the same",
    ),
    // Card GV6: carried into the harness's entry, as engram mcp takes them.
    durability: DURABILITY("the entry launches engram mcp --durability with this mode"),
    "guard-batch": GUARD_BATCH(
      "the entry launches engram mcp --guard-batch with this value: memory_guard calls decided on one read snapshot and committed together",
    ),
    // Card GV32b: carried into the harness's entry, as engram mcp takes it.
    "audit-scope": AUDIT_SCOPE,
    // Card GV34: carried into the harness's entry, as engram mcp takes it.
    "audience-keys": AUDIENCE_KEYS(
      "the entry launches engram mcp --audience-keys with this file: memory_guard's audience ids resolve to its active keys' actors",
    ),
    ...MCP_INSTALL_OWN,
  },
  hook: {
    db: DB,
    policy: POLICY,
    root: {
      ...ROOT,
      multiple: true as const,
      label: "Store roots",
      help: "a store root file tools may not touch; repeatable",
      control: "list" as const,
    },
    protect: flag({
      type: "string",
      multiple: true,
      label: "Protected files",
      help: "a file no tool may touch, with its -wal, -shm, -journal and .lease files; repeatable",
      control: "list",
    }),
    as: {
      ...AS,
      help: "who the block events are recorded as",
      defaultText: "agent:claude-code, or agent:codex",
    },
    ...EXPORT_OPTIONS,
    ...CLIENT_OPTIONS,
  },
  "hook install": {
    db: DB,
    policy: POLICY,
    root: {
      ...ROOT,
      multiple: true as const,
      label: "Store roots",
      help: "a store root the hook guards, written absolute into the entry; repeatable",
      control: "list" as const,
      card: "E8.17",
    },
    protect: flag({
      type: "string",
      multiple: true,
      label: "Protected files",
      help: "a file the hook guards, written absolute into the entry; repeatable",
      control: "list",
      card: "E8.17",
    }),
    as: {
      ...AS,
      help: "who the hook records its block events as",
      defaultText: "agent:claude-code, or agent:codex",
      card: "E8.17",
    },
    user: flag({
      type: "boolean",
      label: "User settings",
      help: "install into the user's settings (~/.claude/settings.json, $CODEX_HOME/hooks.json), not the project's",
      control: "toggle",
      card: "E8.17",
    }),
    project: flag({
      type: "string",
      label: "Project folder",
      help: "the project whose .claude/settings.json or .codex/hooks.json takes the entry",
      control: "file",
      defaultText: "the current folder",
      card: "E8.17",
    }),
    ...EXPORT_OPTIONS,
    ...CLIENT_OPTIONS,
  },
  key: {
    keys: { ...AUTH_OPTIONS.keys, help: "the key file" },
    as: flag({ type: "string", label: "Acting as", help: "the key's actor", control: "text" }),
    level: LEVEL,
    member: MEMBER,
    source: flag({
      type: "string",
      label: "Source",
      help: "the provenance of what the key writes",
      control: "choice",
      choices: PROVENANCE_KINDS,
      card: "E8.12",
    }),
    expires: flag({
      type: "string",
      label: "Expires",
      help: "when the key stops being accepted",
      control: "time",
      card: "E8.12",
    }),
    delegate: flag({
      type: "boolean",
      label: "For delegated acts",
      help: "mark the key for an agent's delegated governance acts (engram mcp's ENGRAM_AUTHORITY_TOKEN); user-sourced; its events are attested as delegated",
      control: "toggle",
      advanced: true,
      card: "E8.18",
    }),
    "minted-plan": flag({
      type: "string",
      label: "Made by an agent on a plan",
      control: "text",
      help: "the plan an agent made this key on for its person (engram_key_create with as_person); every act with the key is then attested delegated, named with this plan and a notice to the person",
      advanced: true,
      card: "TW62",
    }),
    json: JSON_OUT,
  },
  "log verify": {
    db: { ...DB, help: "the event log; read only, nothing is migrated" },
    key: flag({
      type: "string",
      label: "Public key",
      help: "the operator's Ed25519 public key (PEM), pinned: a checkpoint signed under any other fails",
      control: "file",
      card: "E1.6",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log; repeatable; the log must extend it",
      control: "list",
      card: "E1.6",
    }),
    projection: flag({
      type: "boolean",
      label: "Projection",
      control: "toggle",
      help: "rebuild the projection from the events into a temporary copy and name the first difference from the stored one, instead of the chain",
      card: "GV3",
    }),
    segment: flag({
      type: "string",
      multiple: true,
      label: "Cut files",
      help: "a rollup or segment file engram log rollup or seal wrote; repeatable, segments in order; checked against the log, or alone when there is none",
      control: "list",
      card: "GV18",
    }),
    json: JSON_OUT,
  },
  "log rollup": {
    db: { ...DB, help: "the event log; it must exist" },
    key: flag({
      type: "string",
      label: "Private key",
      help: "the operator's Ed25519 private key (PEM) the rollup's checkpoint is signed with; required",
      control: "file",
      card: "GV18",
    }),
    out: flag({
      type: "string",
      label: "Folder",
      help: "the existing folder the rollup file is written to, as a new file",
      control: "file",
      card: "GV18",
    }),
    through: flag({
      type: "string",
      label: "Through seq",
      help: "roll up to this seq, both ends included (default the log's head)",
      control: "text",
      advanced: true,
      card: "GV18",
    }),
    entries: flag({
      type: "string",
      label: "Entries a file",
      help: "read events one file holds at most, 2 to 50000 (default 50000); a longer range makes several files",
      control: "text",
      advanced: true,
      card: "GV68",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log; repeatable; the log must extend it",
      control: "list",
      card: "GV18",
    }),
    json: JSON_OUT,
  },
  "log seal": {
    db: { ...DB, help: "the event log; it must exist" },
    policy: { ...POLICY, help: "the policy whose erasure mode is read: only shred seals content" },
    entries: flag({
      type: "string",
      label: "Entries a file",
      help: "chain entries one file holds at most, 2 to 50000 (default 50000); a longer range makes several files",
      control: "text",
      advanced: true,
      card: "GV68",
    }),
    key: flag({
      type: "string",
      label: "Private key",
      help: "the operator's Ed25519 private key (PEM) the segment's checkpoint is signed with; required",
      control: "file",
      card: "GV18",
    }),
    out: flag({
      type: "string",
      label: "Folder",
      help: "the existing folder the segment file is written to, as a new file",
      control: "file",
      card: "GV18",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log; repeatable; the log must extend it",
      control: "list",
      card: "GV18",
    }),
    json: JSON_OUT,
  },
  "log rebuild": {
    db: { ...DB, help: "the event log; it must exist" },
    policy: {
      ...POLICY,
      help: "the policy whose erasure mode decides whether the operator key is needed",
    },
    full: flag({
      type: "boolean",
      label: "From every event",
      control: "toggle",
      help: "replay every event, loading no snapshot",
      card: "GV19",
    }),
    fast: flag({
      type: "boolean",
      label: "Fast",
      control: "toggle",
      help: "check a snapshot by its boundary, anchor, checkpoint and the entries after it, without walking the chain before it",
      advanced: true,
      card: "GV19",
    }),
    json: JSON_OUT,
  },
  "log checkpoint": {
    db: { ...DB, help: "the event log; it must exist" },
    key: flag({
      type: "string",
      label: "Private key",
      help: "the operator's Ed25519 private key (PEM); without it the checkpoint is unsigned",
      control: "file",
      card: "E1.6",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log; repeatable; the log must extend it",
      control: "list",
      card: "E1.6",
    }),
    out: flag({
      type: "string",
      label: "Write it to",
      help: "also write the checkpoint to this file, to keep outside the log",
      control: "file",
      card: "E1.6",
    }),
    json: JSON_OUT,
  },
  // Card OKP: the operator key file (ADR 0051), made and rotated.
  "operator-key create": {
    out: flag({
      type: "string",
      label: "Write it to",
      help: "the new key file: it must not exist, nor lie in the log's folder or a repository",
      control: "file",
      card: "OKP",
    }),
    db: { ...DB, help: "the log the key will wrap: the key file may not lie in its folder" },
    json: JSON_OUT,
  },
  "operator-key rotate": {
    db: { ...DB, help: "the event log whose keys are rewrapped; it must exist" },
    "operator-key": flag({
      type: "string",
      label: "Current operator key",
      help: "the key file the log's keys are wrapped under now",
      control: "file",
      defaultText: "$ENGRAM_OPERATOR_KEY",
      card: "OKP",
    }),
    out: flag({
      type: "string",
      label: "New key file",
      help: "where a new operator key is written: it must not exist, nor lie in the log's folder or a repository",
      control: "file",
      card: "OKP",
    }),
    to: flag({
      type: "string",
      label: "Existing key file",
      help: "an existing operator key file to rotate to instead of --out, so every log under the old key moves to one key",
      control: "file",
      card: "OKP",
    }),
    as: flag({
      type: "string",
      label: "Recorded as",
      help: "the principal the rotation's event names",
      control: "text",
      defaultText: "operator",
      card: "OKP",
    }),
    json: JSON_OUT,
  },
  "audit export": {
    from: flag({
      type: "string",
      label: "From",
      help: "the window's start: events at or after it are counted",
      control: "time",
      card: "E9.15",
    }),
    to: flag({
      type: "string",
      label: "To",
      help: "the window's end: events before it are counted",
      control: "time",
      card: "E9.15",
    }),
    key: flag({
      type: "string",
      label: "Private key",
      help: "the operator's Ed25519 private key (PEM) the report is signed with",
      control: "file",
      card: "E9.15",
    }),
    out: flag({
      type: "string",
      label: "Write it to",
      help: "write the signed report to this file; else it is printed",
      control: "file",
      card: "E9.15",
    }),
    db: { ...DB, help: "the event log; read only, it must exist" },
    policy: { ...POLICY, help: "the policy whose hash the report names and the oracle judges by" },
    declare: flag({
      type: "string",
      label: "Declared actors",
      help: "a JSON array of actors (id, level, memberships) the oracle judges readers as; without it no oracle count",
      control: "file",
      card: "E9.15",
    }),
    as: { ...AS, help: "a viewer: count only the events it may see", defaultText: "the whole log" },
    level: { ...LEVEL, help: "the viewer's level", defaultText: "the viewer's own level" },
    member: {
      ...MEMBER,
      help: "a scope the viewer belongs to; repeatable",
      defaultText: "the viewer's own scope",
    },
  },
  "audit verify": {
    report: flag({
      type: "string",
      label: "Report",
      help: "the signed report audit export wrote",
      control: "file",
      card: "E9.15",
    }),
    key: flag({
      type: "string",
      label: "Public key",
      help: "the operator's Ed25519 public key (PEM), pinned; without it the verdict is at best UNSIGNED",
      control: "file",
      card: "E9.15",
    }),
    db: { ...DB, help: "the event log; read only, nothing is migrated" },
    policy: { ...POLICY, help: "the policy the report was issued under" },
    declare: flag({
      type: "string",
      label: "Declared actors",
      help: "a JSON array of actors (id, level, memberships) the report was exported with",
      control: "file",
      card: "E9.15",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log (log checkpoint --out); repeatable; the log must extend it",
      control: "list",
      card: "E9.15",
    }),
    as: { ...AS, help: "the viewer the report was issued for", defaultText: "the whole log" },
    level: { ...LEVEL, help: "the viewer's level", defaultText: "the viewer's own level" },
    member: {
      ...MEMBER,
      help: "a scope the viewer belongs to; repeatable",
      defaultText: "the viewer's own scope",
    },
    json: JSON_OUT,
  },
  "audit ropa": {
    policy: { ...POLICY, help: "the policy the record is read from" },
    db: {
      ...DB,
      help: "an event log to count the items of each level in; read only, it must exist",
      defaultText: "none: the policy only",
    },
    json: JSON_OUT,
  },
  "verify-receipt": {
    receipt: flag({
      type: "string",
      label: "Receipt",
      help: "the signed receipt engram erase --receipt wrote",
      control: "file",
      card: "E9.14",
    }),
    key: flag({
      type: "string",
      multiple: true,
      label: "Trusted keys",
      help: "an Ed25519 public key (PEM) the receipt and the log's checkpoints count under; repeatable: give a rotation's old and new keys; without one the verdict is at best unchecked",
      control: "list",
      card: "E9.14",
    }),
    checkpoint: flag({
      type: "string",
      multiple: true,
      label: "Held checkpoints",
      help: "a checkpoint kept outside the log (log checkpoint --out); repeatable; the log must extend it",
      control: "list",
      card: "E9.14",
    }),
    db: { ...DB, help: "the event log; read only, nothing is migrated" },
    policy: { ...POLICY, help: "the policy the offboarding ran under" },
    store: { ...STORE_KIND, help: "the store to reread" },
    root: { ...ROOT, help: "the store folder to reread; read only" },
    owner: OWNER,
    json: JSON_OUT,
  },
  doctor: {
    db: { ...DB, help: "the event log to check; doctor never creates one" },
    policy: { ...POLICY, help: "the policy to load and validate" },
    root: {
      ...ROOT,
      help: "a store folder: readable, and its memories adopted on an in-memory log",
    },
    json: JSON_OUT,
    host: { ...HOST, help: "the host engram serve would bind", card: "E8.12" },
    upstream: flag({
      type: "string",
      label: "Gateway upstream",
      help: "the upstream engram gateway would call: whether anything answers there, asked with no key",
      control: "text",
      defaultText: "$ENGRAM_GATEWAY_UPSTREAM",
      advanced: true,
      card: "GV36",
    }),
    "rehash-models": flag({
      type: "boolean",
      label: "Rehash local models",
      help: "hash each local model's weights again, even when the sidecar of its last check vouches for them",
      control: "toggle",
      advanced: true,
      card: "TW48",
    }),
    disclosure: flag({
      type: "boolean",
      label: "Declared list",
      help: "print the declared list of card GV31: per route, each field that may still depend on what the asker may not read, what --noninterference does with it, and why",
      control: "toggle",
      advanced: true,
      card: "GV31",
    }),
    durability: DURABILITY(
      "the durability mode to state as a surface given --durability would open the log: full (the default) or normal; read back from the connection",
    ),
    ...AUTH_OPTIONS,
  },
  discover: {
    home: flag({
      type: "string",
      label: "Home folder",
      help: "the home whose harness folders are walked: ~/.claude and ~/.codex",
      control: "file",
      defaultText: "this user's home",
      card: "E9.10",
    }),
    project: flag({
      type: "string",
      multiple: true,
      label: "Project folders",
      help: "a project folder walked for CLAUDE.md, AGENTS.md and rules files; repeatable",
      control: "list",
      defaultText: "the current folder",
      card: "E9.10",
    }),
    root: {
      ...ROOT,
      multiple: true as const,
      label: "Store roots",
      help: "a configured store root: a file inside one is adopted through the plane, not counted as outside; repeatable",
      control: "list" as const,
      card: "E9.10",
    },
    json: JSON_OUT,
  },
  // Card TW21: one parse config for scan and stage, as key's subcommands.
  ingest: {
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
    ...CLIENT_OPTIONS,
    format: flag({
      type: "string",
      label: "Format",
      help: "read only sources of this format; by default each file's shape decides",
      control: "choice",
      choices: READER_NAMES,
      defaultText: "each file's shape",
      card: "TW21",
    }),
    scope: {
      ...SCOPE("the person scope the rows go to"),
      defaultText: "the actor's person scope",
    },
    since: flag({
      type: "string",
      label: "Since",
      help: "stage only records written at or after this time",
      control: "time",
      card: "TW21",
    }),
    "min-chars": flag({
      type: "string",
      label: "Shortest prompt",
      help: "stage only prompts of at least this many characters",
      control: "number",
      defaultText: "12",
      card: "TW21",
    }),
    confidence: flag({
      type: "string",
      label: "Confidence",
      help: "each staged row's confidence, 0 to 1",
      control: "number",
      defaultText: "0.7",
      card: "TW21",
    }),
    "dry-run": flag({
      type: "boolean",
      label: "Dry run",
      help: "print what a stage would write, each prompt's first line with its file and place; nothing staged",
      control: "toggle",
      card: "TW21",
    }),
    "allow-outside": flag({
      type: "boolean",
      label: "Allow files outside the harness folders",
      help: "also stage session files outside Claude Code's, Codex's and pi's own folders, after checking them",
      control: "toggle",
      advanced: true,
      card: "TW21",
    }),
    me: flag({
      type: "string",
      multiple: true,
      label: "You in the sources",
      help: "an id a mail, calendar or chat source names you by: an address, a Slack member id, a display name; repeatable",
      control: "list",
      defaultText: "none: only single-user sources are yours",
      card: "TW22",
    }),
    "include-received": flag({
      type: "boolean",
      label: "Include what others wrote",
      help: "also stage other people's mail, events and messages, as external (never grantable), after you confirm you may record them; every shipped policy but medium-trust denies an external row in a person scope",
      control: "toggle",
      advanced: true,
      card: "TW22",
    }),
    yes: flag({
      type: "boolean",
      label: "Confirmed",
      help: "stage --include-received: you confirm you may record what others wrote, so it is not asked on stdin",
      control: "toggle",
      advanced: true,
      card: "TW22",
    }),
    git: flag({
      type: "string",
      label: "Git repository",
      help: "stage: the person's own commit messages as import, and counts of their commits per folder and year as tool; no file content",
      control: "file",
      card: "TW23",
    }),
    email: flag({
      type: "string",
      multiple: true,
      label: "Commit address",
      help: "stage --git: an author address that is the person's; repeatable",
      control: "list",
      defaultText: "the repository's user.email",
      card: "TW23",
    }),
    reviews: flag({
      type: "string",
      label: "Review comments file",
      help: "stage: the person's own review comments from a file of gh api's JSON output, as import",
      control: "file",
      card: "TW23",
    }),
    login: flag({
      type: "string",
      multiple: true,
      label: "Review login",
      help: "stage --reviews: a login that is the person's; repeatable; required with --reviews",
      control: "list",
      card: "TW23",
    }),
    "include-others": flag({
      type: "boolean",
      label: "Include others' comments",
      help: "stage --reviews: also stage colleagues' comments, as external",
      control: "toggle",
      advanced: true,
      card: "TW23",
    }),
  },
  tui: {
    line: flag({
      type: "boolean",
      label: "Line mode",
      help: "the plain CLI with prompts, for screen readers (card E8.15e); also ENGRAM_TUI_LINE=1",
      control: "toggle",
      card: "E8.15e",
    }),
    "no-color": flag({
      type: "boolean",
      label: "No colour",
      help: "no colour escape at all; also NO_COLOR",
      control: "toggle",
      card: "E8.15b",
    }),
    "high-contrast": flag({
      type: "boolean",
      label: "High contrast",
      help: "no hue, only bold and underline; also ENGRAM_TUI_CONTRAST=high",
      control: "toggle",
      card: "E8.15b",
    }),
    ascii: flag({
      type: "boolean",
      label: "ASCII",
      help: "ASCII box drawing and symbols; also ENGRAM_TUI_ASCII=1",
      control: "toggle",
      card: "E8.15b",
    }),
    "reduced-motion": flag({
      type: "boolean",
      label: "Reduced motion",
      help: "no animation; also ENGRAM_TUI_MOTION=reduce",
      control: "toggle",
      card: "E8.15b",
    }),
    "no-mouse": flag({
      type: "boolean",
      label: "No mouse",
      help: "leave the mouse to the terminal; also ENGRAM_TUI_MOUSE=0",
      control: "toggle",
      card: "E8.15b",
    }),
    quiet: flag({
      type: "boolean",
      label: "Quiet",
      help: "do not print the session's commands on quit",
      control: "toggle",
      card: "E8.15b",
    }),
    "no-saved": flag({
      type: "boolean",
      label: "Ignore the saved workspace",
      help: "neither read nor write <home>/.engram/tui.json this session",
      control: "toggle",
      card: "E8.15b",
    }),
    screen: flag({
      type: "string",
      label: "Open on",
      help: "home, workspace, first-run or a command's name",
      control: "text",
      defaultText: "Home, or first run when the workspace is not usable yet",
      card: "E8.15b",
    }),
    ...CLIENT_OPTIONS,
    ...STORE_OPTIONS,
    as: AS,
    level: LEVEL,
    member: MEMBER,
  },
} satisfies Record<string, Record<string, OptionSpec>>;

/** The subset of `options` named, in that order. */
const pick = <O extends Record<string, OptionSpec>, K extends keyof O & string>(
  o: O,
  keys: readonly K[],
): Pick<O, K> => Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<O, K>;

/** The options without the keys named. */
const omit = <O extends Record<string, OptionSpec>, K extends keyof O & string>(
  o: O,
  keys: readonly K[],
): Omit<O, K> =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k as K))) as Omit<O, K>;

const handler =
  (load: () => Promise<(args: string[], io: Io) => Promise<number>>) =>
  async (args: string[], io: Io) =>
    (await load())(args, io);

// One handler per first word, so the specs that share a word share it.
const H = {
  read: handler(async () => (await import("./commands.ts")).readCommand),
  guard: handler(async () => (await import("./commands.ts")).guardCommand),
  write: handler(async () => (await import("./commands.ts")).writeCommand),
  check: handler(async () => (await import("./commands.ts")).checkCommand),
  promote: handler(async () => (await import("./commands.ts")).promoteCommand),
  supersede: handler(async () => (await import("./commands.ts")).supersedeCommand),
  grants: handler(async () => (await import("./commands.ts")).grantsCommand),
  review: handler(async () => (await import("./commands.ts")).reviewCommand),
  consent: handler(async () => (await import("./commands.ts")).consentCommand),
  withhold: handler(async () => (await import("./commands.ts")).withholdCommand),
  pause: handler(async () => (await import("./commands.ts")).pauseCommand),
  resume: handler(async () => (await import("./commands.ts")).resumeCommand),
  notices: handler(async () => (await import("./commands.ts")).noticesCommand),
  explain: handler(async () => (await import("./commands.ts")).explainCommand),
  events: handler(async () => (await import("./commands.ts")).eventsCommand),
  retain: handler(async () => (await import("./commands.ts")).retainCommand),
  lint: handler(async () => (await import("./commands.ts")).lintCommand),
  simulate: handler(async () => (await import("./commands.ts")).simulateCommand),
  policy: handler(async () => (await import("./commands.ts")).policyCommand),
  scopes: handler(async () => (await import("./commands.ts")).scopesCommand),
  export: handler(async () => (await import("./commands.ts")).exportCommand),
  import: handler(async () => (await import("./commands.ts")).importCommand),
  erase: handler(async () => (await import("./erase.ts")).eraseCommand),
  whoCanRead: handler(async () => (await import("./commands.ts")).whoCanReadCommand),
  twin: handler(async () => (await import("./commands.ts")).twinCommand),
  serve: handler(async () => (await import("./serve.ts")).serveCommand),
  gateway: handler(async () => (await import("./gateway.ts")).gatewayCommand),
  mcp: handler(async () => (await import("./mcp.ts")).mcpCommand),
  hook: handler(async () => (await import("./hook.ts")).hookCommand),
  key: handler(async () => (await import("./key.ts")).keyCommand),
  operatorKey: handler(async () => (await import("./operator-key.ts")).operatorKeyCommand),
  doctor: handler(async () => (await import("./doctor.ts")).doctorCommand),
  discover: handler(async () => (await import("./discover.ts")).discoverCommand),
  ingest: handler(async () => (await import("./ingest.ts")).ingestCommand),
  log: handler(async () => (await import("./log.ts")).logCommand),
  audit: handler(async () => (await import("./audit.ts")).auditCommand),
  verifyReceipt: handler(async () => (await import("./erase.ts")).verifyReceiptCommand),
  tui: handler(async () => (await import("./tui/main.ts")).tuiCommand),
};

/**
 * The workspace's flags as `writes` takes them: the server is the effective
 * one, --server else ENGRAM_SERVER_URL, as connect picks it (the lead's
 * decision in the E8.15a review); the TUI's workspace passes its flags
 * through this.
 */
export const workspaceFlags = (
  ws: Values,
  env: Readonly<Record<string, string | undefined>>,
): Values => ({ ...ws, server: ws.server ?? (env[SERVER_URL_ENV] || undefined) });

/** Whether a store folder or a server is named, by the form or the workspace. */
const touchesStore = (v: Values, ws: Values) =>
  [v.root, v.store, v.server, ws.root, ws.store, ws.server].some((x) => x !== undefined);

const PLANE_EXITS = {
  usage: { code: 2, when: "usage: a bad flag or argument, or a 501 naming a card" },
  error: { code: 1, when: "an error: a log it cannot use, a server that does not answer" },
};

// The variables each kind of command reads. A command that calls the plane
// goes through connect: --server or ENGRAM_SERVER_URL, ENGRAM_TOKEN to a
// server, and in process the workspace's log (ENGRAM_DB_URL) and the
// decision export (ENGRAM_OTLP_URL, ENGRAM_EXPORT_JSONL, card E8.13).
/**
 * The default log is <home>/.engram/engram.db; main.ts finds the home with
 * os.homedir(), which reads HOME, else USERPROFILE on Windows (finding E8.15a-13).
 */
const HOME_ENV = ["HOME", "USERPROFILE"] as const;
const PLANE_ENV = [
  "ENGRAM_DB_URL",
  // Card OKP: the operator key file, read by every workspace the opener opens.
  "ENGRAM_OPERATOR_KEY",
  // Card GV59d3: off, and the opener's stores read every file before every read.
  "ENGRAM_STORE_STAMPS",
  "ENGRAM_SERVER_URL",
  "ENGRAM_TOKEN",
  "ENGRAM_OTLP_URL",
  "ENGRAM_EXPORT_JSONL",
  ...HOME_ENV,
] as const;
/** engram serve opens its own workspace and calls no server. */
const SERVE_ENV = [
  "ENGRAM_DB_URL",
  "ENGRAM_OPERATOR_KEY",
  "ENGRAM_STORE_STAMPS",
  "ENGRAM_OTLP_URL",
  "ENGRAM_EXPORT_JSONL",
  ...HOME_ENV,
] as const;

// engram key reads and writes its key file only: a bad file or flag is usage.
const KEY_ERROR = { code: 1, when: "an error writing the key file" };
const KEY_USAGE = { code: 2, when: "usage, including a key file it cannot read or parse" };

const ITEM: PositionalSpec = { name: "itemId", label: "Item", required: true, picker: "item" };
/**
 * A request's item, or none when a batch filter names the requests (card
 * TW24's review): the form then runs the batch's plan and its confirm step;
 * the command's own checks still refuse neither or both.
 */
const BATCH_ITEM: PositionalSpec = { ...ITEM, required: false };
/** A batch's plan alone (card TW24): a filter and no --confirm, which writes nothing. */
const batchPlanOnly = (v: Values) =>
  ["batch", "source", "facet", "kind"].some((k) => typeof v[k] === "string") &&
  typeof v.confirm !== "string";

/**
 * Every command, in the order of HELP's commands list. A command a later
 * card adds is one more entry here, and its handler in H.
 */
export const REGISTRY: readonly CommandSpec[] = [
  {
    name: "read",
    title: "Read and explain",
    usage: "read [query]",
    summary: "read through the plane and explain every returned item",
    listed: true,
    group: "memory",
    positionals: [{ name: "query", label: "Query", required: false, variadic: true }],
    options: omit(OPTIONS.read, ["item"]),
    parse: OPTIONS.read,
    allowPositionals: true,
    helpSection: [],
    listedIn: ["store", "actor", "export"],
    exitCodes: [{ code: 0, when: "done" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    // With a store folder the read adopts it, and as its owner first sweeps
    // the owner's retention (docs/design/tui.md 8.5); a server may have one.
    writes: (v, ws) => (touchesStore(v, ws) ? "state" : "audit"),
    env: PLANE_ENV,
    handler: H.read,
  },
  {
    // The name's words and the positional make the command line: read --item <id>.
    name: "read --item",
    title: "Read one item",
    usage: "read --item <id>",
    summary: "read one item by its id and explain it, if the actor may read it",
    listed: true,
    group: "memory",
    positionals: [ITEM],
    options: omit(OPTIONS.read, ["item"]),
    parse: OPTIONS.read,
    allowPositionals: true,
    helpSection: [
      "read --item options:",
      "  --item <id>                 one item by its id instead of a query (card E8.14's route):",
      "                              the item and its explanation if the actor may read it,",
      "                              nothing otherwise; one read event, after the same sweep and",
      "                              adoption as a read, with read's options and output",
      "  --purpose <purpose>         one of the policy's purposes.list (card GV10), on a read or a",
      "                              read by id: your clearance for it, which its reach caps; an",
      "                              item above it is out of your reach, never counted",
      "  --full-check                read every file of the store first, on a read or a read by id,",
      "                              whatever its stamp says; without it, the files that may have",
      "                              changed and a share of the rest ($ENGRAM_STORE_STAMPS=off",
      "                              reads every file before every read)",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "done" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: (v, ws) => (touchesStore(v, ws) ? "state" : "audit"),
    env: PLANE_ENV,
    handler: H.read,
  },
  {
    // Card GV1: the guard call, reached from the read screen (G), since Home is full.
    name: "guard",
    title: "Guard a question",
    usage: "guard <question>",
    summary: "what the actor may be told before a model is asked: the first k items, timed",
    listed: true,
    home: false,
    group: "memory",
    positionals: [{ name: "question", label: "Question", required: true, variadic: true }],
    options: OPTIONS.guard,
    allowPositionals: true,
    helpSection: [
      "guard options:",
      "  <question>                  as you would ask it; to ask the one word stats, which is the",
      "                              command after this one: engram guard -- stats",
      "  --k <1..100>                the most admitted items returned (default 10), each explained,",
      "                              with the id of the one read event recorded (card GV1); no sweep",
      "                              or adoption runs first",
      "  --retrieval <index|store>   in process only: how the items are found (cards GV5, GV67).",
      "                              index, the default: by the plane's text index, the question's",
      "                              words one by one, common words aside, the most words held",
      "                              first. store: by the store's own search, which wants every",
      "                              word of the question, or without a store the plane's match of",
      "                              any word or part of one, ranked as engram read ranks",
      `  --candidate <id>            repeatable, at most ${GUARD_CANDIDATES_MAX}: the item ids your own retriever (a`,
      "                              vector database the plane never sees) found, in its order; the",
      "                              guard matches nothing itself and returns only those the actor",
      "                              may read, in that order, an id it may not read dropped as one",
      "                              never held (card GV40); run the retriever inside your own trust",
      "                              boundary, since it has seen what the actor may not read",
      "  --timings                 in process only: each stage's time on this machine; no served",
      "                              answer carries them, since they grow with the whole log",
      "  --deadline-ms <0..60000>    the time the whole call may take, from its start (card GV7):",
      "                              it bounds the wait for the log's lock, the fetch's size on",
      "                              the text index, and the rank, never the filter; a lock not",
      "                              taken in time prints that nothing was decided or recorded, and",
      "                              a call cut short says where, with how many it ranked of those",
      "                              it fetched",
      "  --purpose <purpose>         one of the policy's purposes.list (card GV10): your clearance",
      "                              for it, which its reach caps; refused (exit 1) when not listed",
      "  --audience <id,...>         who will see or hear the answer (card GV34), comma-separated or",
      `                              repeated, at most ${GUARD_AUDIENCE_MAX}: only what you and every one of them`,
      "                              may read is returned, at the lowest clearance among you; each id",
      "                              is resolved from the workspace's credentials, and one it cannot",
      "                              resolve refuses the guard (exit 1), whichever id it was",
      "  --audience-keys <file>      in process only: the key file an --audience id resolves from",
      "                              (its active keys' actors; it authenticates nothing)",
    ],
    // The shared headings keep main's lists (the registry test); the options block names them.
    listedIn: [],
    exitCodes: [{ code: 0, when: "done" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    // A guard appends one read event and adopts nothing, whatever the store flags.
    writes: () => "audit",
    env: PLANE_ENV,
    handler: H.guard,
  },
  {
    // Card GV23: the operator's view of a running server's guards, reached from the serve screen (S).
    name: "guard stats",
    title: "Guard statistics",
    usage: "guard stats",
    summary: "a running server's guard times per stage, the cold paths apart: the operator's",
    listed: true,
    home: false,
    group: "surfaces",
    positionals: [],
    options: OPTIONS["guard stats"],
    allowPositionals: true,
    helpSection: [
      "guard stats options (card GV23):",
      "  --server <url>              the running server whose statistics to print (engram serve",
      "                              keeps them in process while it runs; in process, this",
      "                              command's own process, which served no guard)",
      "  per stage (resolve, fetch, filter, rank, record, the plane's whole call, the served",
      "  time) the guards counted and the buckets holding p50 and p99, the first guard after",
      "  start apart, each surface's count, and the guards that released nothing by reason;",
      "  bucketed times and counts only, never an exact time, never per actor, scope or item.",
      "  A server with credentials answers only the actors its --stats-reader flag names",
      "  (engram serve, engram mcp --http); a reader sees every asker's guard counts and stage",
      "  buckets, so trust one as a reader of the decision export",
      "  stats takes no words: with more (engram guard stats for release) or after --",
      "  (engram guard -- stats) the words are a guard's question",
      "  --slo                       the warm guards against card GV2's proposed level as its",
      "                              table sets them (served p50 and p99 against the level,",
      "                              each stage's p50 against its share): observed service",
      "                              times, not the registered measurement",
      "  --budget <file>             with --slo: the budget file (default",
      "                              research/configs/perf-budget.json)",
    ],
    helpAfter: "guard",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "shown" },
      { code: 1, when: "a server that does not answer, or refuses the call (not a stats reader)" },
      { code: 2, when: "usage, including a budget file that does not load" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.guard,
  },
  {
    name: "write",
    title: "Write a memory",
    usage: "write",
    summary: "write one item through the plane's write gate",
    listed: true,
    group: "memory",
    positionals: [],
    options: OPTIONS.write,
    allowPositionals: false,
    helpSection: [
      "write options:",
      "  --content <text>            the item's content",
      "  --file <item.json>          a JSON item; the flags and defaults fill the fields it leaves out",
      "  --id <uuidv7>  --scope <scope>  --class <episodic|semantic>",
      "  --confidence <0..1>  --valid-from <iso>  --valid-to <iso>",
      "  --facet <facet> --key <key>  a twin profile fact {facet, key, value: the content}, checked",
      "                              before it is sent (card TW6), written as a keyed write (card",
      "                              TW7): it closes the slot's open fact of a single-valued key at",
      "                              its start, or adds beside a list's; the same value writes nothing",
      "  --replaces <id>             with --facet: a fact of a list-valued slot to close; repeatable",
      "  --keep-both                 with --facet: a plain write beside the slot's facts, closing nothing",
      "  a replaced fact's grants are not carried: its grantee reads nothing of the slot now, and the",
      "  old value at a past --at through the closed fact's grant; an unchanged value exits 0",
      "  the plane records a write as source user by the acting principal, whatever the item claims",
    ],
    listedIn: ["store", "actor", "export"],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny, ask or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.write,
  },
  {
    name: "check",
    title: "Check a write",
    usage: "check",
    summary: "the decision a write would get now: nothing stored, no event",
    listed: true,
    group: "memory",
    positionals: [],
    options: OPTIONS.check,
    allowPositionals: false,
    helpSection: [
      "check options:",
      "  the write, store and actor options above: the decision engram write would get with",
      "  the same flags now, from the same gate; nothing is stored and no event is appended;",
      "  the write is decided again when it is made. exit 1 on deny or ask",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "the write would be allowed" },
      { code: 1, when: "it would be denied or asked, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.check,
  },
  {
    name: "promote",
    title: "Promote an item",
    usage: "promote <itemId>",
    summary: "promote an item through the plane's promotion gate",
    listed: true,
    group: "memory",
    positionals: [ITEM],
    options: OPTIONS.promote,
    allowPositionals: true,
    helpSection: [
      "promote options:",
      "  --to <scope>                the target scope: the item's own or a wider one",
      "  --review                    approve as a reviewer: a member of the target who does not own the item;",
      "                              or, as its owner, accept a semantic candidate in your own person scope (ADR 0049)",
      "  the plane records the promoter as source user; exit 1 on deny, or on ask when the target needs review",
      "  limit: the CLI does not authenticate. --as and --member are taken as given, so the",
      "  distinct-actor and reviewer rules hold only as far as this single-user machine does;",
      "  a promotion with --review is only as trustworthy as the machine it ran on",
    ],
    listedIn: ["store", "actor", "export"],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny, ask or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.promote,
  },
  {
    name: "supersede",
    title: "Supersede",
    usage: "supersede <itemId>",
    summary: "propose end dates for the versions an item supersedes; apply accepted ones",
    listed: true,
    group: "memory",
    positionals: [ITEM],
    options: OPTIONS.supersede,
    allowPositionals: true,
    helpSection: [
      "supersede options:",
      "  --accept <id>               apply the proposed close of this ancestor: one write of a new",
      "                              version through the write gate; repeatable. Without it, the plan only",
      "  the plan names the head of the item's chain and, for each ancestor the actor may read, a",
      "  close (valid_to set to the item's valid_from) or a review flag; nothing is retired, and an",
      "  id with no proposed close refuses the call before anything is written; exit 1 on an",
      "  unresolved chain or a write the gate did not allow",
    ],
    listedIn: ["store", "actor"],
    exitCodes: [
      { code: 0, when: "the chain resolves and every accepted close was allowed" },
      { code: 1, when: "an unresolved chain, a write the gate did not allow, or an error" },
      PLANE_EXITS.usage,
    ],
    // The plan alone writes nothing; each --accept is a write through the gate.
    writes: (v) => (Array.isArray(v.accept) && v.accept.length > 0 ? "state" : "none"),
    env: PLANE_ENV,
    handler: H.supersede,
  },
  {
    name: "grants",
    title: "Grants on an item",
    usage: "grants <itemId>",
    summary: "add or remove grants on an item, as its owner",
    listed: true,
    group: "memory",
    positionals: [ITEM],
    // Card TW12: --facet and --confirm are the facet grant's, below.
    options: omit(OPTIONS.grants, ["facet", "confirm", "revoke", "include-closed"]),
    parse: OPTIONS.grants,
    allowPositionals: true,
    helpSection: [
      "grants options:",
      "  <itemId>                    the item; only its owner, user-sourced, may change its grants",
      "  --add <to>[,class=<class>][,mode=<mode>][,expires=<iso>]",
      "                              add a grant: who it is for (person:sam, agent:claude-code/*),",
      "                              the class it covers, read or read_write (default read), and",
      "                              when it expires, a UTC date or time; repeatable",
      "  --remove <grant>            remove a grant, written as for --add, exactly as the item",
      "                              carries it; repeatable",
      "  with the store and actor options above; one governed change, decided by the plane",
      "  and recorded as one event; exit 1 on deny",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.grants,
  },
  {
    // Card TW12. The name's words and the positional make the command line:
    // grants --facet <facet>, as read --item <id>.
    name: "grants --facet",
    title: "Grant a facet",
    usage: "grants --facet <facet>",
    summary: "add or remove a grant on every fact of a twin facet you own, after a plan",
    listed: true,
    // Home at 120x40 is full; the palette reaches it.
    home: false,
    group: "memory",
    positionals: [{ name: "facet", label: "Facet", required: true }],
    options: omit(OPTIONS.grants, ["facet"]),
    parse: OPTIONS.grants,
    allowPositionals: true,
    helpSection: [
      "grants --facet options (card TW12):",
      "  --facet <facet>             every fact of this twin facet you own, instead of an item:",
      "                              identity, expertise, projects, people, decisions,",
      "                              preferences, tone, boundaries or employment",
      "  --add, --remove             as for grants; a grant's class is semantic unless given",
      "  --revoke <holder>           instead: remove every grant to this holder on each fact,",
      "                              whatever its expiry, class or mode",
      "  --include-closed            also the facet's closed facts (a value a later one replaced),",
      "                              each marked closed; without it, the facet as it stands now",
      "  --confirm <code>            act on the plan of this code: one grant change per planned",
      "                              fact, each its own event, each refused if the fact changed",
      "                              since the plan; refused whole when the plan's code moved",
      "  without --confirm, the plan alone: each fact it will change and each it cannot, with",
      "  the rule, and its code; nothing is written. A fact filed later is never granted by it;",
      "  exit 1 on a refused fact or a changed plan",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "a plan printed, or every planned fact granted" },
      { code: 1, when: "a planned fact refused, a changed plan, or an error" },
      PLANE_EXITS.usage,
    ],
    // The plan alone writes nothing; the confirmed act is one grant change per fact.
    writes: (v) => (typeof v.confirm === "string" ? "state" : "none"),
    env: PLANE_ENV,
    handler: H.grants,
  },
  {
    name: "review list",
    title: "Approval queue",
    usage: "review",
    summary: "the approval queue: list its requests, approve or reject one",
    listed: true,
    // On Home since card TUI-W (an owner's and a reviewer's daily queue); Promote also reaches it (A).
    group: "memory",
    positionals: [],
    options: omit(OPTIONS.review, ["to", "note", "reviewed-version", "confirm"]),
    parse: OPTIONS.review,
    allowPositionals: true,
    helpSection: [
      "review options (card E8.8; the approval queue of ADR 0053):",
      "  list                        every request on an item of a scope you may read as a member: its",
      "                              route, approvers, expiry and state, and whether you may decide it;",
      "                              nothing is appended",
      "  approve <itemId> --to <scope> [--reviewed-version <n>]",
      "                              approve the request into that scope: the promotion as a reviewer,",
      "                              decided by the promotion gate and the policy's route",
      "  reject <itemId> --note <text> [--to <scope>] [--reviewed-version <n>]",
      "                              refuse it: a held candidate is retired, a widening denied; the",
      "                              event records your note as its reason",
      "  list --batch <id> | --source <reader> | --facet <facet> | --kind <kind>",
      "                              only the pending requests on your own items of that ingest batch,",
      "                              reader, twin facet or provenance kind, after the batch's plan: counts",
      "                              by kind, the guard's and screen's holds first, what becomes",
      "                              grantable and what never can, each row's content (card TW24)",
      "  approve | reject (the same filter) [--note <text>]",
      "                              the batch's plan alone, and its code; nothing is written",
      "  ... --confirm <code>        act on the plan of this code: one promotion (approve) or one",
      "                              refusal (reject) per request, each its own event, each pinned to",
      "                              the version the plan showed, sent in parts of at most 500; a",
      "                              request closed since the plan is refused (engram/approval/closed);",
      "                              refused whole when the code moved",
      "  a twin's answer held for your review (card TW18) is listed as a held answer, with its",
      "  asker and its text's first line: engram twin held release, edit or decline decides it,",
      "  and reject declines it too",
      "  with the store and actor options above, as a user-sourced actor; --reviewed-version",
      "  pins the version you reviewed. exit 1 on deny, or a refusal not recorded. engram mcp",
      "  --review lists memory_approvals, memory_approve and memory_reject, made as source model;",
      "  engram mcp --server starts only when ENGRAM_TOKEN is a model-sourced key (--source model)",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.review,
  },
  {
    name: "review approve",
    title: "Approve a request",
    usage: "review approve <itemId>",
    summary: "approve a request of the queue: the promotion into its target as a reviewer",
    listed: false,
    home: false,
    group: "memory",
    positionals: [BATCH_ITEM],
    options: omit(OPTIONS.review, ["note"]),
    parse: OPTIONS.review,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (batchPlanOnly(v) ? "none" : "state"),
    env: PLANE_ENV,
    handler: H.review,
  },
  {
    name: "review reject",
    title: "Reject a request",
    usage: "review reject <itemId>",
    summary: "refuse a request of the queue, with a reason",
    listed: false,
    home: false,
    group: "memory",
    positionals: [BATCH_ITEM],
    options: OPTIONS.review,
    parse: OPTIONS.review,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "the refusal is recorded" },
      { code: 1, when: "the refusal is denied, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (batchPlanOnly(v) ? "none" : "retire"),
    env: PLANE_ENV,
    handler: H.review,
  },
  {
    name: "review answer",
    title: "Answer a question",
    usage: "review answer <itemId>",
    summary: "answer a question asked of you: a note granted to the asker, or a grant of an item",
    listed: false,
    home: false,
    group: "memory",
    positionals: [ITEM],
    options: OPTIONS["review answer"],
    allowPositionals: true,
    helpSection: [
      "review answer options (card TW16; a question asked of you, ADR 0053 as amended):",
      "  answer <itemId> --note <text> [--class semantic|episodic] [--expires <iso>]",
      "                              answer with a note: written as yours, as user, to your person",
      "                              scope through the write gate, and granted to the asker until",
      "                              --expires (30 days from now when absent; at most a year under the grant cap)",
      "  answer <itemId> --grant <item-id> [--expires <iso>]",
      "                              answer with a time-boxed grant of an item you hold (as grants)",
      "  either closes the question as answered; review reject <itemId> --note <reply> declines it,",
      "  the reply shown to the asker; you, as user, answer, grant or decline, or your agent for",
      "  you on a plan, recorded as its act (card TW62); exit 1 unless answered",
    ],
    helpAfter: "review list",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "answered" },
      { code: 1, when: "denied, the question closed meanwhile, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.review,
  },
  {
    name: "explain",
    title: "Explain a read",
    usage: "explain <readId>",
    summary: "the explanations a read recorded",
    listed: true,
    group: "memory",
    positionals: [{ name: "readId", label: "Read", required: true, picker: "read" }],
    options: omit(OPTIONS.explain, [
      "absent",
      "at",
      "store",
      "root",
      "import-valid-from",
      "guard",
      "k",
      "retrieval",
      "purpose",
    ]),
    parse: OPTIONS.explain,
    allowPositionals: true,
    helpSection: [
      "explain options:",
      "  --db <path|url>  --policy <preset|path>  and --as or --owner: only the reader may explain a read",
    ],
    listedIn: ["actor"],
    exitCodes: [
      { code: 0, when: "explained" },
      { code: 1, when: "another reader's read, an unknown read or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.explain,
  },
  {
    // Card E2.17. The name's words and the positional make the command line: explain --absent <id>.
    name: "explain --absent",
    title: "Why not this item",
    usage: "explain --absent <id> [query]",
    summary:
      "why an item is not in the read a query would make now: the first stage that kept it out",
    listed: true,
    // Reached from the item page and the read screen (n) and the palette; Home is full (E8.17).
    home: false,
    group: "memory",
    positionals: [ITEM, { name: "query", label: "Query", required: false, variadic: true }],
    options: omit(OPTIONS.explain, ["absent"]),
    parse: OPTIONS.explain,
    allowPositionals: true,
    helpSection: [
      "explain --absent options:",
      "  --absent <id> [query]       why the item is not in a read with the query (and --at, the time",
      "                              validity windows are judged at): the first stage that kept it",
      "                              out (match, status, ttl, validity, the rank cut), or that the read",
      "                              returns it. Answered only to an actor who may read the item by id;",
      "                              anyone else is refused as for an unknown id. It explains the log",
      "                              as it stands, before the sweep and adoption engram read runs with a",
      "                              store: a past-ttl item says ttl where read, after its sweep, counts",
      "                              it not active, and a store record not yet adopted is unknown. With",
      "                              the store flags read takes, the store's own search does the match.",
      "                              No sweep, no event; exit 1 when refused. engram mcp --why-not",
      "                              lists the same answer as the memory_why_not tool",
      "  --guard [--k <1..100>]      explain engram guard's answer to the query instead (card GV7):",
      "                              its own match (by whole words, so a word inside a longer word is",
      "                              no match, unless --retrieval store), the fetch's cut (fetch-cut),",
      "                              the cap's (cap-cut) and, on the core pipeline, its read limit's",
      "                              (rank-cut), from the guard's own decision, recorded nowhere; the",
      "                              guard explained has no deadline and no audience: an item only an",
      "                              audience kept out (card GV34) is answered as returned",
      "  --purpose <purpose>         one of the policy's purposes.list (card GV10): the read or guard",
      "                              explained is made for it, under your clearance for it; an item",
      "                              above that clearance is refused as an unknown id",
    ],
    helpAfter: "events",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "answered" },
      { code: 1, when: "refused, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.explain,
  },
  {
    name: "events",
    title: "Events",
    usage: "events",
    summary: "the events the actor may see, each with its decision, rule and reason",
    listed: true,
    group: "audit",
    positionals: [],
    options: OPTIONS.events,
    allowPositionals: false,
    helpSection: [
      "events options:",
      "  --after <seq>               only the events with a seq above this one (default every event)",
      "  --attestations              beside each event, whose act it was (POST /events/attestations):",
      "                              how its actor was verified (api key, token, delegated, self-asserted),",
      "                              unattested for an act no served surface recorded, the source where the",
      "                              event states it, and your own credential's id on your own acts",
      "  with --db, --policy and --as or --owner: the events naming a scope the actor may read",
      "  as a member, and those it made that name no scope, except a recorded membership change,",
      "  which is shown to the actor it changed and not to its recorder; an item is shown only as",
      "  a read would return it. The log must exist; nothing is appended",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.events,
  },
  {
    name: "consent list",
    title: "What is not recorded",
    usage: "consent",
    summary: "declare, list or withdraw an opt-out: what is not recorded in your scope",
    listed: true,
    // Home is full at 120x40: reached from the policy screen, as policy test and diff are.
    home: false,
    group: "policy",
    positionals: [],
    options: omit(OPTIONS.consent, ["topic", "source", "since", "until", "for", "except", "all"]),
    parse: OPTIONS.consent,
    allowPositionals: true,
    helpSection: [
      "consent options (card TW40; ADR 0052 and its amendment):",
      "  list [--scope <scope>]      the opt-outs of your person scope (or another you may read as a",
      "                              member): those you declared and the policy's own, each with",
      "                              whether its window holds now; nothing is appended",
      "  declare [--topic <words>] [--source <kind>] [--since <time>] [--until <time>]",
      "          [--for <duration>] [--except <topic>]... [--all]",
      "                              declare an opt-out for your own person scope, as its person",
      "                              acting as user: a write naming the topic, from the source or",
      "                              inside the window is refused (engram/write/consent); --until",
      "                              alone or --for alone is Incognito, do not record until then;",
      "                              --all covers every write; one gate event",
      "  withdraw <id>               withdraw an opt-out you declared, acting as user (your agent",
      "                              may for you, on a plan, a notice to you); one gate event",
      "  seen <id>                   mark your agent's declaration seen: an agent's opt-out of every",
      "                              write is a notice on the list until you do; one gate event",
      "  a topic matches whole words only: plurals, other forms and paraphrase get through",
      "  (salaries is not salary); an agent's declaration always ends, within 30 days",
      "  with the store and actor options above; exit 1 on deny",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed, or the declaration or withdrawal allowed" },
      { code: 1, when: "a list refused, a deny, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.consent,
  },
  {
    name: "consent declare",
    title: "Declare an opt-out",
    usage: "consent declare",
    summary: "declare an opt-out: a topic, a source or a window not to record",
    listed: false,
    home: false,
    group: "policy",
    positionals: [],
    options: omit(OPTIONS.consent, ["scope"]),
    parse: OPTIONS.consent,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.consent,
  },
  {
    name: "consent withdraw",
    title: "Withdraw an opt-out",
    usage: "consent withdraw <id>",
    summary: "withdraw an opt-out you declared",
    listed: false,
    home: false,
    group: "policy",
    positionals: [{ name: "id", label: "Opt-out id", required: true }],
    options: omit(OPTIONS.consent, [
      "scope",
      "topic",
      "source",
      "since",
      "until",
      "for",
      "except",
      "all",
    ]),
    parse: OPTIONS.consent,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.consent,
  },
  {
    name: "consent seen",
    title: "Mark an opt-out seen",
    usage: "consent seen <id>",
    summary: "mark your agent's declaration seen",
    listed: false,
    home: false,
    group: "policy",
    positionals: [{ name: "id", label: "Opt-out id", required: true }],
    options: omit(OPTIONS.consent, [
      "scope",
      "topic",
      "source",
      "since",
      "until",
      "for",
      "except",
      "all",
    ]),
    parse: OPTIONS.consent,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.consent,
  },
  {
    name: "withhold list",
    title: "What is held back",
    usage: "withhold",
    summary:
      "keep an item or a facet back from every reader but you, list what is held back, release it",
    listed: true,
    // Home is full at 120x40: reached from the twin profile screen.
    home: false,
    group: "policy",
    positionals: [],
    options: omit(OPTIONS.withhold, ["item", "facet", "sensitivity", "until", "for"]),
    parse: OPTIONS.withhold,
    allowPositionals: true,
    helpSection: [
      "withhold options (card TW11; ADR 0069):",
      "  list                        what you keep back in your person scope: each withhold and",
      "                              pause, whether it is in force now, and whose act it was;",
      "                              nothing is appended",
      "  set (--item <id> | --facet <facet>) [--sensitivity <level>]",
      "      [--until <time> | --for <duration>]",
      "                              keep an item, or every item of a facet, from every reader but",
      "                              you until the end or until you release it: a reader is then",
      "                              answered as for an item never shared with it; --sensitivity",
      "                              is normal (with an end), private (the default) or sensitive",
      "                              (no end, whatever grant exists); one gate event",
      "  release <id>                lift a withhold or a pause you set, acting as user (your agent",
      "                              may for you, on a plan, a notice to you); one gate event",
      "  engram withhold --item <id> is set; an agent's withhold ends within 30 days unless on a plan",
      "  with the store and actor options above; exit 1 on deny",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed, or the withhold or release allowed" },
      { code: 1, when: "a list refused, a deny, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.withhold,
  },
  {
    name: "withhold set",
    title: "Withhold an item or a facet",
    usage: "withhold set",
    summary: "keep an item or a facet back from every reader but you",
    listed: false,
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS.withhold,
    parse: OPTIONS.withhold,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.withhold,
  },
  {
    name: "withhold release",
    // The title and summary keep it below Promote in the palette's fuzzy order for --review.
    title: "Release what is held back",
    usage: "withhold release <id>",
    summary: "lift it: your own act",
    listed: false,
    home: false,
    group: "policy",
    positionals: [{ name: "id", label: "Withhold id", required: true }],
    options: omit(OPTIONS.withhold, ["item", "facet", "sensitivity", "until", "for"]),
    parse: OPTIONS.withhold,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.withhold,
  },
  {
    name: "pause",
    title: "Pause your twin",
    usage: "pause",
    summary: "pause your twin: every item of your person scope kept from every reader but you",
    listed: true,
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS.pause,
    allowPositionals: false,
    helpSection: [
      "pause options (card TW11):",
      "  [--until <time> | --for <duration>]",
      "                              keep every item of your person scope from every reader but you",
      "                              until you resume (engram resume) or until the end; a reader is",
      "                              answered as with no grant; an agent's pause always ends, within",
      "                              30 days; one gate event; exit 1 on deny",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.pause,
  },
  {
    name: "resume",
    title: "Resume your twin",
    usage: "resume",
    summary: "resume your paused twin; only you, acting as user, resume it",
    listed: true,
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS.resume,
    allowPositionals: false,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.resume,
  },
  {
    name: "notices list",
    title: "Your agent's acts",
    usage: "notices",
    summary:
      "the acts your agent made for you under your delegated authority, until you mark them seen",
    listed: true,
    // Home is full at 120x40: reached from the twin profile screen.
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS.notices,
    parse: OPTIONS.notices,
    allowPositionals: true,
    helpSection: [
      "notices options (card TW62):",
      "  list                        each act your agent made for you under your delegated",
      "                              authority that you have not seen: its id, the act, when, the",
      "                              plan it was made on and how many events it spans; nothing is",
      "                              appended",
      "  seen <id>                   mark a notice seen, as you acting as user: no plan, no",
      "                              delegation; an id that names no notice of yours is refused",
      "                              alike for another person's and for none; one gate event",
      "  with the store and actor options above; exit 1 on deny",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed, or the seen mark allowed" },
      { code: 1, when: "a list refused, a deny, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.notices,
  },
  {
    name: "notices seen",
    title: "Mark a notice seen",
    usage: "notices seen <id>",
    summary: "mark an act your agent made for you seen",
    listed: false,
    home: false,
    group: "policy",
    positionals: [{ name: "id", label: "Notice id", required: true }],
    options: OPTIONS.notices,
    parse: OPTIONS.notices,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.notices,
  },
  {
    name: "retain",
    title: "Retention sweep",
    usage: "retain",
    summary: "sweep one scope's retention: expired items retired, budgets enforced",
    listed: true,
    group: "policy",
    positionals: [],
    options: OPTIONS.retain,
    allowPositionals: false,
    helpSection: [
      "retain options:",
      "  --scope <scope>             the scope to sweep, as a user-sourced member of it; exit 1 if refused",
    ],
    listedIn: ["store", "actor", "export"],
    exitCodes: [
      { code: 0, when: "the sweep ran" },
      { code: 1, when: "refused, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "retire",
    env: PLANE_ENV,
    handler: H.retain,
  },
  {
    name: "lint",
    title: "Lint a scope",
    usage: "lint",
    summary: "run the policy's deterministic lints over a scope, each finding with its reason",
    listed: true,
    group: "policy",
    positionals: [],
    options: OPTIONS.lint,
    allowPositionals: false,
    helpSection: [
      "lint options:",
      "  --scope <scope>             the scope to lint, as a member of it; exit 1 on a finding or if refused",
    ],
    listedIn: ["store", "actor", "export"],
    exitCodes: [
      { code: 0, when: "clean" },
      { code: 1, when: "a finding, refused, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "audit",
    env: PLANE_ENV,
    handler: H.lint,
  },
  {
    name: "simulate",
    title: "Simulate a policy",
    usage: "simulate",
    summary: "replay a recorded workload under the policy and a candidate; compare them",
    listed: true,
    group: "policy",
    positionals: [],
    options: OPTIONS.simulate,
    allowPositionals: false,
    helpSection: [
      "simulate options:",
      "  --workload <workload.json>  a recorded workload: {id, actors, steps} (default empty)",
      "  --policy <preset|path>      the baseline policy (default medium)",
      "  --candidate <preset|path>   the policy to compare it with (default the baseline)",
      "  each policy replays the workload on a scratch log and store; the real log and store are",
      "  never read or written, and no model is called",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "compared" },
      { code: 1, when: "a workload the plane rejects, or an error" },
      { code: 2, when: "usage, including a workload file that is not JSON" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.simulate,
  },
  {
    name: "policy",
    title: "Policy in force",
    usage: "policy",
    summary: "the policy the workspace decides with, and its label",
    listed: true,
    group: "policy",
    positionals: [],
    options: OPTIONS.policy,
    allowPositionals: false,
    helpSection: [
      "policy options:",
      "  --policy <preset|path>      the policy to show (default medium)",
      "  --server <url>              instead, the policy that server decides with",
      "  printed as YAML a policy file may hold, under a comment naming it; --json for JSON.",
      "  No actor is needed and the log is not opened",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "shown" },
      { code: 1, when: "a server that does not answer, or refuses the call (no credential)" },
      { code: 2, when: "usage, including a policy file that does not load" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.policy,
  },
  {
    name: "policy test",
    title: "Test a policy",
    usage: "policy test",
    summary: "run a YAML suite of cases against a policy, each failure explained",
    listed: true,
    // Home at 120x40 is full; the policy screen reaches it, and the palette (card E2.20).
    home: false,
    group: "policy",
    positionals: [{ name: "file", label: "Suite file", required: true, picker: "file" }],
    options: OPTIONS["policy test"],
    allowPositionals: true,
    helpSection: [
      "policy test options (card E2.20):",
      "  <file>                      a YAML suite: actors and items by name, and cases, each a",
      "                              write or a read with the decision (and rule, status or check)",
      "                              it expects",
      "  --policy <preset|path>      the policy the cases run against (default the suite's own",
      "                              policy field, else the workspace's: medium, or the server's)",
      "  each case is judged by the write gate or the read filter alone; no log or store is read.",
      "  Starter suites: packages/core/policies/tests/ and packages/pi-package/profiles/tests/",
    ],
    helpAfter: "policy",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "every case passed" },
      { code: 1, when: "a case failed, or an error" },
      { code: 2, when: "usage, including a suite or a policy file that does not load" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.policy,
  },
  {
    name: "policy diff",
    title: "Diff a policy against a ceiling",
    usage: "policy diff",
    summary: "a structural diff of a candidate policy; fails when it widens the ceiling",
    listed: true,
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS["policy diff"],
    allowPositionals: false,
    helpSection: [
      "policy diff options (card E2.20):",
      "  --candidate <preset|path>   the policy diffed against the baseline (required)",
      "  --policy <preset|path>      the baseline (default medium; with --server, the server's)",
      "  --ceiling <preset|path>     the policy the candidate must stay within (default the baseline)",
      "  every write rule, read matrix row, retention rule and option that differs; then each",
      "  place the candidate allows more than the ceiling: a source, a lower floor, a class or a",
      "  level opened, review dropped, a ttl, budget or eviction a sweep keeps more under, a",
      "  weaker guard, trust option or drift, an opt-out or approval route dropped or opened.",
      "  The other lints and erasure are listed, never a widening",
    ],
    helpAfter: "policy test",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "within the ceiling" },
      { code: 1, when: "the candidate widens the ceiling, or an error" },
      { code: 2, when: "usage, including a policy file that does not load" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.policy,
  },
  {
    name: "policy history",
    title: "Policy and membership changes",
    usage: "policy history",
    summary: "the policy and membership changes the log recorded, each with its sha256s",
    listed: true,
    home: false,
    group: "policy",
    positionals: [],
    options: OPTIONS["policy history"],
    allowPositionals: false,
    helpSection: [
      "policy history options (card GV32b):",
      "  --as <id> --member <scope>  the viewer: a member of the audit scope sees every change, and",
      "                              the last recorded policy; anyone else its own membership changes",
      "  --audit-scope <scope>       the audit scope (default role:audit; engram serve and engram mcp",
      "                              take it too, and over --server the server's own applies)",
      "  each change names who started the process that recorded it and the policy's sha256 then: a",
      "  policy change (engram/policy/change) the old and new sha256, the policy's id and version; a",
      "  membership change (engram/membership/change) the actor, what was added and removed.",
      "  A governed workspace (engram serve, engram mcp, every plane command that appends an event)",
      "  records a policy change when it opens the log under a policy other than the last recorded;",
      "  a command that writes nothing, this one included, records none and leaves the last recorded",
      "  policy as it is. The last recorded policy is not what a running server decides under: when",
      "  --policy names another, a note gives both sha256s. engram serve records a membership change",
      "  when it rereads its key file (at each request presenting a key) or subjects file (at each",
      "  presenting a token), both at a guard naming an audience and every 60 seconds; a change made",
      "  and undone between two rereads leaves no event. The first governed open, and the first",
      "  reread, are the baseline. Appends no event",
    ],
    helpAfter: "policy diff",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed" },
      { code: 1, when: "an error, or a server that refuses the call" },
      { code: 2, when: "usage" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.policy,
  },
  {
    name: "export",
    title: "Export a bundle",
    usage: "export",
    summary: "write the actor's memories as a bundle (docs/bundle.md), optionally encrypted",
    listed: true,
    group: "data",
    positionals: [],
    // --subject is its own entry below (card E9.16), as read --item is read's.
    options: omit(OPTIONS.export, ["subject"]),
    parse: OPTIONS.export,
    allowPositionals: false,
    helpSection: [
      "engram export options (the bundle format: docs/bundle.md in the repository):",
      "  --db <path|url>  --policy <preset|path>  and --as or --owner: who exports",
      "  --out <file>                write the bundle there (default stdout)",
      "  --recipient <age1...>       encrypt with age to this public key; repeatable",
      "  --passphrase-file <file>    encrypt with age and the passphrase on its first line",
      "  --portable                  keep the provided and observed rows only (card TW31)",
      "  --explain                   with --portable: list each row left out, its class and why",
      "  the bundle holds every item of the actor's own person scope and the actor's own items",
      "  in the other scopes the read matrix lets it read, of every status, each with its events",
      "  and its portability class: provided (you wrote or imported it), observed (your own run",
      "  recorded it from a document or a tool), inferred (a model or a compaction wrote it),",
      "  external (anyone else's) or adopted (found in a store, never accepted or saved by you)",
    ],
    listedIn: ["actor"],
    exitCodes: [{ code: 0, when: "exported" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    // The bundle goes to stdout unless --out names a file; either way the
    // export is one read event of the actor's (docs/bundle.md), so never none.
    writes: (v) => (v.out !== undefined ? "file" : "audit"),
    env: PLANE_ENV,
    handler: H.export,
  },
  {
    // Card E9.16. The name's words and the positional make the command line:
    // export --subject <person>, as read --item <id>.
    name: "export --subject",
    title: "Subject access export",
    usage: "export --subject <person>",
    summary: "a person's own bundle, and a report of what was derived from it",
    listed: true,
    // Home at 120x40 is full; the palette reaches it.
    home: false,
    group: "data",
    positionals: [{ name: "person", label: "Subject", required: true }],
    // A subject access export keeps every class (card TW31).
    options: omit(OPTIONS.export, ["subject", "portable", "explain"]),
    parse: OPTIONS.export,
    allowPositionals: true,
    helpSection: [
      "export --subject options (card E9.16; on this machine only; never --server):",
      "  --subject person:<id>       the subject, who is also the actor (--as defaults to it); the",
      "                              export goes to nobody else",
      "  --out <file>                the bundle, as engram export writes it; required",
      "  with export's other options; stdout gets the report: the bundle's counts, the decisions",
      "  on it, and the items derived from it in other scopes, named where the subject may ask",
      "  for them by id, counted otherwise. Evidence for GDPR Articles 15 and 20, not a",
      "  certification",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "exported" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "file",
    env: PLANE_ENV,
    handler: H.export,
  },
  {
    name: "import",
    title: "Import a bundle",
    usage: "import <bundle>",
    summary: "bring a bundle, or a pasted Claude memory list, in as candidates",
    listed: true,
    group: "data",
    positionals: [{ name: "bundle", label: "Bundle", required: false, picker: "file" }],
    options: OPTIONS.import,
    allowPositionals: true,
    helpSection: [
      "engram import options:",
      "  <bundle>                    a bundle engram export wrote, plain or age encrypted",
      "  --claude <file>             instead, a memory list Claude showed you, pasted as text;",
      "                              each bullet, dated line or paragraph is one memory",
      "  --scope <scope>             write every row there (default each row's own scope; for",
      "                              --claude, the importer's person scope)",
      "  --confidence <0..1>         --claude only: each memory's confidence (default 0.7)",
      "  --identity <file>           an age identity file to decrypt with; repeatable",
      "  --passphrase-file <file>    the passphrase to decrypt with, on the file's first line",
      "  every row is a write by the import actor import:<importer>, its kind the least trusted",
      "  of the row's claim and import (a row never raises trust), owned by the importer, a",
      "  candidate (a retired row stays retired), with no grants and a new id; the gate decides",
      "  each row. Files over 64 MiB are refused. A candidate becomes active only through engram promote",
      "  --review: in your own person scope you accept it as its owner (ADR 0049); elsewhere a reviewer,",
      "  a user-sourced member of its scope other than its owner, approves it (ADR 0026). Prints",
      "  the id map; exit 1 if any row was denied",
    ],
    listedIn: ["store", "actor"],
    exitCodes: [
      { code: 0, when: "every row allowed" },
      { code: 1, when: "any row denied, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.import,
  },
  {
    name: "erase",
    title: "Erase a person",
    usage: "erase",
    summary: "offboard a person: hand over their roles, erase their person scope; a signed receipt",
    listed: true,
    // Home at 120x40 is full; the export screen reaches it, and the palette.
    home: false,
    group: "data",
    positionals: [],
    options: OPTIONS.erase,
    allowPositionals: false,
    helpSection: [
      "erase options (card E9.14; on this machine only; never --server):",
      "  --person <person:id>        the person scope to erase: every item, version and status; an",
      "                              id an older log holds with a broken character is given in",
      "                              double quotes, as JSON writes it (card GV72)",
      "  --handover <role>=<who>     a role scope the person holds and its successor; repeatable",
      "  --as <principal> [--level] [--member <scope>]...   who offboards: a user-sourced member",
      "                              of the person scope and of every role handed over",
      "  --receipt <file>            write a signed, content-free receipt of the erasure there,",
      "                              whole or not at all: refused before anything is erased when",
      "                              its folder does not exist or take a file, when it is a",
      "                              directory, a file that cannot be written, the log, its WAL",
      "                              or shared memory, or the --key file",
      "  --key <private.pem>         the operator's Ed25519 private key the receipt is signed with",
      "  --reclaim                   SQLite only: after the receipt is written, secure_delete,",
      "                              VACUUM and a truncating checkpoint, so no erased byte stays in",
      "                              the log's file; without it, or when it fails (the receipt",
      "                              stands, exit 1), a receipt under redaction verifies unchecked",
      "  --store, --root, --owner, --import-valid-from, --policy, --db   the workspace, as for",
      "                              write; a store is required and the log must exist",
      "  the plane decides (ADR 0010), and a deny erases nothing. A receipt names the subject by",
      "  a keyed hash, the counts, the chain head, the policy's sha256, a Merkle root over what",
      "  was redacted, the shredded key versions, the store by its kind and keyed root and, per",
      "  store, what it cannot prove; never content, an id, a name or a path. With --receipt the",
      "  log and the receipt's file are checked first: nothing is erased over a log that does",
      "  not verify or to a receipt file refused as above; a rename that fails after the erasure",
      "  names the temporary file holding the signed receipt",
      "  Once something is erased the report is printed, whatever fails after it. A later run",
      "  names what an earlier one left in the store, and its receipt names the offboardings",
      "  before it, so an erasure that lost its report or its receipt has both from the next run",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "erased, and the receipt written when asked" },
      {
        code: 1,
        when: "denied, nothing erased; erased, but the store failed to erase, sweep or put back something, or the receipt or the reclaim failed, which the report says; or an error, such as no log",
      },
      PLANE_EXITS.usage,
    ],
    writes: () => "erase",
    env: ["ENGRAM_DB_URL", "ENGRAM_OPERATOR_KEY", ...HOME_ENV],
    handler: H.erase,
  },
  {
    name: "who-can-read",
    title: "Who can read",
    usage: "who-can-read",
    summary: "who can read an item or a scope, each reader with the rule or grant admitting it",
    listed: true,
    group: "memory",
    positionals: [{ ...ITEM, required: false }],
    options: OPTIONS["who-can-read"],
    allowPositionals: true,
    helpSection: [
      "who-can-read options:",
      "  <itemId>                    the item asked about, or",
      "  --scope <scope>             a scope, by the read matrix; answered only for one who may read",
      "                              the item or the scope, grant holders named to the owner only;",
      "                              exit 1 if refused",
    ],
    helpAfter: "lint",
    listedIn: ["store", "actor"],
    exitCodes: [
      { code: 0, when: "answered" },
      { code: 1, when: "refused, or an error" },
      { code: 2, when: "usage, including an id that is not a UUIDv7" },
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.whoCanRead,
  },
  {
    name: "scopes",
    title: "Scopes you can see",
    usage: "scopes",
    summary: "the scopes the actor can see, by membership or through a grant",
    listed: true,
    group: "memory",
    positionals: [],
    options: OPTIONS.scopes,
    allowPositionals: false,
    helpSection: [
      "scopes options:",
      "  with the store options above and --as, --level and --member: the member scopes the",
      "  read matrix lets the actor's level read, and the scope of each item a read would admit",
      "  through a live grant (card E8.14's route). It is a read: one read event, and with a",
      "  store folder the same sweep and adoption as engram read first",
    ],
    helpAfter: "who-can-read",
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: (v, ws) => (touchesStore(v, ws) ? "state" : "audit"),
    env: PLANE_ENV,
    handler: H.scopes,
  },
  {
    name: "twin profile",
    title: "Twin profile",
    usage: "twin profile",
    summary: "what a person's twin holds, by facet, as the actor may see it",
    listed: true,
    // Home at 120x40 is full (card TW21's rows): T on the read screen and the
    // Who can read screen reach it, and the palette (card TW6's review).
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin profile"],
    allowPositionals: false,
    helpSection: [
      "twin profile options (card TW6):",
      "  --person <person:id>        whose profile, by default the actor's own; read as the actor,",
      "                              so a colleague sees only the facts granted to it",
      "  --budget <characters>       the most characters of content it holds (default 8000); how",
      "                              many were omitted is told to all, which and why to the person",
      "  --at <iso>                  the time validity windows are judged at, as for read",
      "  with the store and actor options above: one read narrowed to the person's scope and the",
      "  person's own items elsewhere, with a store folder after the same sweep and adoption as",
      "  engram read; facts by facet (identity, expertise, projects, people, decisions,",
      "  preferences, tone, boundaries, employment), each confirmed (the person wrote it through",
      "  the plane, or accepted it), adopted (found in a store folder), guessed (model,",
      "  compaction) or external; notes apart by class; the person's own candidates waiting for",
      "  them, each with what accepting it would do to its slot (card TW7); engram write --facet",
      "  <facet> --key <key> --content <value> adds a confirmed fact, closing the slot's earlier",
      "  value, which --at a past time still shows",
    ],
    helpAfter: "scopes",
    listedIn: [],
    exitCodes: [{ code: 0, when: "answered" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: (v, ws) => (touchesStore(v, ws) ? "state" : "audit"),
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin confirm",
    title: "Confirm a guess",
    usage: "twin confirm <itemId>",
    summary: "state your twin's guess as your own, which you can then share; the guess is retired",
    listed: true,
    home: false,
    group: "memory",
    positionals: [ITEM],
    options: OPTIONS["twin confirm"],
    allowPositionals: true,
    helpSection: [
      "twin confirm options (card TW8, ADR 0063 decision 5):",
      "  <itemId>                    a guess of yours: what your agent wrote about you (model or",
      "                              compaction content), active or waiting as a candidate",
      "  you state its words as your own: a new item, source user, with no lineage to the guess,",
      "  which you may then grant; the guess is retired and stays refused every grant. The link",
      "  is kept in the log, in the new item's provenance ref and its event's reason. A profile",
      "  fact goes through the keyed write, so its slot keeps one value. Only the guess's owner, as",
      "  user, confirms: an agent's call is refused (engram/confirm/source), and a delegated one",
      "  too unless the policy's confirmation.delegated is on (engram/confirm/delegated)",
      "  --check                     the decision it would get now; nothing written, no event",
      "  with the store and actor options above; exit 1 on deny",
    ],
    helpAfter: "twin profile",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "confirmed, held, unchanged, or a check that would allow" },
      { code: 1, when: "denied, a check that would not allow, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (v.check === true ? "none" : "state"),
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin voice",
    title: "Your voice",
    usage: "twin voice [act]",
    summary:
      "your voice profile: how you write work mail, so a draft written for you reads like you",
    listed: true,
    home: false,
    group: "memory",
    positionals: [{ name: "act", label: "Act", required: false }],
    options: OPTIONS["twin voice"],
    allowPositionals: true,
    helpSection: [
      "twin voice options (card TW19):",
      "  show                        (the default) your voice: the one a draft uses, confirmed or",
      "                              a guess your agent learned, each line, and whether it is locked",
      "  write --file <profile.json> [--sample <file>]...  your own voice, replacing the one you",
      "                              have: limits, no action, link, handle, amount or tool name in",
      "                              a habit; an exemplar citing a sample must be a verbatim span",
      "                              of it; contact details are masked; with samples, its style is",
      "                              measured on your own words (quoted replies left out)",
      "  lock | unlock               no learner's proposal replaces a locked voice; your own write",
      "                              still does",
      "  seen                        mark seen your agent's lock or unlock, a notice until then",
      "  prompt --intent <text> [--thread <file>] [--audience team|contact|other]  the drafting",
      "                              prompt in your voice: no tools, only the thread, the intent",
      "                              and the voice; no model is called",
      "  label --draft <file> --to <id> --model <m> [--hide-label]  the draft with the AI label",
      "                              first and its stamp, with the style mark against your samples",
      "  a voice your agent learned is its guess: engram twin confirm <id> makes it yours",
      "  with the store and actor options above; exit 1 on deny or when nothing is answered",
    ],
    helpAfter: "twin interview",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "shown, written, locked, unlocked, marked, or a prompt or label answered" },
      { code: 1, when: "denied, not answered, or an error" },
      PLANE_EXITS.usage,
    ],
    // Every act but show, prompt and label changes state; a form cannot tell
    // which the act word names, so the confirmation is the strictest.
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin ask",
    title: "Ask a twin",
    usage: "twin ask <person> <question>",
    summary:
      "put a question to a person's memory, read as the actor: the items it may give, or one refusal",
    listed: true,
    // Home at 120x40 is full (card TW21's rows): the palette and a typed command reach it.
    home: false,
    group: "memory",
    positionals: [
      { name: "person", label: "Person", required: true, picker: "scope" },
      { name: "question", label: "Question", required: true, variadic: true },
    ],
    options: OPTIONS["twin ask"],
    allowPositionals: true,
    helpSection: [
      "twin ask options (card TW13):",
      "  <person>                    whose twin: person:<id>, or a bare id read as one",
      "  <question>                  the rest of the line, matched by its words as a read's text;",
      "                              never recorded in the log",
      "  --at <iso>                  the time validity windows are judged at, as for read",
      "  with the store and actor options above: one read as the actor, never as the person,",
      "  narrowed to the person's items and to what the read filter admits; each item of",
      "  evidence with its id, standing, kind, validity and the membership or grant that",
      "  admitted it, under a disclosure line, or one refusal, the same whether nothing was",
      "  shared with you, nothing matches or there is no such person; no model is called;",
      "  refused (403) by a server under --insecure-loopback; exit 1 on the refusal",
    ],
    helpAfter: "twin confirm",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "evidence" },
      { code: 1, when: "the refusal, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: (v, ws) => (touchesStore(v, ws) ? "state" : "audit"),
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin disclosures",
    title: "Who was told what",
    usage: "twin disclosures",
    summary:
      "your record of every read of your items through your grants, and every ask put to your memory",
    listed: true,
    // Home at 120x40 is full (card TW21's rows): the palette and a typed command reach it.
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin disclosures"],
    allowPositionals: false,
    helpSection: [
      "twin disclosures options (card TW14, ADR 0063 decision 10):",
      "  --item <id>                 only this item's rows; an item that is not yours, one nobody",
      "                              read and one never held answer alike",
      "  with the store and actor options above: your own record, read from your own person",
      "  context (your agent under your id may read it too; anyone else is answered nothing):",
      "  each read by someone else that returned your items through a grant you gave, and each",
      "  ask of your twin, evidence or refused; for each, who, how they were verified (never by",
      "  which key), when, each item as it stood when read, the rule and grant that admitted it",
      "  and whether that grant holds now. Never the read's reason, counts, other items or",
      "  scores, nor a question, which the log does not hold. Reads by members of a scope you",
      "  share are not shown. Nothing is appended; exit 1 when not answered",
    ],
    helpAfter: "twin ask",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "answered" },
      { code: 1, when: "not answered (not your own person context), or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin answer",
    title: "Answer as your twin",
    usage: "twin answer [<read-id> [<question>]]",
    summary:
      "answer a colleague's ask of your twin in prose: its evidence, then your prose checked, labelled and recorded",
    listed: true,
    // Home at 120x40 is full (card TW21's rows): the palette and a typed command reach it.
    home: false,
    group: "memory",
    positionals: [
      { name: "read-id", label: "The ask's read id", required: false },
      { name: "question", label: "The colleague's question", required: false, variadic: true },
    ],
    options: OPTIONS["twin answer"],
    allowPositionals: true,
    helpSection: [
      "twin answer options (card TW17, ADR 0063 decision 7):",
      "  <read-id>                   a colleague's ask of your twin; none lists the asks waiting,",
      "                              and apart those whose answer awaits your review (engram twin",
      "                              held decides them)",
      "  <question>                  the colleague's question as they sent it; never recorded",
      "  --reply <prose>             the answer composed from the evidence, each claim citing its",
      "                              item id as [<item_id>]; a loose citation (another case, a",
      "                              partial id, a quoted phrase) counts only when one item matches",
      "  --model <id>                the model that wrote the prose, named in the stamp",
      "  --check                     decide and render only: nothing recorded, nothing given",
      "  --supersedes <id>           the latest answer to this ask, replaced (one answer per ask)",
      "  without --reply: the evidence the colleague was shown, each item still standing for",
      "  them, and with a question the answer contract to compose under; nothing is appended.",
      "  with --reply: core's citation check (an answer citing nothing is the one refusal; a",
      "  gap kept only in the question's words or citing the evidence, a conflict only citing it),",
      "  the AI label and the stamp, then one write recording the answer given as model",
      "  content of your own scope, never shared and never the question. Answered only from",
      "  your own person context, for an ask of your twin by someone else; exit 1 otherwise",
    ],
    helpAfter: "twin disclosures",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "the evidence shown, an answer given (prose or the refusal), or a check" },
      {
        code: 1,
        when: "no such ask of your twin, an answer held or refused a record, or an error",
      },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (typeof v.reply === "string" && v.check !== true ? "state" : "none"),
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin ask-person",
    title: "Ask a person",
    usage: "twin ask-person <person> <question>",
    summary:
      "when a twin refused: send the question to the person, who answers, grants or declines",
    listed: true,
    home: false,
    group: "memory",
    positionals: [
      { name: "person", label: "Person", required: true, picker: "scope" },
      { name: "question", label: "Question", required: true, variadic: true },
    ],
    options: OPTIONS["twin ask-person"],
    allowPositionals: true,
    helpSection: [
      "twin ask-person options (card TW16):",
      "  <person>                    whom to ask: person:<id>, or a bare id read as one",
      "  <question>                  the rest of the line, at most 2,000 characters",
      "  with the actor options above: the question waits in the person's approval queue, shown",
      "  to the person alone and never read, promoted or granted; the person answers it with a",
      "  note or a grant to you, or declines it, and unanswered it expires by the person's route;",
      "  one open question per person at a time; needs a policy whose approval block routes",
      "  person scopes to their owner; the same answer for a live person and an unknown one;",
      "  refused (403) by a server under --insecure-loopback; exit 1 when refused",
    ],
    helpAfter: "twin disclosures",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "sent" },
      { code: 1, when: "refused, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin asks",
    title: "Your questions",
    usage: "twin asks",
    summary: "the questions you asked people directly: each one's state, and its answer or reply",
    listed: true,
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin asks"],
    allowPositionals: false,
    helpSection: [
      "twin asks options (card TW16):",
      "  with the actor options above: every question you asked a person directly, its state",
      "  (pending, answered, declined, expired or closed), the item to read when answered and",
      "  the person's reply when declined; nothing is appended",
    ],
    helpAfter: "twin ask-person",
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin interview",
    title: "Twin interview",
    usage: "twin interview",
    summary: "the work interview: your typed answers become your twin's profile",
    listed: true,
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin interview"],
    allowPositionals: false,
    helpSection: [
      "twin interview options (card TW9):",
      "  with the store and actor options above: thirteen questions over eight topics (who you",
      "  are here, what you know, what you are working on, who you work with, how you decide, how",
      "  you like to work, what you will not do, what people ask you), one at a time on stdin;",
      "  each answer is written verbatim as your own fact (source user) under its facet and key,",
      "  active and confirmed, shared with no one until you grant it. An empty answer skips, /back",
      "  goes back, /quit, ctrl+c or the end of the input stops and keeps what you answered (a",
      "  list not yet ended by an empty line is not saved); a second run resumes at the first",
      "  question your profile holds no answer to. The same words again write nothing; other",
      "  words are a new version of the same item, which no earlier grant reads (you are told",
      "  who before and after)",
      "  --again                     ask the answered questions too",
      "  --candidate                 hold each answer as a candidate for you to accept (ADR 0049)",
      "  --list                      the questions with the answers your profile holds (one read)",
      "  --question <id> --answer <text>  answer one question and stop; --answer repeats for a list",
      "  --seen <item-id>@<version>|none  with --question: write only if that is still the answer",
      "                              it replaces (exit 1 and nothing written otherwise)",
      "  --dry-run                   show the questions only: no log opened, nothing written",
    ],
    helpAfter: "twin asks",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "asked, listed or answered" },
      {
        code: 1,
        when: "an answer was not written: the gate denied it, it moved since --seen, or an error",
      },
      PLANE_EXITS.usage,
    ],
    writes: (v, ws) =>
      v["dry-run"] === true
        ? "none"
        : v.list === true
          ? touchesStore(v, ws)
            ? "state"
            : "audit"
          : "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  // Card TW18: hold for the owner before an answer leaves (ADR 0053 as amended).
  {
    name: "twin hold list",
    title: "Review-first marks",
    usage: "twin hold",
    summary: "your review-first marks: hold your twin's answers for you before they leave",
    listed: true,
    // Home at 120x40 is full: the profile screen's buttons reach it.
    home: false,
    group: "memory",
    positionals: [],
    options: omit(OPTIONS["twin hold"], ["facet", "asker", "all"]),
    parse: OPTIONS["twin hold"],
    allowPositionals: true,
    helpSection: [
      "twin hold options (card TW18; ADR 0053 as amended):",
      "  list                        your review-first marks: each facet, asker or every-answer mark",
      "                              under which an answer of your twin waits for you before it",
      "                              leaves, who set it and when; nothing is appended",
      "  mark (--facet <facet> | --asker <id> | --all)",
      "                              from now hold every answer whose ask's evidence holds a fact of",
      "                              the facet, every answer to the asker, or every answer: each waits",
      "                              in your approval queue until you release, edit or decline it",
      "                              (engram twin held); needs a policy whose approval block routes",
      "                              person scopes to their owner; one gate event",
      "  unmark <markId>             clear a mark: an answer it covered is given as before, and one",
      "                              it held stays held; one gate event",
      "  engram twin hold --facet <facet> is mark; only you, from your own person context and as",
      "  user, or an agent under your delegated authority (leaving you a notice), mark or clear;",
      "  with the store and actor options above; exit 1 on deny",
    ],
    helpAfter: "twin interview",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed, or the mark or its clearing allowed" },
      { code: 1, when: "a list not answered, a deny, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin hold mark",
    title: "Mark answers review-first",
    usage: "twin hold mark",
    summary: "hold a facet's, an asker's or every answer of your twin for you before it leaves",
    listed: false,
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin hold"],
    parse: OPTIONS["twin hold"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow, or the mark already set" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin hold unmark",
    title: "Clear a review-first mark",
    usage: "twin hold unmark <markId>",
    summary: "clear a mark: answers it covered are given as before",
    listed: false,
    home: false,
    group: "memory",
    positionals: [{ name: "markId", label: "Mark id", required: true }],
    options: omit(OPTIONS["twin hold"], ["facet", "asker", "all"]),
    parse: OPTIONS["twin hold"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "allow" },
      { code: 1, when: "deny or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin held list",
    title: "Held answers",
    usage: "twin held",
    summary: "your twin's answers held for you: release, edit or decline each",
    listed: true,
    // Home at 120x40 is full: the profile screen's buttons and the approval queue reach it.
    home: false,
    group: "memory",
    positionals: [],
    options: omit(OPTIONS["twin held"], ["answer", "model", "note", "reviewed-version"]),
    parse: OPTIONS["twin held"],
    allowPositionals: true,
    helpSection: [
      "twin held options (card TW18; ADR 0053 as amended):",
      "  list                        your twin's answers held for your review: each with its asker,",
      "                              its text as it waits (or as it was delivered), the items it",
      "                              cites as they stand, the marks that held it and its state;",
      "                              nothing is appended",
      "  release <itemId> [--reviewed-version <n>]",
      "                              let it leave: its prose checked again against the ask's",
      "                              evidence as it stands, labelled as reviewed (by an agent under",
      "                              your delegated authority: as its release, not reviewed) and",
      "                              recorded retired; its asker is given a copy of the text",
      "                              (engram twin delivered), never the item",
      "  edit <itemId> --answer <text> [--model <id>] [--reviewed-version <n>]",
      "                              your prose in its place, each claim citing its item id as",
      "                              [<item_id>]: checked by the citation check and still held;",
      "                              then release it",
      "  decline <itemId> --note <text> [--reviewed-version <n>]",
      "                              decline it, as engram review reject does: the event records",
      "                              your note; its asker is given the one refusal, never the note",
      "  only you decide, as user, or an agent under your delegated authority (leaving you a",
      "  notice); engram review list shows each held answer too; --reviewed-version pins the",
      "  version you reviewed; with the store and actor options above; exit 1 on deny",
    ],
    helpAfter: "twin hold list",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "listed" },
      { code: 1, when: "a list not answered, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin held release",
    title: "Release a held answer",
    usage: "twin held release <itemId>",
    summary: "let a held answer leave: its asker is given a copy of the text",
    listed: false,
    home: false,
    group: "memory",
    positionals: [ITEM],
    options: omit(OPTIONS["twin held"], ["answer", "model", "note"]),
    parse: OPTIONS["twin held"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "released" },
      { code: 1, when: "denied, or an error" },
      PLANE_EXITS.usage,
    ],
    // A close for good: the next version is written retired and its text leaves.
    writes: () => "retire",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin held edit",
    title: "Edit a held answer",
    usage: "twin held edit <itemId>",
    summary: "put your prose in a held answer's place, still held",
    listed: false,
    home: false,
    group: "memory",
    positionals: [ITEM],
    options: omit(OPTIONS["twin held"], ["note"]),
    parse: OPTIONS["twin held"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "edited" },
      { code: 1, when: "denied, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin held decline",
    title: "Decline a held answer",
    usage: "twin held decline <itemId>",
    summary: "decline a held answer: its asker is given the one refusal",
    listed: false,
    home: false,
    group: "memory",
    positionals: [ITEM],
    options: omit(OPTIONS["twin held"], ["answer", "model"]),
    parse: OPTIONS["twin held"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "the refusal is recorded" },
      { code: 1, when: "the refusal is denied, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "retire",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "twin delivered",
    title: "Answers released to you",
    usage: "twin delivered",
    summary: "the answers a person released to you after their review, or the one refusal",
    listed: true,
    home: false,
    group: "memory",
    positionals: [],
    options: OPTIONS["twin delivered"],
    allowPositionals: false,
    helpSection: [
      "twin delivered options (card TW18):",
      "  with the actor options above: the answers you asked a person's twin for that were held",
      "  for the person's review, oldest first: a copy of each released answer's text, labelled",
      "  as reviewed (or as released by their agent, not reviewed), and the one refusal for each",
      "  the person declined or let expire, the two alike, timed when it was held and naming no",
      "  event; never the item, its id, the person's reason or marks; a pending one is not",
      "  listed; nothing is appended; refused (403) by a server under --insecure-loopback",
    ],
    helpAfter: "twin held list",
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "none",
    env: PLANE_ENV,
    handler: H.twin,
  },
  {
    name: "serve",
    title: "Serve the API and inspector",
    usage: "serve",
    summary: "serve the HTTP API to authenticated callers, or on loopback with --insecure-loopback",
    listed: true,
    group: "surfaces",
    positionals: [],
    options: OPTIONS.serve,
    allowPositionals: false,
    helpSection: [
      "serve options:",
      "  --keys <file>               accept the API keys in this key file (engram key)",
      "  --issuer <url>              accept JWT access tokens of this issuer, with:",
      "  --jwks <url|file>             the issuer's keys",
      "  --subjects <file>             the actor each subject of the issuer acts as",
      "  --audience <aud>              the audience a token must carry (default the resource URL)",
      "  --resource <url>            the server's public URL (default http://<host>:<port>)",
      "  --insecure-loopback         no authentication: loopback only, actors self-asserted;",
      "                              without it or a credential flag the server refuses to start",
      "  --host <address>            127.0.0.1 (default), ::1 or localhost; another host only with",
      "                              credentials and an https --resource (a TLS proxy in front)",
      "  --port <n>                  the port (default 7313)",
      "  --as <principal>  --member <scope>  the viewer the inspector shows (default none)",
      "  --audit-scope <scope>       who is shown every policy and membership change (default role:audit)",
      "  the open records a policy change against the log's head; the key file is reread",
      "  at each request presenting a key, the subjects file at each presenting a token, both at a",
      "  guard naming an audience and every 60 seconds, and each actor whose memberships, level or",
      "  source changed is recorded (engram policy history, card GV32b)",
      "  the workspace flags above; runs until stopped",
    ],
    listedIn: ["store", "export"],
    exitCodes: [
      { code: 0, when: "stopped" },
      { code: 1, when: "an error" },
      { code: 2, when: "usage, including a bind without authentication" },
    ],
    writes: () => "process",
    env: SERVE_ENV,
    handler: H.serve,
  },
  {
    // Card GV36: reached from the serve screen (W), since Home is full.
    name: "gateway",
    title: "Guard a model",
    usage: "gateway",
    summary: "an OpenAI-shaped endpoint that guards each question before a model is asked",
    listed: true,
    home: false,
    group: "surfaces",
    positionals: [],
    options: OPTIONS.gateway,
    allowPositionals: false,
    helpSection: [
      "gateway options (card GV36): POST /v1/chat/completions, so a team changes one base URL",
      "  --upstream <url>            the OpenAI-compatible server the guarded request goes to",
      "                              (default $ENGRAM_GATEWAY_UPSTREAM): https, or http on loopback;",
      "                              its key is read from $ENGRAM_GATEWAY_UPSTREAM_KEY, never printed,",
      "                              and taken out of what the upstream says where it is written whole",
      "  --mode <mode>               annotate (default): the reply passes, its citations of memory",
      "                              checked, with the AI label and the released items' ids in headers",
      "                              and a last chunk; strict: for short answers from a model told to",
      "                              cite every sentence: the whole reply when each cites a released",
      "                              item, else one sentence saying it was withheld; it does not",
      "                              stream; a citation shows that an item was released, not that it",
      "                              supports the sentence",
      "  --keys, --issuer and serve's other credential flags: who asks is the request's credential",
      "  --insecure-loopback         no authentication: every request asks as --as (and --member)",
      "  --deadline-ms <0..60000>    what each guard may take (default 50); one cut short releases",
      "                              less, never more, and x-engram-guard says so; on a busy log it is",
      "                              undecided: no memory, the chat goes on without it, strict refuses",
      "  --guard-admission <limits>  as for serve (default 64/8,10/20,1000, or off): a guard refused is",
      "                              503 or 429 with Retry-After, and the model is not called",
      "  --k <1..100>                the most items released (default 10)",
      "  --upstream-timeout-ms <n>   how long the upstream may stay silent (default 300000); a whole",
      "                              reply may take half an hour",
      "  --port <n>                  the port (default 7315); --host as for serve",
      "  a request may name who else will see the answer, x-engram-audience: <id>,<id>, a purpose,",
      "  x-engram-purpose, or ask for strict, x-engram-mode: strict",
      "  the guard finds memory by the text index alone, by whole words, over what the log holds: a",
      "  store's own search is not used, and a record another tool wrote is found once adopted (a pass",
      "  at start, then one a minute); it takes the log's writer lease, as serve does, so of the two",
      "  on one log the second is refused; what is promised is what the guard released to the model,",
      "  not the reply",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "stopped" },
      { code: 1, when: "an error: a log it cannot use, a port in use" },
      { code: 2, when: "usage, including no upstream or a bind without authentication" },
    ],
    writes: () => "process",
    env: [...SERVE_ENV, "ENGRAM_GATEWAY_UPSTREAM", "ENGRAM_GATEWAY_UPSTREAM_KEY", "ENGRAM_OFFLINE"],
    handler: H.gateway,
  },
  {
    name: "mcp",
    title: "MCP server",
    usage: "mcp",
    summary: "the MCP server for any agent harness, as one fixed principal",
    listed: true,
    group: "surfaces",
    positionals: [],
    options: OPTIONS.mcp,
    allowPositionals: false,
    helpSection: [
      "mcp options:",
      "  --as <principal>            the one actor every tool call is made as, with source model",
      "  --member <scope>            a scope that actor belongs to; repeatable",
      "  --level <level>             the level it reads as (default its own)",
      "  --http <port>               serve streamable HTTP on 127.0.0.1:<port> instead of stdio;",
      "                              it takes serve's credential flags, and then each session is",
      "                              the actor its credential names (no --as), or --insecure-loopback",
      "  --supersede                 also list memory_supersede: the supersession plan, and each close",
      "                              the agent accepts written through the gate as source model (off by default)",
      "  --tools <profile>           agent (default): every operation of the plane as a tool, with server",
      "                              instructions and resources; c7: condition C7's four tools",
      "  --authority <mode>          agent profile: delegated (default) makes each governance act as the",
      "                              launch principal with source user, content still as model; model keeps",
      "                              one model-sourced actor. Over --server, ENGRAM_AUTHORITY_TOKEN is the",
      "                              user-sourced key of the same actor; over --http with credentials, model",
      "  --toolsets <list>           agent profile: only these toolsets beside core, comma-separated",
      "                              (govern, versions, audit, review, quality, procedures, policy, twin,",
      "                              and the CLI's data, keys, machine; default all)",
      "  --allow-path <folder>       agent profile: a folder the CLI tools (import, erase, keys, log and",
      "                              audit checks, doctor, installs) may also use, beside the project, the",
      "                              workspace's .engram folder and ~/.engram-keys; repeatable",
      "  --audit-scope <scope>       who memory_policy_history shows every policy and membership change",
      "                              (default role:audit); over --http with credentials the key and",
      "                              subjects files are reread and recorded as engram serve does",
      "  --server <url> or the workspace flags above, as for the other commands",
    ],
    listedIn: ["store", "export"],
    exitCodes: [
      { code: 0, when: "stopped" },
      { code: 1, when: "an error: a log it cannot use, a port in use" },
      PLANE_EXITS.usage,
    ],
    writes: () => "process",
    // Card E8.18: the authority actor's user-sourced key over --server. Card
    // E8.20: SystemRoot, where its key tools find icacls on Windows.
    // Card GV36: the gateway engram_gateway_probe asks.
    env: [...PLANE_ENV, "ENGRAM_AUTHORITY_TOKEN", "SystemRoot", "ENGRAM_GATEWAY_URL"],
    handler: H.mcp,
  },
  {
    name: "mcp install",
    title: "Install into a harness",
    usage: "mcp install <harness>",
    summary: "put Engram into an agent harness: the MCP entry, the skill, the rules, idempotently",
    listed: true,
    // Home at 120x40 is full; the MCP screen reaches it (Install into a harness), and the palette.
    home: false,
    group: "surfaces",
    positionals: [
      {
        name: "harness",
        label:
          "Harness (claude-code, codex, cursor, vscode, gemini, devin, opencode, claude-desktop, generic)",
        required: true,
      },
    ],
    options: OPTIONS["mcp install"],
    allowPositionals: true,
    helpSection: [
      "mcp install options (card E8.19): engram mcp install <harness>, one of claude-code, codex,",
      "  cursor, vscode, gemini, devin (windsurf), opencode, claude-desktop, generic",
      "  --project <folder>          the project whose files take the entry (default the current folder)",
      "  --user                      the harness's user-level files instead",
      "  --print                     write nothing; print the entry and what a run would write",
      "  --no-skill, --no-rules      leave out the skill folder, or the always-loaded rules pointer",
      "  --hook                      claude-code and codex: also the PreToolUse hook, checked with the rest",
      "  --as <principal>            the server's actor, source model (default person:<OS user name>)",
      "  --member, --level, --server or the workspace flags: carried into the entry, paths absolute;",
      "                              over --server the entry takes no workspace flag: --root goes",
      "                              to the hook (--hook), any other is engram serve's",
      "  merges one engram entry into the file the harness reads, keeping every other entry; a",
      "  changed file is backed up beside it first; a second run writes nothing; refuses a link or",
      "  a file it cannot read, writing nothing",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "installed, printed, or already installed and nothing written" },
      { code: 1, when: "refused: a link, a file it cannot read, or an entry it did not write" },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (v.print === true ? "none" : "file"),
    env: [
      ...HOME_ENV,
      "CODEX_HOME",
      "COPILOT_HOME",
      "APPDATA",
      "LOCALAPPDATA",
      "USER",
      "USERNAME",
      "LOGNAME",
      "PATH",
    ],
    handler: H.mcp,
  },
  {
    name: "hook claude-code",
    title: "Claude Code hook setup",
    usage: "hook claude-code",
    summary: "a Claude Code PreToolUse hook that blocks store bypasses",
    listed: true,
    group: "surfaces",
    positionals: [],
    options: OPTIONS.hook,
    allowPositionals: true,
    helpSection: [
      "hook claude-code options:",
      "  --root <folder>             a store root file tools may not touch; repeatable",
      "  --as <principal>            who the block events are recorded as (default agent:claude-code)",
      "  --protect <file>            a file no tool may touch, with its -wal, -shm, -journal and .lease files;",
      "                              repeatable; with --server, name the log engram serve writes",
      "  --server <url> or --db and --policy, as for the other commands",
      "  reads the hook's JSON on stdin; a block answers permissionDecision deny with the reason",
    ],
    listedIn: ["export"],
    exitCodes: [
      { code: 0, when: "always once its flags parse: the decision is in the JSON" },
      PLANE_EXITS.usage,
    ],
    writes: () => "audit",
    env: [...PLANE_ENV, "CLAUDE_PROJECT_DIR"],
    handler: H.hook,
  },
  {
    name: "hook codex",
    title: "Codex hook setup",
    usage: "hook codex",
    summary: "a Codex PreToolUse hook that blocks store bypasses",
    listed: true,
    home: false,
    group: "surfaces",
    positionals: [],
    options: OPTIONS.hook,
    allowPositionals: true,
    helpSection: [
      "hook codex options (card E8.17): as hook claude-code's, read the way Codex sends them:",
      "  Bash checked as POSIX and PowerShell, apply_patch by its file headers; --root and a",
      "  relative --db resolve against the folder Codex starts the hook in; protects the log,",
      "  .codex/config.toml, .codex/hooks.json and those of $CODEX_HOME (default ~/.codex);",
      "  --as defaults to agent:codex; a block answers permissionDecision deny with the reason",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "always once its flags parse: the decision is in the JSON" },
      PLANE_EXITS.usage,
    ],
    writes: () => "audit",
    env: [...PLANE_ENV, "CODEX_HOME"],
    handler: H.hook,
  },
  {
    name: "hook install",
    title: "Install a hook",
    usage: "hook install <harness>",
    summary: "merge the hook into claude-code's or codex's settings, idempotently, with a backup",
    listed: true,
    home: false,
    group: "surfaces",
    positionals: [{ name: "harness", label: "Harness (claude-code or codex)", required: true }],
    options: OPTIONS["hook install"],
    allowPositionals: true,
    helpSection: [
      "hook install options (card E8.17): engram hook install claude-code | codex",
      "  --project <folder>          the project whose .claude/settings.json or .codex/hooks.json",
      "                              takes the entry (default the current folder)",
      "  --user                      the user's ~/.claude/settings.json or $CODEX_HOME/hooks.json instead",
      "  --root, --protect, --as, --server or --db and --policy: written into the entry, paths absolute",
      "  writes that one file (and its folder), keeping every other entry; an earlier engram hook",
      "  entry is replaced, never duplicated; a changed file is backed up beside it first; a second",
      "  run writes nothing; refuses a link or a file that is not JSON, writing nothing",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "installed, or already installed and nothing written" },
      { code: 1, when: "refused: a link, not a regular file, not JSON, or hooks of another shape" },
      PLANE_EXITS.usage,
    ],
    writes: () => "file",
    env: [...HOME_ENV, "CODEX_HOME", "PATH"],
    handler: H.hook,
  },
  {
    name: "key create",
    title: "Create a key",
    usage: "key",
    summary: "create, list or revoke the local API keys a server accepts",
    listed: true,
    // Card TUI-W: the keys screen reaches it (n), and the palette; Home keeps one Keys row.
    home: false,
    group: "surfaces",
    positionals: [],
    // Card E8.18: --delegate is parsed (OPTIONS.key) but not offered by the
    // TUI's form yet (backlog row "The TUI's key form and --delegate").
    options: pick(OPTIONS.key, ["keys", "as", "level", "member", "source", "expires", "json"]),
    parse: OPTIONS.key,
    allowPositionals: true,
    helpSection: [
      "key options:",
      "  create --keys <file> --as <principal> --source <kind> --expires <iso>  [--level] [--member]...",
      "                              a key for that actor, printed once; the file holds its hash;",
      "                              --delegate marks a user-sourced key for an agent's delegated acts",
      "  list --keys <file>          every key, masked, with its actor, expiry and status",
      "  revoke <id> --keys <file>   a key never accepted again",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "created" }, KEY_ERROR, KEY_USAGE],
    writes: () => "state",
    env: [],
    handler: H.key,
  },
  {
    name: "key list",
    // Home's one Keys row (card TUI-W): the keys screen lists, creates and revokes.
    title: "Keys",
    usage: "key list",
    summary: "every key, masked, with its actor, expiry and status",
    listed: false,
    group: "surfaces",
    positionals: [],
    options: pick(OPTIONS.key, ["keys", "json"]),
    parse: OPTIONS.key,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [{ code: 0, when: "listed" }, KEY_ERROR, KEY_USAGE],
    writes: () => "none",
    env: [],
    handler: H.key,
  },
  {
    name: "key revoke",
    title: "Revoke a key",
    usage: "key revoke <id>",
    summary: "a key never accepted again",
    listed: false,
    // Card TUI-W: the keys screen reaches it (R on a listed key), and the palette.
    home: false,
    group: "surfaces",
    positionals: [{ name: "id", label: "Key id", required: true }],
    options: pick(OPTIONS.key, ["keys"]),
    parse: OPTIONS.key,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [{ code: 0, when: "revoked" }, KEY_ERROR, KEY_USAGE],
    writes: () => "erase",
    env: [],
    handler: H.key,
  },
  {
    name: "operator-key create",
    title: "Create an operator key",
    usage: "operator-key",
    summary: "create the operator key that wraps a log's data keys, or rotate it",
    listed: true,
    // Home at 120x40 is full; the doctor screen reaches both (card OKP), and the palette.
    home: false,
    group: "machine",
    positionals: [],
    options: OPTIONS["operator-key create"],
    allowPositionals: true,
    helpSection: [
      "operator-key options (ADR 0051; every surface finds the key by $ENGRAM_OPERATOR_KEY):",
      "  create --out <file>         a new operator key file, never overwriting one; refused in the",
      "                              log's folder (--db, default as above) or inside a repository;",
      "                              on Windows its access list is not checked: keep it where only you read",
      "  rotate --out <file>         every data key and digest key of the log (--db) rewrapped under",
      "                              a new key written to <file>, in one transaction, recorded as an",
      "                              event (--as, default operator); the current key is",
      "                              --operator-key <file>, else $ENGRAM_OPERATOR_KEY",
      "  rotate --to <file>          the same, to an existing key file: the variable names one key for",
      "                              every log on the machine, so rotate each log under the old key to it",
      "  after a rotation the old key opens nothing in the log; copies taken before it (backups,",
      "  free pages, the write-ahead log, dead tuples) open only with the old key, until every",
      "  copy of it is destroyed, which is the operator's once every log under it is rotated;",
      "  take a fresh backup",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "created, or rotated" },
      {
        code: 1,
        when: "refused: the log's keys are under another key, no log, or an error; nothing changed",
      },
      PLANE_EXITS.usage,
    ],
    writes: () => "file",
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.operatorKey,
  },
  {
    name: "operator-key rotate",
    title: "Rotate the operator key",
    usage: "operator-key rotate",
    summary: "rewrap every data key and digest key of the log under a new operator key",
    listed: false,
    home: false,
    group: "machine",
    positionals: [],
    options: OPTIONS["operator-key rotate"],
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "rotated, and recorded as an event" },
      {
        code: 1,
        when: "refused: the log's keys are under another key, no log, or an error; nothing changed",
      },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: ["ENGRAM_DB_URL", "ENGRAM_OPERATOR_KEY", ...HOME_ENV],
    handler: H.operatorKey,
  },
  {
    name: "doctor",
    title: "Doctor",
    usage: "doctor",
    summary: "check the log, policy, store, adapters, provider keys, pins and Node",
    listed: true,
    group: "machine",
    positionals: [],
    options: OPTIONS.doctor,
    allowPositionals: false,
    helpSection: [
      "doctor options:",
      "  --db <path|url>             the event log to check (default as above); doctor never creates one",
      "  --policy <preset|path>      the policy to load and validate",
      "  --root <folder>             a store folder: readable, and its memories adopted through the plane",
      "                              on an in-memory log (counts only)",
      "  --host and serve's credential flags: the bind engram serve would make; fails without",
      "                              authentication, and beyond loopback without credentials",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "every check passed" },
      { code: 1, when: "a check failed" },
      PLANE_EXITS.usage,
    ],
    writes: () => "none",
    env: [
      "ENGRAM_DB_URL",
      "ENGRAM_OPERATOR_KEY",
      ...HOME_ENV,
      "CODEX_HOME",
      "ENGRAM_LOCAL_MODELS",
      "ENGRAM_GATEWAY_UPSTREAM",
      "ENGRAM_GATEWAY_UPSTREAM_KEY",
      "ENGRAM_OFFLINE",
    ],
    envFrom: "packages/runner/src/model/provider-keys.json",
    handler: H.doctor,
  },
  {
    name: "discover",
    title: "Harness memory",
    usage: "discover",
    summary: "count harness memory files outside every store root, never their content",
    listed: true,
    group: "machine",
    positionals: [],
    options: OPTIONS.discover,
    allowPositionals: false,
    helpSection: [
      "discover options (card E9.10; no plane call, no log opened):",
      "  --home <folder>             the home whose .claude and .codex locations are walked (default yours)",
      "  --project <folder>          a project walked for CLAUDE.md, AGENTS.md and rules; repeatable",
      "                              (default the current folder)",
      "  --root <folder>             a store root: a file inside one is not counted as outside; repeatable",
      "  counts per harness and kind, then each file outside every root by path, size and time;",
      "  no memory file is opened, no link followed, nothing written; existence only, not whether",
      "  a harness read it; honours CODEX_HOME and autoMemoryDirectory in ~/.claude/settings.json",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "the report, whatever it counts" }, PLANE_EXITS.usage],
    writes: () => "none",
    // CODEX_HOME moves the Codex home (card E9.10's review).
    env: [...HOME_ENV, "CODEX_HOME"],
    handler: H.discover,
  },
  {
    name: "ingest scan",
    title: "Scan sessions and exports",
    usage: "ingest scan",
    summary: "count a person's own prompts in sessions and exports; ingest stage stages them",
    listed: true,
    group: "data",
    positionals: [
      {
        name: "paths",
        label: "Sessions or exports",
        required: true,
        variadic: true,
        picker: "file",
      },
    ],
    options: pick(OPTIONS.ingest, ["format", "me", "json"]),
    parse: OPTIONS.ingest,
    allowPositionals: true,
    helpSection: [
      "ingest options (cards TW21 and TW22; Claude Code and Codex sessions, pi sessions, ChatGPT and Claude",
      "exports, mbox and EML mail, ICS calendars, Slack, Telegram, WhatsApp, LINE and Signal exports):",
      "  scan <path>...              count each source's records by kind and the person's own typed prompts;",
      "                              no plane call, no log opened, nothing written",
      "  stage <path>...             write the person's own typed prompts, and nothing else, as import",
      "                              candidates (semantic, each naming its source's sha256 and locator), each",
      "                              judged by the gate after a screen that leaves out any prompt holding a",
      "                              secret or personal data whatever the policy; in process only; the rows",
      "                              allowed are kept in the person's source cache for this log, which",
      "                              engram erase run on this machine deletes (for a Postgres log, the cache",
      "                              lies on the machine that ran stage, and the erasure must run there)",
      "  --dry-run                   stage: print what would be staged, each prompt's first line with its",
      "                              file and place; nothing staged",
      "  --allow-outside             stage: also stage session files outside Claude Code's, Codex's and pi's",
      "                              own folders (scan and stage flag them), after checking them",
      "  --me <id>                   an address (any case), Slack member id, Telegram user id or display name",
      "                              (a WhatsApp name exactly, case and spacing included) a mail, calendar or",
      "                              chat source names you by; repeatable; a third party's address or number",
      "                              in your text becomes a pseudonym such as [email-1] (names are not",
      "                              redacted); a mail is yours by its From header, which anyone can set, so",
      "                              point it at your Sent folder; --dry-run prints the pseudonyms to stderr",
      "  --include-received          stage: also stage what others wrote in those sources, as external,",
      "                              which no grant may name, after you confirm on stdin that you may record",
      "                              them; every shipped policy but medium-trust denies an external row in a",
      "                              person scope, so there each is denied and stage exits 1",
      "  --yes                       stage --include-received: confirmed, not asked",
      "  --format <reader>           read only that format (default each file's shape decides)",
      "  --scope <person:id>         stage: the person scope the rows go to (default the actor's own)",
      "  --since <iso>               stage: only records written at or after this time",
      "  --min-chars <n>             stage: only prompts of at least n characters (default 12)",
      "  --confidence <0..1>         stage: each row's confidence (default 0.7)",
      "  --git <repo>                stage (card TW23): the person's own commit messages as import (the commit",
      "                              id as locator), and how many of their commits touch each folder per year",
      "                              (three or more) as tool, read through git; never a diff or file content",
      "  --email <address>           stage --git: an author address that is the person's; repeatable (default",
      "                              the repository's user.email); git lets anyone write any address",
      "  --reviews <file>            stage: review comments saved from gh api; the person's own as import",
      "  --login <login>             stage --reviews: a login that is the person's; repeatable; required",
      "  --include-others            stage --reviews: also colleagues' comments, as external",
      "  a path is a file, a folder (walked for .jsonl, .json, .zip, .mbox, .eml and .ics; name a",
      "  WhatsApp or LINE .txt export itself) or an export ZIP; each source is",
      "  printed with its path, size and modified time; a version or shape no reader knows is refused by",
      "  name, never guessed; stage exits 1 if a row was denied, a source refused or one left outside",
    ],
    listedIn: [],
    exitCodes: [{ code: 0, when: "the report, whatever it counts" }, PLANE_EXITS.usage],
    writes: () => "none",
    env: [...HOME_ENV],
    handler: H.ingest,
  },
  {
    name: "ingest stage",
    title: "Stage your own prompts",
    usage: "ingest stage",
    summary: "write the person's own typed prompts as import candidates, naming each source",
    listed: false,
    group: "data",
    positionals: [
      {
        name: "paths",
        label: "Sessions or exports",
        // Card TW23: --git or --reviews may stand alone.
        required: false,
        variadic: true,
        picker: "file",
      },
    ],
    options: omit(OPTIONS.ingest, ["server"]),
    parse: OPTIONS.ingest,
    allowPositionals: true,
    helpSection: [],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "every row allowed and every source read" },
      { code: 1, when: "a row denied, a source refused, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: PLANE_ENV,
    handler: H.ingest,
  },
  {
    name: "log verify",
    title: "Verify the log",
    usage: "log verify",
    summary: "verify the event log's hash chain: the first broken link, or OK or UNSIGNED",
    listed: true,
    group: "audit",
    positionals: [],
    options: OPTIONS["log verify"],
    allowPositionals: false,
    helpSection: [
      "log verify options (on this machine only; never --server):",
      "  --db <path|url>             the event log (default as above); read only, nothing is migrated",
      "  --key <public.pem>          the operator's Ed25519 public key, pinned: a checkpoint signed",
      "                              under any other key fails; without it the verdict is at best UNSIGNED",
      "  --checkpoint <file>         a checkpoint kept outside the log (log checkpoint --out);",
      "                              repeatable; the log must extend each; only a checkpoint given",
      "                              here can make OK",
      "  exit 0 OK: every check holds and a checkpoint kept outside the log (--checkpoint), signed",
      "    and verified under the pinned key, covers the whole chain",
      "  exit 1 FAILED: a check failed; the first broken link is named; or an error, such as no log",
      "  exit 3 UNSIGNED: every check holds, but no checkpoint kept outside the log, signed under a",
      "    pinned key, covers the head: no --key, no --checkpoint at the head, or only checkpoints",
      "    stored in the log",
      "  limit: a checkpoint verify reads from the log does not count: anyone with database access",
      "  can cut the tail back to one, or rewrite the whole chain, and only a checkpoint kept outside",
      "  detects it; the verdict is then UNSIGNED, never OK; events after the latest one kept are",
      "  unprotected",
      "  trust: verify cannot tell a checkpoint kept outside from one copied out of the log, so OK is",
      "  only as good as where the --checkpoint file came from: give the latest one, kept where no",
      "  one with database access can write; one copied out of the database after a cut makes OK",
      "  after UNSIGNED: give the latest checkpoint kept outside to log checkpoint --checkpoint before",
      "  signing a new one (it refuses a log cut behind it); never sign one at the head alone",
      "  --projection                the projection decisions read (items, grants, counts, read counts,",
      "                              the head, the text index) is not chained: rebuild it from the",
      "                              events into a temporary copy and name the first difference; read",
      "                              only; exit 0 OK, 1 DIFFERS; ENGRAM_OPERATOR_KEY lets it check",
      "                              keyed digests of a log whose key is wrapped",
      "  --segment <file>            a rollup or segment file (log rollup, log seal; card GV18);",
      "                              repeatable, segments in order: each recomputes the checkpoint it",
      "                              carries, follows the segment before it and is the cut the log",
      "                              chains at its position; a failure is FAILED, naming the file;",
      "                              with no log at --db, the files are checked alone",
    ],
    helpAfter: "hook claude-code",
    listedIn: [],
    exitCodes: [
      {
        code: 0,
        when: "OK: a checkpoint kept outside the log, signed under the pinned key, covers the whole chain",
      },
      {
        code: 1,
        when: "FAILED: a check failed; the first broken link is named; or an error, such as no log",
      },
      PLANE_EXITS.usage,
      {
        code: 3,
        when: "UNSIGNED: every check holds, but no checkpoint kept outside the log, signed under a pinned --key, covers the head",
      },
    ],
    writes: () => "none",
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.log,
  },
  {
    name: "log checkpoint",
    title: "Checkpoint the log",
    usage: "log checkpoint",
    summary: "record a checkpoint of the chain's head, signed with --key when given",
    listed: true,
    // Card TUI-W: the log verify screen reaches it (Checkpoint the log), and the palette.
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["log checkpoint"],
    allowPositionals: false,
    helpSection: [
      "log checkpoint options:",
      "  --db <path|url>             the event log (default as above); it must exist",
      "  --key <private.pem>         the operator's Ed25519 private key; without it the checkpoint is unsigned",
      "  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it",
      "  --out <file>                also write the checkpoint there, to keep outside the log",
      "  nothing is signed unless the whole log verifies first, every earlier signature under",
      "  this --key and every --checkpoint given; the key is the operator's to hold, and a",
      "  signature proves only that its holder saw that head",
    ],
    helpAfter: "log verify",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "recorded" },
      { code: 1, when: "the log does not verify, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.log,
  },
  {
    name: "log rollup",
    title: "Roll up read events",
    usage: "log rollup",
    summary:
      "move the next range's read events and their explanations into a signed, compressed file",
    listed: true,
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["log rollup"],
    allowPositionals: false,
    helpSection: [
      "log rollup options (card GV18; under any erasure mode; on this machine only):",
      "  --key <private.pem> --out <folder>   required: the checkpoint's key, the file's folder",
      "  --through <seq>             roll up to this seq (default the head); it begins where the last",
      "                              rollup ended",
      "  --entries <n>               read events one file holds at most (default 50000, the most)",
      "  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it",
      "  a file holds at most 50000 of them and 67108864 characters of JSON, and a longer range",
      "  makes as many files as it takes (card GV68): each a cut of its own, with its own number,",
      "  checkpoint and transaction, so a run stopped between two leaves a log that verifies and the",
      "  next run goes on; the projection's snapshot is saved with the last; one entry of more than",
      "  67108864 characters is refused (engram/log/cut/size) before anything is read",
      "  each read event's body leaves a stub (seq, id, actor, time, rule, returned ids), so every",
      "  decision, budget and retention sweep reads as before; a read whose reason names more than",
      "  its counts (an ask, an export, a scope listing, a by-id read, a validity time, an agent's",
      "  act) and a read through a grant stay live; a read event holds no item content, so no",
      "  erasure rewrites one; the file holds actor and item ids, which no erasure rewrites either;",
      "  nothing is cut unless the log verifies first",
    ],
    helpAfter: "log checkpoint",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "rolled up, or nothing to roll up" },
      { code: 1, when: "refused (the rule named), the log does not verify, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.log,
  },
  {
    name: "log seal",
    title: "Seal a content segment",
    usage: "log seal",
    summary:
      "copy the chain since the last segment into a signed, compressed segment file (shred only)",
    listed: true,
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["log seal"],
    allowPositionals: false,
    helpSection: [
      "log seal options (card GV18; under erasure.mode shred only; on this machine only):",
      "  --key <private.pem> --out <folder>   required: the checkpoint's key, the file's folder",
      "  --policy <preset|path>      the policy; under redact the seal is refused",
      "                              (engram/log/seal/redaction)",
      "  --entries <n>               chain entries one file holds at most (default 50000, the most)",
      "  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it",
      "  a file holds at most 50000 of them and 67108864 characters of JSON, and a longer range",
      "  makes as many files as it takes (card GV68): each a cut of its own, with its own number,",
      "  checkpoint and transaction, so a run stopped between two leaves a log that verifies and the",
      "  next run goes on; the projection's snapshot is saved with the last; one entry of more than",
      "  67108864 characters is refused (engram/log/cut/size) before anything is read",
      "  the live log keeps every event; what an erasure would rewrite must be sealed under its",
      "  person scope's data key (provenance is sealed in the file), or the seal is refused",
      "  (engram/log/seal/unsealed); ENGRAM_OPERATOR_KEY names the operator key",
    ],
    helpAfter: "log rollup",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "sealed, or nothing to seal" },
      { code: 1, when: "refused (the rule named), the log does not verify, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: ["ENGRAM_DB_URL", "ENGRAM_OPERATOR_KEY", ...HOME_ENV],
    handler: H.log,
  },
  {
    name: "log rebuild",
    title: "Rebuild the projection",
    usage: "log rebuild",
    summary:
      "rebuild the projection in place from its latest vouched snapshot and the events after",
    listed: true,
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["log rebuild"],
    allowPositionals: false,
    helpSection: [
      "log rebuild options (card GV19; on this machine only):",
      "  --db <path|url>             the event log (default as above); it must exist",
      "  --full                      replay every event, loading no snapshot",
      "  --fast                      check a snapshot by its boundary, anchor, checkpoint and the",
      "                              entries after it, without walking the chain before it",
      "  a cut (log rollup, log seal) saves the projection as a snapshot its boundary commits to;",
      "  the rebuild loads the latest one the chain vouches for, a refused one named with its check,",
      "  and replays only the events after it (a log never cut, from every event); it repairs what",
      "  log verify --projection names, and moves the reach epoch's generation so every handle",
      "  meets it; ENGRAM_OPERATOR_KEY names the operator key under shred",
    ],
    helpAfter: "log seal",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "rebuilt" },
      { code: 1, when: "an error, such as no log" },
      PLANE_EXITS.usage,
    ],
    writes: () => "state",
    env: ["ENGRAM_DB_URL", "ENGRAM_OPERATOR_KEY", ...HOME_ENV],
    handler: H.log,
  },
  {
    name: "audit export",
    title: "Export an audit report",
    usage: "audit export",
    summary: "a signed, content-free report of a window of the log: counts, head, checkpoint",
    listed: true,
    // Home at 120x40 is full; the log verify screen reaches it (a), and the palette.
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["audit export"],
    allowPositionals: false,
    helpSection: [
      "audit export options (card E9.15; on this machine only; never --server):",
      "  --from <iso> --to <iso>     the window, from <= ts < to, on the events' own times",
      "  --key <private.pem>         the operator's Ed25519 private key the report is signed with",
      "  --out <file>                write the report there (default printed)",
      "  --db <path|url>             the event log (default as above); read only, it must exist",
      "  --policy <preset|path>      the policy whose sha256 it names and the oracle judges by",
      "  --as <principal> [--level] [--member <scope>]...   a viewer: only the events it may see",
      "                              are counted, it is named by its shape, and there is no oracle",
      "  --declare <actors.json>     the actors (id, level, memberships) the oracle judges readers",
      "                              as; the oracle's count and the set's sha256 are given only with it",
      "  a DSSE envelope of an in-toto Statement: counts by decision, operation and rule, the",
      "  chain head and latest checkpoint, the policy's sha256, the schema version and the",
      "  oracle's violations; never content, an id, an actor, a scope or a reason. Nothing is",
      "  signed unless the log verifies first, every stored checkpoint under this --key",
    ],
    helpAfter: "log rebuild",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "written" },
      { code: 1, when: "the log does not verify, or an error" },
      PLANE_EXITS.usage,
    ],
    writes: (v) => (v.out === undefined ? "none" : "file"),
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.audit,
  },
  {
    name: "audit verify",
    title: "Verify an audit report",
    usage: "audit verify",
    summary: "check a signed audit report against the log: OK, FAILED or UNSIGNED",
    listed: true,
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["audit verify"],
    allowPositionals: false,
    helpSection: [
      "audit verify options (card E9.15; on this machine only; never --server):",
      "  --report <file>             the signed report audit export wrote",
      "  --key <public.pem>          the operator's Ed25519 public key, pinned",
      "  --db, --policy, --as, --level, --member, --declare   as the report was exported with",
      "  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it",
      "  in order: envelope, signature, statement, chain, head, checkpoint, counts; the counts",
      "  are recomputed from the log to the report's head, so a tampered report fails at its",
      "  signature and an edited log at the chain, the head or the counts",
      "  exit 0 OK, 1 FAILED (the failed check is named), 3 UNSIGNED (no --key)",
    ],
    helpAfter: "audit export",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "OK: every check holds under the pinned key" },
      { code: 1, when: "FAILED: a check failed and is named; or an error, such as no log" },
      PLANE_EXITS.usage,
      { code: 3, when: "UNSIGNED: every check holds, but no key was pinned" },
    ],
    writes: () => "none",
    env: ["ENGRAM_DB_URL", ...HOME_ENV],
    handler: H.audit,
  },
  {
    name: "audit ropa",
    title: "Record of processing",
    usage: "audit ropa",
    summary: "a record of processing per scope level from the policy: counts and categories only",
    listed: true,
    // Home at 120x40 is full; the log verify screen reaches it, and the palette.
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["audit ropa"],
    allowPositionals: false,
    helpSection: [
      "audit ropa options (card E9.16; on this machine only; never --server):",
      "  --policy <preset|path>      the policy the record is read from",
      "  --db <path|url>             a log to count each level's items in, by class and status;",
      "                              read only, it must exist (default none: the policy only)",
      "  GDPR Article 30(1)'s fields as far as a policy states them, per scope level: the data",
      "  subjects and classes, the reader levels and grants, the ttls and budgets, the erasure",
      "  mode and the measures turned on; the controller, the purposes and transfers are listed",
      "  as not held. Never content, an id, a scope, an actor or a reason. Evidence for the",
      "  controller's record, not the record and not a certification",
    ],
    helpAfter: "audit verify",
    listedIn: [],
    exitCodes: [{ code: 0, when: "printed" }, PLANE_EXITS.error, PLANE_EXITS.usage],
    writes: () => "none",
    env: [],
    handler: H.audit,
  },
  {
    name: "verify-receipt",
    title: "Verify an erasure receipt",
    usage: "verify-receipt",
    summary:
      "reread the log and the store for a signed erasure receipt: valid, invalid or unchecked",
    listed: true,
    // Home at 120x40 is full; the log verify screen reaches it, and the palette.
    home: false,
    group: "audit",
    positionals: [],
    options: OPTIONS["verify-receipt"],
    allowPositionals: false,
    helpSection: [
      "verify-receipt options (card E9.14; on this machine only; never --server):",
      "  --receipt <file>            the signed receipt engram erase --receipt wrote",
      "  --key <public.pem>          a trusted Ed25519 public key; repeatable; the receipt's",
      "                              signature and the log's checkpoints count only under one of",
      "                              them: after a rotation give the old and the new key",
      "  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it",
      "  --db, --policy              the log (read only) and the policy the offboarding ran under",
      "  --store, --root, --owner    the store to reread (read only), at its root as it was when",
      "                              erased from: none, a root that does not exist, another",
      "                              identity (another store, or this one moved or renamed) or a",
      "                              store without the log's live records is unchecked",
      "  in order: envelope, signature, statement, chain, head, offboarding, subject, record,",
      "  targets, complete, log, keys (under shred), each store, bytes (a SQLite log's file and",
      "  write-ahead log, read before the log is opened read only: under shred searched for the",
      "  wrapped keys, under redaction for slack; a Postgres log's are unread). Appends nothing",
      "  exit 0 valid: every check ran and agreed; 1 invalid: a check failed and is named (an",
      "  erased record or a live key present, the chain broken, a signature, a false count);",
      "  3 unchecked: no check failed, but one could not run or found what the receipt names",
      "  as left (a record in a store, a store's own history, a wrapped key or slack in the log's",
      "  bytes); what no check reaches (backups, a store's own files) is listed as the receipt",
      "  states it. A digest key held wrapped opens with $ENGRAM_OPERATOR_KEY; without it, unchecked",
    ],
    helpAfter: "audit ropa",
    listedIn: [],
    exitCodes: [
      { code: 0, when: "valid: every check ran and agreed" },
      { code: 1, when: "invalid: a check failed and is named; or an error, such as no log" },
      PLANE_EXITS.usage,
      { code: 3, when: "unchecked: none failed, but one could not run or found residue" },
    ],
    writes: () => "none",
    env: ["ENGRAM_DB_URL", "ENGRAM_OPERATOR_KEY", ...HOME_ENV],
    handler: H.verifyReceipt,
  },
  {
    name: "tui",
    title: "The terminal interface",
    usage: "tui",
    summary: "the terminal interface; --line or ENGRAM_TUI_LINE=1 for one prompt a line",
    listed: true,
    group: "machine",
    positionals: [],
    options: omit(OPTIONS.tui, ["json"]),
    parse: OPTIONS.tui,
    allowPositionals: false,
    helpSection: [
      "tui options (card E8.15b; docs/design/tui.md):",
      "  --no-color  --high-contrast  --ascii  --reduced-motion  --no-mouse",
      "                              no colour (also NO_COLOR), no hue, ASCII only, no motion, the",
      "                              mouse left to the terminal (also ENGRAM_TUI_CONTRAST=high,",
      "                              ENGRAM_TUI_ASCII=1, ENGRAM_TUI_MOTION=reduce, ENGRAM_TUI_MOUSE=0)",
      "  --quiet                     do not print the session's commands on quit",
      "  --no-saved                  neither read nor write <home>/.engram/tui.json (workspace flags only)",
      "  --screen <name>             open on home, workspace, first-run or a command's screen",
      "  --line                      line mode, for screen readers (card E8.15e; also ENGRAM_TUI_LINE=1)",
      "  the store, actor and export flags and --server fill its workspace; every action runs the",
      "  plain command it shows. Refused, exit 2, when stdout or stdin is not a terminal, CI is",
      "  set, TERM is dumb, or with --json",
    ],
    listedIn: [],
    exitCodes: [
      { code: 0, when: "quit" },
      { code: 2, when: "refused, or usage" },
    ],
    // The TUI runs until quit; each action it runs asks by its own entry's writes.
    writes: () => "process",
    // What packages/cli/src/tui reads itself (the commands it runs read their own
    // entries' variables): the workspace's, its own options, the refusals of 5.2,
    // and the terminal and shell it draws and quotes for.
    env: [
      ...PLANE_ENV,
      "ENGRAM_TUI_LINE",
      "ENGRAM_TUI_ASCII",
      "ENGRAM_TUI_CONTRAST",
      "ENGRAM_TUI_MOTION",
      "ENGRAM_TUI_MOUSE",
      // Card E8.15e: set by L for its line-mode child, which hands back over IPC on screen.
      "ENGRAM_TUI_HANDBACK",
      "ENGRAM_TUI_HANDOFF",
      "NO_COLOR",
      "CI",
      "TERM",
      "TERM_PROGRAM",
      "WT_SESSION",
      "KITTY_WINDOW_ID",
      "TMUX",
      "MSYSTEM",
      "COLORFGBG",
      "COLORTERM",
      "LANG",
      "LC_ALL",
      "LC_CTYPE",
      "PSModulePath",
      "SHELL",
      // Card E8.15d: the hook and MCP snippets look engram up on the PATH, by PATHEXT on Windows.
      "PATH",
      "PATHEXT",
    ],
    handler: H.tui,
  },
];

// HELP (docs/design/tui.md 12.2): the first line names engram tui; every
// other line is the text main printed before the registry, with the lines of
// the commands added since.

export const HELP_FIRST_LINE =
  "engram: the Engram control plane from the command line; engram tui opens the terminal interface";

/** The shared blocks of HELP, around the commands' own sections. */
const SHARED: Record<string, (specs: readonly CommandSpec[]) => readonly string[]> = {
  client: () => [
    "every command but doctor, serve, mcp, hook, key, log and import is one call to the",
    "HTTP API (import makes one write call per row): in process",
    "over the workspace its flags name, or to a running server:",
    "  --server <url>              call engram serve at <url> (default $ENGRAM_SERVER_URL);",
    "                              the server's own flags then name the log, policy and store;",
    "                              $ENGRAM_TOKEN, when set, is sent as the bearer credential",
  ],
  store: (specs) => [
    `store options (${listing(specs, "store")}):`,
    "  --store <name>              the store adapter: files, letta or mcp-memory (default files)",
    "  --root <folder>             the store folder: a Claude Code memory folder (files),",
    "                              a MemFS repository or an empty folder (letta),",
    "                              or the MCP memory server's memory.jsonl file (mcp-memory)",
    "  --owner <id>                the person whose folder it is; its memories are adopted as person:<id>",
    "  --import-valid-from <iso>   valid_from for imported memories (default each file's mtime)",
    "  --policy <preset|path>      strict, medium, permissive or a policy YAML file (default medium)",
    "  --db <path|url>             the event log: a SQLite file, :memory: for none, or postgres://...",
    "                              (default $ENGRAM_DB_URL, else <home>/.engram/engram.db)",
  ],
  actor: (specs) => [
    `actor options (${listing(specs, "actor")}):`,
    "  --as <principal>            who acts (default person:<owner>)",
    "  --level <level>             person, role, team or org (default the actor's own level)",
    "  --member <scope>            a scope the actor belongs to; repeatable (default the actor's scope)",
    "  --at <iso time>             read: the time validity windows are judged at; the read and",
    "                              the owner's sweep run at the server's clock. Any other",
    "                              command: refused, unless --test-clock is given in process",
    "  --test-clock                for tests and fixtures only: --at sets the clock of an",
    "                              in-process call that is not a read (refused with --server)",
  ],
  export: (specs) => [
    `export options (${listing(specs, "export")}):`,
    "  --otlp <url>                send each decision as an OpenTelemetry span to this OTLP/HTTP",
    "                              traces endpoint (default $ENGRAM_OTLP_URL; none if unset)",
    "  --export-jsonl <file>       append each decision as one JSON span a line to <file>",
    "                              (default $ENGRAM_EXPORT_JSONL; none if unset)",
    "  off unless named; OTEL_* variables never turn it on. A span carries the decision, its",
    "  rule, the actor, scopes and ids, never the memory's content (ADR 0043). In process",
    "  only: with --server, give them to engram serve",
  ],
  output: () => [
    "output:",
    "  --json                      machine-readable output",
    "  -h, --help                  this text",
  ],
};

/** The shared blocks before the commands' sections, and after them. */
const SHARED_BEFORE = ["client", "store", "actor"] as const;
const SHARED_AFTER = ["export", "output"] as const;

const listing = (specs: readonly CommandSpec[], list: SharedList) =>
  specs
    .filter((s) => s.listedIn.includes(list))
    .map((s) => s.name)
    .join(", ");

/**
 * The commands' sections in HELP's order: the registry's, except that a
 * section with `helpAfter` follows the block it names (moved in registry
 * order, so a chain of them keeps its order).
 */
export function sectionOrder(specs: readonly CommandSpec[]): string[] {
  const order = specs.filter((s) => s.helpSection.length > 0).map((s) => s.name);
  for (const s of specs) {
    if (s.helpAfter === undefined || s.helpSection.length === 0) continue;
    order.splice(order.indexOf(s.name), 1);
    const anchor = order.indexOf(s.helpAfter);
    if (anchor < 0) throw new Error(`${s.name}: helpAfter ${s.helpAfter} names no section`);
    order.splice(anchor + 1, 0, s.name);
  }
  return order;
}

/** HELP's commands-list line for a command. */
export const helpLine = (s: CommandSpec) => `  ${s.usage.padEnd(16)}  ${s.summary}`;

/** The help text, from the registry (or from the specs given, for the registry's tests). */
export function helpText(
  specs: readonly CommandSpec[] = REGISTRY,
  first = HELP_FIRST_LINE,
): string {
  const byName = new Map(specs.map((s) => [s.name, s]));
  const blocks: (readonly string[])[] = [
    ...SHARED_BEFORE.map((k) => (SHARED[k] as (s: readonly CommandSpec[]) => string[])(specs)),
    ...sectionOrder(specs).map((n) => byName.get(n)?.helpSection ?? []),
    ...SHARED_AFTER.map((k) => (SHARED[k] as (s: readonly CommandSpec[]) => string[])(specs)),
  ];
  const lines = [
    first,
    "",
    "usage: engram <command> [options]",
    "",
    "commands:",
    ...specs.filter((s) => s.listed).map(helpLine),
  ];
  for (const b of blocks) lines.push("", ...b);
  return `${lines.join("\n")}\n`;
}

/** A flag's place in a help line: `--k <value>`, `--guard`, or its choices. */
const flagUsage = (name: string, o: OptionSpec): string =>
  o.type === "boolean"
    ? `--${name}`
    : `--${name} <${o.choices !== undefined && o.choices.length <= 4 ? o.choices.join("|") : "value"}>`;

/** `words` wrapped into the help's right column, the first line beside `left`. */
function helpEntry(left: string, words: string): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of words.split(" "))
    if (line !== "" && line.length + 1 + w.length > 64) {
      lines.push(line);
      line = w;
    } else line = line === "" ? w : `${line} ${w}`;
  lines.push(line);
  const head = `  ${left.padEnd(26)}  `;
  const beside = head.length <= 30;
  return [
    ...(beside ? [] : [`  ${left}`]),
    ...lines.map((l, i) => (i === 0 && beside ? head : " ".repeat(30)) + l),
  ];
}

/**
 * One command's own part of the help (card GV67): its usage and summary, its
 * section, the shared blocks of the flags it takes, and every other flag of
 * its entry with the entry's own words, so no flag it takes is left out.
 */
function commandHelp(s: CommandSpec): string[] {
  const takes = (flag: string) => Object.hasOwn(s.options, flag);
  const shared: (readonly string[])[] = [];
  const block = (name: string) => {
    const [head, ...rest] = (SHARED[name] as (x: readonly CommandSpec[]) => string[])([s]);
    // The heading names every command that takes the block; here it is this one.
    shared.push([(head ?? "").replace(/ \(.*\):$/, ":"), ...rest]);
  };
  if (takes("root") && takes("store")) block("store");
  if (takes("as") && takes("member") && takes("level")) block("actor");
  if (takes("otlp") && takes("export-jsonl")) block("export");
  const said = [s.usage, ...s.helpSection, ...shared.flat()].join("\n");
  const left = Object.entries(s.options).filter(
    ([name]) => name !== "json" && !new RegExp(`--${name}(?![\\w-])`).test(said),
  );
  const own =
    left.length === 0
      ? []
      : [
          [
            s.helpSection.length === 0 ? "options:" : "other options:",
            ...left.flatMap(([name, o]) =>
              helpEntry(
                flagUsage(name, o),
                `${o.help}${o.defaultText === undefined || o.help.includes("default") ? "" : ` (default ${o.defaultText})`}`,
              ),
            ),
          ],
        ];
  const blocks = [
    ...(s.helpSection.length === 0 ? [] : [s.helpSection]),
    ...own,
    ...shared,
    ...(takes("json")
      ? [["output:", "  --json                      machine-readable output"]]
      : []),
  ];
  return [`usage: engram ${s.usage}`, `  ${s.summary}`, ...blocks.flatMap((b) => ["", ...b])];
}

/**
 * What `engram <words> --help` prints (card GV67): the help of the command
 * the words name, the longest name first (guard stats before guard), with the
 * other commands under that word named after it; a word that is no command by
 * itself (key) prints each of its commands'. Undefined for a word no command
 * begins with.
 */
export function helpFor(words: readonly string[]): string | undefined {
  const family = REGISTRY.filter((s) => word(s) === words[0]);
  if (family.length === 0) return undefined;
  const named = [...family]
    .sort((a, b) => b.name.split(" ").length - a.name.split(" ").length)
    .find((s) => s.name.split(" ").every((w, i) => w === words[i]));
  const more = (s: CommandSpec) => `  engram ${s.name} --help  ${s.summary}`;
  const others = family.filter((s) => s !== named);
  const lines =
    named === undefined
      ? family.flatMap((s, i) => [...(i === 0 ? [] : [""]), ...commandHelp(s)])
      : [
          ...commandHelp(named),
          ...(others.length === 0 || named.name.includes(" ")
            ? []
            : ["", "see also:", ...others.map(more)]),
        ];
  return `${[...lines, "", "engram --help lists every command"].join("\n")}\n`;
}

/** The first word of each command, the one `run` dispatches on. */
export const word = (s: Pick<CommandSpec, "name">) => s.name.split(" ")[0] as string;

/** The handler for each first word. */
export function handlers(
  specs: readonly CommandSpec[] = REGISTRY,
): Record<string, CommandSpec["handler"]> {
  // No prototype, so `engram toString` is an unknown command, not Object's method.
  const table: Record<string, CommandSpec["handler"]> = Object.create(null);
  for (const s of specs) table[word(s)] ??= s.handler;
  return table;
}

/** The spec of a full command name. */
export function command(name: string): CommandSpec | undefined {
  return REGISTRY.find((s) => s.name === name);
}

/** The parseArgs config a command's handler parses with: `parse`, else its `options`. */
export const parseOptions = (s: CommandSpec): Readonly<Record<string, OptionSpec>> =>
  s.parse ?? s.options;

// "Did you mean" (docs/design/tui.md 12.2): a second stderr line for an
// unknown command or flag within edit distance 2 of a known one.

/** The optimal string alignment distance: insertions, deletions, substitutions and adjacent swaps. */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  const at = (i: number, j: number) => (d[i] as number[])[j] as number;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, at(i - 2, j - 2) + 1);
      (d[i] as number[])[j] = best;
    }
  return at(a.length, b.length);
}

/**
 * The closest of `known` to `typed`, if within 2 edits and closer than the
 * length of what was typed (so `--id` suggests nothing for read rather than
 * any two-letter flag). On a tie, one that begins with what was typed
 * (`--ad` is `--add`, not `--as`), else the first in `known`'s order.
 */
export function closest(typed: string, known: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = 3;
  for (const k of known) {
    const n = editDistance(typed, k);
    const prefix = k.startsWith(typed) && !(best ?? "").startsWith(typed);
    if ((n < bestDistance || (n === bestDistance && prefix)) && n < typed.length) {
      best = k;
      bestDistance = n;
    }
  }
  return best;
}

/**
 * The flags a suggestion for `engram <w> <args>` is drawn from: a
 * subcommand's own (key list's, not key create's), else the handler's.
 */
export function suggestionFlags(w: string, args: readonly string[]): string[] {
  const sub = REGISTRY.find((s) => s.name === `${w} ${args[0] ?? ""}`);
  if (sub !== undefined) return Object.keys(sub.options);
  const first = REGISTRY.find((s) => word(s) === w);
  return first === undefined ? [] : Object.keys(parseOptions(first));
}

/** The words `engram <word>` accepts: every command's first word, and help. */
export const commandWords = (): string[] => [...new Set([...REGISTRY.map(word), "help"])];

// The budgets of card GV59's table ("The budgets"), one class a row, or one
// part of a row that names two or three figures. An entry of the inventory
// has exactly one class. No figure is the inventory's own: a budget that
// proves impossible is recorded by the part that finds it, never raised here.

/** What an entry's cost is judged at: a fresh process, one that has answered once, or each as its surface runs it. */
export type Process = "cold" | "warm" | "either";

export interface Budget {
  /** The row of card GV59's table, in a few words. */
  what: string;
  process: Process;
  /**
   * The limits in milliseconds, by percentile, at the middle store size.
   * Empty for a class the card gives no fixed number.
   */
  limits: Readonly<Partial<Record<"p50_ms" | "p95_ms" | "p99_ms", number>>>;
  /** What the limits say of the largest size, or beside a percentile. */
  also?: string;
}

export const BUDGETS = {
  guard: {
    what: "the guard, served and warm: the registered service level",
    process: "warm",
    limits: { p50_ms: 10, p99_ms: 50 },
    also: "registered (ADR 0073); never loosened by card GV59",
  },
  hook: {
    what: "the hook, per tool call",
    process: "cold",
    limits: { p95_ms: 500 },
    also: "150 ms over Node's own start is the aim; 0.5 s at the very most",
  },
  command: {
    what: "a CLI command on one item, one actor or one page of results, whole",
    process: "cold",
    limits: { p95_ms: 500 },
  },
  served: {
    what: "an HTTP route or an MCP tool",
    process: "warm",
    limits: { p95_ms: 100 },
    also: "0.5 s at the largest store",
  },
  start: {
    what: "a server, from launch to the first correct answer",
    process: "cold",
    limits: { p95_ms: 500 },
  },
  "console-first": {
    what: "the console's first page usable",
    process: "cold",
    limits: { p95_ms: 500 },
  },
  "console-page": {
    what: "each later page of the console",
    process: "warm",
    limits: { p95_ms: 200 },
  },
  "console-key": {
    what: "each filter, sort or key press of the console",
    process: "warm",
    limits: { p95_ms: 50 },
  },
  "tui-first": {
    what: "the terminal interface's first screen",
    process: "cold",
    limits: { p95_ms: 500 },
  },
  "tui-key": {
    what: "each key press of the terminal interface",
    process: "warm",
    limits: { p95_ms: 50 },
  },
  gateway: {
    what: "the gateway's own added time to the first token",
    process: "warm",
    limits: {},
    also: "reported against a direct call to the same upstream, driven as low as it goes",
  },
  whole: {
    what: "work that must read or rewrite everything",
    process: "either",
    limits: {},
    also: "first output within 0.5 s, progress after it, a measured rate, and a proof that the disk, the hash or the data limits it",
  },
  developer: {
    what: "a developer command",
    process: "cold",
    limits: {},
    also: "measured, and made as fast as possible with every check kept",
  },
} as const satisfies Readonly<Record<string, Budget>>;

export type BudgetClass = keyof typeof BUDGETS;

/** Card GV59, part b: the sizes an entry that reads the log, or a store, is measured at. */
export const SIZES = {
  small: { items: 100, events: 1_000 },
  middle: { items: 10_000, events: 100_000 },
  large: { items: 100_000, events: 1_000_000 },
} as const;
export type Size = keyof typeof SIZES;

/**
 * What an entry's cost can grow with: card GV59's list (items, events,
 * grants, scopes, rules, versions, text length, result count), and what the
 * surfaces add to it.
 */
export const INPUTS = {
  items: "items the log holds",
  events: "events the log holds",
  grants: "grants on the items, or to the asker",
  scopes: "scopes the asker is a member of, or may read",
  rules: "rules of the policy",
  versions: "versions of one item, or the length of its lineage",
  text: "length of the text given: a question, a content, a command line",
  results: "how much is returned: items, events, rows",
  partitions: "partitions of the text index the asker may read",
  audience: "members an audience names",
  candidates: "candidates an external retriever proposes",
  records: "records or files the store holds",
  files: "files read from outside the log: sessions, exports, harness memory",
  bytes: "size of the file read or written",
  steps: "steps of the workload replayed",
  cases: "cases of the policy suite",
  keys: "keys the key file holds",
  requests: "requests waiting: approvals, asks, held answers, notices",
  findings: "lint findings open",
  marks: "opt-outs, withholds, holds or other marks a person has set",
  facts: "facts the twin's profile holds",
  segments: "sealed segments and checkpoints of the log",
  commands: "commands of the registry",
  tools: "tools the session lists",
  code: "source files, tests or configs worked through",
} as const;
export type Input = keyof typeof INPUTS;

/** Card GV59, part b: what the log is kept in, and the store beside it. */
export const BACKENDS = ["sqlite", "postgres"] as const;
export type Backend = (typeof BACKENDS)[number];
export const STORES = ["none", "files"] as const;
export type StoreKind = (typeof STORES)[number];

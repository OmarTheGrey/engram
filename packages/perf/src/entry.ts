// What one entry of the inventory is (card GV59a), and what the annotation
// tables under ./spec/ say of a thing a surface's source names.

import type { Backend, BudgetClass, Input, Size, StoreKind } from "./budgets.ts";
import type { ServerName } from "./spec/servers.ts";

/** The surfaces, in the listing's order. */
export const SURFACES = {
  cli: "commands of the CLI, their variants and other spellings, and its help",
  hook: "the harness hooks, as a harness runs them, and their own processes",
  http: "routes of the HTTP API, and what else the servers' apps answer",
  mcp: "tools of both MCP profiles, the optional ones, resources, prompts and listings",
  tui: "screens, buttons and keys of the terminal interface",
  console: "pages and controls of the console",
  pi: "the pi extension's and package's tools, commands and handlers",
  kit: "the adapter kit's calls",
  "ai-sdk": "the AI SDK adapter's middleware and tools",
  store: "each store adapter's operations",
  plane: "the Plane's methods",
  task: "work that runs beside a call: adoption, sweeps, watches, flushes, exports",
  process: "each long-running process, started and stopped",
  make: "the Makefile's targets",
} as const;
export type Surface = keyof typeof SURFACES;

/** The products that take no work (ADR 0072, decision 15): listed and measured, never worked on. */
export type Frozen = "twin" | "distill";

export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [k: string]: Json };

/**
 * How card GV59b's harness runs an entry. A string value that begins with `$`
 * names something of the prepared world (./world.ts, WORLD): an item's id, a
 * read's id, a file. `fresh` is on the entry, not here.
 */
export type Run =
  | {
      by: "process";
      /** The words after `engram`. */
      argv: readonly string[];
      /** Written to standard input: a string as it is, anything else as its JSON (a hook's call). */
      stdin?: Json;
      /** The exit code of a right answer, when not 0. */
      exit?: number;
    }
  | {
      /** Sent to the entry's server (Entry.server). */
      by: "request";
      method: string;
      path: string;
      /** Headers beside the content type: the actor's key on a server with credentials. */
      headers?: Readonly<Record<string, string>>;
      body?: Json;
      /** The status of a right answer, when not 200. */
      status?: number;
      /** This many are sent at once, and each one's time is a sample: what is batched forms no batch alone. */
      together?: number;
      /** Each sample is a server's first request since it started: what it does once a process is in it. */
      first?: true;
    }
  | {
      by: "mcp";
      profile: "agent" | "c7";
      /** How the session is held: `argv` launched over stdio, or the entry's server over HTTP. */
      transport: "stdio" | "http";
      argv: readonly string[];
      method: string;
      params?: Json;
      /** Tools called first in the same session, untimed: what the call rests on. */
      first?: readonly { name: string; arguments: Json }[];
      /** The tool may answer with a plan first; the same call with its token carries it out. */
      confirm?: true;
    }
  | {
      by: "keys";
      /** The line that starts it: a terminal of 120 by 36, on the world's workspace. */
      argv: readonly string[];
      /**
       * What is done before the clock starts, in order: `type <text>` types it,
       * `focus <id>` tabs until that field or button has the focus, `size <w>x<h>`
       * is a resize, `see <text>` waits until it is on the screen, and anything
       * else is sent as it is, each once the screen is still.
       */
      before: readonly string[];
      /** What is timed, sent whole: a key, a wheel step or a click as a terminal sends it, or `size <w>x<h>`. */
      press: string;
      /** The key table's action, or the kind of input: part b times every entry and ranks one a group, at its worst screen. */
      group: string;
    }
  | {
      by: "page";
      /**
       * The console build it is in: the one engram serve serves, or `make
       * ui-frozen`'s, which no command serves: a harness hands its folder to
       * the server's app itself, as test/e2e/console.ts does.
       */
      build: "console" | "frozen";
      hash: string;
      /** What is done on the page before the clock starts, so that the control is there. */
      steps?: readonly Step[];
      /** The control acted on; absent, the page itself is opened. */
      act?: Act;
      /** The window's width in pixels, for a control that only a narrow one shows; else 1360. */
      width?: number;
    }
  | {
      by: "lifecycle";
      argv: readonly string[];
      /** start: launch to the first right answer to `probe`. stop: the signal to the exit. */
      phase: "start" | "stop";
      probe: string;
      /** For a stop: this many of an entry's requests are sent and not yet answered when it is told. */
      flight?: { entry: string; requests: number };
    }
  | {
      by: "call";
      /** The module and what is called on it, in process. */
      module: string;
      call: string;
      args: Json;
      /** A pi session's own tools called before it, untimed. */
      first?: readonly { name: string; arguments: Json }[];
    }
  | { by: "make"; target: string; vars?: Readonly<Record<string, string>> }
  | {
      /** It cannot be run by itself: why, and the entry (by id) measured in its place, if one is. */
      by: "none";
      why: string;
      standsIn: string | null;
    };

/** One act on a page: the first element the selector finds, the event a person makes, and what is typed or chosen. */
export interface Act {
  selector: string;
  event: "click" | "change" | "submit" | "keydown";
  /**
   * Typed into a field, pressed (`keydown`), or a file's path given to a file
   * field. A select takes the option of this value, or with none its last; a
   * checkbox or a radio is clicked.
   */
  text?: string;
}
export type Step = Act;

/**
 * A server an entry is asked of, started by a harness and stopped after. A
 * log's writer lease lets one server at a time write it, so a harness stops
 * one before it starts another on the same log.
 */
export interface Server {
  name: string;
  /** The words after `engram`. */
  argv: readonly string[];
  /** A pattern of the line that says it is ready; its address is the first URL of that line. */
  ready: string;
}

/**
 * What a right answer is, so that a fast wrong one is never a good time: a
 * harness refuses to time an entry whose answer is not this. Each entry has
 * at least one of these, or says why its answer is empty.
 */
export interface Answer {
  /** A pattern the answer's text matches: what a command printed, a body, a tool's text, a call's result as JSON. */
  says?: string;
  /** How many there are at least at a path of the answer's data (`items`, `evidence.items`). */
  counts?: readonly [at: string, least: number];
  /** The events the call appends to the log, at least this many of each operation. */
  appends?: Readonly<Record<string, number>>;
  /** What is drawn is not what was drawn before. */
  changes?: true;
  /** What a right answer shows on the screen that has the mark of a failure: a pattern of its line. */
  fails?: string;
  /** The answer is nothing, or a refusal, and why that is what it is asked for. */
  empty?: string;
  /** Something else says it: an exit code alone, or another entry's answer. */
  judged?: string;
}

export interface Entry {
  /** Stable: `<surface>/<name>`, with `#<variant>` for another path through the same thing. */
  id: string;
  surface: Surface;
  name: string;
  class: BudgetClass;
  /**
   * What its cost is expected to grow with. An expectation, not a limit on
   * what is measured: `sizes` follows from what it opens.
   */
  inputs: readonly Input[];
  /** The sizes it is measured at: all three when it opens a log or a store, so growth nobody expected is seen. */
  sizes: readonly Size[];
  /** What the log is kept in, for one that opens a log. */
  backends: readonly Backend[];
  /** The store beside it: files alone for one that is refused with none; empty for one that opens no log, or names a store of its own. */
  stores: readonly StoreKind[];
  frozen: Frozen | null;
  run: Run;
  /**
   * Whether one run uses up what it needs (an approval decides its request
   * once), so each sample needs a fresh copy of the prepared world. A copy at
   * another path is another store to the plane, whose first read adopts every
   * file of it under a new id: a harness puts the copy back in the same place.
   */
  fresh: boolean;
  /** `engram` command lines run first on each sample, untimed: what the example needs that the world does not hold. */
  before: readonly (readonly string[])[];
  /** Which of the world's logs it runs over. */
  log: Log;
  /** A refusal is the right answer: what is not built, or what a model may not do. */
  refused: boolean;
  answer: Answer;
  /** The server it is asked of; null for one that asks none. */
  server: Server | null;
  /** The environment it runs in, beside the world's. */
  env: Readonly<Record<string, string>>;
  /** The file that defines it. */
  source: string;
  note?: string;
}

/**
 * The logs of the prepared world (./world.ts, LOGS): its main one; `plain`,
 * which holds no question asked of the person and no memory file Engram did
 * not write; `shred`, one under erasure.mode shred; `erased`, one the person
 * was erased from.
 */
export type Log = "main" | "plain" | "shred" | "erased";

/** What the annotation tables say of one thing: everything the source does not. */
export interface Spec {
  class: BudgetClass;
  inputs: readonly Input[];
  run: Run;
  frozen?: Frozen;
  fresh?: true;
  before?: readonly (readonly string[])[];
  log?: Log;
  refused?: true;
  /** The server it is asked of, by its name in ./spec/servers.ts. */
  server?: ServerName;
  /** What a right answer is, when a rule gives it; else it is in ./spec/answers.ts. */
  answer?: Answer;
  env?: Readonly<Record<string, string>>;
  note?: string;
  /** Other paths through the same thing whose cost differs, by a short name. */
  variants?: Readonly<Record<string, Variant>>;
}

export type Variant = Pick<Spec, "run"> & Partial<Omit<Spec, "variants">>;

/** A thing a surface's source names, before it is joined with its annotation. */
export interface Found {
  name: string;
  source: string;
}

/** A disagreement between the sources and the annotations. */
export interface Problem {
  surface: Surface;
  name: string;
  what: "no entry" | "names nothing" | "two entries" | "stands in for nothing" | "no answer";
}

// What one entry of the inventory is (card GV59a), and what the annotation
// tables under ./spec/ say of a thing a surface's source names.
import type { Backend, BudgetClass, Input, Size, StoreKind } from "./budgets.ts";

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
      by: "request";
      /** Which server answers: engram serve, engram mcp --http, engram gateway. */
      server: "serve" | "mcp" | "gateway";
      method: string;
      path: string;
      /** Headers beside the content type and, on a server with credentials, the actor's key. */
      headers?: Readonly<Record<string, string>>;
      body?: Json;
      /** The status of a right answer, when not 200. */
      status?: number;
    }
  | {
      by: "mcp";
      profile: "agent" | "c7";
      /** engram mcp's flags that must be given for it to be listed. */
      flags?: readonly string[];
      method: string;
      params?: Json;
      /** The tool may answer with a plan first; the same call with its token carries it out. */
      confirm?: true;
    }
  | {
      by: "keys";
      /** The command whose screen is opened first (the palette: `;`, its title, enter); Home when absent. */
      open?: string;
      /** The flags `engram tui` is started with to begin on a screen no command opens. */
      start?: readonly string[];
      /**
       * Keys pressed before the clock starts, as a terminal sends them; `focus
       * <id>` is a tab until that field or button has the focus.
       */
      before?: readonly string[];
      /** The keys timed, as a terminal sends them. */
      press: readonly string[];
    }
  | {
      by: "page";
      /** The console build it is in: the one engram serve serves, or `make ui-frozen`'s. */
      build: "console" | "frozen";
      hash: string;
      /** The control acted on; absent, the page itself is opened. */
      act?: { selector: string; event: string };
    }
  | {
      by: "lifecycle";
      argv: readonly string[];
      /** start: launch to the first right answer to `probe`. stop: the signal to the exit. */
      phase: "start" | "stop";
      probe: string;
    }
  | {
      by: "call";
      /** The module and what is called on it, in process. */
      module: string;
      call: string;
      args: Json;
    }
  | { by: "make"; target: string; vars?: Readonly<Record<string, string>> }
  | {
      /** It cannot be run by itself: why, and the entry (by id) measured in its place, if one is. */
      by: "none";
      why: string;
      standsIn: string | null;
    };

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
   * once), so each sample needs a fresh copy of the prepared world.
   */
  fresh: boolean;
  /** `engram` command lines run first on each sample, untimed: what the example needs that the world does not hold. */
  before: readonly (readonly string[])[];
  /** Which of the world's logs it runs over. */
  log: Log;
  /** A refusal is the right answer: what is not built, or what a model may not do. */
  refused: boolean;
  /** The file that defines it. */
  source: string;
  note?: string;
}

/**
 * The logs of the prepared world (./world.ts, LOGS): its main one; `plain`,
 * which holds no question asked of the person and no memory file Engram did
 * not write; `shred`, one under erasure.mode shred.
 */
export type Log = "main" | "plain" | "shred";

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
  what: "no entry" | "names nothing" | "two entries" | "stands in for nothing";
}

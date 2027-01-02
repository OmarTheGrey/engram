// Card E8.20: what every CLI-supplied MCP tool shares. The tools are the CLI
// operations that are not a surface (serve, mcp, tui and the hooks' stdin
// modes are), supplied to the MCP server `engram mcp` launches (card E8.18's
// `extraTools`; packages/mcp cannot import packages/cli). Each tool runs the
// very function its command runs, so there is one implementation:
//
//   - a local operation (doctor, discover, keys, the operator key, log and
//     audit verification, verify-receipt, hook install) runs its registry
//     command through `run`, with `--json` where the command has it, in an
//     Io that captures what it prints (`runCli`), as the TUI's runner does;
//   - an operation on the workspace (import, the subject export, erase, the
//     audit statement) calls its route through the session's client, so it
//     works in process and over --server alike, and does here only what the
//     CLI does around the call: read the file, sign, write the file.
//
// Three rules hold for every tool (the orchestrator's amendment of
// 2026-12-04, decisions 3 and 4 of the card's brief):
//   - paths: a path a tool reads or writes is resolved against the project
//     (the folder the server was launched in) and must lie inside it, inside
//     the workspace's `.engram` folder (the log's folder, or <home>/.engram),
//     inside the key folder (<home>/.engram-keys), or inside a folder the
//     launch named with --allow-path; anything else is refused, naming why;
//   - secrets: a created API key is written to a file only its owner may read
//     (writeSecret), and the answer gives the path, the key's id and its
//     masked form, never the key; a passphrase is read from a file, never
//     taken as an argument;
//   - answers: text a person can read and a structured object, neither ever
//     holding a secret; a usage error or a failure is `ok: false` naming what
//     to change.
import { execFileSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  rmSync,
  writeSync,
} from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, resolve, win32 } from "node:path";
import type { Actor, Durability } from "@engram/core";
import { inLanding, LeaseLostError, logUnavailable, logUnavailableWords } from "@engram/core";
import type { EngramClient } from "@engram/sdk";
import { CallError } from "../connect.ts";
import { codexHome } from "../harness-settings.ts";
import { type Io, run } from "../run.ts";
import {
  canonical,
  KEY_FOLDER,
  type PlaceKind,
  type Places,
  protectedHit,
  protectedPlaces,
  SECRETS_FOLDER,
  within,
  workspaceDotEngram,
} from "../secret-places.ts";
import { dbTarget, MEMORY_DB, UsageError } from "../setup.ts";

/** The workspace flags `engram mcp` was launched with, which a local tool falls back on. */
export interface LaunchFlags {
  db?: string;
  policy?: string;
  store?: string;
  root?: string;
  owner?: string;
  importValidFrom?: string;
  /** The server --server or ENGRAM_SERVER_URL named; the log and the store are then the server's. */
  server?: string;
  /** The toolsets --toolsets listed, when it named any (engram_install carries them). */
  toolsets?: readonly string[];
  /**
   * `engram mcp --noninterference` (card GV31): a tool whose disclosure is
   * refused is refused, and a stripped one answers what no other actor's act
   * moves (CliTool.disclosure).
   */
  noninterference?: boolean;
  /**
   * `engram mcp --durability` (card GV6): the mode the session's own log
   * commits under, which engram_doctor states; absent over --server, where
   * the server's mode is the server's to state.
   */
  durability?: Durability;
}

/**
 * What a tool's answer is drawn from, for `engram mcp --noninterference`
 * (card GV31's second fix pass, ADR 0047's amendment): `route`, the routes
 * alone, through the session's clients, whose answers the option transforms;
 * `own`, only the caller's own data (files it names or makes, its own keys,
 * its project's harness files), which no other actor's act moves; `whole`,
 * the whole log or the machine, which others' acts move.
 */
export interface ToolDisclosure {
  from: "route" | "own" | "whole";
  /**
   * Under the option, for a `whole` answer (or a route tool's whole-log
   * branch): refused with a next line, stripped to what no other actor's act
   * moves, or kept as a listed limit (NONINTERFERENCE_LIMITS).
   */
  under?: "refused" | "stripped" | "limit";
  /** The arguments it is refused under, when only some are; every call otherwise. */
  refuses?: (args: Record<string, unknown>) => boolean;
  reason: string;
}

/**
 * The refusal of a call under `engram mcp --noninterference` whose tool
 * answers from the whole log (its disclosure refused), else undefined.
 */
export function noninterferenceRefusal(
  tool: Pick<CliTool, "name" | "command" | "disclosure">,
  args: Record<string, unknown>,
  ctx: Pick<ToolContext, "launch">,
): ToolRefusal | undefined {
  const d = tool.disclosure;
  if (ctx.launch.noninterference !== true || d.under !== "refused") return undefined;
  if (d.refuses !== undefined && !d.refuses(args)) return undefined;
  return new ToolRefusal(
    `${tool.name} is refused under engram mcp --noninterference: ${d.reason}`,
    "deny",
    `the operator runs engram ${tool.command} on this machine, outside a --noninterference session`,
  );
}

/**
 * Whether the session's server answers under --noninterference (card GV31's
 * third fix pass): this launch's own flag, or GET /viewer's signal from the
 * server it calls; a tool then says what is not answered, never reading a
 * field's absence as zero.
 */
export async function servedNoninterference(
  ctx: Pick<ToolContext, "launch" | "client">,
): Promise<boolean> {
  if (ctx.launch.noninterference === true) return true;
  const { data } = await ctx.client.GET("/api/v1/viewer");
  return data?.noninterference === true;
}

/** What a tool runs with: the launch's Io, flags, client and actors. */
export interface ToolContext {
  /** The launch's Io: cwd is the project, home the user's home, env the launch's environment. */
  io: Io;
  launch: LaunchFlags;
  /** The session's client: in process over the launch workspace, or to the named server. */
  client: EngramClient;
  /**
   * The client of the authority actor's calls (card E8.18): under delegation
   * it marks each request as delegated, and over --server it carries the
   * authority credential; the content client otherwise.
   */
  authorityClient: EngramClient;
  /** Runs `fn` so the events it appends are attested as a delegated act (ADR 0060); `fn` itself otherwise. */
  asAuthority<T>(fn: () => Promise<T>): Promise<T>;
  /** The content actor: the launch principal with source model (every write of content). */
  content: Actor;
  /**
   * The authority actor under delegation (the amendment's decision B): the
   * same principal with source user, for every governance act; undefined
   * under `--authority model`, where a governance tool answers the plane's
   * deny, or, for an act with no plane decision, a refusal.
   */
  authority: Actor | undefined;
  /** Folders the launch named with --allow-path, absolute. */
  allowPaths: readonly string[];
  /**
   * Asks the person a yes or no question through the MCP client, where the
   * client declared form elicitation (card TW62; ADR 0067 decision 6):
   * absent outside an MCP session.
   */
  ask?(message: string, field: string): Promise<"accept" | "decline" | "cancel" | "unsupported">;
  /**
   * In a confirmed call's run, what its plan bound (ToolPlan.bound) as the
   * confirm step showed it: absent outside the MCP dispatch and for a plan
   * that binds nothing beyond the arguments.
   */
  confirmed?: unknown;
  /** Tells the client how far a long work is, when its call asked (card GV59d6). */
  say?: ((line: string) => void) | undefined;
}

/**
 * Asks the person in the client before a person act this session makes for
 * them (card TW62): null when they declined or dismissed it (nothing is
 * done), `elicitation` when they accepted, {} when the client cannot be asked
 * (the act goes on, recorded as not asked).
 */
export async function askPersonFirst(
  ctx: ToolContext,
  message: string,
): Promise<{ asked?: "elicitation" } | null> {
  const answer =
    (await ctx.ask?.(
      `Your agent will act for you: ${message}. Tick to let it; it is recorded as your agent's act and shown to you until you mark it seen.`,
      "Let my agent do this",
    )) ?? "unsupported";
  if (answer === "decline" || answer === "cancel") return null;
  return answer === "accept" ? { asked: "elicitation" } : {};
}

/** Why an answer is an error, as the agent profile's `next:` table keys it (ADR 0060 decision 8). */
export type AnswerOutcome = "deny" | "invalid" | "failure" | "log_unavailable" | "lease_lost";

/** A tool's answer: `ok` false is an MCP error result; neither part ever holds a secret. */
export interface ToolAnswer {
  ok: boolean;
  text: string;
  structured: Record<string, unknown>;
  /**
   * For an error: deny (the plane's or the launch's), invalid (the arguments),
   * failure, or a log that could not answer (card GV21); invalid when absent.
   */
  outcome?: AnswerOutcome;
  /** For an error: the tool's own `next:` line, in place of the outcome's (card TW38). */
  next?: string;
  /** `text` is the whole answer, and `structured` its fields for a program (card GV59e2). */
  words?: true;
}

/** The plan an irreversible act binds its confirm token to (card E8.18's tokens). */
export interface ToolPlan {
  /** The tool's name. */
  tool: string;
  /** What the act does, one line each, in words; no secret, no content. */
  steps: string[];
  /** The arguments as the act will run them: paths absolute, defaults filled in. */
  resolved: Record<string, unknown>;
  /**
   * What the plan rests on besides the arguments (card GV50's review: the
   * plane's own plan of an offboarding), bound into the confirm token with
   * them, so a token whose plan moved is refused, and handed to the run as
   * `ToolContext.confirmed`, so the act names the plan that was shown.
   */
  bound?: unknown;
}

/** A JSON Schema object of the subset the tools use: strings, booleans, numbers, string arrays and objects of strings. */
export interface ToolSchema {
  type: "object";
  properties: Record<string, PropertySchema>;
  required?: string[];
  additionalProperties: false;
}
export type PropertySchema =
  | { type: "string"; description: string; enum?: string[] }
  | { type: "boolean"; description: string }
  | { type: "number"; description: string; minimum?: number; maximum?: number }
  | { type: "array"; description: string; items: { type: "string" } }
  | {
      type: "array";
      description: string;
      items: {
        type: "object";
        properties: Record<string, { type: "string"; description: string }>;
        required: string[];
        additionalProperties: false;
      };
    };

/** MCP's tool annotations (2025-06-18): every CLI tool is closed-world. */
export interface ToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: false;
}

export interface CliTool {
  name: string;
  /**
   * The toolset `engram mcp --toolsets` names it by (ADR 0060 decision 13):
   * data, keys and machine are this card's; the audit tools join the built-in
   * audit toolset.
   */
  toolset: string;
  /** A minimal valid call, shown with an invalid-arguments refusal. */
  example: Record<string, unknown>;
  /** The CLI command it runs, as the registry names it, or "none" with the reason. */
  command: string;
  description: string;
  inputSchema: ToolSchema;
  annotations: ToolAnnotations;
  /**
   * True when the act is a governance or operator act, run as the authority
   * actor; refused or denied under `--authority model` (see ToolContext).
   */
  authority: boolean;
  /** For an irreversible act: the plan a confirm token binds, computed without acting. */
  plan?: (args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolPlan | undefined>;
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolAnswer>;
  /** What its answer is drawn from, and what `engram mcp --noninterference` does with it. */
  disclosure: ToolDisclosure;
  /**
   * Taken only from a verified actor (card GV50, item 4): `engram mcp --http
   * --insecure-loopback`, whose actor is self-asserted, refuses it, as the
   * server refuses its route there (POST /erase, 403 unverified_actor).
   */
  verifiedOnly?: true;
}

/** An answer naming what went wrong and what to change. */
export const refused = (
  text: string,
  structured: Record<string, unknown> = {},
  outcome: AnswerOutcome = "invalid",
  next?: string,
): ToolAnswer => ({
  ok: false,
  text,
  structured: { refused: text, ...structured },
  outcome,
  ...(next === undefined ? {} : { next }),
});

/**
 * A refusal thrown inside a tool: run turns it into `refused`, with its
 * outcome, and its own `next:` line when the outcome's would not say what to
 * do instead (card TW38).
 */
export class ToolRefusal extends Error {
  readonly outcome: AnswerOutcome;
  readonly next: string | undefined;
  constructor(message: string, outcome: AnswerOutcome = "invalid", next?: string) {
    super(message);
    this.name = "ToolRefusal";
    this.outcome = outcome;
    this.next = next;
  }
}

/**
 * The arguments checked against the schema: required ones present, no
 * unknown ones, each of its type. A failure names the argument and the shape.
 */
export function checkArgs(schema: ToolSchema, args: unknown): Record<string, unknown> {
  if (typeof args !== "object" || args === null || Array.isArray(args))
    throw new ToolRefusal("the arguments are not an object");
  const given = args as Record<string, unknown>;
  for (const key of Object.keys(given))
    if (!Object.hasOwn(schema.properties, key))
      throw new ToolRefusal(
        `unknown argument ${key}; this tool takes ${Object.keys(schema.properties).join(", ") || "none"}`,
      );
  for (const key of schema.required ?? [])
    if (given[key] === undefined) throw new ToolRefusal(`give ${key}`);
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined) continue;
    const p = schema.properties[key] as PropertySchema;
    const bad = (what: string) => new ToolRefusal(`${key} must be ${what}`);
    if (p.type === "string") {
      if (typeof value !== "string" || value === "") throw bad("a non-empty string");
      if (p.enum !== undefined && !p.enum.includes(value)) throw bad(`one of ${p.enum.join(", ")}`);
    } else if (p.type === "boolean") {
      if (typeof value !== "boolean") throw bad("true or false");
    } else if (p.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) throw bad("a number");
      if (p.minimum !== undefined && value < p.minimum) throw bad(`at least ${p.minimum}`);
      if (p.maximum !== undefined && value > p.maximum) throw bad(`at most ${p.maximum}`);
    } else if (!Array.isArray(value)) throw bad("a list");
    else if (p.items.type === "string") {
      if (!value.every((v) => typeof v === "string" && v !== "")) throw bad("a list of strings");
    } else
      for (const v of value) {
        if (typeof v !== "object" || v === null || Array.isArray(v))
          throw bad(`a list of objects with ${p.items.required.join(" and ")}`);
        for (const k of Object.keys(v))
          if (!Object.hasOwn(p.items.properties, k))
            throw bad(`a list of objects with ${p.items.required.join(" and ")} only`);
        for (const k of p.items.required)
          if (typeof (v as Record<string, unknown>)[k] !== "string")
            throw bad(`a list of objects with ${p.items.required.join(" and ")}`);
      }
  }
  return given;
}

/** Runs a tool: its arguments checked, a refusal or a usage error answered, never thrown. */
export async function runTool(tool: CliTool, args: unknown, ctx: ToolContext): Promise<ToolAnswer> {
  try {
    const checked = checkArgs(tool.inputSchema, args ?? {});
    const refusal = noninterferenceRefusal(tool, checked, ctx);
    if (refusal !== undefined) throw refusal;
    // Card GV21: a tool runs core in this process, so a loss after its commit is
    // told what it had recorded, and never in the driver's words.
    return await inLanding(ctx.content.id, async () => tool.run(checked, ctx));
  } catch (e) {
    if (e instanceof ToolRefusal) return refused(e.message, {}, e.outcome, e.next);
    // A usage error a command function raised names the argument to change.
    if (e instanceof UsageError) return refused(`${tool.name}: ${e.message}`);
    if (logUnavailable(e))
      return refused(
        `${tool.name}: ${logUnavailableWords(e)}`,
        {},
        e instanceof LeaseLostError ? "lease_lost" : "log_unavailable",
      );
    return refused(
      `${tool.name} failed: ${e instanceof Error ? e.message : String(e)}`,
      {},
      // Card GV21's second review: an import or an erasure whose log went away
      // part of the way is never told to be made again.
      e instanceof CallError && (e.code === "log_unavailable" || e.code === "lease_lost")
        ? e.code
        : "failure",
    );
  }
}

/** A tool's plan, its arguments checked; a refusal is thrown as a ToolRefusal. */
export async function planTool(
  tool: CliTool,
  args: unknown,
  ctx: ToolContext,
): Promise<ToolPlan | undefined> {
  if (tool.plan === undefined) throw new ToolRefusal(`${tool.name} needs no confirmation`);
  const checked = checkArgs(tool.inputSchema, args ?? {});
  const refusal = noninterferenceRefusal(tool, checked, ctx);
  if (refusal !== undefined) throw refusal;
  return tool.plan(checked, ctx);
}

/** The folder a new operator key goes in by default: outside the log's folder and any repository. */
export { KEY_FOLDER, SECRETS_FOLDER } from "../secret-places.ts";

/** The places the launch's own files lie (secret-places.ts): the tools and the hook share them. */
export function placesOf(ctx: Pick<ToolContext, "io" | "launch">): Places {
  let log: string | undefined;
  if (ctx.launch.server === undefined && ctx.launch.db !== ":memory:") {
    const target = dbTarget(ctx.launch.db, ctx.io);
    if (target.backend === "sqlite" && target.path !== MEMORY_DB) log = resolve(target.path);
  }
  return {
    home: ctx.io.home,
    project: resolve(ctx.io.cwd),
    log,
    roots:
      ctx.launch.server === undefined && ctx.launch.root !== undefined
        ? [resolve(ctx.io.cwd, ctx.launch.root)]
        : [],
    codexHome: codexHome(ctx.io),
  };
}

/**
 * The workspace's `.engram` folder: the SQLite log's folder when it is named
 * `.engram`, else <home>/.engram; never the log's folder as such (finding
 * E8.20-3: a log at <home>/engram.db makes no tool folder of the home).
 */
export function workspaceFolder(ctx: Pick<ToolContext, "io" | "launch">): string {
  return workspaceDotEngram(placesOf(ctx).log, ctx.io.home);
}

/** The tool-owned folders a tool's paths may lie in (see the module comment). */
export function allowedFolders(ctx: Pick<ToolContext, "io" | "launch" | "allowPaths">): string[] {
  return [
    resolve(ctx.io.cwd),
    workspaceFolder(ctx),
    join(ctx.io.home, ".engram"),
    join(ctx.io.home, KEY_FOLDER),
    ...ctx.allowPaths.map((p) => resolve(ctx.io.cwd, p)),
  ];
}

/**
 * What a path argument is for, and so which protected places it may name
 * (findings E8.20-1 and E8.20-2):
 *   - content: a file whose text a tool reads (an import): none;
 *   - key: a key a tool reads and never echoes (key, passphrase_file, an
 *     identity, the current operator key): the secrets and key folders;
 *   - artifact: a report, receipt or checkpoint a verification reads: the
 *     tools' output folders;
 *   - log: the event log a tool opens: the log;
 *   - keyfile: the API key file: keys.json;
 *   - listing: a folder discover walks for names and sizes: the store roots;
 *   - out: a new file a tool writes: the output folders; never an existing file;
 *   - secret: a new secret file: only inside the secrets or key folders;
 *     never an existing file.
 */
export type PathUse =
  | "content"
  | "key"
  | "artifact"
  | "log"
  | "keyfile"
  | "listing"
  | "out"
  | "secret";

const ALLOW: Record<PathUse, readonly PlaceKind[]> = {
  content: [],
  key: ["secrets", "keys"],
  artifact: ["output"],
  log: ["log"],
  keyfile: ["keyfile"],
  listing: ["store"],
  out: ["output"],
  secret: ["secrets", "keys"],
};

/**
 * `path` resolved against the project and checked for `use`; the canonical
 * path it checked is returned, so the file opened is the one judged. Refused
 * (a ToolRefusal, naming `what`) when it lies outside the tool-owned folders
 * (the launch's log excepted, for a log), when it is or lies under a
 * protected place its use may not name, when a secret's file lies outside
 * the secrets and key folders, and when a new file's path exists.
 */
export function checkedPath(
  ctx: Pick<ToolContext, "io" | "launch" | "allowPaths">,
  what: string,
  path: string,
  use: PathUse,
): string {
  const full = resolve(ctx.io.cwd, path);
  const real = canonical(full);
  const places = placesOf(ctx);
  const folders = allowedFolders(ctx);
  const isLaunchLog =
    use === "log" && places.log !== undefined && within(canonical(places.log), real);
  if (!isLaunchLog && !folders.some((f) => within(canonical(f), real)))
    throw new ToolRefusal(
      `${what} ${path} lies outside the project (${folders[0]}), the workspace's .engram folder (${folders[1]}) and the key folder (${folders[3]}); this server was launched without an --allow-path naming its folder, so give a path inside one of those`,
    );
  const hit = protectedHit(places, real, ALLOW[use]);
  if (hit !== undefined)
    throw new ToolRefusal(
      `${what} ${path} is ${hit.what} (${hit.path}) or lies under it, which this argument may not name: a tool never reads or writes Engram's own files (the stores, the log, keys, outputs, harness config) through a path it was given`,
    );
  if (use === "secret") {
    const homes = protectedPlaces(places).filter((p) => p.kind === "secrets" || p.kind === "keys");
    if (!homes.some((h) => within(canonical(h.path), real)))
      throw new ToolRefusal(
        `${what} ${path} lies outside the secrets folder (${join(workspaceFolder(ctx), SECRETS_FOLDER)}) and the key folder (${join(ctx.io.home, KEY_FOLDER)}), where a secret's file must go`,
      );
  }
  if ((use === "out" || use === "secret") && existsSync(real))
    throw new ToolRefusal(
      `${what} ${path} exists: a tool never writes over a file; give a new path`,
    );
  return real;
}

/** A path argument, checked for `use`, or undefined when not given. */
export const pathArg = (
  ctx: Pick<ToolContext, "io" | "launch" | "allowPaths">,
  args: Record<string, unknown>,
  key: string,
  use: PathUse,
): string | undefined =>
  args[key] === undefined ? undefined : checkedPath(ctx, key, args[key] as string, use);

/** A list of path arguments, each checked for `use`. */
export const pathsArg = (
  ctx: Pick<ToolContext, "io" | "launch" | "allowPaths">,
  args: Record<string, unknown>,
  key: string,
  use: PathUse,
): string[] =>
  ((args[key] as string[] | undefined) ?? []).map((p) => checkedPath(ctx, key, p, use));

/** A new file a tool made and holds open (claimNew). */
export interface Claim {
  /** Writes `text` through the handle the file was created with, then closes it. */
  write(text: string): void;
  /** Closes the handle, keeping the file (a rename then puts the content in place). */
  close(): void;
  /** Closes the handle and removes the file, only if the name still leads to the file it made. */
  release(): void;
}

/**
 * Claims a new file at `path`: created exclusively (`wx`) and held open, so
 * what a tool writes goes through that handle into the file it made, never
 * into a file that was there (finding E8.20-2) nor through a link swapped in
 * under the name after the claim (the review's N3); `release` removes the
 * file only while the name still leads to it, and is called on every failure
 * of the act (N2).
 */
export function claimNew(path: string): Claim {
  mkdirSync(dirname(path), { recursive: true });
  let fd: number | undefined;
  try {
    fd = openSync(path, "wx");
  } catch (e) {
    throw new ToolRefusal(
      `${path} could not be created (${(e as NodeJS.ErrnoException).code ?? "error"}): a tool never writes over a file; give a new path`,
    );
  }
  const made = fstatSync(fd, { bigint: true });
  const close = () => {
    if (fd === undefined) return;
    closeSync(fd);
    fd = undefined;
  };
  return {
    write(text) {
      if (fd === undefined) throw new Error(`${path}: the claim is closed`);
      const bytes = Buffer.from(text, "utf8");
      for (let at = 0; at < bytes.length; ) at += writeSync(fd, bytes, at, bytes.length - at);
      close();
    },
    close,
    release() {
      close();
      let now: ReturnType<typeof lstatSync> | undefined;
      try {
        now = lstatSync(path, { bigint: true });
      } catch {
        return;
      }
      if (now !== undefined && now.ino === made.ino && now.dev === made.dev)
        rmSync(path, { force: true });
    },
  };
}

/**
 * The log a local tool opens: the `db` argument (a path, checked; a postgres
 * URL only when it is the launch's), else the launch's log. Over --server
 * the log is the server's, so a tool that reads it needs `db` given.
 */
export function logArg(ctx: ToolContext, args: Record<string, unknown>): string | undefined {
  const given = args.db as string | undefined;
  if (given !== undefined) {
    if (/^postgres(ql)?:\/\//.test(given)) {
      if (given !== ctx.launch.db && given !== ctx.io.env.ENGRAM_DB_URL)
        throw new ToolRefusal(
          "db names a Postgres log other than the one this server was launched over; give that one, or a log file",
        );
      return given;
    }
    if (given === ":memory:") throw new ToolRefusal("db :memory: is no log a tool can open");
    return checkedPath(ctx, "db", given, "log");
  }
  if (ctx.launch.server !== undefined)
    throw new ToolRefusal(
      `the log is the server's at ${ctx.launch.server}, which a tool on this machine cannot open; give db, a log file on this machine, to use one`,
    );
  if (ctx.launch.db === ":memory:")
    throw new ToolRefusal(
      "this server keeps its log in its own memory (--db :memory:), which a tool cannot open; launch it over a log file",
    );
  return ctx.launch.db;
}

/** A governance or operator act needs the authority actor: refused under --authority model. */
export function authorityOf(ctx: ToolContext, act: string): Actor {
  if (ctx.authority === undefined)
    throw new ToolRefusal(
      `${act} is an operator's act, and this server runs with --authority model, which acts as a model only; a server launched with --authority delegated (the default) may do it`,
      "deny",
    );
  return ctx.authority;
}

/**
 * Makes `folder` a place for secrets: created owner-only (0700) on POSIX; on
 * Windows its access list is set to its owner alone, inherited by every file
 * made in it (`icacls <folder> /inheritance:r /grant:r <user>:(OI)(CI)F`), so
 * a key is never readable by anyone else even for an instant. A Windows
 * machine where icacls fails is refused, naming why (the review's minor on
 * Windows access lists; card E8.20's decision).
 */
/** Windows's icacls by its full path under the system root. */
export const ICACLS = () =>
  win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "icacls.exe");

export function secretFolder(folder: string): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") return;
  // The account the process runs as, from the OS, never an environment
  // variable a caller could set; icacls by its full path, never one PATH
  // finds (the review's N4).
  const user = userInfo().username;
  try {
    execFileSync(ICACLS(), [folder, "/inheritance:r", "/grant:r", `${user}:(OI)(CI)F`], {
      stdio: "ignore",
      windowsHide: true,
    });
  } catch (e) {
    throw new ToolRefusal(
      `${folder} could not be made readable by ${user} alone (icacls: ${(e as Error).message.split("\n")[0]}); no secret is written where others may read it`,
      "failure",
    );
  }
}

/**
 * Writes a secret to `path`, a new file only its owner may read (mode 0600
 * on POSIX; on Windows its folder's owner-only access list, secretFolder).
 * Never overwrites: a file that exists is a refusal.
 */
export function writeSecret(path: string, text: string): void {
  secretFolder(dirname(path));
  let fd: number;
  try {
    fd = openSync(path, "wx", 0o600);
  } catch (e) {
    throw new ToolRefusal(
      `${path} could not be created (${(e as NodeJS.ErrnoException).code ?? "error"}): a secret is never written over a file; give another path`,
    );
  }
  try {
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

/** What a command printed and its exit code. */
export interface CliRun {
  code: number;
  out: string;
  err: string;
}

/**
 * Runs `engram <argv>` in process, as typed at a terminal, with what it
 * prints captured: the same handler, flags and exit codes as the command
 * (the TUI's runner does the same). The Io is the launch's but for output,
 * standard input and the stop signal, which a command run by a tool never has.
 */
export async function runCli(
  argv: readonly string[],
  ctx: Pick<ToolContext, "io" | "say">,
): Promise<CliRun> {
  let out = "";
  let err = "";
  const io: Io = {
    out: (t) => {
      out += t;
    },
    err: (t) => {
      err += t;
    },
    // Never among the command's stderr, which a failure's message is made of.
    say: ctx.say ?? (() => {}),
    cwd: ctx.io.cwd,
    home: ctx.io.home,
    now: ctx.io.now,
    newId: ctx.io.newId,
    env: ctx.io.env,
    nodeVersion: ctx.io.nodeVersion,
    repo: ctx.io.repo,
    ...(ctx.io.fetch === undefined ? {} : { fetch: ctx.io.fetch }),
    ...(ctx.io.transport === undefined ? {} : { transport: ctx.io.transport }),
    ...(ctx.io.doctorProbes === undefined ? {} : { doctorProbes: ctx.io.doctorProbes }),
  };
  const code = await run([...argv], io);
  return { code, out, err };
}

/** The JSON a `--json` command printed, or undefined when it printed none. */
export function jsonOf(out: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(out) as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A command's run as an answer: usage (exit 2) and an error with no JSON are
 * `ok: false` with the command's own message; any other run that printed
 * JSON is an answer, its verdict (`verdicts`) named by the exit code.
 */
export function answerOf(
  name: string,
  r: CliRun,
  verdicts: Readonly<Record<number, string>> = { 0: "ok" },
): ToolAnswer {
  const message = r.err.replace(/^engram [^:]*: /gm, "").trim();
  if (r.code === 2) return refused(`${name}: ${message || "a usage error"}`, { exit: r.code });
  const failure = (text: string) => refused(text, { exit: r.code }, "failure");
  const json = jsonOf(r.out);
  const verdict = verdicts[r.code];
  if (json === undefined || verdict === undefined) {
    if (r.code === 0) return { ok: true, text: r.out.trim(), structured: { exit: 0 } };
    return failure(`${name}: ${message || r.out.trim() || `exit ${r.code}`}`);
  }
  return {
    ok: true,
    text: `${name}: ${verdict}`,
    structured: { verdict, exit: r.code, ...json },
  };
}

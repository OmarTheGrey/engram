// The `git` executable, run without a shell (card A2, ADR 0028). Only local
// commands are ever run here: init, rev-parse, config, symbolic-ref, add,
// commit, reset, log and cat-file; never fetch, pull, push, clone or anything that
// names a remote. GIT_TERMINAL_PROMPT=0 makes a credential prompt fail
// instead of waiting, and every call has a timeout.
import { spawn } from "node:child_process";

/** Every git call ends within this, hooks included. */
export const GIT_TIMEOUT_MS = 60_000;

export interface GitResult {
  code: number;
  stdout: Buffer;
  stderr: string;
  /** The signal that ended git, when one did; `code` is then 128. */
  signal?: NodeJS.Signals | null;
  /** True when git was killed for outlasting GIT_TIMEOUT_MS. */
  timedOut?: boolean;
}

/**
 * Why a git call failed, for an error message. A git that exits by itself
 * says why on stderr; one killed by a signal says nothing and is reported
 * as code 128, which would read as git's own fatal exit, so a kill is named
 * as such, and a kill for the timeout says so (review of 2026-12-21: a commit
 * slowed past the limit under machine load read "exit 128: no message").
 */
export function gitFailure(result: GitResult): string {
  const how = result.timedOut
    ? `killed by ${result.signal ?? "SIGTERM"} after the ${GIT_TIMEOUT_MS / 1000}-second limit`
    : result.signal
      ? `killed by ${result.signal}`
      : `exit ${result.code}`;
  return `(${how}): ${result.stderr.trim() || "no message"}`;
}

/** `git` is not on the path. */
export class GitMissingError extends Error {
  constructor() {
    super(
      "letta adapter: the git executable is not on the path; MemFS is a git repository and needs it",
    );
    this.name = "GitMissingError";
  }
}

export interface GitOptions {
  cwd: string;
  /** Variables added to the environment, such as a fallback identity. */
  env?: Readonly<Record<string, string>>;
  /** Bytes written to standard input; a promise of them is waited for by git itself, already started. */
  input?: string | Promise<string>;
}

/**
 * Variables that point git at another repository, work tree, index or object
 * store than the one in `cwd`. Git exports some of them to hooks, so a
 * process started from a hook (or a shell inside another repository) would
 * otherwise send the adapter's calls elsewhere.
 */
export const REDIRECTING_GIT_VARIABLES = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
  "GIT_CEILING_DIRECTORIES",
] as const;

/** The environment of every git call: the process's, without the redirecting variables. */
function gitEnv(extra: Readonly<Record<string, string>> | undefined): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  const strip = new Set<string>(REDIRECTING_GIT_VARIABLES);
  // Windows keys are case-insensitive in the process but not in a copy.
  for (const key of Object.keys(env)) if (strip.has(key.toUpperCase())) delete env[key];
  // GIT_OPTIONAL_LOCKS=0: a read never takes the index lock a writer needs.
  return { ...env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
}

/** Runs git with `args` and resolves with its exit code and output; rejects only when it cannot run. */
export function runGit(args: readonly string[], options: GitOptions): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", [...args], {
      cwd: options.cwd,
      env: gitEnv(options.env),
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    // The timeout spawn's own option would apply, kept here so a kill for it
    // is known to be one (gitFailure).
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, GIT_TIMEOUT_MS);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    child.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(e.code === "ENOENT" ? new GitMissingError() : e);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({
        code: code ?? (signal ? 128 : 1),
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString("utf8"),
        ...(signal ? { signal } : {}),
        ...(timedOut ? { timedOut } : {}),
      });
    });
    child.stdin.on("error", () => undefined);
    // What is not known yet is given when it is; one that never comes gives git nothing to read.
    void Promise.resolve(options.input ?? "").then(
      (input) => child.stdin.end(input),
      () => child.stdin.end(),
    );
  });
}

/** Runs git and returns its standard output; a non-zero exit rejects with git's message. */
export async function git(args: readonly string[], options: GitOptions): Promise<Buffer> {
  const result = await runGit(args, options);
  if (result.code !== 0) {
    const what = args.filter((a) => !a.startsWith("-c") && !a.includes("=")).slice(0, 2);
    throw new Error(`letta adapter: git ${what.join(" ")} failed ${gitFailure(result)}`);
  }
  return result.stdout;
}

/** The installed git's version line, for example `git version 2.53.0`. */
export async function gitVersion(): Promise<string> {
  const out = await git(["--version"], { cwd: process.cwd() });
  return out.toString("utf8").trim();
}

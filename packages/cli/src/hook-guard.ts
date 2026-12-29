// The hook's watch (card GV65's review): `engram hook claude-code` and
// `engram hook codex` as a harness runs them are two processes, when the call
// needs both (hook-short.ts, card GV59c). This one opens no log and loads
// nothing of the plane. It starts the other (`engram hook decide`), which
// decides the call, passes on what it says, and denies the call itself when
// the other has said nothing by two thirds of the time the harness gives the
// hook, or ends without an answer.
//
// The other records a block too, since card GV59c in its own process and no
// longer in a third. It says the block first, in the words to use if the
// record is not made in time (EARLY) and those to use if it ends without
// making it (LOST), and opens the log after: a log that is locked or slow
// stops it, not this one, which waits RECORD_MS for the record and then
// answers. The other is then left to finish; so it is once it has said the
// record is made, since what it does after that is to close the log and end.
//
// The check counts its own work and asks no other host (core's no-bypass), so
// this acts only where something nobody thought of holds it: a mapped drive
// that does not answer, a machine too busy to load the check. The harness is
// then about to give up, and on one that lets a call through when its hook
// does, a refusal with its reason is better than no answer.
//
// A process and not a thread: a thread inside a disk call cannot be stopped,
// and Node waits for it before the process ends. Measured on Windows with a
// host that does not answer, a process whose thread was asking for it ended
// 21 seconds after its answer; one that killed another process, at once. The
// other's output is passed on through pipes of this one, so nothing of the
// harness's is left open in it.
import { spawn } from "node:child_process";
import { promises } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { type Lost, noteUnrecorded } from "./hook-notes.ts";

/** The harnesses a hook answers, as the command names them. */
const WATCHED = ["claude-code", "codex"] as const;
export type Watched = (typeof WATCHED)[number];

type Handler = Record<string, unknown>;

/**
 * Whether a handler is one an installer of this harness wrote, by its
 * command strings: `engram`, its engram.mjs or a main.ts (an entry from before
 * card GV59c), then the words `hook <harness>`.
 */
export function isOwnHandler(harness: Watched, handler: unknown): boolean {
  if (handler === null || typeof handler !== "object") return false;
  const h = handler as Handler;
  const words = [h.command, h.commandWindows, ...(Array.isArray(h.args) ? h.args : [])].filter(
    (w): w is string => typeof w === "string",
  );
  const text = words.join(" ");
  const named = new RegExp(`(?:^|[\\s"'/\\\\])hook["']?\\s+["']?${harness}(?:$|["'\\s])`);
  return (
    /(?:^|[\s"'/\\])(?:engram(?:\.exe|\.cmd|\.mjs)?|main\.ts)["']?(?:\s|$)/.test(text) &&
    named.test(text)
  );
}

/** The seconds a harness gives a hook whose entry names none, taken as the installer's own. */
const ENTRY_SECONDS = 60;
/** The part of that time after which the call is refused. */
const PART = 2 / 3;

/** What a harness's settings file says of the hook's time: each own entry's timeout. */
export function entrySeconds(harness: Watched, settings: unknown): number[] {
  const groups = (settings as { hooks?: { PreToolUse?: unknown } } | null)?.hooks?.PreToolUse;
  if (!Array.isArray(groups)) return [];
  return groups
    .flatMap((g) => (Array.isArray(g?.hooks) ? (g.hooks as Handler[]) : []))
    .filter((h) => isOwnHandler(harness, h))
    .map((h) => (typeof h.timeout === "number" && h.timeout > 0 ? h.timeout : ENTRY_SECONDS));
}

/** The shortest time any installed entry gives the hook, in seconds: which of them started it is not known. */
async function secondsGiven(harness: Watched, cwd: string, env: NodeJS.ProcessEnv) {
  const project = harness === "codex" ? cwd : resolve(cwd, env.CLAUDE_PROJECT_DIR || ".");
  const files =
    harness === "codex"
      ? [
          join(project, ".codex", "hooks.json"),
          join(resolve(cwd, env.CODEX_HOME || join(homedir(), ".codex")), "hooks.json"),
        ]
      : [join(project, ".claude"), join(homedir(), ".claude")].flatMap((folder) => [
          join(folder, "settings.json"),
          join(folder, "settings.local.json"),
        ]);
  const found = await Promise.all(
    files.map(async (file) => {
      try {
        return entrySeconds(harness, JSON.parse(await promises.readFile(file, "utf8")));
      } catch {
        return [];
      }
    }),
  );
  return Math.min(...found.flat(), Number.POSITIVE_INFINITY);
}

/** Begins a line that is the answer to give if no other comes: the block, before its record is made. */
export const EARLY = "\u0001";
/** Begins the line after it: what to answer and to leave for doctor (Lost) if the process ends before the record is made. */
export const LOST = "\u0002";
/**
 * What the deciding process says, alone, of a call that goes on. Silence is
 * no answer: a process that could not load the check, or a part of it, may
 * end without a word too.
 */
export const GOES_ON = "\u0003\n";
/** How long a block waits to see its record made, in ms: with the decision, well inside a hook's 60 s. */
export const RECORD_MS = 5_000;

const deny = (reason: string) =>
  `${JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  })}\n`;

/** What a call is told that was not checked. */
const unchecked = (why: string) =>
  deny(
    `engram: the call was refused unread, since ${why}; split it into shorter commands, or write the file with your file tool. The refusal may not be in the log; engram doctor names those that are not`,
  );

export interface Watch {
  /** The words after `engram`. */
  args: readonly string[];
  /** How this CLI is started again: Node's own flags and the file. */
  self: readonly string[];
  stdin: NodeJS.ReadableStream;
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Called just before an answer is written: from then on there is one. */
  answers?: () => void;
  /** Milliseconds this process has run: the harness's clock started with it. */
  elapsed?: () => number;
}

/** The harness `args` run a hook for, when they do. */
export const watched = (args: readonly string[]): Watched | undefined =>
  args[0] === "hook" && !["install", "decide", "late"].includes(args[1] ?? "")
    ? WATCHED.find((h) => args.includes(h))
    : undefined;

/** Runs the hook in a process of its own and gives its answer, or a refusal in time; the exit code. */
export async function watchHook(harness: Watched, w: Watch): Promise<number> {
  const elapsed = w.elapsed ?? (() => performance.now());
  const start = (mode: string, more: { detached?: boolean; out: "pipe" | "ignore" }) =>
    spawn(process.execPath, [...w.self, "hook", mode, ...w.args.slice(1)], {
      cwd: w.cwd,
      env: w.env,
      windowsHide: true,
      detached: more.detached === true,
      stdio: ["pipe", more.out, more.out],
    });

  const input: Buffer[] = [];
  let out = "";
  // A group of its own, as a record in the making outlives this process.
  const child = start("decide", { out: "pipe", detached: true });
  child.stdin?.on("error", () => undefined);
  w.stdin.on("data", (chunk: Buffer | string) => {
    input.push(Buffer.from(chunk));
    child.stdin?.write(chunk);
  });
  w.stdin.on("end", () => child.stdin?.end());
  /** Called once the block has been said, its record still to be made. */
  let recording: () => void = () => undefined;
  /** Called once the answer with its record is here, whole. */
  let recorded: () => void = () => undefined;
  child.stdout?.setEncoding("utf8").on("data", (text: string) => {
    const said = out.includes("\n");
    out += text;
    if (!said && out.startsWith(EARLY) && out.includes("\n")) recording();
    // The block, its loss and the answer: a line each.
    const [first, second, answer, end] = out.split("\n");
    if (first?.startsWith(EARLY) && second?.startsWith(LOST) && answer && end !== undefined)
      recorded();
  });
  child.stderr?.on("data", (text: Buffer) => w.stderr.write(text));

  let timer: NodeJS.Timeout | undefined;
  let record: NodeJS.Timeout | undefined;
  const ended = await new Promise<{ code: number | null } | { late: number }>((done) => {
    recording = () => {
      record = setTimeout(() => done({ late: RECORD_MS / 1000 }), RECORD_MS);
    };
    recorded = () => done({ code: 0 });
    const within = (seconds: number) => {
      clearTimeout(timer);
      timer = setTimeout(
        () => done({ late: Math.round(seconds * PART) }),
        Math.max(0, seconds * PART * 1000 - elapsed()),
      );
    };
    within(ENTRY_SECONDS);
    void secondsGiven(harness, w.cwd, w.env).then((s) => {
      if (Number.isFinite(s) && timer !== undefined) within(s);
    });
    child.on("error", () => done({ code: null }));
    child.on("close", (code) => done({ code }));
  });
  clearTimeout(timer);
  clearTimeout(record);
  timer = undefined;

  // An early answer ends with its line, and its loss with the next; what follows is the answer with its record.
  const line = out.startsWith(EARLY) ? out.indexOf("\n") + 1 : 0;
  const early = out.slice(EARLY.length, line);
  const lost =
    line > 0 && out.startsWith(LOST, line) ? out.slice(line).split("\n", 1)[0] : undefined;
  const after = out.slice(line + (lost === undefined ? 0 : lost.length + 1));
  // Cut short, it is no answer: a harness could not read it, and might let the call go on.
  const last = after.endsWith("\n") ? after : "";
  let said = last === "" || "late" in ended ? early || last : last;
  if (last === "" && !("late" in ended) && lost !== undefined)
    // It said the block and ended before the record was made.
    try {
      const l = JSON.parse(lost.slice(LOST.length)) as Lost;
      noteUnrecorded({ home: homedir(), now: () => new Date().toISOString() }, l, l.as, l.why);
      said = `${JSON.stringify(l.deny)}\n`;
    } catch {
      // Cut short in the middle of that line: the early answer stands.
    }
  let code = 0;
  if (said === GOES_ON) said = "";
  else if (
    "late" in ended ||
    (ended.code !== 0 && ended.code !== 2) ||
    (ended.code === 0 && said === "")
  ) {
    // One that is making a record is left to it.
    if (early === "") child.kill("SIGKILL");
    child.stdin?.destroy();
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
    if (early === "") {
      said = unchecked(
        "late" in ended
          ? `it could not be checked in the ${ended.late} s there are`
          : "the process that checks it ended without an answer",
      );
      // Recorded by a process that is not waited for.
      const recorder = start("late", { detached: true, out: "ignore" });
      recorder.on("error", () => undefined);
      recorder.stdin?.on("error", () => undefined);
      await new Promise<void>((done) => {
        recorder.on("error", () => done());
        recorder.stdin?.end(Buffer.concat(input), () => done());
      });
      recorder.unref();
    }
  } else code = ended.code as number;
  w.answers?.();
  if (said !== "") await new Promise<void>((done) => w.stdout.write(said, () => done()));
  await new Promise<void>((done) => w.stderr.write("", () => done()));
  return code;
}

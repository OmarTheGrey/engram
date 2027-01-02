// The thread a command of the terminal interface runs on (card GV59e2,
// docs/design/tui.md 10.2; ./runner.ts, backgroundRunner, is its other side).
// A command's SQLite calls hold the thread they are made on until they
// answer, so on the interface's own thread no key was read and nothing drawn
// until a read, a check or a verify was done. Here each command is the same
// `run` over an Io of its own, made of what the interface's Io holds that can
// be sent; what it prints, its calls and its exit code go back whole. Nothing
// is kept between two commands: each opens the log and closes it, as before.
import { parentPort } from "node:worker_threads";
import { builtForm } from "../../bin/built.mjs";
import { uuidv7 } from "../uuid.ts";
import { type RunAnswer, type RunRequest, runCommand } from "./runner.ts";

const port = parentPort as {
  postMessage(a: RunAnswer): void;
  on(event: "message", f: (r: RunRequest) => void): void;
} | null;
if (port === null) throw new Error("the command thread is started by engram tui");
const answer = (a: RunAnswer) => port.postMessage(a);

port.on("message", ({ id, argv, io }) => {
  runCommand(argv, {
    ...io,
    out: () => {},
    err: () => {},
    now: () => new Date().toISOString(),
    newId: () => uuidv7(),
    built: () => builtForm("all", undefined, true),
    say: (line) => answer({ id, line }),
  }).then(
    (result) => answer({ id, result }),
    (e: unknown) => answer({ id, failed: e instanceof Error ? e.message : String(e) }),
  );
});
answer({ ready: true });

#!/usr/bin/env node
// The `engram` command (card GV59c, ADR 0075): starts the built form of the
// CLI when it is there, whole, and made from the source as it is now
// (./built.mjs), and the source itself, ../src/start.ts, in every other case,
// a built form that does not start among them. Both are the same program; the
// built one is a few files in place of some 1,200. `pnpm run bundle` builds
// it, and so does `pnpm install`.
//
// A hook that says nothing lets the call go on, so for `engram hook <harness>`
// silence is never what is left over when something fails. The program says
// when it has answered (RAN), and a process that ends without that prints a
// refusal: a file that cannot be loaded, in either form, an error nobody
// caught, a program that ended early. Only this file and ../src/main.ts have
// nothing under them.
//
// The built form's compiled code is kept beside it (Node's compile cache), so
// a start does not compile it again. That cache holds what Node makes of the
// program's own files, and nothing the program reads or is told. The hook's
// few files are compiled as fast as they are looked up, so it keeps none.
//
// ENGRAM_BUILT=0 runs the source whatever is built.
import { writeSync } from "node:fs";
import { enableCompileCache } from "node:module";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
/** The hook as a harness starts it (../src/hook-guard.ts, watched): its own few files are all it needs unless the call must be judged in full. */
const hook =
  args[0] === "hook" &&
  !["install", "decide", "late"].includes(args[1] ?? "") &&
  ["claude-code", "codex"].some((h) => args.includes(h));

/** What ../src/start.ts says of itself: "started" once all it needs to begin is loaded, and for a hook "answered". */
const RAN = Symbol.for("engram.ran");
const words = (e) => (e instanceof Error ? e.message : String(e)).split("\n", 1)[0];

let why = "it ended before it had an answer";
if (hook) {
  process.on("uncaughtException", (e) => {
    why = words(e);
    process.exit(0);
  });
  process.on("exit", () => {
    if (globalThis[RAN] === "answered") return;
    const said = JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `engram: the call was refused unread, since the hook could not run (${why}); run pnpm install in Engram's checkout, then engram doctor. The refusal is not in the log`,
      },
    });
    // On exit 2 both harnesses block too, with the reason on stderr.
    process.exitCode = say(1, `${said}\n`) ? 0 : 2;
    if (process.exitCode === 2) say(2, "engram: the hook could not run, so the call is refused\n");
  });
}

/** Writes at once, as nothing can be waited for in a process that is ending; whether it was written. */
function say(fd, text) {
  for (let i = 0; i < 1_000; i++)
    try {
      writeSync(fd, text);
      return true;
    } catch (e) {
      if (e.code !== "EAGAIN") return false;
    }
  return false;
}

/** The state of the built form; one that cannot be judged is not used. */
async function built() {
  if (process.env.ENGRAM_BUILT === "0") return { state: "absent" };
  try {
    return (await import("./built.mjs")).builtForm(hook ? "hook" : "all");
  } catch (e) {
    return { state: "stale", why: words(e) };
  }
}

async function start() {
  let form = await built();
  if (form.state === "current")
    try {
      if (!hook) enableCompileCache(form.cache);
      await import(pathToFileURL(form.entry).href);
      if (globalThis[RAN] !== undefined) return;
      form = { state: "stale", why: "it did not start" };
    } catch (e) {
      // Once it has begun, what it did cannot be done again.
      if (globalThis[RAN] !== undefined) throw e;
      form = { state: "stale", why: words(e) };
    }
  // A person is told why this start is slow; a harness, a script or a pipe is not written to.
  if (form.state === "stale" && !hook && process.stderr.isTTY)
    process.stderr.write(
      `engram: running from source, since the built form cannot be used (${form.why}); pnpm run bundle builds it again\n`,
    );
  await import("../src/start.ts");
}

await start();

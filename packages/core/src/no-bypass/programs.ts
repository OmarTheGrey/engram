// Engram's CLI run by a file of its own (card GV70, an amendment of ADR
// 0014). shell.ts refuses its programs by a word that names them from
// outside the folder (`cli/src/main.ts`); from inside it, `node src/main.ts`
// says nothing of the kind. So a word that is run is resolved against every
// folder the command may be in, and refused when it is one of the CLI's
// programs in a folder whose package.json says it is the CLI. A word that is
// only read or edited (`git diff src/main.ts`) is not run, and another
// project's `src/main.ts` is its own affair.
import { pipelines } from "./computed.ts";
import { spend } from "./cost.ts";
import { canonical, packageName } from "./paths.ts";
import { commandWords } from "./shell.ts";

/** The CLI's programs below its folder; packages/cli/test/entries.test.ts finds them and fails for one not here. */
const PROGRAMS =
  /^(.*)\/(?:src\/(?:main|start|tui\/log-check)\.ts|bin\/engram\.mjs|dist\/[0-9a-f]{16}(?:-\d+)?\/[^/]+\.mjs)$/i;
const CLI = "@engram/cli";

/** Programs that run the file they are given. */
const RUNTIMES = new Set([
  "node",
  "nodejs",
  "bun",
  "deno",
  "tsx",
  "ts-node",
  "ts-node-esm",
  "electron",
]);
/** Words after which the next is run: a shell given a script, a wrapper, a package runner. */
const RUNS_NEXT = new Set([
  ...["sh", "bash", "zsh", "dash", "ksh", "fish", "source", ".", "env", "sudo", "doas", "exec"],
  ...["command", "nohup", "time", "nice", "xargs", "start", "start-process", "saps", "call"],
  ...["invoke-item", "ii", "npx", "bunx", "pnpx", "dlx", "timeout", "eval", "c", "k"],
]);
/** A runtime's own words before the file it runs, and the `echo` of a substitution that names it. */
const RUN_WORDS = new Set(["run", "exec", "x", "watch", "--", "echo"]);
/** A command that prints its words and does nothing else with them. */
const ONLY_SAYS = /^(?:echo|printf|write-host|write-output)\s[^>$\x60(]*$/i;
/** Options whose value is loaded as a program, whatever else the command runs. */
const LOADS = /^(?:-r|--require|--import|--loader|--experimental-loader)$/;
/** Options that only read a file through. */
const ONLY_CHECKS = /^(?:-c|--check)$/;
/** Options after which the text is a program, which may load the file by a call. */
const EVALUATES = /^(?:-[a-z]*[ep]|--eval|--print)$/i;
const CALLS = /import|require|spawn|exec|fork|run/i;

const named = (word: string) =>
  (word.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.(?:exe|cmd)$/, "");

/** The words of one stage that it runs, or may. */
function* run(words: readonly string[]): Generator<string> {
  /** The runtime being read: its file is not yet found. */
  let runtime = false;
  let evaluates = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    const before = words[i - 1];
    const option = word.startsWith("-");
    if (option) {
      if (runtime && EVALUATES.test(word)) evaluates = true;
      // `--import=./src/main.ts`
      const value = /^--?[\w-]+=(.+)$/.exec(word)?.[1];
      if (value !== undefined) yield value;
      continue;
    }
    if (before !== undefined && LOADS.test(before)) yield word;
    // A program by its own path: first in its command, or after what runs the next word.
    else if (i === 0 || /^\w+=/.test(before as string)) {
      if (/[\\/]/.test(word)) yield word;
    } else {
      let k = i - 1;
      while (k > 0 && /^-|^\d+[smh]?$/.test(words[k] as string)) k--;
      if (RUNS_NEXT.has(named(words[k] as string))) yield word;
    }
    if (runtime && !RUN_WORDS.has(word)) {
      if (evaluates) {
        if (CALLS.test(words.join(" "))) yield word;
      } else {
        if (before === undefined || !ONLY_CHECKS.test(before)) yield word;
        // The value of an option may stand before the file; anything else is the file.
        if (before === undefined || !/^-[^=]*$/.test(before)) runtime = false;
      }
    }
    if (RUNTIMES.has(named(word))) {
      runtime = true;
      evaluates = false;
    }
  }
}

/** A shell that may be given a command as a word. */
const GIVEN_A_SCRIPT = /\b(?:sh|bash|zsh|dash|ksh|fish|pwsh|powershell|cmd|eval)\b/i;
/** The items of a program's list (`['node','src/main.ts']`), or the word itself. */
const listed = (word: string) =>
  word.includes(",") ? word.split(",").map((w) => w.replace(/^\[|\]$/g, "")) : [word];

/**
 * Whether `text`, one reading of a command, runs one of the CLI's programs
 * from any of `dirs`. `paths` gives the paths a word may be, from a folder.
 */
export function runsOwnProgram(
  text: string,
  restore: (word: string) => string,
  dirs: readonly string[],
  paths: (word: string, cwd: string) => readonly string[],
): boolean {
  const asked = new Set<string>();
  // What a shell is given in quotes is a command of its own, cut as one.
  const texts = GIVEN_A_SCRIPT.test(text) ? [text, text.replace(/["']/g, "")] : [text];
  for (const stages of texts.flatMap(pipelines))
    for (const stage of stages) {
      spend(24 * stage.length);
      if (stages.length === 1 && ONLY_SAYS.test(stage)) continue;
      const words = commandWords(stage)
        .flatMap((w) => listed(restore(w)))
        .filter(Boolean);
      for (const word of run(words)) asked.add(word);
    }
  for (const word of asked)
    for (const cwd of dirs) {
      spend(600 + 8 * word.length);
      for (const path of paths(word, cwd)) {
        const real = canonical(path).replaceAll("\\", "/");
        const folder = PROGRAMS.exec(real)?.[1];
        if (folder !== undefined && packageName(folder) === CLI) return true;
      }
    }
  return false;
}

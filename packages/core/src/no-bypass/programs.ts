// Engram's CLI run by a file of its own (card GV70, an amendment of ADR
// 0014). shell.ts refuses its programs by a word that names them from
// outside the folder (`cli/src/main.ts`); from inside it, `node src/main.ts`
// says nothing of the kind. So a word a command runs is resolved against
// every folder the command may be in, and refused when it is one of the CLI's
// programs in a folder whose package.json says it is the CLI. A word that is
// only read or edited (`git diff src/main.ts`) is not run, and another
// project's `src/main.ts` is its own affair.
//
// Each command's words are read once, from its name on (commands.ts), so the
// work grows with the text. What is not seen: a runtime this list does not
// name, a file whose name comes from a pipe or a file (`ls src | xargs
// node`), a program that imports the CLI's code (`src/index.ts`), and a copy
// or a link the command makes first.
import { commandsIn, nameOf, namesIn, RUNS_NEXT, SHELLS } from "./commands.ts";
import { spend } from "./cost.ts";
import { canonical, packageName } from "./paths.ts";

/** The CLI's programs below its folder, their suffix as a runtime may leave it out; packages/cli/test/entries.test.ts finds them and fails for one not here. */
const PROGRAMS =
  /^(.*)\/(?:src\/(?:main|start|tui\/log-check)(?:\.ts)?|bin\/engram(?:\.mjs)?|dist\/[0-9a-f]{16}(?:-\d+)?\/[^/]+)$/i;
const CLI = "@engram/cli";

/** Programs that run the file they are given. */
const RUNTIMES = new Set([
  ...["node", "nodejs", "bun", "deno", "tsx", "ts-node", "ts-node-esm", "ts-node-dev", "tsimp"],
  ...["vite-node", "nodemon", "jiti", "esno", "esmo", "electron", "swc-node", "babel-node"],
]);
/** Programs that run another by its name, or a package by its folder. */
const PACKAGES = new Set([
  ...["npx", "bunx", "pnpx", "npm", "pnpm", "yarn", "corepack", "mise", "volta", "fnm", "nvm"],
]);
/** Interpreters whose one-line program may start another. */
const INTERPRETERS = /^(?:python[\d.]*|py|perl|ruby|php)$/;
/** Words of theirs before what is run, and the `echo` of a substitution that names it. */
const RUN_WORDS = /^(?:run|exec|x|dlx|watch|--|echo|ls|printf|\w+@[\w.^~-]*)$/;
/** An option that names a program to load in its own word; the word after any option may be one. */
const LOADS_VALUE = /^(?:-r|--require|--import|--loader|--experimental-loader)=(.+)$/;
/** Options that only read a file through. */
const ONLY_CHECKS = /^(?:-c|--check)$/;
/** Options after which a word is a program, and one that holds it. */
const EVALUATES = /^(?:-[a-z]*[ep]|--eval|--print)$/i;
const EVALUATES_VALUE = /^--(?:eval|print)=(.+)$/s;

/** A word a command runs, or may; `folder` when it may be a package's folder. */
interface Run {
  word: string;
  folder?: boolean;
}

/** A load or a start of another program in a one-line program, with what it is given. */
const CALLS =
  /\b(import|require|from|fork|spawn(?:Sync)?|exec(?:File)?(?:Sync)?|system|popen|subprocess\.\w+)\b\s{0,9}\(?([^;)\n]{0,300})/g;
/** A word of a program's text that may be a path to one of the CLI's. */
const MAY_BE = /main|start|log-check|engram|\.mjs|dist/i;

/** What a one-line program loads or starts. */
function* called(script: string): Generator<Run> {
  spend(8 * script.length);
  let computed = false;
  for (const m of script.matchAll(CALLS)) {
    const given = m[2] as string;
    if (/^\s{0,9}[A-Za-z_$]/.test(given)) computed = true;
    const words = given.split(/[\s'"\x60,[\]()]+/).filter(Boolean);
    if (/^(?:import|require|from|fork)$/.test(m[1] as string)) {
      for (const w of words) if (MAY_BE.test(w)) yield { word: w };
    } else yield* run(words);
  }
  // What is loaded by a name of the program's own may be any text it holds.
  if (computed)
    for (const m of script.matchAll(/(["'\x60])([^"'\x60\n]{1,300})\1/g))
      if (MAY_BE.test(m[2] as string)) yield { word: m[2] as string };
}

/** What a runtime given `words` from `at` on runs. */
function* runtime(words: readonly string[], at: number): Generator<Run> {
  let before = "";
  for (let i = at; i < words.length; i++) {
    const word = words[i] as string;
    if (RUNS_NEXT.test(word)) return;
    const script = EVALUATES_VALUE.exec(word)?.[1];
    if (script !== undefined || EVALUATES.test(word)) {
      yield* called(script ?? words[i + 1] ?? "");
      if (script === undefined) i++;
      before = "";
      continue;
    }
    if (word.startsWith("-") && word !== "-") {
      const loaded = LOADS_VALUE.exec(word)?.[1];
      if (loaded !== undefined) yield { word: loaded };
      before = word;
      continue;
    }
    if (word === ">") i++;
    else if (word !== "<" && word !== ";" && !RUN_WORDS.test(word)) {
      if (!ONLY_CHECKS.test(before)) yield { word };
      // The value of an option may stand before the file; any other word is the file.
      if (!/^-[^=]*$/.test(before)) return;
    }
    before = "";
  }
}

/** What `words`, one command, runs: at most what one reading of them finds. */
function* run(words: readonly string[]): Generator<Run> {
  const from = [0];
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    if (RUNS_NEXT.test(word)) from.push(i + 1);
    // `NODE_OPTIONS='--import ./x.ts'` loads it in whatever node is started.
    else if (/^NODE_OPTIONS=/.test(word)) yield* runtime(word.slice(13).split(/\s+/), 0);
  }
  for (const start of from) {
    spend(words.length);
    for (const { at, sure } of namesIn(words, start)) {
      const word = words[at] as string;
      const name = nameOf(word);
      // Its own words are the command: commandsIn cut them already.
      if (name === "cmd") continue;
      if (RUNTIMES.has(name)) yield* runtime(words, at + 1);
      else if (PACKAGES.has(name)) yield* packaged(words, at + 1);
      else if (INTERPRETERS.test(name)) {
        const c = words.findIndex((w, i) => i > at && /^-[a-z]*[cer]$/i.test(w));
        if (c > 0) yield* called(words[c + 1] ?? "");
      } else if (SHELLS.has(name) || name === "source" || name === ".") {
        // The file a shell is given; a text it is given is a command of its own.
        const file = words.slice(at + 1).find((w) => !/^-(?!.*c$)/i.test(w));
        if (file !== undefined && !file.startsWith("-")) yield { word: file };
      } else if (sure) {
        // A program by its own path.
        if (/[\\/]/.test(word)) yield { word };
      } else continue;
      break;
    }
  }
}

/** What a package runner given `words` from `at` on runs. */
function* packaged(words: readonly string[], at: number): Generator<Run> {
  let option = false;
  for (let i = at; i < words.length; i++) {
    const word = words[i] as string;
    if (word.startsWith("-") && word !== "--") option = true;
    else if (RUN_WORDS.test(word) || PACKAGES.has(word)) option = false;
    else {
      if (RUNTIMES.has(nameOf(word))) {
        yield* runtime(words, i + 1);
        return;
      }
      if (/^\.|[\\/]/.test(word)) yield { word, folder: true };
      if (!option) return;
      option = false;
    }
  }
}

/** Whether a text may run one of the programs at all: cheap, and never wrongly no. */
export const mayRunProgram = (text: string) =>
  /main|start|log-check|engram|dist|\.mjs|[$%*?[\x60]|\b(?:npx|exec|bunx|pnpx|dlx)\b/i.test(
    text.replace(/["'\\^]/g, ""),
  );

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
  // What a substitution prints stands in its place: `node $(echo src/main.ts)`.
  const plain = text
    .replace(/\$\((?:echo|ls|printf)\s([^()\n]{0,300})\)/g, "$1")
    .replace(/\x60(?:echo|ls|printf)\s([^\x60\n]{0,300})\x60/g, "$1");
  const asked = new Map<string, boolean>();
  for (const words of commandsIn(plain)) {
    const restored = words.flatMap((w) => {
      const known = restore(w);
      spend(4 * known.length);
      // A value may hold several words (`CMD='node src/main.ts'; $CMD`).
      return known === w ? braced(w) : known.split(/\s+/).filter(Boolean);
    });
    for (const { word, folder } of run(restored)) {
      // `import('./x.ts?v=1')` is x.ts.
      const file = word.replace(/[?#][^\\/*?]*$/, "") || word;
      // `Start-Process node -ArgumentList 'x.ts','read'`, or the two in one text.
      const parts = /[,\s]/.test(word) ? word.split(/[,\s]+/, 8) : [];
      for (const w of new Set([word, file, ...parts]))
        asked.set(w, folder === true || asked.get(w) === true);
    }
  }
  for (const [word, folder] of asked)
    for (const cwd of dirs) {
      spend(2_000 + 8 * word.length);
      for (const path of paths(word, cwd)) {
        const real = canonical(path).replaceAll("\\", "/");
        const cli = PROGRAMS.exec(real)?.[1] ?? (folder ? real : undefined);
        if (cli !== undefined && packageName(cli) === CLI) return true;
      }
    }
  return false;
}

/** `src/{main,x}.ts` as the words it expands to, one group of it; the word itself otherwise. */
function braced(word: string): string[] {
  const m = /^([^{}\s]{0,300})\{([^{}\s]{1,300})\}([^{}\s]{0,300})$/.exec(word);
  if (m === null || !(m[2] as string).includes(",")) return [word];
  return (m[2] as string).split(",").map((part) => `${m[1]}${part}${m[3]}`);
}

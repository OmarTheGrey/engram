// No-bypass decisions (ADR 0014, decision D10): whether a shell command or a
// tool call would reach a store without the Plane. They decide, so they live
// in core (AGENTS.md rule 1; plan docs/tasks/gate-b-plan.md decision 6), and
// every surface that intercepts tool calls asks here: the pi extension
// (user_bash and tool_call) and the Claude Code hook (`engram hook
// claude-code`, a PreToolUse hook). The surface records what it blocks with
// Plane.recordBypass. The text and path rules and their limits are in
// no-bypass/shell.ts and no-bypass/paths.ts.

import type { Dirent } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse, resolve, sep } from "node:path";
import { foldersNamed } from "./no-bypass/commands.ts";
import {
  ANY_SEGMENT,
  assemblesText,
  decodedCommands,
  type Expansion,
  expandCommand,
  joinLiterals,
  knownVariables,
  listOnly,
  makesLink,
  opaqueSubstitutions,
  substitutionBodies,
  templated,
  UNKNOWN,
  unjudgeable,
} from "./no-bypass/computed.ts";
import {
  ancestorOfRoot,
  askingOnly,
  canonical,
  expandHome,
  listFolder,
  resolveToolPath,
  storeRootOf,
  strictlyBelow,
  toolPaths,
  uncDrivePath,
  walkedRootOf,
  withCanonicalCache,
  within,
} from "./no-bypass/paths.ts";

/**
 * A drive's or the Windows folder's own share on any host, or a device path,
 * inside a shell command, for shellBypass, which keeps those uncDrivePath
 * maps to this machine: with or without the device namespace's
 * `\\?\UNC\` or `\\.\UNC\` (card RV3, RV-ADP-7). Any run of separators
 * stands for one, and the share's `$` may be escaped (`\$`), because a posix
 * shell reads `\\` as one backslash: the command text that reaches
 * `\\localhost\C$\x` from Git Bash, Claude Code's Bash tool on Windows, is
 * `\\\\localhost\\C$\\x` (review fix pass, RV3-2).
 */
const UNC_WORD = costly(
  /[\\/]{2,}(?:[?.][\\/]+unc[\\/]+)?[^\s\\/'"|;&<>()]+[\\/]+(?:[a-zA-Z]\\*[$:]|admin\\*\$)[^\s'"|;&<>()]*/gi,
  times(4, squares(/[\\/]+/g)),
);

/**
 * A path of Windows' device namespace inside a shell command (`\\?\`,
 * `\\.\`, `\??\`) or of a named network driver (`\\;driver\host`), whole:
 * a word is cut at the braces of a volume's name and at a `;` (card GV70).
 */
const DEVICE_WORD = costly(
  /(?:[\\/]{2,}(?:[?.]|;[^\s\\/'"|&<>]+)|[\\/]+\?\?)[\\/]+[^\s'"|&<>]*/g,
  times(4, squares(/[\\/]+/g)),
);

/** A DEVICE_WORD match as the path it names, one `\` per run of separators. */
const asDevicePath = (word: string) => {
  const path = word.replace(/[\\/]+/g, "\\");
  return path.startsWith("\\??") ? path : `\\${path}`;
};

/** A share's `$` with the backslashes that escape it. */
const ESCAPED_DOLLAR = costly(/\\+\$/, squares(/\\+/g));

/** A UNC_WORD match as the path it names: `\\` first, one `\` per run of separators, `\$` as `$`. */
const asUncPath = (word: string) =>
  `\\\\${ESCAPED_DOLLAR.replace(word.replace(/^[\\/]+/, ""), () => "$").replace(/[\\/]+/g, "\\")}`;

import {
  CALL_BUDGET,
  costly,
  readings,
  STEP_BUDGET,
  spend,
  squares,
  times,
  withinBudget,
} from "./no-bypass/cost.ts";
import { type Glob, parseGlob } from "./no-bypass/glob.ts";
import { windowsPath } from "./no-bypass/names.ts";
import { respelled } from "./no-bypass/operators.ts";
import { mayRunProgram, runsOwnProgram } from "./no-bypass/programs.ts";
import {
  blockedStoreCommand,
  commandWords,
  decodeShellQuoting,
  STORE_COMMANDS,
} from "./no-bypass/shell.ts";
import type { Bypass } from "./plane.ts";

export { surelyAnswers } from "./no-bypass/local.ts";
export {
  ancestorOfRoot,
  expandHome,
  LOOPBACK_HOST,
  type RootCheck,
  shellDrivePath,
  storeRootOf,
  toolPaths,
  uncDrivePath,
  walkedRootOf,
} from "./no-bypass/paths.ts";
export { blockedStoreCommand, commandWords, pathWords, STORE_COMMANDS } from "./no-bypass/shell.ts";

export interface BypassCheck {
  /** The directory relative paths are resolved against: the session's or the hook's cwd. */
  cwd: string;
  /** Directories holding store files (a files adapter's root). */
  roots: readonly string[];
  /** Store CLIs blocked in shell commands; STORE_COMMANDS by default. */
  stores?: readonly string[];
  /** The store a path inside a root is reported as reaching. */
  rootStore: string;
  /**
   * The shell that reads the command: `posix` (bash, sh: a backslash
   * escapes), or `powershell` or `cmd`, where a backslash is a path separator
   * on every platform, pwsh on Linux included. Default `posix`.
   */
  shell?: ShellFlavor;
  /** The folder `~` names; the process's home when absent. */
  home?: string;
  /**
   * Also a hit: a word or path naming a folder that holds a root, strictly
   * inside one of these folders (review finding R3-13). For protected files,
   * whose folder would go with them (`rm -rf .claude`); absent for store roots.
   */
  ancestorsBelow?: readonly string[];
  /**
   * Values of environment variables the check knows besides its defaults
   * (the home folder's spellings and the folders derived from it, `PWD`):
   * card HOOK2. A variable known neither way stands for any folder.
   */
  vars?: Readonly<Record<string, string>>;
}

/** Whether `word` reaches a root: inside it, or an ancestor of it when the check asks. */
function reaches(word: string | undefined, check: BypassCheck, recursive: boolean): boolean {
  const base = { cwd: check.cwd, roots: check.roots, recursive, home: check.home };
  if (storeRootOf(word, base) !== undefined) return true;
  return (
    check.ancestorsBelow !== undefined &&
    ancestorOfRoot(word, { ...base, below: check.ancestorsBelow }) !== undefined
  );
}

/**
 * The words of a shell command for the path check. Cut at unquoted whitespace
 * first; every piece of every token, quoted or not, is checked (review
 * finding R3-16: a quoted string can be a script run by `eval`, `bash <<<`,
 * a pipe into a shell, `iex`, `python -c` or `node -e`). An unquoted newline
 * ends a list segment as `;` does (R3-23). A shell's script argument
 * (`bash -c`, `pwsh -Command`, `cmd /c`) and a PowerShell encoded command are
 * checked as nested commands.
 *
 * The one exception, as small as it can be made (R3-15 to R3-25): a commit
 * message is read as one word, with only its path-like words checked, when
 * all of these hold: it is wholly single-quoted (`-m '...'`, `--message
 * '...'` or `--message='...'`), since single quotes never expand, so nothing
 * inside can run; the tool (git, hg, svn, jj, bzr) is in command position;
 * and its subcommand is a built-in that takes a message (VCS_MESSAGE_COMMANDS),
 * never an alias, which can evaluate its arguments.
 */
/** How a shell reads a backslash in a word. */
export type ShellFlavor = "posix" | "powershell" | "cmd";

function pathCheckWords(
  command: string,
  depth = 0,
  quotedAbove = true,
  flavor: ShellFlavor = "posix",
): string[] {
  // Each character looked at, and each word read as a command's again.
  spend(12 * command.length);
  // R3-26: single quotes do not stop an outer shell expanding first. A
  // message is exempt only when every enclosing script argument was itself
  // wholly single-quoted (`quotedAbove`), and never in a command holding a
  // heredoc of any kind (R3-27), whose body the shell may expand.
  const exemptable = quotedAbove && !HEREDOC.test(command);
  // Each token keeps its text after quote removal, whether it held quoted
  // whitespace, the quoting of each character (`s` single, `d` double, `u`
  // none), and whether it ends a list or pipeline segment (an unquoted `;`,
  // `&` or `|` at its end, or an unquoted newline after it).
  const tokens: { text: string; spaced: boolean; modes: string; ends: boolean }[] = [];
  let text = "";
  let modes = "";
  let spaced = false;
  let quote: string | undefined;
  const flush = (newline = false) => {
    if (text !== "")
      tokens.push({
        text,
        spaced,
        modes,
        ends: newline || (modes.endsWith("u") && /[;&|]$/.test(text)),
      });
    else if (newline && tokens.length > 0) (tokens.at(-1) as { ends: boolean }).ends = true;
    text = "";
    modes = "";
    spaced = false;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i] as string;
    if (quote !== undefined) {
      if (c === quote) quote = undefined;
      else {
        if (/\s/.test(c)) spaced = true;
        text += c;
        modes += quote === "'" ? "s" : "d";
      }
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "\\" && command[i + 1] === "\n") i++;
    else if (c === "\\" && /\s/.test(command[i + 1] ?? "")) {
      text += command[i + 1];
      modes += "d";
      i++;
    } else if (c === "\n") flush(true);
    else if (/\s/.test(c)) flush();
    else {
      text += c;
      modes += "u";
    }
  }
  flush();
  let shell: "sh" | "pwsh" | "cmd" | undefined;
  let next: "script" | "encoded" | "message" | "option-arg" | undefined;
  /** The VCS tool in command position, until its subcommand is known. */
  let tool: string | undefined;
  /** The subcommand words seen after the tool, options skipped. */
  let subcommand: string[] = [];
  /** The tool and subcommand take a message. */
  let messages = false;
  /** The next token is in command position: first in its segment, or after a wrapper. */
  let atCommand = true;
  let wrapperArg = false;
  /** The command prints its words. */
  let saying = false;
  return tokens.flatMap(({ text: t, spaced: s, modes: m, ends }) => {
    const words = () => {
      const out = commandWords(t).flatMap((w) => {
        // `rev:path` (git show HEAD:memory/a.md) names a path after its first colon (R3-21).
        const colon = w.indexOf(":");
        return [w, ...w.split("=").slice(1), ...(colon > 0 ? [w.slice(colon + 1)] : [])];
      });
      // And after the last colon of the raw token, before brace expansion
      // (`:memory/a.md`, `:0:memory/a.md`, `stash@{0}:memory/a.md`: R3-25).
      const last = t.lastIndexOf(":");
      const all = last >= 0 ? [...out, t.slice(last + 1)] : out;
      // A name alone may end in what Windows drops (`rm -r memory.`); in a text, or said
      // aloud, a dot ends a sentence (card GV70).
      if (process.platform === "win32" && !s && !saying)
        for (const w of out) if (!/[\\/]/.test(w) && windowsPath(w) !== w) all.push(windowsPath(w));
      if (s) {
        // A quoted path with a space in it, whole: what it is another name of is read from its start.
        if (WHOLE_PATH.test(t)) all.push(t);
        // What a substitution in a text runs is a command of its own.
        if (process.platform === "win32" && depth < MAX_NESTING && /\$\(/.test(t))
          for (const body of substitutionBodies(t))
            all.push(...pathCheckWords(body, depth + 1, false, flavor));
      }
      // PowerShell and cmd read `\` as a path separator whatever the
      // platform, so `memory\a.md` is `memory/a.md` to pwsh on Linux too.
      return flavor === "posix" ? all : all.map((w) => w.replaceAll("\\", "/"));
    };
    // A redirect's file and a parenthesis's command are no words said.
    if (saying && SAID_NO_MORE.test(t.replace(/./gs, (c, i: number) => (m[i] === "u" ? c : " "))))
      saying = false;
    const pending = next;
    next = undefined;
    const commandPosition = atCommand;
    atCommand = false;
    const finish = (out: string[]) => {
      if (ends || /^(?:;|&&|\|\||\||&)$/.test(t)) {
        shell = undefined;
        tool = undefined;
        messages = false;
        atCommand = true;
        saying = false;
      }
      return out;
    };
    if (pending === "script") {
      const inner: ShellFlavor =
        shell === "pwsh" ? "powershell" : shell === "cmd" ? "cmd" : "posix";
      // `bash -c -- "..."`: the end of options comes before the script.
      if (t === "--") {
        next = "script";
        return finish([]);
      }
      shell = undefined;
      return finish(pathCheckWords(t, depth + 1, exemptable && /^s+$/.test(m), inner));
    }
    if (pending === "encoded") {
      shell = undefined;
      const decoded = decodePowerShell(t);
      return finish(
        decoded === undefined
          ? words()
          : [...words(), ...pathCheckWords(decoded, depth + 1, false, "powershell")],
      );
    }
    const pathLike = (out: string[]) => out.filter((w) => /[\\/]|^~|^\./.test(w));
    if (exemptable && pending === "message" && /^s+$/.test(m)) return finish(pathLike(words()));
    if (exemptable && messages && /^--message=/i.test(t) && /^u{10}s+$/.test(m))
      return finish(pathLike(words()));
    if (pending === "option-arg") return finish(words());
    const name = (t.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, "");
    if (tool !== undefined && !messages) {
      // The subcommand: the first non-option words after the tool, skipping
      // `-c key=val` and `-C dir` pairs (R3-24).
      if (/^-[cC]$/.test(t)) next = "option-arg";
      else if (!/^-/.test(t)) {
        subcommand.push(t);
        const verdict = takesMessage(tool, subcommand);
        if (verdict === false) tool = undefined;
        else if (verdict === true) messages = true;
      }
      return finish(words());
    }
    if (commandPosition && (SAYS.has(name) || AS_WRITTEN.has(name))) saying = true;
    if (commandPosition && !s) {
      if (wrapperArg) {
        wrapperArg = false;
        atCommand = true;
      } else if (
        WRAPPERS.has(name) ||
        /^[A-Za-z_][A-Za-z0-9_]*=/.test(t) ||
        (/^-/.test(t) && t !== "-")
      ) {
        // env NAME=value, sudo -u, timeout 5, nohup ...: the command follows.
        atCommand = true;
        wrapperArg = name === "timeout";
      }
    }
    if (SH_SHELLS.has(name) && !s) shell = "sh";
    else if ((name === "pwsh" || name === "powershell") && !s) shell = "pwsh";
    else if (name === "cmd" && !s) shell = "cmd";
    else if (VCS.has(name) && !s && commandPosition) {
      tool = name;
      subcommand = [];
    } else if (
      (shell === "sh" && /^-[a-z]*c$/i.test(t)) ||
      (shell === "pwsh" && /^-(?:c|command)$/i.test(t)) ||
      (shell === "cmd" && /^\/[ck]$/i.test(t))
    )
      next = depth < MAX_NESTING ? "script" : undefined;
    else if (shell === "pwsh" && isEncodedFlag(t))
      next = depth < MAX_NESTING ? "encoded" : undefined;
    else if (messages && MESSAGE_FLAGS.has(t)) next = "message";
    // Every other word, quoted or not, is checked (R3-16: err towards blocking).
    return finish(words());
  });
}

/**
 * A heredoc, whatever its delimiter (`<<EOF`, `<<-EOF`, `<<!`, `<<.`,
 * `<<$X`, `<<'EOF'`): any `<<` that is not part of a here-string `<<<`.
 * Telling an expanding delimiter from a quoted one proved error-prone
 * (R3-27), so no heredoc keeps the message exemption.
 */
const HEREDOC = /(?<!<)<<(?!<)/;
/** Commands that run the command after them, so it is still in command position (R3-20). */
const WRAPPERS = new Set([
  "env",
  "sudo",
  "xargs",
  "nohup",
  "time",
  "timeout",
  "command",
  "exec",
  "nice",
  "doas",
]);
/**
 * Commands to which a dot at a word's end is a dot: searchers, whose first
 * word is a pattern (`rg 'mem.' src`), and programs that ask Windows for a
 * name as it is written, which then is not there (Node, Git and Git Bash's own).
 */
const AS_WRITTEN = new Set([
  ...["rg", "grep", "egrep", "fgrep", "ag", "ack", "findstr", "select-string", "sls"],
  ...["git", "node", "npm", "pnpm", "yarn", "npx", "say"],
]);
/** A path that begins as one does, and holds nothing that ends a word but spaces. */
const WHOLE_PATH = /^(?:[\\/]|[A-Za-z]:[\\/]|~[\\/])[^\n"'<>|;&]*$/;
/** What ends the words a command prints. */
const SAID_NO_MORE = /[>(\x60]/;
/** Commands that print the words after them. */
const SAYS = new Set(["echo", "printf", "write-host", "write-output", "write-verbose", "rem"]);
/** Version-control tools whose built-in commit commands take a `-m`/`--message`. */
const VCS = new Set(["git", "hg", "svn", "jj", "bzr"]);
/**
 * The built-in subcommands that take a message, per tool, as word sequences
 * (`git stash push`). Anything else, an alias included, gets no exemption.
 */
const VCS_MESSAGE_COMMANDS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  git: [["commit"], ["tag"], ["merge"], ["notes"], ["stash", "push"], ["stash", "save"]],
  hg: [["commit"], ["tag"]],
  svn: [["commit"], ["ci"]],
  jj: [["commit"], ["describe"], ["new"]],
  bzr: [["commit"]],
};

/** true when `words` is a message-taking subcommand, false when it cannot become one, else undefined. */
function takesMessage(tool: string, words: readonly string[]): boolean | undefined {
  const forms = (VCS_MESSAGE_COMMANDS[tool] ?? []).filter((f) => words.every((w, i) => f[i] === w));
  if (forms.some((f) => f.length === words.length)) return true;
  return forms.length > 0 ? undefined : false;
}

/** The message flags of those subcommands. */
const MESSAGE_FLAGS = new Set(["-m", "--message"]);
/** Whether a PowerShell argument is a prefix of `-EncodedCommand` (or its `-ec` alias). */
function isEncodedFlag(token: string): boolean {
  const flag = token.toLowerCase();
  return flag === "-ec" || (flag.length >= 2 && "-encodedcommand".startsWith(flag) && flag !== "-");
}

/** A PowerShell encoded command (base64 of UTF-16LE) as text, or undefined. */
export function decodePowerShell(encoded: string): string | undefined {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return undefined;
  const text = Buffer.from(encoded, "base64").toString("utf16le");
  return text.length > 0 ? text : undefined;
}

/** Shells whose `-c` argument is a script. */
const SH_SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash", "fish"]);
/** How deep `bash -c "bash -c ..."` is followed. */
const MAX_NESTING = 8;

/**
 * A glob segment (`*`, `?`, `[...]`, or an xargs template's ANY_SEGMENT) as
 * a whole-segment pattern; undefined for a literal one. Unless `dot`, a
 * pattern that does not itself begin with a dot matches no name that does,
 * as bash reads `*` without `dotglob` (card HOOK2, review finding HOOK2-6).
 */
function segmentGlob(segment: string, dot: boolean): Glob | undefined {
  if (!/[*?[]/.test(segment) && !segment.includes(ANY_SEGMENT)) return undefined;
  const key = `${dot ? 1 : 0}${segment}`;
  if (GLOBS.has(key)) return GLOBS.get(key);
  const made = makeSegmentGlob(segment, dot);
  if (GLOBS.size > 4096) GLOBS.clear();
  GLOBS.set(key, made);
  return made;
}

/** segmentGlob's patterns, by dot rule and segment (HOOK2's last pass, N5). */
const GLOBS = new Map<string, Glob | undefined>();

/** The pattern of a segment (no-bypass/glob.ts), its leading dot as the shell reads one. */
function makeSegmentGlob(segment: string, dot: boolean): Glob | undefined {
  const made = parseGlob(segment, {
    fold: process.platform === "win32",
    stars: ANY_SEGMENT,
    negates: /^!/,
  });
  if (made === undefined) return undefined;
  const hides = !dot && !segment.startsWith(".") && !segment.startsWith(ANY_SEGMENT);
  return { test: (name) => !(hides && name.startsWith(".")) && made.glob.test(name) };
}

const fold = (s: string) => (process.platform === "win32" ? s.toLowerCase() : s);
/** A path's segments, separators of either kind, empty ones dropped. */
const segmentsOf = (path: string) => path.split(/[\\/]+/).filter(Boolean);

/** Whether one segment of a word (literal, glob, or `**`) may name `segment`. */
function segmentMatches(pattern: string, segment: string, dot: boolean): boolean {
  if (pattern === "**") return dot || !segment.startsWith(".");
  const glob = segmentGlob(pattern, dot);
  return glob ? glob.test(segment) : fold(pattern) === fold(segment);
}

/**
 * What a glob word could name relative to a root, with `**` matching any
 * number of segments: `inside` when an expansion may be the root or a path
 * in it, and the depths (segment counts) of the root's ancestors an
 * expansion may be.
 */
function globRelation(
  pattern: readonly string[],
  root: readonly string[],
  dot: boolean,
): { inside: boolean; ancestors: Set<number> } {
  const ancestors = new Set<number>();
  let inside = false;
  const seen = new Set<string>();
  const visit = (i: number, j: number) => {
    const key = `${i},${j}`;
    if (inside || seen.has(key)) return;
    seen.add(key);
    if (j === root.length) {
      inside = true;
      return;
    }
    if (i === pattern.length) {
      ancestors.add(j);
      return;
    }
    const p = pattern[i] as string;
    if (p === "**") {
      visit(i + 1, j);
      if (dot || !(root[j] as string).startsWith(".")) visit(i, j + 1);
    } else if (segmentMatches(p, root[j] as string, dot)) visit(i + 1, j + 1);
  };
  visit(0, 0);
  return { inside, ancestors };
}

/** How a word is judged against the roots: what counts beyond being inside one. */
interface Judgement {
  /** A whole-tree operation over a store root's folder is a hit (store roots). */
  walkStore: boolean;
  /** A whole-tree operation over a protected path's folder outside these folders is a hit. */
  walkExempt: readonly string[] | undefined;
  /** A folder strictly inside one of these, and none of them, holding a protected path is a hit (R3-13). */
  below: readonly string[] | undefined;
  /** Whether `*` and `?` match a leading dot: PowerShell, cmd, or bash with `dotglob`. */
  dot: boolean;
}

/**
 * Whether a shell word holding glob characters could expand to a root, a
 * path inside one, or, as the judgement allows, a folder holding one (review
 * finding R3-7; card HOOK2): resolved against the cwd with `~` expanded,
 * each segment matches the root's segment at that depth, literally or as a
 * pattern, and `**` matches any number of segments. A leading dot is matched
 * only where the shell would (`Judgement.dot`).
 */
function globReachesRoot(
  word: string,
  cwd: string,
  roots: readonly string[],
  home: string,
  judge: Judgement,
): boolean {
  if (!/[*?[]/.test(word) && !word.includes(ANY_SEGMENT)) return false;
  // Canonical as the roots are, so a realpath or a drive reads the same on both sides.
  const parts = segmentsOf(canonical(resolve(cwd, expandHome(word, home) ?? word)));
  return roots.some((root) => {
    const real = canonical(root);
    const { inside, ancestors } = globRelation(parts, segmentsOf(real), judge.dot);
    if (inside) return true;
    for (const depth of ancestors) {
      // The ancestor of the root `depth` segments deep, as a canonical path.
      let folder = real;
      for (let n = segmentsOf(real).length; n > depth; n--) folder = dirname(folder);
      if (judge.walkStore) return true;
      if (judge.walkExempt !== undefined && !judge.walkExempt.some((e) => within(folder, e)))
        return true;
      if (judge.below !== undefined && strictlyBelow(folder, judge.below)) return true;
    }
    return false;
  });
}

/**
 * The segment a protected path is named from when its folder is computed
 * (card HOOK2, rule 2 of no-bypass/computed.ts): the first segment below the
 * deepest of the home folder and the check's `ancestorsBelow` folders that
 * holds it (`.engram-keys` for `~/.engram-keys`, `.claude` for the
 * project's `.claude/settings.json`), else the root's own name.
 */
function anchorOf(root: readonly string[], folders: readonly (readonly string[])[]): number {
  let anchor = root.length - 1;
  let deepest = -1;
  for (const folder of folders) {
    if (folder.length >= root.length) continue;
    if (folder.every((s, i) => s === root[i]) && folder.length > deepest) deepest = folder.length;
  }
  if (deepest >= 0) anchor = deepest;
  return anchor;
}

/**
 * Whether a word whose leading folder is computed may still name a root
 * (card HOOK2, rule 2): some run of its segments after any unknown variable
 * matches the root from its anchor segment to its end (`$X/.engram-keys/x`,
 * `'/.engram-keys/x'` in a one-liner), or, under a walk, matches a folder of
 * the root down to its anchor at least (`$X/.engram`).
 */
function floatingReaches(
  word: string,
  roots: readonly (readonly string[])[],
  anchors: readonly number[],
  walking: boolean,
  dot: boolean,
): boolean {
  const all = segmentsOf(word);
  // After the last segment that is wholly computed; a segment only partly
  // computed (`$(...)ys`) is a pattern for any name with its literal part.
  const lastUnknown = all.findLastIndex((s) => s.replaceAll(UNKNOWN, "") === "");
  const tail = all
    .slice(lastUnknown + 1)
    .filter((s) => s !== "." && s !== "..")
    .map((s) => s.replaceAll(UNKNOWN, ANY_SEGMENT));
  if (tail.length === 0) return false;
  return roots.some((root, r) => {
    const anchor = anchors[r] as number;
    spend(2 * tail.length * (anchor + 1));
    for (let i = 0; i < tail.length; i++)
      for (let j = 0; j <= anchor; j++) {
        let k = 0;
        while (
          i + k < tail.length &&
          j + k < root.length &&
          segmentMatches(tail[i + k] as string, root[j + k] as string, dot)
        )
          k++;
        if (j + k === root.length) return true;
        if (walking && i + k === tail.length && j + k - 1 >= anchor) return true;
      }
    return false;
  });
}

/**
 * Past this many characters a command that names a protected path's anchor
 * segment anywhere (`.engram-keys`, `.claude`, a store root's name) is
 * refused without the full reading (card HOOK2, review finding HOOK2-8): a
 * hook that times out lets the call through on a harness that does not
 * block on a failed hook, so the check bounds its own cost where it matters.
 */
export const LARGE_COMMAND = 65_536;

/**
 * The most work one shell check does before it refuses unread (HOOK2's last
 * pass, N5): one unit is one word judged against one root from one folder
 * (a glob word counts four units a segment), plus the floating judgement's
 * words times roots times four. Past it the command is refused, whatever it
 * names: a crafted command (thousands of `$X/w*` words under eight
 * variants, `a/**\/b*` globs, brace words, forty `cd`s) would otherwise run
 * past a hook's timeout, which lets the call through where the hook does
 * not block on failure. Measured on the development machine (Windows,
 * 2026-12-04), a unit costs about 2.3 microseconds for a plain word and 0.7
 * for a glob word's, so a command just under the budget takes about two
 * seconds at most (packages/core/test/unit/no-bypass-hook2.test.ts times the
 * three crafted commands and a command just under it); a 1,000-line heredoc
 * takes well under a second.
 */
export const WORK_BUDGET = 800_000;
/** What judging one word in one folder takes beside its letters, in steps (card GV65); the disk is charged as it is asked. */
const PATH_WORK = 1_000;
/** The most characters the readings and their variants tokenise before the work is counted. */
const TEXT_BUDGET = 8_000_000;
/** The most folders a glob is listed in, entries read from one folder, and paths one glob may expand to (N4). */
const MAX_LISTINGS = 64;
const MAX_ENTRIES = 1024;
const MAX_MATCHES = 256;

/**
 * The paths a glob word names on disk, listed a segment at a time (HOOK2's
 * last pass, N4): the hook runs on the machine, so a link the glob passes
 * through (`*` matching `h`, a link to the home folder) is read through its
 * real path by the judgement after. Bounded: past MAX_MATCHES only the
 * entries that are links are followed; a folder that cannot be listed adds
 * nothing; `undefined` when the call has listed MAX_LISTINGS folders.
 */
function diskGlob(
  word: string,
  cwd: string,
  home: string,
  dot: boolean,
  listings: { left: number; seen: Map<string, Dirent[]> },
): string[] | undefined {
  const full = resolve(cwd, expandHome(word, home) ?? word);
  const { root } = parse(full);
  let paths = [root];
  /** The names since the last glob, put to the paths at once: one by one, each read them all again (card GV70). */
  let plain: string[] = [];
  const reach = () => {
    if (plain.length === 0) return;
    const tail = plain.join(sep);
    plain = [];
    paths = paths.map((p) => {
      spend(2 * (p.length + tail.length));
      return join(p, tail);
    });
  };
  for (const segment of segmentsOf(full.slice(root.length))) {
    const glob = segment === "**" ? segmentGlob("*", dot) : segmentGlob(segment, dot);
    if (glob === undefined) {
      plain.push(segment);
      continue;
    }
    reach();
    const next: string[] = [];
    const links: string[] = [];
    for (const folder of paths) {
      let entries = listings.seen.get(folder);
      if (entries === undefined) {
        const listed = listFolder(folder, MAX_ENTRIES);
        // Only a folder that can be listed counts against the listings.
        if (listed !== undefined && listings.left-- <= 0) return undefined;
        entries = listed ?? [];
        listings.seen.set(folder, entries);
      }
      for (const entry of entries) {
        if (!glob.test(entry.name)) continue;
        next.push(join(folder, entry.name));
        if (entry.isSymbolicLink()) links.push(join(folder, entry.name));
      }
    }
    paths = next.length > MAX_MATCHES ? links.slice(0, MAX_MATCHES) : next;
    if (paths.length === 0) return [];
  }
  reach();
  return paths;
}

/** cmd's programs, whose single-letter `/x` words are switches, not Git Bash drives. */
const CMD_PROGRAM =
  /(?:^|[\s;&|("'])(?:cmd|dir|del|erase|findstr|xcopy|robocopy|attrib|copy|move|mklink|rd|rmdir|where|type)(?:\.exe)?(?=[\s"']|$)/i;
/** A cmd switch: `/s`, `/c`, `/E`, `/MIR`, `/A:H`. */
const CMD_SWITCH = /^\/[A-Za-z?]{1,4}(?::\S*)?$/;

/** `\X` read as X, as a posix shell reads an unquoted backslash (card HOOK2, HOOK2-3). */
const unescapePosix = (text: string) => text.replace(/\\([^\n])/g, "$1");

/**
 * The bypass a shell command would be: a store's CLI anywhere in it, or a
 * word that reaches a root. Every word is resolved against the cwd, not only
 * those that look like paths, so `cd memory && cat a.md` is caught by its
 * bare `memory` (review finding R3-7); a word with glob characters is caught
 * when it could expand into a root; a machine's own admin share or device
 * path (`\\localhost\C$\...`) is read as its drive path. A quoted argument is
 * one word (pathCheckWords). The cost, erring towards blocking: a bare word
 * that names a root beside the cwd (`echo memory`, `grep -rn memory src`) is
 * refused; `rm -rf *` with a root in the cwd, and every command whose cwd is
 * inside a root, are refused because they do reach the store.
 *
 * Card HOOK2 adds, for store roots and protected paths alike: the command
 * read also with `$'...'` decoded, string literals joined and, for posix,
 * `\X` as X; variables read with the values the check knows (`PWD` with
 * every folder the command moves to), and an unknown one as any folder;
 * words judged floating where the command assembles text at run time; a
 * walk over a folder holding a protected path outside the project; a link
 * made to such a folder; and a refusal of computed or decoded text that
 * becomes a command or a path while anything is guarded
 * (no-bypass/computed.ts states the rules and what stays out of reach).
 */
export function shellBypass(command: string, check: BypassCheck): Bypass | undefined {
  // BypassCheck.vars only adds variants; naming HOME, USERPROFILE or PWD is refused.
  knownVariables({ home: check.home ?? homedir(), cwd: check.cwd, vars: check.vars });
  return orUnread({ command, store: check.rootStore }, check, () =>
    withinBudget(() => judgeShell(command, check)),
  );
}

/**
 * What `check` finds, or, when it cannot be carried through, that the call
 * was refused unread (card GV65): too much to read in the time a hook has,
 * nesting too deep to be read, or any error at all, since a check that broke
 * on a command has not found it harmless.
 */
function orUnread(
  call: Pick<Bypass, "command" | "store">,
  about: Pick<BypassCheck, "cwd" | "roots">,
  check: () => Bypass | undefined,
): Bypass | undefined {
  try {
    return withCanonicalCache(check, [about.cwd, ...about.roots]);
  } catch {
    return { ...call, route: "unread" };
  }
}

/**
 * Runs every check of one tool call (card GV65's review): under one budget,
 * with what the disk said kept from one to the next, and ending in a refusal
 * when they cannot be carried through. `call` is what that refusal names;
 * `about` the folder the call runs in and all that is guarded.
 */
export const wholeCall = (
  call: Pick<Bypass, "command" | "store">,
  about: Pick<BypassCheck, "cwd" | "roots">,
  checks: () => Bypass | undefined,
): Bypass | undefined => orUnread(call, about, () => withinBudget(checks, CALL_BUDGET));

/**
 * What proving a call harmless in the process a harness waits for may cost
 * (card GV59c), in the budget's steps: some tenths of a second at most, where
 * an ordinary command takes a few thousandths. A call that needs more is
 * for the full hook.
 */
export const SHORT_BUDGET = 8_000_000;

/**
 * Whether `check`, a whole call's, finds nothing under a small budget and
 * asking the disk only of paths `may` admits (card GV59c). It is the check
 * itself, not another reading of the call: a question it may not ask, a
 * budget it would pass and any error each end it as they end any check, in a
 * refusal, and then this answers false. So true is what the full hook would
 * have found, and false says only that the full hook must be asked.
 */
export function provablyHarmless(
  check: () => Bypass | undefined,
  may: (path: string) => boolean,
): boolean {
  try {
    return withinBudget(() => askingOnly(may, check), SHORT_BUDGET) === undefined;
  } catch {
    return false;
  }
}

/** shellBypass, under the budget. */
function judgeShell(command: string, check: BypassCheck): Bypass | undefined {
  // The words of the command, read in two spellings against each store's name.
  spend(8 * command.length);
  const stores = check.stores ?? STORE_COMMANDS;
  const store = blockedStoreCommand(command, stores);
  if (store !== undefined) return { command, store };
  // A store's CLI inside a PowerShell encoded command (R3-17).
  for (const m of command.matchAll(/\s-(e|ec|en[a-z]*)\s+["']?([A-Za-z0-9+/]{8,}={0,2})/gi)) {
    if (!isEncodedFlag(`-${m[1]}`)) continue;
    const decoded = decodePowerShell(m[2] as string);
    const inner = decoded && blockedStoreCommand(decoded, stores);
    if (inner) return { command, store: inner };
  }
  const own = stores.find((s) => s.toLowerCase() === "engram");
  if (check.roots.length === 0 && (own === undefined || !mayRunProgram(command))) return undefined;
  const home = check.home ?? homedir();
  const read = readCommand(command, check, home);
  if (read === undefined) return { command, store: check.rootStore, route: "unread" };
  // Engram's CLI by a file of its own, named from its own folder (card GV70).
  if (own !== undefined && mayRunProgram(command)) {
    const listings = { left: MAX_LISTINGS, seen: new Map<string, Dirent[]>() };
    const dot = check.shell !== undefined && check.shell !== "posix";
    const onDisk = (path: string) =>
      globbed(path) ? (diskGlob(path, check.cwd, home, dot, listings) ?? []) : [path];
    const dirs = read.dirs.flatMap(onDisk).slice(0, MAX_DIRS);
    const paths = (word: string, cwd: string) => resolveToolPath(word, cwd, home).flatMap(onDisk);
    for (const { text, expansions } of read.expanded)
      for (const [t, restore] of [
        [text, (w: string) => w] as const,
        ...expansions.map((e) => [e.text, e.restore] as const),
      ])
        if (runsOwnProgram(t, restore, dirs, paths)) return { command, store: own };
  }
  return check.roots.length === 0 ? undefined : judgePaths(command, check, home, read);
}

/** Whether a word holds glob characters. */
const globbed = (w: string) => /[*?[]/.test(w) || w.includes(ANY_SEGMENT);

/** A command read once for both of its judgements. */
interface CommandRead {
  /** Each spelling of the command, with its variables as the shell may read them. */
  expanded: { text: string; expansions: Expansion[] }[];
  /** Every folder a word of it may be resolved against. */
  dirs: string[];
}

/** The readings of a command; undefined when there is too much to read. */
function readCommand(command: string, check: BypassCheck, home: string): CommandRead | undefined {
  const flavor = check.shell ?? "posix";
  // The readings of the command: as written (an xargs template's `{}` as any
  // name), with string literals joined, with `$'...'` decoded, and for a
  // posix shell all of those with `\X` read as X; and the same of it with the
  // spellings operators.ts puts as others, when it has any (card GV70).
  const texts = new Set<string>();
  for (const written of new Set([command, respelled(command, flavor)])) {
    const base = templated(written);
    for (const t of [base, joinLiterals(base), decodeShellQuoting(base)]) texts.add(t);
    if (flavor === "posix") texts.add(unescapePosix(decodeShellQuoting(joinLiterals(base))));
  }
  const spellings = [...texts];
  // The tokenising work bounded first (N5): a crafted command refused unread.
  if (command.length * spellings.length * 2 > TEXT_BUDGET) return undefined;
  const expand = (moves?: readonly string[]) =>
    spellings.map((text) => ({
      text,
      expansions: expandCommand(text, { home, cwd: check.cwd, vars: check.vars, moves }),
    }));
  let expanded = expand();
  const dirsOf = () => {
    const dirs: string[] = [];
    for (const { text, expansions } of expanded)
      for (const [t, restore] of [
        [text, (w: string) => w] as const,
        ...expansions.map((e) => [e.text, e.restore] as const),
      ])
        for (const dir of workingDirs(t, check, restore))
          if (!dirs.includes(dir) && dirs.length < MAX_DIRS) dirs.push(dir);
    return dirs;
  };
  let dirs = dirsOf();
  // `$PWD`, `CD` and `OLDPWD` after a `cd` name the folders it moves to (HOOK2-1).
  if (dirs.length > 1 || dirs[0] !== check.cwd) {
    expanded = expand(dirs);
    dirs = dirsOf();
  }
  return { expanded, dirs };
}

/** The path half of shellBypass, over a command already read. */
function judgePaths(
  command: string,
  check: BypassCheck,
  home: string,
  { expanded, dirs }: CommandRead,
): Bypass | undefined {
  const path = { command, store: check.rootStore, route: "path" as const };
  const unread = { command, store: check.rootStore, route: "unread" as const };
  const flavor = check.shell ?? "posix";
  const guarded = check.ancestorsBelow !== undefined;
  const roots = check.roots.map((r) => segmentsOf(canonical(r)).map(fold));
  const folders = [home, ...(check.ancestorsBelow ?? [])].map((f) =>
    segmentsOf(canonical(f)).map(fold),
  );
  const anchors = roots.map((r) => (guarded ? anchorOf(r, folders) : r.length - 1));
  // A large command naming a protected path's anchor is refused unread (HOOK2-8).
  if (command.length > LARGE_COMMAND) {
    const lower = fold(command);
    if (roots.some((r, i) => lower.includes(r[anchors[i] as number] as string))) return unread;
  }
  // Rule 3: computed or decoded text that becomes a command or a path.
  for (const { text, expansions } of expanded)
    if (unjudgeable(text, expansions) !== undefined) return path;
  // An encoded PowerShell command is judged as the command it decodes to,
  // its variables read as PowerShell reads them (R3-17; card HOOK2).
  for (const decoded of decodedCommands(command))
    if (shellBypass(decoded, { ...check, shell: "powershell" }) !== undefined) return path;
  const collected = new Set<string>();
  for (const { text, expansions } of expanded) {
    for (const w of commandPathWords(text, flavor, (x) => x)) collected.add(w);
    for (const e of expansions)
      for (const w of commandPathWords(e.text, flavor, e.restore)) collected.add(w);
    // And with each substitution's output unknown, for the floating judgement.
    for (const w of commandPathWords(opaqueSubstitutions(text), flavor, (x) => x))
      if (w.includes(UNKNOWN)) collected.add(w);
    for (const e of expansions)
      for (const w of commandPathWords(opaqueSubstitutions(e.text), flavor, e.restore))
        if (w.includes(UNKNOWN)) collected.add(w);
  }
  for (const unc of UNC_WORD.matchAll(command)) {
    const word = asUncPath(unc[0]);
    if (uncDrivePath(word) !== undefined) collected.add(word);
  }
  if (process.platform === "win32")
    for (const { text, expansions } of expanded) {
      for (const m of DEVICE_WORD.matchAll(text)) collected.add(asDevicePath(m[0]));
      for (const e of expansions)
        for (const m of DEVICE_WORD.matchAll(e.text)) collected.add(asDevicePath(e.restore(m[0])));
    }
  for (const { expansions } of expanded)
    for (const e of expansions) for (const w of e.words) collected.add(w);
  // cmd's switches (`cmd /c`, `dir /s`) are no Git Bash drive paths.
  const switches = CMD_PROGRAM.test(command);
  const words = [...collected].filter((w) => !(switches && CMD_SWITCH.test(w)));
  const walking = walksTree(words);
  // A link made in the command to a folder holding a protected path
  // reaches what the folder holds (HOOK2-5): its words are judged as walked.
  const linking = expanded.some(({ text }) => makesLink(text));
  // A folder the command gives a name of its own (a drive, a share, a mount) is judged as one
  // walked, and so is no other word; what lies below that name is any folder's (card GV70).
  let naming = false;
  const named = new Set<string>();
  for (const { text, expansions } of expanded)
    for (const [t, restore] of [
      [text, (w: string) => w] as const,
      ...expansions.map((e) => [e.text, e.restore] as const),
    ]) {
      const found = foldersNamed(t);
      if (found === undefined) continue;
      naming = true;
      for (const w of found) named.add(restore(w));
    }
  // bash's `*` skips a leading dot unless the command turns dotglob on (HOOK2-6).
  const dot = flavor !== "posix" || /dotglob|GLOBIGNORE|GLOB_DOTS/.test(command);
  // A protected file's folders are judged by ancestorOfRoot, below the given
  // folders only (R3-13), so a walk over the project is no hit for them; a
  // walk elsewhere is (card HOOK2), unless the command is a bare listing.
  const recursive = !guarded && (walking || linking);
  const walkExempt =
    guarded && (linking || (walking && !listOnly(command)))
      ? (check.ancestorsBelow ?? []).filter((b) => !within(canonical(home), canonical(b)))
      : undefined;
  const judge: Judgement = {
    walkStore: recursive,
    walkExempt,
    below: guarded ? (check.ancestorsBelow ?? []).map(canonical) : undefined,
    dot,
  };
  const floating =
    naming || expanded.some(({ text, expansions }) => assemblesText(text, expansions));
  // The work budget (N5): past it the command is refused unread.
  let units = 0;
  for (const w of words) units += globbed(w) ? 4 * segmentsOf(w).length : 1;
  const work =
    units * dirs.length * check.roots.length +
    (floating ? words.length * check.roots.length * 4 : 0);
  if (work > WORK_BUDGET) return unread;
  // And a word is read to its end each time it is judged, however long its variables made it.
  let letters = 0;
  for (const w of words) letters += w.length;
  // Each word in each folder is a path of its own.
  spend(
    PATH_WORK * (words.length + 4 * named.size) * dirs.length +
      60 * work +
      2 * letters * dirs.length * check.roots.length,
  );
  const listings = { left: MAX_LISTINGS, seen: new Map<string, Dirent[]>() };
  for (const cwd of dirs) {
    const at = { ...check, cwd };
    // A walk with no folder walks the folder the command moved to (card
    // HOOK2): `cd ~ && grep -r PRIVATE`. The session's own cwd is judged so
    // only when it holds the home folder.
    if (
      walkExempt !== undefined &&
      walking &&
      (cwd !== check.cwd || within(canonical(home), canonical(cwd))) &&
      walkedRootOf(".", { ...at, recursive: true, home, exempt: walkExempt }) !== undefined
    )
      return path;
    for (const folder of named) {
      if (folder.includes(UNKNOWN)) continue;
      const walked = guarded
        ? (check.ancestorsBelow ?? []).filter((b) => !within(canonical(home), canonical(b)))
        : [];
      if (walkedRootOf(folder, { ...at, recursive: true, home, exempt: walked }) !== undefined)
        return path;
    }
    for (const word of words) {
      if (word.includes(UNKNOWN)) continue;
      if (reaches(word, at, recursive)) return path;
      if (
        walkExempt !== undefined &&
        walkedRootOf(word, { ...at, recursive: true, home, exempt: walkExempt }) !== undefined
      )
        return path;
      if (!globbed(word)) continue;
      // By each path the word is a name of, as a word with no glob is read (card GV70).
      for (const full of resolveToolPath(word, cwd, home, check.roots)) {
        if (globReachesRoot(full, cwd, check.roots, home, judge)) return path;
        // A glob listed on disk: a link it passes through is read through its real path (N4).
        const found = diskGlob(full, cwd, home, dot, listings);
        if (found === undefined) return unread;
        for (const concrete of found) {
          if (reaches(concrete, at, recursive)) return path;
          if (
            walkExempt !== undefined &&
            walkedRootOf(concrete, { ...at, recursive: true, home, exempt: walkExempt }) !==
              undefined
          )
            return path;
        }
      }
    }
  }
  // Rule 2: where the command assembles text, or a word starts with a
  // variable the check does not know, a word naming a root from its anchor is a hit.
  for (const word of words) {
    if (!floating && !word.includes(UNKNOWN)) continue;
    // As written, with `+` joins removed (`'/.eng'+'ram-keys'`), and cut at
    // a program's list punctuation (`'.engram-keys', 'x'`).
    const forms = new Set([word, word.replaceAll("+", "")]);
    for (const part of word.split(/[,[\]]+/)) forms.add(part);
    if (process.platform === "win32") for (const form of [...forms]) forms.add(windowsPath(form));
    for (const spelling of forms)
      if (floatingReaches(spelling, roots, anchors, walking || linking, dot)) return path;
  }
  return undefined;
}

/**
 * The words of one reading of a command for the path check, with each
 * token of a known variable restored to its value: pathCheckWords, and the
 * command read again with PowerShell's backtick and cmd's caret removed,
 * since each escapes the letter after it (``mem`ory``, `mem^ory`), whatever
 * the flavour, erring towards blocking (card E8.17's review).
 */
function commandPathWords(
  text: string,
  flavor: ShellFlavor,
  restore: (word: string) => string,
): string[] {
  const words = pathCheckWords(text, 0, true, flavor);
  for (const mark of ["`", "^"])
    if (text.includes(mark))
      words.push(...pathCheckWords(text.replaceAll(mark, ""), 0, true, flavor));
  return words.map((w) => {
    const restored = restore(w);
    return flavor === "posix" ? restored : restored.replaceAll("\\", "/");
  });
}

/**
 * Quoting a shell removes inside a command name: a backslash or a pair of
 * quotes between its letters (`\cd`, `"cd"`, `c''d`) runs the same command
 * (review finding RV7-R3 of PR #61).
 */
const NAME_QUOTES = String.raw`[\\'"]*`;
/** A command name as a pattern that admits NAME_QUOTES around and between its letters. */
const quotedName = (name: string) =>
  `${NAME_QUOTES}${[...name].map((c) => (c === "-" ? "\\-" : c)).join(NAME_QUOTES)}${NAME_QUOTES}`;
/** Commands that change the folder later words are read from: `cd`, `pushd`, and their PowerShell and cmd names. */
const CD_WORD = `(?:${["cd", "pushd", "chdir", "set-location", "push-location", "sl"]
  .map(quotedName)
  .join("|")})`;
/** Where a command word may start in the raw text: its start, after a separator, a quote, a backtick or a paren. */
const CD_START = String.raw`(?:^|[\s;&|("'\x60])`;
/** One shell word as written: double-quoted, single-quoted, or a run up to a separator. */
const RAW_WORD = String.raw`("[^"]*"|'[^']*'|[^\s;&|()"'\x60]+)`;
/** Options before a `cd` target: `-P`, the end of options `--`, cmd's `/d`. */
const CD_OPTIONS = String.raw`(?:(?:-[A-Za-z]+|--|/d)\s+)*`;
/** `cd dir`, options skipped: the target is the group. */
const CD_TARGET = costly(
  new RegExp(String.raw`${CD_START}${CD_WORD}\s+${CD_OPTIONS}${RAW_WORD}`, "gi"),
  squares(/[\\'"]+/g),
);
/** A bare `cd`, which goes to the home folder. */
const CD_HOME = costly(
  new RegExp(String.raw`${CD_START}${CD_WORD}(?=\s*(?:$|[;&|)\n]))`, "gi"),
  squares(/[\\'"]+/g),
);
/** zsh's and bash's `CDPATH`: folders a bare `cd name` is looked for in (card GV70). */
const CD_PATH = costly(new RegExp(String.raw`\bCDPATH=${RAW_WORD}`, "g"));
/** One `cd dir &&` at the very start of the text: every later word runs in `dir` or not at all (RV7-R7). */
const LEADING_CD = costly(
  new RegExp(String.raw`^\s*${CD_WORD}\s+${CD_OPTIONS}${RAW_WORD}\s*&&`, "i"),
);
/**
 * `-C dir` and `-Cdir` (git, make, tar, env), `--directory dir` or
 * `--directory=dir` (make, tar), and `--chdir dir` or `--chdir=dir` (env).
 */
const DIR_OPTION = costly(
  new RegExp(String.raw`\s(?:-C(?:=|\s*)|--directory(?:=|\s+)|--chdir(?:=|\s+))${RAW_WORD}`, "g"),
);
/** The text read on from each version-control tool: up to a separator or a quote. */
const betweenTools = readings({
  run: /[^;&|\n']+/g,
  head: /git|hg|svn|jj|bzr/gi,
  spaces: true,
});
/**
 * A single-quoted `-m` or `--message` of a version-control tool in command
 * position (first in its segment, after wrappers and assignments): a message
 * that never runs, so a `cd` inside it moves nothing. Anywhere else, as in
 * `bash -c -m '...'`, the quoted text may be a script (RV7-R3).
 */
const VCS_MESSAGE = costly(
  /((?:^|[;&|\n(])\s*(?:[\w./=-]+\s+)*?(?:git|hg|svn|jj|bzr)(?:\.exe)?\s[^;&|\n']*?)(?:-m|--message)(?:=|\s+)'[^']*'/gi,
  // From each place a command may start, the words before a tool, each tool among them read on from.
  // Nothing is read in a text that names no tool, message or quote.
  readings({
    run: /[\w./=\s-]+/g,
    head: /^|[;&|\n(]/g,
    again: /git|hg|svn|jj|bzr/gi,
    spaces: true,
  }),
  betweenTools,
);
/** How many folders `CDPATH` may name in one command. */
const MAX_LOOKED = 16;
/** How many folders one command may be read from, at most. */
const MAX_DIRS = 32;

/** A folder a `cd` names, with no expansion left for the shell (`$`, a backtick, a glob, an unknown variable). */
const literalDir = (dir: string) => dir !== "-" && !/[$\x60*?[\]{}\uE000]/.test(dir);
const unquote = (word: string) => word.replace(/^["']|["']$/g, "");
/** windowsPath on Windows, the path itself elsewhere. */
const windowsPathHere = (path: string) => (process.platform === "win32" ? windowsPath(path) : path);

/**
 * Whether every word of `rest` runs only after the commands before it
 * succeeded: it holds no `;`, `||`, single `&` or newline outside quotes.
 * Pipes and `&&` are fine, and so are the `&` of a redirection (`2>&1`,
 * `&>`) and of `|&`. A double-quoted string holding `$(` or a backtick runs
 * a script, so it counts as holding a separator; inside single quotes
 * nothing runs. Errs towards false (RV7-R7b).
 */
function joinedByAndOnly(rest: string): boolean {
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i] as string;
    if (c === "\\" || c === "`") {
      // an escaped separator is read as a separator; a backtick is a substitution or a PowerShell escape
      if (c === "`") return false;
      const next = rest[i + 1];
      if (next === ";" || next === "&" || next === "|") return false;
      i++;
    } else if (c === "'") {
      const end = rest.indexOf("'", i + 1);
      if (end < 0) return false;
      i = end;
    } else if (c === '"') {
      let j = i + 1;
      for (; j < rest.length && rest[j] !== '"'; j++) {
        if (rest[j] === "\\") j++;
        else if (rest[j] === "`" || (rest[j] === "$" && rest[j + 1] === "(")) return false;
      }
      if (j >= rest.length) return false;
      i = j;
    } else if (c === ";" || c === "\n" || c === "\r") {
      return false;
    } else if (c === "|") {
      if (rest[i + 1] === "|") return false;
      if (rest[i + 1] === "&") i++;
    } else if (c === "&") {
      if (rest[i + 1] === "&") i++;
      else if (rest[i - 1] === ">" || rest[i - 1] === "<" || rest[i + 1] === ">") continue;
      else return false;
    }
  }
  return true;
}

/**
 * Every folder a word of `command` may be resolved against (card RV7, core
 * review finding RV-CORE-5; review fix pass of PR #61, RV7-R3 and R7): the
 * cwd, and every folder a `cd`, `pushd`, `Push-Location`, `-C`,
 * `--directory` or `--chdir` in it names, each resolved against the cwd and
 * every folder named before it, so `cd .. && cat mem/a.md` and `cd /a; cd b`
 * are followed; a bare `cd` adds the home folder. The text is read as
 * written, quotes and nested scripts included, erring towards blocking: a
 * word is checked against folders the command may never enter. One
 * narrowing: a chain of literal `cd dir &&` at the very start of the command
 * replaces the cwd when everything after it is joined by `&&` and pipes alone
 * (so every later word runs there or not at all), and `cd src && grep -r TODO .`
 * is judged in `src` alone; after a `;`, `||`, a single `&` or a newline a word
 * runs in the old folder if the `cd` failed, so the cwd stays.
 */
function workingDirs(
  command: string,
  check: BypassCheck,
  restore: (word: string) => string,
): string[] {
  const home = check.home ?? homedir();
  let text = command;
  for (let before = ""; before !== text; ) {
    before = text;
    if (!/git|hg|svn|jj|bzr/i.test(text) || !/-m/i.test(text) || !text.includes("'")) break;
    text = VCS_MESSAGE.replace(text, "$1 ");
  }
  // A folder named through a variable is read with its value (card HOOK2), and by each path
  // it is a name of (card GV70), the first as it is written.
  const resolveIn = (base: string, named: string) => {
    const dir = restore(named);
    const bare = /[\\/]/.test(dir) ? dir : windowsPathHere(dir);
    return resolveToolPath(bare, base, home, check.roots);
  };
  let dirs = [check.cwd];
  let moved: string[] | undefined;
  let rest = text;
  for (let m = LEADING_CD.exec(rest); m; m = LEADING_CD.exec(rest)) {
    const dir = unquote(m[1] as string);
    if (!literalDir(dir)) break;
    moved = (moved ?? [check.cwd]).flatMap((base) => resolveIn(base, dir)).slice(0, MAX_DIRS);
    rest = rest.slice(m[0].length);
  }
  // The chain moves the later words only when each runs after the `cd`
  // succeeded: joined by `&&` and pipes alone (RV7-R7b of the second review
  // pass). After `;`, `||`, a single `&` or a newline a word still runs in the
  // old folder when the `cd` failed.
  if (moved !== undefined && joinedByAndOnly(rest)) dirs = moved;
  const named: { at: number; dir: string }[] = [];
  for (const re of [CD_TARGET, DIR_OPTION])
    for (const m of re.matchAll(text))
      named.push({ at: m.index ?? 0, dir: unquote(m[1] as string) });
  for (const m of CD_HOME.matchAll(text)) named.push({ at: m.index ?? 0, dir: home });
  // Named before every `cd` it is for, wherever it stands.
  const looked = new Set<string>();
  for (const m of CD_PATH.matchAll(text))
    for (const dir of unquote(m[1] as string).split(/:(?![\\/])/)) looked.add(dir);
  // Each is a folder every word is judged from: more than a person keeps are refused unread.
  if (looked.size > MAX_LOOKED) spend(STEP_BUDGET);
  for (const dir of looked) named.push({ at: -1, dir });
  named.sort((a, b) => a.at - b.at);
  for (const { dir } of named) {
    for (const base of [...dirs]) {
      if (dirs.length >= MAX_DIRS) break;
      spend(100 + dir.length);
      for (const next of resolveIn(base, dir))
        if (!dirs.includes(next) && dirs.length < MAX_DIRS) dirs.push(next);
    }
  }
  return dirs;
}

/**
 * Commands that always walk the trees their paths name; card HOOK2 adds the
 * archivers and copiers that take a folder whole (7-Zip, robocopy, xcopy,
 * Compress-Archive, rclone) and more searchers (ugrep, pt, sift).
 */
const WALKERS = new Set([
  "find",
  "rg",
  "ag",
  "ack",
  "fd",
  "tree",
  "du",
  "tar",
  "rsync",
  "7z",
  "7za",
  "7zr",
  "robocopy",
  "xcopy",
  "compress-archive",
  "rclone",
  "ugrep",
  "pt",
  "sift",
]);
/** cmd's commands that walk a tree under `/s` (card HOOK2). */
const SLASH_WALKERS = new Set(["findstr", "dir", "del", "attrib"]);
/**
 * Commands that walk a tree under a flag, with the short flag letters that
 * make them do so (PowerShell's `-r` included); the long forms
 * `--recursive`, `-Recurse` (any prefix of at least `-rec`) and cp's
 * `--archive` count too.
 */
const WALK_FLAGS: Readonly<Record<string, string>> = {
  grep: "rR",
  egrep: "rR",
  fgrep: "rR",
  cp: "rRa",
  scp: "r",
  rm: "rR",
  ls: "R",
  chmod: "R",
  chown: "R",
  chgrp: "R",
  zip: "r",
  diff: "r",
  "get-childitem": "r",
  gci: "r",
  dir: "r",
  "remove-item": "r",
  "copy-item": "r",
  "select-string": "r",
  sls: "r",
};

/**
 * Whether `command`'s words include a command that walks a directory tree
 * (RV-CORE-5): then every word is also a hit when a root lies inside the
 * folder it names (`grep -r x ~`, `find .. -name a.md`, `cp -r ~ /tmp`), as
 * for pi's grep and find tools. Judged over the whole command, not per
 * segment, erring towards blocking. A walk with no path, from the folder
 * holding a root (`find`, `rg x`), is not seen: ADR 0014's stated limit.
 */
function walksTree(words: readonly string[]): boolean {
  const names = words.map((w) =>
    (w.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, ""),
  );
  if (names.some((n) => WALKERS.has(n))) return true;
  if (names.some((n) => SLASH_WALKERS.has(n)) && words.some((w) => /^\/s$/i.test(w))) return true;
  const flagged = names.filter((n) => WALK_FLAGS[n] !== undefined);
  if (flagged.length === 0) return false;
  return words.some((w) => {
    if (/^--(?:recursive|archive)$/i.test(w) || /^-rec(?:u(?:r(?:s(?:e)?)?)?)?$/i.test(w))
      return true;
    if (!/^-[A-Za-z]+$/.test(w)) return false;
    return flagged.some((n) => [...(WALK_FLAGS[n] as string)].some((l) => w.includes(l)));
  });
}

/**
 * The delete tools of the MCP reference memory server (card A6 of the second
 * absorb plan), under any server name a client gave it: `mcp__<name>__` is
 * how Claude Code names an MCP tool. `delete_entities` on an `engram:<id>`
 * entity removes an item the plane wrote with no event, and
 * `delete_observations` and `delete_relations` remove records the plane
 * adopted; none of them passes the gate. The Engram server's own tools
 * (`mcp__engram__*`) are the governed path and never match.
 *
 * A partial layer, not the fix: it sees only a client whose tool calls reach
 * this check (Claude Code through the hook, pi through the extension), only
 * the server's own tool names, and nothing the server is asked to do from a
 * client with no Engram hook. Detecting that the store no longer holds an
 * item the plane wrote is the backlog's store-loss row.
 */
const MEMORY_SERVER_DELETE = /^mcp__(.+)__delete_(?:entities|observations|relations)$/i;

/** The bypass a call to the MCP memory server's delete tools would be, if `toolName` is one. */
export function memoryServerToolBypass(toolName: string): Bypass | undefined {
  const server = MEMORY_SERVER_DELETE.exec(toolName)?.[1];
  if (server === undefined || server.toLowerCase() === "engram") return undefined;
  return { command: toolName, store: "mcp-memory" };
}

/**
 * The bypass a tool call would be: one of the MCP memory server's delete
 * tools (memoryServerToolBypass), or a path argument, at any depth, inside a
 * store root (or, for a recursive tool, a root inside the path it searches).
 * A shell tool's command is no path argument: shellBypass reads it, and the
 * caller leaves it out (card GV65's review).
 */
export function toolBypass(
  toolName: string,
  input: Record<string, unknown>,
  check: BypassCheck,
): Bypass | undefined {
  const deletion = memoryServerToolBypass(toolName);
  if (deletion !== undefined) return deletion;
  let at = toolName;
  // The path being judged is what a refusal names.
  return orUnread(
    {
      get command() {
        return at;
      },
      store: check.rootStore,
    },
    check,
    () =>
      withinBudget(() => {
        const { paths, recursive } = toolPaths(toolName, input);
        for (const path of paths) {
          at = path === undefined ? `${toolName} (no path, the cwd)` : `${toolName} ${path}`;
          spend(PATH_WORK + 2 * (path ?? "").length + 120 * check.roots.length);
          // A name alone is a path here, so what Windows drops of it is dropped (card GV70).
          for (const name of new Set([path, path === undefined ? path : windowsPathHere(path)]))
            if (reaches(name, check, recursive))
              return { command: at, store: check.rootStore, route: "path" };
        }
        return undefined;
      }),
  );
}

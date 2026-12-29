// No-bypass through text a shell computes before it runs (card HOOK2, an
// amendment of ADR 0014): variables, command substitutions, decoders and
// interpreter one-liners. A review of card E8.20 found `cat $HOME/.engram-keys/x`,
// `gc $env:USERPROFILE\.engram-keys\x` and `cat $(echo ...)` reaching a
// protected key folder past the shell check. Three rules, each erring
// towards blocking; the threat model is accidental reach and naive bypass,
// not an adversarial agent, since a script run by name defeats any text check:
//
// 1. Variables are read as the shell would read them where the check knows
//    the value: the home folder under every spelling (`$HOME`, `${HOME}`,
//    `$env:USERPROFILE`, `%USERPROFILE%`, `%HOMEDRIVE%%HOMEPATH%`), the
//    folders derived from it (`APPDATA`, `LOCALAPPDATA`, the XDG folders,
//    `CODEX_HOME`, `CLAUDE_CONFIG_DIR`), `PWD`, `CD` and `OLDPWD` with every
//    folder the command moves to, any value the caller adds
//    (`BypassCheck.vars`, a variant, never in place of a default), a value
//    assigned in the command itself (`X=~; cat $X/...`, `$p = "$env:USERPROFILE"`,
//    with string literals joined: `'.engram-k' + 'eys'`), and the default or
//    alternative word of `${x:-v}`, `${x:=v}` and `${x:+v}`. A value the
//    shell works on first (`${x/a/b}`, `${x%.md}`, `%x:a=b%`) is read as what
//    comes of it, and as it was (operators.ts, card GV70). Any other
//    variable, an indirect `${!x}` and a subscript `${x[0]}` are unknown:
//    one stands for any folder, so a word it starts is judged on the literal
//    tail after it (`$SOMEDIR/.engram-keys/x`).
// 2. Where the command assembles text at run time (a substitution, an
//    unknown variable, an interpreter one-liner, a path-joining call, `eval`,
//    `xargs`), every word is also judged floating: a word, or a run of its
//    segments, that names a protected path from the folder it sits in (the
//    home folder, the project) to its end is a hit wherever it stands, so
//    `printf '%s/.engram-keys/x' ~` and `open(home + '/.engram-keys/x')` are
//    caught on the literal.
// 3. Computed or decoded text is refused only where it becomes a command, a
//    command name or a path (the review's precision rule): a decoded,
//    reversed, rotated or formatted string inside a substitution, piped into a
//    shell or interpreter that reads its program from stdin, into a command
//    that reads paths from stdin (`xargs`, `tar -T -`, `zip -@`,
//    `rsync --files-from=-`, `cpio`, `--files0-from`, PowerShell's `gc` and
//    `%`), into a stage that is no data-only sink, or written to a file the
//    command then runs; `eval`, `iex`, `source` or `.` of computed text unless
//    every substitution in it is one literal emitter (`ssh-agent`,
//    `<tool> completion|init|hook|env|shellenv`); a shell's script that is
//    wholly a variable or a substitution; a here-string of computed text to
//    an interpreter; a shell or interpreter reading stdin from anything but a
//    literal `echo`; an interpreter one-liner that opens a file or runs a
//    command on text it computes; and an encoded PowerShell command that does
//    not decode to text. Output that ends in a data-only sink (jq, head,
//    wc, sort, a `>` redirect, ...) passes.
//
// Out of reach, and not claimed: a script or program run by name (the
// threat model's boundary), a path a program builds at run time from pieces
// none of which names the protected path, a path read from a file
// (`cat $(cat list.txt)`), a whole path held in a variable the check does
// not know (`cat $SOMEDIR`), a link a program run by name makes (one that exists is followed
// through its real path), and an alias
// or function defined outside the command.
import { join } from "node:path";
import { Costly, costly, readings, SEGMENT, spend, squares, times, wholeFrom } from "./cost.ts";
import { operated, operatedByCmd, slashed } from "./operators.ts";

/** Stands for an unknown variable's value in an expanded command. */
export const UNKNOWN = "\uE000";
/** Stands for any one segment, a leading dot included: the `{}` of an xargs or find template. */
export const ANY_SEGMENT = "\uE001";
/** The first and last characters that stand for a known value until a word is resolved. */
const TOKEN_BASE = 0xe100;
const TOKEN_LAST = 0xf8ff;
const TOKEN = /[\uE100-\uF8FF]/g;
/** How many variants of one command are expanded at most. */
const MAX_VARIANTS = 8;
/** How deep a value that names another variable is followed. */
const MAX_DEPTH = 4;
/** How long a value may be that another is added to. */
const MAX_ADDED = 1024;
/** Variables `BypassCheck.vars` may not name: their values are the check's own. */
export const RESERVED_VARIABLES: readonly string[] = ["HOME", "USERPROFILE", "PWD"];

export interface Expansion {
  /** The command with every variable replaced: a known one by a token, an unknown one by UNKNOWN. */
  text: string;
  /** A word with each token replaced by the value it stands for. */
  restore: (word: string) => string;
  /** Whether a variable the check does not know stood in the command. */
  unknown: boolean;
  /** Words with a value that no variant has room for, worked on where it stands (card GV70's review). */
  words: readonly string[];
}

export interface ExpandOptions {
  home: string;
  cwd: string;
  /** Values the caller adds, each a variant beside the defaults. */
  vars?: Readonly<Record<string, string>>;
  /** Folders the command moves to: `PWD`, `CD` and `OLDPWD` may name each. */
  moves?: readonly string[];
}

/** The values a variable may hold by default, by upper-case name. */
export function knownVariables(options: ExpandOptions): Map<string, string[]> {
  const { home, cwd } = options;
  const drive = /^([A-Za-z]:)(.*)$/.exec(home);
  const here = [cwd, ...(options.moves ?? []).filter((m) => m !== cwd)];
  const known: Record<string, string[]> = {
    HOME: [home],
    USERPROFILE: [home],
    HOMEDRIVE: [drive ? (drive[1] as string) : ""],
    HOMEPATH: [drive ? (drive[2] as string) || "\\" : home],
    APPDATA: [join(home, "AppData", "Roaming")],
    LOCALAPPDATA: [join(home, "AppData", "Local")],
    XDG_CONFIG_HOME: [join(home, ".config")],
    XDG_DATA_HOME: [join(home, ".local", "share")],
    XDG_STATE_HOME: [join(home, ".local", "state")],
    XDG_CACHE_HOME: [join(home, ".cache")],
    CODEX_HOME: [join(home, ".codex")],
    CLAUDE_CONFIG_DIR: [join(home, ".claude")],
    PWD: here,
    CD: here,
    // The folder before the last move: any folder the command was in.
    ...(here.length > 1 ? { OLDPWD: here } : {}),
  };
  for (const [name, value] of Object.entries(options.vars ?? {})) {
    const upper = name.toUpperCase();
    if (RESERVED_VARIABLES.includes(upper))
      throw new TypeError(`BypassCheck.vars may not name ${upper}: the check's own value stands`);
    known[upper] = [...(known[upper] ?? []), value];
  }
  return new Map(Object.entries(known));
}

/** PowerShell's automatic variables that are never a path. */
const NOT_PATHS = new Set(["TRUE", "FALSE", "NULL"]);

/**
 * A variable reference, one alternative per group: PowerShell's `${env:X}`
 * (1) and `$env:X` (2); an indirect `${!X}` (3) and a subscript `${X[...]}`
 * (4, and 5 what is done to it), both unknown; `${X:-w}`, `${X:=w}`,
 * `${X:+w}` and their forms without the colon (6, 7, 8: name, operator,
 * word); any other braced `${X...}` or `${1...}` (9, and 10 what is done to
 * its value: operators.ts, card GV70); a plain `$X` (11); a positional
 * `$1`, `$@` or `$*` (12); and cmd's `%X%` or `%X:...%` (13 and 14; one of a single letter is read only when the command
 * sets it, so `%s%s` and `%Y%m` in a format string are not variables).
 */
const VARIABLE = costly(
  /\$\{env:([A-Za-z_]\w*)\}|\$env:([A-Za-z_]\w*)|\$\{!([^}]*)\}|\$\{([A-Za-z_]\w*)\[[^\]]*\]([^}]*)\}|\$\{([A-Za-z_]\w*)(:?[-=+])([^}]*)\}|\$\{([A-Za-z_]\w*|\d)([:?%#/^,@][^}]*)?\}|\$([A-Za-z_]\w*)|\$([0-9@*])|%([A-Za-z_]\w*)(:[^%\s]*)?%/gi,
  readings({ run: /[^}]+/g, head: /\$\{/g }),
  readings({ run: /[^\]]+/g, head: /\$\{\w+\[/g }),
);

/** A list of string literals joined with nothing between them: `("a","b" -join '')`. */
const JOINED_LIST = costly(
  /\(\s*((?:'[^']*'|"[^"]*")(?:\s*,\s*(?:'[^']*'|"[^"]*"))+)\s*-join\s*(?:''|"")\s*\)/gi,
  wholeFrom(/\(\s*['"]/g),
);

/**
 * Adjacent string literals joined, as a program or PowerShell joins them:
 * `'.engram-k' + 'eys'` and `("a","b" -join '')` read as one literal.
 */
export function joinLiterals(text: string): string {
  let out = text;
  for (let before = ""; before !== out; ) {
    before = out;
    spend(2 * out.length);
    out = out.replace(/'\s*\+\s*'/g, "").replace(/"\s*\+\s*"/g, "");
  }
  if (!/-join/i.test(out)) return out;
  return JOINED_LIST.replace(
    out,
    (_, list: string) =>
      `'${[...list.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2]).join("")}'`,
  );
}

/**
 * `NAME=value` (posix, after export, local or declare), `$name = value`
 * (PowerShell) and cmd's `set NAME=value`: the name, the `+` of one that adds
 * to the value before it (card GV70), and the value.
 */
const ASSIGNMENTS = [
  costly(
    /(?:^|[\s;&|("'\x60])(?:export\s+|local\s+|readonly\s+|declare\s+(?:-\w+\s+)*)?([A-Za-z_]\w*)(\+?)=(\$\([^)]*\)|\([^)]*\)|(?:"[^"]*"|'[^']*'|[^\s;&|)"'])*)/g,
    readings({ run: /[^)]+/g, head: /=\$?\(/g }),
    wholeFrom(/=/g),
  ),
  costly(
    /\$(?:env:)?([A-Za-z_]\w*)\s*(\+?)=\s*(\$\([^)]*\)|(?:"[^"]*"|'[^']*'|[^\s;&|)"'])*)/gi,
    readings({ run: /[^)]+/g, head: /=\s*\$\(/g }),
    wholeFrom(/=/g),
  ),
  costly(/\bset\s+"?([A-Za-z_]\w*)()=([^"&|\n]*)"?/gi),
  // `: ${N:=x}` sets N where nothing did.
  costly(/\$\{([A-Za-z_]\w*)():?=([^{}]*)\}/g, readings({ run: /[^{}]+/g, head: /\$\{/g })),
];

/** A loop's name and the words it takes in turn: `for p in a b`, `foreach ($p in 'a','b')`. */
const LOOPS = [
  /\bfor\s+([A-Za-z_]\w*)\s+in\s([^;\n]*)/g,
  /\bforeach\s*\(\s*\$([A-Za-z_]\w*)\s+in\s([^)\n]*)/gi,
];
/** `set -- a b`, whose words are `$1`, `$2` and on. */
const SET_WORDS = /\bset\s+--\s([^;&|\n]*)/g;
/** A variable whose value is worked on before it is used. */
const WORKED_ON = /\$\{(?:[A-Za-z_]\w*|\d)(?:\[[^\]\s]{0,99}\])?[:%#/^,@]/;

/** A value as the shell reads it, its quotes removed (`'.'engram` is `.engram`). */
const unquoteValue = (value: string) => value.replace(/["']/g, "");

/**
 * Every value each variable is assigned in `command`, by upper-case name. A
 * value computed by a substitution is unknown; an array `a=(x y)` is unknown
 * and each of its elements, a variant each.
 */
function assignedValues(
  command: string,
  known: ReadonlyMap<string, readonly string[]>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const re of ASSIGNMENTS)
    for (const m of re.matchAll(command)) {
      const name = (m[1] as string).toUpperCase();
      const values = out.get(name) ?? [];
      // One that names the variable itself (`P=${P#a/}`) speaks of the value before it, kept
      // under a name of its own (card GV70).
      let raw = m[3] as string;
      const before = values.at(-1);
      // With no value before it (`N=${N:-x}`), a name that is never set; the check's own stands.
      if (before !== undefined || !known.has(name)) {
        let named = false;
        const earlier = `${name}__${values.length}`;
        raw = raw.replace(/([$%{])([A-Za-z_]\w*)/g, (whole: string, mark: string, of: string) => {
          if (of.toUpperCase() !== name) return whole;
          named = true;
          return mark + earlier;
        });
        if (named && before !== undefined) out.set(earlier, [before]);
        // Past what a path is long, what it is added to is not kept: each value holds the last.
        if (before !== undefined && m[2] === "+" && !raw.startsWith("("))
          raw = (before.length > MAX_ADDED ? UNKNOWN : before) + raw;
        spend(4 * raw.length);
      }
      // An array's elements are each a value, beside the unknown its subscript may name.
      const assigned = raw.startsWith("(")
        ? [UNKNOWN, ...raw.slice(1, -1).split(/\s+/).filter(Boolean).map(unquoteValue)]
        : [/^\$\(/.test(raw) ? UNKNOWN : unquoteValue(raw)];
      // One set just after a quote may be another shell's, or a text's: the name stays unknown too.
      if (/^["'\x60]/.test(m[0])) assigned.push(UNKNOWN);
      // Each value is looked for among those before it.
      spend(assigned.length * (values.length + 1) + raw.length);
      for (const value of assigned) if (!values.includes(value)) values.push(value);
      out.set(name, values);
    }
  // A loop's words, beside the unknown it was before, and `set`'s: only where a value is worked on.
  if (!WORKED_ON.test(command)) return out;
  for (const m of command.matchAll(SET_WORDS)) {
    const words = (m[1] as string).split(/\s+/).filter(Boolean).slice(0, 9);
    words.forEach((w, i) => {
      out.set(`${i + 1}`, [...(out.get(`${i + 1}`) ?? []), unquoteValue(w)]);
    });
  }
  for (const re of LOOPS)
    for (const m of command.matchAll(re)) {
      const name = (m[1] as string).toUpperCase();
      const words = (m[2] as string)
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(unquoteValue);
      spend(4 * words.length);
      out.set(name, [...(out.get(name) ?? []), UNKNOWN, ...words.slice(0, MAX_VARIANTS - 1)]);
    }
  return out;
}

/**
 * The command as the shell may read it once its variables are expanded: one
 * variant per choice of value where a reference has more than one (a
 * default, the values the command assigns, a `${x:-w}` word), at most
 * MAX_VARIANTS, and none when the command names no variable.
 */
export function expandCommand(command: string, options: ExpandOptions): Expansion[] {
  if (!VARIABLE.test(command)) return [];
  const defaults = knownVariables(options);
  const assigned = assignedValues(command, defaults);
  const choices = new Map<string, string[]>();
  for (const name of new Set([...defaults.keys(), ...assigned.keys()]))
    choices.set(name, [...(defaults.get(name) ?? []), ...(assigned.get(name) ?? [])]);
  const out: Expansion[] = [];
  for (let k = 0; k < MAX_VARIANTS; k++) {
    const values: string[] = [];
    let unknown = false;
    let widest = 1;
    const token = (value: string) => {
      if (value === UNKNOWN) {
        unknown = true;
        return UNKNOWN;
      }
      if (TOKEN_BASE + values.length > TOKEN_LAST) {
        // Written out where it stands, so it is read again there: charged as it is written.
        spend(8 * value.length);
        return value;
      }
      values.push(value);
      return String.fromCharCode(TOKEN_BASE + values.length - 1);
    };
    const pick = (options: readonly string[]) => {
      widest = Math.max(widest, options.length);
      return options[Math.min(k, options.length - 1)] as string;
    };
    // A variable's values are worked out once at each depth, however often it is named: values
    // that name others, read again wherever they stand, multiplied the work at each level, and a
    // command of 1,224 characters took longer than a hook has (card GV65).
    const worked = new Map<string, string[]>();
    const valuesOf = (name: string, depth: number): string[] => {
      const key = `${depth} ${name.toUpperCase()}`;
      const done = worked.get(key);
      if (done !== undefined) return done;
      const options = choices.get(name.toUpperCase());
      if (options === undefined || options.length === 0) return [UNKNOWN];
      spend(20 * options.length);
      // A value naming another variable (`X=$HOME`) is followed, a few levels deep.
      const values = options.map((v) => (depth < MAX_DEPTH ? expand(v, depth + 1) : v));
      worked.set(key, values);
      return values;
    };
    const words: string[] = [];
    const restore = (word: string, as: (value: string) => string = (value) => value) => {
      let w = word;
      // A value may itself hold a token of a value expanded inside it, so its length can grow by
      // as much again at each round: what is written is charged as it is written.
      for (let round = 0; round <= MAX_DEPTH && /[\uE100-\uF8FF]/.test(w); round++) {
        spend(2 * w.length);
        w = w.replace(TOKEN, (c) => {
          const value = as(values[c.charCodeAt(0) - TOKEN_BASE] ?? c);
          spend(4 + value.length);
          return value;
        });
      }
      return w;
    };
    /** An operator's own text: a sum and a literal `echo` as what they give, any other command as UNKNOWN, a place by its variable's name (`:Z:3`) as that variable. */
    const literal = (operator: string) =>
      operator
        .replace(/\$\(\(([^()]{0,99})\)\)/g, "$1")
        .replace(/\$\(echo\s([^()\s]{0,99})\)/g, "$1")
        .replace(/\$\([^)]*\)?|\x60[^\x60]*\x60?/g, UNKNOWN)
        .replace(/^:.*$/s, (places) =>
          places.replace(/(?<![\w$])[A-Za-z_]\w*/g, (name) =>
            choices.has(name.toUpperCase()) ? `$${name}` : name,
          ),
        );
    /**
     * This variant's value of `name` once `operator` is done to it: of each value it may hold,
     * then, where the command itself uses it, each as it was. Worked out once however often it is
     * written, and for the one value picked.
     */
    const workedOn = (
      name: string,
      own: readonly string[],
      operator: string,
      depth: number,
      cmd: boolean,
      around: () => readonly [string, string],
    ): string => {
      const key = `${depth} ${name.toUpperCase()}${operator}`;
      const done = worked.get(key)?.[0];
      // The variants end at MAX_VARIANTS: a value past them is judged where it stands, below.
      const cut = depth === 0 && k === 0 && own.length > MAX_VARIANTS;
      const [before, after] = cut ? around() : ["", ""];
      const place = `${key} ${before} ${after}`;
      if (done !== undefined && (!cut || worked.has(place))) return done;
      // A folder is written with `/` in the shells that have these operators, whatever the system
      // writes (`${PWD%/*}`), and in Git Bash with its drive as a folder too.
      const how = cmd ? operator : restore(expand(literal(operator), depth + 1), slashed);
      const made = (value: string, drive: boolean) => {
        const plain = restore(value);
        if (cmd) return operatedByCmd(plain, how, UNKNOWN).at(-1) as string;
        const read = slashed(plain);
        return operated(
          drive ? read.replace(/^([A-Za-z]):\//, (_, d: string) => `/${d.toLowerCase()}/`) : read,
          how,
          UNKNOWN,
        ).at(-1) as string;
      };
      // Each value worked on; then, where the command itself uses it, each as it was, and each
      // worked on as Git Bash writes it.
      const drives = !cmd && own.some((v) => /^[A-Za-z]:[\\/]/.test(restore(v)));
      const most = (depth > 0 ? 1 : drives ? 3 : 2) * own.length;
      widest = Math.max(widest, most);
      const at = Math.min(k, most - 1);
      const turn = Math.floor(at / own.length);
      const picked = own[at % own.length] as string;
      const value = turn === 1 ? picked : made(picked, turn === 2);
      worked.set(key, [value]);
      if (cut) {
        worked.set(place, []);
        const head = restore(expand(before, 1));
        const tail = restore(expand(after, 1));
        for (const v of own.slice(MAX_VARIANTS)) {
          spend(2_000);
          words.push(head + made(v, false) + tail);
        }
      }
      return value;
    };
    const expand = (text: string, depth: number): string =>
      VARIABLE.replace(text, (whole: string, ...found: (string | number | undefined)[]) => {
        spend(20);
        const g = found as (string | undefined)[];
        /** The word the reference stands in, before and after it. */
        const around = () => {
          const at = found.at(-2) as number;
          const end = at + whole.length;
          return [
            /[^\s"'=;&|()<>\x60]{0,300}$/.exec(text.slice(Math.max(0, at - 300), at))?.[0] ?? "",
            /^[^\s"';&|()<>\x60]{0,300}/.exec(text.slice(end, end + 300))?.[0] ?? "",
          ] as const;
        };
        if (g[2] !== undefined) return token(UNKNOWN);
        // A subscript is unknown, or one of the elements the command assigns the array.
        if (g[3] !== undefined) {
          const own = [UNKNOWN, ...(assigned.get(g[3].toUpperCase()) ?? [])];
          return token(g[4] ? workedOn(`${g[3]}[]`, own, g[4], depth, false, around) : pick(own));
        }
        if (g[5] !== undefined) {
          const own = valuesOf(g[5], depth);
          const word = expand(g[7] as string, depth + 1);
          const op = (g[6] as string).replace(":", "");
          if (op === "+") return token(pick([word, ""]));
          // One never set is the word.
          return token(pick(own.every((v) => v === UNKNOWN) ? [word, ...own] : [...own, word]));
        }
        const name = (g[0] ?? g[1] ?? g[8] ?? g[10] ?? g[11] ?? g[12] ?? "") as string;
        if (NOT_PATHS.has(name.toUpperCase())) return whole;
        if (g[12]?.length === 1 && !choices.has(name.toUpperCase())) return whole;
        // `${0%/*}`, a script's own folder: only what `set --` gives is known.
        if (/^\d$/.test(g[8] ?? "") && !choices.has(name)) return whole;
        if (g[11] !== undefined && !choices.has(name)) return token(UNKNOWN);
        const operator = g[9] ?? g[13];
        if (operator !== undefined && depth <= MAX_DEPTH)
          return token(
            workedOn(name, valuesOf(name, depth), operator, depth, g[12] !== undefined, around),
          );
        return token(pick(valuesOf(name, depth)));
      });
    const text = expand(command, 0);
    if (!out.some((e) => e.text === text && e.restore(e.text) === restore(text)))
      out.push({ text, restore, unknown, words });
    if (k + 1 >= widest) break;
  }
  return out;
}

/** The bodies of the command substitutions in `command`: `$(...)` balanced, backticks, `<(...)` and `>(...)`. */
export function substitutionBodies(command: string): string[] {
  const out: string[] = [];
  spend(command.length);
  for (let i = 0; i < command.length; i++) {
    const two = command.slice(i, i + 2);
    if ((two === "$(" || two === "<(" || two === ">(") && command[i + 2] !== "(") {
      let depth = 1;
      let j = i + 2;
      for (; j < command.length && depth > 0; j++) {
        if (command[j] === "(") depth++;
        else if (command[j] === ")") depth--;
      }
      // One inside another is read again from its own start.
      spend(j - i);
      out.push(command.slice(i + 2, depth === 0 ? j - 1 : j));
    } else if (command[i] === "`") {
      const end = command.indexOf("`", i + 1);
      if (end > i) {
        out.push(command.slice(i + 1, end));
        i = end;
      }
    }
  }
  return out;
}

/**
 * The pipelines of a command, each a list of its stages' texts: split at
 * unquoted `;`, `&&`, `||`, a single `&` and newlines, then at `|`. Quotes,
 * escapes and parentheses (a substitution, a subshell) keep their text in
 * one stage. A redirection's `&` (`2>&1`, `&>`) and `|&` are not separators.
 */
export function pipelines(text: string): string[][] {
  spend(4 * text.length);
  const out: string[][] = [];
  let stages: string[] = [];
  let current = "";
  let quote: string | undefined;
  let depth = 0;
  const endStage = () => {
    if (current.trim() !== "") stages.push(current.trim());
    current = "";
  };
  const endPipeline = () => {
    endStage();
    if (stages.length > 0) out.push(stages);
    stages = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (quote !== undefined) {
      current += c;
      if (c === "\\" && quote === '"') {
        current += text[i + 1] ?? "";
        i++;
      } else if (c === quote) quote = undefined;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      current += c;
    } else if (c === "\\") {
      current += c + (text[i + 1] ?? "");
      i++;
    } else if (c === "(") {
      depth++;
      current += c;
    } else if (c === ")") {
      depth = Math.max(0, depth - 1);
      current += c;
    } else if (depth > 0) current += c;
    else if (c === "|" && text[i + 1] === "|") {
      endPipeline();
      i++;
    } else if (c === "|") {
      endStage();
      if (text[i + 1] === "&") i++;
    } else if (c === ";" || c === "\n" || c === "\r") endPipeline();
    else if (c === "&" && text[i + 1] === "&") {
      endPipeline();
      i++;
    } else if (c === "&" && /[<>]/.test(text[i - 1] ?? "")) current += c;
    else if (c === "&" && text[i + 1] === ">") current += c;
    else if (c === "&") endPipeline();
    else current += c;
  }
  endPipeline();
  return out;
}

/** Commands that run the command after them, skipped to find a stage's name. */
const STAGE_WRAPPERS = new Set(["env", "sudo", "command", "exec", "nohup", "time", "nice", "doas"]);

/** A stage's words, its command name (path, `.exe` and case removed) first, wrappers skipped. */
function stageWords(stage: string): string[] {
  spend(2 * stage.length);
  const words = stage.split(/\s+/).filter(Boolean);
  let i = 0;
  while (
    i < words.length &&
    (STAGE_WRAPPERS.has(baseName(words[i] as string)) ||
      /^[A-Za-z_]\w*=/.test(words[i] as string) ||
      (i > 0 &&
        /^-/.test(words[i] as string) &&
        STAGE_WRAPPERS.has(baseName(words[i - 1] as string))))
  )
    i++;
  return words.slice(i);
}
const baseName = (word: string) =>
  (
    word
      .replace(/^["']|["']$/g, "")
      .split(/[\\/]/)
      .pop() ?? ""
  )
    .toLowerCase()
    .replace(/\.exe$/, "");

/** Shells and interpreters that run a program read from stdin when given no script. */
const STDIN_RUNNERS = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "ash",
  "fish",
  "pwsh",
  "powershell",
  "cmd",
  "python",
  "python3",
  "python2",
  "py",
  "node",
  "nodejs",
  "deno",
  "bun",
  "perl",
  "ruby",
  "php",
  "lua",
  "iex",
  "invoke-expression",
  "source",
  "eval",
]);
/** Options of those runners that give the program on the command line or name a script. */
const PROGRAM_GIVEN = costly(
  /^(?:-c|-[A-Za-z]*c|-e|-E|-m|-p|-r|-x|--eval|--print|-command|-file|-f|\/c|\/k)$/i,
);

/** Whether a stage runs a program read from stdin (`sh`, `bash -s`, `python -`, `iex`). */
function readsProgram(stage: string): boolean {
  const [name, ...args] = stageWords(stage);
  if (name === undefined) return false;
  const runner = baseName(name);
  if (!STDIN_RUNNERS.has(runner) && !/^python[\d.]*$/.test(runner)) return false;
  if (runner === "iex" || runner === "invoke-expression") return true;
  if (args.some((a) => PROGRAM_GIVEN.test(a)) && !/-command\s+-(\s|$)/i.test(stage)) return false;
  // Any argument that is not an option (or `-`) names a script file: run by name.
  return args.every((a) => a.startsWith("-"));
}

/** Commands that read paths from stdin and open them. */
function readsPaths(stage: string): boolean {
  const words = stageWords(stage);
  const name = baseName(words[0] ?? "");
  if (
    ["xargs", "cpio", "%", "foreach-object", "gc", "get-content", "select-string", "sls"].includes(
      name,
    )
  )
    return true;
  if (
    ["copy-item", "cpi", "remove-item", "ri", "invoke-item", "ii", "move-item", "mi"].includes(name)
  )
    return true;
  const text = words.join(" ");
  if (/(^|\s)--files0-from(=|\s|$)/.test(text)) return true;
  if (name === "tar" && /(^|\s)(?:-T\s*-|--files-from(?:=|\s+)-)(\s|$)/.test(text)) return true;
  if (name === "zip" && /(^|\s)-@(\s|$)/.test(text)) return true;
  if (name === "rsync" && /(^|\s)--files-from(?:=|\s+)-(\s|$)/.test(text)) return true;
  return false;
}

/** Data-only sinks: what they print is data, never a command or a path opened. */
const SINKS = new Set([
  "jq",
  "head",
  "tail",
  "less",
  "more",
  "wc",
  "sort",
  "uniq",
  "cut",
  "tr",
  "od",
  "hexdump",
  "grep",
  "egrep",
  "fgrep",
  "column",
  "fold",
  "nl",
  "tee",
  "base64",
  "strings",
  "fmt",
  "select-object",
  "measure-object",
  "convertfrom-json",
  "format-table",
  "format-list",
  "out-string",
  "out-null",
  "sort-object",
]);
/** Hash tools: a sink only without `-c` or `--check`, which opens the files the input names (HOOK2's last pass, N3). */
const HASHERS = new Set([
  "sha256sum",
  "sha1sum",
  "sha512sum",
  "md5sum",
  "shasum",
  "b2sum",
  "cksum",
]);

/** `-c` among a hash tool's letters, or `--check`. */
const CHECKS = costly(/^(?:-[A-Za-z]*c[A-Za-z]*|--check)$/, squares(/^-[A-Za-z]+/g));

/** Whether a stage only consumes data: a sink (and `xxd` only without `-r`). */
function isSink(stage: string): boolean {
  const words = stageWords(stage);
  const name = baseName(words[0] ?? "");
  if (name === "xxd") return !words.some((w) => /^-[a-z]*r/.test(w));
  if (name === "base64") return !words.some((w) => /^(?:-[A-Za-z]*[dD]|--decode)/.test(w));
  // yq's load() opens a file its input names, unless file operations are off (N3).
  if (name === "yq") return words.includes("--security-disable-file-ops");
  if (HASHERS.has(name)) return !words.some((w) => CHECKS.test(w));
  return SINKS.has(name);
}

/** Decoders whose output is a command or a path only when something uses it. */
const CLI_DECODERS = [
  costly(
    /(?:^|[\s|;&(\x60])base(?:64|32|nc)(?:\.exe)?(?:\s[^|;&\n]*?)?\s(?:-[A-Za-z]*[dD][A-Za-z]*|--decode)\b/i,
    readings({ run: SEGMENT, head: /base(?:64|32|nc)/gi, also: squares(/-[A-Za-z]+/g) }),
  ),
  costly(
    /(?:^|[\s|;&(\x60])xxd(?:\s[^|;&\n]*?)?\s-[a-z]*r/i,
    readings({ run: SEGMENT, head: /xxd/gi }),
  ),
  costly(
    /(?:^|[\s|;&(\x60])openssl\s[^|;&\n]*?\b(?:base64|enc|aes-\S+)\b(?:[^|;&\n]*?)?\s-d\b/i,
    readings({ run: SEGMENT, head: /openssl/gi, again: /base64|enc|aes-/gi }),
    // A cipher's name may run on past the segment.
    squares(/\S+/g, /aes-/i),
  ),
  costly(
    /(?:^|[\s|;&(\x60])certutil(?:\.exe)?(?:\s[^|;&\n]*?)?\s[-/]decode(?:hex)?\b/i,
    readings({ run: SEGMENT, head: /certutil/gi }),
  ),
  costly(/(?:^|[\s|;&(\x60])uudecode\b/i),
];
/** Transforms that hide a path: reversal, rot13, escapes, a format filled from arguments. */
const TRANSFORMS = [
  costly(/(?:^|[\s|;&(\x60])rev(?:\s|$)/),
  costly(/(?:^|[\s|;&(\x60])tr\s+['"]?(?:[A-Za-z]-[A-Za-z])+['"]?\s+['"]?(?:[A-Za-z]-[A-Za-z])+/),
  costly(
    /(?:^|[\s|;&(\x60])printf\s[^|;&\n]*\\(?:x[0-9A-Fa-f]|[0-7]{3}|u[0-9A-Fa-f])/,
    readings({ run: SEGMENT, head: /printf/g }),
  ),
  costly(
    /(?:^|[\s|;&(\x60])printf\s+(?:'[^']*%[^']*'|"[^"]*%[^"]*"|\S*%\S*)\s+\S/,
    readings({ run: /[^']+/g, head: /printf\s+'/g, again: /%/g }),
    readings({ run: /[^"]+/g, head: /printf\s+"/g, again: /%/g }),
    readings({ run: /\S+/g, head: /printf\s+/g, again: /%/g }),
  ),
  costly(
    /(?:^|[\s|;&(\x60])echo\s+-[a-zA-Z]*e[a-zA-Z]*\s[^|;&\n]*\\(?:x[0-9A-Fa-f]|[0-7]{3})/,
    readings({ run: SEGMENT, head: /echo/g }),
    squares(/-[a-zA-Z]+/g),
  ),
];
/** Decoders and string builders inside a program. */
const PROGRAM_DECODERS = costly(
  /frombase64string|b64decode|b32decode|b85decode|a85decode|unhexlify|bytes\.fromhex|\.fromhex\(|\batob\s*\(|buffer\.from\s*\([^)]*,\s*['"](?:base64|base64url|hex)['"]|codecs\.decode|string\.fromcharcode|\[char\]\s*\d|\[char\[\]\]|\bchr\s*\(\s*\d/i,
  readings({ run: /[^)]+/g, head: /buffer\.from\s*\(/gi, spaces: true }),
);
/** Whether a stage's output is decoded or transformed text. */
const tainted = (stage: string) =>
  CLI_DECODERS.some((d) => d.test(stage)) || TRANSFORMS.some((t) => t.test(stage));

/** Commands that print a file's text or transform text: never an emitter, whatever their argument (M1). */
const TEXT_TOOLS = new Set([
  "cat",
  "tac",
  "head",
  "tail",
  "less",
  "more",
  "sed",
  "awk",
  "grep",
  "echo",
  "printf",
  "type",
  "gc",
  "get-content",
  "base64",
  "xxd",
  "openssl",
  "curl",
  "wget",
  "git",
  "tr",
  "rev",
  "cut",
  "sort",
  "jq",
  "yq",
]);
const EMITTER_VERB = /^(?:completion|init|hook|env|shellenv)$/;

/**
 * A literal emitter: one plain command whose output a shell is meant to run
 * (`ssh-agent -s`, `kubectl completion bash`, `conda shell.bash hook`). The
 * keyword must be the tool's subcommand, its first word after the tool (or
 * after a `shell.<name>` word), and the tool no reader of files or text, so
 * `cat init` and `sed s/x/y/ init` are no emitters (HOOK2's last pass, M1). A
 * tool run by path (`./tool completion bash`) is one: running it is a
 * program run by name, the threat model's boundary.
 */
function literalEmitter(body: string): boolean {
  if (!/^\s*[\w.\-/]+(?:\s+[\w.\-=/:]+)*\s*$/.test(body)) return false;
  const words = body.trim().split(/\s+/);
  const tool = baseName(words[0] ?? "");
  if (tool === "ssh-agent") return true;
  if (TEXT_TOOLS.has(tool)) return false;
  const verb = /^shell\.\w+$/.test(words[1] ?? "") ? words[2] : words[1];
  return EMITTER_VERB.test(verb ?? "");
}

/** Whether a stage is a literal `echo` (or a quoted literal for PowerShell): text with nothing computed. */
function literalEcho(stage: string): boolean {
  const words = stageWords(stage);
  const name = baseName(words[0] ?? "");
  if (/^@?'/.test(stage.trim())) return !/\$\(/.test(stage);
  if (name !== "echo" && name !== "write-output") return false;
  return !/[$\x60\\%\uE000]/.test(stage) && !words.slice(1).some((w) => /^-[a-z]*e/.test(w));
}

/** An interpreter given its program on the command line (`python -c`, `node -e`, `perl -e`, ...). */
const ONE_LINER = costly(
  /(?:^|[\s;&|(\x60"'])(?:python[\d.]*|py|pypy[\d.]*|node|nodejs|deno|bun|perl|ruby|php|lua|osascript|rscript)(?:\.exe)?\s+(?:[^;&|\n]*\s)?(?:-c|-e|-E|-p|-r|-x|-ne|-pe|--eval|--print|eval)(?:\s|$)/i,
  times(
    4,
    readings({
      run: SEGMENT,
      head: /(?:python[\d.]*|py|pypy[\d.]*|node|nodejs|deno|bun|perl|ruby|php|lua|osascript|rscript)(?:\.exe)?(?=\s)/gi,
      spaces: true,
    }),
  ),
);
/** A one-liner opening a file or running a command. */
const OPENS_OR_RUNS = costly(
  /\bopen\s*\(|readfile|read_text|read_bytes|createreadstream|file\.read|io\.read|fopen|file_get_contents|readalltext|readalllines|readallbytes|get-content|os\.system|subprocess|popen|\bexec(?:sync|file)?\s*\(|\bspawn|child_process|\bsystem\s*\(|\bopen\s+\w+\s*,|<\$?\w*>|symlink|os\.link\s*\(|fs\.link|\blinksync\b|createsymboliclink|createhardlink|new-item[^;&|\n]*-itemtype\s+['"]?(?:symboliclink|junction|hardlink)/i,
  readings({ run: SEGMENT, head: /new-item/gi, spaces: true }),
);
/** A one-liner computing text: joins, formats, path lookups, decoders. */
const COMPUTES =
  /['"]\s*\+|\+\s*['"]|['"]\s*%\s*[\w('"]|\bf['"]|\$\{|\.format\(|join\(|-join|expanduser|expandvars|homedir|path\.home|environ|getenv|process\.env|\benv\{|\benv\[/i;
/** Calls that join or look up a path at run time, in a shell or an interpreter one-liner. */
const ASSEMBLY =
  /join-path|::combine|getfolderpath|expandenvironmentvariables|expanduser|expandvars|os\.path|path\.join|homedir|path\.home|getenv|environ|process\.env|\bxargs\b|foreach-object|\|\s*%|\beval\b|\biex\b|invoke-expression|\bsource\b|-exec(?:dir)?\b/i;

/**
 * Whether a command assembles text at run time, so that its words are also
 * judged floating (rule 2): a substitution, an unknown variable, an
 * interpreter one-liner, a path-joining call, `eval`, `iex`, `source`,
 * `xargs`, `find -exec` or `ForEach-Object`.
 */
export function assemblesText(command: string, expansions: readonly Expansion[]): boolean {
  spend(4 * command.length);
  return (
    /\$\(|\x60|<\(|>\(/.test(command) ||
    expansions.some((e) => e.unknown) ||
    ONE_LINER.test(command) ||
    ASSEMBLY.test(command)
  );
}

/** The argument `eval`, `iex`, `Invoke-Expression`, `source` or `.` is given, up to the end of its segment. */
const RUN_ARGUMENT = /(?:^|[\s;&|(])(eval|iex|invoke-expression|source|\.)\s+([^;&|\n]*)/gi;
/** A substitution with none inside it. */
const INNER_SUBSTITUTION = costly(/\$\(([^)]*)\)/g, readings({ run: /[^)]+/g, head: /\$\(/g }));
/** A shell's script argument or a PowerShell command that is wholly a variable or a substitution. */
const COMPUTED_SCRIPT = costly(
  /(?:^|[\s;&|(])(?:sh|bash|zsh|dash|ksh|ash|fish)(?:\.exe)?\s+(?:-[A-Za-z]+\s+)*-[A-Za-z]*c\s+["']?(?:\$\(|\x60|\uE000)|(?:^|[\s;&|(])(?:pwsh|powershell)(?:\.exe)?\s+(?:-\S+\s+)*?-(?:c|command)\s+["']?(?:\$\(|\(|\uE000|\$[A-Za-z_])/i,
  wholeFrom(/(?:sh|bash|zsh|dash|ksh|ash|fish|pwsh|powershell)(?:\.exe)?(?=\s)/gi),
  squares(/-[A-Za-z]+/g),
);
/** A shell reading a process substitution (`bash <(curl ...)`): the body, to judge as an emitter. */
const PROCESS_SCRIPT = costly(
  /(?:^|[\s;&|(])(?:sh|bash|zsh|dash|ksh|ash|fish)\s+<\(([^)]*)\)/gi,
  readings({ run: /[^)]+/g, head: /<\(/g }),
);
/** A here-string to a shell or an interpreter: its text. */
const HERE_STRING = costly(
  /(?:^|[\s;&|(])(?:sh|bash|zsh|dash|ksh|ash|fish|python[\d.]*|py|node|perl|ruby|php|pwsh|powershell)(?:\.exe)?(?:\s+-\S+)*\s*<<<\s*(.*)/gi,
  wholeFrom(
    /(?:sh|bash|zsh|dash|ksh|ash|fish|python[\d.]*|py|node|perl|ruby|php|pwsh|powershell)(?:\.exe)?(?=[\s<])/gi,
  ),
);
/** A PowerShell encoded command and its payload. */
const ENCODED = costly(
  /(?:^|[\s;&|(\x60"'])(?:pwsh|powershell)(?:\.exe)?\s(?:[^|;&\n]*?\s)?-(e|ec|en[a-z]*)\s+["']?([^\s"';&|]*)/gi,
  readings({ run: SEGMENT, head: /(?:pwsh|powershell)(?:\.exe)?(?=\s)/gi, spaces: true }),
);

/** Whether `token` is a prefix of `-EncodedCommand` (or its `-ec` alias). */
const encodedFlag = (flag: string) =>
  flag === "ec" || ("encodedcommand".startsWith(flag) && flag.length >= 1);

/**
 * Whether a PowerShell payload decodes to readable text (base64 of
 * UTF-16LE): printable Latin characters, general punctuation, tabs and line
 * breaks only. Base64 of UTF-8 text read as UTF-16LE yields CJK code units,
 * so it is not readable, and is refused rather than judged.
 */
function decodesToText(payload: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload) || payload.length % 4 === 1) return false;
  const text = Buffer.from(payload, "base64").toString("utf16le");
  return text.length > 0 && /^[\t\n\r\x20-\x7e\u00A0-\u02FF\u2000-\u206F]*$/.test(text);
}

/** The text of each PowerShell encoded command in `command` that decodes to readable text. */
export function decodedCommands(command: string): string[] {
  const out: string[] = [];
  for (const m of ENCODED.matchAll(command)) {
    if (!encodedFlag((m[1] as string).toLowerCase())) continue;
    const payload = m[2] as string;
    if (decodesToText(payload)) out.push(Buffer.from(payload, "base64").toString("utf16le"));
  }
  return out;
}

/** Commands whose file arguments are written as a `>` target is. */
const FILE_WRITERS = new Set(["tee", "out-file", "set-content", "add-content", "sc", "ac"]);

/** The files the stages write: `>` and `>>` targets, and the file arguments of FILE_WRITERS. */
function writtenFiles(stages: readonly string[]): string[] {
  const out: string[] = [];
  for (const stage of stages) {
    spend(stage.length);
    for (const m of stage.matchAll(/(?:^|[^<>&\d])>>?\s*["']?([^\s"';&|]+)/g))
      out.push(m[1] as string);
    const words = stageWords(stage);
    if (!FILE_WRITERS.has(baseName(words[0] ?? ""))) continue;
    for (let i = 1; i < words.length; i++) {
      const w = (words[i] as string).replace(/^["']|["']$/g, "");
      if (/^-(?:filepath|path|literalpath)$/i.test(w)) continue;
      if (/^-(?:value|encoding)$/i.test(w)) {
        i++;
        continue;
      }
      if (!w.startsWith("-")) out.push(w);
    }
  }
  return out;
}

/** A program that may be given a file to run. */
const RUNNERS =
  /(?:sh|bash|zsh|dash|ksh|ash|fish|source|\.|&|python[\d.]*|node|perl|ruby|pwsh|powershell|chmod)(?=\s)/gi;

/** Whether a command runs the file `target`: a shell or an interpreter given it, or it by its path, or made to run. */
export function runsFile(target: string): Costly {
  const named = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new Costly(
    new RegExp(
      `(?:^|[\\s;&|(])(?:(?:sh|bash|zsh|dash|ksh|ash|fish|source|\\.|&|python[\\d.]*|node|perl|ruby|pwsh|powershell)\\s+(?:-\\S+\\s+)*["']?(?:\\.[\\\\/])?${named}|\\.[\\\\/]${named}|chmod\\s+\\S+\\s+["']?${named})`,
      "i",
    ),
    // Each may read on through its options to the end.
    wholeFrom(RUNNERS),
  );
}

/** Why one pipeline makes computed text a command or a path, or undefined. */
function pipelineReason(stages: readonly string[], laterText: () => string): string | undefined {
  // A shell or interpreter reading its program from stdin must be fed a literal echo (HOOK2-4).
  for (let i = 1; i < stages.length; i++)
    if (readsProgram(stages[i] as string)) {
      const before = stages.slice(0, i);
      if (before.length !== 1 || !literalEcho(before[0] as string))
        return "a shell reading a program that is not a literal echo";
    }
  const first = stages.findIndex(tainted);
  if (first < 0) return undefined;
  const after = stages.slice(first + 1);
  if (after.some((s) => readsProgram(s) || readsPaths(s)))
    return "decoded text fed to a command that runs it or opens it";
  if (!after.every(isSink)) return "decoded text fed to a stage that is no data-only sink";
  // Written to a file the command then runs: a `>` target, or the file of
  // tee, Out-File, Set-Content or Add-Content (HOOK2's last pass, N1).
  for (const target of writtenFiles(stages.slice(first))) {
    if (runsFile(target).test(laterText()))
      return "decoded text written to a file the command runs";
  }
  return undefined;
}

/** PowerShell text computed at run time: decoded, parsed, split, joined, replaced, formatted, built from characters. */
const PS_COMPUTED =
  /frombase64string|getstring\s*\(|convertfrom-(?:json|csv|stringdata)|\s-join\b|^-join\b|\(-join\b|\s-split\b|\s-replace\b|\[char\[?\]?\]|::combine|::join\s*\(|::reverse|['"]\s*-f\s/i;
/**
 * PowerShell commands that only show or reshape data, never open a path
 * (HOOK2's last pass, N2): an allowlist. Select-Object passes only without a
 * calculated property (`@{...}`), Where-Object only with a literal script
 * block that calls nothing.
 */
const PS_SINKS = new Set([
  "format-table",
  "format-list",
  "format-wide",
  "format-custom",
  "ft",
  "fl",
  "fw",
  "fc",
  "out-string",
  "out-host",
  "oh",
  "out-null",
  "convertto-json",
  "measure-object",
  "measure",
  "select-object",
  "select",
  "sort-object",
  "sort",
  "where-object",
  "where",
  "?",
  "write-host",
  "write-output",
  "get-member",
  "gm",
]);
/** PowerShell's aliases that name a command beyond the sinks (`gc`, `cat`, `cp`, `ls`, ...). */
const PS_ALIASES = new Set([
  "gc",
  "cat",
  "type",
  "sc",
  "ac",
  "cp",
  "cpi",
  "copy",
  "mv",
  "mi",
  "move",
  "rm",
  "ri",
  "del",
  "erase",
  "rd",
  "rmdir",
  "ls",
  "dir",
  "gci",
  "gi",
  "sls",
  "ii",
  "ipcsv",
  "ni",
  "ren",
  "rni",
  "%",
  "foreach",
  "iex",
  "irm",
  "iwr",
  "saps",
  "start",
]);

/** A cmdlet, a .NET member or a substitution in a script block. */
const CALLS = costly(/[a-z]+-[a-z]+|::|\$\(/i, squares(/[a-z]+/gi));

/**
 * Whether a stage runs a PowerShell command that may take a path: a
 * Verb-Noun cmdlet or an alias of one, a call operator, or a .NET file call,
 * and no allowlisted sink.
 */
function psMayOpen(stage: string): boolean {
  spend(6 * stage.length);
  const body = stage.replace(/^\s*\$[\w:]+\s*=\s*/, "").trim();
  if (
    /\[(?:system\.)?io\.(?:file|directory|path)\]::(?!combine|getfilename|getextension)/i.test(body)
  )
    return true;
  if (/^[&.]\s/.test(body)) return true;
  const word = (body.split(/\s+/)[0] ?? "").replace(/^["'(]+/, "");
  const name = word.toLowerCase();
  if (PS_SINKS.has(name)) {
    if (/^select(?:-object)?$/.test(name)) return /@\{/.test(body);
    if (/^(?:where(?:-object)?|\?)$/.test(name))
      return CALLS.test(
        body
          .replace(/^\S+\s*/, "")
          .replace(/-(?:eq|ne|like|match|gt|lt|ge|le|notlike|notmatch|contains|in)\b/gi, ""),
      );
    return false;
  }
  return /^[a-z]+-[a-z]+$/i.test(name) || PS_ALIASES.has(name);
}

/**
 * Why PowerShell's computed text may reach a path (N2): once a decoder,
 * ConvertFrom-Json or other computed text stands in a stage or is assigned
 * to a variable, that stage (when it is a command with the text as its
 * argument) and every later stage and statement that may open a path is
 * refused, unless it is an allowlisted sink.
 */
function psComputedPath(text: string): string | undefined {
  const stages = pipelines(text).flat();
  const first = stages.findIndex((s) => PS_COMPUTED.test(s));
  if (first < 0) return undefined;
  for (let i = first; i < stages.length; i++)
    if (psMayOpen(stages[i] as string))
      return "PowerShell's computed text reaching a command that may open a path";
  return undefined;
}

/**
 * Why a command makes computed or decoded text a command, a command name or
 * a path (rule 3), or undefined. Each reason is a text a reader can check
 * against the command; the caller refuses the command while any path is
 * protected.
 */
export function unjudgeable(command: string, expansions: readonly Expansion[]): string | undefined {
  const texts = [command, ...expansions.map((e) => e.text)];
  for (const text of texts) {
    // The patterns below that are not `costly` each read the text once.
    spend(12 * text.length);
    // Decoded or transformed text in a substitution becomes a command or an argument.
    for (const body of substitutionBodies(text))
      if (pipelines(body).some((p) => p.some(tainted))) return "decoded text in a substitution";
    const all = pipelines(text);
    for (let p = 0; p < all.length; p++) {
      // Read only for a pipeline that writes decoded text to a file.
      const later = () => {
        spend(text.length);
        return all
          .slice(p + 1)
          .map((s) => s.join(" | "))
          .join("; ");
      };
      const reason = pipelineReason(all[p] as string[], later);
      if (reason !== undefined) return reason;
    }
    for (const m of text.matchAll(RUN_ARGUMENT)) {
      const verb = (m[1] as string).toLowerCase();
      const argument = m[2] as string;
      const powershell = verb === "iex" || verb === "invoke-expression";
      // `source` and `.` of a file are a script run by name; only computed text counts.
      if (powershell && /\(/.test(INNER_SUBSTITUTION.replace(argument, "")))
        return `${verb} of a computed argument`;
      if (/\uE000/.test(argument) && (verb === "eval" || powershell))
        return `${verb} of a computed argument`;
      if (/\$\(|\x60|<\(/.test(argument) && !substitutionBodies(argument).every(literalEmitter))
        return `${verb} of a computed argument`;
    }
    const ps = psComputedPath(text);
    if (ps !== undefined) return ps;
    if (COMPUTED_SCRIPT.test(text)) return "a shell script that is wholly computed";
    for (const m of PROCESS_SCRIPT.matchAll(text))
      if (!literalEmitter(m[1] as string)) return "a shell reading a process substitution";
    for (const m of HERE_STRING.matchAll(text))
      if (/\$\(|\x60|\uE000/.test(m[1] as string)) return "a here-string of computed text";
    if (
      ONE_LINER.test(text) &&
      OPENS_OR_RUNS.test(text) &&
      (COMPUTES.test(text) || PROGRAM_DECODERS.test(text))
    )
      return "a one-liner opening a file or running a command on computed text";
    if (
      !ONE_LINER.test(text) &&
      (/\[scriptblock\]::create/i.test(text) ||
        (PROGRAM_DECODERS.test(text) &&
          /\b(?:iex|invoke-expression|gc|get-content|cat|type|copy-item|\[io\.file\])\b|&\s*\(/i.test(
            text,
          )))
    )
      return "a decoded or built string run or opened by PowerShell";
  }
  for (const m of ENCODED.matchAll(command)) {
    if (!encodedFlag((m[1] as string).toLowerCase())) continue;
    const payload = m[2] as string;
    if (payload === "" || !decodesToText(payload)) return "an encoded command that does not decode";
  }
  return undefined;
}

/**
 * The command with each substitution's output, which the shell computes,
 * as UNKNOWN (`$(...)`, backticks, `<(...)`, `>(...)`), for the path words
 * alone: `cat $(echo ~/.engram-ke)ys/x` reads as a word whose segment ends
 * in `ys`, judged floating (card HOOK2's fix pass, card E8.20's probe).
 */
export function opaqueSubstitutions(command: string): string {
  spend(4 * command.length);
  // Whether a backtick is closed is looked up from each: the last one answers for all.
  const lastTick = command.lastIndexOf("`");
  let out = "";
  for (let i = 0; i < command.length; i++) {
    const two = command.slice(i, i + 2);
    if ((two === "$(" || two === "<(" || two === ">(") && command[i + 2] !== "(") {
      let depth = 1;
      let j = i + 2;
      for (; j < command.length && depth > 0; j++) {
        if (command[j] === "(") depth++;
        else if (command[j] === ")") depth--;
      }
      out += UNKNOWN;
      i = j - 1;
    } else if (command[i] === "`" && lastTick > i) {
      out += UNKNOWN;
      i = command.indexOf("`", i + 1);
    } else out += command[i];
  }
  return out;
}

/** Walkers that only list names and sizes, judged as a listing when the command is nothing else. */
const LISTERS = new Set(["du", "tree", "ls", "dir", "gci", "get-childitem", "find"]);
/** find's actions that read, write or run something beyond a listing. */
const FIND_ACTIONS = /^-(?:exec|execdir|ok|okdir|delete|fprint0?|fprintf|fls)$/i;

/**
 * Whether a command is a bare listing (card HOOK2's decision): one `du`,
 * `tree`, `ls`, `dir`, `Get-ChildItem` or `find` without an action, with no
 * pipe, list, redirection or substitution, so nothing reads a file's content.
 * A listing over a folder holding a protected path shows names and sizes
 * only, and is not refused for the walk alone.
 */
export function listOnly(command: string): boolean {
  if (/[|;&<>\n\r\x60]|\$\(/.test(command)) return false;
  const words = command.trim().split(/\s+/);
  const name = (words[0]?.split(/[\\/]/).pop() ?? "").toLowerCase().replace(/\.exe$/, "");
  if (!LISTERS.has(name)) return false;
  return !(name === "find" && words.some((w) => FIND_ACTIONS.test(w.replace(/^["']|["']$/g, ""))));
}

/** Commands that make a link: `ln`, `mklink`, `New-Item -ItemType SymbolicLink|Junction|HardLink`. */
const LINK_MAKER = costly(
  /(?:^|[\s;&|("'])(?:ln|mklink|cp\s+(?:-\w*s\w*\s+)+)(?:\.exe)?\s|new-item\b[^;&|\n]*-itemtype\s+['"]?(?:symboliclink|junction|hardlink)|\bni\b[^;&|\n]*-itemtype\s+['"]?(?:symboliclink|junction|hardlink)/i,
  readings({ run: SEGMENT, head: /new-item|ni/gi, spaces: true }),
  squares(/-\w+/g),
);

/** Whether a command makes a link (HOOK2-5): each of its words is then judged as a folder walked. */
export const makesLink = (command: string) => LINK_MAKER.test(command);

/**
 * The `{}` of an xargs or `find -exec` template inside a longer word
 * (`~/{}/x`), as ANY_SEGMENT: it stands for any name the input gives, a dot
 * first included. A bare `{}` (`-exec wc -l {} +`) names what the walk
 * found, which the walk rules judge.
 */
export function templated(command: string): string {
  if (!/\bxargs\b|-exec(?:dir)?\b/.test(command)) return command;
  return command.replace(/(?<=[^\s'"I])\{\}|\{\}(?=[^\s'";+\\])/g, ANY_SEGMENT);
}

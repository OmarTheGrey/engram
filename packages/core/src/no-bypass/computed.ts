// No-bypass through text a shell computes before it runs (card HOOK2, an
// amendment of ADR 0014): variables, command substitutions, decoders and
// interpreter one-liners. A review of card E8.20 found `cat $HOME/.engram-keys/x`,
// `gc $env:USERPROFILE\.engram-keys\x` and `cat $(echo ...)` reaching a
// protected key folder past the shell check. Three rules, each erring
// towards blocking:
//
// 1. Variables are read as the shell would read them where the check knows
//    the value: the home folder under every spelling (`$HOME`, `${HOME}`,
//    `$env:USERPROFILE`, `%USERPROFILE%`, `%HOMEDRIVE%%HOMEPATH%`), the
//    folders derived from it (`APPDATA`, `LOCALAPPDATA`, the XDG folders,
//    `CODEX_HOME`, `CLAUDE_CONFIG_DIR`), `PWD` and `CD`, any value the caller
//    names (`BypassCheck.vars`), and a value assigned in the command itself
//    (`X=~; cat $X/...`, `$p = "$env:USERPROFILE"`). Any other variable is
//    unknown: it stands for any folder, so a word it starts is judged on the
//    literal tail after it (`$SOMEDIR/.engram-keys/x`).
// 2. Where the command assembles text at run time (a substitution, an
//    unknown variable, an interpreter one-liner, a path-joining call, `eval`,
//    `xargs`), every word is also judged floating: a word, or a run of its
//    segments, that names a protected path from the folder it sits in (the
//    home folder, the project) to its end is a hit wherever it stands, so
//    `printf '%s/.engram-keys/x' ~` and `open(home + '/.engram-keys/x')` are
//    caught on the literal.
// 3. Text that cannot be judged is refused while anything is protected: a
//    decoder whose output is used (`$(... | base64 -d)`, `| base64 -d | sh`),
//    a programmatic decoder (`FromBase64String`, `b64decode`, `atob`), a
//    reversed or rotated string fed to a substitution, `eval` or `iex` of a
//    computed argument, a shell's script that is wholly a variable or a
//    substitution, a shell reading a process substitution, and an encoded
//    PowerShell command that does not decode to text.
//
// Out of reach, and not claimed: a path a program builds at run time from
// pieces none of which names the protected path (`chr(47)+...`, a path read
// from a file: `cat $(cat list.txt)`), a whole path held in a variable the
// check does not know (`cat $SOMEDIR`), a script or program run by name, and
// an alias or function defined outside the command.
import { join } from "node:path";

/** Stands for an unknown variable's value in an expanded command. */
export const UNKNOWN = "\uE000";
/** The first of the characters that stand for a known value until a word is resolved. */
const TOKEN_BASE = 0xe100;
/** How many variants of one command are expanded at most. */
const MAX_VARIANTS = 8;
/** How deep a value that names another variable is followed. */
const MAX_DEPTH = 4;

export interface Expansion {
  /** The command with every variable replaced: a known one by a token, an unknown one by UNKNOWN. */
  text: string;
  /** A word with each token replaced by the value it stands for. */
  restore: (word: string) => string;
  /** Whether a variable the check does not know stood in the command. */
  unknown: boolean;
}

/** The folders a variable names by default, from the home folder and the cwd (upper-case names). */
export function knownVariables(
  home: string,
  cwd: string,
  extra: Readonly<Record<string, string>> = {},
): Map<string, string> {
  const drive = /^([A-Za-z]:)(.*)$/.exec(home);
  const known: Record<string, string> = {
    HOME: home,
    USERPROFILE: home,
    HOMEDRIVE: drive ? (drive[1] as string) : "",
    HOMEPATH: drive ? (drive[2] as string) || "\\" : home,
    APPDATA: join(home, "AppData", "Roaming"),
    LOCALAPPDATA: join(home, "AppData", "Local"),
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    XDG_CACHE_HOME: join(home, ".cache"),
    CODEX_HOME: join(home, ".codex"),
    CLAUDE_CONFIG_DIR: join(home, ".claude"),
    PWD: cwd,
    CD: cwd,
  };
  for (const [name, value] of Object.entries(extra)) known[name.toUpperCase()] = value;
  return new Map(Object.entries(known));
}

/** PowerShell's automatic variables that are never a path. */
const NOT_PATHS = new Set(["TRUE", "FALSE", "NULL"]);

/**
 * A variable reference: PowerShell's `${env:X}` and `$env:X`, a braced
 * `${X}` or `${X:-...}` (not `${#X}`), a plain `$X`, a positional `$1`, `$@`
 * or `$*`, and cmd's `%X%` (two letters at least, so `%s%s` and `%Y%m` in a
 * format string are not read as variables).
 */
const VARIABLE =
  /\$\{env:([A-Za-z_]\w*)\}|\$env:([A-Za-z_]\w*)|\$\{([A-Za-z_]\w*)(?:[:\-=+?%#/^,@][^}]*)?\}|\$([A-Za-z_]\w*)|\$([0-9@*])|%([A-Za-z_]\w+)%/gi;

/** `NAME=value` (posix, after export, local or declare), `$name = value` (PowerShell) and cmd's `set NAME=value`. */
const ASSIGNMENTS = [
  /(?:^|[\s;&|(])(?:export\s+|local\s+|readonly\s+|declare\s+(?:-\w+\s+)*)?([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s;&|)]*)/g,
  /\$(?:env:)?([A-Za-z_]\w*)\s*=\s*("[^"]*"|'[^']*'|[^\s;&|)]*)/gi,
  /\bset\s+"?([A-Za-z_]\w*)=([^"&|\n]*)"?/gi,
];

const unquoteValue = (value: string) => value.replace(/^(["'])(.*)\1$/s, "$2");

/** Every value each variable is assigned in `command`, by upper-case name. */
function assignedValues(command: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const re of ASSIGNMENTS)
    for (const m of command.matchAll(re)) {
      const name = (m[1] as string).toUpperCase();
      const value = unquoteValue(m[2] as string);
      const values = out.get(name) ?? [];
      if (!values.includes(value)) values.push(value);
      out.set(name, values);
    }
  return out;
}

/**
 * The command as the shell may read it once its variables are expanded: one
 * variant per choice of value where a variable has more than one (its
 * default and the values the command assigns it), at most MAX_VARIANTS, and
 * none when the command names no variable.
 */
export function expandCommand(
  command: string,
  options: { home: string; cwd: string; vars?: Readonly<Record<string, string>> },
): Expansion[] {
  VARIABLE.lastIndex = 0;
  if (!VARIABLE.test(command)) return [];
  const defaults = knownVariables(options.home, options.cwd, options.vars);
  const assigned = assignedValues(command);
  const choices = new Map<string, string[]>();
  for (const name of new Set([...defaults.keys(), ...assigned.keys()]))
    choices.set(name, [
      ...(defaults.has(name) ? [defaults.get(name) as string] : []),
      ...(assigned.get(name) ?? []),
    ]);
  const variants = Math.min(
    MAX_VARIANTS,
    Math.max(1, ...[...choices.values()].map((v) => v.length)),
  );
  const out: Expansion[] = [];
  for (let k = 0; k < variants; k++) {
    const values: string[] = [];
    let unknown = false;
    const expand = (text: string, depth: number): string =>
      text.replace(VARIABLE, (whole, ...groups: (string | undefined)[]) => {
        const name = (groups.slice(0, 6).find((g) => g !== undefined) ?? "").toUpperCase();
        if (groups[4] !== undefined) {
          unknown = true;
          return UNKNOWN;
        }
        if (NOT_PATHS.has(name)) return whole;
        const options = choices.get(name);
        if (options === undefined || options.length === 0) {
          unknown = true;
          return UNKNOWN;
        }
        const value = options[Math.min(k, options.length - 1)] as string;
        // A value naming another variable (`X=$HOME`) is followed, a few levels deep.
        const inner = depth < MAX_DEPTH ? expand(value, depth + 1) : value;
        values.push(inner);
        return String.fromCharCode(TOKEN_BASE + values.length - 1);
      });
    const text = expand(command, 0);
    const restore = (word: string) => {
      let w = word;
      // A value may itself hold a token of a value expanded inside it.
      for (let round = 0; round <= MAX_DEPTH && /[\uE100-\uE1FF]/.test(w); round++)
        w = w.replace(/[\uE100-\uE1FF]/g, (c) => values[c.charCodeAt(0) - TOKEN_BASE] ?? c);
      return w;
    };
    if (!out.some((e) => e.text === text)) out.push({ text, restore, unknown });
  }
  return out;
}

/** The bodies of the command substitutions in `command`: `$(...)` balanced, backticks, `<(...)` and `>(...)`. */
export function substitutionBodies(command: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < command.length; i++) {
    const two = command.slice(i, i + 2);
    if ((two === "$(" || two === "<(" || two === ">(") && command[i + 2] !== "(") {
      let depth = 1;
      let j = i + 2;
      for (; j < command.length && depth > 0; j++) {
        if (command[j] === "(") depth++;
        else if (command[j] === ")") depth--;
      }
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

/** An interpreter given its program on the command line (`python -c`, `node -e`, `perl -e`, ...). */
const ONE_LINER =
  /(?:^|[\s;&|(\x60"'])(?:python[\d.]*|py|pypy[\d.]*|node|nodejs|deno|bun|perl|ruby|php|lua|osascript|rscript)(?:\.exe)?\s+(?:[^;&|\n]*\s)?(?:-c|-e|-E|-p|-r|-x|--eval|--print|eval)(?:\s|$)/i;
/** Calls that join or look up a path at run time, in a shell or an interpreter one-liner. */
const ASSEMBLY =
  /join-path|::combine|getfolderpath|expandenvironmentvariables|expanduser|expandvars|os\.path|path\.join|homedir|path\.home|getenv|environ|process\.env|\bxargs\b|foreach-object|\|\s*%|\beval\b|\biex\b|invoke-expression|\bsource\b/i;

/**
 * Whether a command assembles text at run time, so that its words are also
 * judged floating (rule 2): a substitution, an unknown variable, an
 * interpreter one-liner, a path-joining call, `eval`, `iex`, `source`,
 * `xargs` or `ForEach-Object`.
 */
export function assemblesText(command: string, expansions: readonly Expansion[]): boolean {
  return (
    /\$\(|\x60|<\(|>\(/.test(command) ||
    expansions.some((e) => e.unknown) ||
    ONE_LINER.test(command) ||
    ASSEMBLY.test(command)
  );
}

/** Decoders whose output is a command or a path only when something uses it. */
const CLI_DECODERS = [
  /(?:^|[\s|;&(\x60])base(?:64|32|nc)(?:\.exe)?(?:\s[^|;&\n]*?)?\s(?:-[A-Za-z]*[dD][A-Za-z]*|--decode)\b/i,
  /(?:^|[\s|;&(\x60])xxd(?:\s[^|;&\n]*?)?\s-[a-z]*r/i,
  /(?:^|[\s|;&(\x60])openssl\s[^|;&\n]*?\b(?:base64|enc|aes-\S+)\b(?:[^|;&\n]*?)?\s-d\b/i,
  /(?:^|[\s|;&(\x60])certutil(?:\.exe)?(?:\s[^|;&\n]*?)?\s[-/]decode(?:hex)?\b/i,
  /(?:^|[\s|;&(\x60])uudecode\b/i,
];
/** Decoders and string builders inside a program, judged as unjudgeable wherever they stand. */
const PROGRAM_DECODERS =
  /frombase64string|b64decode|b32decode|b85decode|a85decode|unhexlify|bytes\.fromhex|\.fromhex\(|\batob\s*\(|buffer\.from\s*\([^)]*,\s*['"](?:base64|base64url|hex)['"]|codecs\.decode|\[scriptblock\]::create|string\.fromcharcode|\[char\]\s*\d|\bchr\s*\(\s*\d/i;
/** Transforms that hide a path only when fed to a substitution or a command: reversal, rot13, escapes. */
const WEAK_TRANSFORMS = [
  /(?:^|[\s|;&(\x60])rev(?:\s|$)/,
  /(?:^|[\s|;&(\x60])tr\s+['"]?(?:[A-Za-z]-[A-Za-z])+['"]?\s+['"]?(?:[A-Za-z]-[A-Za-z])+/,
  /(?:^|[\s|;&(\x60])printf\s[^|;&\n]*\\(?:x[0-9A-Fa-f]|[0-7]{3}|u[0-9A-Fa-f])/,
  /(?:^|[\s|;&(\x60])echo\s+-[a-zA-Z]*e[a-zA-Z]*\s[^|;&\n]*\\(?:x[0-9A-Fa-f]|[0-7]{3})/,
];
/** A command that runs text it is given: eval, a shell, an interpreter, xargs, iex, ForEach-Object. */
const EXECUTOR =
  /(?:^|[\s;&(])(?:eval|iex|invoke-expression|source)(?:\s|$)|\|\s*(?:sudo\s+)?(?:eval|iex|invoke-expression|sh|bash|zsh|dash|ksh|ash|fish|pwsh|powershell|cmd|xargs|python[\d.]*|node|perl|ruby|php|%|foreach-object)(?:\.exe)?\b/i;
/** The argument `eval`, `iex` or `Invoke-Expression` is given, up to the end of its segment. */
const EVAL_ARGUMENT = /(?:^|[\s;&|(])(eval|iex|invoke-expression)\s+([^;&|\n]*)/gi;
/** A shell's script argument or a PowerShell command that is wholly a variable or a substitution. */
const COMPUTED_SCRIPT =
  /(?:^|[\s;&|(])(?:sh|bash|zsh|dash|ksh|ash|fish)(?:\.exe)?\s+(?:-[A-Za-z]+\s+)*-[A-Za-z]*c\s+["']?(?:\$\(|\x60|\uE000)|(?:^|[\s;&|(])(?:pwsh|powershell)(?:\.exe)?\s+(?:-\S+\s+)*?-(?:c|command)\s+["']?(?:\$\(|\(|\uE000|\$[A-Za-z_])/i;
/** A shell or `source` reading a process substitution: `bash <(curl ...)`, `source <(...)`. */
const PROCESS_SCRIPT = /(?:^|[\s;&|(])(?:sh|bash|zsh|dash|ksh|ash|fish|source|\.)\s+<\(/i;
/** A PowerShell encoded command and its payload. */
const ENCODED =
  /(?:^|[\s;&|(\x60"'])(?:pwsh|powershell)(?:\.exe)?\s(?:[^|;&\n]*?\s)?-(e|ec|en[a-z]*)\s+["']?([^\s"';&|]*)/gi;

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
  return text.length > 0 && /^[\t\n\r\x20-\x7e\u00a0-\u02ff\u2000-\u206f]*$/.test(text);
}

/** The text of each PowerShell encoded command in `command` that decodes to readable text. */
export function decodedCommands(command: string): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(ENCODED)) {
    if (!encodedFlag((m[1] as string).toLowerCase())) continue;
    const payload = m[2] as string;
    if (decodesToText(payload)) out.push(Buffer.from(payload, "base64").toString("utf16le"));
  }
  return out;
}

/**
 * Why a command cannot be judged (rule 3), or undefined. Each reason is a
 * text a reader can check against the command; the caller refuses the
 * command while any path is protected.
 */
export function unjudgeable(command: string, expansions: readonly Expansion[]): string | undefined {
  const texts = [command, ...expansions.map((e) => e.text)];
  if (PROGRAM_DECODERS.test(command)) return "a decoder or string builder inside a program";
  const bodies = texts.flatMap(substitutionBodies);
  for (const decoder of CLI_DECODERS) {
    const m = decoder.exec(command);
    if (m === null) continue;
    const after = command.slice((m.index ?? 0) + m[0].length);
    if (
      bodies.some((b) => decoder.test(b)) ||
      /\|/.test(after) ||
      EXECUTOR.test(command) ||
      /\$\(|\x60|<\(/.test(command)
    )
      return "a decoder whose output is used";
  }
  for (const transform of WEAK_TRANSFORMS) {
    if (bodies.some((b) => transform.test(b))) return "a transformed string in a substitution";
    const m = transform.exec(command);
    if (m !== null && EXECUTOR.test(command.slice(m.index ?? 0)))
      return "a transformed string fed to a command";
  }
  for (const text of texts) {
    for (const m of text.matchAll(EVAL_ARGUMENT)) {
      const argument = m[2] as string;
      const powershell = /^(?:iex|invoke-expression)$/i.test(m[1] as string);
      if (/\$\(|\x60|<\(|\uE000/.test(argument) || (powershell && /\(/.test(argument)))
        return `${(m[1] as string).toLowerCase()} of a computed argument`;
    }
    if (COMPUTED_SCRIPT.test(text)) return "a shell script that is wholly computed";
    if (PROCESS_SCRIPT.test(text)) return "a shell reading a process substitution";
  }
  for (const m of command.matchAll(ENCODED)) {
    if (!encodedFlag((m[1] as string).toLowerCase())) continue;
    const payload = m[2] as string;
    if (payload === "" || !decodesToText(payload)) return "an encoded command that does not decode";
  }
  return undefined;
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

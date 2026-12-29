// What a shell makes of a variable's value before it is used (card GV70, an
// amendment of ADR 0014): `${P/x/m}`, `${P#x}`, `${P%x}`, `${P:2:3}`, `${P,}`,
// `${P@L}`, zsh's `${P:h}`, cmd's `%P:x=m%` and `%P:~2,3%`. The check knew
// the value and read it whole, so a guarded name one letter away passed. Each
// is worked out as the shell does it. What cannot be (a pattern the check
// does not read, one that is itself computed) is the value and an unknown.
//
// And spellings that say the same as one the check reads already, put into
// that one (`respelled`): `~+`, `~-` and `~1`, `/proc/$$/`, zsh's flags, cmd's
// `!X!`, PowerShell's `.Replace('x','m')` and `.Substring(2)`.
import { spend } from "./cost.ts";
import { type Glob, parseGlob } from "./glob.ts";

/** A path as the shells that have these operators write it, whatever the system does. */
export const slashed = (value: string) => value.replaceAll("\\", "/");

/** What a class of characters stands for in a set (`[[:digit:]]`); any other is not read. */
const CLASSES: Readonly<Record<string, string>> = {
  alpha: "a-zA-Z",
  digit: "0-9",
  alnum: "a-zA-Z0-9",
  lower: "a-z",
  upper: "A-Z",
  xdigit: "0-9a-fA-F",
  space: " \t",
  blank: " \t",
};

/** Quotes taken off a pattern or a replacement, an escaped letter kept: `[x]` in a pattern, which is only ever x. */
function plain(text: string, pattern: boolean): string {
  return text
    .replace(/\\(.)/gs, (_, c: string) => (pattern && /[*?[\]\\]/.test(c) ? `[${c}]` : c))
    .replace(/["']/g, "");
}

/** Where the first `/` of a substitution's pattern ends it, one escaped or quoted being its own; its length when none does. */
function patternEnd(text: string): number {
  let quote = "";
  // One that is the pattern's first letter is of it: `${P///}` takes each `/` out.
  for (let i = text.startsWith("/") ? 1 : 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "\\") i++;
    else if (quote !== "") {
      if (c === quote) quote = "";
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "/") return i;
  }
  return text.length;
}

/** A pattern as what it matches of a text: from a place on, to the longest or the shortest end. */
interface Matcher {
  /** The end of the match that begins at `from`; undefined when there is none. */
  end(text: string, from: number, longest: boolean): number | undefined;
  /** Whether it matches the whole of `text`. */
  whole(text: string): boolean;
}

/** `pattern` read; undefined for one the check does not read. */
function matcher(written: string): Matcher | undefined {
  if (/[?*+@!]\(/.test(written)) return undefined;
  const pattern = written.replace(
    /\[:(\w{1,9}):\]/g,
    (whole, name: string) => CLASSES[name] ?? whole,
  );
  if (pattern.includes("[:")) return undefined;
  if (!/[*?[]/.test(pattern))
    return {
      end: (text, from) => (text.startsWith(pattern, from) ? from + pattern.length : undefined),
      whole: (text) => text === pattern,
    };
  const glob: Glob | undefined = parseGlob(pattern, { fold: false, negates: /^[!^]/ })?.glob;
  if (glob === undefined) return undefined;
  return {
    end: (text, from, longest) => {
      const ends = Array.from({ length: text.length - from + 1 }, (_, i) => from + i);
      // Each end is a text of its own.
      spend(ends.length * (ends.length + 4));
      return (longest ? ends.reverse() : ends).find((to) => glob.test(text.slice(from, to)));
    },
    whole: (text) => glob.test(text),
  };
}

/** `value` with what `m` matches of it replaced by `by`, once or everywhere. */
function substituted(value: string, m: Matcher, by: string, every: boolean): string {
  let out = "";
  let from = 0;
  while (from < value.length) {
    spend(4);
    const end = m.end(value, from, true);
    if (end === undefined || end === from) out += value[from++];
    else {
      out += by;
      spend(by.length);
      from = end;
      if (!every) break;
    }
  }
  return out + value.slice(from);
}

/** A part of `value`, counted as the shells count: from the end when negative. */
function part(value: string, from: string, length: string | undefined): string {
  const n = Number(from);
  const start = n < 0 ? Math.max(0, value.length + n) : n;
  if (length === undefined) return value.slice(start);
  const l = Number(length);
  return l < 0 ? value.slice(start, value.length + l) : value.slice(start, start + l);
}

/** `:2:1+2` with each place worked out, where it is a sum of numbers. */
const places = (operator: string) =>
  operator
    .replace(/\s+/g, "")
    .split(":")
    .map((place) => {
      const sum = place.replace(/[$()]/g, "");
      if (!/^-?\d{1,9}(?:[+-]\d{1,9}){0,9}$/.test(sum)) return place;
      return String((sum.match(/-?\d+/g) ?? []).reduce((total, n) => total + Number(n), 0));
    })
    .join(":");

/** zsh's modifiers of a path: its folder, its last name, it without its suffix, in lower or upper case. */
const ZSH: Readonly<Record<string, (value: string) => string>> = {
  h: (v) => v.replace(/[\\/][^\\/]*$/, ""),
  t: (v) => v.split(/[\\/]/).at(-1) as string,
  r: (v) => v.replace(/\.[^.\\/]*$/, ""),
  l: (v) => v.toLowerCase(),
  u: (v) => v.toUpperCase(),
};

/**
 * What `${NAME<operator>}` may be, of a variable that holds `value`, the
 * likeliest last; `unknown` stands for what cannot be told. `:-`, `:=` and `:+` are not here: they give
 * a word in the value's place.
 */
export function operated(value: string, operator: string, unknown: string): string[] {
  spend(4 * (value.length + operator.length));
  if (value === unknown) return [unknown];
  const cut = /^:(-?\d+)(?::(-?\d+))?$/.exec(places(operator));
  if (cut !== null) return [part(value, cut[1] as string, cut[2])];
  const zsh = /^:([htrlu])$/.exec(operator)?.[1];
  // bash reads `:h` as a place in the value: all of it.
  if (zsh !== undefined) return [value, (ZSH[zsh] as (v: string) => string)(value)];
  const first = operator[0] as string;
  if (first === ":") return /^:\?/.test(operator) ? [value] : [value, unknown];
  if (first === "@") {
    if (operator === "@L") return [value.toLowerCase()];
    if (operator === "@U" || operator === "@u")
      return [
        operator === "@U" ? value.toUpperCase() : value.slice(0, 1).toUpperCase() + value.slice(1),
      ];
    return [value];
  }
  const twice = operator[1] === first;
  const rest = operator.slice(twice ? 2 : 1);
  // A pattern that is computed may take anything out.
  const read = (text: string) => (text.includes(unknown) ? undefined : matcher(plain(text, true)));
  if (first === "^" || first === ",") {
    const m = rest === "" ? undefined : read(rest);
    if (rest !== "" && m === undefined) return [value, unknown];
    const turn = (c: string) =>
      m !== undefined && !m.whole(c) ? c : first === "^" ? c.toUpperCase() : c.toLowerCase();
    return [twice ? [...value].map(turn).join("") : turn(value.slice(0, 1)) + value.slice(1)];
  }
  if (first === "#" || first === "%") {
    const m = read(rest);
    if (m === undefined) return [value, unknown];
    if (first === "#") return [value.slice(m.end(value, 0, twice) ?? 0)];
    // The shortest end is the last place one begins.
    const starts = Array.from({ length: value.length + 1 }, (_, i) => i);
    spend(starts.length * (value.length + 4));
    const at = (twice ? starts : starts.reverse()).find((i) => m.whole(value.slice(i)));
    return [value.slice(0, at)];
  }
  if (first !== "/") return [value, unknown];
  const anchor = !twice && /^[#%]/.test(rest) ? (rest[0] as string) : "";
  const body = rest.slice(anchor.length);
  const end = patternEnd(body);
  const m = read(body.slice(0, end));
  if (m === undefined) return [value, unknown];
  const by = plain(body.slice(end + 1), false);
  if (anchor === "#") {
    const to = m.end(value, 0, true);
    return [to === undefined ? value : by + value.slice(to)];
  }
  if (anchor === "%") {
    const starts = Array.from({ length: value.length + 1 }, (_, i) => i);
    spend(starts.length * (value.length + 4));
    const at = starts.find((i) => m.whole(value.slice(i)));
    return [at === undefined ? value : value.slice(0, at) + by];
  }
  return [substituted(value, m, by, twice)];
}

/** What cmd makes of `%NAME:<operator>%`: a part (`~2,3`), or every `x` as `m` (`x=m`, `*x=m` from the start), of either case. */
export function operatedByCmd(value: string, operator: string, unknown: string): string[] {
  spend(4 * (value.length + operator.length));
  if (value === unknown) return [unknown];
  const cut = /^:~(-?\d+)(?:,(-?\d+))?$/.exec(operator);
  if (cut !== null) return [part(value, cut[1] as string, cut[2])];
  const at = operator.indexOf("=");
  if (at < 2) return [value];
  const what = operator.slice(1, at).toLowerCase();
  const by = operator.slice(at + 1);
  const lower = value.toLowerCase();
  if (what.startsWith("*")) {
    const found = lower.indexOf(what.slice(1));
    return [found < 0 ? value : by + value.slice(found + what.length - 1)];
  }
  let out = "";
  let from = 0;
  for (let i = lower.indexOf(what); i >= 0; i = lower.indexOf(what, from)) {
    out += value.slice(from, i) + by;
    spend(4 + by.length);
    from = i + what.length;
  }
  return [out + value.slice(from)];
}

/** `~+`, `~-`, `~1`, `~+1` and `~-1` where a word begins: folders the command is or was in. */
const FOLDERS = /(^|[\s=:"'`;&|(<>,{])~(?:([+-])(?=[\\/\s"'`;&|)]|$)|[+-]?\d+(?=\/))/g;
/** `x.Replace('a','b')` and `x.Substring(2,3)` of a variable or of a text. */
const METHOD =
  /(?:\$(?:env:)?([A-Za-z_]\w*)(?:\.path)?|(?:"\$|\$\{)([A-Za-z_]\w*)["}]|'([^'\s]*)'|"([^"\s$]*)")\.(?:replace\(\s{0,9}(?:'([^'\s]*)'|"([^"\s$]*)")\s{0,9},\s{0,9}(?:'([^'\s]*)'|"([^"\s$]*)")\s{0,9}\)|substring\(\s{0,9}(\d+)\s{0,9}(?:,\s{0,9}(\d+)\s{0,9})?\))/gi;

/** A program of a language other than PowerShell given on the command line. */
const ONE_LINE =
  /\b(?:node|bun|deno|tsx|python[\d.]*|py|perl|ruby|php)(?:\.exe)?\s[^\n;|]{0,200}\s?-[a-z]*[cepr]\s/i;

/**
 * `command` with those spellings put as ones the check reads; the same text
 * when it has none. A reading of its own, beside the command as written.
 */
export function respelled(command: string, shell: "posix" | "powershell" | "cmd"): string {
  spend(8 * command.length);
  let out = command;
  // `${P/x/${M}}`: the inner braces taken off, so the outer ones are read to their end; and
  // inner ones with an operator of their own are anything.
  if (/\$\{[^{}]*\$\{/.test(out))
    out = out
      .replace(/\$\{([A-Za-z_]\w*)\}(?!\w)/g, "$$$1")
      .replace(/(\$\{[^{}]{1,300})\$\{[^{}]{0,300}\}/g, "$1\uE000");
  if (shell === "posix") {
    if (out.includes("~"))
      out = out.replace(FOLDERS, (_, before: string, sign: string | undefined) =>
        sign === "+" ? `${before}$PWD` : `${before}$OLDPWD`,
      );
    if (out.includes("/proc/"))
      out = out.replace(/\/proc\/\$(?:\$|\{\$\}|BASHPID)\//g, "/proc/self/");
    // zsh: `${(L)P}`, `${=P}`, `${~P}`.
    if (/\$\{[(=~^]/.test(out))
      out = out
        .replace(/\$\{\(L\)([A-Za-z_]\w*)\}/g, (_, name: string) => ["$", `{${name},,}`].join(""))
        .replace(/\$\{(?:\([A-Za-z@#~]{1,8}\)|[=~^]{1,3})(?=[A-Za-z_])/g, () => "${");
  }
  // `cmd /v:on` and `setlocal enabledelayedexpansion` read `!X!` as `%X%`.
  if (/\/v|delayedexpansion/i.test(out))
    out = out.replace(/!([A-Za-z_]\w*)(:[^!\s]*)?!/g, "%$1$2%");
  // Another language's one-line program has methods of these names too.
  if (/\.(?:replace|substring)\(/i.test(out) && !ONE_LINE.test(out))
    out = out
      .replace(METHOD, (whole: string, ...g: (string | undefined)[]) => {
        const [bare, quoted, single, double, a, b, c, d, from, length] = g;
        const name = bare ?? quoted;
        const operator =
          from === undefined
            ? `//${slashed(a ?? b ?? "").replace(/[/*?[\]]/g, "\\$&")}/${slashed(c ?? d ?? "")}`
            : `:${from}${length === undefined ? "" : `:${length}`}`;
        if (/[{}]/.test(operator)) return whole;
        if (name !== undefined) return ["$", `{${name}${operator}}`].join("");
        return `'${operated(single ?? double ?? "", operator, "\uE000")[0]}'`;
      })
      .replace(/(\$\{[^{}\n]{1,300}\})\s{0,9}\+\s{0,9}(?=['"])/g, "$1");
  // A file's or a folder's own stream, whose `$` would cut the word in two (names.ts reads it in a path).
  if (/:[\\`]?\$/.test(out))
    out = out.replace(
      /:(?:[\\`]?\$?\w{1,32})?:[\\`]?\$(?:DATA|INDEX_ALLOCATION|BITMAP|ATTRIBUTE_LIST)(?!\w)/gi,
      "",
    );
  return out;
}

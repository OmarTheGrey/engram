// The frontmatter Engram writes, read without the YAML library (card GV59d3).
// The library takes most of the time of reading a store of ten thousand files.
// What Engram's own serialisers write is a small, plain part of YAML: block
// maps and lists, one scalar a line. `plainFrontmatter` reads exactly that
// part and answers undefined at the first thing it is not sure of, and the
// caller then asks the library, which decides everything else: comments,
// anchors, tags, folded and quoted forms, tabs, blank lines, repeated keys.
// So it never decides what a file means, only that a file means nothing
// unusual. test/frontmatter.test.ts holds it to the library over generated and
// damaged text: undefined, or the same value.
import { parse as parseYaml } from "yaml";

/** A map key: no key YAML would read as null or a boolean, and none that names a prototype. */
const KEY = /^[A-Za-z_][A-Za-z0-9_-]{0,127}$/;
const NOT_KEYS = /^(?:null|true|false|__proto__)$/i;
/** `<indent><key>:` with an optional value after one space. */
const ENTRY = /^( *)([A-Za-z_][A-Za-z0-9_-]*):(?: (\S.*))?$/;
/** A double-quoted scalar whose escapes JSON and YAML read alike; a surrogate escape is left to the library. */
const QUOTED = /^"(?:[^"\\\p{Cc}]|\\["\\/bfnrt]|\\u(?![dD][89a-fA-F])[0-9a-fA-F]{4})*"$/u;
/** A plain scalar: it starts with a letter or a digit, and holds no control or odd space. */
const PLAIN = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{P}\p{S} ]*[\p{L}\p{N}\p{P}\p{S}])?$/u;
/** What YAML's core schema reads as a number, and the ones whose value is plainly JavaScript's. */
const NUMBER =
  /^(?:0o[0-7]+|0x[0-9a-fA-F]+|[-+]?[0-9]+|[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+|[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*))$/;
const SIMPLE_NUMBER = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,17})?$/;

/** Not sure: the library decides. */
const UNSURE = Symbol("unsure");

function scalar(text: string): unknown {
  if (text === "null") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  if (text === "[]") return [];
  if (text === "{}") return {};
  if (text.startsWith('"')) {
    if (!QUOTED.test(text)) return UNSURE;
    try {
      return JSON.parse(text) as string;
    } catch {
      return UNSURE;
    }
  }
  if (!PLAIN.test(text)) return UNSURE;
  // A colon before a space, or at the end, starts a value; a hash after a space, a comment.
  if (text.includes(": ") || text.includes(" #") || text.endsWith(":")) return UNSURE;
  if (/^(?:null|true|false)$/i.test(text)) return UNSURE;
  if (NUMBER.test(text)) return SIMPLE_NUMBER.test(text) ? Number(text) : UNSURE;
  return text;
}

/** The value `text` holds when it is wholly of the plain part of YAML (see the header); undefined otherwise. */
export function plainFrontmatter(text: string): Record<string, unknown> | undefined {
  const lines = text.split("\n");
  // The caller's text may end with the newline before the closing marker.
  if (lines.at(-1) === "") lines.pop();
  if (lines.length === 0) return undefined;
  let at = 0;

  const indentOf = (line: string): number => {
    let n = 0;
    while (line.charCodeAt(n) === 32) n++;
    return n;
  };

  /** The map whose entries stand at `indent`, from the current line; `first` replaces that line's text. */
  function map(indent: number, first?: string): Record<string, unknown> | typeof UNSURE {
    const out: Record<string, unknown> = {};
    let line = first ?? (lines[at] as string);
    for (;;) {
      const m = ENTRY.exec(line);
      if (m === null || (m[1] as string).length !== indent) return UNSURE;
      const key = m[2] as string;
      if (!KEY.test(key) || NOT_KEYS.test(key) || Object.hasOwn(out, key)) return UNSURE;
      at++;
      const value = m[3] === undefined ? nested(indent) : scalar(m[3]);
      if (value === UNSURE) return UNSURE;
      out[key] = value;
      if (at >= lines.length) return out;
      line = lines[at] as string;
      const next = indentOf(line);
      if (next < indent) return out;
      if (next > indent) return UNSURE;
    }
  }

  /** The block under a key at `indent`: a map or a list, deeper than it. */
  function nested(indent: number): unknown {
    if (at >= lines.length) return UNSURE;
    const line = lines[at] as string;
    const deeper = indentOf(line);
    if (deeper <= indent) return UNSURE;
    return line.startsWith("- ", deeper) ? list(deeper) : map(deeper);
  }

  function list(indent: number): unknown {
    const out: unknown[] = [];
    while (at < lines.length) {
      const line = lines[at] as string;
      const here = indentOf(line);
      if (here < indent) break;
      if (here > indent || !line.startsWith("- ", here)) return UNSURE;
      const rest = line.slice(here + 2);
      let value: unknown;
      if (ENTRY.test(rest) && !rest.startsWith(" "))
        value = map(indent + 2, `${" ".repeat(indent + 2)}${rest}`);
      else {
        value = scalar(rest);
        at++;
        // A scalar goes on over deeper lines; the library reads those.
        if (at < lines.length && indentOf(lines[at] as string) > indent) return UNSURE;
      }
      if (value === UNSURE) return UNSURE;
      out.push(value);
    }
    return out;
  }

  const value = map(0);
  return value === UNSURE || at < lines.length ? undefined : (value as Record<string, unknown>);
}

/** A frontmatter's value: read plainly when it can be, by the YAML library otherwise; throws as the library does. */
export function readFrontmatter(text: string): unknown {
  return plainFrontmatter(text) ?? parseYaml(text);
}

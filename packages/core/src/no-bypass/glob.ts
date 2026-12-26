// A glob word matched against one name (card GV65). As a regular expression
// every star tried each length again for each of those before it, so a word of
// stars and letters took time that grew with a power of its length, and one of
// some thousands was too large for the engine to compile at all. Read as globs
// are, only the last star is ever tried again, so the work is at most the
// name's length times the word's.
import { spend } from "./cost.ts";

/** A piece of a glob: any run of characters, or a test of one character. */
type Part = "star" | RegExp;

/** A glob word, asked whether a name is one it may stand for. A name is one segment of a path: it holds no separator. */
export interface Glob {
  test(name: string): boolean;
}

/** One character, read as itself. */
const literal = (c: string) => c.replace(/[.*?+^${}()|\\/[\]-]/g, "\\$&");

export interface GlobOptions {
  /** Letters of either case are the same. */
  fold: boolean;
  /** Characters that are a star too. */
  stars?: string;
  /** What begins a set that names what it does not hold. */
  negates: RegExp;
}

/** A glob word's pieces, and how many of them say what they stand for; undefined for a set no engine reads. */
export function parseGlob(
  word: string,
  options: GlobOptions,
): { glob: Glob; literals: number } | undefined {
  const flags = options.fold ? "is" : "s";
  const parts: Part[] = [];
  let literals = 0;
  spend(16 * word.length);
  try {
    for (let i = 0; i < word.length; i++) {
      const c = word[i] as string;
      if (c === "*" || options.stars?.includes(c) === true) {
        if (parts.at(-1) !== "star") parts.push("star");
        continue;
      }
      if (c === "?") {
        parts.push(/^.$/s);
        continue;
      }
      const close = c === "[" ? word.indexOf("]", i + 2) : -1;
      literals++;
      if (close < 0) {
        parts.push(new RegExp(`^${literal(c)}$`, flags));
        continue;
      }
      const body = word.slice(i + 1, close);
      const not = options.negates.test(body);
      parts.push(
        new RegExp(
          `^[${not ? "^" : ""}${(not ? body.slice(1) : body).replace(/[\\\]]/g, "\\$&")}]$`,
          flags,
        ),
      );
      i = close;
    }
  } catch {
    return undefined;
  }
  return { glob: { test: (name) => matches(parts, name) }, literals };
}

function matches(parts: readonly Part[], name: string): boolean {
  spend(name.length + parts.length);
  let n = 0;
  let p = 0;
  /** The last star, and how much of the name it has taken. */
  let star = -1;
  let taken = 0;
  while (n < name.length) {
    const part = parts[p];
    if (part === "star") {
      star = p++;
      taken = n;
    } else if (part?.test(name[n] as string)) {
      p++;
      n++;
    } else if (star >= 0) {
      spend(4);
      p = star + 1;
      n = ++taken;
    } else return false;
  }
  while (parts[p] === "star") p++;
  return p === parts.length;
}

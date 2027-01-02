// How the work of a regular expression grows with the text it reads, counted
// in steps and never timed (card GV63). JavaScript's engine backtracks, so a
// pattern can try every way to split a run of characters, and one long
// message can hold a server for seconds. The engine does not say how many
// steps it took, so this is a small backtracking matcher of the same meaning
// that does (scripts/test/pattern-steps.test.ts holds its matches equal to
// the engine's), and a search for the text that costs a pattern most: runs of
// the characters the pattern itself is made of, after each beginning of what
// it matches.
//
//   node scripts/pattern-steps.ts [<path prefix>]...   every pattern written as
//     a literal under packages/*/src (or the prefixes) whose steps grow faster
//     than the text, with the growth from n to 4n and the text that shows it
//   node scripts/pattern-steps.ts --check   the patterns someone else's text
//     reaches (PACKAGES), each against the line in a few seconds: a new one
//     past it is named and the exit code is 1 (card GV66;
//     scripts/test/patterns.test.ts runs the same)
//
// A search can miss a text, so a pattern it does not name is not proved linear.
// The engine skips work this matcher counts, so a count is a shape, not a
// time. Patterns that a package builds from parts as it is loaded are read
// too, by watching the constructor; one built later, from a value, is not.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

type Node =
  /** `fold` is what an inline flag around it says of case, over the pattern's own. */
  | { t: "char"; src: string; fold?: boolean | undefined }
  | { t: "seq"; all: Node[] }
  | { t: "alt"; all: Node[] }
  | { t: "group"; body: Node; n: number }
  | { t: "repeat"; body: Node; min: number; max: number; lazy: boolean }
  | { t: "look"; body: Node; behind: boolean; not: boolean }
  | { t: "at"; what: "^" | "$" | "b" | "B" }
  | { t: "ref"; n: number | string };

/** A pattern's source as a tree; throws on what it does not know. */
function parse(
  src: string,
  unicode: boolean,
): { tree: Node; groups: number; names: Map<string, number> } {
  let i = 0;
  let groups = 0;
  let fold: boolean | undefined;
  const names = new Map<string, number>();
  const alt = (): Node => {
    const all = [seq()];
    while (src[i] === "|") {
      i++;
      all.push(seq());
    }
    return all.length === 1 ? (all[0] as Node) : { t: "alt", all };
  };
  const seq = (): Node => {
    const all: Node[] = [];
    while (i < src.length && src[i] !== "|" && src[i] !== ")") all.push(repeated(atom()));
    return { t: "seq", all };
  };
  const repeated = (body: Node): Node => {
    const m = /^(?:([*+?])|\{(\d+)(,?)(\d*)\})(\??)/.exec(src.slice(i));
    if (m === null) return body;
    i += m[0].length;
    const [, sign, from, comma, to, lazy] = m;
    const min = sign === undefined ? Number(from) : sign === "+" ? 1 : 0;
    const max =
      sign === "?"
        ? 1
        : sign !== undefined || (comma !== "" && to === "")
          ? Number.POSITIVE_INFINITY
          : comma === ""
            ? min
            : Number(to);
    return { t: "repeat", body, min, max, lazy: lazy === "?" };
  };
  const atom = (): Node => {
    const c = src[i] as string;
    if (c === "(") {
      const m = /^\((?:\?(?:([:=!])|<([=!])|<([A-Za-z_$][\w$]*)>|(i)?(?:-(i))?:))?/.exec(
        src.slice(i),
      );
      if (m === null) throw new Error(`a group at ${i}`);
      i += m[0].length;
      const flagged = m[4] !== undefined || m[5] !== undefined;
      const captures = m[1] === undefined && m[2] === undefined && !flagged;
      const outer = fold;
      if (flagged) fold = m[4] !== undefined;
      const n = captures ? ++groups : 0;
      if (m[3] !== undefined) names.set(m[3], n);
      const body = alt();
      fold = outer;
      if (src[i++] !== ")") throw new Error("an unclosed group");
      if (m[1] === "=" || m[1] === "!")
        return { t: "look", body, behind: false, not: m[1] === "!" };
      if (m[2] !== undefined) return { t: "look", body, behind: true, not: m[2] === "!" };
      return captures ? { t: "group", body, n } : body;
    }
    if (c === "^" || c === "$") {
      i++;
      return { t: "at", what: c };
    }
    if (c === "[") {
      const m = /^\[(?:\\[\s\S]|[^\]\\])*\]/.exec(src.slice(i));
      if (m === null) throw new Error("an unclosed class");
      i += m[0].length;
      return { t: "char", src: m[0], fold };
    }
    if (c === "\\") {
      const rest = src.slice(i);
      const at = /^\\([bB])/.exec(rest);
      if (at !== null) {
        i += 2;
        return { t: "at", what: at[1] as "b" | "B" };
      }
      const ref = /^\\(?:([1-9]\d*)|k<([^>]+)>)/.exec(rest);
      if (ref !== null) {
        i += ref[0].length;
        return { t: "ref", n: ref[2] ?? Number(ref[1]) };
      }
      const m =
        /^\\(?:u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[pP]\{[^}]+\}|c[A-Za-z]|[\s\S])/.exec(
          rest,
        );
      if (m === null) throw new Error("an escape");
      i += m[0].length;
      return { t: "char", src: m[0], fold };
    }
    const one = unicode ? String.fromCodePoint(src.codePointAt(i) as number) : c;
    i += one.length;
    return { t: "char", src: one, fold };
  };
  const tree = alt();
  if (i < src.length) throw new Error(`not read to its end: ${src.slice(i, i + 20)}`);
  return { tree, groups, names };
}

type Op =
  | { o: "char"; test: (c: string) => boolean }
  | { o: "split"; a: number; b: number }
  | { o: "jump"; to: number }
  | { o: "save"; n: number }
  | { o: "clear"; from: number; to: number }
  | { o: "at"; what: "^" | "$" | "b" | "B" }
  | { o: "look"; code: Op[]; behind: boolean; not: boolean }
  | { o: "ref"; n: number }
  | { o: "mark"; r: number }
  | { o: "moved"; r: number }
  | { o: "end" };

/** A pattern's flags with what an inline flag says of case. */
const folded = (flags: string, fold: boolean | undefined) =>
  fold === undefined ? flags : `${flags.replace("i", "")}${fold ? "i" : ""}`;

const NO_MARKS: ReadonlyMap<number, number> = new Map();
const MOST_OPS = 60_000;
/** Too many steps to go on counting. */
class Enough extends Error {}

export interface Counter {
  n: number;
  most: number;
}

/** A regular expression that counts its steps. */
export class Counted {
  readonly tree: Node;
  private readonly code: Op[];
  private readonly slots: number;
  private readonly flags: string;
  private registers = 0;

  /** `most`: a repeat that has an end goes round no more often than this (or its least), for its growth's shape alone. */
  constructor(re: RegExp, most = Number.POSITIVE_INFINITY) {
    this.flags = re.flags.replace(/[gyd]/g, "");
    const { tree, groups, names } = parse(re.source, /[uv]/.test(re.flags));
    this.tree = tree;
    this.slots = 2 * (groups + 1);
    let size = 0;
    const inner = (node: Node, code: Op[], back: boolean): void => {
      if (++size > MOST_OPS) throw new Error("too large to count");
      switch (node.t) {
        case "char":
          code.push({ o: "char", test: this.tester(node.src, node.fold) });
          return;
        case "seq":
          for (const n of back ? [...node.all].reverse() : node.all) inner(n, code, back);
          return;
        case "alt": {
          const ends: { o: "jump"; to: number }[] = [];
          node.all.forEach((n, k) => {
            if (k === node.all.length - 1) {
              inner(n, code, back);
              return;
            }
            const split = { o: "split" as const, a: code.length + 1, b: 0 };
            code.push(split);
            inner(n, code, back);
            const end = { o: "jump" as const, to: 0 };
            code.push(end);
            ends.push(end);
            split.b = code.length;
          });
          for (const e of ends) e.to = code.length;
          return;
        }
        case "group":
          code.push({ o: "save", n: 2 * node.n + (back ? 1 : 0) });
          inner(node.body, code, back);
          code.push({ o: "save", n: 2 * node.n + (back ? 0 : 1) });
          return;
        case "repeat": {
          const held = groupsOf(node.body);
          // A body that always reads something cannot go round without moving.
          const moves = shortest(node.body) > 0;
          const once = () => {
            if (held !== undefined) code.push({ o: "clear", from: held[0], to: held[1] });
            inner(node.body, code, back);
          };
          const choose = () => {
            const split = { o: "split" as const, a: 0, b: 0 };
            code.push(split);
            const go = code.length;
            return (out: number) => {
              split.a = node.lazy ? out : go;
              split.b = node.lazy ? go : out;
            };
          };
          for (let k = 0; k < node.min; k++) once();
          if (node.max === Number.POSITIVE_INFINITY) {
            const top = code.length;
            const done = choose();
            if (moves) once();
            else {
              const r = this.registers++;
              code.push({ o: "mark", r });
              once();
              code.push({ o: "moved", r });
            }
            code.push({ o: "jump", to: top });
            done(code.length);
            return;
          }
          const more = Math.min(node.max - node.min, most);
          const all = Array.from({ length: more }, () => {
            const done = choose();
            if (moves) {
              once();
              return done;
            }
            const r = this.registers++;
            code.push({ o: "mark", r });
            once();
            code.push({ o: "moved", r });
            return done;
          });
          for (const done of all) done(code.length);
          return;
        }
        case "look": {
          const own: Op[] = [];
          inner(node.body, own, node.behind);
          own.push({ o: "end" });
          code.push({ o: "look", code: own, behind: node.behind, not: node.not });
          return;
        }
        case "at":
          code.push({ o: "at", what: node.what });
          return;
        case "ref":
          if (back) throw new Error("a reference in a lookbehind");
          code.push({
            o: "ref",
            n: typeof node.n === "number" ? node.n : (names.get(node.n) as number),
          });
      }
    };
    this.code = [];
    inner(tree, this.code, false);
    this.code.push({ o: "end" });
  }

  private readonly testers = new Map<string, (c: string) => boolean>();
  private tester(src: string, fold: boolean | undefined): (c: string) => boolean {
    const name = `${fold} ${src}`;
    let t = this.testers.get(name);
    if (t === undefined) {
      const one = new RegExp(
        `^(?:${src === "/" ? "\\/" : src})$`,
        folded(this.flags.replace("m", ""), fold),
      );
      const known = new Map<string, boolean>();
      t = (c) => {
        let yes = known.get(c);
        if (yes === undefined) {
          yes = one.test(c);
          known.set(c, yes);
        }
        return yes;
      };
      this.testers.set(name, t);
    }
    return t;
  }

  private run(
    code: Op[],
    text: string,
    start: number,
    saved: number[],
    back: boolean,
    count: Counter,
  ): number[] | null {
    const wide = /[uv]/.test(this.flags);
    const many = this.flags.includes("m");
    const isWord = (at: number) => at >= 0 && at < text.length && /\w/.test(text[at] as string);
    const isLine = (at: number) => /[\n\r\u2028\u2029]/.test(text[at] as string);
    type State = { pc: number; at: number; saved: number[]; marks: ReadonlyMap<number, number> };
    const stack: State[] = [{ pc: 0, at: start, saved, marks: NO_MARKS }];
    while (stack.length > 0) {
      let { pc, at, saved: s, marks } = stack.pop() as State;
      for (;;) {
        if (++count.n > count.most) throw new Enough();
        const op = code[pc] as Op;
        if (op.o === "end") {
          const out = [...s];
          out[back ? 0 : 1] = at;
          return out;
        }
        if (op.o === "char") {
          let c = back ? text[at - 1] : text[at];
          if (c === undefined) break;
          if (wide) {
            const pair = back ? text.slice(Math.max(0, at - 2), at) : text.slice(at, at + 2);
            if (/^[\ud800-\udbff][\udc00-\udfff]$/.test(pair)) c = pair;
          }
          if (!op.test(c)) break;
          at += back ? -c.length : c.length;
          pc++;
        } else if (op.o === "split") {
          stack.push({ pc: op.b, at, saved: s, marks });
          pc = op.a;
        } else if (op.o === "jump") pc = op.to;
        else if (op.o === "save") {
          s = [...s];
          s[op.n] = at;
          pc++;
        } else if (op.o === "clear") {
          s = [...s];
          for (let k = op.from; k <= op.to; k++) {
            s[2 * k] = -1;
            s[2 * k + 1] = -1;
          }
          pc++;
        } else if (op.o === "mark") {
          marks = new Map(marks).set(op.r, at);
          pc++;
        } else if (op.o === "moved") {
          if (marks.get(op.r) === at) break;
          pc++;
        } else if (op.o === "at") {
          const here =
            op.what === "^"
              ? at === 0 || (many && isLine(at - 1))
              : op.what === "$"
                ? at === text.length || (many && isLine(at))
                : (isWord(at - 1) !== isWord(at)) === (op.what === "b");
          if (!here) break;
          pc++;
        } else if (op.o === "ref") {
          const [a, b] = [s[2 * op.n] ?? -1, s[2 * op.n + 1] ?? -1];
          const said = a < 0 || b < 0 ? "" : text.slice(a, b);
          const found = text.slice(at, at + said.length);
          const same = this.flags.includes("i")
            ? found.toLowerCase() === said.toLowerCase()
            : found === said;
          if (!same) break;
          at += said.length;
          pc++;
        } else {
          const got = this.run(op.code, text, at, s, op.behind, count);
          if ((got !== null) === op.not) break;
          if (got !== null) s = [s[0] as number, s[1] as number, ...got.slice(2)];
          pc++;
        }
      }
    }
    return null;
  }

  /** Every match of `text`, in order, as `matchAll` gives them: where each begins and ends. */
  all(text: string, count: Counter): [number, number][] {
    const out: [number, number][] = [];
    const wide = /[uv]/.test(this.flags);
    const first = this.code[0] as Op;
    for (let at = 0; at <= text.length; ) {
      // The one step of a beginning that is not there, as `run` counts it.
      if (!wide && first.o === "char" && (at === text.length || !first.test(text[at] as string))) {
        if (++count.n > count.most) throw new Enough();
        at++;
        continue;
      }
      const got = this.run(
        this.code,
        text,
        at,
        [at, -1, ...Array<number>(this.slots - 2).fill(-1)],
        false,
        count,
      );
      const step = wide && (text.codePointAt(at) ?? 0) > 0xffff ? 2 : 1;
      if (got === null) at += step;
      else {
        out.push([at, got[1] as number]);
        at = got[1] === at ? at + step : (got[1] as number);
      }
    }
    return out;
  }
}

/** The fewest characters a node reads. */
function shortest(n: Node): number {
  if (n.t === "char") return 1;
  if (n.t === "seq") return n.all.reduce((sum, x) => sum + shortest(x), 0);
  if (n.t === "alt") return Math.min(...n.all.map(shortest));
  if (n.t === "group") return shortest(n.body);
  if (n.t === "repeat") return n.min * shortest(n.body);
  return 0;
}

/** The first and last group inside a node. */
function groupsOf(node: Node): [number, number] | undefined {
  const all: number[] = [];
  const walk = (n: Node) => {
    if (n.t === "group") all.push(n.n);
    if (n.t === "seq" || n.t === "alt") n.all.forEach(walk);
    else if (n.t === "group" || n.t === "repeat" || n.t === "look") walk(n.body);
  };
  walk(node);
  return all.length === 0 ? undefined : [Math.min(...all), Math.max(...all)];
}

const POOL = [
  ..." aA0_-.,:;/\\\"'`<>()[]{}=+*&#@!?|~$%^\n\t\r",
  "\u00a0",
  "\u200b",
  "\u4e00",
  "\u00e9",
  "\u0301",
  "\u2019",
  "\u3002",
  "\u{1f512}",
  ..."bcdefghijklmnopqrstuvwxyzBCDEFXYZ123456789",
];

/** Texts made of what `re` is made of: beginnings of a match, and what may be repeated after one. */
export function material(
  re: RegExp,
  tree: Node,
): {
  heads: string[];
  pumps: string[];
  /** What stands before each choice of the pattern, its optional parts left out and taken, and what no pattern matches, before a run that is not at the text's start. */
  choices: string[];
  /** What a text may end in: a character few patterns match, and, where a part of the pattern matches that one and no line's end, a line's end, last and within. */
  ends: string[];
} {
  const flags = re.flags.replace(/[gymd]/g, "");
  const samples = new Map<string, string>();
  const ends = new Set(["\u0001"]);
  const sample = (src: string, fold: boolean | undefined) => {
    const name = `${fold} ${src}`;
    let c = samples.get(name);
    if (c === undefined) {
      const one = new RegExp(`^(?:${src === "/" ? "\\/" : src})$`, folded(flags, fold));
      if (one.test("\u0001")) {
        if (!one.test("\n")) ends.add("\n");
        if (!one.test("\u2028")) ends.add("x\u2028x");
      }
      c = POOL.find((p) => one.test(p)) ?? (one.test(src) ? src : "");
      if (c === "")
        for (let u = 0x20; u < 0x3100 && c === ""; u++)
          if (one.test(String.fromCharCode(u))) c = String.fromCharCode(u);
      samples.set(name, c);
    }
    return c;
  };
  const pumps = new Set<string>();
  /** A text the node matches, with each optional part taken once when `full`. */
  const text = (n: Node, full: boolean, pick = 0): string => {
    if (n.t === "char") return sample(n.src, n.fold);
    if (n.t === "seq") return n.all.map((x) => text(x, full, pick)).join("");
    if (n.t === "alt") return text(n.all[pick % n.all.length] as Node, full, pick);
    if (n.t === "group") return text(n.body, full, pick);
    if (n.t === "repeat") return text(n.body, full, pick).repeat(Math.max(n.min, full ? 1 : 0));
    return "";
  };
  const heads = new Set<string>([""]);
  const choices = new Set<string>(["", "\u0001"]);
  const walk = (n: Node, before: string) => {
    if (n.t === "seq") {
      let b = before;
      let full = before;
      let loop = false;
      for (const x of n.all) {
        if (x.t !== "char") for (const c of [b, full]) choices.add(c);
        // A loop after another: what ends the first, were its own sample a space.
        if (x.t === "repeat" && loop) choices.add(`${full}a`);
        loop = x.t === "repeat" || (x.t === "group" && longest(x) > 16);
        walk(x, b);
        b += text(x, false);
        full += text(x, true);
        heads.add(b);
      }
      for (const c of [b, full]) choices.add(c);
      heads.add(before + text(n, true));
    } else if (n.t === "alt") for (const x of n.all.slice(0, 6)) walk(x, before);
    else if (n.t === "group" || n.t === "look") walk(n.body, before);
    else if (n.t === "repeat") {
      if (n.max > 16) {
        pumps.add(text(n.body, false));
        pumps.add(text(n.body, true));
        if (n.body.t === "alt" || n.body.t === "group")
          for (let k = 0; k < 4; k++) pumps.add(text(n.body, true, k));
      }
      walk(n.body, before);
    }
  };
  walk(tree, "");
  const chars = [...new Set(samples.values())].filter((c) => c !== "").slice(0, 10);
  for (const c of chars) pumps.add(c);
  const loops = [...pumps].filter((p) => p !== "").slice(0, 10);
  for (const a of loops) for (const b of loops) if (a !== b) pumps.add(a + b);
  return {
    heads: [...heads].filter((h) => h.length < 200).slice(0, 14),
    choices: [...choices].filter((h) => h.length < 200),
    ends: [...ends],
    // Whole beginnings first: a pattern that starts again at each of them reads on from each.
    pumps: [
      ...new Set([
        ...[...heads].filter((h) => h !== "" && h.length < 60).flatMap((h) => [`${h} `, h]),
        ...pumps,
      ]),
    ]
      .filter((p) => p !== "")
      .slice(0, 110),
  };
}

/** What a pattern costs at its worst text found: the steps at `n` characters and at 4n, and that text's shape. */
export interface Growth {
  ratio: number;
  /** Steps for each character at 4n, or at n when 4n was too many to count. */
  each: number;
  n: number;
  shape: string;
}

/** The fastest growth found for `re`, or a reason it was not counted; `wide` also tries `material`'s `choices`. */
export function growth(re: RegExp, wide = false): Growth | string {
  let counted: Counted;
  try {
    counted = new Counted(re);
  } catch (e) {
    return (e as Error).message;
  }
  const steps = (text: string, most: number) => {
    const c = { n: 0, most };
    try {
      counted.all(text, c);
    } catch (e) {
      if (!(e instanceof Enough)) throw e;
      return Number.POSITIVE_INFINITY;
    }
    return c.n;
  };
  const found0 = material(re, counted.tree);
  const { pumps } = found0;
  const heads = wide
    ? [...new Set([...found0.heads, ...found0.choices.slice(0, 12)])]
    : found0.heads;
  const make = (h: string, p: string, n: number) =>
    `${h}${p.repeat(Math.ceil(n / p.length))}\u0001`;
  // Short texts first; the few that cost most and grow are read again at length.
  const found: { large: number; h: string; p: string }[] = [];
  for (const p of pumps)
    for (const h of heads) {
      const small = steps(make(h, p, 48), 2e5);
      const large = steps(make(h, p, 192), 2e5);
      if (large > 192 * 6 && large / small > 5) found.push({ large, h, p });
    }
  found.sort((x, y) => y.large - x.large);
  let worst: Growth = { ratio: 4, each: 0, n: 192, shape: "" };
  for (const { h, p } of found.slice(0, 3)) {
    // Long enough that a bounded repeat no longer grows, when the budget reaches it.
    for (const n of [256, 1024]) {
      // Clear already: the square of the length is 16 times at 4n.
      if (n > 256 && worst.shape !== "" && worst.ratio > 14) break;
      const small = steps(make(h, p, n), 6e7);
      const large = small === Number.POSITIVE_INFINITY ? small : steps(make(h, p, 4 * n), 6e7);
      if (small === Number.POSITIVE_INFINITY) break;
      const ratio = large / small;
      const shape = `${JSON.stringify(h)} then ${JSON.stringify(p)} repeated`;
      const each = Math.round(large === Number.POSITIVE_INFINITY ? small / n : large / (4 * n));
      // At each length the last word is the longer text's.
      if (n === 256 ? worst.shape === "" : true)
        if (ratio > worst.ratio || worst.shape === "" || worst.shape === shape)
          worst = { ratio, each, n, shape };
      if (large === Number.POSITIVE_INFINITY) break;
    }
  }
  return worst;
}

/** The longest a repeat of the pattern may be: infinite for `*`, `+` and `{n,}`. */
function longest(n: Node): number {
  if (n.t === "repeat") return Math.max(n.max, longest(n.body));
  if (n.t === "seq" || n.t === "alt") return Math.max(0, ...n.all.map(longest));
  return n.t === "group" || n.t === "look" ? longest(n.body) : 0;
}

/**
 * The first text found on which `re`'s steps grow past the line, or null: the
 * question `growth` answers in seconds, answered in milliseconds (card GV66).
 * A pattern whose every repeat has an end is on the line and not read, and in
 * the others such a repeat is cut short: it adds to the steps, never to how
 * they grow. So `{0,2000}` passes by design, however much it costs.
 */
export function pastLine(re: RegExp): Growth | null {
  const counted = new Counted(re, 8);
  if (longest(counted.tree) < Number.POSITIVE_INFINITY) return null;
  const { choices, pumps, ends } = material(re, counted.tree);
  const steps = (text: string, most: number) => {
    const c = { n: 0, most };
    try {
      counted.all(text, c);
    } catch (e) {
      if (!(e instanceof Enough)) throw e;
      return Number.POSITIVE_INFINITY;
    }
    return c.n;
  };
  // A run of one or two characters after what stands before each choice; a longer piece, which begins a match itself, on its own.
  const begun = choices.slice(0, 24);
  const pieces = new Set([
    ...choices
      .filter((c) => c.length > 2)
      .slice(0, 20)
      .flatMap((c) => [c, `${c} `]),
    ...pumps.filter((p) => p.length > 2).slice(-12),
  ]);
  const tried = [
    ...pumps
      .filter((p) => p.length <= 2)
      .slice(0, 14)
      .flatMap((p) => begun.map((h) => [h, p] as const)),
    ...[...pieces].flatMap((p) => ["", "\u0001"].map((h) => [h, p] as const)),
  ];
  for (const [h, p, end] of tried.flatMap(([h, p]) => ends.map((e) => [h, p, e] as const))) {
    const made = (times: number) => `${h}${p.repeat(times)}${end}`;
    const few = Math.max(6, Math.ceil(24 / p.length));
    const text = made(4 * few);
    const large = steps(text, 1e5);
    if (large <= 5 * text.length || large / steps(made(few), 1e5) <= 5) continue;
    const many = Math.max(24, Math.ceil(256 / p.length));
    const small = steps(made(many), 4e6);
    const ratio =
      small === Number.POSITIVE_INFINITY ? small : steps(made(4 * many), 20 * small) / small;
    if (ratio > 6)
      return {
        ratio,
        each: Math.round(small / (many * p.length)),
        n: many * p.length,
        shape: `${JSON.stringify(h)} then ${JSON.stringify(p)} repeated${end === "\u0001" ? "" : ` then ${JSON.stringify(end)}`}`,
      };
  }
  return null;
}

/** Words a value may follow, so a slash after one begins a pattern. */
const BEFORE_VALUE = new Set(
  "return typeof case in of else do void delete instanceof new throw yield await extends".split(
    " ",
  ),
);

/**
 * Every pattern written as a literal in TypeScript source, found by reading
 * the source as the compiler does: past its comments, its strings and the
 * text of its templates, a slash where a value may begin (card GV66: one
 * expression for each line passed over a line that began with a comment, and
 * took the slashes of a path in a string for a pattern). A slash after `)` divides,
 * so `if (x) /a/.test(y)` is the one form it does not read.
 */
export function literals(source: string): { line: number; re: RegExp }[] {
  const out: { line: number; re: RegExp }[] = [];
  let line = 1;
  let i = 0;
  /** The last thing read that is no space: a word, or one character. */
  let last = "";
  /** How many braces are open in each template expression being read. */
  const templates: number[] = [];
  const pass = (to: number) => {
    for (; i < to && i < source.length; i++) if (source[i] === "\n") line++;
  };
  /** Past the text of a template, to its end or to an expression within it. */
  const template = () => {
    while (i < source.length) {
      if (source[i] === "\\") pass(i + 2);
      else if (source[i] === "`") {
        pass(i + 1);
        last = "`";
        return;
      } else if (source.startsWith("${", i)) {
        pass(i + 2);
        templates.push(0);
        last = "{";
        return;
      } else pass(i + 1);
    }
  };
  while (i < source.length) {
    const c = source[i] as string;
    const rest = source.slice(i, i + 2);
    if (/\s/.test(c)) pass(i + 1);
    else if (rest === "//") {
      const end = source.indexOf("\n", i);
      pass(end === -1 ? source.length : end);
    } else if (rest === "/*") {
      const end = source.indexOf("*/", i + 2);
      pass(end === -1 ? source.length : end + 2);
    } else if (c === '"' || c === "'") {
      let end = i + 1;
      while (end < source.length && source[end] !== c && source[end] !== "\n")
        end += source[end] === "\\" ? 2 : 1;
      pass(end + 1);
      last = c;
    } else if (c === "`") {
      pass(i + 1);
      template();
    } else if (/[\w$]/.test(c)) {
      let end = i + 1;
      while (end < source.length && /[\w$]/.test(source[end] as string)) end++;
      // A name after a dot is no keyword: `x.in / 2`.
      last = last === "." ? "x" : source.slice(i, end);
      pass(end);
    } else {
      const value = last === "" || BEFORE_VALUE.has(last) || /^[(,=:[!&|?{};+\-*%~^<>]$/.test(last);
      // `</div>` and `/>` are an element's.
      const element = (last === "<" && source[i - 1] === "<") || (rest === "/>" && last === "}");
      if (c === "/" && value && !element) {
        const body = LITERAL_BODY;
        body.lastIndex = i;
        const m = body.exec(source);
        if (m !== null)
          try {
            out.push({ line, re: new RegExp(m[1] as string, m[2]) });
            pass(i + m[0].length);
            last = "x";
            continue;
          } catch {
            // A slash that divides.
          }
      }
      pass(i + 1);
      last = c;
      const open = templates.length - 1;
      if (open >= 0) {
        if (c === "{") (templates[open] as number)++;
        else if (c === "}") {
          templates[open] = (templates[open] as number) - 1;
          if ((templates[open] as number) >= 0) continue;
          templates.pop();
          template();
        }
      }
    }
  }
  return out;
}
const LITERAL_BODY = /\/((?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+)\/([dgimsuvy]*)/y;

/** The patterns this repository's packages build at run time as `module` is loaded, each once. */
export const built = async (module: string): Promise<RegExp[]> =>
  (await builtIn(module)).map((b) => b.re);

/** The same, each with the file that built it. */
async function builtIn(module: string): Promise<{ re: RegExp; file: string }[]> {
  const Engine = RegExp;
  const seen = new Map<string, { re: RegExp; file: string }>();
  const watch = (re: RegExp) => {
    const from = (new Error().stack?.split("\n")[3] ?? "").replaceAll("\\", "/");
    const file = /\/(packages\/[^/]+\/src\/[^:?]+)/.exec(from)?.[1];
    if (/\/packages\//.test(from) && !from.includes("node_modules"))
      seen.set(String(re), { re: new Engine(re.source, re.flags), file: file ?? "" });
    return re;
  };
  globalThis.RegExp = new Proxy(Engine, {
    construct: (_, args: [string, string?]) => watch(new Engine(...args)),
    apply: (_, __, args: [string, string?]) => watch(new Engine(...args)),
  });
  try {
    await import(pathToFileURL(module).href);
  } finally {
    globalThis.RegExp = Engine;
  }
  return [...seen.values()];
}

/** Where a pattern reads what a caller, a model or an imported file wrote. */
export const PACKAGES: readonly string[] = [
  ...["core", "tag", "kit", "ai-sdk", "ingest", "mcp", "server", "pi-extension", "gateway"].map(
    (p) => `packages/${p}/src/`,
  ),
  "packages/cli/src/import/",
];
/** What is loaded to see the patterns each of them builds from parts as it loads, core first: its own come first too. */
const LOADED: readonly string[] = [
  ...["core", "tag", "kit", "ai-sdk", "ingest", "gateway", "mcp", "pi-extension"].map(
    (p) => `packages/${p}/src/index.ts`,
  ),
  ...["bundle", "claude", "crypt"].map((f) => `packages/cli/src/import/${f}.ts`),
];
/** The shell check prices each pattern of its own and refuses a command that costs too much (scripts/test/no-bypass-cost.test.ts, card GV65). */
const PRICED = /^packages\/core\/src\/(?:no-bypass|shell)(?:\.ts$|\/)/;

/** A pattern that stays past the line, by how its source begins, and why it may. */
export interface Exception {
  file: string;
  begins: string;
  why: string;
}
const VOICE =
  "the voice check reads an exemplar of at most 280 characters, a rule of at most 160 and a greeting of at most 60, each measured first (VOICE_LIMITS)";
const RUNNER =
  "the procedure safety scan, off in every bundled policy (procedures.safety_scan); an option of sudo and a whole later command are spelt alike, so one way through needs a parser of its own or a bound, which changes what is found";
export const EXCEPTIONS: readonly Exception[] = [
  { file: "packages/core/src/twin/voice.ts", begins: "\\b[A-Z]{3}\\s?\\d|", why: VOICE },
  { file: "packages/core/src/twin/voice.ts", begins: "(?<![\\p{L}\\p{N}@])[\\p{L}", why: VOICE },
  { file: "packages/core/src/twin/voice.ts", begins: "(?<![\\p{L}\\p{N}@[])[\\p{L}", why: VOICE },
  { file: "packages/core/src/twin/voice.ts", begins: "[\\w.+-]+@", why: VOICE },
  {
    file: "packages/core/src/db/postgres-worker.ts",
    begins: "0+$",
    why: "the digits of a number the database computed",
  },
  {
    file: "packages/server/src/long-work.ts",
    begins: "\\B(?=(\\d{3})+$)",
    why: "a count this process made, at most 16 digits",
  },
  {
    file: "packages/server/src/workspace.ts",
    begins: "\\B(?=(\\d{3})+$)",
    why: "a count this process made, at most 16 digits",
  },
  {
    file: "packages/ingest/src/redact.ts",
    begins: "<@([UW][A-Z0-9]{2,})",
    why: "asked only of the text up to its last `>`, where a label always closes (redact.ts, `asked`)",
  },
  {
    file: "packages/server/src/admission.ts",
    begins: "%.*$",
    why: "a client's address, from its connection or a proxy's header: past the line only on a text that holds a line's end, which no header does",
  },
  { file: "packages/core/src/lint/procedural.ts", begins: "\\|[ \\t]*(?:sudo", why: RUNNER },
  {
    file: "packages/core/src/lint/procedural.ts",
    begins: "(?<!\\|)\\|(?!\\|)\\s*(?:sudo",
    why: RUNNER,
  },
];

/** A pattern and where it stands: its file, and its line or that the file builds it. */
export interface Placed {
  where: string;
  re: RegExp;
}

/** The patterns of `files`' sources. */
export const placed = (files: readonly string[], read: (file: string) => string): Placed[] =>
  files.flatMap((f) => literals(read(f)).map(({ line, re }) => ({ where: `${f}:${line}`, re })));

/** Each pattern of `all` past the line that no exception names, as a line that says where it is and on what text. */
export function pastTheLine(all: readonly Placed[], exceptions = EXCEPTIONS): string[] {
  const seen = new Set<string>();
  return all.flatMap(({ where, re }) => {
    const named = exceptions.some(
      (e) => where.startsWith(e.file) && re.source.startsWith(e.begins),
    );
    if (named || seen.has(String(re))) return [];
    seen.add(String(re));
    const g = pastLine(re);
    return g === null
      ? []
      : [
          `${where} grows ${g.ratio === Number.POSITIVE_INFINITY ? "too fast to count" : `${g.ratio.toFixed(1)} times`} from ${g.n} to ${4 * g.n} characters, on ${g.shape}: ${String(re).slice(0, 200)}`,
        ];
  });
}

/** What `git` tracks of the packages' sources. */
const sources = () =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "packages"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /^packages\/[^/]+\/src\/.*\.tsx?$/.test(f));
const ROOT = new URL("../", import.meta.url);
const readSource = (f: string) => readFileSync(new URL(f, ROOT), "utf8");

/**
 * Every pattern of PACKAGES, written or built as they load: all that someone
 * else's text reaches. gitleaks' own rules are left to what admits them
 * (packages/core/scripts/admission.ts) and to the whole survey.
 */
export async function reached(): Promise<Placed[]> {
  const files = sources().filter((f) => PACKAGES.some((p) => f.startsWith(p)) && !PRICED.test(f));
  const all = placed(files, readSource);
  const building: Placed[] = [];
  for (const module of LOADED) {
    for (const { re, file } of await builtIn(fileURLToPath(new URL(module, ROOT))))
      if (!PRICED.test(file)) building.push({ where: `${file} (built)`, re });
  }
  const { GITLEAKS_RULES } = await import("../packages/core/src/vendor/gitleaks-rules.ts");
  const admitted = new Set(GITLEAKS_RULES.map((r) => r.source));
  return [...all, ...building.filter(({ re }) => !admitted.has(re.source))];
}

const run = import.meta.url === pathToFileURL(process.argv[1] ?? "").href;
if (run && process.argv[2] === "--list") {
  const all = await reached();
  console.log(
    JSON.stringify(all.map(({ where, re }) => ({ where, source: re.source, flags: re.flags }))),
  );
} else if (run && process.argv[2] === "--check") {
  const all = await reached();
  const past = pastTheLine(all);
  for (const line of past) console.log(line);
  console.log(
    `${all.length} patterns, ${past.length} past the line, ${EXCEPTIONS.length} named exceptions`,
  );
  process.exitCode = past.length > 0 ? 1 : 0;
} else if (run) {
  const under = process.argv.slice(2);
  const files = sources().filter((f) => under.length === 0 || under.some((u) => f.startsWith(u)));
  let read = 0;
  let missed = 0;
  const tell = (where: string, re: RegExp) => {
    read++;
    const g = growth(re);
    if (typeof g === "string") {
      missed++;
      console.log(`${where}\tnot counted (${g})\t${String(re).slice(0, 120)}`);
    } else if (g.ratio > 6)
      console.log(
        `${where}\t${g.ratio === Number.POSITIVE_INFINITY ? "too many" : g.ratio.toFixed(1)} times from ${g.n} to ${4 * g.n}\t${g.each} steps a character\t${g.shape}\t${String(re).slice(0, 200)}`,
      );
  };
  for (const file of files)
    for (const { line, re } of literals(readSource(file))) tell(`${file}:${line}`, re);
  for (const index of files.filter((f) => /^packages\/[^/]+\/src\/index\.ts$/.test(f)))
    for (const re of await built(fileURLToPath(new URL(index, ROOT)))) tell(`${index} (built)`, re);
  console.log(`${read} patterns in ${files.length} files, ${missed} not counted`);
}

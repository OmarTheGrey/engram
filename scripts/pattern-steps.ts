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
//
// The engine skips work this matcher counts, so a count is a shape, not a
// time. Patterns that a package builds from parts as it is loaded are read
// too, by watching the constructor; one built later, from a value, is not.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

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

  constructor(re: RegExp) {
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
          const all = Array.from({ length: node.max - node.min }, () => {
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
    type State = { pc: number; at: number; saved: number[]; marks: Map<number, number> };
    const stack: State[] = [{ pc: 0, at: start, saved, marks: new Map() }];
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
    for (let at = 0; at <= text.length; ) {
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
export function material(re: RegExp, tree: Node): { heads: string[]; pumps: string[] } {
  const flags = re.flags.replace(/[gymd]/g, "");
  const samples = new Map<string, string>();
  const sample = (src: string, fold: boolean | undefined) => {
    const name = `${fold} ${src}`;
    let c = samples.get(name);
    if (c === undefined) {
      const one = new RegExp(`^(?:${src === "/" ? "\\/" : src})$`, folded(flags, fold));
      c = POOL.find((p) => one.test(p)) ?? (one.test(src) ? src : "");
      if (c === "")
        for (let u = 0x80; u < 0x3100 && c === ""; u++)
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
  const walk = (n: Node, before: string) => {
    if (n.t === "seq") {
      let b = before;
      for (const x of n.all) {
        walk(x, b);
        b += text(x, false);
        heads.add(b);
      }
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

/** The fastest growth found for `re`, or a reason it was not counted. */
export function growth(re: RegExp): Growth | string {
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
  const { heads, pumps } = material(re, counted.tree);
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

/** Every pattern written as a literal in TypeScript source: a slash where a value may begin. */
export function literals(source: string): { line: number; re: RegExp }[] {
  const out: { line: number; re: RegExp }[] = [];
  const lines = source.split(/\r?\n/);
  let comment = false;
  lines.forEach((text, i) => {
    if (/^\s*\/\*/.test(text)) comment = !text.includes("*/");
    else if (comment) comment = !text.includes("*/");
    else if (!/^\s*\/\//.test(text))
      for (const m of text.matchAll(
        /(?:^\s*|[(,=:[!&|?{};>]\s*|\breturn\s+)\/(?![*/])((?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+)\/([dgimsuvy]*)/g,
      ))
        try {
          out.push({ line: i + 1, re: new RegExp(m[1] as string, m[2]) });
        } catch {
          // A slash that divides.
        }
  });
  return out;
}

/** The patterns this repository's packages build at run time as `module` is loaded, each once. */
export async function built(module: string): Promise<RegExp[]> {
  const Engine = RegExp;
  const seen = new Map<string, RegExp>();
  const watch = (re: RegExp) => {
    const from = new Error().stack?.split("\n")[3] ?? "";
    if (/[\\/]packages[\\/]/.test(from) && !from.includes("node_modules"))
      seen.set(String(re), new Engine(re.source, re.flags));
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const under = process.argv.slice(2);
  const files = execFileSync("git", ["ls-files", "packages"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => /^packages\/[^/]+\/src\/.*\.tsx?$/.test(f))
    .filter((f) => under.length === 0 || under.some((u) => f.startsWith(u)));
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
    for (const { line, re } of literals(readFileSync(file, "utf8"))) tell(`${file}:${line}`, re);
  for (const index of files.filter((f) => /^packages\/[^/]+\/src\/index\.ts$/.test(f)))
    for (const re of await built(index)) tell(`${index} (built)`, re);
  console.log(`${read} patterns in ${files.length} files, ${missed} not counted`);
}

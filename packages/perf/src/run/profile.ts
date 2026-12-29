// Where a run's time went, read from its processor profile (card GV59b, part
// b's point 3). Each sample of the profile has the functions it was in; it is
// counted under one cause, by these rules in this order:
//
// 1. A phase of a start or a read, whatever it calls: migrations, keys, the
//    policy, the sweep and adoption with the store's own files, the opening of
//    the log. The outermost one on the stack wins, so a statement a migration
//    runs is the migration's.
// 2. Else the work nearest to where it was: SQL, module loading, scoring, the
//    policy's decisions, explanation, the hash chain, schema checks,
//    serialising, network, rendering, starting a process.
// 3. Else a module's own top level, which runs once as it is loaded.
// 4. Else Engram's other code, or another's.
//
// Time with nothing on the stack is waiting: for a file, a socket, a timer or
// a child process, which a profile of one thread cannot tell apart.
import { existsSync, readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REPO } from "../world.ts";
import type { Breakdown } from "./samples.ts";

export interface Frame {
  functionName: string;
  url: string;
  lineNumber: number;
  columnNumber?: number;
}
export interface Profile {
  nodes: readonly { id: number; callFrame: Frame; children?: readonly number[] }[];
  startTime: number;
  endTime: number;
  samples?: readonly number[];
  timeDeltas?: readonly number[];
}

/** Engram's own source, the harness aside. */
const OURS = /\/packages\/(?!perf\/)[\w-]+\/src\//;

/** What every call goes through on its way: the time beneath them is what they call's, and says nothing. */
const THROUGH =
  /\/(core\/src\/(db\/(unavailable|landed|lease|transaction|sqlite)|reason-context|policy-stamp|plane)|server\/src\/(attest|app|routes)|cli\/src\/run)\.ts$/;

type Rule = readonly [cause: string, url: RegExp, name?: RegExp];

const PHASES: readonly Rule[] = [
  ["migrations", /\/core\/src\/db\/migrate\.ts$/],
  ["keys", /\/server\/src\/(keys|operator-key|auth)\.ts$|\/core\/src\/crypto\/(?!sealed)/],
  ["keys", /\/server\/src\/workspace\.ts$/, /DigestKey|OperatorKey/],
  ["policy", /\/core\/src\/policy\/load\.ts$/],
  ["policy", /\/core\/src\/plane\/governance\.ts$/, /recordPolicyNow/],
  [
    "sweep, adoption and the store",
    /\/core\/src\/plane\/(before-read|adopt|retention)\.ts$|\/adapters\/src\//,
  ],
  ["opening the log", /\/server\/src\/workspace\.ts$/, /^(open|openDb|openLog|keepLogChain)$/],
  ["opening the log", /\/core\/src\/plane\/text-index\.ts$/, /catchUp/],
];

const WORK: readonly Rule[] = [
  ["SQL", /\/core\/src\/db\/|^node:sqlite$/],
  [
    "module loading",
    /^node:internal\/(modules|deps\/(amaro|cjs-module-lexer|minimatch)|vm|process\/(execution|pre_execution)|source_map|bootstrap|main)/,
  ],
  ["serialising", /\/core\/src\/(crypto\/sealed|events)\.ts$/, /^parse/],
  ["scoring", /\/core\/src\/plane\/(retrieve|text-index|read-hint)\.ts$/],
  ["policy decisions", /\/core\/src\/(policy\/|visible\.ts$)/],
  ["explanation", /\/core\/src\/plane\/(read-reason|explain-absent)\.ts$/],
  ["hash chain", /\/core\/src\/log\/|^node:internal\/crypto/],
  ["schema checks", /\/node_modules\/.*(zod|typebox|ajv)/],
  ["serialising", /^$/, /^(stringify|parse)$/],
  ["serialising", /\/node_modules\/.*yaml/],
  ["starting a process", /^node:(internal\/)?child_process/],
  [
    "network",
    /^node:(net|http|_http|internal\/(http|net|stream_base|deps\/undici|js_stream))|\/node_modules\/.*(hono|postgres)/,
  ],
  ["rendering", /\/cli\/src\/(tui\/|format\.ts$)|\/node_modules\/.*pi-tui/],
];

const matches = ([, url, name]: Rule, f: Frame) =>
  url.test(f.url.replaceAll("\\", "/")) && (name === undefined || name.test(f.functionName));

/** The cause of a sample, from its stack, the outermost function first. */
export function causeOf(stack: readonly Frame[]): string {
  const leaf = stack.at(-1);
  if (leaf === undefined || leaf.functionName === "(idle)") return "waiting";
  if (leaf.functionName === "(garbage collector)") return "garbage collection";
  for (const f of stack) {
    const phase = PHASES.find((r) => matches(r, f));
    if (phase !== undefined) return phase[0];
  }
  for (let i = stack.length - 1; i >= 0; i--) {
    const work = WORK.find((r) => matches(r, stack[i] as Frame));
    if (work !== undefined) return work[0];
  }
  // A module's top level is a function with no name on its first line.
  if (stack.some((f) => f.functionName === "" && f.lineNumber === 0 && f.url !== ""))
    return "modules' own top level";
  if (stack.some((f) => OURS.test(f.url))) return "Engram's other code";
  // The engine itself: compiling, or native code no function is on the stack of.
  return leaf.functionName === "(program)" ? "the engine" : "other code";
}

/** `packages/core/src/x.ts:12 name`, or the module's own name for what is not Engram's. */
function place(f: Frame): string {
  const name = f.functionName === "" ? "(top level)" : f.functionName;
  if (!f.url.startsWith("file:"))
    return f.url === "" ? name : `${f.url}:${f.lineNumber + 1} ${name}`;
  const path = relative(REPO, fileURLToPath(f.url)).replaceAll("\\", "/");
  const short = path.replace(/^.*node_modules\/(?!.*node_modules\/)/, "node_modules/");
  return `${short}:${f.lineNumber + 1} ${name}`;
}

const most = (of: Map<string, number>, n: number) =>
  [...of]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([at, us]) => ({ at, ms: us / 1000 }));

const BUILT = /\/packages\/cli\/dist\/[^/]+\/[^/]+\.mjs$/;
const maps = new Map<string, SourceMap | undefined>();
/** A function of the CLI's built form as its source has it, by the build's own source map: the rules above go by the source's names. */
function sourced(f: Frame): Frame {
  // A module's own top level stays one: many sources' are in it.
  if (!BUILT.test(f.url) || (f.functionName === "" && f.lineNumber === 0 && !f.columnNumber))
    return f;
  const file = fileURLToPath(f.url);
  if (!maps.has(file))
    maps.set(
      file,
      existsSync(`${file}.map`)
        ? new SourceMap(JSON.parse(readFileSync(`${file}.map`, "utf8")))
        : undefined,
    );
  const at = maps.get(file)?.findEntry(f.lineNumber, f.columnNumber ?? 0);
  // A place the build itself put there has no source.
  if (at === undefined || !("originalSource" in at) || typeof at.originalSource !== "string")
    return f;
  return {
    // Node gives the name too, which its types leave out.
    functionName: (at as { name?: string }).name ?? f.functionName,
    url: pathToFileURL(resolve(dirname(file), at.originalSource)).href,
    lineNumber: at.originalLine,
  };
}

/** The breakdown of one process's profile. Its causes add up to the profile's length. */
export function breakdown(profile: Profile): Breakdown {
  const parent = new Map<number, number>();
  const frames = new Map<number, Frame>();
  for (const n of profile.nodes) {
    frames.set(n.id, sourced(n.callFrame));
    for (const c of n.children ?? []) parent.set(c, n.id);
  }
  const stacks = new Map<number, { cause: string; self: string; under: Set<string> }>();
  const of = (id: number) => {
    const known = stacks.get(id);
    if (known !== undefined) return known;
    const stack: Frame[] = [];
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const f = frames.get(at);
      if (f !== undefined && f.functionName !== "(root)") stack.unshift(f);
    }
    const one = {
      cause: causeOf(stack),
      self: stack.length === 0 ? "(idle)" : place(stack.at(-1) as Frame),
      under: new Set(
        stack
          .filter((f) => OURS.test(f.url) && !THROUGH.test(f.url) && f.functionName !== "")
          .map(place),
      ),
    };
    stacks.set(id, one);
    return one;
  };
  const causes = new Map<string, number>();
  const by = new Map<string, Map<string, number>>();
  const self = new Map<string, number>();
  const under = new Map<string, number>();
  const add = (to: Map<string, number>, key: string, us: number) =>
    to.set(key, (to.get(key) ?? 0) + us);
  const deltas = profile.timeDeltas ?? [];
  (profile.samples ?? []).forEach((id, i) => {
    // A sample stands until the next one is taken; the first delta is from the start.
    const us = Math.max(0, deltas[i + 1] ?? 0);
    const s = of(id);
    add(causes, s.cause, us);
    if (s.cause !== "waiting") add(self, s.self, us);
    const its = by.get(s.cause) ?? new Map<string, number>();
    by.set(s.cause, its);
    for (const f of s.under) {
      add(under, f, us);
      add(its, f, us);
    }
  });
  return {
    // Before its first sample the profiler itself was starting: no time of the program's.
    wall_ms: Math.max(0, profile.endTime - profile.startTime - (deltas[0] ?? 0)) / 1000,
    causes: Object.fromEntries([...causes].map(([k, us]) => [k, us / 1000] as const)),
    top: most(self, 6),
    under: most(under, 8),
    by: Object.fromEntries(
      [...by].filter(([, of]) => of.size > 0).map(([k, of]) => [k, most(of, 4)]),
    ),
  };
}

type Functions = NonNullable<Breakdown["by"]>;
/** The functions of several profiles' causes together, each profile's times taken `share` of. */
export function functionsOf(all: readonly (readonly [Functions | undefined, share: number])[]) {
  const out: Record<string, { at: string; ms: number }[]> = {};
  for (const [by, share] of all)
    for (const [cause, of] of Object.entries(by ?? {}))
      out[cause] = [...(out[cause] ?? []), ...of.map((x) => ({ at: x.at, ms: x.ms * share }))]
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 4);
  return out;
}

/** What one process of a run left: when its profile began and ended, on the clock its parent's is on. */
export interface Profiled {
  /** When the process began, by its own clock's zero: before its first line of JavaScript. */
  born: number;
  began: number;
  ended: number;
  pid: number;
  ppid: number;
  profile: Profile;
}

/**
 * The breakdown of a run of several processes, from its start: Node's own
 * start is what passed before the first process's profile began, and the time
 * the first spent waiting on another is that one's own causes instead, its
 * start among them. A child that ran beside its parent's work, and not while
 * it waited, takes no more than the wait.
 */
export function ofProcesses(started: number, all: readonly Profiled[], root: number): Breakdown {
  const of = (p: Profiled, from: number): Breakdown => {
    const own = breakdown(p.profile);
    const causes: Record<string, number> = {
      "Node's start": Math.max(0, p.began - from),
      ...own.causes,
    };
    let { top, under } = own;
    let by: Functions = own.by ?? {};
    // What the profiler took to start is no time of the process's.
    const late = Math.max(0, p.profile.timeDeltas?.[0] ?? 0) / 1000;
    for (const child of all.filter((c) => c.ppid === p.pid)) {
      const its = of(child, child.born);
      const waited = causes.waiting ?? 0;
      const share = Math.min(1, waited / Math.max(1, its.wall_ms));
      causes.waiting = Math.max(0, waited - its.wall_ms);
      for (const [k, ms] of Object.entries(its.causes)) causes[k] = (causes[k] ?? 0) + ms * share;
      top = [...top, ...its.top].sort((a, b) => b.ms - a.ms).slice(0, 6);
      under = [...under, ...its.under].sort((a, b) => b.ms - a.ms).slice(0, 8);
      by = functionsOf([
        [by, 1],
        [its.by, share],
      ]);
    }
    return { wall_ms: p.ended - from - late, causes, top, under, by };
  };
  const first = all.find((p) => p.pid === root);
  if (first === undefined) throw new Error("the first process left no profile");
  return of(first, started);
}

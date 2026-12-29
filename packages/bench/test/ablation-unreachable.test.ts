// Card PC17: the switches that turn a mechanism off, and the
// filter-after-rank build, are test code no shipped build can reach
// (docs/tasks/govern-plan.md, section 4, rule 7).
//
// 1. By every path a source names: each file is parsed (the parser vitest
//    exposes), and every string in it that names a file of the repository, by a
//    relative path, a path from the root, or a workspace package and a path
//    inside it, is an edge, whatever the call around it: an import, a require
//    under any name, a script given to a child process. (A path inside a longer
//    string, such as a sentence, is an edge only to the ablations.) The files so reached
//    from every package's sources, the pi project files and the SDK hold no
//    file of the ablation folder and not the measuring script, and, the
//    experiments' own packages (bench, the runner that calls it, and perf,
//    which times the product) aside,
//    none of core's test or bench files, where every switch lives. No import's
//    path is built at run time. The one file outside core's tests that names
//    the folder, this test aside, is the measuring script, which only
//    tests name. Not covered: a path put together from pieces at run time and then
//    given to a require or a child process; no string of a source holds the
//    folder's or the build's name for it to use. The CLI's launcher imports
//    the built CLI by a path read from the build's own list (card GV59c), so
//    what that build is made from is walked too.
// 2. By the seam: the projection reads' override (card GV3's
//    projection-seam.ts, what the index arm registers) is set by no shipped
//    source and exported by no package entry.
// 3. By configuration: a policy and a guard request refuse a field that names
//    an ablation, and no CLI flag and no environment variable the sources read
//    names one.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { parseAst } from "vitest/node";
import { makeCli } from "../../cli/scripts/bundle.ts";
import * as cli from "../../cli/src/registry.ts";
import * as core from "../../core/src/index.ts";
import { loadPreset } from "../../core/src/policy/load.ts";
import { PROJECTION_OVERRIDES } from "../../core/src/projection-seam.ts";
import { Policy } from "../../core/src/schema.ts";
import { ARMS } from "../../core/test/ablation/arms.ts";
import { GuardRequest } from "../../server/src/contract.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const ABLATION = "packages/core/test/ablation/";
const SCRIPT = "packages/bench/scripts/ablations.ts";
const THIS = "packages/bench/test/ablation-unreachable.test.ts";
const LAUNCHER = "packages/cli/bin/engram.mjs";
const CODE = /\.(ts|tsx|mts|js|mjs|jsx)$/;

const posix = (path: string) => relative(REPO, path).replaceAll("\\", "/");

function filesUnder(dir: string): string[] {
  const full = join(REPO, dir);
  if (!existsSync(full)) return [];
  const out: string[] = [];
  for (const e of readdirSync(full, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "dist") continue;
    if (e.isDirectory()) out.push(...filesUnder(`${dir}/${e.name}`));
    else if (CODE.test(e.name)) out.push(`${dir}/${e.name}`);
  }
  return out;
}

const packages = readdirSync(join(REPO, "packages")).filter((p) =>
  existsSync(join(REPO, "packages", p, "package.json")),
);

interface Manifest {
  name: string;
  exports?: string | Record<string, unknown>;
}

/** Each workspace package's folder and entries, by name, from its manifest. */
const workspace = new Map(
  packages.map((p) => {
    const m = JSON.parse(
      readFileSync(join(REPO, "packages", p, "package.json"), "utf8"),
    ) as Manifest;
    const entries = typeof m.exports === "string" ? { ".": m.exports } : (m.exports ?? {});
    return [m.name, { dir: `packages/${p}`, entries }] as const;
  }),
);

/** What a source holds: its strings (a template's fixed parts included), its identifiers, and its imports with a computed path. */
interface Parsed {
  strings: string[];
  names: Set<string>;
  computed: number;
}

interface Node {
  type?: string;
  value?: unknown;
  name?: unknown;
  source?: Node;
  expressions?: unknown[];
}

function parse(file: string, text: string): Parsed {
  const out: Parsed = { strings: [], names: new Set(), computed: 0 };
  const visit = (at: unknown): void => {
    if (Array.isArray(at)) {
      for (const x of at) visit(x);
      return;
    }
    if (at === null || typeof at !== "object") return;
    const n = at as Node;
    if (n.type === "Literal" && typeof n.value === "string") out.strings.push(n.value);
    if (n.type === "TemplateElement") {
      const { cooked } = n.value as { cooked?: string | null };
      if (typeof cooked === "string") out.strings.push(cooked);
    }
    if (n.type === "Identifier" && typeof n.name === "string") out.names.add(n.name);
    if (n.type === "ImportExpression") {
      const from = n.source;
      const fixed =
        from?.type === "Literal" ||
        (from?.type === "TemplateLiteral" && from.expressions?.length === 0);
      if (!fixed) out.computed++;
    }
    for (const x of Object.values(at)) visit(x);
  };
  visit(parseAst(text, { lang: /x$/.test(file) ? "tsx" : "ts" }));
  return out;
}

const parsedFiles = new Map<string, Parsed>();
function parsed(file: string): Parsed {
  let p = parsedFiles.get(file);
  if (p === undefined) {
    p = parse(file, readFileSync(join(REPO, file), "utf8"));
    parsedFiles.set(file, p);
  }
  return p;
}

/** The code file at `path`, with an extension or an index file tried as a resolver tries them. */
const fileAt = (path: string): string | undefined => {
  const found = [path, `${path}.ts`, `${path}.tsx`, join(path, "index.ts")].find(
    (p) => CODE.test(p) && existsSync(p),
  );
  return found === undefined ? undefined : posix(found);
};

/** The repository's code files a source names in any string (see the module comment). */
function named(file: string, strings: readonly string[]): string[] {
  const out = new Set<string>();
  const add = (path: string) => {
    const found = fileAt(path);
    if (found !== undefined && !found.startsWith("..")) out.add(found);
  };
  for (const text of strings) {
    if (/^\.{1,2}\//.test(text)) add(resolve(join(REPO, dirname(file)), text));
    for (const m of text.matchAll(/(?:^|[/\\\s"'=])(packages[/\\][^\s"']+)/g)) {
      const path = m[1] as string;
      const found = fileAt(join(REPO, path));
      // Inside a longer string (a command line, a sentence) only a path to the
      // ablations is an edge: a message may name a test file without loading it.
      if (path === text || found === SCRIPT || found?.startsWith(ABLATION) === true)
        add(join(REPO, path));
    }
    const name = text.split("/").slice(0, 2).join("/");
    const pkg = workspace.get(name);
    if (pkg === undefined) continue;
    const inside = text.slice(name.length);
    // A path inside a package is followed as a file, whatever the package exports.
    if (inside !== "") add(join(REPO, pkg.dir, inside));
    const entry = pkg.entries[inside === "" ? "." : `.${inside}`];
    for (const t of JSON.stringify(entry ?? null).matchAll(/"\.\/([^"]+)"/g))
      add(join(REPO, pkg.dir, t[1] as string));
  }
  return [...out];
}

const importsOf = (file: string): string[] => named(file, parsed(file).strings);

/** Every file reached from `entries`, themselves included. */
function closure(entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...entries];
  while (stack.length > 0) {
    const f = stack.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    stack.push(...importsOf(f));
  }
  return seen;
}

/** What ships or is loaded by something that does: every package's sources, the pi package and project files, the SDK. */
const shipped = [
  ...packages.flatMap((p) => filesUnder(`packages/${p}/src`)),
  ...filesUnder("packages/pi-package"),
  ...filesUnder(".pi"),
  ...filesUnder("sdk"),
].filter((f) => !/^packages\/[^/]+\/test\//.test(f));
const reached = closure(shipped);
/** The packages that run the experiments and the measurements (perf times worlds seeded by core's bench loader), which nothing shipped depends on (asserted below). */
const EXPERIMENTS = ["packages/bench/", "packages/runner/", "packages/perf/"];
const product = closure(shipped.filter((f) => !EXPERIMENTS.some((e) => f.startsWith(e))));

describe("no shipped build reaches an ablation", () => {
  test("a source that names the folder or the script is seen, however it is loaded", () => {
    const from = "packages/cli/src/planted.ts";
    const seen = (text: string) => named(from, parse(from, text).strings);
    const arms = `${ABLATION}arms.ts`;
    for (const [what, text, target] of [
      ["an import", 'import { ARMS } from "../../core/test/ablation/arms.ts";', arms],
      ["a re-export", 'export * from "../../core/test/ablation/arms";', arms],
      ["a dynamic import", 'await import("../../core/test/ablation/arms.ts");', arms],
      [
        "a renamed createRequire",
        'import { createRequire as make } from "node:module";\nconst load = make(import.meta.url);\nload("../../core/test/ablation/arms.ts");',
        arms,
      ],
      [
        "the script given to a child process",
        'import { spawnSync } from "node:child_process";\nspawnSync("node", ["packages/bench/scripts/ablations.ts", "--out", "x"]);',
        SCRIPT,
      ],
      [
        "the script in a command line or under a root",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the planted source holds the template
        "exec(`node ${root}/packages/bench/scripts/ablations.ts --out x`);",
        SCRIPT,
      ],
      [
        "a deep path into core's package",
        'const m = await import("@engram/core/test/ablation/arms.ts");',
        arms,
      ],
      [
        "an import between strings that hold comment marks",
        'const open = "/*";\nimport { ARMS } from "../../core/test/ablation/arms.ts";\nconst shut = "*/";',
        arms,
      ],
      [
        "an import after a string that holds a line comment's marks",
        'const u = "//"; load("../../core/test/ablation/arms.ts");',
        arms,
      ],
    ] as const)
      expect(seen(text), what).toContain(target);
    // A comment is no source of an edge.
    expect(
      seen(
        '// "../../core/test/ablation/arms.ts"\n/* import "../../core/test/ablation/arms.ts" */',
      ),
    ).toEqual([]);
    expect(parse(from, "await import(path);").computed).toBe(1);
  });

  test("the walk follows the imports it must: the script reaches the build, the CLI the guard", () => {
    expect(closure([SCRIPT])).toContain(`${ABLATION}filter-after-rank.ts`);
    expect(closure(["packages/cli/src/main.ts"])).toContain("packages/core/src/plane/guard.ts");
    expect(shipped.length).toBeGreaterThan(300);
  });

  test("no package's sources reach the ablation folder, nor any of core's test or bench files", () => {
    expect([...reached].filter((f) => f.startsWith(ABLATION) || f === SCRIPT)).toEqual([]);
    // Nor does any of them hold a piece of a path to them.
    const pieces = /test[/\\]+ablation|ablations\.ts|filter-after-rank/;
    expect([...reached].filter((f) => parsed(f).strings.some((t) => pieces.test(t)))).toEqual([]);
    expect([...product].filter((f) => EXPERIMENTS.some((e) => f.startsWith(e)))).toEqual([]);
    expect([...product].filter((f) => /^packages\/core\/(test|bench)\//.test(f))).toEqual([]);
  });

  test("outside core's tests only the measuring script names the folder, and only tests name it", () => {
    const every = [
      ...packages.flatMap((p) => filesUnder(`packages/${p}`)),
      ...filesUnder("scripts"),
    ];
    const importers = every.filter(
      (f) =>
        !f.startsWith("packages/core/test/") && importsOf(f).some((i) => i.startsWith(ABLATION)),
    );
    expect(importers.sort()).toEqual([SCRIPT, THIS]);
    // The run's own test starts it as a child process, and this one plants its path.
    expect(every.filter((f) => importsOf(f).includes(SCRIPT)).sort()).toEqual([
      "packages/bench/test/ablation-team-memory.test.ts",
      THIS,
    ]);
  });

  test("the projection override is set by no shipped source and exported by no entry", async () => {
    const users = [...reached].filter((f) => parsed(f).names.has("PROJECTION_OVERRIDES"));
    expect(users).toEqual(["packages/core/src/projection-seam.ts"]);
    const seam = readFileSync(join(REPO, users[0] as string), "utf8");
    expect(seam).not.toMatch(/OVERRIDES\s*\.\s*set/);
    expect(Object.keys(core).filter((k) => /projection_?override/i.test(k))).toEqual([]);
    // The entries core has, and no other: no package can import the seam by its path. The three
    // beside the index are what the hook loads alone (card GV59c), and none gives the seam out.
    const entries = workspace.get("@engram/core")?.entries;
    expect(entries).toEqual({
      ".": "./src/index.ts",
      "./discover": "./src/discover.ts",
      "./no-bypass": "./src/no-bypass.ts",
      "./places": "./src/places.ts",
    });
    for (const [entry, file] of Object.entries(entries ?? {})) {
      const loaded = (await import(join(REPO, "packages/core", String(file)))) as object;
      expect(Object.keys(loaded).length, entry).toBeGreaterThan(0);
      expect(
        Object.keys(loaded).filter((k) => /projection_?override/i.test(k)),
        entry,
      ).toEqual([]);
      expect(Object.values(loaded).includes(PROJECTION_OVERRIDES), entry).toBe(false);
    }
  });

  test("no policy, guard request, flag or environment variable names an ablation", () => {
    const medium = loadPreset("medium");
    const request = {
      actor: { id: "person:a", level: "person", memberships: ["person:a"], source: "user" },
      question: "freeze",
    };
    expect(Policy.safeParse(medium).success).toBe(true);
    expect(GuardRequest.safeParse(request).success).toBe(true);
    for (const name of [...ARMS.map((a) => a.id), "ablation", "ablate", "filter_after_rank"]) {
      const field = { [name]: true };
      expect(Policy.safeParse({ ...medium, ...field }).success, name).toBe(false);
      expect(Policy.safeParse({ ...medium, read: { ...medium.read, ...field } }).success).toBe(
        false,
      );
      expect(GuardRequest.safeParse({ ...request, ...field }).success, name).toBe(false);
    }
    const ablating = /ablat|after[-_ ]?rank|(index|snapshot|batch|sensitivity|deadline)[-_]off/i;
    const flags = JSON.stringify(cli);
    expect(flags).toContain("guard-batch");
    expect(flags).not.toMatch(ablating);
    const env = [...reached].flatMap((f) =>
      [...readFileSync(join(REPO, f), "utf8").matchAll(/\benv(?:\.|\[["'])([A-Z][A-Z0-9_]+)/g)].map(
        (m) => m[1] as string,
      ),
    );
    expect(env.length).toBeGreaterThan(10);
    expect(env.filter((v) => ablating.test(v))).toEqual([]);
  });

  test("an import built at run time loads none of it: there is one such place, and it loads the built CLI", () => {
    const computed = [...reached].filter((f) => parsed(f).computed > 0).sort();
    expect(computed).toEqual([LAUNCHER]);
    // One import, of the one path the build's own list gives (card GV59c, bin/built.mjs).
    expect(parsed(LAUNCHER).computed).toBe(1);
    expect(readFileSync(join(REPO, LAUNCHER), "utf8")).toContain(
      "await import(pathToFileURL(form.entry).href);",
    );
  });

  test("the built CLI is made from none of it", async () => {
    // Made afresh here, so what is judged is this source's build and not one left in dist.
    const { built, files } = await makeCli();
    const inputs = built.inputs.map(([path]) => path);
    expect(inputs).toContain("packages/core/src/plane/guard.ts");
    expect(built.entry).toBe("start.mjs");
    const loaded = inputs.filter((f) => CODE.test(f));
    expect(loaded.filter((f) => f.startsWith(ABLATION) || f === SCRIPT)).toEqual([]);
    expect(loaded.filter((f) => EXPERIMENTS.some((e) => f.startsWith(e)))).toEqual([]);
    expect(loaded.filter((f) => /^packages\/core\/(test|bench)\//.test(f))).toEqual([]);
    // It is made from what the walk above reaches, and its own build script.
    expect(loaded.filter((f) => !product.has(f))).toEqual(["packages/cli/scripts/bundle.ts"]);
    const text = files.map(([, content]) => String(content)).join("\n");
    expect(text).not.toMatch(/test[/\\]+ablation|filter-after-rank/);
    expect(text).not.toMatch(/OVERRIDES\s*\.\s*set/);
  }, 60_000);
});

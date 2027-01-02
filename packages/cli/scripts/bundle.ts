// `pnpm run bundle` (card GV59c, ADR 0075): builds the CLI into
// packages/cli/dist: src/start.ts and all it reaches, the packages it depends
// on included, as minified ES modules with source maps. bin/engram.mjs runs
// them while they are current. `pnpm install` runs this too (--if-possible: an
// install that cannot build still installs, and the source runs).
//
// What is bundled behaves as the source does because of three rules:
//
//   - a module that asks where it is (import.meta.url, import.meta.dirname) is
//     told where its source is, so every file it reads beside itself (a
//     preset, a prompt, the skill, the console's pages) is the checkout's own;
//   - what a thread starts by its file (the Postgres worker, the terminal
//     interface's commands) is built as an entry of its own and started from
//     beside the bundle;
//   - Mem0 is left where it is installed and imported from there when a
//     command opens it: it reaches a native module by its place on the disk.
//
// A build is made in memory, written into a temporary folder under dist/ and
// renamed to one named by its content; dist/built.json, which names it with
// each file's size and sha256, is replaced last, by a rename too. No file of a
// build is ever written again, so whatever starts meanwhile, or whatever stops
// the build, finds the old build or the new one, whole; and a build that is
// whole and current already is left as it is. The last KEPT builds before it
// are kept, since a server started from one may still load a part of it; older
// ones, and folders a stopped build left, are removed.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { OutputChunk, Plugin } from "rolldown";
import {
  type Built,
  builtForm,
  DIST,
  damaged,
  FORMAT,
  type Output,
  REPO,
  sha256,
} from "../bin/built.mjs";

const posix = (path: string) => path.replaceAll("\\", "/");
const inRepo = (path: string) => posix(relative(REPO, path));
const installed = (id: string) => /[\\/]node_modules[\\/]/.test(id);

/** The package imported from where it is installed, never bundled. */
const LEFT_OUT = "mem0ai/oss";
/** The files a thread is started from, each an entry of the build under its own name. */
const WORKERS = {
  "postgres-worker": "packages/core/src/db/postgres-worker.ts",
  "run-worker": "packages/cli/src/tui/run-worker.ts",
} as const;
const ASKS_WHERE =
  /new URL\("\.\/(?:postgres|run)-worker\.ts", import\.meta\.url\)|import\.meta\.(?:dirname|url)|(?<!typeof )import\("mem0ai\/oss"\)/g;

/** One file the bundle is made from: [path from the checkout, size, time, sha256]. */
type Input = [path: string, size: number, mtimeMs: number, sha256: string];

function inputOf(file: string): { input: Input; text: string } {
  // The time first: a file changed after it is then found changed.
  const { mtimeMs } = statSync(file);
  const bytes = readFileSync(file);
  return {
    input: [inRepo(file), bytes.length, mtimeMs, sha256(bytes)],
    text: bytes.toString("utf8"),
  };
}

export interface BuildResult {
  folder: string;
  /** False when the build is the one that was there. */
  changed: boolean;
  files: number;
  bytes: number;
  ms: number;
}

/** A build in memory. */
export interface Made {
  /** dist/built.json, the folder named by its content. */
  built: Built;
  files: [name: string, content: string | Uint8Array][];
}

/** Builds the CLI into `dist`, unless it is there, whole and current; throws, leaving what was there, when it cannot. */
export async function buildCli(dist = DIST): Promise<BuildResult> {
  const from = performance.now();
  const there = builtForm("all", dist, true);
  let changed = false;
  if (there.state === "current") {
    if (there.touched > 0) refreshTimes(dist);
  } else {
    placeCli(dist, await makeCli(dist));
    changed = true;
  }
  const built: Built = JSON.parse(readFileSync(join(dist, "built.json"), "utf8"));
  return {
    folder: join(dist, built.folder),
    changed,
    files: built.outputs.length,
    bytes: built.outputs.reduce((sum, [, size]) => sum + size, 0),
    ms: Math.round(performance.now() - from),
  };
}

/** Makes the bundle that would lie in `dist`, writing nothing. */
export async function makeCli(dist = DIST): Promise<Made> {
  // A development dependency: an install without those runs from source.
  const { rolldown } = await import("rolldown");
  const src = join(REPO, "packages", "cli", "src");
  const inputs = new Map<string, Input>();
  const take = (file: string) => {
    const { input, text } = inputOf(file);
    inputs.set(posix(file), input);
    return text;
  };
  // A build's folder lies one below dist, whatever its name.
  const place = (file: string) => posix(relative(join(dist, "x"), file));
  const source: Plugin = {
    name: "engram-source",
    load(id) {
      return installed(id) || !/\.(?:ts|mjs)$/.test(id) ? null : take(id);
    },
    async transform(code, id) {
      if (!code.includes("import.meta.") && !code.includes(`import("${LEFT_OUT}")`)) return null;
      const at = (file: string) => `new URL(${JSON.stringify(place(file))}, import.meta.url)`;
      const url = at(id);
      const left = await this.resolve(LEFT_OUT, id);
      const folder = `process.getBuiltinModule("node:path").dirname(process.getBuiltinModule("node:url").fileURLToPath(${url}))`;
      const told: Record<string, string> = {
        ...Object.fromEntries(
          Object.keys(WORKERS).map((w) => [
            `new URL("./${w}.ts", import.meta.url)`,
            `new URL("./${w}.mjs", import.meta.url)`,
          ]),
        ),
        "import.meta.dirname": folder,
        "import.meta.url": `${url}.href`,
        ...(left === null ? {} : { [`import("${LEFT_OUT}")`]: `import(${at(left.id)}.href)` }),
      };
      // In one pass, so what is put in is not read again.
      return { code: code.replaceAll(ASKS_WHERE, (asked) => told[asked] ?? asked), map: null };
    },
  };
  const unresolved: string[] = [];
  const bundle = await rolldown({
    input: {
      start: join(src, "start.ts"),
      ...Object.fromEntries(Object.entries(WORKERS).map(([w, file]) => [w, join(REPO, file)])),
    },
    // Its names and places are the checkout's, whatever folder this is run from.
    cwd: REPO,
    platform: "node",
    tsconfig: false,
    plugins: [source],
    onLog(level, log) {
      if (log.code === "UNRESOLVED_IMPORT") unresolved.push(log.message);
      if (level === "warn" && log.code !== "SOURCEMAP_BROKEN" && log.code !== "EVAL")
        process.stderr.write(`bundle: ${log.code ?? ""} ${log.message.split("\n")[0]}\n`);
    },
  });
  let output: Awaited<ReturnType<typeof bundle.generate>>["output"];
  try {
    ({ output } = await bundle.generate({
      dir: join(dist, "x"),
      format: "esm",
      minify: true,
      // A reason may name the class of an error (core's injection screen), so names are kept.
      keepNames: true,
      sourcemap: true,
      entryFileNames: "[name].mjs",
      chunkFileNames: "[name]-[hash].mjs",
    }));
  } finally {
    await bundle.close();
  }
  if (unresolved.length > 0) throw new Error(`an import was not found: ${unresolved[0]}`);

  // What else decides the bundle: each workspace package's own entry points,
  // what pnpm installed, and this build itself.
  const packages = new Set<string>();
  for (const file of inputs.keys()) {
    const at = /^(.*\/(?:packages\/[^/]+|sdk\/ts))\//.exec(file)?.[1];
    if (at !== undefined) packages.add(join(at, "package.json"));
  }
  for (const file of packages) take(file);
  take(join(REPO, "node_modules/.pnpm/lock.yaml"));
  take(fileURLToPath(import.meta.url));

  const chunks = new Map(
    output.filter((o): o is OutputChunk => o.type === "chunk").map((c) => [c.fileName, c]),
  );
  const list = [...inputs.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const hook = hookPart(chunks);
  const files = output.map((o): Made["files"][number] => [
    o.fileName,
    o.type === "chunk" ? o.code : o.source,
  ]);
  const outputs = [...chunks.values()].map(
    (c): Output => [c.fileName, Buffer.byteLength(c.code), sha256(c.code)],
  );
  return {
    files,
    built: {
      format: FORMAT,
      folder: sha256(
        JSON.stringify([
          list.map(([, [path, , , hash]]) => [path, hash]),
          files.map(([name, content]) => [name, sha256(content)]),
        ]),
      ).slice(0, 16),
      entry: "start.mjs",
      inputs: list.map(([, input]) => input),
      hook: list.flatMap(([file, input], i) =>
        hook.sources.has(file) || !file.endsWith(".ts") || input[0].endsWith("scripts/bundle.ts")
          ? [i]
          : [],
      ),
      outputs,
      hookOutputs: outputs.flatMap(([name], i) => (hook.chunks.has(name) ? [i] : [])),
    },
  };
}

/** A rename another program may hold up for a moment (Windows: a virus scanner, a reader). */
function renameSoon(from: string, to: string) {
  for (let i = 0; ; i++)
    try {
      renameSync(from, to);
      return;
    } catch (e) {
      const busy = ["EPERM", "EACCES", "EBUSY"].includes((e as { code?: string }).code ?? "");
      if (!busy || i >= 20) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (i + 1));
    }
}

/** Replaces dist/built.json in one step. */
function name(dist: string, built: Built, write: typeof writeFileSync) {
  const temp = join(dist, `built.json.${process.pid}.tmp`);
  write(temp, `${JSON.stringify(built)}\n`);
  renameSoon(temp, join(dist, "built.json"));
}

/** Puts a build into `dist` and names it as the current one. `write` is replaced by the tests that stop it part way. */
export function placeCli(dist: string, made: Made, write: typeof writeFileSync = writeFileSync) {
  mkdirSync(dist, { recursive: true });
  const { outputs } = made.built;
  // A folder of this content that is not whole is never mended in place: a hook may be loading it.
  let folder = made.built.folder;
  for (let n = 1; existsSync(join(dist, folder)) && damaged(join(dist, folder), outputs, true); n++)
    folder = `${made.built.folder}-${n}`;
  const into = join(dist, folder);
  if (!existsSync(into)) {
    const temp = mkdtempSync(join(dist, TEMP));
    for (const [file, content] of made.files) write(join(temp, file), content);
    // What reached the disk, before it has a name: a short write is no error everywhere.
    const short = damaged(temp, outputs, true);
    if (short !== undefined) throw new Error(`${short} was not written whole`);
    try {
      renameSoon(temp, into);
    } catch (e) {
      // Another build of the same source may have put it there first.
      if (!existsSync(into) || damaged(into, outputs, true) !== undefined) throw e;
      rmSync(temp, { recursive: true, force: true });
    }
  }
  const before = named(dist);
  name(dist, { ...made.built, folder }, write);
  // The one just replaced may be the oldest of them, and is the likeliest to be in use.
  removeOld(dist, [folder, before]);
}

/** The folder dist/built.json names, when it names one. */
function named(dist: string): string | undefined {
  try {
    return (JSON.parse(readFileSync(join(dist, "built.json"), "utf8")) as Built).folder;
  } catch {
    return undefined;
  }
}

/** Records the times of sources that were touched and hold what they held, so a start need not read them. */
function refreshTimes(dist: string) {
  const built: Built = JSON.parse(readFileSync(join(dist, "built.json"), "utf8"));
  const inputs = built.inputs.map((was): Input => {
    const { input } = inputOf(join(REPO, was[0]));
    // Changed since it was judged current: left as it was, so the next look finds it.
    return input[3] === was[3] ? input : was;
  });
  name(dist, { ...built, inputs }, writeFileSync);
}

/** What the hook loads before it needs the rest, its sources and its built files: the entry, its watch and its short path. */
function hookPart(chunks: ReadonlyMap<string, OutputChunk>): {
  sources: Set<string>;
  chunks: Set<string>;
} {
  const files = new Set<string>();
  const seen = new Set<string>();
  const visit = (name: string) => {
    const chunk = chunks.get(name);
    if (chunk === undefined || seen.has(name)) return;
    seen.add(name);
    for (const id of chunk.moduleIds) files.add(posix(id));
    for (const next of chunk.imports) visit(next);
  };
  visit("start.mjs");
  for (const chunk of chunks.values())
    if (/[\\/]hook-(?:guard|short)\.ts$/.test(chunk.facadeModuleId ?? "")) visit(chunk.fileName);
  return { sources: files, chunks: seen };
}

/** How many builds stay beside the current one; each is some 20 MB with its maps and compiled code. */
const KEPT = 5;

/** The folder a build is written in before it has its name. */
const TEMP = ".tmp-";
/** A stopped build's folder is left this long, in ms: another build may be writing it now. */
const LEFT_MS = 3_600_000;

/** Removes the oldest builds and what stopped ones left; one still in use may refuse, and stays. */
function removeOld(dist: string, keep: readonly (string | undefined)[]) {
  const folders = readdirSync(dist, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !keep.includes(e.name))
    .flatMap((e) => {
      const at = statSync(join(dist, e.name), { throwIfNoEntry: false })?.mtimeMs;
      return at === undefined ? [] : [{ path: join(dist, e.name), at }];
    })
    .sort((a, b) => b.at - a.at);
  const builds = folders.filter((f) => /^[0-9a-f]{16}(?:-\d+)?$/.test(basename(f.path)));
  const left = folders.filter(
    (f) => basename(f.path).startsWith(TEMP) && Date.now() - f.at > LEFT_MS,
  );
  for (const { path } of [...builds.slice(KEPT), ...left])
    try {
      rmSync(path, { recursive: true, force: true });
    } catch {
      // in use
    }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const r = await buildCli();
    process.stdout.write(
      `bundle: ${r.changed ? "built" : "unchanged"} ${inRepo(r.folder)}, ${r.files} files, ${(r.bytes / 1e6).toFixed(1)} MB, in ${r.ms} ms\n`,
    );
  } catch (e) {
    process.stderr.write(
      `bundle: the CLI could not be built, so it runs from source: ${e instanceof Error ? e.message : String(e)}\n`,
    );
    if (!process.argv.includes("--if-possible")) process.exitCode = 1;
  }
}

// AGENTS.md rule 4: packages/core and packages/adapters never import pi, nor
// does packages/ingest (card TW21: no model, no pi in its dependency
// closure), packages/gateway (card GV36: its models are upstreams over
// HTTP) or packages/perf (card GV59a). Biome's noRestrictedImports enforces it (biome.json overrides);
// this test proves the rule fires on the paths it must cover and nowhere else. Probe
// files are written beside real sources (git-ignored) and removed afterwards.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, isAbsolute, join } from "node:path";
import { expect, test } from "vitest";

// The test timeout and the child's own timeout. spawnSync blocks the worker,
// so vitest cannot stop a test while Biome runs; the spawn timeout is what
// ends a hung Biome, and the error it leaves fails the test rather than
// passing as a non-zero lint status.
const SPAWN_TIMEOUT = 30_000;

// The native Biome binary, spawned without a shell or wrapper so that the
// spawn timeout kills Biome itself. `pnpm exec biome` on Windows needs a
// shell, and @biomejs/biome's bin/biome is a Node script that spawns this
// binary in turn; a timeout would kill only the shell or the script. The
// binary is the platform package bin/biome resolves (Biome 2.5.15): pnpm
// installs only the one for this platform, glibc or musl on Linux.
const fromBiome = createRequire(
  createRequire(import.meta.url).resolve("@biomejs/biome/package.json"),
);
const BIOME = ((): string => {
  const exe = process.platform === "win32" ? "biome.exe" : "biome";
  const base = `@biomejs/cli-${process.platform}-${process.arch}`;
  const found = [base, `${base}-musl`].flatMap((pkg) => {
    try {
      return [fromBiome.resolve(`${pkg}/${exe}`)];
    } catch {
      return [];
    }
  });
  if (found[0] === undefined)
    throw new Error(`no Biome binary installed for ${process.platform}-${process.arch}`);
  return found[0];
})();

/** Lints each source as its own probe file in one Biome run. */
function lint(pkg: string, sources: readonly string[], timeout = SPAWN_TIMEOUT, sub = "src") {
  const dir = join("packages", pkg, sub);
  mkdirSync(dir, { recursive: true });
  const files = sources.map((source, i) => {
    const file = join(dir, `.lint-probe-${process.pid}-${i}.ts`);
    writeFileSync(file, source);
    return file;
  });
  try {
    const run = spawnSync(BIOME, ["lint", "--vcs-use-ignore-file=false", ...files], {
      encoding: "utf8",
      timeout,
    });
    if (run.error) throw run.error;
    return { status: run.status, output: run.stdout + run.stderr };
  } finally {
    for (const file of files) rmSync(file, { force: true });
  }
}

const PI_IMPORTS = [
  'import { getModel } from "@earendil-works/pi-ai";\nexport const m = getModel;\n',
  'import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";\nexport type A = ExtensionAPI;\n',
  'import { Harness } from "@earendil-works/pi-durable";\nexport const h = Harness;\n',
  'import { getModels } from "@earendil-works/pi-ai/compat";\nexport const c = getModels;\n',
];

test.each(["core", "adapters", "ingest", "gateway", "perf"])(
  "rejects every pi import in packages/%s",
  (pkg) => {
    const run = lint(pkg, PI_IMPORTS);
    expect(run.output.match(/lint\/style\/noRestrictedImports/g) ?? []).toHaveLength(
      PI_IMPORTS.length,
    );
    expect(run.status, run.output).not.toBe(0);
  },
  SPAWN_TIMEOUT,
);

/** Every workspace package's own dependencies by name, development ones apart since no user installs them. */
const MANIFESTS = new Map(
  ["sdk/ts", ...readdirSync("packages").map((d) => `packages/${d}`)]
    .filter((d) => existsSync(join(d, "package.json")))
    .map((d) => {
      const m = JSON.parse(readFileSync(join(d, "package.json"), "utf8")) as {
        name: string;
        dependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      return [m.name, Object.keys({ ...m.dependencies, ...m.peerDependencies })] as const;
    }),
);

/** What a package depends on, through every workspace package on the way. */
function closure(name: string): Set<string> {
  const seen = new Set<string>();
  const queue = [name];
  for (let at = queue.shift(); at !== undefined; at = queue.shift())
    for (const d of MANIFESTS.get(at) ?? [])
      if (!seen.has(d)) {
        seen.add(d);
        queue.push(d);
      }
  return seen;
}

// AGENTS.md, What not to do: none of these depends on a package that reaches pi or a
// local model. The control shows the walk finds pi where it is.
test("no pi package is in the dependency closure of the packages that must not reach it (card GV36)", () => {
  const reaches = (name: string) =>
    [...closure(name)].filter((d) => /^@earendil-works\/pi-|^node-llama-cpp$/.test(d));
  for (const pkg of ["core", "adapters", "tag", "kit", "ai-sdk", "ingest", "server", "gateway"]) {
    expect(MANIFESTS.has(`@engram/${pkg}`), pkg).toBe(true);
    expect(reaches(`@engram/${pkg}`), pkg).toEqual([]);
  }
  expect(reaches("@engram/runner")).not.toEqual([]);
});

test("the server neither depends on nor imports the gateway, so the dependency runs one way (card GV36)", () => {
  expect(closure("@engram/gateway").has("@engram/server")).toBe(true);
  for (const pkg of closure("@engram/server"))
    if (MANIFESTS.has(pkg)) expect(closure(pkg).has("@engram/gateway"), pkg).toBe(false);
  expect(closure("@engram/server").has("@engram/gateway")).toBe(false);
  const src = join("packages", "server", "src");
  for (const file of readdirSync(src).filter((f) => f.endsWith(".ts")))
    expect(readFileSync(join(src, file), "utf8"), file).not.toMatch(
      /from "(?:@engram\/gateway|[^"]*\/gateway\/)/,
    );
});

test("spawns the native Biome binary itself, so the timeout kills Biome and not a wrapper", () => {
  expect(basename(BIOME)).toMatch(/^biome(\.exe)?$/);
  expect(isAbsolute(BIOME)).toBe(true);
  expect(existsSync(BIOME)).toBe(true);
});

test(
  "a Biome run that outlives its spawn timeout fails the test instead of passing as a lint failure",
  () => {
    let error: unknown;
    try {
      lint("core", PI_IMPORTS, 1);
    } catch (e) {
      error = e;
    }
    // The process the timeout killed is Biome itself, run without a shell.
    expect(error).toMatchObject({ code: "ETIMEDOUT", path: BIOME });
  },
  SPAWN_TIMEOUT,
);

test(
  "allows pi imports in packages/runner",
  () => {
    const run = lint("runner", PI_IMPORTS);
    expect(run.status, run.output).toBe(0);
  },
  SPAWN_TIMEOUT,
);

// Card TW5's review: core's tests import no other package by relative path,
// but for the delegation invariant, which drives the real key tool and the
// served app (biome.json's override for packages/core/test).
const CROSS_PACKAGE = [
  'import { KEY_CREATE } from "../../../cli/src/tools/local.ts";\nexport const k = KEY_CREATE;\n',
  'import { createApp } from "../../../server/src/app.ts";\nexport const a = createApp;\n',
  'import { createEngramClient } from "../../../../sdk/ts/src/index.ts";\nexport const c = createEngramClient;\n',
];

test(
  "rejects a relative import of another package in core's tests",
  () => {
    const run = lint("core", CROSS_PACKAGE, SPAWN_TIMEOUT, join("test", "property"));
    expect(run.output.match(/lint\/style\/noRestrictedImports/g) ?? []).toHaveLength(
      CROSS_PACKAGE.length,
    );
    expect(run.status, run.output).not.toBe(0);
  },
  SPAWN_TIMEOUT,
);

test(
  "allows them in the delegation invariant alone",
  () => {
    const run = spawnSync(
      BIOME,
      ["lint", "--vcs-use-ignore-file=false", "packages/core/test/property/delegation.test.ts"],
      { encoding: "utf8", timeout: SPAWN_TIMEOUT },
    );
    if (run.error) throw run.error;
    expect(run.status, run.stdout + run.stderr).toBe(0);
  },
  SPAWN_TIMEOUT,
);

// Card TW21: @engram/ingest has no pi in its dependency closure (AGENTS.md,
// "What not to do"; ADR 0033). Biome's override refuses a pi import in its
// sources (scripts/test/pi-import-rule.test.ts); this walks what it depends
// on, through the workspace's packages and the installed ones, and finds no
// @earendil-works package anywhere below it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";

const PACKAGES = resolve(import.meta.dirname, "../..");

/** The package.json of `name` as `from` resolves it: a workspace package or an installed one. */
function manifest(name: string, from: string): string | undefined {
  if (name.startsWith("@engram/")) {
    const local = join(PACKAGES, name.slice("@engram/".length), "package.json");
    if (existsSync(local)) return local;
  }
  for (let dir = from; ; dir = dirname(dir)) {
    const found = join(dir, "node_modules", name, "package.json");
    if (existsSync(found)) return found;
    if (dirname(dir) === dir) return undefined;
  }
}

/** Every package `start` depends on at run time, transitively, by name. */
function closure(start: string): Set<string> {
  const seen = new Set<string>();
  const walk = (pkg: string) => {
    const json = JSON.parse(readFileSync(pkg, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    for (const dep of Object.keys(json.dependencies ?? {})) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      const next = manifest(dep, dirname(pkg));
      if (next !== undefined) walk(next);
    }
  };
  walk(start);
  return seen;
}

// Card TW22 adds the two mail and calendar parsers it names, each pinned in
// docs/deps.md; nothing else.
it("reaches no pi package, at any depth, and depends on core and the two pinned parsers alone", () => {
  const pkg = join(PACKAGES, "ingest", "package.json");
  const deps = closure(pkg);
  expect([...deps].filter((d) => d.startsWith("@earendil-works/"))).toEqual([]);
  expect(Object.keys(JSON.parse(readFileSync(pkg, "utf8")).dependencies)).toEqual([
    "@engram/core",
    "ical.js",
    "postal-mime",
  ]);
  expect(deps.has("@engram/core")).toBe(true);
});

it("the walk finds pi where it is: below the pi extension", () => {
  expect(
    [...closure(join(PACKAGES, "pi-extension", "package.json"))].some((d) =>
      d.startsWith("@earendil-works/"),
    ),
  ).toBe(true);
});

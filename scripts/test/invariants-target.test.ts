// Card GV53: gate C (card PC12, docs/roadmap.md, "Phases and gates") asks
// that "the deadline invariant and timing parity run in `make
// test-invariants`". This test reads the Makefile's recipe for that target and
// holds it to the properties the gates name, each file to exist, and the
// AGENTS.md line that documents the target to name them, so a property the
// gate counts on cannot drop out of the target unnoticed.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/** The recipe lines of a Makefile target: the tab-indented lines after its rule. */
function recipe(makefile: string, target: string): string[] {
  const lines = makefile.split("\n");
  const at = lines.findIndex((l) => l.startsWith(`${target}:`));
  if (at < 0) return [];
  const out: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.startsWith("\t")) break;
    out.push(line.trim());
  }
  return out;
}

/** The test files a recipe line runs, each as a path from the repository root. */
function filesOf(line: string): string[] {
  const pkg = /--filter (\S+) exec vitest run/.exec(line)?.[1];
  if (pkg === undefined) return [];
  const after = line.slice(line.indexOf("vitest run") + "vitest run".length);
  return after
    .split(/\s+/)
    .filter((w) => w.endsWith(".test.ts"))
    .map((w) => join("packages", pkg, w).replaceAll("\\", "/"));
}

const MAKEFILE = readFileSync("Makefile", "utf8");
const RUN = recipe(MAKEFILE, "test-invariants").flatMap(filesOf);

/** The properties gate C and its cards count on in this target. */
const GATE_C = [
  // Card GV7, the thirteenth invariant: admission does not depend on the deadline.
  "packages/core/test/property/deadline.test.ts",
  // Card GV8: timing parity, on both backends and at the route.
  "packages/core/test/property/timing-parity.test.ts",
  "packages/server/test/timing-parity-route.test.ts",
];

describe("make test-invariants runs what gate C counts on", () => {
  test("the recipe is read: it runs the invariants file and more than ten properties", () => {
    expect(RUN).toContain("packages/core/test/property/invariants.test.ts");
    expect(RUN.length).toBeGreaterThan(10);
  });

  test("every file the recipe names exists", () => {
    for (const file of RUN) expect(existsSync(file), file).toBe(true);
  });

  test("the deadline invariant and timing parity are in the recipe (gate C)", () => {
    for (const file of GATE_C) expect(RUN, file).toContain(file);
  });

  test("AGENTS.md's line for the target names timing parity and the route test", () => {
    const line = readFileSync("AGENTS.md", "utf8")
      .split("\n")
      .find((l) => l.startsWith("make test-invariants"));
    expect(line).toBeDefined();
    expect(line).toContain("timing-parity.test.ts");
    expect(line).toContain("timing-parity-route.test.ts");
  });
});

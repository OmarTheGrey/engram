// Card CDEL, review finding CDEL-1: a store double that changes `delete` (a
// fault, a pause point, a scheduling point) and inherits the inner store's
// `deleteIf` is bypassed by adoption's purge, which deletes through
// `deleteIf` (ADR 0059, decision 7). This scan holds every file of test
// doubles in the repository to the rule: each override of `delete` is matched
// by an override of `deleteIf` (a wrapper, or `deleteIf: undefined` for a
// double that means the delete path). The stores themselves are outside it:
// they implement `deleteIf` or offer none.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
/** Where doubles live: every package's tests, and the bench's residue check, which wraps stores. */
const PLACES = [
  ...readdirSync(join(ROOT, "packages")).map((p) => join("packages", p, "test")),
  join("packages", "bench", "src", "residue"),
];

const DELETE = /\bdelete\s*:\s*(async\s*)?\(|\basync\s+delete\s*\(|\.delete\s*=\s*(async\s*)?\(/g;
const DELETE_IF = /\bdeleteIf\s*:|\basync\s+deleteIf\s*\(|\.deleteIf\s*=/g;

function sources(dir: string): string[] {
  let entries: import("node:fs").Dirent[];
  try {
    entries = readdirSync(join(ROOT, dir), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name === "dist" ? [] : sources(path);
    return /\.(ts|tsx|mts)$/.test(e.name) ? [path] : [];
  });
}

test("every store double that overrides delete overrides deleteIf alike", () => {
  const unmatched: string[] = [];
  let doubles = 0;
  for (const file of PLACES.flatMap(sources)) {
    const text = readFileSync(join(ROOT, file), "utf8");
    const deletes = text.match(DELETE)?.length ?? 0;
    if (deletes === 0) continue;
    doubles++;
    const conditional = text.match(DELETE_IF)?.length ?? 0;
    if (conditional < deletes)
      unmatched.push(
        `${relative(ROOT, join(ROOT, file))}: ${deletes} delete, ${conditional} deleteIf`,
      );
  }
  expect(doubles).toBeGreaterThan(10);
  expect(unmatched).toEqual([]);
});

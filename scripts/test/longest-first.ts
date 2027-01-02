// The order of a whole run's test files (vitest.config.ts, card GV59t). Vitest
// takes one project after another, each project's longest files first, so a long
// file of a late project starts when the rest is nearly done and the run waits
// for it alone. The longest files of all projects start first here; the others
// follow in vitest's own order, a worker going from one file to the next of its
// project. A file missing from the list costs time and nothing else.
//
// ENGRAM_TEST_SHUFFLE=<seed> runs the files in an order drawn from the seed
// instead: a worker keeps what a file leaves in it (fresh.ts), and a file that
// fails only after some other one shows itself only in another order.
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/** Each took more than two minutes in a whole run of 2027-01-02, on a busy machine. */
export const LONGEST = [
  "packages/adapters/test/conformance/conformance.letta.test.ts",
  "packages/adapters/test/letta/sealed.test.ts",
  "packages/adapters/test/plane/revocation.letta.test.ts",
  "packages/cli/test/built.test.ts",
  "packages/cli/test/doctor.test.ts",
  "packages/cli/test/hook-damage.test.ts",
  "packages/cli/test/hook-time.test.ts",
  "packages/cli/test/parity.test.ts",
  "packages/core/test/bench/guard-harness.test.ts",
  "packages/core/test/db/reconnect.test.ts",
  "packages/core/test/db/transport.test.ts",
  "packages/core/test/model/trace-replay.test.ts",
  "packages/core/test/property/approval-reads.test.ts",
  "packages/core/test/property/approval-tables-parity.test.ts",
  "packages/core/test/property/delegation.postgres.test.ts",
  "packages/core/test/property/delegation.test.ts",
  "packages/core/test/property/guard-hits.postgres.test.ts",
  "packages/core/test/property/guard-hits.test.ts",
  "packages/core/test/property/invariants.test.ts",
  "packages/core/test/unit/log/cut-heap.test.ts",
  "packages/core/test/unit/plane/approval-tables.postgres.test.ts",
  "packages/core/test/unit/plane/approval-work.test.ts",
  "packages/perf/test/harness.test.ts",
  "packages/perf/test/hostile-text.test.ts",
  "packages/perf/test/run.test.ts",
  "packages/perf/test/tui-1.test.ts",
  "packages/perf/test/tui-2.test.ts",
  "packages/perf/test/tui-3.test.ts",
  "packages/runner/test/b3-ckpt-08.test.ts",
  "packages/runner/test/b3-ckpt-20.test.ts",
  "packages/server/test/noninterference.postgres-option.test.ts",
  "packages/server/test/noninterference.postgres.test.ts",
  "packages/server/test/noninterference.test.ts",
] as const;

const isLong = (file: TestSpecification) =>
  LONGEST.some((long) => file.moduleId.replaceAll("\\", "/").endsWith(`/${long}`));

/** The files by the hash of the seed and their path in the repository: one order for one seed, on any machine. */
function shuffled(files: TestSpecification[], seed: string): TestSpecification[] {
  const root = join(import.meta.dirname, "..", "..");
  const place = (f: TestSpecification) =>
    createHash("sha256")
      .update(`${seed} ${relative(root, f.moduleId).replaceAll("\\", "/")}`)
      .digest("hex");
  return files
    .map((f) => [place(f), f] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, f]) => f);
}

export class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const seed = process.env.ENGRAM_TEST_SHUFFLE;
    if (seed) return shuffled(files, seed);
    const sorted = await super.sort(files);
    return [...sorted.filter(isLong), ...sorted.filter((f) => !isLong(f))];
  }
}

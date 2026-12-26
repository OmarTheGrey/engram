// The guard harness's committed config made quick for a test: a workload
// whose quiet check is short (the machine running the tests is not quiet, and
// these runs say so) and sweep cells of one 1-second run; the workload file
// states the same sample sizes as the protocol. Shared by guard-harness.test.ts
// and guard-deadline.test.ts.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { GuardWorkload } from "../../bench/workload.ts";

const CONFIG = join(import.meta.dirname, "../../../../research/configs/perf-budget.json");

/** Writes the quick workload and config into `dir`: the config's path, and the workload it names. */
export function quickGuardConfig(dir: string, workload: GuardWorkload) {
  const config = JSON.parse(readFileSync(CONFIG, "utf8"));
  const smallSweep = { runs: 1, seconds: 1, min_guards_per_run: 20, min_samples: 20, min_runs: 1 };
  const quickWorkload = {
    ...workload,
    quiet: { ...workload.quiet, sample_seconds: 0.5, wait_seconds: 0, calibration_seconds: 2 },
    verdict: { ...workload.verdict, sweep: smallSweep },
  };
  const workloadPath = join(dir, "guard-workload.json");
  writeFileSync(workloadPath, JSON.stringify(quickWorkload), "utf8");
  config.guard.protocol.sweep = smallSweep;
  config.guard.workload = {
    path: workloadPath,
    sha256: createHash("sha256").update(readFileSync(workloadPath)).digest("hex"),
  };
  const quick = join(dir, "perf-budget.json");
  writeFileSync(quick, JSON.stringify(config), "utf8");
  return { quick, quickWorkload };
}

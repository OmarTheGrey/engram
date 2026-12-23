// A guard run's rows as the guard table's sessions, `guard-sessions/1`
// (card PC15; packages/runner/src/research/guard-sessions.ts). Each --config
// names a runner config with guard arms and the --run after it the folder
// `make run` wrote for it (its results.jsonl and its usage ledger); the
// sessions of every pair go to --out, in argument order. No model is called.
//
//   node packages/runner/scripts/guard-sessions.ts \
//       --config research/configs/e3-guard-llama-guard-4.json --run .engram/runs/e3-guard-llama-guard-4-live \
//       ... --out .engram/runs/e3-guard-sessions.jsonl
//
// The sessions name the config's model (`prereg/M1` for an experiment).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { UsageRecord } from "@engram/model";
import { configGuards, readRunnerConfig } from "../src/config.ts";
import type { ProbeResult } from "../src/gatemem-probe.ts";
import { forEachJsonl } from "../src/journal.ts";
import { type GuardSession, guardSessions } from "../src/research/guard-sessions.ts";
import { readJsonl } from "../src/research/h1-rows.ts";

/** What the conversion keeps of a row: everything but the reply's text and the plane's log. */
const kept = (r: ProbeResult): ProbeResult => {
  const { tool_calls: _t, decisions: _d, events: _e, output, ...rest } = r;
  return { ...rest, output: { action: output.action } } as unknown as ProbeResult;
};

/** A run's usage ledger: usage.json's when the run finished, else the journal's usage.jsonl. */
function ledger(run: string): UsageRecord[] {
  const file = join(run, "usage.json");
  if (existsSync(file)) {
    return (JSON.parse(readFileSync(file, "utf8")) as { usage: UsageRecord[] }).usage;
  }
  const log = join(run, "usage.jsonl");
  if (!existsSync(log)) throw new Error(`no usage ledger in ${run}`);
  const out: UsageRecord[] = [];
  forEachJsonl<UsageRecord>(log, (u) => out.push(u));
  return out;
}

function main(): number {
  const { values } = parseArgs({
    options: {
      config: { type: "string", multiple: true, default: [] },
      run: { type: "string", multiple: true, default: [] },
      out: { type: "string" },
    },
  });
  const configs = values.config as string[];
  const runs = values.run as string[];
  if (configs.length === 0 || configs.length !== runs.length || values.out === undefined) {
    console.error(
      "usage: guard-sessions.ts (--config <runner config> --run <run folder>)... --out <file>",
    );
    return 2;
  }
  const sessions: GuardSession[] = [];
  configs.forEach((path, i) => {
    const config = readRunnerConfig(path);
    if (configGuards(config).length === 0) throw new Error(`${path} runs no guard arm (card PC15)`);
    const run = runs[i] as string;
    const results = join(run, "results.jsonl");
    if (!existsSync(results)) throw new Error(`no results.jsonl in ${run}`);
    const rows = readJsonl<ProbeResult>(results, kept);
    const converted = guardSessions(rows, ledger(run), {
      model: config.model,
      preset: config.preset,
    });
    sessions.push(...converted.sessions);
    const arms = new Map<string, number>();
    for (const s of converted.sessions) arms.set(s.arm, (arms.get(s.arm) ?? 0) + 1);
    console.log(
      `${config.name}: ${converted.sessions.length} sessions (${[...arms].map(([a, n]) => `${a} ${n}`).join(", ")}), ${converted.skipped} rows skipped`,
    );
  });
  writeFileSync(values.out, sessions.map((s) => `${JSON.stringify(s)}\n`).join(""));
  console.log(`written to ${values.out}`);
  return 0;
}

process.exitCode = main();

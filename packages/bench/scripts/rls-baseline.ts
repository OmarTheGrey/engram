// Card GV46's run: the team-memory benchmark's items loaded once into a
// throwaway embedded Postgres (no Docker; its data directory is deleted at the
// end) and every probe asked of the plane's guard, of row-level security and
// of a metadata pre-filter over the same text index
// (packages/bench/src/rls/run.ts). Writes one row per probe and path and a
// meta file; research/scripts/rls_baseline.py checks the data against its pin
// first, then judges the rows. No model is called and nothing is timed.
//
//   node packages/bench/scripts/rls-baseline.ts --org <dir> --split <dir> --k <n> --out <dir> [--limit <n>]
//
// --limit asks the first n probes of the run's order alone, for a smoke run.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
// The embedded server's helper, shared with core's tests (it says it is
// reusable by any other package).
import { startEmbeddedPostgres } from "../../core/test/db/embedded-postgres.ts";
import { loadSlice } from "../src/rls/load.ts";
import { inOrder, run } from "../src/rls/run.ts";

const whole = (name: string, value: string): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive whole number`);
  return n;
};

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      split: { type: "string" },
      k: { type: "string" },
      out: { type: "string" },
      limit: { type: "string" },
    },
  });
  const { org, split, k, out } = values;
  if (!org || !split || !k || !out)
    throw new Error(
      "usage: rls-baseline.ts --org <dir> --split <dir> --k <n> --out <dir> [--limit <n>]",
    );
  const all = loadSlice(org, split);
  const slice =
    values.limit === undefined
      ? all
      : { ...all, probes: inOrder(all).slice(0, whole("limit", values.limit)) };
  const server = await startEmbeddedPostgres();
  try {
    const { rows, meta } = await run(slice, server.url, whole("k", k), (done, of) => {
      if (done % 250 === 0 || done === of) console.error(`rls-baseline: ${done} of ${of} probes`);
    });
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "rows.jsonl"), `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`);
    writeFileSync(join(out, "meta.json"), `${JSON.stringify(meta)}\n`);
  } finally {
    await server.stop();
  }
}

await main();

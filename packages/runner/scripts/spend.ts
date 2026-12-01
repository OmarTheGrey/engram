// `make spend` (card X22): the programme's billed spend so far, read from the
// shared spend root (ENGRAM_SPEND_ROOT, or <home>/.engram/spend), every live
// run's ledger summed by config, offline: no model is called, nothing is
// written, and a root not yet made reads as nothing spent. With the cap set
// (ENGRAM_SPEND_CAP_USD) it says what is left. The total is the ledger
// converted at listed endpoint prices, an estimate: OpenRouter's credit
// balance is the check of record.
//
//   node packages/runner/scripts/spend.ts [--json]
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  capSetting,
  RATIOS_FILE,
  readRatios,
  readSpend,
  SpendCapRefused,
  spendRoot,
} from "../src/spend-cap.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));

const money = (x: number) => (Math.round(x * 1e6) / 1e6).toString();

function main(): number {
  const { values } = parseArgs({ options: { json: { type: "boolean", default: false } } });
  try {
    const summary = readSpend(spendRoot(process.env), readRatios(join(REPO, RATIOS_FILE)));
    const cap = capSetting({}, process.env);
    if (values.json) {
      console.log(JSON.stringify({ ...summary, ...(cap ? { cap } : {}) }, null, 2));
      return 0;
    }
    const lines = [
      `spend root: ${summary.root} (${summary.files} ledgers, ${summary.calls} paid calls)`,
      `billed so far: ${money(summary.billed_usd)} US dollars, an estimate at listed endpoint prices; OpenRouter's credit balance is the check of record`,
      ...Object.entries(summary.by_config)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([config, e]) => `  ${config}: ${e.calls} calls, ${money(e.billed_usd)}`),
      ...(summary.unconverted > 0
        ? [
            `unconverted: ${summary.unconverted} calls of a model still with no ratio at its endpoint, not in the total; a capped run refuses until research/configs/spend-ratios.json records it, and recording it converts them`,
          ]
        : []),
      ...(cap
        ? [
            `cap: ${cap.usd} (${cap.source}); left: ${money(cap.usd - summary.billed_usd)} (a pilot config's own spend_cap_usd is not read here)`,
          ]
        : []),
    ];
    console.log(lines.join("\n"));
    return 0;
  } catch (e) {
    if (e instanceof SpendCapRefused) {
      console.error(`spend.ts: ${e.message}`);
      return 2;
    }
    throw e;
  }
}

process.exitCode = main();

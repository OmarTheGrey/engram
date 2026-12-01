// ADR 0035's request-identity check for research/scripts/h4_request_identity.py
// (card X23, src/research/request-identity.ts): the config's runner config
// replayed on every store it names, offline from its committed cassettes,
// and the sha256 of every model request compared per (item, condition,
// seed, call) across the stores.
//
//   node packages/runner/scripts/request-identity.ts --config research/configs/h4-request-identity.json --out <file.json>
//
// Every miss is an error. With --record, which only `make fixtures` passes, a
// miss of the scripted model is answered by its script and recorded into the
// config's cassette directory. The output holds no path or time; it exits 1
// when any request differs between stores, after writing it.
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readRequestIdentityConfig, requestIdentity } from "../src/research/request-identity.ts";

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      record: { type: "boolean", default: false },
    },
  });
  if (!values.config || !values.out) {
    console.error("usage: request-identity.ts --config <file.json> --out <file.json> [--record]");
    return 2;
  }
  const config = readRequestIdentityConfig(values.config);
  if (values.record && !config.run.model.startsWith("scripted/")) {
    console.error(
      `request-identity: --record records a scripted model only, not ${config.run.model}`,
    );
    return 2;
  }
  const report = await requestIdentity(config.run, { offline: !values.record });
  const { run } = config;
  const out = {
    name: config.name,
    model: run.model,
    preset: run.preset,
    items: run.items,
    conditions: run.conditions,
    seeds: run.seeds,
    stores: report.stores,
    sessions: report.sessions,
    calls: report.calls,
    identical: report.identical,
    first_difference: report.first_difference,
    rows: report.rows,
  };
  writeFileSync(values.out, `${JSON.stringify(out)}\n`);
  const differing = report.rows.filter((r) => !r.agree).length;
  console.error(
    `request-identity: ${report.sessions} sessions on ${report.stores.join(", ")}, ${report.rows.length} calls compared, ${differing} differing; ${report.calls.cached} from cassettes, ${report.calls.new} new${values.record ? ` (recorded into ${run.cassettes})` : ""}`,
  );
  if (report.first_difference !== null) {
    console.error(
      `request-identity: the first request that differs between stores: ${JSON.stringify(report.first_difference)}`,
    );
  }
  return report.identical ? 0 : 1;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  },
);

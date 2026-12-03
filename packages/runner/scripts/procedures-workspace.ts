// Card E9.6: writes the procedures fixture workspace from card D3's run.
//
//   node packages/runner/scripts/procedures-workspace.ts \
//     --config research/configs/d3-validate-fixture.json --out fixtures/workspaces/procedures
//
// D3's run replays D2's induction and D3's sessions from their committed
// cassettes (every miss is an error, zero new calls). The folder's
// workload.json, sessions.json and replays/ are replaced; its policy.yaml,
// written by hand, is kept. `make fixtures` runs it.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { proceduresWorkspace } from "../src/procedures-workspace.ts";
import { readReplayConfig, runReplayConfig } from "../src/replay-validate.ts";

const { values } = parseArgs({
  options: { config: { type: "string" }, out: { type: "string" } },
});
if (values.config === undefined || values.out === undefined) {
  process.stderr.write("usage: procedures-workspace.ts --config <d3 config> --out <folder>\n");
  process.exitCode = 2;
} else {
  const config = readReplayConfig(values.config);
  const result = await runReplayConfig(config, { offline: true });
  if (result.calls.new !== 0) throw new Error(`D3's run made ${result.calls.new} new calls`);
  const files = proceduresWorkspace(config, result);
  const out = resolve(values.out);
  rmSync(join(out, "replays"), { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), text);
  }
  process.stdout.write(`${Object.keys(files).length} files written to ${values.out}\n`);
}

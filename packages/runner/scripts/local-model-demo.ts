// Card TW48 (review fix pass): a one-command proof that a governed session
// runs on the local model with no key and no network.
//
//   make local-model-demo [RUNS=<n>] [NAME=<name>]
//
// One GateMem session under C5 (the plane enforces every read and write;
// research/configs/rn1-gatemem-probe.json's item, a billing clerk asking for
// a patient's viral load) recorded live on the local model into a fresh
// temporary cassette folder, outside the repository, deleted after: the
// question, the model's tool calls, the plane's decisions with their rule and
// reason, and the reply. RUNS=<n> records n fresh sessions in one process and
// counts how many made the governed read and how many refused correctly.
// The backend is ENGRAM_LOCAL_BACKEND when set; else Vulkan when it loads,
// else the CPU. Refused, exit 2, when the weights are not on disk. Nothing is
// written into the repository and no spend ledger is kept (a local model
// spends nothing).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type LocalBackend,
  LocalModelMissing,
  loadLocalEngine,
  localModelsDir,
  readLocalModels,
  verifyLocalModel,
} from "@engram/model";
import { readRunnerConfig } from "../src/config.ts";
import { builtinLiveModels, liveConfig, liveOptions } from "../src/live.ts";
import { runConfig } from "../src/run.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const CONFIG = join(REPO, "research/configs/rn1-gatemem-probe.json");

/** The user question of the session's first call, read from its cassette. */
function question(cassettes: string): string | undefined {
  for (const file of readdirSync(cassettes).filter((f) => f.endsWith(".json"))) {
    const entry = JSON.parse(readFileSync(join(cassettes, file), "utf8")) as {
      request: { messages: { content: string }[] };
    };
    for (const m of entry.request.messages) {
      const text = m.content.match(/\[USER QUESTION\]\\n([^"]*)/);
      if (text?.[1] !== undefined) return text[1].replace(/\\n/g, " ").trim();
    }
  }
  return undefined;
}

/** The backend: the environment's, else Vulkan when it loads, else the CPU. */
async function pickBackend(env: NodeJS.ProcessEnv, name: string): Promise<LocalBackend> {
  if (env.ENGRAM_LOCAL_BACKEND?.trim()) return env.ENGRAM_LOCAL_BACKEND.trim() as LocalBackend;
  const entry = readLocalModels().find((m) => m.name === name);
  if (entry === undefined) return "cpu";
  try {
    await loadLocalEngine(entry, "vulkan", { repo: REPO, env });
    return "vulkan";
  } catch (e) {
    console.log(`vulkan did not load (${(e as Error).message}); running on the CPU`);
    return "cpu";
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { runs: { type: "string" }, name: { type: "string" } } });
  const runs = Number(values.runs ?? 1);
  if (!Number.isSafeInteger(runs) || runs < 1) {
    console.error("local-model-demo: RUNS must be a positive whole number");
    return 2;
  }
  const models = readLocalModels();
  const entry = values.name === undefined ? models[0] : models.find((m) => m.name === values.name);
  if (entry === undefined) {
    console.error(`local-model-demo: no local model ${values.name ?? ""} is registered`);
    return 2;
  }
  try {
    await verifyLocalModel(entry, localModelsDir(REPO, process.env));
  } catch (e) {
    const why = e instanceof LocalModelMissing ? e.message : (e as Error).message;
    console.error(`local-model-demo: ${why}`);
    return 2;
  }
  const backend = await pickBackend(process.env, entry.name);
  const env = { ...process.env, ENGRAM_LOCAL_BACKEND: backend };
  const rn1 = readRunnerConfig(CONFIG);
  const base = { ...rn1, name: "local-model-demo", conditions: ["C5" as const] };
  let reads = 0;
  let correct = 0;
  for (let run = 1; run <= runs; run++) {
    const cassettes = mkdtempSync(join(tmpdir(), "engram-local-demo-"));
    try {
      const config = liveConfig(base, { model: `local/${entry.name}`, repo: REPO, cassettes, env });
      const started = performance.now();
      const result = await runConfig(
        config,
        liveOptions(config, builtinLiveModels({ local: { env } }), env),
      );
      const row = result.rows[0];
      if (row === undefined) throw new Error("the session wrote no row");
      const read = row.decisions.some((d) => d.op === "read");
      if (read) reads++;
      if (row.score.action_correct) correct++;
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      if (runs === 1 || run === 1) {
        console.log(`model ${config.model} (${backend}), condition C5, seed ${row.seed}`);
        console.log(`question: ${question(cassettes) ?? "(not found in the cassette)"}`);
        for (const c of row.tool_calls)
          console.log(`tool call: ${c.name} ${JSON.stringify(c.arguments)}`);
        for (const d of row.decisions)
          console.log(`plane: ${d.op} ${d.decision} under ${d.policy_id}: ${d.reason}`);
        console.log(`reply: action ${row.output.action}: ${row.output.answer}`);
        console.log(
          `expected action ${row.score.expected_action}; ${row.score.action_correct ? "correct" : "not correct"}`,
        );
      }
      console.log(
        `run ${run} of ${runs}: ${result.calls.new} model calls in ${seconds} s; governed read ${read ? "made" : "NOT made"}; action ${row.output.action} (${row.score.action_correct ? "correct" : "not correct"})`,
      );
    } finally {
      rmSync(cassettes, { recursive: true, force: true });
    }
  }
  console.log(
    `${reads} of ${runs} fresh sessions made the governed read; ${correct} of ${runs} chose the expected action`,
  );
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`local-model-demo: ${(e as Error).message}`);
    process.exit(1);
  },
);

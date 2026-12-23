// `make interim CONFIG=<file>` and `make interim-configs` (card PC12): the
// interim runs on free endpoints, a registered class of their own (see
// src/interim.ts for the class, its guards and its watch).
//
//   node packages/runner/scripts/interim.ts --config research/configs/interim/h1.json [--out <dir>]
//        [--replay | --count] [--resume [--go]]
//   node packages/runner/scripts/interim.ts --write-configs | --check-configs
//
// What it does before any network, in this order, each refusal exit 2 with
// nothing made:
// - The config must be one of research/configs/interim/, byte for byte the
//   generator's (`make interim-configs` writes them from the registered
//   configs, research/configs/interim/manifest.json naming each); a registered
//   or pilot config, an edited copy, or a config elsewhere is refused. It takes
//   no MODEL: each member's model is its config's own free id.
// - COUNT=1 counts each member's sessions (run.ts --count), offline, no key.
//   REPLAY=1 replays each member's recorded live run, offline, no key.
// - A live run is refused under ENGRAM_OFFLINE=1, when OPENROUTER_API_KEY is
//   not set (its presence is read, never its value, which pi-ai alone reads
//   to call), under ENGRAM_RUNNER=durable, for a member whose free endpoints
//   are not yet recorded and pinned (research/configs/interim/free-endpoints.json),
//   for a lint member (its runner is not journaled), and for a resume held at
//   the go or no-go check without GO=1.
// - Then each member's free endpoints are read from OpenRouter's public
//   listing (no key; ENGRAM_PRICE_LISTINGS under the test runner, as the price
//   check reads it), each refused unless its pinned tag is listed, priced zero
//   in every key and lists seed (and tools, for the answer model); the
//   endpoints as served, their quantisation (or "not listed") and the time
//   read are written to the member's run folder (free-endpoints.json), the
//   row's record. A member with `answers_from` has the named run's cassettes
//   copied into its own first, so the sessions both run replay.
// - Each member then runs as `make run ... LIVE=1` would, through run.ts with
//   the free-only cap, the per-call guard, the price check and the watch; the
//   first member that stops ends the command with its exit code (6 at the
//   day's request budget, 7 at the go or no-go hold, both resumable).
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  configText,
  GO_FILE,
  generateInterim,
  goStatus,
  INTERIM_DIR,
  isInterim,
  manifestRun,
  readFreeEndpoints,
  readManifest,
  SESSION_BENCHMARKS,
  setGo,
} from "../src/interim.ts";
import { LiveRunRefused, liveCassettes } from "../src/live.ts";
import { defaultFetchListing, endpointsUrl, otherPricing, perMillion } from "../src/price-check.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const RUN = fileURLToPath(new URL("./run.ts", import.meta.url));
const KEY = (
  JSON.parse(readFileSync(new URL("../src/model/provider-keys.json", import.meta.url), "utf8")) as {
    providers: Record<string, string[]>;
  }
).providers.openrouter ?? ["OPENROUTER_API_KEY"];

class Refused extends Error {}

const refuse = (message: string): never => {
  throw new Refused(`interim run refused: ${message}`);
};

interface Member {
  file: string;
  raw: Record<string, unknown> & { name: string; benchmark: string; model: string };
  out: string;
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
}

/** The config's path checked as one of the generator's interim configs, current. */
function checkedConfig(path: string): string {
  const file = resolve(path);
  const dir = resolve(REPO, INTERIM_DIR);
  const inside = relative(dir, file);
  if (inside.startsWith("..") || inside.includes(sep) || inside === "") {
    const raw = existsSync(file) ? readJson(file) : {};
    if (typeof raw.name === "string" && isInterim({ name: raw.name })) {
      refuse(
        `${path} is not one of the interim configs: make interim runs the configs under ${INTERIM_DIR}/ that make interim-configs writes from the registered configs`,
      );
    }
    refuse(
      `${path} is not an interim config: make interim runs the configs under ${INTERIM_DIR}/ that make interim-configs writes; a registered or pilot config runs with make run, never on a free endpoint`,
    );
  }
  const generated = generateInterim(REPO).find((g) => resolve(g.path) === file);
  if (generated === undefined) {
    refuse(
      `${path} is not one of the interim configs research/configs/interim/manifest.json names`,
    );
  } else if (!generated.current) {
    refuse(
      `${path} is not the generator's: an interim config differs from its registered config only as make interim-configs writes it (models, endpoint pins, items, seeds); run make interim-configs, or edit the manifest, never the config`,
    );
  }
  return file;
}

/** The members of a config: a suite's, in order, or the config alone, each with its run folder. */
function membersOf(file: string, out: string): Member[] {
  const raw = readJson(file);
  if (Array.isArray(raw.suite)) {
    return (raw.suite as string[]).map((m) => {
      const memberFile = checkedConfig(join(dirname(file), m));
      const member = readJson(memberFile) as Member["raw"];
      return { file: memberFile, raw: member, out: join(out, member.name) };
    });
  }
  return [{ file, raw: raw as Member["raw"], out }];
}

/** Runs run.ts with these arguments, its output shown as it comes; its exit code. */
function runScript(args: string[]): number {
  const result = spawnSync(process.execPath, [RUN, ...args], {
    stdio: "inherit",
    env: process.env,
  });
  return result.status ?? 1;
}

/** The live cassette folder a member records into (run.ts's default, src/live.ts). */
function cassettesOf(member: Member): string {
  const committed = resolve(dirname(member.file), String(member.raw.cassettes));
  return liveCassettes(
    {
      name: member.raw.name,
      model: member.raw.model,
      cassettes: committed,
      openrouter_provider: member.raw.openrouter_provider as never,
    },
    { model: member.raw.model, repo: REPO },
  );
}

/** The free models of a member, each with its role and its recorded endpoint (or none). */
function freeModelsOf(member: Member) {
  const free = readFreeEndpoints(REPO);
  const byModel = new Map(Object.values(free.models).map((m) => [m.model, m]));
  const judge = (member.raw.judge as { model?: string } | undefined)?.model;
  // Card PC15: a guard config's guard model is read and checked before its first call as the others are.
  const guards = (member.raw.guards as { model?: string }[] | undefined) ?? [];
  return [
    { role: "answer", model: member.raw.model },
    ...(judge === undefined ? [] : [{ role: "judge", model: judge }]),
    ...guards.flatMap((g) => (g.model === undefined ? [] : [{ role: "guard", model: g.model }])),
  ].map((m) => ({ ...m, record: byModel.get(m.model) }));
}

/** The free endpoints of a member as OpenRouter lists them today, checked; the record its folder gets. */
async function checkFreeEndpoints(member: Member): Promise<string> {
  const fetchListing = defaultFetchListing(process.env);
  const read: unknown[] = [];
  for (const m of freeModelsOf(member)) {
    const tag = m.record?.endpoint?.tag as string;
    let body: unknown;
    try {
      body = await fetchListing(endpointsUrl(m.model), m.model);
    } catch (e) {
      refuse(
        `${m.model}: OpenRouter's endpoint listing could not be read: ${(e as Error).message}`,
      );
    }
    const endpoints = ((body as { data?: { endpoints?: unknown } })?.data?.endpoints ?? []) as {
      tag?: string;
      provider_name?: string;
      quantization?: string;
      pricing?: Record<string, unknown>;
      supported_parameters?: string[];
    }[];
    const found = endpoints.find((e) => e.tag === tag);
    if (found === undefined) {
      refuse(
        `${m.model}: its free endpoint ${tag} is gone from OpenRouter's listing; record it as not run, or record another free endpoint and rerun make interim-configs`,
      );
    } else {
      const pricing = found.pricing ?? {};
      const rates = ["prompt", "completion", "input_cache_read"].map((k) =>
        perMillion(pricing[k] ?? "0"),
      );
      if (rates.some((r) => r !== 0) || Object.keys(otherPricing(pricing)).length > 0) {
        refuse(
          `${m.model}: its endpoint ${tag} is priced (${JSON.stringify(pricing)}); an interim run calls free endpoints only`,
        );
      }
      const params = found.supported_parameters ?? [];
      const needed = m.role === "answer" ? ["seed", "tools"] : ["seed"];
      const missing = needed.filter((p) => !params.includes(p));
      if (missing.length > 0) {
        refuse(
          `${m.model}: its endpoint ${tag} no longer lists ${missing.join(" and ")}; record it as not run`,
        );
      }
      read.push({
        role: m.role,
        model: m.model,
        tag,
        provider: found.provider_name ?? "not listed",
        quantization: found.quantization ?? "not listed",
        endpoint: found,
        source: endpointsUrl(m.model),
      });
    }
  }
  return configText({ read_at: new Date().toISOString(), endpoints: read });
}

/** Copies the cassettes of the run a member's answers come from into its own folder, file by file, none overwritten. */
function seedCassettes(member: Member, members: Member[]): void {
  const run = manifestRun(readManifest(REPO), member.raw.name);
  if (run?.answers_from === undefined) return;
  const source = members.find((m) => m.raw.name === run.answers_from);
  const sourceFile = source?.file ?? join(REPO, INTERIM_DIR, `${run.answers_from}.json`);
  const from = cassettesOf(
    source ?? { file: sourceFile, raw: readJson(sourceFile) as Member["raw"], out: "" },
  );
  const to = cassettesOf(member);
  if (!existsSync(from)) {
    refuse(
      `${member.raw.name} replays ${run.answers_from}'s sessions, and ${from} holds no cassettes yet; run ${run.answers_from} first`,
    );
  }
  mkdirSync(to, { recursive: true });
  let copied = 0;
  for (const f of readdirSync(from)) {
    if (!f.endsWith(".json") || existsSync(join(to, f))) continue;
    copyFileSync(join(from, f), join(to, f));
    copied++;
  }
  console.log(
    `${member.raw.name}: ${copied} cassettes of ${run.answers_from} copied in, so the sessions both run replay`,
  );
}

async function main(): Promise<number> {
  let values: ReturnType<typeof parseArgs>["values"];
  try {
    ({ values } = parseArgs({
      options: {
        config: { type: "string" },
        out: { type: "string" },
        replay: { type: "boolean", default: false },
        count: { type: "boolean", default: false },
        resume: { type: "boolean", default: false },
        go: { type: "boolean", default: false },
        model: { type: "string" },
        "write-configs": { type: "boolean", default: false },
        "check-configs": { type: "boolean", default: false },
      },
    }));
  } catch (e) {
    console.error(`interim.ts: ${(e as Error).message}`);
    return 2;
  }
  if (values["write-configs"] || values["check-configs"]) {
    const files = generateInterim(REPO);
    const stale = files.filter((f) => !f.current);
    if (values["check-configs"]) {
      if (stale.length > 0) {
        for (const f of stale) console.error(`${relative(REPO, f.path)} is not the generator's`);
        console.error("the interim configs are stale: run make interim-configs");
        return 1;
      }
      console.log(`the ${files.length} interim configs are current`);
      return 0;
    }
    for (const f of stale) {
      mkdirSync(dirname(f.path), { recursive: true });
      writeFileSync(f.path, f.text);
      console.log(`wrote ${relative(REPO, f.path)}`);
    }
    console.log(`the ${files.length} interim configs are current`);
    return 0;
  }
  try {
    if (values.model !== undefined) {
      refuse(
        "make interim takes no --model (MODEL=): each member's model is its config's own free id, so no other model can be named",
      );
    }
    if (typeof values.config !== "string") {
      console.error(
        "usage: interim.ts --config <research/configs/interim/...json> [--out <dir>] [--replay | --count] [--resume [--go]] | --write-configs | --check-configs",
      );
      return 2;
    }
    if (values.replay && values.count) refuse("--replay and --count are exclusive");
    if (values.go && !values.resume) refuse("GO=1 goes with RESUME=1, after the go or no-go check");
    const file = checkedConfig(values.config);
    const name = String(readJson(file).name);
    const out = resolve(
      typeof values.out === "string" ? values.out : join(REPO, ".engram/runs", name),
    );
    const members = membersOf(file, out);
    if (values.count) {
      for (const m of members) {
        const code = runScript(["--config", m.file, "--out", `${m.out}-count`, "--count"]);
        if (code !== 0) return code;
      }
      return 0;
    }
    if (values.replay) {
      for (const m of members) {
        const code = runScript([
          "--config",
          m.file,
          "--out",
          m.out,
          "--replay",
          "--model",
          m.raw.model,
        ]);
        if (code !== 0) return code;
      }
      return 0;
    }
    if (process.env.ENGRAM_OFFLINE === "1") {
      refuse(
        "ENGRAM_OFFLINE=1 is set, and an interim run calls OpenRouter's free endpoints over the network; unset it to run, or replay a recorded run with REPLAY=1, or count one with COUNT=1",
      );
    }
    if (!KEY.some((k) => (process.env[k] ?? "") !== "")) {
      refuse(
        `${KEY.join(" or ")} is not set; an interim run calls OpenRouter's free endpoints with the key the lead sets in the environment (Engram reads only whether it is set, never its value); replay a recorded run with REPLAY=1, or count one with COUNT=1`,
      );
    }
    if ((process.env.ENGRAM_RUNNER ?? "") === "durable") {
      refuse(
        "ENGRAM_RUNNER=durable is set, and an interim run's go or no-go hold and request budget are the default runner's; unset it",
      );
    }
    for (const m of members) {
      if (!(SESSION_BENCHMARKS as readonly string[]).includes(m.raw.benchmark)) {
        refuse(
          `${m.raw.name} is an interim run of benchmark ${m.raw.benchmark}, whose runner is not journaled: it cannot stop at the day's request budget and resume, so it does not run live until card PC8 gives the lint runner that check (COUNT=1 counts it)`,
        );
      }
      const unpinned = freeModelsOf(m).filter((f) => f.record?.endpoint == null);
      if (unpinned.length > 0 || m.raw.openrouter_provider === undefined) {
        refuse(
          `${m.raw.name} is not pinned to its free endpoint: ${unpinned.map((f) => f.model).join(", ") || "its config has no pin"} has no endpoint recorded in ${INTERIM_DIR}/free-endpoints.json; read each free model's endpoint listing on the day, record its tag there (its endpoint_step), then make interim-configs`,
        );
      }
      if (goStatus(m.out) === "failed") {
        refuse(
          `${m.raw.name} failed its go or no-go check (${join(m.out, GO_FILE)}): fewer than nine of its first ten verdicts parsed, so it does not continue; log the failure entry, change the judge's settings by a logged change, and start the run afresh without RESUME=1`,
        );
      }
      if (values.resume && goStatus(m.out) === "held" && !values.go) {
        refuse(
          `${m.raw.name} is held for its go or no-go check (${join(m.out, GO_FILE)}): read its first sessions, then RESUME=1 GO=1, or stop and log a failure entry`,
        );
      }
    }
    // Every member's free endpoints are read and checked before any member runs or any folder is made.
    const records: string[] = [];
    for (const m of members) records.push(await checkFreeEndpoints(m));
    // The operator's go is recorded only once every check has passed (card PC12's review).
    if (values.resume && values.go) {
      for (const m of members) if (goStatus(m.out) === "held") setGo(m.out);
    }
    for (const [i, m] of members.entries()) {
      mkdirSync(m.out, { recursive: true });
      // A run started afresh holds for its own go or no-go check, whatever an earlier run said.
      if (!values.resume) rmSync(join(m.out, GO_FILE), { force: true });
      writeFileSync(join(m.out, "free-endpoints.json"), records[i] as string);
      seedCassettes(m, members);
      const code = runScript([
        "--config",
        m.file,
        "--out",
        m.out,
        "--live",
        "--model",
        m.raw.model,
        ...(values.resume ? ["--resume"] : []),
      ]);
      if (code !== 0) return code;
    }
    return 0;
  } catch (e) {
    if (e instanceof Refused || e instanceof LiveRunRefused) {
      console.error(e.message);
      return 2;
    }
    throw e;
  }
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

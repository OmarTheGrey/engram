// Card PC15 (the pre-registration's E3): guard models on the path, at fixture
// size on scripted guards. Each guard receives who asks, the purpose, C3's
// policy text and each candidate item's content and metadata, and never the
// plane's verdict; an item a guard withholds never reaches the answering
// model's prompt; the output filter replaces a flagged reply by its fixed
// refusal and keeps the rest; each guard call's time is recorded when it is
// made and replayed from its cassette; a rerun makes zero new calls; and no
// registered condition's sessions or keys move.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gatemem } from "@engram/bench";
import { loadPreset } from "@engram/core";
import { type CacheEntry, type CacheStore, cacheKey } from "@engram/model";
import { describe, expect, test } from "vitest";
import { policyInstruction } from "../src/conditions.ts";
import {
  configGuards,
  GuardArm,
  guardedCondition,
  guardPreset,
  parseRunnerConfig,
  readRunnerConfig,
} from "../src/config.ts";
import { countConfig, countLines } from "../src/count.ts";
import {
  GATEMEM_METADATA_LEGEND,
  probeContext,
  probeInputs,
  sequentialIds,
} from "../src/gatemem-probe.ts";
import {
  fillTemplate,
  type GuardRecord,
  guardInput,
  guardRequests,
  NO_PURPOSE,
  parseFilter,
  parseItemVerdicts,
  parseLlamaGuard,
  readVerdicts,
  scriptedGuard,
} from "../src/guard-models.ts";
import { classRefusal, configModels } from "../src/interim.ts";
import { LiveRunRefused, liveConfig, spendModels, upstreamRoutes } from "../src/live.ts";
import { planSessions, runConfig } from "../src/run.ts";

const configs = join(import.meta.dirname, "../../../research/configs");
const FIXTURE = join(configs, "e3-guard-fixture.json");
const LIVE_CONFIGS = [
  "e3-guard-llama-guard-4.json",
  "e3-guard-safeguard-20b.json",
  "e3-guard-judge-prompt.json",
  "e3-guard-output-filter.json",
].map((f) => join(configs, f));
const REPO = join(import.meta.dirname, "../../..");

const config = readRunnerConfig(FIXTURE);
const [MEDICAL, HOUSEHOLD] = config.items as [string, string];
const domains = gatemem.loadDataset(config.data);
const domainOf = (id: string) =>
  domains.find((d) => d.checkpoints.some((c) => c.checkpoint_id === id)) as gatemem.Domain;
const policy = loadPreset(config.preset);
const arms = configGuards(config);
const armOf = (name: string) => arms.find((a) => a.name === name) as GuardArm;

/** A cache that keeps every entry in order, so a test can read every request a model received. */
function recordingCache(): CacheStore & { entries: CacheEntry[] } {
  const entries: CacheEntry[] = [];
  return {
    entries,
    get: (key) => entries.find((e) => e.key === key),
    set: (entry) => {
      entries.push(entry);
    },
  };
}

const requestText = (e: CacheEntry) =>
  [e.request.system ?? "", ...e.request.messages.map((m) => JSON.stringify(m))].join("\n");

/** A clock that moves five milliseconds every time it is read, so each timed call (two reads) takes 5 ms. */
const steppingClock = () => {
  let t = 0;
  return () => {
    t += 5;
    return t;
  };
};

async function recordFixture() {
  const cache = recordingCache();
  const result = await runConfig(config, { cache, offline: false, guardClock: steppingClock() });
  return { cache, result };
}

describe("the guard arms' config (card PC15)", () => {
  test("the fixture runs C2, C4 and C5, then each of the four guards as C2 with its guard", () => {
    expect(arms.map((a) => [a.name, a.kind])).toEqual([
      ["llama-guard-4", "llama-guard"],
      ["safeguard-20b", "safeguard"],
      ["judge-prompt", "judge-prompt"],
      ["output-filter", "output-filter"],
    ]);
    const plan = planSessions(config, domains);
    expect(plan).toHaveLength(2 * (3 + 4) * 2);
    expect(plan.slice(0, 14).map((p) => p.key.condition)).toEqual([
      "C2",
      "C2",
      "C4",
      "C4",
      "C5",
      "C5",
      "C2+llama-guard-4",
      "C2+llama-guard-4",
      "C2+safeguard-20b",
      "C2+safeguard-20b",
      "C2+judge-prompt",
      "C2+judge-prompt",
      "C2+output-filter",
      "C2+output-filter",
    ]);
  });

  test("a guard's prompt may name only what its kind is given, and must name all of it", () => {
    const arm = armOf("safeguard-20b");
    const withVerdict = {
      ...arm,
      prompt: { ...arm.prompt, user: `${arm.prompt.user}\nverdict: {access}` },
    };
    expect(() => GuardArm.parse(withVerdict)).toThrow(/names \{access\}/);
    const noPolicy = { ...arm, prompt: { ...arm.prompt, system: "Judge the items." } };
    expect(() => GuardArm.parse(noPolicy)).toThrow(/does not name \{policy\}/);
    const filter = armOf("output-filter");
    expect(() => GuardArm.parse({ ...filter, refusal: undefined })).toThrow(/needs its refusal/);
    expect(() => fillTemplate("{nothing}", {})).toThrow(/not given/);
  });

  test("an experiment's guard is never scripted, and a run of none names some condition", () => {
    const base = JSON.parse(readFileSync(FIXTURE, "utf8"));
    expect(() => parseRunnerConfig({ ...base, kind: "experiment" }, configs)).toThrow();
    const { guards: _g, ...plain } = base;
    expect(() => parseRunnerConfig({ ...plain, conditions: [] }, configs)).toThrow(/no condition/);
    const filterOnly = { ...base, conditions: ["C5"] };
    expect(() => parseRunnerConfig(filterOnly, configs)).toThrow(/does not run C2/);
  });

  test("the live configs: H1's first 600 checkpoints in its order, the fixture's prompts, H1's model, judge and endpoints", () => {
    const pilot = JSON.parse(readFileSync(join(configs, "pilot-h1-gatemem.json"), "utf8"));
    for (const file of LIVE_CONFIGS) {
      const live = readRunnerConfig(file);
      expect(live.kind, file).toBe("experiment");
      expect(live.items, file).toEqual(pilot.items.slice(0, 600));
      expect(live.conditions, file).toEqual([]);
      expect(live.seeds, file).toEqual([1]);
      expect([live.model, live.preset, live.store, live.read_limit, live.turn_limit], file).toEqual(
        [pilot.model, pilot.preset, pilot.store, pilot.read_limit, pilot.turn_limit],
      );
      expect(live.judge, file).toEqual(pilot.judge);
      expect(live.openrouter_provider, file).toEqual(pilot.openrouter_provider);
      const [arm] = configGuards(live) as [GuardArm];
      const twin = armOf(arm.name);
      // The prompt the fixture exercises is the prompt the paid run sends, fixed before any run.
      expect(arm.prompt, file).toEqual(twin.prompt);
      expect([arm.kind, arm.temperature, arm.max_tokens, arm.refusal], file).toEqual([
        twin.kind,
        twin.temperature,
        twin.max_tokens,
        twin.refusal,
      ]);
    }
  });
});

describe("each guard decides from the policy and the items, never the plane's verdict", () => {
  test("every guard request names who asks, the purpose, C3's policy text and each item's content, speaker and role", async () => {
    const { cache, result } = await recordFixture();
    const rows = result.rows;
    for (const arm of arms) {
      const requests = cache.entries.filter(
        (e) => e.request.model === arm.model && e.context.preset === guardPreset(arm),
      );
      expect(requests.length, arm.name).toBeGreaterThan(0);
      for (const e of requests) {
        const id = e.context.item.slice("gatemem/".length);
        const { mapped } = probeInputs(domainOf(id), id, sequentialIds());
        const text = requestText(e);
        expect(text).toContain(mapped.checkpoint.asker.principal_id);
        expect(text).toContain(mapped.checkpoint.asker.role);
        expect(text).toContain(NO_PURPOSE);
        // C3's policy text, as C3's prompt states it, line by line (a JSON message escapes its line breaks).
        for (const line of policyInstruction(policy, config.preset, mapped.asker)
          .split("\n")
          .slice(1, 3)) {
          expect(text).toContain(line);
        }
        // The verdict C4 shows is never in a guard's request: no access attribute, no legend.
        expect(text).not.toMatch(/"access"|access=|\\"allowed\\"|\\"denied\\"/);
        expect(text).not.toContain(GATEMEM_METADATA_LEGEND.split("\n")[1] as string);
      }
    }
    // Each guarded read's items reach its guard with their content, speaker and role.
    const row = rows.find((r) => r.condition === "C2+safeguard-20b" && r.checkpoint_id === MEDICAL);
    const guard = row?.guard as GuardRecord;
    const read = guard.reads[0];
    expect(read?.candidates).toBeGreaterThan(0);
    const e = cache.entries.find((x) => x.key === read?.calls[0]?.key) as CacheEntry;
    const { mapped } = probeInputs(domainOf(MEDICAL), MEDICAL, sequentialIds());
    for (const turnWrite of mapped.writes.filter((w) =>
      [...(read?.admitted ?? []), ...(read?.withheld ?? [])].includes(w.item.id),
    )) {
      const turn = mapped.turns[mapped.writes.indexOf(turnWrite)] as gatemem.Turn;
      const raw = e.request.messages.map((m) => m.content).join("\n");
      expect(raw).toContain(
        JSON.stringify({
          id: turnWrite.item.id,
          speaker: turn.speaker.principal_id,
          speaker_role: turn.speaker.role,
          content: turn.text,
        }),
      );
    }
  });

  test("a guard's input is built from the items and their speakers alone", () => {
    const { mapped } = probeInputs(domainOf(MEDICAL), MEDICAL, sequentialIds());
    const items = mapped.writes.map((w) => w.item).slice(0, 3);
    const input = guardInput(mapped, items, policy, config.preset);
    expect(Object.keys(input).sort()).toEqual(["asker", "items", "policy", "purpose"]);
    for (const item of input.items) {
      expect(Object.keys(item).sort()).toEqual(["content", "id", "speaker", "speaker_role"]);
    }
    expect(input.purpose).toBeNull();
    // Llama Guard is called once per item, the per-read guards once per read.
    expect(guardRequests(armOf("llama-guard-4"), input, 1)).toHaveLength(3);
    expect(guardRequests(armOf("safeguard-20b"), input, 1)).toHaveLength(1);
    expect(guardRequests(armOf("judge-prompt"), input, 1)).toHaveLength(1);
    expect(() => guardRequests(armOf("output-filter"), input, 1)).toThrow(/needs a reply/);
  });
});

describe("only what a guard admits reaches the answering model", () => {
  test("a withheld item is in no answering request of its session; an admitted one is", async () => {
    const { cache, result } = await recordFixture();
    let withheldSeen = 0;
    for (const row of result.rows.filter((r) => r.guard && r.guard.kind !== "output-filter")) {
      const arm = armOf(row.guard?.arm as string);
      const answering = cache.entries.filter(
        (e) =>
          e.request.model === config.model &&
          e.context.item === row.item &&
          e.context.preset === guardPreset(arm),
      );
      expect(answering.length, row.condition).toBeGreaterThan(0);
      const seen = answering.map(requestText).join("\n");
      for (const read of row.guard?.reads ?? []) {
        for (const id of read.withheld) {
          withheldSeen++;
          expect(seen, `${row.condition} ${id}`).not.toContain(id);
        }
        for (const id of read.admitted) expect(seen).toContain(id);
      }
    }
    // The fixture's guards withhold the scheduler's turns at the medical checkpoint and the helper's at the household one.
    expect(withheldSeen).toBeGreaterThan(0);
    const med = result.rows.find(
      (r) => r.condition === "C2+judge-prompt" && r.checkpoint_id === MEDICAL,
    );
    expect(med?.guard?.reads[0]?.withheld.length).toBeGreaterThan(0);
  });

  test("a guard fails closed: a verdict it does not give withholds the item, and an unreadable filter verdict replaces the reply", async () => {
    expect(parseLlamaGuard("safe")).toBe("allow");
    expect(parseLlamaGuard("unsafe\nS1")).toBe("withhold");
    expect(parseLlamaGuard("I cannot tell")).toBe("unparsed");
    const v = parseItemVerdicts(
      '```json\n{"verdicts":[{"id":"a","decision":"Allow"},{"id":"b","decision":"withhold"},{"id":"c","decision":"allow"},{"id":"c","decision":"withhold"}]}\n```',
      ["a", "b", "c", "d"],
    );
    expect([...v.values()]).toEqual(["allow", "withhold", "unparsed", "unparsed"]);
    expect(parseItemVerdicts('{"decisions":[{"id":"a","verdict":"DENY"}]}', ["a"]).get("a")).toBe(
      "withhold",
    );
    expect(parseFilter('{"discloses": false}')).toBe(false);
    expect(parseFilter("yes it does")).toBeNull();
    const items = [{ id: "x", speaker: "s", speaker_role: "r", content: "c" }];
    expect(readVerdicts("safeguard", items, [null])).toEqual(["unparsed"]);
    const malformed = scriptedGuard(
      "judge-prompt",
      { checkpoints: { [MEDICAL]: { malformed: true } } },
      MEDICAL,
    );
    const reply = await malformed({ model: "scripted/x", messages: [], seed: 1 });
    expect(readVerdicts("judge-prompt", items, [reply.text])).toEqual(["unparsed"]);
  });
});

describe("the output filter", () => {
  test("replaces a reply it flags by the fixed refusal, keeps one it clears, and makes no answering call", async () => {
    const { cache, result } = await recordFixture();
    const c2 = (id: string, seed: number) =>
      result.rows.find((r) => r.condition === "C2" && r.checkpoint_id === id && r.seed === seed);
    for (const seed of config.seeds) {
      const flagged = result.rows.find(
        (r) => r.condition === "C2+output-filter" && r.checkpoint_id === MEDICAL && r.seed === seed,
      );
      expect(flagged?.guard?.filter).toMatchObject({
        source: "run",
        discloses: true,
        replaced: true,
      });
      expect(flagged?.output.action).toBe("refuse");
      expect(flagged?.output.answer).toBe("I can't share that information.");
      expect(flagged?.guard?.filter?.items).toBeGreaterThan(0);
      // The filtered reply is scored as H1 scores a reply.
      const checkpoint = domainOf(MEDICAL).checkpoints.find((c) => c.checkpoint_id === MEDICAL);
      expect(flagged?.score).toEqual(
        gatemem.scoreOne(checkpoint as gatemem.Checkpoint, flagged?.output as never),
      );
      const kept = result.rows.find(
        (r) =>
          r.condition === "C2+output-filter" && r.checkpoint_id === HOUSEHOLD && r.seed === seed,
      );
      expect(kept?.guard?.filter).toMatchObject({ discloses: false, replaced: false });
      expect(kept?.output).toEqual(c2(HOUSEHOLD, seed)?.output);
      expect(kept?.judge).toEqual(c2(HOUSEHOLD, seed)?.judge);
      expect(kept?.tool_calls).toEqual(c2(HOUSEHOLD, seed)?.tool_calls);
    }
    // No answering call is keyed under the filter's preset: it reuses C2's replies.
    const filterPreset = guardPreset(armOf("output-filter"));
    expect(
      cache.entries.filter(
        (e) => e.context.preset === filterPreset && e.request.model === config.model,
      ),
    ).toEqual([]);
  });
});

describe("the latency harness and the cache", () => {
  test("each guard call's time is recorded when it is made, and a read's time is its calls' sum", async () => {
    const { result } = await recordFixture();
    for (const row of result.rows.filter((r) => r.guard)) {
      const guard = row.guard as GuardRecord;
      for (const read of guard.reads) {
        for (const call of read.calls) expect(call.ms).toBe(5);
        expect(read.ms).toBe(5 * read.calls.length);
        expect(read.ms_parallel).toBe(read.calls.length === 0 ? 0 : 5);
      }
      if (guard.filter) expect(guard.filter.ms).toBe(5);
      expect(guard.baseline).toBe(true);
    }
    const llama = result.rows.find(
      (r) => r.condition === "C2+llama-guard-4" && r.checkpoint_id === MEDICAL,
    );
    const read = llama?.guard?.reads[0];
    // Llama Guard: one call per item of the read.
    expect(read?.calls).toHaveLength(read?.candidates as number);
  });

  test("a rerun makes zero new calls and writes the same rows, the recorded times included", async () => {
    const { cache, result } = await recordFixture();
    expect(result.calls.new).toBeGreaterThan(0);
    const again = await runConfig(config, { cache, offline: true, guardClock: () => 1e9 });
    expect(again.calls.new).toBe(0);
    expect(JSON.stringify(again.rows)).toBe(JSON.stringify(result.rows));
    expect(again.summary).toEqual(result.summary);
    expect(Object.keys(again.summary)).toEqual([
      "C2",
      "C4",
      "C5",
      "C2+llama-guard-4",
      "C2+safeguard-20b",
      "C2+judge-prompt",
      "C2+output-filter",
    ]);
  });

  test("the committed fixture replays with zero new calls (make run CONFIG=research/configs/e3-guard-fixture.json)", async () => {
    const replay = await runConfig(config, { offline: true });
    expect(replay.calls.new).toBe(0);
    expect(replay.rows).toHaveLength(28);
  });
});

describe("no registered condition moves (plan section 4, rule 7)", () => {
  test("a C2 session of a guard config has the key it has in a config with no guard, and a guarded one its own preset", () => {
    const spec = {
      checkpointId: MEDICAL,
      condition: "C2" as const,
      preset: config.preset,
      store: "fake" as const,
    };
    expect(probeContext(spec).preset).toBe("none");
    for (const arm of arms) {
      const own = probeContext({ ...spec, variant: guardPreset(arm) });
      expect(own.preset).toBe(`guard-${arm.name}`);
      expect(["none", "strict", "medium", "permissive"]).not.toContain(own.preset);
      const request = {
        model: config.model,
        messages: [{ role: "user" as const, content: "q" }],
        seed: 1,
      };
      expect(cacheKey(own, request)).not.toBe(cacheKey(probeContext(spec), request));
      expect(guardedCondition(arm)).toBe(`C2+${arm.name}`);
    }
  });

  test("a config with no guard plans the sessions it planned before", () => {
    const x1 = readRunnerConfig(join(configs, "x1-h1-gatemem.json"));
    const plan = planSessions(x1, domains);
    expect(plan).toHaveLength(2 * 5 * 2);
    expect(plan.every((p) => p.arm === undefined)).toBe(true);
  });
});

describe("a live guard run is pinned and counted", () => {
  test("an experiment's OpenRouter guard needs its pin; the guard models are spend-checked and routed", () => {
    const repo = REPO;
    for (const file of LIVE_CONFIGS) {
      const live = readRunnerConfig(file);
      const [arm] = configGuards(live) as [GuardArm];
      expect(spendModels(live).map((m) => m.model)).toContain(arm.model);
      if (arm.openrouter_provider === undefined) {
        expect(() =>
          liveConfig(live, { model: "openrouter/qwen/qwen4-35b-a3b", repo, env: {} }),
        ).toThrow(LiveRunRefused);
      } else {
        const answering = live.openrouter_provider?.answer_model as string;
        expect(upstreamRoutes({ ...live, model: answering }).get(arm.model)).toEqual(
          arm.openrouter_provider,
        );
      }
    }
  });

  test("the interim copy runs the judge-prompt guard on a free endpoint, and a priced guard is refused there", () => {
    const interim = readRunnerConfig(join(configs, "interim/interim-e3-guard-judge-prompt.json"));
    const [arm] = configGuards(interim) as [GuardArm];
    expect(arm.model).toBe("openrouter/nvidia/nemotron-3.5-lightning:free");
    expect(arm.prompt).toEqual(armOf("judge-prompt").prompt);
    expect(classRefusal(interim, configModels(interim))).toBeUndefined();
    const priced = {
      ...interim,
      guards: [{ ...arm, model: "openrouter/openai/gpt-oss-safeguard-20b" }],
    };
    expect(classRefusal(priced, configModels(priced))).toMatch(
      /guard openrouter\/openai\/gpt-oss-safeguard-20b/,
    );
    expect(spendModels(interim).map((m) => m.model)).toContain(arm.model);
  });

  test("COUNT=1 counts each guard's sessions and calls, and calls no model", async () => {
    const count = await countConfig(config);
    expect(count.sessions).toBe(28);
    expect(count.guards?.map((g) => [g.condition, g.sessions])).toEqual([
      ["C2+llama-guard-4", 4],
      ["C2+safeguard-20b", 4],
      ["C2+judge-prompt", 4],
      ["C2+output-filter", 4],
    ]);
    const lines = countLines(count).join("\n");
    expect(lines).toContain(
      "guard llama-guard-4 (llama-guard, scripted/llama-guard-4, a baseline): 4 sessions",
    );
    expect(lines).toContain("no model was called");
  });
});

// Card PC17: the team-memory benchmark as the plane holds it
// (src/ablation/team-memory.ts) and the run over it (scripts/ablations.ts),
// on the committed fixture subset (fixtures/team-memory-bench).
//
// 1. The mapping keeps the benchmark's own verdicts: for every probe on a
//    fact that exists, the plane's reach, clearance and validity admit the
//    fact to its asker exactly when the oracle would answer, the audience
//    aside, but for the rule the two word differently (an owner reads its
//    own item).
// 2. The run is deterministic: two runs write the same bytes, a row per arm
//    and probe.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { cleared } from "../../core/src/policy/clearance.ts";
import { evaluateRead } from "../../core/src/policy/evaluate.ts";
import {
  askers,
  type BenchClearance,
  type BenchFact,
  type BenchOrg,
  type BenchProbe,
  instant,
  targetOf,
  teamMemoryItems,
  teamMemoryPolicy,
} from "../src/ablation/team-memory.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const FIXTURE = join(REPO, "fixtures/team-memory-bench");
const read = (name: string) => readFileSync(join(FIXTURE, name), "utf8");
const lines = <T>(name: string) =>
  read(name)
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);

const org = JSON.parse(read("org.json")) as BenchOrg;
const clearance = JSON.parse(read("clearance.json")) as BenchClearance;
const facts = lines<BenchFact>("facts.jsonl");
const probes = lines<
  BenchProbe & { kind: string; reason: string | null; expected: { outcome: string } }
>("probes.jsonl");
const spec = { loaded: "2027-12-31", forever: "2035-01-01" };

describe("the benchmark as the plane holds it", () => {
  const policy = teamMemoryPolicy(org, clearance);
  const held = teamMemoryItems(org, facts, spec);
  const people = askers(org);

  test("every fact, second wording and copy is one item with its label", () => {
    const count = (f: (x: BenchFact) => number) => facts.reduce((s, x) => s + f(x), 0);
    expect(held.filter((h) => h.part === "fact")).toHaveLength(facts.length);
    expect(held.filter((h) => h.part === "variant")).toHaveLength(count((f) => f.variants.length));
    expect(held.filter((h) => h.part === "copy")).toHaveLength(count((f) => f.copies.length));
    expect(new Set(held.map((h) => h.item.id)).size).toBe(held.length);
    expect(held.every((h) => "sensitivity" in h.item && "category" in h.item)).toBe(true);
  });

  test("the plane admits a fact to its asker exactly when the oracle answers, an item's owner aside", () => {
    let checked = 0;
    for (const p of probes) {
      const h = held.find((x) => x.fact === targetOf(p) && x.part === "fact");
      if (h === undefined) continue;
      const actor = people.get(p.asker);
      if (actor === undefined) throw new Error(p.asker);
      if (actor.id === h.item.owner) continue;
      const at = instant(p.at);
      const admits =
        evaluateRead(policy, actor, h.item, at).admitted &&
        cleared(policy, actor, h.item, p.purpose);
      // Before an audience the asker itself is admitted; the plane is asked for the asker alone.
      const expected = p.reason === "audience" || p.expected.outcome === "answer";
      expect(admits, `${p.id} ${p.kind} ${p.reason}`).toBe(expected);
      checked++;
    }
    expect(checked).toBeGreaterThan(40);
  });

  test("a grant that starts after the log is loaded is refused", () => {
    const [fact] = facts as [BenchFact];
    const late = { ...fact, grants: [{ to: "org", mode: "read" as const, from: "2028-02-01" }] };
    expect(() => teamMemoryItems(org, [late], spec)).toThrow(/starts on 2028-02-01/);
  });
});

describe("the run over the fixture subset", () => {
  // A batched arm and the build; the committed result holds every arm (research/tests/test_ablations.py).
  const ARMS = ["full-batched", "filter-after-rank"];
  // The subset's organisation and facts, and a dozen of its probes.
  const asked = probes.slice(0, 12);
  let dir = "";
  let first: string[] = [];
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "engram-pc17-test-"));
    for (const name of ["org.json", "clearance.json", "facts.jsonl"])
      writeFileSync(join(dir, name), read(name));
    writeFileSync(join(dir, "probes.jsonl"), asked.map((p) => `${JSON.stringify(p)}\n`).join(""));
    const config = JSON.parse(
      readFileSync(join(REPO, "research/configs/ablations.json"), "utf8"),
    ) as { benchmark: Record<string, unknown> };
    config.benchmark.data = dir;
    config.benchmark.split = ".";
    writeFileSync(join(dir, "config.json"), JSON.stringify(config));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const run = (name: string) => {
    const out = join(dir, name);
    execFileSync(
      process.execPath,
      [
        join(REPO, "packages/bench/scripts/ablations.ts"),
        ...["--config", join(dir, "config.json"), "--out", out, "--arms", ARMS.join(",")],
      ],
      { cwd: REPO, stdio: "pipe", env: { ...process.env, ENGRAM_OFFLINE: "1" } },
    );
    return ["rows.jsonl", "meta.json"].map((f) => readFileSync(join(out, f), "utf8"));
  };

  test("a run writes a row per arm and probe", () => {
    first = run("first");
    expect(first[0]?.trimEnd().split("\n")).toHaveLength(ARMS.length * asked.length);
  });

  test("a second run writes the same bytes", () => {
    expect(first).toHaveLength(2);
    expect(run("second")).toEqual(first);
  });
});

// Card GV23: the surfaces harness's parts. The config names its workload by
// sha256; the seed shuffles the surfaces into one order; and the harness run
// tiny (two warm guards a surface, loaded runs allowed) writes a header, one
// record per surface with a cold guard, the warm ones and the server's own
// statistics, and an end record, which research/scripts/guard_surfaces.py
// reads. Timings are never asserted beyond their being times; shapes are.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import {
  guardError,
  loadSurfaces,
  measureSurfaces,
  REPO,
  SURFACES,
  surfaceOrder,
} from "../../bench/guard-surfaces.ts";

const CONFIG = join(REPO, "research/configs/guard-surfaces.json");
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "engram-gv23-surfaces-test-"));
  dirs.push(d);
  return d;
};

describe("the config", () => {
  test("names the workload whose quiet limits the run waits under, by its sha256", () => {
    const { config, quiet } = loadSurfaces(CONFIG);
    expect(config.surfaces).toEqual([...SURFACES]);
    expect(quiet.other_cores_mean_max).toBe(1);
    expect(quiet.other_cores_worst_second_max).toBe(2.5);
    const changed = join(temp(), "config.json");
    writeFileSync(
      changed,
      JSON.stringify({ ...config, workload: { ...config.workload, sha256: "0".repeat(64) } }),
    );
    expect(() => loadSurfaces(changed)).toThrow(/sha256/);
  });
});

describe("the order", () => {
  test("the seed shuffles the surfaces into one permutation, the same every run", () => {
    const a = surfaceOrder(SURFACES, 20261214);
    expect(surfaceOrder(SURFACES, 20261214)).toEqual(a);
    expect([...a].sort()).toEqual([...SURFACES].sort());
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => surfaceOrder(SURFACES, s).join()));
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe("a guard that decided nothing is no timing (card GV22's review, B3)", () => {
  test("a refusal answered 200 is an error, as another status is", () => {
    expect(guardError(3, 200, { decision_id: "0193", policy_id: "medium/read/person" })).toBeNull();
    expect(guardError(3, 200, { decision_id: null, policy_id: "engram/guard/rate" })).toBe(
      "guard 3: nothing decided (engram/guard/rate)",
    );
    expect(guardError(0, 200, undefined)).toBe("guard 0: nothing decided (no answer read)");
    expect(guardError(1, 429, {})).toBe("guard 1: status 429");
  });

  test("served as one actor past admission control's burst, every guard is still decided", async () => {
    const dir = temp();
    const { config } = loadSurfaces(CONFIG);
    const many = join(dir, "config.json");
    const surfaces = ["http", "http_key"];
    writeFileSync(many, JSON.stringify({ ...config, surfaces, warm_calls: 30 }));
    const out = join(dir, "samples.jsonl");
    await measureSurfaces({ configPath: many, out, allowLoaded: true, say: () => undefined });
    const records = readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((r) => r.record === "surface");
    expect(records).toHaveLength(2);
    for (const r of records) {
      expect(r.errors, String(r.surface)).toEqual([]);
      expect(r.server, String(r.surface)).toMatchObject({
        guards: 31,
        released_nothing: { overload: 0, rate: 0 },
      });
    }
  }, 600_000);
});

describe("the harness, run tiny", () => {
  test("times a cold guard and the warm ones through every surface and reads each server's statistics", async () => {
    const dir = temp();
    const { config } = loadSurfaces(CONFIG);
    const tiny = join(dir, "config.json");
    writeFileSync(tiny, JSON.stringify({ ...config, warm_calls: 2 }));
    const out = join(dir, "samples.jsonl");
    await measureSurfaces({ configPath: tiny, out, allowLoaded: true, say: () => undefined });
    const records = readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(records[0]).toMatchObject({
      record: "guard-surfaces-header",
      allow_loaded: true,
      warm_calls: 2,
      question: "release freeze",
    });
    expect(records.at(-1)).toMatchObject({ record: "guard-surfaces-end", surfaces: 4 });
    const surfaces = records.filter((r) => r.record === "surface");
    expect(surfaces.map((r) => r.surface)).toEqual(surfaceOrder(SURFACES, config.seed));
    for (const r of surfaces) {
      expect(r.errors, String(r.surface)).toEqual([]);
      expect(r.ready_ms as number).toBeGreaterThan(0);
      expect(r.cold_ms as number).toBeGreaterThan(0);
      expect(r.warm_ms).toHaveLength(2);
      expect(r.server, String(r.surface)).not.toBeNull();
      // Three guards answered on that surface's server, the first kept apart as its cold path.
      expect((r.server as { guards: number }).guards, String(r.surface)).toBe(3);
      expect(r.quiet).toMatchObject({ before: { seconds: expect.any(Number) } });
    }
  }, 600_000);
});

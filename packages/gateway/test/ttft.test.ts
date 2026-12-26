// Card GV36: the time-to-first-token harness, run tiny on loaded-machine
// terms (two pairs a mode, none kept as a result): it writes a header, one
// record per mode with a direct and a gateway time for each pair, and an end
// record, which research/scripts/gateway_ttft.py reads. Timings are never
// asserted beyond their being times; shapes are.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO } from "../../core/bench/guard-surfaces.ts";
import { gatewayFirst, loadTtft, measureTtft, type Timed } from "../bench/ttft.ts";

const CONFIG = join(REPO, "research/configs/gateway-ttft.json");
const dir = mkdtempSync(join(tmpdir(), "engram-gv36-ttft-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("the gateway's time to the first token, as a harness", () => {
  it("draws each pair's order from the seed, the same every run and mixed", () => {
    const { config } = loadTtft(CONFIG);
    const order = gatewayFirst(config.seed, "annotate", config.pairs);
    expect(gatewayFirst(config.seed, "annotate", config.pairs)).toEqual(order);
    expect(gatewayFirst(config.seed, "strict", config.pairs)).not.toEqual(order);
    const share = order.filter(Boolean).length / order.length;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
  });

  it("times each pair through both modes, every request guarded and answered in prose", async () => {
    const { config } = loadTtft(CONFIG);
    const tiny = join(dir, "config.json");
    writeFileSync(
      tiny,
      JSON.stringify({ ...config, pairs: 2, warm_pairs: 1, deadline_ms: 60_000 }),
    );
    const out = join(dir, "samples.jsonl");
    await measureTtft({ configPath: tiny, out, allowLoaded: true, say: () => undefined });
    const records = readFileSync(out, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(records[0]).toMatchObject({
      record: "gateway-ttft-header",
      allow_loaded: true,
      upstream: "scripted",
    });
    expect(records.at(-1)).toMatchObject({ record: "gateway-ttft-end", modes: 2 });
    const modes = records.filter((r) => r.record === "mode");
    expect(modes.map((m) => m.mode)).toEqual(["annotate", "strict"]);
    for (const m of modes) {
      expect(m.errors, String(m.mode)).toEqual([]);
      const pairs = m.pairs as { direct: Timed; gateway: Timed }[];
      expect(pairs).toHaveLength(2);
      for (const p of pairs) {
        expect(p.direct.first_token_ms).toBeGreaterThan(0);
        expect(p.gateway.first_token_ms).toBeGreaterThan(0);
        expect(p.direct.guard).toBeNull();
        expect(p.gateway.guard).toBe("complete");
      }
    }
  }, 600_000);
});

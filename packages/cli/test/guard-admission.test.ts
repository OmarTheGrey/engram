// Card GV22's surfaces in the CLI: --guard-admission is checked, a malformed
// one refused as usage; engram serve starts with the defaults and says so,
// and its refusal reaches `engram guard --server` as its reason and `engram
// guard stats` as its count; engram mcp takes it with --http only; the
// installer never carries it. Temporary homes only.
import { join } from "node:path";
import { Admission, DEFAULT_KEY_LIMITS, KeyLimits } from "@engram/server";
import { describe, expect, it } from "vitest";
import { guardAdmissionOf } from "../src/commands.ts";
import { CARRIED } from "../src/mcp-install.ts";
import { run } from "../src/run.ts";
import { refusalReport } from "../src/serve.ts";
import { cli, NOW, tempDir, testId } from "./helpers.ts";

describe("--guard-admission (card GV22)", () => {
  it("reads off, the defaults and each limit; refuses anything else", () => {
    expect(guardAdmissionOf("off")).toBeUndefined();
    expect(guardAdmissionOf(undefined)?.limits).toEqual({
      queue: 64,
      share: 8,
      rate: { per_second: 10, burst: 20 },
      wait_ms: 1000,
    });
    expect(guardAdmissionOf("8/3,2.5/3,250")?.limits).toEqual({
      queue: 8,
      share: 3,
      rate: { per_second: 2.5, burst: 3 },
      wait_ms: 250,
    });
    expect(guardAdmissionOf("20,2.5,off")?.limits).toEqual({
      queue: 20,
      share: 3,
      rate: { per_second: 2.5, burst: 5 },
      wait_ms: null,
    });
    expect(guardAdmissionOf("8,off,250")?.limits.rate).toBeNull();
    for (const bad of [
      "",
      "on",
      "64",
      "64,10",
      "0,10,1000",
      "1.5,10,1000",
      "64,0,1000",
      "64,10/0,1000",
      "64,10/20/30,1000",
      "64/8/8,10,1000",
      "64/0,10,1000",
      "64,10,0",
      "-1,10,1000",
      "64,10,1000,1",
    ])
      expect(() => guardAdmissionOf(bad), bad).toThrow(/--guard-admission .*: give off, or/);
  });

  it("engram serve refuses a malformed one before it opens anything", async () => {
    const db = join(await tempDir(), "engram.db");
    const r = await cli(["serve", "--insecure-loopback", "--db", db, "--guard-admission", "many"]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/--guard-admission many: give off, or/);
  });

  it("a guard past its actor's rate is answered its reason over --server, and counted", async () => {
    const home = await tempDir();
    const db = join(home, "engram.db");
    const stop = new AbortController();
    const lines: string[] = [];
    let n = 900_000;
    const running = run(
      ["serve", "--insecure-loopback", "--port", "0", "--db", db]
        // One guard, then nothing for hours.
        .concat("--guard-admission", "4,0.0001/1,off"),
      {
        out: (s) => lines.push(s),
        err: (s) => lines.push(s),
        cwd: home,
        home,
        now: () => NOW,
        newId: () => testId(++n),
        env: {},
        nodeVersion: process.versions.node,
        repo: undefined,
        stop: stop.signal,
      },
    );
    let url: string | undefined;
    while (url === undefined) {
      await new Promise((done) => setTimeout(done, 25));
      url = /listening on (\S+)/.exec(lines.join(""))?.[1];
    }
    try {
      expect(lines.join("")).toMatch(
        /guard admission 4 held \(1 an actor\), 0\.0001\/s per actor \(burst 1\)/,
      );
      const guard = ["guard", "release freeze", "--as", "person:dana", "--server", url];
      const first = await cli(guard);
      expect(first.code, first.err).toBe(0);
      expect(first.out).not.toMatch(/nothing decided/);
      const second = await cli(guard);
      expect(second.code, second.err).toBe(0);
      expect(second.out).toMatch(/nothing decided, rule engram\/guard\/rate/);
      expect(second.out).toMatch(/this actor is past its rate/);
      const stats = await cli(["guard", "stats", "--server", url]);
      expect(stats.out, stats.err).toMatch(/overload 0, rate 1/);
    } finally {
      stop.abort();
      expect(await running).toBe(0);
    }
    // Said at the stop too, so a server under --noninterference, which answers no statistics, still says it.
    expect(lines.join("")).toMatch(/refused since it started: 0 guards as an overload, 1 past/);
  });

  it("counts what was refused on stderr, only when it moved, and never whose", () => {
    const said: string[] = [];
    const admission = new Admission(
      { queue: 1, share: 1, rate: { per_second: 1, burst: 1 }, wait_ms: null },
      () => 0,
    );
    const limits = new KeyLimits(DEFAULT_KEY_LIMITS, () => 0);
    const report = refusalReport("engram serve", (s) => said.push(s), admission, limits);
    report();
    expect(said).toEqual([]);
    admission.enter("person:dana");
    admission.enter("person:dana");
    admission.enter("person:eve");
    report();
    report();
    limits.refused = 4;
    report();
    expect(said).toEqual([
      "engram serve: refused since it started: 1 guard as an overload, 1 past an actor's rate or share\n",
      "engram serve: refused since it started: 1 guard as an overload, 1 past an actor's rate or share, 4 API keys past a wrong-key limit\n",
    ]);
    expect(said.join("")).not.toMatch(/dana|eve/);
  });

  it("engram mcp takes it with --http only, and not over --server; an installed entry never carries it", async () => {
    const stdio = await cli(["mcp", "--as", "person:dana", "--guard-admission", "off"]);
    expect(stdio.code).toBe(2);
    expect(stdio.err).toMatch(/--guard-admission applies to --http/);
    const named = await cli(
      ["mcp", "--as", "person:dana", "--http", "0", "--insecure-loopback"].concat(
        "--guard-admission",
        "off",
        "--server",
        "http://127.0.0.1:9",
      ),
    );
    expect(named.code).toBe(2);
    expect(named.err).toMatch(/the named server admits its guards/);
    expect(CARRIED).not.toContain("guard-admission");
  });
});

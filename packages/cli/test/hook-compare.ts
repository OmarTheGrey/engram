// A call asked of the hook's short path, of the full hook and of the hook as
// it decided before card GV59c, for hook-short.test.ts and the four files that
// share out its generated calls (hook-calls-1.test.ts to hook-calls-4.test.ts),
// and the three of the recorded ones (hook-recorded-1.test.ts to -3.test.ts).
//
//   ENGRAM_HOOK_CALLS=<n>  more generated calls;  ENGRAM_HOOK_SEED=<n>  others
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { surelyAnswers } from "@engram/core/no-bypass";
import { afterAll, expect, it } from "vitest";
import { HARNESSES } from "../src/harness-settings.ts";
import { decideCall } from "../src/hook.ts";
import { HOOK_FLAGS } from "../src/hook-scope.ts";
import { harmless } from "../src/hook-short.ts";
import { parse } from "../src/parse.ts";
import { type Call, generated, makePlace, recorded } from "./hook-calls.ts";
import { decide } from "./oracle/hook-at-1eaaf4626.ts";

/** The generated calls, over the four files. */
const CALLS = Number(process.env.ENGRAM_HOOK_CALLS ?? 10_000);
export const SEED = Number(process.env.ENGRAM_HOOK_SEED ?? 20261228);

export const dir = mkdtempSync(join(tmpdir(), "engram-hook-short-"));
export const place = makePlace(dir);
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

export const may = surelyAnswers([process.execPath, dir]);

/** What the oracle and the full hook make of a call, the actor apart, which each builds where it records. */
export const before = (c: Call) => {
  const d = decide(c.args.slice(1), c.text, c);
  return d !== undefined && "found" in d ? { found: d.found, project: d.project } : d;
};
const now = (c: Call) => {
  const { values, positionals } = parse(c.args.slice(1), HOOK_FLAGS, true);
  const harness = HARNESSES.find((h) => h === positionals[0]);
  if (harness === undefined) throw new Error("no harness");
  try {
    return decideCall(harness, values, c.text, c);
  } catch (e) {
    // hookCommand's own catch.
    return {
      deny: {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `engram: the hook failed, so the call is refused: ${(e as Error).message}`,
        },
      },
    };
  }
};

/** Asks all three of every call, and counts what they say. */
export function compare(
  calls: Iterable<Call>,
  short = (c: Call) => harmless(c.args, c.text, c, may),
) {
  const n = { calls: 0, harmless: 0, short: 0, blocked: 0, unread: 0, refused: 0, wrong: 0 };
  const wrong: unknown[] = [];
  for (const c of calls) {
    n.calls++;
    const was = before(c);
    if (was === undefined) n.harmless++;
    else if ("found" in was) was.found.route === "unread" ? n.unread++ : n.blocked++;
    else n.refused++;
    const is = now(c);
    const passed = short(c);
    if (passed) n.short++;
    if (JSON.stringify(is) !== JSON.stringify(was) || (passed && was !== undefined)) {
      n.wrong++;
      if (wrong.length < 3) wrong.push({ call: c, was, is, passed });
    }
  }
  return { n, wrong };
}

/** The `part`th third of the recorded inputs and of the texts the hook's own tests name. */
export function third(part: number) {
  it("lets nothing go on that the full hook stops: recorded inputs and the texts the hook's tests name", () => {
    const { n, wrong } = compare([...recorded(place)].filter((_, i) => i % 3 === part - 1));
    expect(wrong, JSON.stringify(n)).toEqual([]);
    expect(n.calls).toBeGreaterThan(1_000);
    expect(n.blocked).toBeGreaterThan(100);
    expect(n.short).toBeGreaterThan(100);
  }, 300_000);
}

/** The `part`th quarter of the generated calls, each part by a seed of its own. */
export function quarter(part: number) {
  const calls = Math.ceil(CALLS / 4);
  it(`lets nothing go on that the hook stopped, and answers as it did: ${calls} generated calls`, () => {
    const seed = SEED + part;
    const { n, wrong } = compare(generated(place, calls, seed));
    expect(wrong, `seed ${seed}: ${JSON.stringify(n)}`).toEqual([]);
    // The calls are of every kind, and the path is worth having: it takes nearly all that go on.
    expect(n.blocked).toBeGreaterThan(calls / 5);
    if (calls >= 1_000) expect(n.refused).toBeGreaterThan(0);
    expect(n.short).toBeGreaterThan(0.95 * n.harmless);
  }, 900_000);
}

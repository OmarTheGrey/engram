// Card GV35: the pi package's own extension under the Govern profile, in a
// real pi SDK session with a scripted model (the pi extension's harness): the
// recall before each prompt is a guard with a deadline, whatever the model
// asks for, and never an unguarded read. The home, the agent folder and the
// store are temporary and the log is in memory; no network.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { MemoryEvent } from "@engram/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sentToModel, sessionEvents, startSession } from "../../../pi-extension/test/harness.ts";
import engram from "../../src/extension.ts";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const KNOWLEDGE = join(packageRoot, "profiles", "knowledge.yaml");
const FACT = "dana deploys on fridays";

const dirs: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const d of dirs.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** One recorded plane call of a session (the engram.call custom entry). */
interface Call {
  op: string;
  deadline_ms?: number;
  k?: number;
  retrieval?: string;
}

/** Two prompts of one session, then `more`: dana's agent keeps a fact, then she asks about it. */
async function session(
  env: Record<string, string>,
  question = "dana deploys fridays",
  more: readonly string[] = [],
) {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv35-pi-"));
  dirs.push(dir);
  const all: Record<string, string | undefined> = {
    HOME: dir,
    USERPROFILE: dir,
    PI_CODING_AGENT_DIR: join(dir, "agent"),
    ENGRAM_DB_URL: ":memory:",
    ENGRAM_ROOT: join(dir, "memory"),
    ENGRAM_STORE: undefined,
    ENGRAM_POLICY: KNOWLEDGE,
    ENGRAM_OWNER: "dana",
    ENGRAM_AS: undefined,
    ENGRAM_MEMBER: undefined,
    ENGRAM_TWIN_ANSWER: undefined,
    ENGRAM_VOICE: undefined,
    ENGRAM_OPERATOR_KEY: undefined,
    ENGRAM_GUARD: undefined,
    ENGRAM_GUARD_K: undefined,
    ...env,
  };
  for (const [name, value] of Object.entries(all)) vi.stubEnv(name, value);
  const run = await startSession(
    engram,
    [
      {
        toolCall: {
          id: "w1",
          name: "memory_write",
          arguments: { scope: "person:dana", content: FACT },
        },
      },
      { text: "noted" },
      { text: "on fridays" },
      ...more.map(() => ({ text: "ok" })),
    ],
    ["memory_write", "memory_read"],
  );
  try {
    await run.session.prompt("please note this");
    await run.session.prompt(question);
    for (const m of more) await run.session.prompt(m);
    const reads = (sessionEvents(run.sessionManager) as MemoryEvent[]).filter(
      (e) => e.op === "read",
    );
    const calls = run.sessionManager
      .getEntries()
      .flatMap((e) =>
        e.type === "custom" && e.customType === "engram.call"
          ? [(e.data as { step: Call }).step]
          : [],
      );
    return { reads, calls, sent: sentToModel(run.scripted) };
  } finally {
    run.session.dispose();
  }
}

describe("the pi package under the Govern profile (card GV35)", () => {
  it("guards the recall before every prompt, and the admitted memory reaches the model", async () => {
    // The longest deadline, so a loaded machine cannot cut it on the real clock.
    const { reads, calls, sent } = await session({ ENGRAM_GUARD: "60000", ENGRAM_GUARD_K: "3" });
    expect(reads.map((e) => e.item_ids?.length)).toEqual([0, 1]);
    for (const r of reads) expect(r.reason).toMatch(/; guard$/);
    const guards = calls.filter((c) => c.op === "guard");
    expect(guards).toHaveLength(2);
    for (const g of guards) expect(g).toMatchObject({ deadline_ms: 60_000, k: 3 });
    expect(calls.map((c) => c.op)).not.toContain("read");
    expect(sent).toContain(String(reads[1]?.id));
  }, 60_000);

  it("a question asked in the person's own words finds the fact, by the plane's text index", async () => {
    // Without the index a guard matches by the files store's own search,
    // which asks for every word of the prompt in the item, so a real question
    // found nothing (met rehearsing the Knowledge dogfood, card GV35's fix pass).
    const { reads, calls, sent } = await session(
      { ENGRAM_GUARD: "60000" },
      "When does Dana usually do her deploys, please?",
    );
    expect(reads.map((e) => e.item_ids?.length)).toEqual([0, 1]);
    for (const r of reads) expect(r.reason).toMatch(/; guard$/);
    for (const c of calls.filter((g) => g.op === "guard")) expect(c.retrieval).toBe("index");
    expect(sent).toContain(`read_id=\\"${reads[1]?.id}\\"`);
  }, 60_000);

  // The second review's blocking finding: a prompt with no indexed word was
  // answered with everything the person can reach.
  it("a prompt of common words or symbols alone shows the model no memory", async () => {
    const more = ["do it", "and then?", "???", "\u{1F44D}"];
    const { reads, calls, sent } = await session({ ENGRAM_GUARD: "60000" }, "why?", more);
    // Each prompt is guarded, and each guard decided and returned nothing.
    expect(reads.map((e) => e.item_ids?.length)).toEqual([0, 0, 0, 0, 0, 0]);
    for (const r of reads) expect(r.reason).toMatch(/^returned 0 of 0 candidates; .*; guard$/);
    expect(calls.filter((c) => c.op === "guard")).toHaveLength(2 + more.length);
    expect(sent).not.toContain("<engram:memory");
  }, 60_000);

  it("with nothing set guards at the profile's 50 ms: a cut shows less, never an unguarded read", async () => {
    // Every assertion holds whether or not a loaded machine cuts a guard.
    const { reads, calls } = await session({});
    expect(calls.map((c) => c.op)).toContain("write");
    expect(calls.map((c) => c.op)).not.toContain("read");
    for (const g of calls.filter((c) => c.op === "guard")) expect(g.deadline_ms).toBe(50);
    for (const r of reads) expect(r.reason).toMatch(/; guard(;|$)/);
  }, 60_000);

  it("ENGRAM_GUARD=off, or a policy that is not the profile, reads before each prompt as before", async () => {
    const cases: Record<string, string>[] = [{ ENGRAM_GUARD: "off" }, { ENGRAM_POLICY: "medium" }];
    for (const env of cases) {
      const { reads, calls } = await session(env);
      expect(calls.filter((c) => c.op === "read")).toHaveLength(2);
      expect(calls.map((c) => c.op)).not.toContain("guard");
      expect(reads).toHaveLength(2);
      for (const r of reads) expect(r.reason).not.toMatch(/; guard/);
    }
  }, 60_000);
});

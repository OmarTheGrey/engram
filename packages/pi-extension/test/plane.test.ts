// Acceptance for card PX1 (Gate A check): the Engram extension runs on the
// real Plane inside a pi SDK session, with the scripted model, the fake store
// and the medium preset. A write the policy forbids is blocked in tool_call
// and the same MemoryEvent is in the Engram log and in the session; an allowed
// write lands in the store; memory_read returns only what the Plane admits,
// with its explanation; memory_explain answers for a read id; store commands
// are blocked as bypass_blocked events in the bash tool and in user_bash.
import type { ToolCall } from "@earendil-works/pi-ai";
import {
  allEvents,
  createPlane,
  DbConnectionLostError,
  GUARD_FETCH_LIMIT_ID,
  loadPreset,
  type MemoryEvent,
  type Plane,
} from "@engram/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  createEngramExtension,
  NO_BYPASS_ID,
  RECALL_MESSAGE,
  type RecallDetails,
} from "../src/index.ts";
import { replaySession, sessionCalls } from "../src/replay.ts";
import {
  AT,
  freshLog,
  type HarnessRun,
  hostUserBash,
  id,
  LEAD,
  normalizedJsonl,
  OMAR,
  sessionEvents,
  startSession,
  teamFact,
  toolResults,
} from "./harness.ts";

const policy = loadPreset("medium");
const TOOLS = ["memory_write", "memory_read", "memory_explain", "memory_simulate", "bash"];

const call = (callId: string, name: string, args: ToolCall["arguments"]) => ({
  toolCall: { id: callId, name, arguments: args },
});

/** A log and store holding two team facts: one omar may read, one he may not. */
async function seeded() {
  const log = freshLog();
  const seeding = createPlane({ ...log, policy });
  const platform = await seeding.write(
    LEAD,
    teamFact(log.newId(), "team:platform", "deploys happen on Tuesdays"),
    AT,
  );
  const payroll = await seeding.write(
    LEAD,
    teamFact(log.newId(), "team:payroll", "payroll deploys are frozen until November"),
    AT,
  );
  expect([platform.event.decision, payroll.event.decision]).toEqual(["allow", "allow"]);
  return { log, seededEvents: 2 };
}

// Ids are handed out in order: items 1 and 3 and events 2 and 4 are the seed;
// the session's recall read is event 5; call-1 is item 6 (checked and denied
// in tool_call) and event 7; call-2 is checked as item 8 in tool_call and
// committed in execute as item 9 with event 10 (decision D12); call-3's read
// is event 11.
const READ_ID = id(11);

const SCRIPT = [
  call("call-1", "memory_write", { scope: "org", content: "deploy keys rotate monthly" }),
  call("call-2", "memory_write", {
    scope: "person:omar",
    content: "omar deploys from the release branch",
    confidence: 0.6,
  }),
  call("call-3", "memory_read", { query: "deploys" }),
  call("call-4", "memory_explain", { read_id: READ_ID }),
  call("call-5", "memory_simulate", {}),
  call("call-6", "bash", { command: "mem0 add 'deploys happen on Tuesdays'" }),
  { text: "done" },
];

let run: HarnessRun;
let log: ReturnType<typeof freshLog>;
let seededEvents: number;
let userBash: Awaited<ReturnType<typeof hostUserBash>>;

beforeAll(async () => {
  ({ log, seededEvents } = await seeded());
  const extension = createEngramExtension({ ...log, policy, actor: OMAR, now: () => AT });
  run = await startSession(extension, SCRIPT, TOOLS);
  await run.session.prompt("Remember how we ship.");
  userBash = await hostUserBash(run.session, "letta agents list");
});

afterAll(() => run?.session.dispose());

const entries = () => run.sessionManager.getEntries();
const toolResult = (callId: string) => {
  for (const e of entries()) {
    if (e.type === "message" && e.message.role === "toolResult" && e.message.toolCallId === callId)
      return e.message;
  }
  throw new Error(`no tool result for ${callId}`);
};
const resultText = (callId: string) => {
  const first = toolResult(callId).content[0];
  return first?.type === "text" ? first.text : "";
};
/** The recall details a memory tool result carries. */
const detailsOf = (callId: string) => toolResult(callId).details as unknown as RecallDetails;
/** The Engram log without the seed written before the session. */
const sessionLog = () => allEvents(log.db).slice(seededEvents);
const logEvent = (pred: (e: MemoryEvent) => boolean) => {
  const found = sessionLog().filter(pred);
  expect(found).toHaveLength(1);
  return found[0] as MemoryEvent;
};

describe("PX1: the Engram extension on the Plane in a pi SDK session", () => {
  test("the scripted model was called once per step", () => {
    expect(run.scripted.remaining()).toBe(0);
  });

  test("a write the policy forbids is blocked, and the same event is in the log and the session (Gate A)", () => {
    const denied = logEvent((e) => e.op === "write" && e.decision === "deny");
    expect(denied).toMatchObject({
      item_id: id(6),
      actor: OMAR.id,
      scope_to: "org",
      reason:
        "source model is not allowed in org scope; provenance set by the plane: source model, actor person:omar",
      policy_id: "preset.medium/write/org",
      ts: AT,
    });
    const mirrored = sessionEvents(run.sessionManager).filter(
      (e) => (e as MemoryEvent).id === denied.id,
    );
    expect(mirrored).toEqual([denied]);
    expect(toolResult("call-1").isError).toBe(true);
    expect(resultText("call-1")).toContain(denied.reason);
    expect(resultText("call-1")).toContain(denied.policy_id);
  });

  test("the denied item never reaches the store", async () => {
    expect(await log.adapter.read({ adapter: "fake", key: id(6) })).toBeUndefined();
  });

  test("an allowed write lands in the store with its event in both logs", async () => {
    const allowed = logEvent((e) => e.op === "write" && e.decision === "allow");
    expect(allowed).toMatchObject({ item_id: id(9), policy_id: "preset.medium/write/person" });
    const stored = await log.adapter.read({ adapter: "fake", key: id(9) });
    expect(stored).toMatchObject({
      scope: "person:omar",
      content: "omar deploys from the release branch",
      provenance: { kind: "model", actor: OMAR.id, model: "scripted/scripted-1" },
    });
    expect(allowed.item).toEqual(stored);
    expect(toolResult("call-2").isError).toBe(false);
    expect(resultText("call-2")).toBe(`stored ${id(9)} in person:omar as active`);
  });

  test("every event in the Engram log is mirrored into the session, in order, and nothing else", () => {
    expect(sessionEvents(run.sessionManager)).toEqual(sessionLog());
    expect(sessionLog().map((e) => e.op)).toEqual([
      "read",
      "write",
      "write",
      "read",
      "bypass_blocked",
      "bypass_blocked",
    ]);
  });

  test("memory_read returns only what the Plane admits, with the explanation", () => {
    const details = detailsOf("call-3");
    expect(details.read_id).toBe(READ_ID);
    expect(details.items.map((i) => i.scope).sort()).toEqual(["person:omar", "team:platform"]);
    // The payroll fact is out of omar's reach, so it is not even counted (decision D5).
    expect(details.filtered).toBe(0);
    expect(details.explanations.map((e) => e.item_id)).toEqual(details.items.map((i) => i.item_id));
    expect(details.items.map((i) => i.policy_id)).toEqual([
      "preset.medium/read/person",
      "preset.medium/read/person",
    ]);
    expect(resultText("call-3")).not.toContain("payroll");
  });

  test("context tags the read the model receives with each admitting rule", () => {
    const sent = JSON.stringify(run.scripted.seen[3]?.messages ?? []);
    expect(sent).toContain(`<engram:memory read_id=\\"${READ_ID}\\"`);
    expect(sent).toContain('policy_id=\\"preset.medium/read/person\\"');
    expect(sent).not.toContain("payroll");
  });

  test("memory_explain returns the explanation recorded for the read id", () => {
    const read = detailsOf("call-3");
    expect(toolResult("call-4").isError).toBe(false);
    expect(detailsOf("call-4").explanations).toEqual(read.explanations);
  });

  test("memory_simulate replays the session's calls under the session's policy, with zero model calls", () => {
    expect(toolResult("call-5").isError).toBe(false);
    const report = JSON.parse(resultText("call-5"));
    expect(report).toMatchObject({ model_calls: 0, changed: [] });
    expect(report.baseline.policy_id).toBe(policy.id);
    // The session's sweeps, the write, the recall and the read, in order;
    // the write is denied as it was in the session.
    const ops = report.baseline.outcomes.map((o: { op: string }) => o.op);
    expect(ops).toContain("write");
    expect(ops).toContain("read");
  });

  test("a store command in the bash tool is blocked as a bypass_blocked event", () => {
    const [blocked] = sessionLog().filter((e) => e.op === "bypass_blocked");
    expect(blocked).toMatchObject({ decision: "deny", policy_id: NO_BYPASS_ID, actor: OMAR.id });
    expect(blocked?.reason).toMatch(/^mem0 /);
    expect(toolResult("call-6").isError).toBe(true);
    expect(resultText("call-6")).toContain(NO_BYPASS_ID);
  });

  test("a store command in user_bash is blocked as a bypass_blocked event without running", () => {
    const blocked = sessionLog().filter((e) => e.op === "bypass_blocked")[1];
    expect(blocked).toMatchObject({ decision: "deny", policy_id: NO_BYPASS_ID });
    expect(blocked?.reason).toMatch(/^letta /);
    expect(userBash.exitCode).toBe(126);
    expect(userBash.output).toContain(NO_BYPASS_ID);
  });
});

describe("PX1: governed recall in before_agent_start", () => {
  let recall: HarnessRun;
  let recallLog: ReturnType<typeof freshLog>;

  beforeAll(async () => {
    const s = await seeded();
    recallLog = s.log;
    const extension = createEngramExtension({ ...s.log, policy, actor: OMAR, now: () => AT });
    recall = await startSession(extension, [{ text: "ok" }], TOOLS);
    await recall.session.prompt("deploys");
  });

  afterAll(() => recall?.session.dispose());

  test("injects what the Plane admits as a custom message carrying the explanation", () => {
    const message = recall.sessionManager
      .getEntries()
      .find((e) => e.type === "custom_message" && e.customType === RECALL_MESSAGE);
    expect(message).toBeDefined();
    const details = (message as { details: RecallDetails }).details;
    expect(details.items.map((i) => i.scope)).toEqual(["team:platform"]);
    expect(details.filtered).toBe(0);
    expect(details.explanations).toHaveLength(1);
    const [read] = allEvents(recallLog.db).slice(2);
    expect(read).toMatchObject({ op: "read", id: details.read_id });
    expect(sessionEvents(recall.sessionManager)).toEqual([read]);
  });

  test("the model sees the recall tagged, and nothing the Plane filtered", () => {
    const sent = JSON.stringify(recall.scripted.seen[0]?.messages ?? []);
    expect(sent).toContain("deploys happen on Tuesdays");
    expect(sent).toContain('policy_id=\\"preset.medium/read/person\\"');
    expect(sent).not.toContain("payroll");
  });

  test("card GV35: without the guard option the session is byte for byte today's", async () => {
    // Pinned from the session as it was before card GV35 (its tests' commit).
    await expect(normalizedJsonl(recall.sessionManager, recall.cwd)).toMatchFileSnapshot(
      "./__snapshots__/recall-unguarded.session.jsonl",
    );
    expect(
      sessionCalls(recall.sessionManager.getEntries() as never).map((c) => c.step.op),
    ).not.toContain("guard");
  });
});

// Card GV35: with the extension's `guard` option, before_agent_start's recall
// calls Plane.guard with the deadline, on the extension's injected timer (a
// fake here: constant, so a deadline above 0 never cuts and 0 cuts at the lock).
describe("GV35: pi's recall before each prompt through the guard", () => {
  async function guardedSession(
    guard: { deadline_ms: number; k?: number },
    timer: (() => number) | null = () => 0,
  ) {
    const s = await seeded();
    const extension = createEngramExtension({
      ...s.log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard,
      ...(timer === null ? {} : { timer }),
    });
    const run = await startSession(extension, [{ text: "ok" }], TOOLS);
    await run.session.prompt("deploys");
    return { run, log: s.log };
  }

  test("a prompt's recall appends a guard's read event and shows what it admitted", async () => {
    const { run, log: guardLog } = await guardedSession({ deadline_ms: 50, k: 5 });
    try {
      const [read] = allEvents(guardLog.db).slice(2);
      expect(read).toMatchObject({ op: "read", actor: OMAR.id, decision: "allow" });
      expect(read?.reason).toMatch(/; guard$/);
      expect(sessionEvents(run.sessionManager)).toEqual([read]);
      const message = run.sessionManager
        .getEntries()
        .find((e) => e.type === "custom_message" && e.customType === RECALL_MESSAGE);
      const details = (message as { details: RecallDetails }).details;
      expect(details.read_id).toBe(read?.id);
      expect(details.items.map((i) => i.content)).toEqual(["deploys happen on Tuesdays"]);
      const sent = JSON.stringify(run.scripted.seen[0]?.messages ?? []);
      expect(sent).toContain(`read_id=\\"${read?.id}\\"`);
      expect(sent).not.toContain("payroll");
      // The call is recorded as the guard it was, so the session replays on its own.
      const entries = run.sessionManager.getEntries() as never;
      expect(sessionCalls(entries).map((c) => c.step)).toContainEqual({
        op: "guard",
        as: "agent",
        at: AT,
        question: "deploys",
        k: 5,
        deadline_ms: 50,
      });
    } finally {
      run.session.dispose();
    }
  });

  test("a session that guards replays through the plane with no difference", async () => {
    // The session writes its own memory, so its calls alone rebuild the state
    // a replay decides on (a seeded log's items are not in the session).
    const log = freshLog();
    const extension = createEngramExtension({
      ...log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50 },
      timer: () => 0,
    });
    const run = await startSession(
      extension,
      [
        call("w1", "memory_write", { scope: "person:omar", content: "omar deploys on fridays" }),
        { text: "noted" },
        { text: "on fridays" },
      ],
      TOOLS,
    );
    try {
      await run.session.prompt("please note this");
      await run.session.prompt("omar deploys fridays");
      const entries = run.sessionManager.getEntries() as never;
      const guards = sessionCalls(entries).filter((c) => c.step.op === "guard");
      expect(guards).toHaveLength(2);
      const replay = await replaySession(entries);
      expect(replay.differences).toEqual([]);
      const reads = replay.events.filter((e) => e.op === "read");
      expect(reads.map((e) => e.item_ids?.length)).toEqual([0, 1]);
      for (const r of reads) expect(r.reason).toMatch(/; guard$/);
    } finally {
      run.session.dispose();
    }
  });

  test("with retrieval index the guard finds what a question asks about by its words, and the session replays", async () => {
    const log = freshLog();
    const extension = createEngramExtension({
      ...log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50, retrieval: "index" },
      timer: () => 0,
    });
    const question = "when does omar do his deploys?";
    const run = await startSession(
      extension,
      [
        call("w1", "memory_write", { scope: "person:omar", content: "omar deploys on fridays" }),
        { text: "noted" },
        call("r1", "memory_read", { query: "fridays" }),
        call("s1", "memory_simulate", { candidate: "strict" }),
        { text: "on fridays" },
      ],
      TOOLS,
    );
    try {
      await run.session.prompt("please note this");
      await run.session.prompt(question);
      const entries = run.sessionManager.getEntries() as never;
      const recalls = sessionCalls(entries).filter((c) => c.step.op === "guard");
      expect(recalls.map((c) => (c.step as { retrieval?: string }).retrieval)).toEqual([
        "index",
        "index",
      ]);
      const replay = await replaySession(entries);
      expect(replay.differences).toEqual([]);
      // The two prompts' guards, then the model's own read.
      const reads = replay.events.filter((e) => e.op === "read");
      expect(reads.map((e) => e.item_ids?.length)).toEqual([0, 1, 1]);
      expect(reads.map((e) => /; guard$/.test(e.reason))).toEqual([true, true, false]);
      const [simulated] = toolResults(run.sessionManager, "s1");
      const text = simulated?.content[0]?.type === "text" ? simulated.content[0].text : "";
      expect(simulated?.isError, text).toBe(false);
      expect(JSON.parse(text).changed.map((c: { op: string }) => c.op)).not.toContain("read");
    } finally {
      run.session.dispose();
    }
  });

  test("a deadline cut at the lock shows nothing, records nothing and reads nothing else", async () => {
    const { run, log: guardLog } = await guardedSession({ deadline_ms: 0 });
    try {
      expect(allEvents(guardLog.db).slice(2)).toEqual([]);
      expect(sessionEvents(run.sessionManager)).toEqual([]);
      const message = run.sessionManager
        .getEntries()
        .find((e) => e.type === "custom_message" && e.customType === RECALL_MESSAGE);
      expect(message).toBeUndefined();
      expect(JSON.stringify(run.scripted.seen[0]?.messages ?? [])).not.toContain("Tuesdays");
      // Nothing decided, so no call is recorded for a replay to decide again.
      const entries = run.sessionManager.getEntries() as never;
      expect(sessionCalls(entries).map((c) => c.step.op)).not.toContain("guard");
      expect(sessionCalls(entries).map((c) => c.step.op)).not.toContain("read");
    } finally {
      run.session.dispose();
    }
  });

  test("a guard with a purpose never fails memory_simulate: under a preset that lists none its step is denied", async () => {
    const log = freshLog();
    const extension = createEngramExtension({
      ...log,
      policy: { ...policy, id: "test.gv35-purposes", purposes: { list: ["payroll", "support"] } },
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50, purpose: "support" },
      timer: () => 0,
    });
    const run = await startSession(
      extension,
      [
        call("w1", "memory_write", { scope: "person:omar", content: "omar deploys on fridays" }),
        { text: "noted" },
        call("s1", "memory_simulate", { candidate: "strict" }),
        { text: "ok" },
      ],
      TOOLS,
    );
    try {
      await run.session.prompt("please note this");
      await run.session.prompt("omar deploys");
      const [result] = toolResults(run.sessionManager, "s1");
      const text = result?.content[0]?.type === "text" ? result.content[0].text : "";
      expect(result?.isError, text).toBe(false);
      const reads = (side: "baseline" | "candidate") =>
        (
          JSON.parse(text)[side].outcomes as { op: string; decision: string; returned: string[] }[]
        ).filter((o) => o.op === "read");
      expect(reads("baseline").map((o) => [o.decision, o.returned.length])).toEqual([
        ["allow", 0],
        ["allow", 1],
      ]);
      expect(reads("candidate").map((o) => [o.decision, o.returned.length])).toEqual([
        ["deny", 0],
        ["deny", 0],
      ]);
    } finally {
      run.session.dispose();
    }
  });

  // Counted work, never time (the first review's second finding): mirroring a
  // call's events once read the whole log before and after it, outside the
  // deadline, so a prompt's cost grew with every prompt before it.
  test.each([{ deadline_ms: 50 }, { deadline_ms: 50, retrieval: "index" as const }])(
    "a prompt's sweeps and guard read the same event rows over a log of 5 events and of 500: %o",
    async (guard) => {
      const rowsRead = async (earlier: number) => {
        const s = await seeded();
        const seeding = createPlane({ ...s.log, policy });
        for (let i = 0; i < earlier; i++) await seeding.read(OMAR, { text: "nothing", at: AT });
        const { db } = s.log;
        let rows = 0;
        let on = false;
        const prepare = db.prepare.bind(db);
        db.prepare = (sql) => {
          const statement = prepare(sql);
          if (!/\bfrom\s+events\b/i.test(sql)) return statement;
          return {
            run: (...p) => statement.run(...p),
            get: (...p) => {
              const row = statement.get(...p);
              if (on && row !== undefined) rows += 1;
              return row;
            },
            all: (...p) => {
              const got = statement.all(...p);
              if (on) rows += got.length;
              return got;
            },
          };
        };
        const extension = createEngramExtension({
          ...s.log,
          policy,
          actor: OMAR,
          now: () => AT,
          guard,
          timer: () => 0,
        });
        const run = await startSession(extension, [{ text: "ok" }], TOOLS);
        try {
          on = true;
          await run.session.prompt("deploys");
          on = false;
          // The guard's own event is still mirrored, and no earlier one is.
          expect(sessionEvents(run.sessionManager)).toEqual([allEvents(db).at(-1)]);
          return rows;
        } finally {
          run.session.dispose();
        }
      };
      const short = await rowsRead(3);
      const long = await rowsRead(498);
      expect(short).toBeGreaterThan(0);
      expect(long).toBe(short);
    },
  );

  test("a lost connection to the log's database is shown as what it was, never as a deadline, and the prompt goes on without memory", async () => {
    const s = await seeded();
    const real = s.log.db.transaction;
    // The guard reads the timer first; the sweep before it does not.
    let guarding = false;
    const extension = createEngramExtension({
      ...s.log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50 },
      timer: () => {
        guarding = true;
        return 0;
      },
    });
    const run = await startSession(extension, [{ text: "ok" }], TOOLS);
    try {
      const shown: [string, string | undefined][] = [];
      run.session.extensionRunner.setUIContext({
        notify: (text: string, level?: string) => shown.push([text, level]),
      } as never);
      s.log.db.transaction = (...args) => {
        if (!guarding) return real(...args);
        throw new DbConnectionLostError("postgres: read ECONNRESET");
      };
      await run.session.prompt("deploys");
      expect(shown).toEqual([
        [
          "engram: no memory for this prompt: the connection to the log's database was lost in the middle of the guard (engram/guard/connection-lost); nothing was released",
          "warning",
        ],
      ]);
    } finally {
      s.log.db.transaction = real;
      run.session.dispose();
    }
  });

  test("a cut is shown to the person, never silent: at the lock that memory was skipped, at the rank that it is shorter", async () => {
    // Each look at the clock costs `tick` ms, so a smaller tick lets a guard
    // of the same 50 ms deadline get further: cut at the lock, at the rank, whole.
    let now = 0;
    let tick = 50;
    const s = await seeded();
    const seeding = createPlane({ ...s.log, policy });
    for (const more of ["deploys need two approvals", "deploys are logged"])
      await seeding.write(LEAD, teamFact(s.log.newId(), "team:platform", more), AT);
    const before = allEvents(s.log.db).length;
    const extension = createEngramExtension({
      ...s.log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50 },
      timer: () => {
        now += tick;
        return now;
      },
    });
    const prompts = 60;
    const run = await startSession(
      extension,
      Array.from({ length: prompts }, () => ({ text: "ok" })),
      TOOLS,
    );
    try {
      const shown: [string, string | undefined][] = [];
      // The host's UI context, as pi's terminal gives one; a print mode gives none.
      run.session.extensionRunner.setUIContext({
        notify: (text: string, level?: string) => shown.push([text, level]),
      } as never);
      await run.session.prompt("deploys");
      expect(shown).toEqual([
        [
          "engram: no memory for this prompt: the guard's 50 ms deadline passed before it decided (engram/guard/deadline); nothing was read or recorded",
          "warning",
        ],
      ]);
      expect(allEvents(s.log.db)).toHaveLength(before);
      let at = 1;
      while (at < prompts && !shown.some(([text]) => text.includes("at the rank"))) {
        tick = 50 / (at + 1);
        await run.session.prompt("deploys");
        at += 1;
      }
      const [text, level] = shown.at(-1) ?? [];
      expect(text).toMatch(
        /^engram: this prompt's memory may be incomplete: cut short at the rank \(engram\/guard\/deadline\): [0-2] admitted items ranked of 3 candidates fetched; every fetched candidate was checked$/,
      );
      expect(level).toBe("warning");
      // A guard that ran in full says nothing.
      const said = shown.length;
      tick = 0;
      await run.session.prompt("deploys");
      expect(shown).toHaveLength(said);
      expect(allEvents(s.log.db).at(-1)?.item_ids).toHaveLength(3);
    } finally {
      run.session.dispose();
    }
  });

  test("a fetch the text index ends at its own limit is no notice: on a large store it would come with every prompt", async () => {
    const s = await seeded();
    const shown: string[] = [];
    const extension = createEngramExtension({
      ...s.log,
      policy,
      actor: OMAR,
      now: () => AT,
      guard: { deadline_ms: 50, retrieval: "index" },
      timer: () => 0,
      // The real guard, its cut the one a store of over a thousand matches gives.
      wrapPlane: (plane) => ({
        ...plane,
        guard: (async (...args: Parameters<Plane["guard"]>) => ({
          ...(await plane.guard(...args)),
          complete: false,
          cut: { rule: GUARD_FETCH_LIMIT_ID, stage: "fetch", fetched: 1000, ranked: 1000 },
        })) as Plane["guard"],
      }),
    });
    const run = await startSession(extension, [{ text: "ok" }], TOOLS);
    try {
      run.session.extensionRunner.setUIContext({
        notify: (text: string) => shown.push(text),
      } as never);
      await run.session.prompt("deploys");
      expect(allEvents(s.log.db).at(-1)?.item_ids).toHaveLength(1);
      expect(shown).toEqual([]);
    } finally {
      run.session.dispose();
    }
  });

  test("a guard the store failed under leaves its call in the session, as an unguarded read does; one the plane refuses as malformed leaves none", async () => {
    const stepsOf = async (options: Partial<Parameters<typeof createEngramExtension>[0]>) => {
      const s = await seeded();
      const extension = createEngramExtension({
        ...s.log,
        adapter: {
          ...s.log.adapter,
          search: async () => {
            throw new Error("the store is down");
          },
        },
        policy,
        actor: OMAR,
        now: () => AT,
        ...options,
      });
      const run = await startSession(extension, [{ text: "ok" }], TOOLS);
      try {
        await run.session.prompt("deploys");
        // The failure recorded no decision, and the prompt went on without memory.
        expect(allEvents(s.log.db)).toHaveLength(2);
        expect(JSON.stringify(run.scripted.seen[0]?.messages ?? [])).not.toContain("Tuesdays");
        return sessionCalls(run.sessionManager.getEntries() as never)
          .map((c) => c.step.op)
          .filter((op) => op !== "retain");
      } finally {
        run.session.dispose();
      }
    };
    expect(await stepsOf({})).toEqual(["read"]);
    expect(await stepsOf({ guard: { deadline_ms: 50 }, timer: () => 0 })).toEqual(["guard"]);
    // A cap the plane refuses would fail every later memory_simulate.
    expect(await stepsOf({ guard: { deadline_ms: 50, k: 1000 }, timer: () => 0 })).toEqual([]);
  });

  test("with no timer given the extension times the guard on its own monotonic clock", async () => {
    // A minute's deadline, so a loaded machine cannot cut it.
    const { run, log: guardLog } = await guardedSession({ deadline_ms: 60_000 }, null);
    try {
      const [read] = allEvents(guardLog.db).slice(2);
      expect(read?.reason).toMatch(/; guard$/);
    } finally {
      run.session.dispose();
    }
  });
});

// Card GV21's third review (B1): pi's memory_write when the log's database goes
// away around the write's commit. The write had landed each time, and the model
// was told that it failed: the mirror's own read of the log replaced the error
// that said the commit was in doubt, the retention sweep after a stored write
// threw as if the write had, and the driver's words, the database's address
// among them, reached the model. A model told so writes the memory again.
import { allEvents, type Db, DbConnectionLostError, loadPreset } from "@engram/core";
import { describe, expect, test } from "vitest";
import { createEngramExtension } from "../src/index.ts";
import { AT, freshLog, OMAR, startSession, toolResults } from "./harness.ts";

const WORDS = "the pager rotates on fridays";
const ADDRESS = "10.0.0.5:5432";
const write = (id: string) => ({
  toolCall: {
    id,
    name: "memory_write",
    arguments: { scope: "person:omar", content: WORDS },
  },
});

/**
 * When the database goes: `doubt`, the write's COMMIT applied and its answer
 * lost, the server there again at once; `away`, the same with the server away
 * until the tool call has ended; `after`, the commit answered, and the
 * connection lost at the first statement after it; `gone`, the same with the
 * server away until the tool call has ended.
 */
type When = "doubt" | "away" | "after" | "gone";

function losing(real: Db, when: When) {
  const state = { armed: true, away: false };
  let depth = 0;
  const alive = () => {
    if (!state.away) return;
    if (when === "after") state.away = false;
    throw new DbConnectionLostError(
      `postgres: could not reach Postgres again: connect ECONNREFUSED ${ADDRESS}`,
    );
  };
  const writes = () => allEvents(real).filter((e) => e.op === "write" && e.decision === "allow");
  const db: Db = {
    ...real,
    prepare(sql) {
      const s = real.prepare(sql);
      return {
        run: (...p) => {
          alive();
          return s.run(...p);
        },
        get: (...p) => {
          alive();
          return s.get(...p);
        },
        all: (...p) => {
          alive();
          return s.all(...p);
        },
      };
    },
    transaction: (fn, options) => {
      alive();
      const before = depth === 0 ? writes().length : 0;
      depth++;
      try {
        const out = real.transaction(fn, options);
        if (depth === 1 && state.armed && writes().length > before) {
          state.armed = false;
          state.away = when !== "doubt";
          if (when === "doubt" || when === "away")
            throw new DbConnectionLostError(
              `postgres: the connection to Postgres was lost: read ECONNRESET ${ADDRESS}`,
              true,
            );
        }
        return out;
      } finally {
        depth--;
      }
    },
  };
  return { db, state, writes };
}

async function session(when: When) {
  const log = freshLog();
  const { db, state, writes } = losing(log.db, when);
  const extension = createEngramExtension({
    ...log,
    db,
    policy: loadPreset("medium"),
    actor: OMAR,
    now: () => AT,
  });
  const run = await startSession(
    extension,
    [write("call-1"), { text: "ok" }, { text: "done" }],
    ["memory_write"],
  );
  const shown: string[] = [];
  run.session.extensionRunner.setUIContext({ notify: (text: string) => shown.push(text) } as never);
  run.session.subscribe((e) => {
    if (e.type === "tool_execution_end") state.away = false;
  });
  await run.session.prompt("Remember the pager.");
  const [result] = toolResults(run.sessionManager, "call-1");
  // The next prompt: the server is there again.
  await run.session.prompt("Thanks.");
  const mirrored = run.sessionManager
    .getEntries()
    .flatMap((e) =>
      e.type === "custom" && e.customType === "engram.event" ? [(e.data as { id: string }).id] : [],
    );
  run.session.dispose();
  return {
    text: JSON.stringify(result?.content),
    isError: result?.isError,
    shown,
    mirrored,
    stored: writes(),
    events: allEvents(log.db).map((e) => e.id),
  };
}

describe("pi's memory_write when the log's database goes away around its commit", () => {
  test.each(["after", "gone"] as const)(
    "%s: a write whose commit was answered is told as stored, with its id",
    async (when) => {
      const r = await session(when);
      expect(r.stored).toHaveLength(1);
      expect(r.isError).toBe(false);
      expect(r.text).toContain(r.stored[0]?.item_id);
      expect(r.text).not.toMatch(/fail|lost|commit/i);
      // The sweep after it did not finish: the person is told, in words that name no address.
      if (when === "gone") expect(r.shown.join("\n")).toMatch(/is stored; the retention sweep/);
      expect(r.text + r.shown.join("\n")).not.toContain(ADDRESS);
    },
  );

  test.each(["doubt", "away"] as const)(
    "%s: a commit in doubt is told as in doubt, whatever is met after it, and to look first",
    async (when) => {
      const r = await session(when);
      expect(r.stored).toHaveLength(1);
      expect(r.isError).toBe(true);
      expect(r.text).toMatch(
        /whether that step was is not known.*read the log before making the call again/,
      );
      expect(r.text).toMatch(/memory_read.*only if it is not there/);
      expect(r.text + r.shown.join("\n")).not.toContain(ADDRESS);
      expect(r.text).not.toMatch(/ECONN|postgres:/);
    },
  );

  test.each(["doubt", "away", "after", "gone"] as const)(
    "%s: every event reaches the session's mirror once, those of the lost call with the next",
    async (when) => {
      const r = await session(when);
      expect(r.mirrored).toEqual(r.events);
    },
  );
});

describe("pi's tools that change nothing, the log's database away", () => {
  test("each says to ask again, in core's words, and never the driver's", async () => {
    const log = freshLog();
    const { db, state } = losing(log.db, "gone");
    const some = "01920000-0000-7000-8000-000000000777";
    const extension = createEngramExtension({
      ...log,
      db,
      policy: loadPreset("medium"),
      actor: OMAR,
      now: () => AT,
      twinAnswer: true,
      recall: false,
    });
    const calls = [
      ["c1", "memory_explain", { read_id: some }],
      ["c2", "twin_answer_evidence", { read_id: some, question: "q" }],
      ["c3", "twin_answer_evidence", {}],
      ["c4", "memory_read", { query: "pager" }],
    ] as const;
    const run = await startSession(
      extension,
      [
        ...calls.map(([id, name, args]) => ({ toolCall: { id, name, arguments: args } })),
        { text: "done" },
      ],
      ["memory_explain", "memory_read", "twin_answer_evidence"],
    );
    run.session.subscribe((e) => {
      if (e.type === "tool_execution_start") state.away = true;
      if (e.type === "tool_execution_end") state.away = false;
    });
    await run.session.prompt("Look.");
    for (const [id, name] of calls) {
      const [r] = toolResults(run.sessionManager, id);
      const text = JSON.stringify(r?.content);
      expect(r?.isError, name).toBe(true);
      expect(text, name).toMatch(/This call changes nothing: ask again/);
      expect(text, name).not.toMatch(/ECONN|postgres:|10\.0\.0\.5/);
    }
    run.session.dispose();
  });
});

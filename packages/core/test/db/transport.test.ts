// Card GV55: the Postgres worker's answers cannot shift by one.
//
// The main thread sleeps on a flag the worker raises and then notifies. A
// worker preempted between the two wakes the sleeper of the next request
// instead, with the flag down; the handle then took each answer for the next
// question, silently, from its second statement on. Each fault is injected
// from outside, in a process of its own (transport-faults.ts), on both of the
// worker's connections and through Plane.guard, on embedded Postgres.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, test } from "vitest";
import { freshSchema, postgresUrl } from "./backends.ts";
import type { Fault } from "./transport-faults.ts";

const url = postgresUrl();
/** Card GV21: a guard whose connection was lost is an empty context under this rule, never an error. */
const LOST = "engram/guard/connection-lost";
const CHILD = fileURLToPath(new URL("./transport-child.ts", import.meta.url));
const PRELOAD = new URL("./transport-faults.ts", import.meta.url).href;

async function child<T>(what: string, options: object, ms = 25_000): Promise<T> {
  // Ended before the test's own limit, so a process that hangs is not left behind.
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--no-warnings", "--import", PRELOAD, CHILD, what, url ?? "", JSON.stringify(options)],
    { timeout: ms, maxBuffer: 2 ** 26 },
  );
  return JSON.parse(stdout.trim().split("\n").at(-1) ?? "") as T;
}

interface Series {
  answers: (number | string)[];
  after: (number | string)[];
  ended: string | null;
  struck: number;
}
const series = (conn: "first" | "snapshot", fault?: Fault) =>
  child<Series>("series", { conn, ...(fault ? { fault } : {}) });

/** The answers of a handle in step: each question its own number. */
const IN_STEP = Array.from({ length: 12 }, (_, i) => i + 1);

describe.skipIf(url === undefined)("the Postgres worker's answers", () => {
  describe.each(["first", "snapshot"] as const)("on the %s connection", (conn) => {
    test("a wake that comes late, on the next request's sleep, is not taken for its answer", async () => {
      const r = await series(conn, "late-notify");
      expect(r.struck).toBe(1);
      expect(r.answers).toEqual(IN_STEP);
      expect(r.after).toEqual([101, 102]);
      expect(r.ended).toBeNull();
    });

    // A slip of any other cause fails the request it shows on, and the worker
    // is given up: outside a transaction the next statement runs on a new
    // one, and inside a snapshot, whose view is gone, every later one fails.
    test.each([
      ["lost-reply", 4, /raised its flag with no answer to request \d+/],
      ["old-reply", 4, /answered request \d+ when request \d+ was asked/],
      ["reply-twice", 5, /answered request \d+ when request \d+ was asked/],
    ] as const)(
      "%s: request %i fails, and no later answer is another's",
      async (fault, at, cause) => {
        const r = await series(conn, fault);
        expect(r.struck).toBe(1);
        expect(r.answers.slice(0, at - 1)).toEqual(IN_STEP.slice(0, at - 1));
        expect(r.answers[at - 1]).toMatch(cause);
        const later = r.answers.slice(at);
        if (conn === "first") expect(later).toEqual(IN_STEP.slice(at));
        else for (const a of later) expect(a).toMatch(/^DbConnectionLostError/);
        expect(r.after).toEqual([101, 102]);
      },
    );
  });

  describe.each(["first", "snapshot"] as const)("on the %s connection", (conn) => {
    test("a row the driver lost fails the request: what is left is not given as the answer", async () => {
      const r = await series(conn, "lost-row");
      expect(r.struck).toBe(1);
      expect(r.answers.slice(0, 3)).toEqual([1, 2, 3]);
      expect(r.answers[3]).toMatch(/the driver gave 0 rows where the server counted 1/);
      const later = r.answers.slice(4);
      if (conn === "first") expect(later).toEqual(IN_STEP.slice(4));
      else for (const a of later) expect(a).toMatch(/^DbConnectionLostError/);
      expect(r.after).toEqual([101, 102]);
    });
  });

  test("a request answered with the worker's failure is not answered again when its statement ends", async () => {
    const r = await child<{
      first: number;
      error: string;
      answers: number;
      after: number;
      struck: number;
    }>("throws", {});
    expect(r.struck).toBe(1);
    expect(r.first).toBe(1);
    expect(r.error).toMatch(/the Postgres worker failed: thrown by the test/);
    expect(r.answers).toBe(1);
    // The next statement runs on a new worker.
    expect(r.after).toBe(2);
  });

  test("the system clock set forward or back during a wait neither ends it nor harms the handle", async () => {
    const r = await child<Record<"forward" | "back", object> & { struck: number }>("clock", {});
    expect(r).toEqual({
      forward: { answer: 2, next: 3 },
      back: { answer: 2, next: 3 },
      struck: 2,
    });
  });

  test("a server whose log nobody reads goes on answering: failed statements do not fill its pipe", async () => {
    // The process that starts an embedded server holds the pipe of its log, and
    // a synchronous run never reads it: about 260 logged errors filled it, and
    // the server then waited to log before it answered.
    const r = await child<{ failed: number; stopped: string | null }>("logged", {}, 80_000);
    expect(r).toEqual({ failed: 1000, stopped: null });
  }, 90_000);

  test("early wakes do not extend the wait: a statement nothing answers still ends at its deadline", async () => {
    const r = await child<{
      first: number;
      error: string;
      ms: number;
      after: string;
      struck: number;
    }>("sleep", {});
    expect(r.struck).toBe(1);
    expect(r.first).toBe(1);
    // timeoutMs 700 and its backstop as much again.
    expect(r.error).toMatch(/no answer within 2100 ms/);
    expect(r.ms).toBeGreaterThanOrEqual(1390);
    expect(r.ms).toBeLessThan(10_000);
    expect(r.after).toMatch(/closed/);
  });
});

interface Asked {
  who: string;
  rule?: string;
  items?: string[];
  error?: string;
}
interface Trial {
  k: number;
  before: Asked;
  asked: Asked[];
  next: Asked;
  requests: number;
  struck: number;
  recorded: number;
}

describe.skipIf(url === undefined)("Plane.guard over a transport that fails", () => {
  // A batch asks about twice the requests, so it runs the forced race and the
  // most deceptive slip alone; what closes the handle is the same code.
  test.each([
    ["late-notify", "alone"],
    ["lost-reply", "alone"],
    ["old-reply", "alone"],
    ["reply-twice", "alone"],
    ["late-notify", "in a batch of two"],
    ["old-reply", "in a batch of two"],
  ] as const)(
    "%s at each request of a guard %s: an exact answer or a refusal that says why, never another person's items",
    async (fault, how) => {
      const r = await child<{ own: Record<string, string[]>; clean: Trial; trials: Trial[] }>(
        "guard",
        { schema: freshSchema(), fault, batch: how !== "alone" },
        110_000,
      );
      const right = (a: Asked) => expect(a.items, JSON.stringify(a)).toEqual(r.own[a.who]);
      for (const a of [r.clean.before, ...r.clean.asked, r.clean.next]) right(a);
      expect(r.trials.length).toBe(r.clean.requests);
      // A lone guard makes four requests since card GV59d1, which resolves no
      // reach before the lock; the faults strike each of them.
      if (how === "alone") expect(r.trials.length).toBe(4);
      else expect(r.trials.length).toBeGreaterThan(5);
      for (const t of r.trials) {
        const at = `request ${t.k} of ${r.clean.requests}`;
        expect(t.struck, at).toBe(1);
        right(t.before);
        for (const a of [...t.asked, t.next])
          if (a.rule === LOST) expect(a.items, at).toEqual([]);
          else right(a);
        if (fault === "late-notify") {
          // Nothing is wrong with the answers, so nothing is refused.
          for (const a of [...t.asked, t.next]) right(a);
          expect(t.recorded, at).toBe(1);
          continue;
        }
        // The slip is one guard's: whoever asks after it runs on a new worker,
        // save where a second reply shows only at that next guard.
        if (fault === "reply-twice" && t.k === r.clean.requests) expect(t.next.rule, at).toBe(LOST);
        else right(t.next);
        // An answer was recorded before it was given. A refusal left no
        // record, save where the slip shows at the last request, the COMMIT,
        // whose outcome the error leaves open. A second reply shows at the
        // request after the one it answers.
        const shows = fault === "reply-twice" ? t.k + 1 : t.k;
        if (t.asked[0]?.rule !== LOST) expect(t.recorded, at).toBe(1);
        else if (shows < r.clean.requests) expect(t.recorded, at).toBe(0);
      }
    },
    120_000,
  );
});

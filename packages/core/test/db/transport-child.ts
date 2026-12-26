// The process transport.test.ts starts (card GV55), and a tool to run by hand.
//
//   node --import <file url of transport-faults.ts> transport-child.ts <what> <url> <JSON options>
//
// `series`: numbered SELECTs on one handle, a fault at the fourth.
// `sleep`: a statement no server answers in time, under early wakes.
// `throws`: the worker throws while a statement runs, and the statement ends.
// `clock`: the system clock set forward or back during a wait with a late wake.
// `guard`: one guard by a person after another person's, a fault at each of
//   its requests in turn, on a handle of its own each time.
//
// `logged`: failing statements on an embedded server of its own, whose log this
//   process, busy asking, never reads.
//
// and without --import, since nothing is injected:
//
//   node packages/core/test/db/transport-child.ts soak [seconds]
//
// `soak`: numbered SELECTs as fast as they go on an embedded server, for the
//   race as a loaded machine makes it, and what a call costs.
import { createFakeAdapter } from "@engram/adapters";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { type Actor, createPlane, type GuardResult, type PlaneDeps } from "../../src/plane.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import type { Fault } from "./transport-faults.ts";

const [what = "", url = "", json = "{}"] = process.argv.slice(2);
const options = JSON.parse(what === "soak" ? "{}" : json) as {
  fault?: Fault;
  conn?: "first" | "snapshot";
  schema?: string;
  batch?: boolean;
};
const text = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
const say = (x: unknown) => process.stdout.write(`${JSON.stringify(x)}\n`);

const ask = (db: Db, i: number): number | string => {
  try {
    return db.prepare("SELECT CAST(? AS integer) AS n").get(i)?.n as number;
  } catch (e) {
    return text(e);
  }
};
const quiet = (fn: () => void): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (e) {
    return text(e);
  }
};

/** Loaded only where faults are injected: importing it is what patches a thread. */
const faults = () => import("./transport-faults.ts");

async function series(): Promise<void> {
  const f = await faults();
  const db = openPostgres(url);
  const answers: (number | string)[] = [];
  const run = () => {
    for (let i = 1; i <= 12; i++) {
      if (i === 4 && options.fault) f.arm(options.fault);
      answers.push(ask(db, i));
    }
  };
  const ended = options.conn === "snapshot" ? quiet(() => db.snapshot?.(run)) : quiet(run);
  // Whatever happened inside a snapshot, the first connection after it.
  const after = [ask(db, 101), ask(db, 102)];
  quiet(() => db.close());
  say({ answers, after, ended: ended ?? null, struck: f.struck() });
}

async function sleep(): Promise<void> {
  const f = await faults();
  const db = openPostgres(url, { timeoutMs: 700 });
  db.exec("SET statement_timeout = 0");
  f.arm("nag");
  const first = ask(db, 1);
  const started = Date.now();
  const error = quiet(() => db.prepare("SELECT pg_sleep(20)").get());
  say({ first, error, ms: Date.now() - started, after: ask(db, 2), struck: f.struck() });
}

async function throws(): Promise<void> {
  const f = await faults();
  const db = openPostgres(url);
  const first = ask(db, 1);
  const before = f.answersPosted();
  f.arm("throws");
  const error = quiet(() => db.prepare("SELECT pg_sleep(0.3)").get());
  // Long enough for the statement to end in the worker, which is still there.
  await new Promise((done) => setTimeout(done, 1500));
  say({ first, error, answers: f.answersPosted() - before, after: ask(db, 2), struck: f.struck() });
}

async function clock(): Promise<void> {
  const f = await faults();
  const real = Date.now;
  const out: Record<string, { answer: number | string; next: number | string }> = {};
  for (const [name, jump] of [
    ["forward", 3_600_000],
    ["back", -3_600_000],
  ] as const) {
    const db = openPostgres(url);
    f.arm("late-notify");
    ask(db, 1);
    // The clock is set at the second statement, whose sleep the late notify wakes.
    let reads = 0;
    Date.now = () => real() + (++reads > 1 ? jump : 0);
    let answer: number | string;
    try {
      answer = db.prepare("SELECT 2 AS n, pg_sleep(0.2)").get()?.n as number;
    } catch (e) {
      answer = text(e);
    }
    Date.now = real;
    out[name] = { answer, next: ask(db, 3) };
    quiet(() => db.close());
  }
  say({ ...out, struck: f.struck() });
}

const PEOPLE = ["person:alice", "person:bob"] as const;
const actor = (person: string): Actor => ({
  id: person,
  level: "person",
  memberships: [person],
  source: "user",
});
/** What each person's guard may return, and nobody else's. */
const own = (person: string) =>
  [1, 2, 3].map((n) => `the release note ${n} that only ${person} may read`);

interface Asked {
  who: string;
  items?: string[];
  /** The rule the guard's answer names. */
  rule?: string;
  error?: string;
}

async function guard(): Promise<void> {
  const f = await faults();
  const { schema = "", fault, batch } = options;
  const log = openPostgres(url, { schema });
  log.exec(`CREATE SCHEMA ${schema}`);
  migrate(log);
  let ids = 0;
  const deps = (db: Db): PlaneDeps => ({
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(900_000 + ++ids),
    retrieval: { pipeline: "index" },
    ...(batch ? { commit: { batch: { max_wait_ms: 50, max_size: 2 } } } : {}),
  });
  const seed = createPlane(deps(log));
  let n = 0;
  for (const person of PEOPLE)
    for (const content of own(person)) {
      const { event } = await seed.write(
        actor(person),
        item(++n, { scope: person, owner: person, content }),
        AT,
      );
      if (event.decision !== "allow") throw new Error(event.reason);
    }
  const reads = (person: string) =>
    Number(
      log.prepare("SELECT count(*) AS n FROM events WHERE op = 'read' AND actor = ?").get(person)
        ?.n,
    );

  /** Bob, then alice (with bob in one batch) with the fault at her `k`-th request, then bob. */
  const trial = async (k: number) => {
    const db = openPostgres(url, { schema });
    const plane = createPlane(deps(db));
    const one = async (who: string): Promise<Asked> => {
      try {
        const r: GuardResult = await plane.guard(actor(who), { question: "release note", at: AT });
        return { who, items: r.items.map((i) => String(i.content)).sort(), rule: r.policy_id };
      } catch (e) {
        return { who, error: text(e) };
      }
    };
    const before = await one("person:bob");
    const had = reads("person:alice");
    const from = f.sent();
    const struck = f.struck();
    if (k > 0 && fault) f.arm(fault, k);
    const asked = await Promise.all((batch ? PEOPLE : PEOPLE.slice(0, 1)).map(one));
    const requests = f.sent() - from;
    const next = await one("person:bob");
    f.disarm();
    quiet(() => db.close());
    return {
      k,
      before,
      asked,
      next,
      requests,
      struck: f.struck() - struck,
      recorded: reads("person:alice") - had,
    };
  };
  const clean = await trial(0);
  const trials = [];
  for (let k = 1; k <= clean.requests; k++) trials.push(await trial(k));
  log.exec(`DROP SCHEMA ${schema} CASCADE`);
  log.close();
  say({ own: Object.fromEntries(PEOPLE.map((p) => [p, own(p)])), clean, trials });
}

async function logged(): Promise<void> {
  const { startEmbeddedPostgres } = await import("./embedded-postgres.ts");
  const server = await startEmbeddedPostgres();
  let failed = 0;
  let stopped: string | null = null;
  try {
    const db = openPostgres(server.url, { timeoutMs: 5000 });
    for (let i = 0; i < 1000 && stopped === null; i++) {
      const error = quiet(() => db.prepare("SELECT CAST(? AS bigint) AS n").get("NaN"));
      if (/invalid input syntax/.test(error ?? "")) failed++;
      else stopped = error ?? "no error";
    }
    quiet(() => db.close());
  } finally {
    await server.stop();
  }
  say({ failed, stopped });
}

async function soak(seconds: number): Promise<void> {
  const { startEmbeddedPostgres } = await import("./embedded-postgres.ts");
  const server = await startEmbeddedPostgres();
  try {
    let db = openPostgres(server.url);
    let calls = 0;
    let wrong = 0;
    const errors: Record<string, number> = {};
    const until = Date.now() + seconds * 1000;
    const started = performance.now();
    while (Date.now() < until) {
      const got = ask(db, ++calls);
      if (typeof got === "string") {
        errors[got] = (errors[got] ?? 0) + 1;
        quiet(() => db.close());
        db = openPostgres(server.url);
      } else if (got !== calls) wrong++;
    }
    const microseconds = ((performance.now() - started) * 1000) / calls;
    say({ calls, wrong, errors, microseconds_per_call: Number(microseconds.toFixed(1)) });
    quiet(() => db.close());
  } finally {
    await server.stop();
  }
}

if (what === "series") await series();
else if (what === "sleep") await sleep();
else if (what === "throws") await throws();
else if (what === "clock") await clock();
else if (what === "guard") await guard();
else if (what === "logged") await logged();
else if (what === "soak") await soak(Number(url || 60));
else
  throw new Error(
    "usage: transport-child.ts series | sleep | throws | clock | guard | logged | soak",
  );
process.exit(0);

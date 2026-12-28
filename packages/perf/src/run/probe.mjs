// Loaded first into a process the harness starts, by NODE_OPTIONS (card
// GV59b), in one of three ways, as ENGRAM_PERF_PROBE says:
//
// - `pipe` alone: it connects to the harness and stops the process when told,
//   by the signal's own listeners, since Windows can send none. Nothing is
//   counted, so a server that is timed carries only this.
// - `count`: the files loaded, the statements run, the rows they gave and how
//   each is planned. Slower, so its run is never a time.
// - `profile`: a processor profile from here to the end, or between two marks.
//
// It is no part of Engram and nothing of Engram imports it. Statement texts
// are kept, parameters never: a person's words are in those.
import { mkdirSync, writeFileSync } from "node:fs";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";
import threads from "node:worker_threads";

const cfg = JSON.parse(process.env.ENGRAM_PERF_PROBE ?? "{}");
const began = performance.timeOrigin + performance.now();
const zero = () => ({
  ...{ files: 0, source_bytes: 0, statements: 0, rows: 0, round_trips: 0, sql: new Map() },
});
let c = zero();

const plans = new Map();
/** Whether a statement's plan walks a table or an index from its start: SQLite says SCAN of one. */
function walks(db, prepare, sql) {
  let known = plans.get(sql);
  if (known === undefined) {
    known = false;
    if (/^\s*(SELECT|WITH|UPDATE|DELETE|INSERT)/i.test(sql))
      try {
        known = prepare
          .call(db, `EXPLAIN QUERY PLAN ${sql}`)
          .all()
          .some(
            (r) =>
              /^SCAN (?!CONSTANT|\()/.test(String(r.detail)) && !/VIRTUAL TABLE/.test(r.detail),
          );
      } catch {
        // A statement the planner is not asked about is counted without a plan.
      }
    plans.set(sql, known);
  }
  return known;
}
function ran(sql, rows, ms, scan) {
  c.statements++;
  c.rows += rows;
  const of = c.sql.get(sql) ?? { n: 0, rows: 0, ms: 0, scan };
  of.n++;
  of.rows += rows;
  of.ms += ms;
  c.sql.set(sql, of);
}

async function counting() {
  registerHooks({
    load(url, context, next) {
      const loaded = next(url, context);
      if (url.startsWith("file:") && url !== import.meta.url) {
        c.files++;
        c.source_bytes += loaded.source?.length ?? loaded.source?.byteLength ?? 0;
      }
      return loaded;
    },
  });
  // The warning Engram's own main drops, which this import would raise before it can.
  const { emitWarning } = process;
  process.emitWarning = () => undefined;
  const { DatabaseSync } = await import("node:sqlite");
  process.emitWarning = emitWarning;
  const { prepare, exec } = DatabaseSync.prototype;
  DatabaseSync.prototype.prepare = function (sql, ...rest) {
    const s = prepare.call(this, sql, ...rest);
    const scan = walks(this, prepare, sql);
    for (const [name, count] of [
      ["run", () => 0],
      ["get", (r) => (r === undefined ? 0 : 1)],
      ["all", (r) => r.length],
    ]) {
      const real = s[name];
      s[name] = (...p) => {
        const t = performance.now();
        const r = real.apply(s, p);
        ran(sql, count(r), performance.now() - t, scan);
        return r;
      };
    }
    return s;
  };
  DatabaseSync.prototype.exec = function (sql) {
    const t = performance.now();
    exec.call(this, sql);
    ran(sql, 0, performance.now() - t, false);
  };
  // Postgres: each batch crosses to the driver's thread as one message and comes back as one.
  const { postMessage } = threads.MessagePort.prototype;
  let batch;
  threads.MessagePort.prototype.postMessage = function (m, ...rest) {
    if (m?.op === "batch") batch = { items: m.items, at: performance.now() };
    return postMessage.call(this, m, ...rest);
  };
  const { receiveMessageOnPort } = threads;
  threads.receiveMessageOnPort = (port) => {
    const got = receiveMessageOnPort(port);
    const results = got?.message?.results;
    if (batch !== undefined && Array.isArray(results)) {
      c.round_trips++;
      const ms = (performance.now() - batch.at) / Math.max(1, batch.items.length);
      batch.items.forEach((item, i) => {
        ran(item.sql, results[i]?.rows?.length ?? 0, ms, false);
      });
      batch = undefined;
    }
    return got;
  };
  syncBuiltinESMExports();
}

const report = () => ({
  ...{ files: c.files, source_bytes: c.source_bytes, statements: c.statements, rows: c.rows },
  round_trips: c.round_trips,
  scans: [...c.sql.values()].reduce((n, s) => n + (s.scan ? s.n : 0), 0),
  top_sql: [...c.sql]
    .map(([sql, s]) => ({ sql: sql.replace(/\s+/g, " ").trim().slice(0, 240), ...s }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 5),
});

const { Session } = cfg.profile ? await import("node:inspector") : {};
let session;
const profile = {
  start() {
    session = new Session();
    session.connect();
    session.post("Profiler.enable");
    session.post("Profiler.setSamplingInterval", { interval: cfg.interval ?? 500 });
    session.post("Profiler.start");
  },
  stop() {
    let out;
    // On this thread's own session the answer comes before post returns.
    session?.post("Profiler.stop", (_e, r) => {
      out = r?.profile;
    });
    session?.disconnect();
    session = undefined;
    return out;
  },
};
const save = (what, value) => {
  mkdirSync(cfg.dir, { recursive: true });
  writeFileSync(join(cfg.dir, `${process.pid}.${what}.json`), JSON.stringify(value));
};

if (threads.isMainThread) {
  if (cfg.count) await counting();
  // For ./call-host.ts, which marks its own calls.
  globalThis.engramPerf = {
    ...{ report, start: profile.start, stop: profile.stop },
    reset: () => {
      c = zero();
    },
  };
  if (cfg.pipe) {
    const socket = connect(cfg.pipe);
    socket.unref();
    socket.on("error", () => undefined);
    const say = (m) => socket.write(`${JSON.stringify(m)}\n`);
    say({ hello: process.pid });
    let held = "";
    socket.setEncoding("utf8").on("data", (d) => {
      held += d;
      const lines = held.split("\n");
      held = lines.pop() ?? "";
      for (const line of lines) {
        const m = JSON.parse(line);
        if (m.op === "stop") {
          say({ n: m.n });
          process.emit("SIGTERM", "SIGTERM");
        } else if (m.op === "reset") {
          c = zero();
          say({ n: m.n });
        } else if (m.op === "report") say({ n: m.n, value: report() });
        else if (m.op === "profile") {
          profile.start();
          say({ n: m.n });
        } else if (m.op === "profiled") say({ n: m.n, value: profile.stop() });
      }
    });
  }
  if (cfg.whole) {
    if (cfg.profile) profile.start();
    process.on("exit", () => {
      const ended = performance.timeOrigin + performance.now();
      const { timeOrigin: born } = performance;
      const of = { born, began, ended, pid: process.pid, ppid: process.ppid };
      if (cfg.profile) save("profile", { ...of, profile: profile.stop() });
      if (cfg.count) save("count", { ...of, ...report() });
    });
  }
}

// The durable runner (card RN2, ADR 0001 decision 6, ADR 0056): the same
// GateMem sessions as the default runner (run.ts), each one Pi Durable task,
// checkpointed in the run's own folder and run several at once. Loaded only
// by run.ts's dynamic import under ENGRAM_RUNNER=durable; nothing else in
// the workspace imports this folder or @earendil-works/pi-durable.
//
// - One task per session (kind `engram.runner.session`): its input names the
//   session, its one phase runs it through sessionRunner (the default
//   runner's own code) and commits the row as the task's outcome. A crash
//   mid-session leaves the task unfinished; it is created abandonOnRestart,
//   so the next invocation's Harness aborts it without running its phase,
//   and the session is run as a new one, as the default runner reruns a
//   session it did not finish.
// - The checkpoints are a SQLite file in `<out>/durable/` (journal.ts's
//   DURABLE_DIR), never under ~/.engram. A session-scoped index document maps
//   each session to its task and records the run's fingerprint; the folder is
//   removed whenever the journal starts the folder afresh or merges into it.
// - results.jsonl stays the record a resume trusts (card RV1): rows are
//   written to it in the config's order, whatever order the tasks finish in,
//   so its bytes, events.jsonl's and summary.json's are the default runner's.
//   The checkpoints are trusted only for sessions results.jsonl does not hold:
//   a finished task's row is written from its outcome, not run again, and
//   without a spend check, since it was paid for and costs nothing more. So
//   under a ceiling or the cap a durable resume can end with more rows than
//   the default runner at the same spend (which would replay those sessions
//   from the cassettes on its next resume); its stop record then counts them
//   (`checkpointed_rows`).
// - At most `width` sessions are in the window (running, or finished and not
//   yet written): ENGRAM_RUNNER_WIDTH, default 4, at most 16. Before each new
//   session the journal's checks run as in the default runner (the run's
//   spend ceiling, card RV1; the programme's spend cap, card X22); no task
//   starts any other way, a reopen included. A live run under a ceiling or
//   a cap runs one session at a time: the cap's
//   estimate is the ledger's growth between checks, which only a serial run
//   keeps true, so the durable runner never passes a limit by more than the
//   default runner does.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { JsonValue } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai";
import {
  createRegistry,
  defineDoc,
  defineExtension,
  defineTask,
  Harness,
  type TaskId,
  type TaskRecord,
} from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { gatemem } from "@engram/bench";
import type { RunnerConfig } from "../config.ts";
import type { ProbeResult } from "../gatemem-probe.ts";
import { DURABLE_DIR, JournalMismatch, RUN_FILE, type RunIdentity, sessionId } from "../journal.ts";
import {
  type DurableReport,
  durableWidth,
  finishConfig,
  gatememSink,
  type PlannedSession,
  planSessions,
  type RunnerOptions,
  type RunnerResult,
  sessionRunner,
} from "../run.ts";

/** The checkpoint file in the run's durable folder. */
export const STORE_FILE = "harness.sqlite";
/** The task kind of one session; its version is the checkpoint's shape. */
export const SESSION_TASK = "engram.runner.session";

interface SessionInput {
  /** sessionId of the session: its item, condition, store and seed. */
  session: string;
}

/** A finished session's outcome: its row as the default runner would write it. */
interface SessionResult {
  row: JsonValue;
}

/** The session index: the run it belongs to, and each session's task. */
interface IndexState {
  [key: string]: JsonValue;
  fingerprint: string;
  tasks: { [session: string]: number };
}

/** The run's session index (one per checkpoint store). */
export const SessionIndex = defineDoc<IndexState>({
  kind: "engram.runner.index",
  version: 1,
  scope: "session",
  initial: () => ({ fingerprint: "", tasks: {} }),
});

/** Where a session in the window comes from. */
interface Slot {
  planned: PlannedSession;
  id: string;
  task: TaskId<SessionResult>;
  /** An earlier invocation finished it. */
  checkpointed: boolean;
}

export interface DurableOptions {
  /** Sessions at once; ENGRAM_RUNNER_WIDTH when unset. */
  width?: number;
}

/** What `run.json` of the journal's folder records: the fingerprint the checkpoints must share. */
function folderFingerprint(dir: string): string {
  return (JSON.parse(readFileSync(join(dir, RUN_FILE), "utf8")) as RunIdentity).fingerprint;
}

/** Whether a live run is held by a spend limit: the run's ceiling, or the programme's cap. */
function underLimit(config: RunnerConfig, options: RunnerOptions): boolean {
  if (options.live === undefined) return false;
  return config.spend_ceiling_usd !== undefined || options.journal?.cap?.cap !== undefined;
}

/**
 * Run a GateMem config on Pi Durable into its journal's folder. The files are
 * the default runner's; see the module comment for what differs inside.
 */
export async function runDurable(
  config: RunnerConfig,
  options: RunnerOptions,
  durable: DurableOptions = {},
): Promise<RunnerResult> {
  const journal = options.journal;
  if (journal === undefined) {
    throw new Error(
      `${config.name}: the durable runner checkpoints into the run's output folder; it needs one (make run writes into --out)`,
    );
  }
  if (journal.sealed) {
    throw new Error(
      `${config.name}: a merge runs no session; run it without ENGRAM_RUNNER=durable`,
    );
  }
  const width = underLimit(config, options) ? 1 : (durable.width ?? durableWidth());
  const domains = gatemem.loadDataset(config.data);
  const sink = gatememSink(config, options);
  const run = sessionRunner(config, options, sink.onUsage);
  const planned = planSessions(config, domains, options.shard);
  const byId = new Map(planned.map((p) => [sessionId(p.key), p]));
  // A session's own error, kept in memory so this invocation rethrows it as it was.
  const errors = new Map<string, unknown>();

  const Session = defineTask<SessionInput, { phase: "run" }, SessionResult>({
    name: SESSION_TASK,
    version: 1,
    initial: () => ({ phase: "run" }),
    phases: {
      run: async (task, runtime, context) => {
        const session = byId.get(task.input.session);
        let row: ProbeResult | undefined;
        let failure: string | undefined;
        try {
          if (session === undefined)
            throw new Error(`no session ${task.input.session} in ${config.name}`);
          row = await run(session);
        } catch (e) {
          errors.set(task.input.session, e);
          failure = e instanceof Error ? e.message : String(e);
        }
        await runtime.commit(
          () =>
            failure === undefined
              ? {
                  status: "terminal",
                  // The row as results.jsonl and events.jsonl will hold it: JSON
                  // (a row carries symbol keys, which the store refuses and
                  // JSON.stringify drops), so its bytes are the same either way.
                  outcome: {
                    status: "completed",
                    result: { row: JSON.parse(JSON.stringify(row)) as JsonValue },
                  },
                }
              : { status: "terminal", outcome: { status: "failed", error: { message: failure } } },
          context,
        );
      },
    },
    abort: async (_task, runtime, context) => {
      await runtime.commit(
        () => ({ status: "terminal", outcome: { status: "aborted", reason: "aborted" } }),
        context,
      );
    },
  });

  const ctx = BACKGROUND_CONTEXT;
  const dir = join(journal.dir, DURABLE_DIR);
  mkdirSync(dir, { recursive: true });
  const registry = createRegistry();
  registry.install(defineExtension({ name: "engram.runner", tasks: [Session] }));
  const harness = await Harness.open(
    await openNodeSqliteStorage(join(dir, STORE_FILE)),
    { models: createModels(), registry },
    ctx,
  );
  const report: DurableReport = { width, checkpointed: 0, ran: 0 };
  try {
    const root = await harness.root(ctx);
    const fingerprint = folderFingerprint(journal.dir);
    const index = await root.commit(async (tx) => {
      const doc = await tx.doc(SessionIndex);
      if (doc.fingerprint === "") doc.fingerprint = fingerprint;
      return { fingerprint: doc.fingerprint, tasks: { ...doc.tasks } };
    }, ctx);
    if (index.fingerprint !== fingerprint) {
      throw new JournalMismatch(
        `${dir} holds checkpoints of another run (fingerprint ${index.fingerprint}, not ${fingerprint}); start the folder afresh`,
      );
    }

    // An unfinished task an earlier invocation left (killed mid-session) never
    // runs its phase again: it was created abandonOnRestart, so the first
    // scheduling pass of this Harness abort-marks it, and its session is run
    // as a new one below, through the window and its own check. A task that
    // could resume would start the moment scheduling starts, all at once and
    // past both (review RN2-1). Checked here, before the first wait starts
    // the scheduler.
    // Any live task, Pi Durable's built-in generation, tool and compaction
    // tasks included: one the runner did not create abandon-on-restart could
    // run once scheduling starts, outside the window and the ledger.
    for (const t of (await harness.inspect(ctx)).tasks) {
      if (t.record.abandonOnRestart !== true) {
        throw new JournalMismatch(
          `${dir} holds an unfinished ${t.record.kind} task (${t.record.id}) that would resume past the spend checks; start the folder afresh`,
        );
      }
    }

    const window: Slot[] = [];
    const drain = async () => {
      const slot = window.shift() as Slot;
      const settled = await harness.waitForTask(slot.task, ctx);
      const outcome = settled.state.outcome;
      if (outcome.status !== "completed") {
        const own = errors.get(slot.id);
        if (own !== undefined) throw own;
        throw new Error(
          `session ${slot.id} ended ${outcome.status}${"error" in outcome && outcome.error ? `: ${outcome.error.message}` : ""}`,
        );
      }
      if (slot.checkpointed) report.checkpointed++;
      else report.ran++;
      sink.commit(outcome.result.row as unknown as ProbeResult);
    };
    const room = async () => {
      while (window.length >= width) await drain();
    };

    for (const p of planned) {
      if (sink.done(p.key)) continue;
      const id = sessionId(p.key);
      const known = index.tasks[id] as TaskId<SessionResult> | undefined;
      const record: TaskRecord<JsonValue, JsonValue, SessionResult> | undefined =
        known === undefined ? undefined : await harness.getTask(known, ctx);
      const status = record?.state.status;
      if (
        record !== undefined &&
        status === "terminal" &&
        record.state.outcome?.status === "completed"
      ) {
        await room();
        window.push({ planned: p, id, task: record.id, checkpointed: true });
        continue;
      }
      // A new session, or one whose task failed, was aborted or was left
      // unfinished: room in the window, the check, then a new task.
      await room();
      if (!(await sink.proceed())) break;
      const task = await root.commit(async (tx) => {
        const created = await tx.createTask(
          Session,
          { session: id },
          { ownership: { kind: "conversation" }, abandonOnRestart: true },
        );
        (await tx.doc(SessionIndex)).tasks[id] = created;
        return created;
      }, ctx);
      window.push({ planned: p, id, task, checkpointed: false });
    }
    while (window.length > 0) await drain();
    // A stop says how many of its rows were written from checkpoints without
    // a check, so a record with more rows than the default runner's names why.
    if (sink.stopped !== undefined && report.checkpointed > 0) {
      sink.stopped = { ...sink.stopped, checkpointed_rows: report.checkpointed };
    }
  } finally {
    await harness.close(ctx);
  }
  return finishConfig(config, sink, options, report);
}

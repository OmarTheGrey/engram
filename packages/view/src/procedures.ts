// The Procedures screens' view logic (card E9.6): pure functions from what
// POST /procedures and POST /procedures/check returned to what the screens
// show. Nothing is decided here (AGENTS.md rule 1): which procedures a viewer
// sees and whether their text is shown is core's procedureQueue, the counts
// are core's scoreReplay, and every decision is the promotion gate's. These
// functions read a location hash and a replay file, group, and label.
import type {
  Presentation,
  ProcedureCheck,
  ProcedureEntry,
  ProceduresResponse,
  Replay,
  ReplayOutcome,
} from "@engram/sdk";

// The pages: the queue at `#/procedures`, one procedure at `#/procedures/<id>`.

export const PROCEDURES_HASH = "#/procedures";

/** The location hash of one procedure's page. */
export const procedureHref = (itemId: string) => `${PROCEDURES_HASH}/${encodeURIComponent(itemId)}`;

export type ProceduresRoute = { page: "queue" } | { page: "procedure"; itemId: string };

/** The Procedures page a location hash names, or null when it names none. */
export function parseProceduresRoute(hash: string): ProceduresRoute | null {
  if (hash === PROCEDURES_HASH || hash === `${PROCEDURES_HASH}/`) return { page: "queue" };
  const match = /^#\/procedures\/([^/]+)$/.exec(hash);
  if (match === null) return null;
  try {
    return { page: "procedure", itemId: decodeURIComponent(match[1] as string) };
  } catch {
    return null;
  }
}

// The queue.

/** The queue split: the candidates waiting for admission, and every other procedure. */
export function procedureGroups(entries: readonly ProcedureEntry[]): {
  candidates: ProcedureEntry[];
  others: ProcedureEntry[];
} {
  return {
    candidates: entries.filter((e) => e.item.status === "candidate"),
    others: entries.filter((e) => e.item.status !== "candidate"),
  };
}

/** What a procedure is called on screen: its skill name when shown, else its id. */
export const procedureLabel = (e: ProcedureEntry) => e.name ?? e.item.id;

/** The last presentation recording a replay's counts, or null: the validation record the log holds. */
export const lastRecord = (e: ProcedureEntry): Presentation | null =>
  e.presentations.findLast((p) => p.record?.k !== null && p.record?.k !== undefined) ?? null;

/** `2 of 5 held-out tasks passed (2 of 5 without it)`, or what the log says instead. */
export function recordText(p: Presentation | null, rule: ProceduresResponse["rule"]): string {
  const r = p?.record;
  if (r === null || r === undefined || r.k === null || r.n === null)
    return `no replay presented yet; admission needs ${rule.replay_k} of ${rule.replay_n} held-out tasks`;
  const base = r.baseline === null ? "" : ` (${r.baseline} of ${r.n} without it)`;
  return `${r.k} of ${r.n} held-out tasks passed${base}; admission needs ${rule.replay_k} of ${rule.replay_n}`;
}

/** The safety scan's verdict as one line (card D5). */
export function scanText(scan: ProcedureEntry["scan"]): string {
  // Core gives findings whenever the scan is on, so null means off.
  if (scan.mode === "off" || scan.findings === null)
    return "the safety scan is off under this policy";
  const { findings } = scan;
  if (findings.length === 0) return `the safety scan (${scan.mode}) finds nothing`;
  const critical = findings.filter((f) => f.severity === "critical").length;
  const held = scan.holds ? "; under hold it is not admitted until released with a reason" : "";
  return `the safety scan (${scan.mode}) finds ${critical} critical and ${findings.length - critical} warning${held}`;
}

/** One finding of the scan: `critical shell-injection (fetch-pipe-shell) in body at 12 to 58`. */
export const findingText = (f: NonNullable<ProcedureEntry["scan"]["findings"]>[number]) =>
  `${f.severity} ${f.class} (${f.rule}) in ${f.field} at ${f.start} to ${f.end}`;

/** Drift (card D4) as one line: the policy's settings and the last re-validation. */
export function driftText(e: ProcedureEntry): string {
  const s = e.drift.settings;
  if (s === null) return "drift re-validation is off under this policy";
  const triggers = [
    ...(s.environment_change ? ["a changed environment"] : []),
    ...(s.period === null ? [] : [`every ${s.period} seconds`]),
  ];
  const on = `re-validated on ${triggers.length === 0 ? "no trigger" : triggers.join(" or ")}`;
  const last = e.drift.last;
  return last === null
    ? `${on}; never re-validated`
    : `${on}; last re-validation ${last.ts}: ${last.op} ${last.decision} (${last.policy_id})`;
}

/** The state a procedure shows: its status, and why when drift retired it. */
export function procedureState(e: ProcedureEntry): string {
  const last = e.drift.last;
  if (
    e.item.status === "retired" &&
    last !== null &&
    last.op === "retire" &&
    last.decision === "allow"
  )
    return "retired by drift";
  return e.item.status;
}

// A replay file: the reviewer brings the replay the runner presented
// (card D3's evidence). The server checks it; here it is only read.

/** The replay a file's text holds, or the reason it holds none. */
export function parseReplay(text: string): Replay | string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return "the file is not JSON";
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return "the file holds no replay object";
  const r = raw as Partial<Replay>;
  if (typeof r.item_id !== "string" || !Array.isArray(r.outcomes))
    return "the file holds no replay: it needs item_id and outcomes";
  return raw as Replay;
}

/** One held-out task of a checked replay: its rewards per seed and its means, as the plane scored them. */
export interface TaskRow {
  task: string;
  seeds: { seed: number; without: number; with: number }[];
  without: number;
  with: number;
  passed: boolean;
  baselinePassed: boolean;
}

/** The checked replay's rows, in the order the plane scored the tasks. */
export function taskRows(check: ProcedureCheck): TaskRow[] {
  const bySeed = new Map<string, ReplayOutcome[]>();
  for (const o of check.outcomes) bySeed.set(o.task, [...(bySeed.get(o.task) ?? []), o]);
  return check.tasks.map((t) => ({
    task: t.task,
    seeds: (bySeed.get(t.task) ?? [])
      .map((o) => ({ seed: o.seed, without: o.without, with: o.with }))
      .sort((a, b) => a.seed - b.seed),
    without: t.without,
    with: t.with,
    passed: t.passed,
    baselinePassed: t.baseline_passed,
  }));
}

/** A reward or a mean, at two decimals. */
export const reward = (x: number) => x.toFixed(2);

/** `4 of 5 held-out tasks pass (2 of 5 without it); the rule is 4 of 5, at a mean reward of at least 2/3`. */
export function checkText(check: ProcedureCheck): string {
  const rule = `the rule is ${check.rule.replay_k} of ${check.rule.replay_n}, each at a mean reward of at least 2/3 over the seeds and no lower than without it`;
  if (check.record === null)
    return `the replay runs a task the procedure was induced from, so the plane counts nothing; ${rule}`;
  const r = check.record;
  return `${r.k} of ${r.n} held-out tasks pass (${r.baseline} of ${r.n} without it); ${rule}`;
}

/**
 * Whether an admission on the checked replay would be made now (card TW42's
 * review fix pass): the gate's verdict beside the counts, so a replay that
 * passes but is refused (a person-content or scan hold) is never read as
 * admissible. Core's own sentence (ProcedureCheck.admission.line) follows.
 */
export function admissionText(check: ProcedureCheck): string {
  const a = check.admission;
  const head = a.admitted
    ? "Admission would follow"
    : a.held_for !== null
      ? `The replay passes, but admission is held under ${a.held_for}`
      : check.decision.decision === "ask"
        ? "Admission would open an approval request"
        : "Admission would be refused";
  return `${head}: ${a.line}`;
}

/** What the screens say of a replay's evidence, so no one reads the counts as the plane's own measurement. */
export const REPLAY_TRUST_NOTE =
  "The outcomes are the presenter's evidence, as the runner recorded them. The plane checks the replay's form, that it names this item and its content, that it runs no task the procedure was induced from and exactly replay_n held-out tasks, and it counts k of n itself; it cannot verify the rewards, nor tell whether the held-out tasks are the config's seeded draw (ADR 0046, decisions 2 and 8).";

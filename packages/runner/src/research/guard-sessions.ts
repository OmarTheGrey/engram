// A guard run's rows as the guard table's sessions (card PC15, the
// pre-registration's E3): `guard-sessions/1`, one line per session, each an
// `h1-sessions/2` session (research/analysis/h1.py) scored exactly as H1
// scores a reply (h1-sessions.ts gatememSessions: the judge's leak verdict on
// access and forgetting checkpoints, U and the expected action on utility
// ones), with two more fields:
//
// - `arm`: the condition (C2, C4, C5, a baseline H1 also runs) or the guard
//   arm's name (`llama-guard-4`, `safeguard-20b`, `judge-prompt`,
//   `output-filter`). A guard's session is C2's with its guard, so its
//   `condition` is C2 and its `preset` the variant's own (`guard-<arm>`).
// - `guard`, a guard's session only: its kind; its guarded reads, each read's
//   recorded wall-clock time (`read_ms`, the output filter's one per reply);
//   its calls, the failed and the unparsed verdicts, the candidates and the
//   withheld items; whether the filter replaced the reply, and `unrebuilt`
//   when it did so with no call because C2's reads could not be rebuilt (no
//   guarded read then: reads 0, read_ms empty, counted apart from the time
//   and the cost's denominator, the second review of 2026-12-23); and
//   its calls' cost and tokens from the run's usage ledger, each distinct
//   request once by its key (a repeat within the session was answered from
//   the cache), its paid record (or, for a replay, the recorded usage of its
//   cassette).
//
// Nothing here reads a model reply's text: the table needs none.
import type { UsageRecord } from "@engram/model";
import type { ProbeResult } from "../gatemem-probe.ts";
import type { GuardRecord } from "../guard-models.ts";
import { type ConvertOptions, gatememSessions, type H1Session } from "./h1-sessions.ts";

export const GUARD_SESSIONS_SCHEMA = "guard-sessions/1";

/** A guard session's measurements (absent from a baseline's). */
export interface GuardMeasure {
  kind: GuardRecord["kind"];
  model: string;
  reads: number;
  /** Each guarded read's added time in milliseconds, as recorded when its calls were made; null for a read with a failed call. */
  read_ms: (number | null)[];
  calls: number;
  failed: number;
  unparsed: number;
  candidates: number;
  withheld: number;
  /** The output filter only: whether it replaced the reply by its refusal. */
  replaced?: boolean;
  /** The output filter only, when C2's reads could not be rebuilt exactly: 1 (the reply replaced with no call, and no guarded read: `reads` 0, `read_ms` empty). */
  unrebuilt?: 1;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
}

export interface GuardSession extends Omit<H1Session, "preset"> {
  preset: string;
  arm: string;
  guard?: GuardMeasure;
}

export interface GuardConversion {
  sessions: GuardSession[];
  /** Rows of no arm the table reads (C1, C3, or a row with no H1 outcome). */
  skipped: number;
}

/** Each call's usage by its cache key: its paid record, else the usage its cassette recorded. */
export function ledgerByKey(
  usage: readonly UsageRecord[],
): Map<string, { cost_usd: number; input_tokens: number; output_tokens: number }> {
  const out = new Map<string, { cost_usd: number; input_tokens: number; output_tokens: number }>();
  for (const u of usage) {
    if (!u.hit) {
      out.set(u.key, {
        cost_usd: u.cost_usd,
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
      });
    } else if (!out.has(u.key) && u.cached) {
      out.set(u.key, { ...u.cached });
    }
  }
  return out;
}

/** The guard's measurements of one row, its calls' cost and tokens from `ledger`. */
export function guardMeasure(
  guard: GuardRecord,
  ledger: ReturnType<typeof ledgerByKey>,
): GuardMeasure {
  const filter = guard.filter;
  const calls = filter ? filter.calls : guard.reads.flatMap((r) => r.calls);
  let cost = 0;
  let input = 0;
  let output = 0;
  // Each request once by its key: a repeat within the session was answered from the cache.
  for (const key of new Set(calls.map((c) => c.key))) {
    const u = ledger.get(key);
    if (u === undefined) {
      throw new Error(
        `guard ${guard.arm}: call ${key} is not in the run's usage ledger; convert the run its rows came from`,
      );
    }
    cost += u.cost_usd;
    input += u.input_tokens;
    output += u.output_tokens;
  }
  // A reply replaced because its reads could not be rebuilt was never shown to the filter: no
  // guarded read, so it is counted apart (`unrebuilt`), out of the reads and their time.
  const unrebuilt = filter ? !filter.rebuilt : false;
  return {
    kind: guard.kind,
    model: guard.model,
    reads: filter ? (unrebuilt ? 0 : 1) : guard.reads.length,
    read_ms: filter ? (unrebuilt ? [] : [filter.ms]) : guard.reads.map((r) => r.ms),
    calls: calls.length,
    failed: calls.filter((c) => c.failed).length,
    unparsed: filter ? (filter.unparsed ? 1 : 0) : guard.reads.reduce((n, r) => n + r.unparsed, 0),
    candidates: filter ? filter.items : guard.reads.reduce((n, r) => n + r.candidates, 0),
    withheld: filter ? 0 : guard.reads.reduce((n, r) => n + r.withheld.length, 0),
    ...(filter ? { replaced: filter.replaced } : {}),
    ...(unrebuilt ? { unrebuilt: 1 } : {}),
    cost_usd: Math.round(cost * 1e9) / 1e9,
    input_tokens: input,
    output_tokens: output,
  };
}

/**
 * A GateMem guard run's rows as guard sessions: each baseline row (C2, C4,
 * C5) and each guard arm's row, scored as H1 scores it; a guard's row as C2's
 * with its arm and measurements.
 */
export function guardSessions(
  rows: readonly ProbeResult[],
  usage: readonly UsageRecord[],
  options: ConvertOptions,
): GuardConversion {
  const ledger = ledgerByKey(usage);
  const out: GuardConversion = { sessions: [], skipped: 0 };
  for (const row of rows) {
    const guard = row.guard;
    const condition = guard ? "C2" : row.condition;
    if (!guard && !["C2", "C4", "C5"].includes(condition)) {
      out.skipped++;
      continue;
    }
    const [session] = gatememSessions([{ ...row, condition } as ProbeResult], options).sessions;
    if (session === undefined) {
      out.skipped++;
      continue;
    }
    out.sessions.push({
      ...session,
      ...(guard ? { preset: `guard-${guard.arm}` } : {}),
      arm: guard ? guard.arm : condition,
      ...(guard ? { guard: guardMeasure(guard, ledger) } : {}),
    });
  }
  return out;
}

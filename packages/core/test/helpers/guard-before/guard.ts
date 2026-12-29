// Card GV59d1's oracle: the guard (plane/guard.ts) as it stood at 1eaaf4626, before the card,
// its comments left out (they are in that commit) and its imports from src for
// everything the card did not change. The guard it gives resolves the asker's
// reach from its principal snapshot and reads every candidate whole.
// Frozen: test/property/guard-hits.test.ts holds src's guard to its answers,
// byte for byte. Never edited to follow src.
import { createHash, createHmac } from "node:crypto";
import { type Actor, ActorShape, InvalidCallError } from "../../../src/actor.ts";
import type { DigestKey } from "../../../src/crypto/digest-key.ts";
import { DbConnectionLostError } from "../../../src/db/db.ts";
import { checkCall } from "../../../src/plane/write.ts";
import type { PlaneDeps, ReadResult } from "../../../src/plane.ts";
import { Id } from "../../../src/schema.ts";
import {
  DeadlineMissError,
  filteredRead,
  type RankReport,
  READ_STAGES,
  type ReadStage,
} from "./read.ts";

export const GUARD_K_DEFAULT = 10;
export const GUARD_K_MAX = 100;
export const GUARD_CANDIDATES_MAX = 200;
export const GUARD_AUDIENCE_MAX = 1000;
export const GUARD_DEADLINE_MAX_MS = 60_000;
export const GUARD_DEADLINE_ID = "engram/guard/deadline";
export const GUARD_FETCH_LIMIT_ID = "engram/guard/fetch-limit";
export const GUARD_CONNECTION_LOST_ID = "engram/guard/connection-lost";
export const GUARD_CAP_ID = "engram/guard/cap";
export const GUARD_OVERLOADED_ID = "engram/guard/overloaded";
export const GUARD_RATE_ID = "engram/guard/rate";
export const GUARD_STAGES = READ_STAGES;
export type GuardStage = ReadStage;

export interface GuardQuery {
  question: string;
  k?: number;
  purpose?: string;
  audience?: readonly Actor[];
  deadline_ms?: number;
  candidates?: readonly string[];
  at: string;
}

export type GuardTimings = Record<GuardStage, number>;

export interface GuardCut {
  rule:
    | typeof GUARD_DEADLINE_ID
    | typeof GUARD_FETCH_LIMIT_ID
    | typeof GUARD_CONNECTION_LOST_ID
    | typeof GUARD_OVERLOADED_ID
    | typeof GUARD_RATE_ID;
  stage: "lock" | "fetch" | "rank" | "admission";
  fetched: number;
  ranked: number;
}

export function refusedGuard(rule: typeof GUARD_OVERLOADED_ID | typeof GUARD_RATE_ID): GuardResult {
  return {
    items: [],
    explanations: [],
    filtered: 0,
    event: null,
    decision_id: null,
    policy_id: rule,
    timings: null,
    complete: false,
    cut: { rule, stage: "admission", fetched: 0, ranked: 0 },
  };
}

export interface GuardResult {
  items: ReadResult["items"];
  explanations: ReadResult["explanations"];
  filtered: number;
  event: ReadResult["event"] | null;
  decision_id: string | null;
  policy_id: string;
  timings: GuardTimings | null;
  complete: boolean;
  cut: GuardCut | null;
}

export interface DecidedGuard extends GuardResult {
  event: ReadResult["event"];
  decision_id: string;
}

export interface GuardAudience {
  actors: readonly Actor[];
  size: number;
  digest: string;
}

const AUDIENCE_TAG = "engram.audience-digest.v1\u0000";

export function audienceDigest(key: DigestKey | undefined, ids: Iterable<string>): string {
  const input = `${AUDIENCE_TAG}${[...new Set(ids)].sort().join("\n")}`;
  if (key === undefined) return `sha256:${createHash("sha256").update(input).digest("hex")}`;
  return `hmac-sha256:${key.id}:${createHmac("sha256", key.key).update(input).digest("hex")}`;
}

function audienceOf(
  value: unknown,
  asker: Actor,
  key: () => DigestKey | undefined,
): GuardAudience | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value))
    throw new InvalidCallError("Plane.guard: audience must be a list of actors");
  for (const [n, member] of value.entries()) {
    const a = ActorShape.safeParse(member);
    if (!a.success)
      throw new InvalidCallError(
        `Plane.guard: audience member ${n} is not an actor: ${a.error.issues.map((i) => `${i.path.join(".") || "actor"}: ${i.message}`).join("; ")}`,
      );
  }
  const given = new Set((value as Actor[]).map((m) => m.id)).size;
  if (given > GUARD_AUDIENCE_MAX)
    throw new InvalidCallError(
      `Plane.guard: audience names ${given} distinct actor ids; a guard takes at most ${GUARD_AUDIENCE_MAX}`,
    );
  const distinct = new Map<string, Actor>();
  for (const m of value as Actor[]) {
    if (m.id === asker.id) continue;
    const key = JSON.stringify([m.id, m.level, [...new Set(m.memberships)].sort()]);
    if (!distinct.has(key)) distinct.set(key, m);
  }
  const actors = [...distinct.values()];
  if (actors.length === 0) return undefined;
  const ids = new Set(actors.map((m) => m.id));
  return { actors, size: ids.size, digest: audienceDigest(key(), ids) };
}

function candidatesOf(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value))
    throw new InvalidCallError("Plane.guard: candidates must be a list of item ids");
  if (value.length > GUARD_CANDIDATES_MAX)
    throw new InvalidCallError(
      `Plane.guard: candidates holds ${value.length} ids; a retriever may propose at most ${GUARD_CANDIDATES_MAX}`,
    );
  for (const [n, id] of value.entries())
    if (typeof id !== "string" || !Id.safeParse(id).success)
      throw new InvalidCallError(
        `Plane.guard: candidate ${n} is ${JSON.stringify(id)}; expected an item id (a UUIDv7)`,
      );
  const seen = new Set<string>();
  return (value as string[]).filter((id) => {
    const key = id.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function deadlineOf(value: unknown, timer: (() => number) | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > GUARD_DEADLINE_MAX_MS
  )
    throw new InvalidCallError(
      `Plane.guard: deadline_ms must be a time in milliseconds from 0 to ${GUARD_DEADLINE_MAX_MS}, not ${JSON.stringify(value)}`,
    );
  if (timer === undefined)
    throw new InvalidCallError(
      "Plane.guard: a deadline needs the plane's injected timer (PlaneDeps.timer), since core reads no clock",
    );
  return value;
}

function cutOf(r: RankReport | undefined): GuardCut | null {
  if (r === undefined) return null;
  const counts = { fetched: r.fetched, ranked: r.ranked };
  if (r.ranked < r.admitted) return { rule: GUARD_DEADLINE_ID, stage: "rank", ...counts };
  if (r.fetchCut)
    return {
      rule: r.byDeadline ? GUARD_DEADLINE_ID : GUARD_FETCH_LIMIT_ID,
      stage: "fetch",
      ...counts,
    };
  return null;
}

export async function guard(
  deps: PlaneDeps,
  actor: Actor,
  query: GuardQuery,
): Promise<GuardResult> {
  const timer = deps.timer;
  const start = timer?.();
  checkCall(actor, query?.at, "guard");
  const { question } = query;
  if (typeof question !== "string" || question.trim() === "")
    throw new InvalidCallError("Plane.guard: the question must be text with at least one word");
  const k = query.k ?? GUARD_K_DEFAULT;
  if (typeof k !== "number" || !Number.isInteger(k) || k < 1 || k > GUARD_K_MAX)
    throw new InvalidCallError(
      `Plane.guard: k must be an integer from 1 to ${GUARD_K_MAX}, not ${JSON.stringify(query.k)}`,
    );
  const candidates = candidatesOf(query.candidates);
  const deadline = deadlineOf(query.deadline_ms, timer);
  const r = deps.retrieval;
  if (
    r?.pipeline === "index" &&
    r.fetch !== undefined &&
    (typeof r.fetch !== "number" || !Number.isInteger(r.fetch) || r.fetch < 1)
  )
    throw new InvalidCallError(
      `Plane.guard: the text index's fetch limit must be a whole number of at least 1, not ${JSON.stringify(r.fetch)}`,
    );
  const audience = audienceOf(query.audience, actor, () => deps.digest?.current);
  const marks: Partial<Record<GuardStage, number>> = {};
  let report: RankReport | undefined;
  const left =
    deadline === undefined || timer === undefined || start === undefined
      ? undefined
      : () => deadline - (timer() - start);
  const hooks = {
    cap: k,
    ...(candidates === undefined ? {} : { candidates }),
    ...(timer === undefined
      ? {}
      : {
          mark: (stage: GuardStage) => {
            marks[stage] = timer();
          },
        }),
    report: (rr: RankReport) => {
      report = rr;
    },
    ...(left === undefined ? {} : { left }),
    ...(audience === undefined ? {} : { audience }),
  };
  const readQuery = {
    text: question,
    at: query.at,
    ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
  };
  let read: ReadResult;
  try {
    read = await filteredRead(deps, actor, readQuery, undefined, hooks);
  } catch (e) {
    if (e instanceof DbConnectionLostError)
      return {
        items: [],
        explanations: [],
        filtered: 0,
        event: null,
        decision_id: null,
        policy_id: GUARD_CONNECTION_LOST_ID,
        timings: start === undefined ? null : timingsOf(start, marks),
        complete: false,
        cut: { rule: GUARD_CONNECTION_LOST_ID, stage: "lock", fetched: 0, ranked: 0 },
      };
    if (!(e instanceof DeadlineMissError)) throw e;
    return {
      items: [],
      explanations: [],
      filtered: 0,
      event: null,
      decision_id: null,
      policy_id: GUARD_DEADLINE_ID,
      timings: start === undefined ? null : timingsOf(start, marks),
      complete: false,
      cut: { rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 },
    };
  }
  const cut = cutOf(report);
  return {
    items: read.items,
    explanations: read.explanations,
    filtered: read.filtered,
    event: read.event,
    decision_id: read.event.id,
    policy_id: read.event.policy_id,
    timings: start === undefined ? null : timingsOf(start, marks),
    complete: cut === null,
    cut,
  };
}

function timingsOf(start: number, marks: Partial<Record<GuardStage, number>>): GuardTimings {
  let previous = start;
  const out = {} as GuardTimings;
  for (const stage of GUARD_STAGES) {
    const end = marks[stage] ?? previous;
    out[stage] = Math.max(0, end - previous);
    previous = end;
  }
  return out;
}

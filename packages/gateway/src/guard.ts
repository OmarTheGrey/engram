// The guard of one request (card GV36): the server's own POST /guard, called
// in process on its app (createApp) as the caller, with the caller's own
// credential. The app binds and attests the actor, resolves the audience
// (card GV34), applies the deadline (card GV7) and, where it has one, its
// admission control (card GV22), so the gateway repeats none of it and calls
// nothing else of the plane. This module only reads the answer, and fails
// closed: an answer that is not a guard's releases nothing.
import {
  type Actor,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_ID,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
} from "@engram/core";
import type { contract } from "@engram/server";
import { recallDetails, tagRecall } from "@engram/tag";
import { GatewayError } from "./errors.ts";

type GuardResponse = (typeof contract.GuardResponse)["_output"];

/**
 * How a request's guard ended. `complete`: every stage ran. `cut`: a shorter
 * context, every item of it admitted. `undecided`: its deadline passed before
 * it took the log's lock, so nothing was released or recorded. `none`: the
 * request asks nothing in words, so no guard ran and nothing was released.
 */
export type GuardState = "complete" | "cut" | "undecided" | "none";

/** One item the guard released to the model, by id; its content is only ever in the memory tag. */
export interface ReleasedItem {
  item_id: string;
  scope: string;
  rank: number;
  /** The rule that admitted it. */
  policy_id: string;
}

/** What a guard released. */
export interface Release {
  state: GuardState;
  /** The read event's id, which engram explain takes; null when none was recorded. */
  read_id: string | null;
  /** The rule and the stage of a cut. */
  cut: { rule: string; stage: string } | null;
  released: ReleasedItem[];
  /** The memory tag shown to the model; undefined when nothing was released. */
  memory: string | undefined;
  /** The released items as core's citation check reads them. */
  evidence: { item_id: string; content: string; fact: null }[];
}

/** No guard ran, so nothing was released. */
export const NOTHING: Release = {
  state: "none",
  read_id: null,
  cut: null,
  released: [],
  memory: undefined,
  evidence: [],
};

/** What a guard asks, beside who asks. */
export interface GuardAsk {
  question: string;
  deadline_ms: number;
  k?: number;
  audience?: string[];
  purpose?: string;
}

/** An app's fetch, as createApp gives it. */
export type Fetch = (request: Request) => Response | Promise<Response>;

const unavailable = (why: string) =>
  new GatewayError(
    503,
    "guard_unavailable",
    `the guard ${why}, so no memory was released and the model was not called`,
  );

/**
 * Card GV21: the server's codes for a log that cannot answer, kept as they
 * are: a lost lease is this process's until it is started again elsewhere,
 * where a lost connection is made again by the next question.
 */
const LOG_CODES: readonly unknown[] = ["lease_lost", "log_unavailable"];

const logCannotAnswer = (code: string, why: string) =>
  new GatewayError(503, code, `${why}; no memory was released and the model was not called`);

/**
 * Asks the guard as `actor`, with `authorization` as the caller sent it, and
 * reads what it released. Throws a GatewayError, nothing released, when the
 * guard refused the request, was refused by admission control or failed.
 */
export async function askGuard(
  guard: Fetch,
  base: string,
  actor: Actor,
  authorization: string | null,
  ask: GuardAsk,
): Promise<Release> {
  let response: Response;
  let body: unknown;
  try {
    response = await guard(
      new Request(`${base}/api/v1/guard`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(authorization === null ? {} : { authorization }),
        },
        body: JSON.stringify({ actor, ...ask }),
      }),
    );
    body = await response.json();
  } catch {
    throw unavailable("could not be asked");
  }
  if (response.status !== 200) {
    const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    const said = error?.message;
    const message = typeof said === "string" ? said : `the guard answered ${response.status}`;
    if (response.status === 413)
      throw new GatewayError(
        413,
        "question_too_large",
        "the last user message is too long for the guard to match; nothing was released and the model was not called",
      );
    if (response.status === 503 && LOG_CODES.includes(error?.code))
      throw logCannotAnswer(error?.code as string, message);
    if (response.status >= 500) throw unavailable(`failed (${response.status})`);
    const retry = response.headers.get("retry-after");
    throw new GatewayError(response.status, "guard_refused", message, {
      headers: retry === null ? {} : { "retry-after": retry },
    });
  }
  const g = body as GuardResponse;
  if (!Array.isArray(g.items) || !Array.isArray(g.explanations))
    throw unavailable("gave no answer it could read");
  const rule: string = g.policy_id;
  // Card GV22: the server's admission control refused the guard whole.
  if (rule === GUARD_OVERLOADED_ID || rule === GUARD_RATE_ID)
    throw new GatewayError(
      rule === GUARD_RATE_ID ? 429 : 503,
      rule === GUARD_RATE_ID ? "guard_rate_limited" : "guard_overloaded",
      `the guard was refused before it decided (${rule}), so no memory was released and the model was not called; try again after the time in Retry-After`,
      { headers: { "retry-after": response.headers.get("retry-after") ?? "1" } },
    );
  const cut = g.cut === null ? null : { rule: g.cut.rule as string, stage: g.cut.stage as string };
  if (g.decision_id === null) {
    // No event, so nothing may be released (plan rule 5), whatever the answer
    // holds; and only a missed deadline is a reason to go on without memory. A
    // reason this gateway does not know stops the request, never told as one.
    if (g.items.length > 0) throw unavailable("answered without its record");
    if (rule === GUARD_CONNECTION_LOST_ID)
      throw logCannotAnswer(
        "log_unavailable",
        "the connection to the log's database was lost during the guard, whose read may be on record: ask again",
      );
    if (rule !== GUARD_DEADLINE_ID) throw unavailable(`decided nothing (${rule})`);
    return { ...NOTHING, state: "undecided", cut };
  }
  const details = recallDetails(g.decision_id, g.policy_id, g.filtered, g.items, g.explanations);
  const { items } = details;
  // Under responses.noninterference the answer has no filtered count, and
  // the registered tag writes one, so the attribute is dropped (card GV31).
  const tag = tagRecall(details).replace(' filtered="undefined"', "");
  return {
    state: cut === null ? "complete" : "cut",
    read_id: g.decision_id,
    cut,
    released: items.map((i) => ({
      item_id: i.item_id,
      scope: i.scope,
      rank: i.rank,
      policy_id: i.policy_id,
    })),
    memory: items.length === 0 ? undefined : tag,
    evidence: items.map((i) => ({ item_id: i.item_id, content: i.content, fact: null })),
  };
}

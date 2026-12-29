// What the Govern console asks the server (card GV24), every call through the
// generated client and none to anything else: the viewer's events (POST
// /events, the timeline's route), the guard's recorded statistics against the
// console's service level (POST /guard/stats), the withheld-recall counts
// (POST /guard/withheld), view as (POST /guard/view-as), the policy (GET
// /policy) and the audit statement of the whole log for the viewer (POST
// /audit/export), whose chain head and checkpoint the chain page shows. None
// of them runs a timing; the latency page reads what the server recorded.
import { CONSOLE_BUDGET } from "@engram/view";
import type {
  Actor,
  EngramClient,
  GuardStatsResponse,
  MemoryEvent,
  PolicyResponse,
  ViewAsResponse,
  WithheldResponse,
} from "./api/index.ts";
import { UnreachableError } from "./console/live.ts";
import type { Loaded, Missing } from "./console/parts.tsx";
import { ApiError, fail } from "./data.ts";

/** What a status means where the call says nothing else: a 400 is a request the server does not take as written. */
const BY_STATUS: Record<number, Missing> = { 401: "key", 403: "refused", 400: "invalid" };
/**
 * What it means of a call the page makes up itself, with nothing typed in it:
 * a 400 is then the server's option, or its log, refusing the answer.
 */
export const OPERATOR = { 400: "unanswered" } as const;

/**
 * Why a call gave no data (card GV24's review, finding 5): the server needs a
 * key (401), the viewer may not see it (403), this server does not answer it
 * or refuses what was typed (400), no server answered at all, or it failed.
 */
export function failureOf(
  e: unknown,
  means: Readonly<Record<number, Missing>> = {},
): { state: Missing; message: string; code?: string } {
  const message = e instanceof Error ? e.message : String(e);
  if (e instanceof UnreachableError) return { state: "down", message };
  if (e instanceof ApiError)
    return {
      state: means[e.status] ?? BY_STATUS[e.status] ?? "error",
      message,
      ...(e.code === undefined ? {} : { code: e.code }),
    };
  return { state: "error", message };
}

/** A call's answer as a panel's state; `means` says what a status means of this call. */
export async function loaded<T>(
  call: Promise<T>,
  means?: Readonly<Record<number, Missing>>,
): Promise<Loaded<T>> {
  try {
    return { state: "ready", data: await call };
  } catch (e) {
    return failureOf(e, means);
  }
}

/** The events the viewer may see, in log order. */
export async function fetchEvents(client: EngramClient, viewer: Actor): Promise<MemoryEvent[]> {
  const { data, error, response } = await client.POST("/api/v1/events", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data.events;
}

/** The guard's statistics since the server started, with the console's service level rows. */
export async function fetchGuardStats(client: EngramClient): Promise<GuardStatsResponse> {
  const { data, error, response } = await client.POST("/api/v1/guard/stats", {
    body: { budget: { ...CONSOLE_BUDGET, stages_ms: { ...CONSOLE_BUDGET.stages_ms } } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** The withheld-recall counts at a minimum (the server's default when absent). */
export async function fetchWithheld(
  client: EngramClient,
  minimum?: number,
): Promise<WithheldResponse> {
  const { data, error, response } = await client.POST("/api/v1/guard/withheld", {
    body: minimum === undefined ? {} : { minimum },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** View as: what `as`'s guard would be given of the viewer's own read of `question`. */
export async function fetchViewAs(
  client: EngramClient,
  viewer: Actor,
  request: { as: Actor; question: string; purpose?: string; k?: number },
): Promise<ViewAsResponse> {
  const { data, error, response } = await client.POST("/api/v1/guard/view-as", {
    body: {
      actor: viewer,
      as: request.as,
      question: request.question,
      ...(request.purpose === undefined ? {} : { purpose: request.purpose }),
      ...(request.k === undefined ? {} : { k: request.k }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** The policy the workspace decides with. */
export async function fetchPolicy(client: EngramClient): Promise<PolicyResponse> {
  const { data, error, response } = await client.GET("/api/v1/policy");
  if (data === undefined) fail(response, error);
  return data;
}

/** The earliest and latest times the audit window takes: the whole log. */
export const WHOLE_WINDOW = {
  from: "1970-01-01T00:00:00.000Z",
  to: "9999-12-31T23:59:59.999Z",
} as const;

/** How far the server's check of the chain is. */
export interface ChainProgress {
  read: number;
  of: number;
  /** The events read for the counts, after every link. */
  counted: number;
}

/** About how long the server checks the chain before it says how far it is, so the page's other calls are not kept waiting. */
const CHECK_STEP_MS = 100;

/**
 * The audit statement of the whole log, counted for the viewer (unsigned; the
 * chain page reads its head). Every entry is verified before it is answered,
 * a step a call (card GV59d4), `onProgress` told after each; `live` false
 * ends the asking, and nothing is answered then. The first call begins a check
 * of its own, and each after it gives back the id of that one, so what is
 * answered was checked since it was asked for.
 */
export async function fetchAudit(
  client: EngramClient,
  viewer: Actor,
  onProgress: (progress: ChainProgress) => void = () => {},
  live: () => boolean = () => true,
): Promise<unknown> {
  let check: string | undefined;
  while (live()) {
    const { data, error, response } = await client.POST("/api/v1/audit/export", {
      body: {
        actor: viewer,
        ...WHOLE_WINDOW,
        within_ms: CHECK_STEP_MS,
        ...(check === undefined ? {} : { check }),
      },
    });
    if (data === undefined) fail(response, error);
    if (data.progress === undefined) return data.statement;
    check = data.progress.check;
    onProgress(data.progress);
  }
  return undefined;
}

// The guard call (card GV1; ADR 0072 decisions 1, 2, 9 and 11; ADR 0073
// decisions 3, 6 and 7; docs/tasks/govern-plan.md section 5): one governed
// call ahead of the model. A guard is Plane.read with a name, a cap and a
// clock. It reads as the asker, over the read path of read.ts unchanged, and
// appends one read event, committed before the context leaves (plan rule 5):
//
// - the cap: the first `k` (default 10, at most 100) of the admitted, ranked
//   items a read with the same text and time returns, with their
//   explanations, cut after ranking and before the explanation rows are
//   written, so the log holds rows only for what the guard returned;
// - the decision id: the id of that read event, whose reason ends `; guard`
//   (and `; cut to <k> of <n>` when the cap cut), so readCounts, the
//   dogfood report and the inspector read a guard as any read;
// - the clock: the time spent in each of the five stages (resolve, fetch,
//   filter, rank, record), from the timer the boundary injects
//   (PlaneDeps.timer, as newId is injected; core reads no clock), or null
//   when none is;
// - `complete`, always true until card GV7 adds the deadline.
//
// A purpose, an audience and a deadline are refused, naming the card that
// builds each (GV10, GV34 and GV7), until those land: a caller never gets a
// guard that silently ignores what it asked for. The guard runs no adoption
// and no sweep: a surface that wants a store's own memories adopts them
// apart (the server's opener, in the background; card GV1's route).
import { type Actor, InvalidCallError } from "../actor.ts";
import type { PlaneDeps, ReadResult } from "../plane.ts";
import { NotImplementedYet } from "../plane.ts";
import { filteredRead, READ_STAGES, type ReadStage } from "./read.ts";
import { checkCall } from "./write.ts";

/** The cap a guard applies when it names none (card GV1; proposed, ADR 0073 decision 6). */
export const GUARD_K_DEFAULT = 10;
/** The largest cap a guard takes. */
export const GUARD_K_MAX = 100;
/** The guard's five stages, in order (plan section 5). */
export const GUARD_STAGES = READ_STAGES;
export type GuardStage = ReadStage;

/** What a guard is asked (Plane.guard). */
export interface GuardQuery {
  /** The question the model is about to be asked; matched as Plane.read matches its text. */
  question: string;
  /** How many of the admitted, ranked items to return: 1 to 100, default 10. */
  k?: number;
  /** Why the context is wanted; refused until card GV10 lands. */
  purpose?: string;
  /** Who will see or hear the answer; refused until card GV34 lands. */
  audience?: readonly string[];
  /** The time the whole call may take, in milliseconds; refused until card GV7 lands. */
  deadline_ms?: number;
  /** The guard's time: its event's ts and the time access is judged at; injected, never read from a clock. */
  at: string;
}

/** The time each stage took, in the injected timer's unit (milliseconds for performance.now). */
export type GuardTimings = Record<GuardStage, number>;

/**
 * What a guard returns. `items` and `explanations` are the first k of a
 * read's. `filtered` is the read's count, not a count of what the guard
 * returns: the items in the asker's reach (a scope it may read as a member,
 * or a grant naming it) that match the question and that the read filter
 * removed, being outside their validity window, not active, past their ttl
 * before any sweep, or reached through a grant whose class or expiry fails.
 * It never counts an item outside the asker's reach, nor one a withhold keeps
 * from the asker (card TW11), nor the admitted items the cap cut (the log's
 * record states those in its reason); so it can move with an item the asker
 * reaches but is not returned, and never with one it cannot reach (card
 * GV1's fix pass, finding 2). `event` is the read event as its reader is shown
 * it, for a surface that records it (pi's session); the served response
 * carries `decision_id` and no event, so no counter of what others appended
 * (ADR 0073, decision 3). `timings` stay here, for the operator's in-process
 * caller and the decision export's spans: no served answer carries them,
 * since a resolve and a fetch scan the whole log (finding 1).
 */
export interface GuardResult {
  items: ReadResult["items"];
  explanations: ReadResult["explanations"];
  filtered: number;
  event: ReadResult["event"];
  /** The id of the read event the guard appended. */
  decision_id: string;
  /** The time spent in each stage; null when the plane has no timer. */
  timings: GuardTimings | null;
  /** Whether the guard ran every stage in full; a boolean, always true until card GV7's deadline. */
  complete: boolean;
}

/** The parts of a guard not yet built, each with its card, in the order they are checked. */
const NOT_YET: readonly { field: "purpose" | "audience" | "deadline_ms"; card: string }[] = [
  { field: "purpose", card: "GV10" },
  { field: "audience", card: "GV34" },
  { field: "deadline_ms", card: "GV7" },
];

/**
 * Plane.guard (see the module comment). A malformed actor, time, question or
 * cap is refused with InvalidCallError, and a purpose, audience or deadline
 * with NotImplementedYet naming its card, before the log is touched.
 */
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
  for (const { field, card } of NOT_YET)
    if (query[field] !== undefined) throw new NotImplementedYet(`guard (${field})`, card);
  const marks: Partial<Record<GuardStage, number>> = {};
  const read = await filteredRead(deps, actor, { text: question, at: query.at }, undefined, {
    cap: k,
    ...(timer === undefined
      ? {}
      : {
          mark: (stage: GuardStage) => {
            marks[stage] = timer();
          },
        }),
  });
  return {
    items: read.items,
    explanations: read.explanations,
    filtered: read.filtered,
    event: read.event,
    decision_id: read.event.id,
    timings: start === undefined ? null : timingsOf(start, marks),
    complete: true,
  };
}

/** Each stage's time: from the end of the one before (the call's start for the first) to its own end. */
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

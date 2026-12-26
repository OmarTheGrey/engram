// Card TW62's second review, finding B: what an event's reason may end with.
// Card TW62's clause names an act an agent made for its person under its
// delegated authority; it is core's own words, never a caller's. So core
// marks the clauses it words structurally rather than reading them from
// reason text: each Plane call (and each request a served surface handles)
// runs in a context, `clause()` records the clause it words in that
// context, and appendEvent (events.ts) treats a reason's ending as a clause
// only when this context worded it. Any other text shaped like one, a
// caller's free text in a release, a reply or a note, is neutralised
// before the event is appended, so it names no act and raises no notice.
// The context also carries the tail a request made with a key an agent
// made for its person ends each allowed event with (card TW62's review,
// finding 1).
// Outside any context (pi's logFromSession, the runner's fault fixtures,
// bench residue, the CLI's erase and key rotation) appendEvent keeps
// clause-shaped text as it is: none of those callers carries an agent's
// free text into an allowed event. A new caller that does must run inside
// `inReasonContext`, or it reopens finding B (card TW62's third review).
import { AsyncLocalStorage } from "node:async_hooks";
import { outsideLanding } from "./db/landed.ts";

/** One call's context: the key's clause to end allowed events with, and the clauses core worded. */
export interface ReasonContext {
  tail?: string;
  own: Set<string>;
}

const context = new AsyncLocalStorage<ReasonContext>();

/** The context of the running call, if any. */
export const reasonContext = (): ReasonContext | undefined => context.getStore();

/** Records a clause core worded in the running call's context. */
export function markOwnClause(clause: string): void {
  context.getStore()?.own.add(clause);
}

/** Runs `fn` in a context of its own, or in the running one when there is one. */
export function inReasonContext<T>(fn: () => T): T {
  return context.getStore() === undefined ? context.run({ own: new Set() }, fn) : fn();
}

/**
 * Runs `fn` outside any call's context (card GV32b): what it appends is the
 * process's own record (a governance change), never a request's act, so no
 * key's clause ends it and its words are appended as written, and no request
 * is told of it as its own (card GV21, db/landed.ts).
 */
export function outsideReasonContext<T>(fn: () => T): T {
  return context.exit(() => outsideLanding(fn));
}

/** Runs `fn` in a context whose allowed events end with `tail` (see events.ts withReasonTail). */
export function withTail<T>(tail: string, fn: () => T): T {
  const outer = context.getStore();
  return context.run({ tail, own: outer?.own ?? new Set() }, fn);
}

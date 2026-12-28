// A log that cannot answer (card GV21 and its reviews): its database connection
// was lost, or another server took its writer lease. Neither says anything of
// the store or of the decision, so no caller records either as a failure of
// the store, and nothing appended afterwards could be known to be true: the
// commit in flight may have been applied (DbConnectionLostError.in_doubt).
// What a caller is told is worded here, once, for the served errors, the MCP
// tools, pi and the acts of several steps alike: what is known of the step in
// progress, what the call had recorded before it (landed.ts), and never the
// driver's own words, which name hosts.
//
// One rule (the third review): a loss after a commit never says that the act
// failed. Every plane call and every served request runs `inLanding`, so the
// error that leaves one carries the events that call had recorded, and the
// words name them. Only the asker's own acts are named (landed.ts), and nothing
// says that another's were left out.
import { DbConnectionLostError } from "./db.ts";
import { type Landing, toldOf, withLanding } from "./landed.ts";
import { LeaseLostError } from "./lease.ts";

export type LogUnavailable = DbConnectionLostError | LeaseLostError;

/** Whether `e` says the log cannot answer. */
export function logUnavailable(e: unknown): e is LogUnavailable {
  return e instanceof DbConnectionLostError || e instanceof LeaseLostError;
}

/**
 * Runs one call made as `asker`, sync or async, in a landing; a log that
 * cannot answer leaves it with the events of the asker's own acts that the call
 * had recorded by then (`recorded`, landed.ts toldOf). A call made inside
 * another shares its landing and is told its own part of it; the outer call
 * then tells the whole.
 */
export function inLanding<T>(asker: string | undefined, call: () => T): T {
  return withLanding(asker, (l: Landing) => {
    const from = l.landed.length;
    const told = (e: unknown) => {
      if (logUnavailable(e)) e.recorded = toldOf(l, from);
      return e;
    };
    let out: T;
    try {
      out = call();
    } catch (e) {
      throw told(e);
    }
    return out instanceof Promise
      ? (out.catch((e: unknown) => {
          throw told(e);
        }) as T)
      : out;
  });
}

/** The most event ids a sentence names; the error itself carries every one. */
const NAMED = 5;

/** "event a", "events a and b", or the first few and how many more. */
function eventsNamed(ids: readonly string[]): string {
  const shown = ids.slice(0, NAMED).join(", ");
  const more = ids.length - NAMED;
  return `${ids.length === 1 ? "event" : "events"} ${shown}${more > 0 ? ` and ${more} more` : ""}`;
}

/** How a caller may be told of what was recorded. */
export interface UnavailableWords {
  /** False where the ids and the number of events are not to be told (responses.noninterference). */
  ids?: boolean;
  /** The call changes nothing: whatever it had recorded, it is simply asked again. */
  changesNothing?: boolean;
}

const recordedWords = (e: LogUnavailable, w: UnavailableWords): string | undefined =>
  e.recorded.length === 0 ? undefined : w.ids === false ? "its act" : eventsNamed(e.recorded);

/** What is known of the one step that met `e`, "it" being that step. */
export function lostStepWords(e: LogUnavailable, w: UnavailableWords = {}): string {
  const stands = recordedWords(e, w);
  const lease = e instanceof LeaseLostError;
  const lost = lease
    ? "another server took over the log's writer lease"
    : "the connection to the log's database was lost";
  if (!lease && e.in_doubt)
    return `${lost} while it was being committed, so whether it was is not known${stands === undefined ? "" : `; what it had recorded before that stands (${stands})`}`;
  return stands === undefined
    ? `${lost}, ${lease ? "so" : "and"} it was not committed`
    : `it was recorded (${stands}) and stands; ${lost} after that, before its answer was made`;
}

/** What a caller whose whole call ended with `e` is told, and what to do. */
export function logUnavailableWords(e: LogUnavailable, w: UnavailableWords = {}): string {
  if (w.changesNothing === true)
    return e instanceof LeaseLostError
      ? "this server no longer holds the log's writer lease: another server took it over. This call changes nothing: ask the server that holds the log"
      : e.waiting
        ? "the log's database is still working on an earlier step whose outcome is not known, and did not finish in time. This call changes nothing: wait a minute, then ask again"
        : "the connection to the log's database was lost. This call changes nothing: ask again";
  // Card GV69: a call that knows what of it stands says so itself, and what
  // to do; it names a person, so not where ids are not to be told.
  if (e.stands !== undefined && w.ids !== false)
    return `${e instanceof LeaseLostError ? "this server no longer holds the log's writer lease: another server took it over" : "the connection to the log's database was lost"}. ${e.stands}`;
  const stands = recordedWords(e, w);
  if (e instanceof LeaseLostError)
    return stands === undefined
      ? "this server no longer holds the log's writer lease: another server took it over. What this call had recorded before that, if anything, stands, and nothing after it was committed: read the log on that server before making the call again there"
      : `this server no longer holds the log's writer lease: another server took it over. What this call had recorded before that stands (${stands}); no step after it was committed. Do not make the call again: read the log on that server, and there do only what is missing`;
  if (e.waiting)
    return `the log's database is still working on an earlier step whose outcome is not known, and did not finish in time${stands === undefined ? ", so nothing of this call was done" : `; what this call had recorded before that stands (${stands}), and nothing after it was done`}. Wait a minute, then ask again`;
  if (e.in_doubt)
    return `the connection to the log's database was lost while a step of this call was being committed, so whether that step was is not known, and ${stands === undefined ? "earlier steps may have been" : `what the call had recorded before it stands (${stands})`}; read the log before making the call again`;
  return stands === undefined
    ? "the connection to the log's database was lost. What this call had recorded before that, if anything, stands, and nothing after it was committed: read the log before making the call again"
    : `the connection to the log's database was lost after this call had recorded ${stands}, which stands; no step after that was committed. Do not make the call again: read those events in the log, and do only what is missing, which may be nothing`;
}

/** A failure's words in a report a caller reads: its own, or what is known when the log cannot answer. */
export function failureWords(e: unknown): string {
  if (logUnavailable(e)) return lostStepWords(e);
  return e instanceof Error ? e.message : String(e);
}

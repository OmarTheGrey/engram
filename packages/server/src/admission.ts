// Admission control on the served path (card GV22; ADR 0072 decisions 4, 5
// and 6, ADR 0073 decisions 9 and 15; the plan's rules 3, 4 and 5). An
// overloaded guard must never admit more: it may answer less, or nothing,
// but every check still runs on whatever it answers. So admission refuses
// whole calls, before the plane is called, and never part of a check.
//
// Three limits on guards, each refusal an empty context with its rule
// (core's refusedGuard), answered at once with a Retry-After hint, counted
// by card GV23's statistics and recorded nowhere else (a record held only in
// memory is lost on a crash; plan rule 5):
//
// - the rate: each actor's guards through a token bucket of `burst` tokens
//   refilled at `per_second`; an empty bucket refuses with GUARD_RATE_ID. It
//   is read first, so an actor past its rate takes no place in the queue.
//   The buckets are kept for at most `maxActors` actors (full buckets
//   dropped first, then the oldest), so self-asserted ids under the waiver
//   cannot grow memory without bound; under the waiver the per-actor limit
//   only paces honest callers, since any caller can name another id;
// - the queue: at most `queue` guards held at once, from the request read and
//   its actor bound to the answer built, whether waiting for their turn or
//   at the plane; one more is refused with GUARD_OVERLOADED_ID. A guard
//   enters once its body is read, so a slow upload holds no place;
// - the wait: a guard that waited longer than `wait_ms` between entering the
//   queue and its turn is refused with GUARD_OVERLOADED_ID too, since its
//   asker has very likely given up and an answer would only lengthen the
//   queue behind it. The wait also counts against a guard's own deadline
//   (card GV7): the plane is given what is left of it.
//
// Turns. A guard on SQLite runs from start to finish without letting the
// event loop go, so without turns a backlog waits unread in the sockets,
// where nothing counts it: a queue of any depth held one guard at 600
// guards a second (card GV22's finding). So a held guard waits for its turn,
// in arrival order, one turn a pass of the event loop (setImmediate): between
// two guards the loop reads what has arrived, which enters the queue or is
// refused at once. A turn starts a guard and does not wait for it to end, so
// guards that wait for each other (card GV6's batch) still meet.
//
// And on API keys (KeyLimits): a wrong key is counted per key id, known or
// not, and per client address, each a token bucket; past either limit a key
// is refused (429) before its record is looked up and before scrypt runs, so
// the refusal costs the same for a known id and an unknown one. An attempt
// takes its token before the hash and gets it back when the key was right, so
// a burst sent at once cannot pass a count that only moves once a hash ends.
// A key the process already verified passes (keys.ts), so wrong secrets sent
// for a live key's id do not lock its holder out. Tokens (JWT) are not
// limited: checking a signature is cheap, and behind a TLS proxy every client
// has the proxy's address, so one client's bad tokens would lock out every
// other's good ones. For the same reason a right key this process has not yet
// verified can be made to wait by wrong keys sent from its address or for its
// id: stated, not closed (a forwarded address header is not trusted).
//
// Every limit reads an injected monotonic clock in milliseconds
// (performance.now on a server), so the tests count admitted, refused and
// held calls on a clock they move, never on the wall.
import { GUARD_OVERLOADED_ID, GUARD_RATE_ID } from "@engram/core";

/** A monotonic clock in milliseconds. */
export type Clock = () => number;

/** The guard's admission limits (card GV22). */
export interface AdmissionLimits {
  /** Guards held at once, decided or waiting; one more is refused as an overload. */
  queue: number;
  /** Each actor's guards: a sustained rate a second and a burst; null for none. */
  rate: { per_second: number; burst: number } | null;
  /** The longest a guard may wait from entering the queue to its turn, in ms; null for no bound. */
  wait_ms: number | null;
}

/**
 * The limits `engram serve` and `engram mcp --http` start with (card GV22's
 * decision entry, proposed): 64 guards held at once, 10 guards a second per
 * actor with a burst of 20, and a second's wait at most. The service level
 * is 20 guards a second across every asker (card GV2), so one actor may use
 * half of it and burst past it; 64 held guards are about three seconds of
 * arrivals at the level.
 */
export const DEFAULT_ADMISSION: AdmissionLimits = {
  queue: 64,
  rate: { per_second: 10, burst: 20 },
  wait_ms: 1000,
};

/** How many actors' buckets are kept at most, unless a caller names fewer. */
export const MAX_ACTORS = 10_000;

/** A refusal: the rule, why, and how long to wait before asking again. */
export interface Refusal {
  ok: false;
  rule: typeof GUARD_OVERLOADED_ID | typeof GUARD_RATE_ID;
  /** Whether it was the queue, the wait or the rate. */
  limit: "queue" | "wait" | "rate";
  retry_after_ms: number;
}

/** A guard let into the queue. */
export interface Ticket {
  ok: true;
  /** Resolves at the guard's turn: go on to the plane, with the time waited, or refused for having waited too long. */
  turn(): Promise<{ ok: true; waited_ms: number } | Refusal>;
  /** Gives the place back, once the answer is built; called once or more. */
  release(): void;
}

/** What admission has done since it was made. */
export interface AdmissionCounts {
  /** Guards that had their turn and went to the plane. */
  admitted: number;
  /** Refused as an overload: a full queue or a stale wait. */
  overloaded: number;
  /** Of those, refused for the wait. */
  stale: number;
  /** Refused for the actor's rate. */
  rate: number;
  /** Guards held now, and the most held at once. */
  in_flight: number;
  peak: number;
  /** Actors whose bucket is kept. */
  actors: number;
}

/** The hint a full queue answers with: a second. */
const QUEUE_RETRY_MS = 1000;

/** A token bucket's state: tokens and when they were counted. */
interface Bucket {
  tokens: number;
  at: number;
}

/** Tokens in a bucket at `now`, refilled at `rate` a millisecond up to `capacity`. */
function refill(b: Bucket, now: number, rate: number, capacity: number): number {
  return Math.min(capacity, b.tokens + Math.max(0, now - b.at) * rate);
}

/** Validates a limit as a caller gives it; a bad one is a usage error for the CLI. */
export function checkAdmission(limits: AdmissionLimits): AdmissionLimits {
  const whole = (v: number, name: string) => {
    if (!Number.isInteger(v) || v < 1)
      throw new RangeError(`${name} must be a whole number of at least 1, not ${v}`);
  };
  whole(limits.queue, "the guard queue");
  if (limits.rate !== null) {
    if (!(limits.rate.per_second > 0) || !Number.isFinite(limits.rate.per_second))
      throw new RangeError(
        `the guard rate must be a positive number a second, not ${limits.rate.per_second}`,
      );
    whole(limits.rate.burst, "the guard burst");
  }
  if (limits.wait_ms !== null && (!(limits.wait_ms > 0) || !Number.isFinite(limits.wait_ms)))
    throw new RangeError(
      `the guard wait must be a positive number of milliseconds, not ${limits.wait_ms}`,
    );
  return limits;
}

/** Lets the event loop go round once. */
const nextPass = () => new Promise<void>((done) => setImmediate(done));

/** The guard's admission control (see the module comment). One per served app. */
export class Admission {
  readonly limits: AdmissionLimits;
  private readonly clock: Clock;
  private readonly maxActors: number;
  private readonly buckets = new Map<string, Bucket>();
  private held = 0;
  /** The held guards waiting for their turn, in arrival order. */
  private readonly line: (() => void)[] = [];
  private serving = false;
  private readonly c = { admitted: 0, overloaded: 0, stale: 0, rate: 0, peak: 0 };

  constructor(limits: AdmissionLimits, clock: Clock, options: { maxActors?: number } = {}) {
    this.limits = checkAdmission(limits);
    this.clock = clock;
    this.maxActors = options.maxActors ?? MAX_ACTORS;
  }

  /**
   * One guard of `actor` asks to enter: refused when the actor's bucket is
   * empty, then when `queue` guards are held; else a ticket, and one of the
   * actor's tokens taken. Reads the clock once.
   */
  enter(actor: string): Ticket | Refusal {
    const now = this.clock();
    const rate = this.limits.rate;
    const bucket = rate === null ? undefined : this.bucket(actor, now, rate);
    if (rate !== null && bucket !== undefined && bucket.tokens < 1) {
      this.c.rate++;
      return {
        ok: false,
        rule: GUARD_RATE_ID,
        limit: "rate",
        retry_after_ms: Math.ceil((1 - bucket.tokens) / (rate.per_second / 1000)),
      };
    }
    if (this.held >= this.limits.queue) return this.overload("queue");
    if (bucket !== undefined) bucket.tokens -= 1;
    this.held++;
    if (this.held > this.c.peak) this.c.peak = this.held;
    let released = false;
    return {
      ok: true,
      turn: async () => {
        await this.inLine();
        const waited = Math.max(0, this.clock() - now);
        const limit = this.limits.wait_ms;
        if (limit !== null && waited > limit) return this.overload("wait");
        this.c.admitted++;
        return { ok: true, waited_ms: waited };
      },
      release: () => {
        if (released) return;
        released = true;
        this.held--;
      },
    };
  }

  private overload(limit: "queue" | "wait"): Refusal {
    this.c.overloaded++;
    if (limit === "wait") this.c.stale++;
    return { ok: false, rule: GUARD_OVERLOADED_ID, limit, retry_after_ms: QUEUE_RETRY_MS };
  }

  /** Resolves when every guard in line before this one has had its turn, a pass of the event loop later. */
  private inLine(): Promise<void> {
    const turn = new Promise<void>((go) => this.line.push(go));
    if (!this.serving) void this.serve();
    return turn;
  }

  /** Gives the line its turns, one a pass of the event loop. */
  private async serve(): Promise<void> {
    this.serving = true;
    for (;;) {
      await nextPass();
      const go = this.line.shift();
      if (go === undefined) break;
      go();
    }
    this.serving = false;
  }

  counts(): AdmissionCounts {
    return { ...this.c, in_flight: this.held, actors: this.buckets.size };
  }

  /** The actor's bucket refilled to `now`, made full when new; the map kept under maxActors. */
  private bucket(actor: string, now: number, rate: { per_second: number; burst: number }): Bucket {
    const known = this.buckets.get(actor);
    if (known === undefined && this.buckets.size >= this.maxActors) this.prune(now, rate.burst);
    const tokens =
      known === undefined ? rate.burst : refill(known, now, rate.per_second / 1000, rate.burst);
    const b = { tokens, at: now };
    // Most recently used last, so the oldest is the first dropped.
    this.buckets.delete(actor);
    this.buckets.set(actor, b);
    return b;
  }

  /** Drops every bucket refilled full (a new one would be the same), then the oldest until there is room. */
  private prune(now: number, burst: number): void {
    const rate = this.limits.rate;
    if (rate !== null)
      for (const [k, b] of this.buckets)
        if (refill(b, now, rate.per_second / 1000, burst) >= burst) this.buckets.delete(k);
    for (const k of this.buckets.keys()) {
      if (this.buckets.size < this.maxActors) break;
      this.buckets.delete(k);
    }
  }
}

/** The wrong-key limits (card GV22): failed API keys per key id and per client address, each over a window. */
export interface KeyLimitOptions {
  per_id: { max: number; window_ms: number };
  per_address: { max: number; window_ms: number };
}

/**
 * The limits a served surface starts with (card GV22's decision entry,
 * proposed): 10 wrong keys for one key id and 30 from one address a minute,
 * each refilled evenly over the minute. A key's scrypt costs about 16 MiB and
 * tens of milliseconds, so past its burst one address can make the server
 * hash one wrong key every two seconds.
 */
export const DEFAULT_KEY_LIMITS: KeyLimitOptions = {
  per_id: { max: 10, window_ms: 60_000 },
  per_address: { max: 30, window_ms: 60_000 },
};

/** A token bucket per name, bounded in how many names it keeps (full buckets dropped first, then the oldest). */
class Attempts {
  private readonly buckets = new Map<string, Bucket>();
  private readonly max: number;
  private readonly perMs: number;
  private readonly keep: number;

  constructor(o: { max: number; window_ms: number }, keep: number) {
    if (!Number.isInteger(o.max) || o.max < 1 || !(o.window_ms > 0))
      throw new RangeError("a key limit needs a whole max of at least 1 and a positive window");
    this.max = o.max;
    this.perMs = o.max / o.window_ms;
    this.keep = keep;
  }

  private tokens(name: string, now: number): number {
    const b = this.buckets.get(name);
    return b === undefined ? this.max : refill(b, now, this.perMs, this.max);
  }

  /** Milliseconds until `name` may try again: 0 when it may now. */
  wait(name: string, now: number): number {
    const tokens = this.tokens(name, now);
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) / this.perMs);
  }

  /** Moves `name`'s tokens by `by`: -1 takes an attempt, 1 gives it back. */
  move(name: string, now: number, by: number): void {
    const tokens = Math.min(this.max, Math.max(0, this.tokens(name, now) + by));
    this.buckets.delete(name);
    if (this.buckets.size >= this.keep) {
      for (const [k, b] of this.buckets)
        if (refill(b, now, this.perMs, this.max) >= this.max) this.buckets.delete(k);
      for (const k of this.buckets.keys()) {
        if (this.buckets.size < this.keep) break;
        this.buckets.delete(k);
      }
    }
    this.buckets.set(name, { tokens, at: now });
  }

  size(): number {
    return this.buckets.size;
  }
}

/** The wrong-key limits of one key store (see the module comment). */
export class KeyLimits {
  private readonly clock: Clock;
  private readonly byId: Attempts;
  private readonly byAddress: Attempts;

  constructor(options: KeyLimitOptions, clock: Clock, keep = MAX_ACTORS) {
    this.clock = clock;
    this.byId = new Attempts(options.per_id, keep);
    this.byAddress = new Attempts(options.per_address, keep);
  }

  /**
   * One attempt with a key of `keyId` from `address` (undefined in process),
   * taken before its hash runs: refused with the wait when either limit is
   * spent, else counted against both until `refund` gives it back, which its
   * caller does when the key was right.
   */
  take(
    keyId: string,
    address: string | undefined,
  ): { ok: true; refund(): void } | { ok: false; retry_after_ms: number } {
    const now = this.clock();
    const wait = Math.max(
      this.byId.wait(keyId, now),
      address === undefined ? 0 : this.byAddress.wait(address, now),
    );
    if (wait > 0) return { ok: false, retry_after_ms: wait };
    const move = (by: number) => {
      const at = this.clock();
      this.byId.move(keyId, at, by);
      if (address !== undefined) this.byAddress.move(address, at, by);
    };
    move(-1);
    return { ok: true, refund: () => move(1) };
  }

  /** How many ids and addresses are kept (at most `keep` each). */
  tracked(): { ids: number; addresses: number } {
    return { ids: this.byId.size(), addresses: this.byAddress.size() };
  }
}

/** The message of a key refused by a limit: the same words for a known key id and an unknown one. */
export const KEY_LIMIT_MESSAGE =
  "too many wrong API keys for this key id or from this address; wait and try again (card GV22)";

/** Seconds for a Retry-After header: whole, at least one. */
export const retryAfterSeconds = (ms: number) => String(Math.max(1, Math.ceil(ms / 1000)));

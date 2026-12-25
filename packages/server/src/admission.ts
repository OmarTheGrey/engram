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
// - the queue: at most `queue` guards held at once, from the moment the
//   credential check passed to the answer built, whether being decided or
//   waiting for the log (the plane's write queue, a batch, or the event
//   loop behind other requests); one more is refused with
//   GUARD_OVERLOADED_ID. Today's write queue (core's plane/queue.ts) is an
//   unbounded promise chain, so this is what bounds it on a server;
// - the wait: a guard that waited longer than `wait_ms` between entering the
//   queue and its turn at the plane is refused with GUARD_OVERLOADED_ID
//   too, since its asker has very likely given up and an answer would only
//   lengthen the queue behind it;
// - the rate: each actor's guards through a token bucket of `burst` tokens
//   refilled at `per_second`; an empty bucket refuses with GUARD_RATE_ID.
//   The buckets are kept for at most `maxActors` actors (idle full buckets
//   dropped first, then the oldest), so self-asserted ids under the waiver
//   cannot grow memory without bound; under the waiver the per-actor limit
//   only paces honest callers, since any caller can name another id.
//
// And on credentials (CredentialLimits): a failed credential is counted per
// key id (an API key's, known or not) and per client address, each a token
// bucket of failures; past either limit a request is refused (429) before
// scrypt or a token check runs, and before the key's record is looked up, so
// the refusal costs the same for a known id and an unknown one. A key the
// process already verified passes (keys.ts): only the right key's holder has
// it, so a flood of wrong secrets cannot lock out a live client. Behind a TLS
// proxy every address is the proxy's: the per-address limit then counts the
// proxy as one client.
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
  /** The longest a guard may wait from entering the queue to its turn at the plane, in ms; null for no bound. */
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

/** A guard let into the queue: its entry time, released when its answer is built. */
export interface Ticket {
  ok: true;
  entered: number;
  release(): void;
}

/** What admission has done since it was made. */
export interface AdmissionCounts {
  /** Guards that passed every limit and went to the plane. */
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

/** The guard's admission control (see the module comment). One per served app. */
export class Admission {
  readonly limits: AdmissionLimits;
  private readonly clock: Clock;
  private readonly maxActors: number;
  private readonly buckets = new Map<string, Bucket>();
  private held = 0;
  private readonly c = { admitted: 0, overloaded: 0, stale: 0, rate: 0, peak: 0 };

  constructor(limits: AdmissionLimits, clock: Clock, options: { maxActors?: number } = {}) {
    this.limits = checkAdmission(limits);
    this.clock = clock;
    this.maxActors = options.maxActors ?? MAX_ACTORS;
  }

  /**
   * One guard enters the queue (after its credential check, before its body
   * is read): a ticket, or a refusal when `queue` guards are held. Reads the
   * clock once.
   */
  enter(): Ticket | Refusal {
    if (this.held >= this.limits.queue) {
      this.c.overloaded++;
      return {
        ok: false,
        rule: GUARD_OVERLOADED_ID,
        limit: "queue",
        retry_after_ms: QUEUE_RETRY_MS,
      };
    }
    this.held++;
    if (this.held > this.c.peak) this.c.peak = this.held;
    let released = false;
    return {
      ok: true,
      entered: this.clock(),
      release: () => {
        if (released) return;
        released = true;
        this.held--;
      },
    };
  }

  /**
   * A held guard's turn at the plane, its actor known: refused when it
   * waited past `wait_ms` since entering, or its actor's bucket is empty;
   * else admitted, one token taken. Reads the clock once. The ticket is
   * still released by its holder either way.
   */
  check(ticket: Ticket, actor: string): { ok: true } | Refusal {
    const now = this.clock();
    if (this.limits.wait_ms !== null && now - ticket.entered > this.limits.wait_ms) {
      this.c.overloaded++;
      this.c.stale++;
      return {
        ok: false,
        rule: GUARD_OVERLOADED_ID,
        limit: "wait",
        retry_after_ms: QUEUE_RETRY_MS,
      };
    }
    const rate = this.limits.rate;
    if (rate !== null) {
      const perMs = rate.per_second / 1000;
      const b = this.bucket(actor, now, rate.burst);
      const tokens = refill(b, now, perMs, rate.burst);
      if (tokens < 1) {
        b.tokens = tokens;
        b.at = now;
        this.c.rate++;
        return {
          ok: false,
          rule: GUARD_RATE_ID,
          limit: "rate",
          retry_after_ms: Math.ceil((1 - tokens) / perMs),
        };
      }
      b.tokens = tokens - 1;
      b.at = now;
    }
    this.c.admitted++;
    return { ok: true };
  }

  counts(): AdmissionCounts {
    return { ...this.c, in_flight: this.held, actors: this.buckets.size };
  }

  /** The actor's bucket, made full when new; the map kept under maxActors. */
  private bucket(actor: string, now: number, burst: number): Bucket {
    let b = this.buckets.get(actor);
    if (b !== undefined) {
      // Most recently used last, so the oldest is the first dropped.
      this.buckets.delete(actor);
      this.buckets.set(actor, b);
      return b;
    }
    if (this.buckets.size >= this.maxActors) this.prune(now, burst);
    b = { tokens: burst, at: now };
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

/** The wrong-credential limits (card GV22): failures per key id and per client address, each over a window. */
export interface CredentialLimitOptions {
  per_id: { max: number; window_ms: number };
  per_address: { max: number; window_ms: number };
}

/**
 * The limits a served surface starts with (card GV22's decision entry,
 * proposed): 10 wrong keys for one key id and 30 failed credentials from one
 * address a minute, each refilled evenly over the minute. A key's scrypt
 * costs about 16 MiB and tens of milliseconds, so one address can make the
 * server hash at most one wrong key every two seconds on average.
 */
export const DEFAULT_CREDENTIAL_LIMITS: CredentialLimitOptions = {
  per_id: { max: 10, window_ms: 60_000 },
  per_address: { max: 30, window_ms: 60_000 },
};

/** A token bucket of failures per key (see CredentialLimits), bounded in how many keys it keeps. */
class FailureLimit {
  private readonly buckets = new Map<string, Bucket>();
  private readonly max: number;
  private readonly perMs: number;
  private readonly keep: number;

  constructor(o: { max: number; window_ms: number }, keep: number) {
    if (!Number.isInteger(o.max) || o.max < 1 || !(o.window_ms > 0))
      throw new RangeError("a failure limit needs a whole max of at least 1 and a positive window");
    this.max = o.max;
    this.perMs = o.max / o.window_ms;
    this.keep = keep;
  }

  /** Milliseconds until `key` may try again: 0 when it may now. */
  blockedFor(key: string, now: number): number {
    const b = this.buckets.get(key);
    if (b === undefined) return 0;
    const tokens = refill(b, now, this.perMs, this.max);
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) / this.perMs);
  }

  failed(key: string, now: number): void {
    const b = this.buckets.get(key);
    const tokens = b === undefined ? this.max : refill(b, now, this.perMs, this.max);
    this.buckets.delete(key);
    if (this.buckets.size >= this.keep) {
      for (const [k, x] of this.buckets)
        if (refill(x, now, this.perMs, this.max) >= this.max) this.buckets.delete(k);
      for (const k of this.buckets.keys()) {
        if (this.buckets.size < this.keep) break;
        this.buckets.delete(k);
      }
    }
    this.buckets.set(key, { tokens: Math.max(0, tokens - 1), at: now });
  }

  size(): number {
    return this.buckets.size;
  }
}

/** What a request is limited by: its key id when it presents an API key, and its client address when known. */
export interface CredentialSubject {
  keyId?: string | undefined;
  address?: string | undefined;
}

/**
 * The wrong-credential limits of one served surface (see the module
 * comment), shared by its key store and its token check.
 */
export class CredentialLimits {
  readonly options: CredentialLimitOptions;
  private readonly clock: Clock;
  private readonly byId: FailureLimit;
  private readonly byAddress: FailureLimit;
  /** Requests refused by a limit, before any hash or token check ran. */
  refused = 0;

  constructor(options: CredentialLimitOptions, clock: Clock, keep = MAX_ACTORS) {
    this.options = options;
    this.clock = clock;
    this.byId = new FailureLimit(options.per_id, keep);
    this.byAddress = new FailureLimit(options.per_address, keep);
  }

  /** Milliseconds until the subject may present a credential again: 0 when it may now. Reads the clock once. */
  blockedFor(s: CredentialSubject): number {
    const now = this.clock();
    const wait = Math.max(
      s.keyId === undefined ? 0 : this.byId.blockedFor(s.keyId, now),
      s.address === undefined ? 0 : this.byAddress.blockedFor(s.address, now),
    );
    if (wait > 0) this.refused++;
    return wait;
  }

  /** One failed credential of the subject, counted against its key id and its address. */
  failed(s: CredentialSubject): void {
    const now = this.clock();
    if (s.keyId !== undefined) this.byId.failed(s.keyId, now);
    if (s.address !== undefined) this.byAddress.failed(s.address, now);
  }

  /** How many ids and addresses are tracked (bounded by `keep` each). */
  tracked(): { ids: number; addresses: number } {
    return { ids: this.byId.size(), addresses: this.byAddress.size() };
  }
}

/** The message of a request refused by a credential limit: the same words for a known key id and an unknown one. */
export const CREDENTIAL_LIMIT_MESSAGE =
  "too many failed credentials for this key id or from this address; wait and try again (card GV22)";

/** Seconds for a Retry-After header: whole, at least one. */
export const retryAfterSeconds = (ms: number) => String(Math.max(1, Math.ceil(ms / 1000)));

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
// - the share: at most `share` of the queue's places for one actor, so a few
//   actors' bursts, or one actor's guards that hang, cannot fill it; one more
//   of its own is refused with GUARD_RATE_ID too;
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
// And on API keys (KeyLimits), which stop guessing and bound what it costs
// without keeping a right key out:
//
// - only a key that failed its hash counts, per key id and client, and per
//   client, each a token bucket; past either a key is refused (429) before
//   its record is looked up and before scrypt runs, so the refusal is the
//   same for a known id and an unknown one;
// - a hash still running is not yet a wrong key: when the limit would be
//   spent only by hashes still running, the next key waits for one to end
//   rather than being refused, so a burst of wrong keys passes no limit and a
//   burst of right ones is refused by none;
// - at most `hashes` keys are hashed at once, in arrival order, and at most
//   `waiting` wait, right keys and wrong ones alike: past 258 new keys at
//   once one more is turned away, a right key too, and told how long the line
//   is. This bounds the cost where no client can be told apart;
// - a key the process already verified passes, and one that just failed is
//   answered from memory (keys.ts), so neither takes a place.
//
// Who the client is (clientOf): beyond loopback a TLS proxy stands in front
// (ADR 0042 decision 7), so every client shares the proxy's socket address,
// and counting by it let a trickle of wrong keys keep every right key out.
// With `--trusted-proxy <address>` the client is the last hop of
// X-Forwarded-For, the one that proxy wrote, when the socket's peer is that
// proxy, and the peer itself otherwise, a loopback one excepted. Without it
// any peer may be the proxy, so there is no client and only the id limit and
// the cap on hashes hold. An IPv6 client is its /64, the least a network
// hands one host. What remains where no proxy is named: wrong keys for a
// known key id make that id's holder wait if this process has not verified
// its key yet, and a flood of any wrong keys, faster than they are hashed,
// fills the line for everyone's first use. Tokens (JWT) are not limited:
// checking a signature is cheap.
//
// Every limit reads an injected monotonic clock in milliseconds
// (performance.now on a server), so the tests count admitted, refused and
// held calls on a clock they move, never on the wall.
import { isIP } from "node:net";
import { GUARD_OVERLOADED_ID, GUARD_RATE_ID } from "@engram/core";

/** A monotonic clock in milliseconds. */
export type Clock = () => number;

/** The guard's admission limits (card GV22). */
export interface AdmissionLimits {
  /** Guards held at once, decided or waiting; one more is refused as an overload. */
  queue: number;
  /** The most of them one actor may hold; one more of its own is refused under the rate's rule. */
  share: number;
  /** Each actor's guards: a sustained rate a second and a burst; null for none. */
  rate: { per_second: number; burst: number } | null;
  /** The longest a guard may wait from entering the queue to its turn, in ms; null for no bound. */
  wait_ms: number | null;
}

/**
 * The limits `engram serve` and `engram mcp --http` start with (card GV22's
 * decision entries, proposed): 64 guards held at once, at most 8 of them one
 * actor's, 10 guards a second per actor with a burst of 20, and a second's
 * wait at most. The service level is 20 guards a second across every asker
 * (card GV2), so one actor may use half of it and burst past it; 64 held
 * guards are about three seconds of arrivals at the level. The share binds
 * before the burst: the burst is 20 guards one after another, and of 20 sent
 * at once only 8 are held (9 were decided and 11 refused in the review's run,
 * a place having come free in time for one).
 */
export const DEFAULT_ADMISSION: AdmissionLimits = {
  queue: 64,
  share: 8,
  rate: { per_second: 10, burst: 20 },
  wait_ms: 1000,
};

/** How many actors' buckets are kept at most, unless a caller names fewer. */
export const MAX_ACTORS = 10_000;

/** A refusal: the rule, why, and how long to wait before asking again. */
export interface Refusal {
  ok: false;
  rule: typeof GUARD_OVERLOADED_ID | typeof GUARD_RATE_ID;
  /** Whether it was the queue, the wait, or the actor's rate or share of the queue. */
  limit: "queue" | "wait" | "rate" | "share";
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
  /** Refused for the actor's rate or its share of the queue. */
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
  whole(limits.share, "an actor's share of the queue");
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
  /** The guards held, by actor. */
  private readonly heldBy = new Map<string, number>();
  /** The held guards waiting for their turn, in arrival order. */
  private readonly line: { entered: number; go(): void }[] = [];
  private serving = false;
  private readonly c = { admitted: 0, overloaded: 0, stale: 0, rate: 0, peak: 0 };

  constructor(limits: AdmissionLimits, clock: Clock, options: { maxActors?: number } = {}) {
    this.limits = checkAdmission(limits);
    this.clock = clock;
    this.maxActors = options.maxActors ?? MAX_ACTORS;
  }

  /**
   * One guard of `actor` asks to enter: refused when the actor's bucket is
   * empty or it holds its share, then when `queue` guards are held; else a
   * ticket, and one of the actor's tokens taken. Reads the clock once.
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
    const mine = this.heldBy.get(actor) ?? 0;
    if (mine >= this.limits.share) {
      this.c.rate++;
      return { ok: false, rule: GUARD_RATE_ID, limit: "share", retry_after_ms: QUEUE_RETRY_MS };
    }
    if (this.held >= this.limits.queue) return this.overload("queue");
    if (bucket !== undefined) bucket.tokens -= 1;
    this.held++;
    this.heldBy.set(actor, mine + 1);
    if (this.held > this.c.peak) this.c.peak = this.held;
    let released = false;
    return {
      ok: true,
      turn: async () => {
        await this.inLine(now);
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
        const left = (this.heldBy.get(actor) ?? 1) - 1;
        if (left > 0) this.heldBy.set(actor, left);
        else this.heldBy.delete(actor);
      },
    };
  }

  private overload(limit: "queue" | "wait"): Refusal {
    this.c.overloaded++;
    if (limit === "wait") this.c.stale++;
    return { ok: false, rule: GUARD_OVERLOADED_ID, limit, retry_after_ms: QUEUE_RETRY_MS };
  }

  /** Resolves when every guard in line before this one has had its turn, a pass of the event loop later. */
  private inLine(entered: number): Promise<void> {
    const turn = new Promise<void>((go) => this.line.push({ entered, go }));
    if (!this.serving) void this.serve();
    return turn;
  }

  /**
   * Gives the line its turns, one a pass of the event loop. A guard whose wait
   * has run out is only refused, so it takes no pass: every such guard at the
   * head of the line goes with the first that can still run.
   */
  private async serve(): Promise<void> {
    this.serving = true;
    for (;;) {
      await nextPass();
      const limit = this.limits.wait_ms;
      const now = limit === null ? 0 : this.clock();
      let next = this.line.shift();
      if (next === undefined) break;
      while (next !== undefined && limit !== null && now - next.entered > limit) {
        next.go();
        next = this.line.shift();
      }
      next?.go();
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

/** The wrong-key limits (card GV22); see the module comment. */
export interface KeyLimitOptions {
  /** Wrong keys for one key id from one client, over a window. */
  per_id: { max: number; window_ms: number };
  /** Wrong keys from one client, over a window. */
  per_address: { max: number; window_ms: number };
  /** Keys hashed at once. */
  hashes: number;
  /** Keys that may wait for their hash; one more is refused. */
  waiting: number;
}

/**
 * The limits a served surface starts with (card GV22's decision entries,
 * proposed): 10 wrong keys for one id and 30 in all from one client a
 * minute, each refilled evenly; 2 hashes at once, half of Node's thread pool,
 * so key checks never take the threads file reads need; and 256 waiting, some
 * seconds of hashing. A hash costs about 16 MiB and tens of milliseconds.
 */
export const DEFAULT_KEY_LIMITS: KeyLimitOptions = {
  per_id: { max: 10, window_ms: 60_000 },
  per_address: { max: 30, window_ms: 60_000 },
  hashes: 2,
  waiting: 256,
};

/** A name's wrong keys: tokens left, and hashes still running for it. */
class WrongKeys {
  private readonly buckets = new Map<string, Bucket>();
  private readonly running = new Map<string, number>();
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

  /** Milliseconds until `name` may try again: 0 when its wrong keys leave it a token. */
  wait(name: string, now: number): number {
    const tokens = this.tokens(name, now);
    return tokens >= 1 ? 0 : Math.ceil((1 - tokens) / this.perMs);
  }

  /** Whether one more hash for `name` stays within the limit even if every running one fails. */
  room(name: string, now: number): boolean {
    return this.tokens(name, now) - (this.running.get(name) ?? 0) >= 1;
  }

  begin(name: string): void {
    this.running.set(name, (this.running.get(name) ?? 0) + 1);
  }

  /** A hash for `name` ended; a wrong key takes a token. */
  end(name: string, now: number, failed: boolean): void {
    const left = (this.running.get(name) ?? 1) - 1;
    if (left > 0) this.running.set(name, left);
    else this.running.delete(name);
    if (!failed) return;
    const tokens = Math.max(0, this.tokens(name, now) - 1);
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

/** What a hash is taken to cost before one has been measured, in milliseconds. */
const HASH_GUESS_MS = 60;

/** How a key's attempt ended: hashed, right or wrong, or refused with the time to wait. */
export type KeyAttempt = { ok: true; right: boolean } | { ok: false; retry_after_ms: number };

/** The wrong-key limits of one key store (see the module comment). */
export class KeyLimits {
  private readonly options: KeyLimitOptions;
  private readonly clock: Clock;
  private readonly byId: WrongKeys;
  private readonly byClient: WrongKeys;
  private hashing = 0;
  /** What one hash takes, in milliseconds, learned from those that ran. */
  private hash_ms = HASH_GUESS_MS;
  /** The keys waiting to be looked at again, in arrival order. */
  private readonly line: (() => void)[] = [];
  /** Keys refused by a limit since the start; `engram serve` prints it. */
  refused = 0;

  constructor(options: KeyLimitOptions, clock: Clock, keep = MAX_ACTORS) {
    for (const [name, v] of [
      ["hashes", options.hashes],
      ["waiting", options.waiting],
    ] as const)
      if (!Number.isInteger(v) || v < 1)
        throw new RangeError(`${name} must be a whole number of at least 1, not ${v}`);
    this.options = options;
    this.clock = clock;
    this.byId = new WrongKeys(options.per_id, keep);
    this.byClient = new WrongKeys(options.per_address, keep);
  }

  /**
   * Runs `hash` for a key of `keyId` from `client` (undefined when no client
   * can be told apart: in process, or a peer that may be a proxy nobody named),
   * within the limits: refused when either is spent by keys that failed or
   * when the line is full, else waiting while a limit would be spent only by
   * hashes still running or while `hashes` run already.
   */
  async attempt(
    keyId: string,
    client: string | undefined,
    hash: () => Promise<boolean>,
  ): Promise<KeyAttempt> {
    const id = `${keyId} ${client ?? ""}`;
    for (;;) {
      const now = this.clock();
      const wait = Math.max(
        this.byId.wait(id, now),
        client === undefined ? 0 : this.byClient.wait(client, now),
      );
      if (wait > 0) return this.refuse(wait);
      if (
        this.hashing < this.options.hashes &&
        this.byId.room(id, now) &&
        (client === undefined || this.byClient.room(client, now))
      )
        break;
      if (this.line.length >= this.options.waiting)
        return this.refuse(
          Math.ceil((this.line.length + this.hashing) / this.options.hashes) * this.hash_ms,
        );
      await new Promise<void>((look) => this.line.push(look));
    }
    this.hashing++;
    const began = this.clock();
    this.byId.begin(id);
    if (client !== undefined) this.byClient.begin(client);
    let failed = false;
    try {
      const right = await hash();
      failed = !right;
      return { ok: true, right };
    } finally {
      const now = this.clock();
      // A moving average over about eight hashes, so one slow one says little.
      this.hash_ms += (Math.max(0, now - began) - this.hash_ms) / 8;
      this.hashing--;
      this.byId.end(id, now, failed);
      if (client !== undefined) this.byClient.end(client, now, failed);
      // Every waiting key looks again, the first to arrive first.
      for (const look of this.line.splice(0)) look();
    }
  }

  private refuse(retry_after_ms: number): KeyAttempt {
    this.refused++;
    return { ok: false, retry_after_ms };
  }

  /** How many ids and clients are kept (at most `keep` each). */
  tracked(): { ids: number; clients: number } {
    return { ids: this.byId.size(), clients: this.byClient.size() };
  }
}

/** An IP address as one client's name: IPv4 (mapped into IPv6 too) whole, IPv6 its /64; undefined when it is none. */
export function clientName(address: string): string | undefined {
  const bare = address.trim().replace(/%.*$/, "");
  if (isIP(bare) === 4) return bare;
  if (isIP(bare) !== 6) return undefined;
  // The URL parser gives the canonical form: lower case, zeros compressed, a mapped IPv4 in hex.
  const [head = "", tail] = new URL(`http://[${bare}]`).hostname.slice(1, -1).split("::");
  const groups = (s: string | undefined) => (s === undefined || s === "" ? [] : s.split(":"));
  const [a, b] = [groups(head), groups(tail)];
  const all = [...a, ...Array<string>(8 - a.length - b.length).fill("0"), ...b];
  if (all.slice(0, 5).every((g) => g === "0") && all[5] === "ffff") {
    const [hi, lo] = [all[6], all[7]].map((g) => Number.parseInt(g as string, 16));
    return [hi, lo].flatMap((n) => [(n as number) >> 8, (n as number) & 255]).join(".");
  }
  return `${all.slice(0, 4).join(":")}::/64`;
}

/** Whether a client's name is loopback, so its socket may be a proxy's. */
const isLoopbackName = (name: string) => name.startsWith("127.") || name === "0:0:0:0::/64";

/** X-Forwarded-For's last hop, the one the nearest proxy wrote, without a port. */
function lastHop(header: string): string {
  const hop = (header.split(",").at(-1) ?? "").trim();
  return /^\[([^\]]+)\](?::\d+)?$/.exec(hop)?.[1] ?? /^([\d.]+):\d+$/.exec(hop)?.[1] ?? hop;
}

/**
 * The client a request's wrong keys are counted against (see the module
 * comment), from its socket's peer. No proxy named: none, since any peer may
 * be the proxy, beyond loopback above all (ADR 0042 decision 7). One named:
 * behind it the last hop of X-Forwarded-For, and any other peer itself, a
 * loopback one excepted. A header from any other peer is never read, and a
 * named proxy that sent no address leaves the client unknown.
 */
export function clientOf(
  peer: string | undefined,
  forwarded: string | undefined,
  trustedProxy: string | undefined,
): string | undefined {
  const name = peer === undefined ? undefined : clientName(peer);
  if (name === undefined || peer === undefined || trustedProxy === undefined) return undefined;
  if (sameAddress(peer, trustedProxy))
    return forwarded === undefined ? undefined : clientName(lastHop(forwarded));
  return isLoopbackName(name) ? undefined : name;
}

/** Whether two addresses are one, however written; an IPv6 one compared whole, not by its /64. */
function sameAddress(a: string, b: string): boolean {
  const whole = (x: string) => {
    const name = clientName(x);
    return name?.includes(":") ? new URL(`http://[${x.replace(/%.*$/, "")}]`).hostname : name;
  };
  return whole(a) === whole(b);
}

/** The message of a key refused by a limit: the same words for a known key id and an unknown one. */
export const KEY_LIMIT_MESSAGE =
  "too many wrong API keys for this key id or from this address, or too many keys being checked; wait and try again (card GV22)";

/** Seconds for a Retry-After header: whole, at least one. */
export const retryAfterSeconds = (ms: number) => String(Math.max(1, Math.ceil(ms / 1000)));

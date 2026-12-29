// Who a served HTTP surface authenticated, recorded beside each event it
// appends (card E8.12, ADR 0042 decision 8). The event schema does not
// change (AGENTS.md rule 5): the fact goes to the side table
// `event_attestations` (migration 6, packages/core/src/db/migrate.ts), one row
// per event, keyed by the event's seq.
//
// How. A served surface runs each request inside `attested(attestation, fn)`,
// an AsyncLocalStorage context, so concurrent requests each keep their own.
// The workspace's log handle is wrapped by `attestingDb`: when core's append
// runs its one INSERT INTO events (packages/core/src/events.ts), the wrapper
// inserts the row for the current attestation in the same statement call,
// inside the append's own transaction. An event and its row commit together
// or not at all. Outside any context (the in-process client, ADR 0027
// decision 3, and every library caller) the wrapper passes through and no
// row is written. The invariant test (packages/server/test/attestation.test.ts)
// holds every served event to having its row, so a change to core's INSERT
// that this wrapper stops seeing fails it.
import { AsyncLocalStorage } from "node:async_hooks";
import {
  columnText,
  type Db,
  forwardFence,
  forwardPrefetch,
  forwardSnapshot,
  noteAttestation,
  type Param,
  type Row,
  type Statement,
} from "@engram/core";

/**
 * The served surface a request came through; `mcp_stdio` is the MCP server a
 * harness launches, which attests only its delegated acts (card E8.18).
 * `server` is no request at all: the serving process's own act, its
 * background adoption of the store (card GV1's fix pass, ADR 0066's
 * amendment of 2026-12-13).
 */
export type Surface = "http" | "mcp_http" | "mcp_stdio" | "server";

/**
 * How the requester was authenticated, or `insecure_loopback` for the waiver
 * (ADR 0042 decision 5), or `delegated`: a governance act the MCP server's
 * agent profile made as its launch principal with source user, under
 * `engram mcp --authority delegated` (card E8.18, ADR 0060), or `background`:
 * the server's own background adoption pass (surface `server`), verified by
 * no credential since no request made it. The columns are text, so the new
 * values need no migration (AGENTS.md rule 5).
 */
export type AuthMethod = "jwt" | "api_key" | "insecure_loopback" | "delegated" | "background";

/** What a served surface knows of the requester; one row per event appended for it. */
export interface Attestation {
  surface: Surface;
  method: AuthMethod;
  /** The requester's actor id: the credential's actor, or under the waiver the id the body asserted. */
  actor: string;
  /** The token's issuer; null for an API key and under the waiver. */
  issuer: string | null;
  /** The token's subject, or the API key's id; null under the waiver. */
  subject: string | null;
  /**
   * The token's `act` claim as canonical JSON (card TW34, RFC 8693): the
   * agent its issuer says acts for the subject. Recorded, never decides;
   * null or absent for anything else.
   */
  act?: string | null;
}

/** One row of the side table. */
export interface AttestationRow extends Attestation {
  seq: number;
  event_id: string;
}

/**
 * The header the MCP server's agent profile sends on its delegated
 * governance acts (card E8.18, ADR 0060); a person's own call never sends it.
 * A workspace served under the waiver attests the request's events under
 * method `delegated` by it; with credentials the key's own mark decides.
 */
export const DELEGATION_HEADER = "x-engram-delegated";

const current = new AsyncLocalStorage<Attestation>();

/** Runs `fn` with `attestation` recorded for every event it appends through an attesting log. */
export function attested<T>(attestation: Attestation, fn: () => T): T {
  return current.run(attestation, fn);
}

/** The attestation of the request being served, if any. */
export const currentAttestation = (): Attestation | undefined => current.getStore();

/**
 * The attestation of a background adoption pass (card GV1's fix pass,
 * finding 7; ADR 0066's amendment): the server's own act, as the store's
 * owner it adopts for, with no issuer and no credential, so the owner's
 * timeline shows it as the server's and never as a requester's.
 */
export const backgroundAttestation = (owner: string): Attestation => ({
  surface: "server",
  method: "background",
  actor: owner,
  issuer: null,
  subject: null,
});

/**
 * Runs `fn` outside any request's context: what it schedules (an interval's
 * callbacks) inherits no caller's attestation.
 */
export function outsideRequest<T>(fn: () => T): T {
  return current.exit(fn);
}

/** The start of core's one event append (packages/core/src/events.ts). */
const EVENT_INSERT = "INSERT INTO events (seq, id,";
const RECORD =
  "INSERT INTO event_attestations (seq, event_id, surface, method, actor, issuer, subject, act) VALUES (?, ?, ?, ?, ?, ?, ?, ?)";

const ATTESTING = Symbol("attesting");
const wrappers = new WeakMap<Db, Db>();

/**
 * The log handle a workspace serves through: every call passes to `db`, and
 * the event append also records the current attestation, when there is one.
 * Wrapping is idempotent and one wrapper is kept per handle, so the write
 * queue (keyed by handle, packages/core/src/plane/queue.ts) is the same for
 * every caller of the workspace.
 */
export function attestingDb(db: Db): Db {
  if ((db as { [ATTESTING]?: true })[ATTESTING]) return db;
  const known = wrappers.get(db);
  if (known !== undefined) return known;
  const wrapper: Db & { [ATTESTING]: true } = {
    [ATTESTING]: true,
    get dialect() {
      return db.dialect;
    },
    exec: (sql) => db.exec(sql),
    prepare(sql: string): Statement {
      const statement = db.prepare(sql);
      if (!sql.trimStart().startsWith(EVENT_INSERT)) return statement;
      return {
        run(...params: Param[]) {
          const result = statement.run(...params);
          const a = current.getStore();
          if (a !== undefined) {
            db.prepare(RECORD).run(
              params[0] ?? null,
              params[1] ?? null,
              a.surface,
              a.method,
              columnText(db, a.actor),
              a.issuer,
              a.subject,
              a.act ?? null,
            );
            // Card GV21: the chain digests the row from what was inserted, so
            // on Postgres it is not read back in a round trip of its own.
            noteAttestation(wrapper, {
              seq: Number(params[0]),
              event_id: String(params[1]),
              surface: a.surface,
              method: a.method,
              actor: a.actor,
              issuer: a.issuer,
              subject: a.subject,
              ...(a.act === undefined || a.act === null ? {} : { act: a.act }),
            });
          }
          return result;
        },
        get: (...params: Param[]): Row | undefined => statement.get(...params),
        all: (...params: Param[]): Row[] => statement.all(...params),
      };
    },
    // Card GV7: a bounded wait for the lock passes through.
    transaction: (fn, options) => db.transaction(fn, options),
    // Card GV6: the backend's read snapshot, through the attesting handle; a
    // batch records each guard's event in that guard's own context, so each
    // is attested as its own request (plane/batch.ts).
    ...forwardSnapshot(db),
    // Card GV21: the backend's prefetch, so a served guard takes three round trips on Postgres.
    ...forwardPrefetch(db),
    // Card GV21: the lease's fence, which the plane asks before it changes the store.
    ...forwardFence(db),
    close: () => db.close(),
  };
  wrappers.set(db, wrapper);
  return wrapper;
}

/** Every row of the side table, in seq order. */
export function attestations(db: Db): AttestationRow[] {
  return db
    .prepare(
      "SELECT seq, event_id, surface, method, actor, issuer, subject, act FROM event_attestations ORDER BY seq",
    )
    .all()
    .map((r) => ({
      seq: Number(r.seq),
      event_id: String(r.event_id),
      surface: String(r.surface) as Surface,
      method: String(r.method) as AuthMethod,
      actor: String(r.actor),
      issuer: r.issuer === null || r.issuer === undefined ? null : String(r.issuer),
      subject: r.subject === null || r.subject === undefined ? null : String(r.subject),
      act: r.act === null || r.act === undefined ? null : String(r.act),
    }));
}

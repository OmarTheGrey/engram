// Card GV32b (ADR 0073, decision 17): the memberships a served surface's
// credential files configure, recorded in the log. The key file (--keys) and
// the subjects file (--subjects) say who each actor is: its memberships, its
// level and its source. The watch rereads them and hands each actor's
// grants to core's recordMemberships, which appends one engram/membership/change
// event per actor whose grants differ from its head.
//
// When. Once when the server starts (the log open), then every
// GOVERNANCE_REREAD_MS, and at once whenever a request finds a file changed
// (the key file is checked by size and modification time at every request
// presenting a key, the subjects file at every request presenting a token).
// So a membership widened and narrowed back between two checks, with no
// request between them, leaves no event: the interval is stated in the
// history route's notes and the server's help, and card GV33's import will
// record its own changes at once.
//
// What is configured. Every key the key file holds that is not revoked (a
// revocation is an edit of the file; an expiry is a time the file states,
// not a change of it, so an expired key still counts), and every subject the
// subjects file maps. A file that no longer loads records nothing (the
// error is reported), so a broken file is never recorded as everyone
// removed; the server refuses its credentials meanwhile, as before.
//
// Against what. A check whose files configure what this watch last recorded
// writes nothing and reads no head, so two surfaces serving one log under
// different files (engram serve and engram mcp --http, say) each record
// their own files' state when they start and when those files change, and
// never take the other's record back at every interval.
//
// Each check runs outside any request's context: its events are the
// process's own record (unattested, named for the actor who started the
// process), never a requester's act.
import {
  type ConfiguredMemberships,
  type CredentialGrant,
  canonicalGrants,
  type MembershipsRecorded,
  recordMemberships,
} from "@engram/core";
import { outsideRequest } from "./attest.ts";
import type { Credentials } from "./auth.ts";
import type { AdoptionClock, Workspace } from "./workspace.ts";

/** How often the watch rereads the credential files, at the most, with no request between. */
export const GOVERNANCE_REREAD_MS = 60_000;

/** The note every history answer and the server's help carry about the reread. */
export const REREAD_NOTE = `a served surface rereads its key file at every request presenting a key and its subjects file at every request presenting a token, both at a guard naming an audience and every ${GOVERNANCE_REREAD_MS / 1000} seconds; a membership changed and changed back between two rereads leaves no event`;

/** The actors the credential files configure, and which files were read: labels, never paths. */
export function configuredMemberships(credentials: Credentials): {
  configured: ConfiguredMemberships;
  files: string[];
} {
  const configured = new Map<string, CredentialGrant[]>();
  const files: string[] = [];
  const add = (actor: {
    id: string;
    level: CredentialGrant["level"];
    memberships: string[];
    source: CredentialGrant["source"];
  }) => {
    const grants = configured.get(actor.id) ?? [];
    grants.push({ level: actor.level, memberships: actor.memberships, source: actor.source });
    configured.set(actor.id, grants);
  };
  const keys = credentials.keys?.records?.();
  if (keys !== undefined) {
    files.push("key file");
    for (const k of keys) if (k.revoked === null) add(k.actor);
  }
  if (credentials.jwt !== undefined) {
    files.push("subjects file");
    for (const actor of credentials.jwt.subjects.values()) add(actor);
  }
  return { configured, files };
}

/** The membership watch of a served surface. */
export interface MembershipWatch {
  readonly interval_ms: number;
  /** Rereads the files and records what changed; a running check is joined. Null when a file did not load. */
  check(): Promise<MembershipsRecorded | null>;
  /** A check now, then one each interval and one whenever a request finds a file changed. */
  start(): Promise<MembershipsRecorded | null>;
  /** No check after this; resolves once one still running has ended, so the log may be closed. */
  stop(): Promise<void>;
}

/** What the watch is built with; every field has a default. */
export interface WatchOptions {
  /** Default GOVERNANCE_REREAD_MS. */
  interval_ms?: number;
  /** Default: performance.now and an unref'd setInterval, as the adoption's. */
  clock?: AdoptionClock;
  /** The time each record is stamped with; default the real clock. */
  now?: () => string;
  /** A check that failed (a file that does not load, a log that refused). */
  onError?: (e: unknown) => void;
}

/** Actors by id, in code unit order. */
const byId = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]) =>
  a < b ? -1 : a > b ? 1 : 0;

const REAL_EVERY: AdoptionClock["every"] = (ms, run) => {
  const handle = setInterval(run, ms);
  handle.unref?.();
  return () => clearInterval(handle);
};

/**
 * The membership watch over `credentials` for a governed workspace, or
 * undefined when the workspace records no governance.
 */
export function watchMemberships(
  workspace: Pick<Workspace, "deps" | "policy" | "governance">,
  credentials: Credentials,
  options: WatchOptions = {},
): MembershipWatch | undefined {
  const governance = workspace.governance;
  if (governance === undefined) return undefined;
  const interval = options.interval_ms ?? GOVERNANCE_REREAD_MS;
  const every = options.clock?.every ?? REAL_EVERY;
  const now = options.now ?? (() => new Date().toISOString());
  let running: Promise<MembershipsRecorded | null> | undefined;
  // What this watch last recorded, as text: the files' state, not the log's.
  let recorded: string | undefined;
  let again = false;
  let stopped = false;
  let cancel: (() => void) | undefined;
  // True while a check rereads the files itself, so its own reread asks for no other check.
  let rereading = false;
  const asked = () => {
    if (!rereading) void check();
  };
  const once = async (): Promise<MembershipsRecorded | null> => {
    let read: ReturnType<typeof configuredMemberships>;
    rereading = true;
    try {
      credentials.jwt?.reload?.();
      read = configuredMemberships(credentials);
    } catch (e) {
      options.onError?.(e);
      return null;
    } finally {
      rereading = false;
    }
    const state = JSON.stringify(
      [...read.configured].map(([id, grants]) => [id, canonicalGrants(grants)] as const).sort(byId),
    );
    if (state === recorded) return { events: [], baseline: false };
    try {
      const done = await recordMemberships(workspace.deps.db, {
        configured: read.configured,
        recorder: governance.recorder,
        policy: workspace.policy,
        files: read.files,
        at: now(),
        newId: workspace.deps.newId,
      });
      recorded = state;
      return done;
    } catch (e) {
      options.onError?.(e);
      return null;
    }
  };
  const check = (): Promise<MembershipsRecorded | null> =>
    outsideRequest(() => {
      if (stopped) return Promise.resolve(null);
      if (running !== undefined) {
        // A change found while a check runs is checked again after it.
        again = true;
        return running;
      }
      running = once().finally(() => {
        running = undefined;
        if (again && !stopped) {
          again = false;
          void check();
        }
      });
      return running;
    });
  return {
    interval_ms: interval,
    check,
    start: () =>
      outsideRequest(() => {
        if (cancel === undefined && !stopped) {
          cancel = every(interval, () => {
            void check();
          });
          // A request that finds a file changed asks for a check at once.
          credentials.keys?.onReload?.(asked);
          credentials.jwt?.onReload?.(asked);
        }
        return check();
      }),
    stop: async () => {
      stopped = true;
      cancel?.();
      await running;
    },
  };
}

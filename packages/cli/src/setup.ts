// What a command assembles before its client call: the actor and the flag
// values it checks. The event log, the policy and the store are the
// workspace's (packages/server/src/workspace.ts, plan PR 3 item 2), re-exported
// here so the commands and doctor keep one import. No policy decision is made
// here (AGENTS.md rule 1); the Plane makes them all.
import { type Actor, idProblem, Scope, ScopeLevel, scopeLevel, Timestamp } from "@engram/core";
import { UsageError } from "@engram/server";

export {
  DB_URL_ENV,
  type DbTarget,
  dbTarget,
  defaultDb,
  hasLog,
  Ipv6Host,
  inspectLog,
  type Log,
  type LogState,
  loadPolicy,
  logRefusal,
  MEMORY_DB,
  NO_STORE,
  openDb,
  openLog,
  redactSecrets,
  redactUrl,
  storeOwner,
  UnparseableUrl,
  UsageError,
} from "@engram/server";

export function checkTime(flag: string, value: string | undefined): string | undefined {
  if (value !== undefined && !Timestamp.safeParse(value).success)
    throw new UsageError(
      `${flag} ${value} is not an ISO 8601 UTC time such as 2026-10-25T12:00:00Z`,
    );
  return value;
}

/** A decimal number, optionally signed and with an exponent; never hex, binary, octal or `_`. */
const DECIMAL = /^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

/**
 * A number flag such as --confidence: any finite decimal; its range is the
 * schema's to judge. Number() alone would also read `0x10` as 16 and `0b1`
 * as 1 (finding R6-6), so the text must be decimal first.
 */
export function checkNumber(flag: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!DECIMAL.test(value.trim()) || !Number.isFinite(n))
    throw new UsageError(`${flag} ${JSON.stringify(value)} is not a number`);
  return n;
}

export interface ActorFlags {
  as?: string;
  level?: string;
  member?: string[];
}

/**
 * The actor: `--as`, else `person:<owner>`. Its level and membership default
 * to its own scope when its id is one (`person:omar` reads as person, member
 * of `person:omar`); otherwise level person and no membership. `source` is
 * the provenance kind the plane records for what it writes (decision D4).
 */
/**
 * An id as an erasure or an export may give it (card GV72): as it stands, or,
 * in double quotes, as JSON writes it, since no command line carries half of a
 * surrogate pair or U+0000, which an older log may name a person by.
 */
export function quotedId(value: string): string {
  if (!value.startsWith('"')) return value;
  try {
    const id: unknown = JSON.parse(value);
    if (typeof id === "string") return id;
  } catch {
    // not JSON: refused below
  }
  throw new UsageError(`${value} begins with a quote but is no JSON string`);
}

export function buildActor(
  flags: ActorFlags,
  owner: string | undefined,
  source?: Actor["source"],
  /** An id only an older log holds that this command may name (engram erase and export, card GV72). */
  named?: string,
): Actor {
  const id = flags.as ?? (owner === undefined ? undefined : `person:${owner}`);
  if (id === undefined) throw new UsageError("give --as <principal> or --owner <id>");
  const problem = id === named ? null : idProblem(id);
  if (problem !== null)
    throw new UsageError(`${flags.as === undefined ? "--owner" : "--as"} ${problem}`);
  const ownScope = Scope.safeParse(id).success ? id : undefined;
  let level = ownScope ? scopeLevel(ownScope) : "person";
  if (flags.level !== undefined) {
    const parsed = ScopeLevel.safeParse(flags.level);
    if (!parsed.success)
      throw new UsageError(`--level ${flags.level} is not one of ${ScopeLevel.options.join(", ")}`);
    level = parsed.data;
  }
  for (const m of flags.member ?? [])
    if (m !== named && !Scope.safeParse(m).success)
      throw new UsageError(`--member ${m} is not a scope`);
  const memberships = flags.member ?? (ownScope ? [ownScope] : []);
  return source ? { id, level, memberships, source } : { id, level, memberships };
}

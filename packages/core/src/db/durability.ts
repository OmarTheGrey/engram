// The durability mode a log commits under (card GV6, ADR 0024's amendment of
// 2026-12-24; the plan's rule 5 and its finding F4: a durability left unstated
// is a claim nobody can check). Two modes, one name each for both backends:
//
// - full (the default, today's behaviour): SQLite `synchronous` FULL, which
//   node:sqlite's build already uses (sqlite.ts sets nothing for it), and
//   Postgres `synchronous_commit` on, the server's default. A commit returns
//   once it is on stable storage: it survives an application crash and a
//   power loss or operating system crash.
// - normal: SQLite `synchronous` NORMAL in WAL mode, and Postgres
//   `synchronous_commit` off. A commit returns before the write-ahead log is
//   flushed: it survives an application crash (the Engram process dying; the
//   SQLite file's WAL and the Postgres server keep it), but a power loss or
//   operating system crash (on Postgres, also the server's own crash) can
//   lose the last commits. Neither corrupts the log: what is lost is lost
//   whole, in commit order, so the hash chain and the projection stay
//   consistent with what survived. It is never a default and no registered
//   run uses it.
//
// Card GV58: on Postgres both rest on two settings of the server that no
// connection chooses. With `fsync` off the server never forces its files to
// stable storage, whatever synchronous_commit says, and with
// `full_page_writes` off a power loss can leave a page half written that
// recovery cannot mend; a commit then survives the Engram process and not a
// power loss, and the log itself can be damaged by one. Such a server is
// reported as `unsynced`, under either mode.
//
// The mode is read back from the connection (durabilityReport), never taken
// on trust from the flag, so `engram doctor` states what a surface opened
// with the same --durability commits under, as the backend reports it. A
// SQLite connection's synchronous is its own setting: doctor cannot read the
// mode of another running process (engram serve), only state what that mode
// gives; engram_doctor passes its session's own. A served workspace reads its
// own connection back when it opens the log, and again once that connection was
// made again (card GV58), and states the mode on GET /viewer (card GV53), which engram_doctor over --server reads.
import type { Db, Dialect } from "./db.ts";

/** The two modes (`--durability full|normal`). */
export const DURABILITY_MODES = ["full", "normal"] as const;
export type Durability = (typeof DURABILITY_MODES)[number];

/** What a connection may report (durabilityReport): a mode, `memory`, `unsynced` (card GV58) or `other`. GET /viewer states it (card GV53). */
export const DURABILITY_REPORTED = [...DURABILITY_MODES, "memory", "unsynced", "other"] as const;
export type DurabilityReported = (typeof DURABILITY_REPORTED)[number];

/** What a committed decision survives under a mode. */
export interface Survives {
  /** The process that committed it dies (a crash, a kill). */
  application_crash: boolean;
  /** The machine loses power or its operating system crashes (on Postgres also the server's own crash). */
  power_loss: boolean;
}

/** What each mode survives, per backend (the table docs/architecture.md states). */
export const SURVIVES: Record<Dialect, Record<Durability, Survives>> = {
  sqlite: {
    full: { application_crash: true, power_loss: true },
    normal: { application_crash: true, power_loss: false },
  },
  postgres: {
    full: { application_crash: true, power_loss: true },
    normal: { application_crash: true, power_loss: false },
  },
};

/** The durability a log's connection commits under, as the backend reports it. */
export interface DurabilityReport {
  backend: Dialect;
  /** The mode the setting is, or `memory` for an in-memory SQLite log (nothing survives), `unsynced` for a Postgres server run with fsync or full_page_writes off (card GV58), or `other` for a setting neither mode names. */
  mode: DurabilityReported;
  /** The backend's own setting: `synchronous=FULL`, `synchronous_commit=off`; fsync and full_page_writes are named only when off. */
  setting: string;
  /** What a committed decision survives; null for `other`. */
  survives: Survives | null;
}

/** Checks a `--durability` value. */
export function checkDurability(value: unknown, flag = "--durability"): Durability | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string" && (DURABILITY_MODES as readonly string[]).includes(value))
    return value as Durability;
  throw new RangeError(
    `${flag} ${JSON.stringify(value)}: the modes are full (the default: a commit survives a power loss, on Postgres only if the server syncs, with fsync and full_page_writes on) and normal (a commit survives an application crash, not a power loss)`,
  );
}

const SQLITE_SYNCHRONOUS = ["OFF", "NORMAL", "FULL", "EXTRA"] as const;

/**
 * The durability `db` commits under, read from its connection: SQLite's
 * `synchronous` and journal mode (FULL or EXTRA is full; NORMAL in WAL mode
 * is normal; an in-memory database is memory), Postgres's
 * `synchronous_commit` (on, local, remote_write and remote_apply are full;
 * off is normal), unless the server runs with `fsync` or `full_page_writes` off
 * (unsynced).
 */
export function durabilityReport(db: Db): DurabilityReport {
  if (db.dialect === "sqlite") {
    const sync = Number(db.prepare("PRAGMA synchronous").get()?.synchronous ?? -1);
    const journal = String(
      db.prepare("PRAGMA journal_mode").get()?.journal_mode ?? "",
    ).toUpperCase();
    const name = SQLITE_SYNCHRONOUS[sync] ?? String(sync);
    const setting = `synchronous=${name}, journal_mode=${journal}`;
    if (
      journal === "MEMORY" &&
      db
        .prepare("PRAGMA database_list")
        .all()
        .every((r) => r.file === "")
    )
      return {
        backend: "sqlite",
        mode: "memory",
        setting,
        survives: { application_crash: false, power_loss: false },
      };
    const mode: Durability | "other" =
      sync >= 2 ? "full" : sync === 1 && journal === "WAL" ? "normal" : "other";
    return {
      backend: "sqlite",
      mode,
      setting,
      survives: mode === "other" ? null : SURVIVES.sqlite[mode],
    };
  }
  const row = db
    .prepare(
      "SELECT current_setting('synchronous_commit') AS v, current_setting('fsync') AS f, current_setting('full_page_writes') AS p",
    )
    .get();
  const value = String(row?.v ?? "");
  const unsynced = [
    ...(row?.f === "off" ? ["fsync=off"] : []),
    ...(row?.p === "off" ? ["full_page_writes=off"] : []),
  ];
  if (unsynced.length > 0)
    return {
      backend: "postgres",
      mode: "unsynced",
      setting: [`synchronous_commit=${value}`, ...unsynced].join(", "),
      survives: { application_crash: true, power_loss: false },
    };
  const mode: Durability | "other" =
    value === "off"
      ? "normal"
      : ["on", "local", "remote_write", "remote_apply"].includes(value)
        ? "full"
        : "other";
  return {
    backend: "postgres",
    mode,
    setting: `synchronous_commit=${value}`,
    survives: mode === "other" ? null : SURVIVES.postgres[mode],
  };
}

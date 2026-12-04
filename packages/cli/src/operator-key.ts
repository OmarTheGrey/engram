// `engram operator-key` (card OKP, ADR 0051 decision 9 and its amendments):
//   create  a new operator key file at --out, outside the log's folder and any
//           repository; prints its id and path, never the key
//   rotate  every data key and the digest key of the log rewrapped under a new
//           operator key, written to --out, or under an existing key file
//           (--to), in one transaction recorded as an event; prints what the
//           rotation does not remove, and that every log under the old key is
//           to be rotated to the same new key before the old one is destroyed
//           (review finding OKP-3: one variable names the key for every log)
// The current key is --operator-key, else ENGRAM_OPERATOR_KEY, the variable
// every surface reads it from. The key handling is packages/server's
// (operator-key.ts) and the rotation core's (crypto/rotate.ts); this file
// parses flags and prints.
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import {
  checkLiveOperatorKey,
  liveOperatorKeys,
  OperatorKeyError,
  operatorKeyReport,
  rotateOperatorKey,
} from "@engram/core";
import {
  attestingDb,
  createOperatorKeyFile,
  type KeyPlace,
  keepLogChain,
  loadOperatorKey,
  MEMORY_DB,
  OPERATOR_KEY_ENV,
  OperatorKeyFileError,
  operatorKeyPath,
} from "@engram/server";
import { parse } from "./commands.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { type DbTarget, dbTarget, openLog, UsageError } from "./setup.ts";

const SUBCOMMANDS = ["create", "rotate"] as const;

/** Runs `fn`, reporting a key file that cannot be made or used as usage (exit 2). */
function usage<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof OperatorKeyFileError) throw new UsageError(e.message);
    throw e;
  }
}

/** Where a key file may not go: the SQLite log's folder. */
const placeOf = (target: DbTarget): KeyPlace =>
  target.backend === "sqlite" && target.path !== MEMORY_DB ? { logPath: target.path } : {};

async function createCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["operator-key create"], false);
  if (values.out === undefined)
    throw new UsageError("give --out <file>, where the new operator key is written");
  const target = dbTarget(values.db, io);
  const made = usage(() =>
    createOperatorKeyFile(resolve(io.cwd, values.out as string), placeOf(target)),
  );
  if (values.json) io.out(`${JSON.stringify(made, null, 2)}\n`);
  else
    io.out(
      `engram operator-key create: operator key ${made.id} written to ${made.path}\nname it with ${OPERATOR_KEY_ENV}=${made.path} on every surface that opens the log; keep it outside the log, its backups and any repository: losing it loses every sealed scope it wraps\n${process.platform === "win32" ? "on Windows the file takes its folder's access list, which Engram does not check: keep it in a folder only you can read\n" : ""}`,
    );
  return 0;
}

async function rotateCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["operator-key rotate"], false);
  const currentPath = operatorKeyPath(values["operator-key"], io.env, io.cwd);
  if (currentPath === undefined)
    throw new UsageError(
      `give --operator-key <file> or ${OPERATOR_KEY_ENV}: the operator key the log's keys are wrapped under now`,
    );
  if (values.out === undefined && values.to === undefined)
    throw new UsageError(
      "give --out <file>, where a new operator key is written, or --to <file>, an existing key file to rotate to",
    );
  if (values.out !== undefined && values.to !== undefined)
    throw new UsageError(
      "give --out <file> (a new key) or --to <file> (an existing one), not both",
    );
  const target = dbTarget(values.db, io);
  const place = placeOf(target);
  const generated = values.out !== undefined;
  const outPath = resolve(io.cwd, (values.out ?? values.to) as string);
  const current = usage(() => loadOperatorKey(currentPath, place));
  // An existing key is loaded and checked like the current one, before the log is opened.
  const existing = generated ? undefined : usage(() => loadOperatorKey(outPath, place));
  const log = openLog(target, true);
  // An attesting handle, as every surface's (openWorkspace): the rotation's
  // event is attested when it runs inside an attestation, such as the MCP
  // server's delegated act (card E8.20, ADR 0060); at a terminal, none.
  const db = attestingDb(log.db);
  try {
    keepLogChain(db);
    // Checked before the new key is made, so a refused rotation leaves no file;
    // core checks again inside the rotation's transaction.
    // A key the log's keys are not under, or one a rotation of it retired (OKP-1).
    try {
      checkLiveOperatorKey(db, current.kek);
    } catch (e) {
      throw new OperatorKeyError(`${(e as Error).message} (${currentPath} holds ${current.kek})`);
    }
    const made = generated ? usage(() => createOperatorKeyFile(outPath, place)) : undefined;
    let rotation: ReturnType<typeof rotateOperatorKey>;
    try {
      rotation = rotateOperatorKey(db, current, existing ?? loadOperatorKey(outPath, place), {
        actor: values.as ?? "operator",
        at: io.now(),
        id: io.newId(),
      });
    } catch (e) {
      // A key this command made goes only if no key is wrapped under it: a
      // rotation that committed keeps its key, whatever failed after. A key
      // file given by --to is never removed.
      if (made !== undefined && !liveOperatorKeys(db).includes(made.id))
        rmSync(outPath, { force: true });
      throw e;
    }
    const plain = operatorKeyReport(db).plainDigestKeys;
    const notRemoved = [
      `every copy of the key tables taken before now (a backup or copy of the log, ${db.dialect === "sqlite" ? "SQLite's free pages and write-ahead log" : "Postgres's dead tuples, which a vacuum marks reusable but does not zero, and its archived write-ahead log"}) still holds the keys wrapped under ${rotation.from}, the keys of scopes shredded before now among them; it stops opening only once every copy of ${rotation.from} is destroyed`,
      `the old key file ${currentPath} is left where it is: once every log under ${rotation.from} is rotated, destroy it and every copy of it (Engram cannot securely delete a file)`,
      `a surface still running with ${rotation.from} fails closed: the log records ${rotation.from} as retired, so it wraps no new key under it and opens no key it has not already unwrapped; restart it with ${OPERATOR_KEY_ENV}=${outPath}`,
      "a data key a running process already unwrapped, and content stored in plaintext (written before erasure.mode was shred, or a part ADR 0051 does not seal), are not reached",
      ...(plain > 0
        ? [
            `${plain} digest key${plain === 1 ? " is" : "s are"} held unwrapped in the log and ${plain === 1 ? "stays" : "stay"} unwrapped`,
          ]
        : []),
      `a backup taken before now needs ${rotation.from} to restore its sealed content: take a fresh backup of the log now`,
    ];
    const warning = `${OPERATOR_KEY_ENV} names one key file for every log the surfaces on this machine open: every log whose keys are under ${rotation.from} must be rotated to ${rotation.to} (engram operator-key rotate --db <log> --to ${outPath}) before ${rotation.from} is destroyed, or that log's sealed content is lost`;
    if (values.json)
      io.out(
        `${JSON.stringify(
          {
            from: rotation.from,
            to: rotation.to,
            key_file: outPath,
            warning,
            data_keys: rotation.dataKeys,
            digest_keys: rotation.digestKeys,
            event: rotation.event.id,
            not_removed: notRemoved,
          },
          null,
          2,
        )}\n`,
      );
    else
      io.out(
        `engram operator-key rotate: ${rotation.event.reason}\nthe new operator key ${rotation.to} is in ${outPath}; recorded as event ${rotation.event.id} (${rotation.event.policy_id})\nwarning: ${warning}\nnot removed by the rotation:\n${notRemoved.map((l) => `  - ${l}`).join("\n")}\n`,
      );
    return 0;
  } finally {
    log.db.close();
  }
}

export async function operatorKeyCommand(args: string[], io: Io): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === "create") return createCommand(rest, io);
  if (sub === "rotate") return rotateCommand(rest, io);
  throw new UsageError(
    `engram operator-key takes ${SUBCOMMANDS.join(" or ")}, not ${JSON.stringify(sub ?? "")}`,
  );
}

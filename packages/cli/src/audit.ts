// `engram audit export` and `engram audit verify` (card E9.15): the signed
// audit report of a window of the event log, and its check against the log.
// `engram audit ropa` (card E9.16): the record of processing core's
// ropaRecord builds from the policy, with each level's counts from a log
// given by --db; counts and categories only.
// The statement and its verification are core's (packages/core/src/audit/);
// here are the files, the operator's Ed25519 key (signing.ts, as for `log
// checkpoint`) and the printing. Like `engram log`, both read the log's own
// tables on this machine and never ask a server (a verifier trusts no one's
// answer about the log it checks).
//
// What a report holds is fixed by core: counts by decision, operation and
// rule, the chain head and checkpoint, the policy's hash, the schema version
// and the oracle's count; never content, an id, an actor, a scope or a
// reason (AGENTS.md rule 12). With --as, it counts only the events that
// actor may see (RD1) and names the actor by its shape only.
//
// Exit codes: export 0 written, 1 the log does not verify or an error;
// verify 0 OK, 1 FAILED, 3 UNSIGNED (no --key), as `log verify`; 2 is usage,
// and (card GV50, item 9) a log whose recount needs the operator key when
// ENGRAM_OPERATOR_KEY names none.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type Actor,
  ActorShape,
  type AuditStatement,
  type AuditVerification,
  auditStatement,
  type Checkpoint,
  checkLiveOperatorKey,
  currentItems,
  envelopeText,
  holdsWrappedKeys,
  type KeyProvider,
  type Policy,
  type RopaRecord,
  ropaRecord,
  shredding,
  signAuditStatement,
  statedCounting,
  useSealing,
  VERDICT_EXIT,
  verifyAuditReport,
} from "@engram/core";
import {
  loadOperatorKey,
  MEMORY_DB,
  OPERATOR_KEY_ENV,
  OperatorKeyFileError,
  operatorKeyPath,
} from "@engram/server";
import { parse } from "./commands.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import {
  buildActor,
  checkTime,
  dbTarget,
  inspectLog,
  loadPolicy,
  logRefusal,
  openDb,
  UsageError,
} from "./setup.ts";
import { checkpointSigner, publicKeyText, signatureCheck } from "./signing.ts";
import { tell } from "./telling.ts";

const readText = (io: Io, flag: string, path: string) => {
  try {
    return readFileSync(resolve(io.cwd, path), "utf8");
  } catch {
    throw new UsageError(`${flag} ${path} is not a readable file`);
  }
};

type Values = Record<string, string | boolean | string[] | undefined>;

/** The viewer --as names, or none (the operator's whole log). */
function viewerOf(values: Values): Actor | undefined {
  if (values.as === undefined) {
    if (values.level !== undefined || values.member !== undefined)
      throw new UsageError("--level and --member describe the viewer: give --as with them");
    return undefined;
  }
  return buildActor(
    {
      as: values.as as string,
      ...(values.level === undefined ? {} : { level: values.level as string }),
      ...(values.member === undefined ? {} : { member: values.member as string[] }),
    },
    undefined,
  );
}

/**
 * The actors declared to the oracle (--declare <file>): a JSON array of
 * actors as core takes them, each an id, a level and its memberships. The
 * log records no memberships, so without them the report gives no oracle count.
 */
function declaredOf(io: Io, values: Values): Actor[] | undefined {
  if (values.declare === undefined) return undefined;
  const path = values.declare as string;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readText(io, "--declare", path));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(`--declare ${path} is not JSON`);
  }
  if (!Array.isArray(parsed) || parsed.length === 0)
    throw new UsageError(`--declare ${path} is not a non-empty JSON array of actors`);
  return parsed.map((a, i) => {
    const r = ActorShape.safeParse(a);
    if (!r.success)
      throw new UsageError(
        `--declare ${path}: actor ${i + 1} is not an actor (id, level, memberships)`,
      );
    return { id: r.data.id, level: r.data.level, memberships: r.data.memberships };
  });
}

/** A checkpoint kept outside the log (log checkpoint --out), as `log verify --checkpoint` reads it. */
function heldCheckpoint(io: Io, path: string): Checkpoint {
  const text = readText(io, "--checkpoint", path);
  try {
    const c = JSON.parse(text) as Checkpoint;
    if (typeof c.note !== "string") throw new Error("no note");
    return { note: c.note, key: c.key ?? null, signature: c.signature ?? null };
  } catch {
    throw new UsageError(
      `--checkpoint ${path} is not a checkpoint engram log checkpoint --out wrote`,
    );
  }
}

/**
 * The log, checked as `log verify` checks it before reading: it must exist
 * and be one this plane can read. The operator key ENGRAM_OPERATOR_KEY names
 * (card OKP) is loaded as verify-receipt loads it, when the log holds a
 * wrapped key or the policy shreds, and the handle opens with it (the second
 * review of card GV49's fix pass): a viewer's count matches a facet withhold
 * on the content the log sealed, and a recount opens the facet commitments an
 * offboarding chained under a wrapped digest key. With `required`, a log that
 * needs the key and has none named is refused, as the shared opener refuses
 * it: an export would sign counts it could not compute. `required` may be a
 * test of whether the log holds wrapped keys (card GV50, item 9: verify
 * requires the key for such a log, or for a viewer's report counted by rule
 * 3 under a shredding policy), and `why` the refusal's words.
 */
function openExisting(
  values: Values,
  io: Io,
  policy?: Policy,
  required: boolean | ((wrapped: boolean) => boolean) = false,
  why = "the counts cannot be computed from what the log sealed",
) {
  const target = dbTarget(values.db as string | undefined, io);
  const state = inspectLog(target);
  if (state.state === "absent") throw new Error(`no event log at ${target.label}`);
  const refusal = logRefusal(target, state);
  if (refusal !== undefined) throw new Error(refusal);
  const db = openDb(target);
  try {
    const wrapped = holdsWrappedKeys(db);
    const needs = wrapped || (policy !== undefined && shredding(policy));
    const keyPath = operatorKeyPath(undefined, io.env, io.cwd);
    const must = typeof required === "function" ? required(wrapped) : required;
    if (needs && keyPath === undefined && must)
      throw new UsageError(
        `the log holds keys wrapped under an operator key, or the policy shreds: name the operator key file with ${OPERATOR_KEY_ENV}, or ${why}`,
      );
    if (needs && keyPath !== undefined) {
      let provider: KeyProvider;
      try {
        provider = loadOperatorKey(
          keyPath,
          target.backend === "sqlite" && target.path !== MEMORY_DB ? { logPath: target.path } : {},
        );
      } catch (e) {
        if (e instanceof OperatorKeyFileError) throw new UsageError(e.message);
        throw e;
      }
      try {
        checkLiveOperatorKey(db, provider.kek);
      } catch (e) {
        throw new Error(
          `${(e as Error).message}; ${OPERATOR_KEY_ENV} names ${keyPath}, which holds ${provider.kek}`,
        );
      }
      useSealing(db, provider, false);
    }
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

/** The statement's summary, as both commands print it. */
function summary(s: AuditStatement): string[] {
  const p = s.predicate;
  const counts = (m: Record<string, number>) =>
    Object.keys(m)
      .sort()
      .map((k) => `${k} ${m[k]}`)
      .join(", ") || "none";
  const lines = [
    `window ${p.window.from} to ${p.window.to} (from <= ts < to), issued ${p.issued_at}`,
    `log ${p.log.id}: head ${p.log.head.hash} at ${p.log.head.size} entries, seq ${p.log.head.seq}`,
    p.log.checkpoint === null
      ? "checkpoint: none"
      : `checkpoint ${p.log.checkpoint.n} at ${p.log.checkpoint.size} entries, ${p.log.checkpoint.signed ? "signed" : "unsigned"}${p.log.head_signed ? ", at the head" : ""}`,
    `policy sha256 ${p.policy_sha256}, schema version ${p.schema_version}`,
    p.reach.whole_log
      ? "reach: the whole log"
      : `reach: a ${p.reach.level} viewer, ${counts(p.reach.memberships_by_level)} memberships by level`,
    `events counted ${p.events.counted}${p.events.unchained > 0 ? `, ${p.events.unchained} unchained left out` : ""}: ${counts(p.by_decision)}`,
  ];
  for (const op of Object.keys(p.by_op).sort())
    lines.push(`  ${op}: ${counts(p.by_op[op] as Record<string, number>)}`);
  for (const rule of Object.keys(p.by_rule).sort())
    lines.push(`  rule ${rule}: ${counts(p.by_rule[rule] as Record<string, number>)}`);
  lines.push(
    p.oracle === null
      ? p.reach.whole_log
        ? "oracle: not counted, no actor declared (--declare)"
        : "oracle: not judged for a viewer"
      : `oracle: ${p.oracle.violations.total} violations (read ${p.oracle.violations.read}, grant change ${p.oracle.violations.grant_change}), ${p.oracle.declared} actors declared, set sha256 ${p.oracle.declared_sha256}`,
  );
  for (const n of p.notes) lines.push(`note: ${n}`);
  return lines;
}

async function exportCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["audit export"], false);
  const from = checkTime("--from", values.from);
  const to = checkTime("--to", values.to);
  if (from === undefined || to === undefined) throw new UsageError("give --from and --to");
  if (values.key === undefined)
    throw new UsageError("give --key <private.pem>: a report is signed with the operator's key");
  let signer: ReturnType<typeof checkpointSigner>;
  try {
    signer = checkpointSigner(readText(io, "--key", values.key));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(
      `--key ${values.key} is not an Ed25519 private key in PEM: ${(e as Error).message}`,
    );
  }
  const policy = loadPolicy(values.policy, io.cwd);
  const viewer = viewerOf(values);
  const declared = declaredOf(io, values);
  const db = openExisting(values, io, policy, true);
  try {
    // Nothing is signed unless the log verifies first, every stored
    // checkpoint under the signer's own key (as log checkpoint signs).
    tell(io, db, "audit export", "checking the hash chain, then counting the events");
    const statement = auditStatement(db, {
      from,
      to,
      at: io.now(),
      policy,
      verify: signatureCheck,
      pin: signer.key,
      ...(viewer === undefined ? {} : { viewer }),
      ...(declared === undefined ? {} : { declared }),
    });
    const text = envelopeText(signAuditStatement(statement, signer));
    if (values.out === undefined) {
      io.out(text);
      return 0;
    }
    writeFileSync(resolve(io.cwd, values.out), text);
    io.out(
      `${[`engram audit export: written to ${values.out}, signed`, ...summary(statement)].join("\n")}\n`,
    );
    return 0;
  } finally {
    db.close();
  }
}

function report(v: AuditVerification): string {
  const lines = [`engram audit verify: ${v.verdict}`];
  for (const c of v.checks)
    lines.push(`  ${c.ok ? "ok  " : "fail"}  ${c.name}${c.ok ? "" : `: ${c.detail}`}`);
  if (v.statement !== null) lines.push(...summary(v.statement));
  for (const n of v.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

async function verifyCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["audit verify"], false);
  if (values.report === undefined) throw new UsageError("give --report <file>");
  let envelope: unknown;
  const text = readText(io, "--report", values.report);
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new UsageError(`--report ${values.report} is not JSON`);
  }
  let pin: string | undefined;
  if (values.key !== undefined) {
    try {
      pin = publicKeyText(readText(io, "--key", values.key));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(
        `--key ${values.key} is not an Ed25519 PEM key: ${(e as Error).message}`,
      );
    }
  }
  const policy = loadPolicy(values.policy, io.cwd);
  const viewer = viewerOf(values);
  const declared = declaredOf(io, values);
  const held = ((values.checkpoint as string[] | undefined) ?? []).map((c) =>
    heldCheckpoint(io, c),
  );
  // Card GV50, item 9 (GV49's final review, point 2): a log holding wrapped
  // keys, or a viewer's report counted by rule 3 (its recount opens the facet
  // commitments an offboarding chained) under a shredding policy, cannot be
  // recounted without the operator key: refused, exit 2, naming the variable,
  // rather than a FAILED verdict that reads as an edited log.
  const rule3 = viewer !== undefined && (statedCounting(envelope) ?? 1) >= 3;
  const db = openExisting(
    values,
    io,
    policy,
    (wrapped) => wrapped || rule3,
    "the report cannot be recounted against what the log sealed",
  );
  try {
    tell(io, db, "audit verify", "checking the hash chain, then counting the events again");
    const v = verifyAuditReport(db, envelope, {
      policy,
      verify: signatureCheck,
      ...(pin === undefined ? {} : { pin }),
      ...(viewer === undefined ? {} : { viewer }),
      ...(declared === undefined ? {} : { declared }),
      ...(held.length === 0 ? {} : { held }),
    });
    io.out(values.json ? `${JSON.stringify(v, null, 2)}\n` : report(v));
    return VERDICT_EXIT[v.verdict];
  } finally {
    db.close();
  }
}

/** The record as `engram audit ropa` prints it without --json. */
export function ropaText(r: RopaRecord): string {
  const lines = [
    `record of processing under ${r.policy.id} v${r.policy.version} (policy sha256 ${r.policy.sha256}), schema version ${r.schema_version}`,
    "GDPR Article 30(1), as far as the policy states it:",
  ];
  for (const n of r.not_held)
    lines.push(`  (${n.point}) not held by the policy, for the controller to state: ${n.field}`);
  for (const l of r.levels) {
    lines.push(`${l.level} scopes`);
    lines.push(`  (c) data subjects: ${l.data_subjects}`);
    for (const c of l.categories)
      lines.push(
        `  (c) ${c.class}: from ${c.allowed_sources.join(", ") || "no source"}, confidence at least ${c.confidence_floor}${c.requires_review ? ", reviewed" : ""}`,
      );
    if (l.forbidden_classes.length > 0)
      lines.push(`  (c) never held: ${l.forbidden_classes.join(", ")}`);
    const readers = l.recipients.reader_levels;
    lines.push(
      `  (d) recipients: ${readers.length === 0 ? "no reader level" : `the members of the scope at a level that reads it (${readers.join(", ")})`}${l.recipients.grants_honoured ? ", and the grantees an item's owner names" : ""}`,
    );
    if (l.time_limits.length === 0)
      lines.push("  (f) time limits: none set; items stay until erased");
    for (const t of l.time_limits)
      lines.push(
        `  (f) ${t.class}: ${t.ttl === null ? "no ttl" : `retired after ${t.ttl} s`}${t.budget === null ? "" : `, at most ${t.budget} active (${t.eviction} eviction)`}`,
      );
    if (l.counts !== null) {
      const parts = Object.entries(l.counts).map(
        ([cls, by]) =>
          `${cls} ${Object.entries(by)
            .map(([st, n]) => `${st} ${n}`)
            .join(", ")}`,
      );
      lines.push(`  items: ${parts.length === 0 ? "none" : parts.join("; ")}`);
    }
  }
  lines.push(`(f) erasure: ${r.erasure.mode}, by ${r.erasure.by}`);
  lines.push("(g) measures:");
  for (const m of r.measures) lines.push(`  ${m}`);
  lines.push(`consent opt-outs: ${r.consent_opt_outs}`);
  for (const n of r.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

async function ropaCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["audit ropa"], false);
  const policy = loadPolicy(values.policy, io.cwd);
  let items: ReturnType<typeof currentItems> | undefined;
  let keyNote: string | undefined;
  if (values.db !== undefined) {
    const db = openExisting(values, io, policy);
    try {
      items = currentItems(db);
      // Card GV50, item 9: the counts by class and status need no key, but
      // say that the sealed content was not opened, and which variable opens it.
      if (
        (holdsWrappedKeys(db) || shredding(policy)) &&
        operatorKeyPath(undefined, io.env, io.cwd) === undefined
      )
        keyNote = `the log holds keys wrapped under an operator key, or the policy shreds, and ${OPERATOR_KEY_ENV} names no operator key file: the counts are read from what the log keeps in plain, and nothing it sealed was opened`;
    } finally {
      db.close();
    }
  }
  const built = ropaRecord(policy, items);
  const record: RopaRecord =
    keyNote === undefined ? built : { ...built, notes: [...built.notes, keyNote] };
  io.out(values.json ? `${JSON.stringify(record, null, 2)}\n` : ropaText(record));
  return 0;
}

export async function auditCommand(args: string[], io: Io): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === "export") return exportCommand(rest, io);
  if (sub === "verify") return verifyCommand(rest, io);
  if (sub === "ropa") return ropaCommand(rest, io);
  throw new UsageError(
    `engram audit takes export, verify or ropa, not ${JSON.stringify(sub ?? "")}`,
  );
}

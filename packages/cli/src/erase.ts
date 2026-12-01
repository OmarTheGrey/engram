// `engram erase` and `engram verify-receipt` (card E9.14): an offboarding
// (card E9.7, ADR 0010; under shred, ADR 0051) run on this machine, with a
// signed, content-free receipt of it on request, and the receipt's check
// against the log and the store. What a receipt holds and how it is checked
// are core's (packages/core/src/receipt.ts); here are the files, the
// operator's Ed25519 key (signing.ts, as for `log checkpoint` and `audit
// export`) and the printing.
//
// On this machine only, never --server: an offboarding has no route yet, and
// a verifier trusts no one's answer about the log and the store it rereads.
// Erase opens the workspace its flags name (the log must exist, a store is
// required) and offboards as a user-sourced actor; the plane decides, and a
// deny erases nothing. With --receipt it checks the chain first under the
// signing key, so nothing is erased when no receipt could be issued; it reads
// the person's wrapped data keys' digests before the offboarding shreds them.
// Verify-receipt opens the log read only and the store with readOnlyStore,
// reads a SQLite log's file and write-ahead log before opening it, and
// appends nothing.
//
// Exit codes: erase 0 erased, 1 denied or an error; verify-receipt 0 valid,
// 1 invalid or an error, 3 unchecked (what it could not check is named);
// 2 is usage, for both.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type Adapter,
  type Checkpoint,
  type DeletionReport,
  envelopeText,
  erasureReceipt,
  offboard,
  PersonScope,
  Principal,
  RECEIPT_EXIT,
  type ReceiptStatement,
  type ReceiptVerification,
  Scope,
  scopeLevel,
  signErasureReceipt,
  verifyChain,
  verifyErasureReceipt,
  wrappedKeyDigests,
} from "@engram/core";
import { openWorkspace } from "@engram/server";
import { parse } from "./commands.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import {
  buildActor,
  dbTarget,
  inspectLog,
  loadPolicy,
  logRefusal,
  openDb,
  UsageError,
} from "./setup.ts";
import { checkpointSigner, publicKeyText, signatureCheck } from "./signing.ts";
import { openStore } from "./store.ts";

const readText = (io: Io, flag: string, path: string) => {
  try {
    return readFileSync(resolve(io.cwd, path), "utf8");
  } catch {
    throw new UsageError(`${flag} ${path} is not a readable file`);
  }
};

/** `--handover <role:scope>=<successor>`, each role handed to its successor. */
function handovers(values: readonly string[]): { scope: string; successor: string }[] {
  return values.map((h) => {
    const at = h.indexOf("=");
    const scope = at < 0 ? h : h.slice(0, at);
    const successor = at < 0 ? "" : h.slice(at + 1);
    if (!Scope.safeParse(scope).success || scopeLevel(scope) !== "role")
      throw new UsageError(
        `--handover ${h}: ${scope} is not a role scope (role:<name>=<successor>)`,
      );
    if (!Principal.safeParse(successor).success)
      throw new UsageError(`--handover ${h}: ${JSON.stringify(successor)} is not a principal`);
    return { scope, successor };
  });
}

/** The receipt's summary, as both commands print it: counts, hashes and ids of keys only. */
export function receiptSummary(s: ReceiptStatement): string[] {
  const p = s.predicate;
  const r = p.results;
  const lines = [
    `subject ${p.subject}, erasure ${p.erasure_mode}, policy sha256 ${p.policy_sha256}, schema version ${p.schema_version}`,
    `log ${p.log.id}: head ${p.log.head.hash} at ${p.log.head.size} entries; offboarding at ${p.log.at}, seqs ${p.log.begin_seq} to ${p.log.report_seq}`,
    `erased ${r.items_erased}, kept back ${r.kept_back}, handed over ${r.handed_over}, not handed over ${r.not_handed_over}`,
    `store: ${Object.entries(r.store)
      .map(([k, n]) => `${k.replaceAll("_", " ")} ${n}`)
      .join(
        ", ",
      )}; swept ${r.swept.deleted} deleted, ${r.swept.refused} refused; content hashes kept ${r.content_hashes_kept}`,
    `manifest: ${p.manifest.redacted} redacted, ${p.manifest.erase} erase events, root ${p.manifest.merkle_root}`,
  ];
  if (p.shred !== null)
    lines.push(
      `shred: ${p.shred.state}${p.shred.keys.length > 0 ? `, ${p.shred.keys.map((k) => `version ${k.version} under operator key ${k.kek}`).join(", ")}` : ""}`,
    );
  lines.push(
    `targets: ${p.targets
      .map((t) =>
        t.kind === "log"
          ? `log (${t.backend})`
          : `${t.name}${t.sealed ? ", sealed" : ""}${t.native_history ? ", with a history of its own" : ""}`,
      )
      .join("; ")}`,
  );
  return lines;
}

/** What the receipt cannot prove, one line each. */
const limits = (s: ReceiptStatement) => [
  "cannot prove:",
  ...s.predicate.cannot_prove.map((c) => `  ${c.target}: ${c.what}`),
];

function erasedText(report: DeletionReport, receipt: string | undefined, s?: ReceiptStatement) {
  const e = report.erased;
  const lines = [`engram erase: ${report.reason}`];
  for (const h of report.handover)
    lines.push(`  handed over ${h.scope} to ${h.successor}: ${h.items.length} items`);
  lines.push(
    `  erased ${e.items.length} items: ${e.store_refs.length} store records deleted, ${e.left_in_store.length} left in the store, ${e.not_found_in_store.length} not found, ${e.store_failures.length} store failures; ${e.events_redacted} events redacted, ${e.explanation_rows} explanation rows removed`,
  );
  if (report.shredded !== undefined)
    lines.push(`  data key versions shredded: ${report.shredded.versions.join(", ") || "none"}`);
  for (const n of report.not_reached) lines.push(`  not reached: ${n}`);
  if (receipt !== undefined && s !== undefined)
    lines.push(`receipt: written to ${receipt}, signed`, ...receiptSummary(s).map((l) => `  ${l}`));
  return `${lines.join("\n")}\n`;
}

export async function eraseCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.erase, false);
  const person = values.person;
  if (person === undefined) throw new UsageError("give --person <person:id>, the scope to erase");
  if (!PersonScope.safeParse(person).success)
    throw new UsageError(`--person ${person} is not a person scope (person:<id>)`);
  const roles = handovers(values.handover ?? []);
  if (values.receipt !== undefined && values.key === undefined)
    throw new UsageError("give --key <private.pem>: a receipt is signed with the operator's key");
  if (values.key !== undefined && values.receipt === undefined)
    throw new UsageError("--key signs the receipt: give --receipt <file> with it");
  let signer: ReturnType<typeof checkpointSigner> | undefined;
  if (values.key !== undefined)
    try {
      signer = checkpointSigner(readText(io, "--key", values.key));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(
        `--key ${values.key} is not an Ed25519 private key in PEM: ${(e as Error).message}`,
      );
    }
  const actor = buildActor(values, values.owner, "user");
  const ws = openWorkspace({
    ...(values.db === undefined ? {} : { db: values.db }),
    ...(values.policy === undefined ? {} : { policy: values.policy }),
    ...(values.store === undefined ? {} : { store: values.store }),
    ...(values.root === undefined ? {} : { root: values.root }),
    ...(values.owner === undefined ? {} : { owner: values.owner }),
    ...(values["import-valid-from"] === undefined
      ? {}
      : { importValidFrom: values["import-valid-from"] }),
    requireStore: true,
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
  });
  try {
    const { db } = ws.open(true);
    if (signer !== undefined) {
      // No receipt is issued over a log that does not verify: checked before
      // anything is erased, under the signing key, as audit export checks.
      const chain = verifyChain(db, { verify: signatureCheck, pin: signer.key });
      if (chain.first_break !== null)
        throw new Error(
          `the log does not verify (${chain.first_break.check}: ${chain.first_break.detail}); nothing was erased and no receipt is written`,
        );
    }
    // Read before the shred deletes them: the receipt holds their digests only.
    const wrapped = wrappedKeyDigests(db, person);
    const report = await offboard(ws.deps, actor, { person, roles }, io.now());
    if (report.decision === "deny") {
      io.out(
        values.json
          ? `${JSON.stringify({ decision: report.decision, reason: report.reason }, null, 2)}\n`
          : `engram erase: denied: ${report.reason}; nothing was erased\n`,
      );
      return 1;
    }
    let statement: ReceiptStatement | undefined;
    if (signer !== undefined && values.receipt !== undefined) {
      statement = erasureReceipt(db, {
        begin: (report.events[0] as { seq: number }).seq,
        report: (report.events.at(-1) as { seq: number }).seq,
        at: io.now(),
        policy: ws.policy,
        digest: ws.deps.digest as NonNullable<typeof ws.deps.digest>,
        adapter: ws.deps.adapter,
        wrapped,
        verify: signatureCheck,
        pin: signer.key,
      });
      writeFileSync(
        resolve(io.cwd, values.receipt),
        envelopeText(signErasureReceipt(statement, signer)),
      );
    }
    if (values.json) {
      // The events by seq, rule and decision: their bodies stay in the log.
      const events = report.events.map((e) => ({
        seq: e.seq,
        id: e.id,
        op: e.op,
        decision: e.decision,
        policy_id: e.policy_id,
      }));
      io.out(
        `${JSON.stringify({ ...report, events, receipt: values.receipt ?? null }, null, 2)}\n`,
      );
    } else io.out(erasedText(report, values.receipt, statement));
    return 0;
  } finally {
    ws.close();
  }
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

const STATUS = { ok: "ok", fail: "fail", unchecked: "unchecked" } as const;

/** The verification as `engram verify-receipt` prints it without --json. */
export function verificationText(v: ReceiptVerification): string {
  const lines = [`engram verify-receipt: ${v.verdict}`];
  for (const c of v.checks)
    lines.push(
      `  ${STATUS[c.status].padEnd(9)}  ${c.name}${c.detail === undefined ? "" : `: ${c.detail}`}`,
    );
  if (v.statement !== null) lines.push(...receiptSummary(v.statement), ...limits(v.statement));
  for (const n of v.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

export async function verifyReceiptCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["verify-receipt"], false);
  if (values.receipt === undefined) throw new UsageError("give --receipt <file>");
  let envelope: unknown;
  const text = readText(io, "--receipt", values.receipt);
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new UsageError(`--receipt ${values.receipt} is not JSON`);
  }
  const trusted = (values.key ?? []).map((k) => {
    try {
      return publicKeyText(readText(io, "--key", k));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(`--key ${k} is not an Ed25519 PEM key: ${(e as Error).message}`);
    }
  });
  const held = (values.checkpoint ?? []).map((c) => heldCheckpoint(io, c));
  const policy = loadPolicy(values.policy, io.cwd);
  const stores: Adapter[] = [];
  if (values.store !== undefined || values.root !== undefined)
    stores.push(
      openStore(
        {
          ...(values.store === undefined ? {} : { store: values.store }),
          ...(values.root === undefined ? {} : { root: values.root }),
          ...(values.owner === undefined ? {} : { owner: values.owner }),
          // The store is reread, never written: a missing Letta folder is refused, not made.
          readOnlyStore: true,
        },
        (p) => resolve(io.cwd, p),
      ).adapter,
    );
  const target = dbTarget(values.db, io);
  const state = inspectLog(target);
  if (state.state === "absent") throw new Error(`no event log at ${target.label}`);
  const refusal = logRefusal(target, state);
  if (refusal !== undefined) throw new Error(refusal);
  // A SQLite log's own bytes, read before the log is opened: where a copy of a
  // shredded wrapped key would lie. A Postgres log's pages are the server's.
  const bytes =
    target.backend === "sqlite"
      ? [
          { name: "db-file", path: target.path },
          { name: "db-wal", path: `${target.path}-wal` },
        ]
          .filter((f) => existsSync(f.path))
          .map((f) => ({ name: f.name, bytes: new Uint8Array(readFileSync(f.path)) }))
      : [];
  const db = openDb(target);
  try {
    const v = await verifyErasureReceipt(db, envelope, {
      policy,
      trusted,
      verify: signatureCheck,
      stores,
      ...(held.length === 0 ? {} : { held }),
      ...(bytes.length === 0 ? {} : { bytes }),
    });
    io.out(values.json ? `${JSON.stringify(v, null, 2)}\n` : verificationText(v));
    return RECEIPT_EXIT[v.verdict];
  } finally {
    db.close();
  }
}

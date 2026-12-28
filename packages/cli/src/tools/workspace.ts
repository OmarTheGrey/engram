// Card E8.20: the operations on the workspace that the CLI ran on this
// machine only, as MCP tools over the session's client, so each works in
// process and over --server alike: import (each row one POST /items, as
// `engram import` writes it, through planImport and importRows), the subject
// access export (POST /export/subject), the offboarding with its signed
// receipt (POST /erase), and the signed audit report (POST /audit/export).
// What is decided is core's; here are only the files and the signature
// around each call, as the CLI does them. Each file a tool writes is a new
// one (never over a file), and its answer gives the path, its sha256 and the
// counts, never its content.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type Actor,
  type AuditStatement,
  type BundleRow,
  envelopeText,
  importKind,
  type MemoryItem,
  plans,
  type ReceiptStatement,
  signAuditStatement,
  signErasureReceipt,
} from "@engram/core";
import { importRows, planImport } from "../commands.ts";
import { result } from "../connect.ts";
import { placeReceipt, receiptTarget } from "../erase.ts";
import { type BundleHeader, bundleText } from "../import/bundle.ts";
import { encryptBundle, readPassphrase } from "../import/crypt.ts";
import { AUDIT_FOLDER, EXPORTS_FOLDER } from "../secret-places.ts";
import { checkpointSigner } from "../signing.ts";
import {
  answerOf,
  askPersonFirst,
  authorityOf,
  type Claim,
  type CliTool,
  checkedPath,
  claimNew,
  logArg,
  pathArg,
  pathsArg,
  placesOf,
  runCli,
  servedNoninterference,
  type ToolAnnotations,
  type ToolAnswer,
  type ToolContext,
  type ToolPlan,
  ToolRefusal,
  type ToolSchema,
  workspaceFolder,
} from "./context.ts";
import { stamp } from "./local.ts";

const str = (description: string) => ({ type: "string" as const, description });
const strs = (description: string) => ({
  type: "array" as const,
  description,
  items: { type: "string" as const },
});
const schema = (properties: ToolSchema["properties"], required: string[] = []): ToolSchema => ({
  type: "object",
  properties,
  ...(required.length === 0 ? {} : { required }),
  additionalProperties: false,
});
const notes = (
  title: string,
  o: { readOnly?: boolean; destructive?: boolean; idempotent?: boolean },
): ToolAnnotations => ({
  title,
  readOnlyHint: o.readOnly === true,
  destructiveHint: o.destructive === true,
  idempotentHint: o.idempotent === true,
  openWorldHint: false,
});

const sha256 = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;

/** Writes `text` to a new file at `path` (its folder made), refusing one that exists. */
function writeNew(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, text, { flag: "wx" });
  } catch (e) {
    throw new ToolRefusal(
      `${path} could not be created (${(e as NodeJS.ErrnoException).code ?? "error"}): a tool never writes over a file; give another path`,
    );
  }
}

/** The operator's Ed25519 private key at a checked path, as a signer. */
function signerAt(path: string) {
  try {
    return checkpointSigner(readFileSync(path, "utf8"));
  } catch (e) {
    throw new ToolRefusal(
      `key ${path} is not an Ed25519 private key in PEM (${(e as Error).message}); engram_signing_key_create makes one`,
    );
  }
}

/** The source an import's plan names: the file's kind and its sha256, never its content (card TW62). */
function importSource(args: Record<string, unknown>, path: string): string {
  return `${args.claude === undefined ? "the bundle" : "the list"} ${sha256(readFileSync(path, "utf8"))}`;
}

/** The rows an import plans, as `engram import` plans them, with the file they come from. */
async function plannedImport(args: Record<string, unknown>, ctx: ToolContext) {
  if ((args.file === undefined) === (args.claude === undefined))
    throw new ToolRefusal(
      "give exactly one source: file (a bundle) or claude (a pasted memory list)",
    );
  if (args.confidence !== undefined && args.claude === undefined)
    throw new ToolRefusal("confidence applies to claude only; a bundle row keeps its own");
  const file = pathArg(ctx, args, "file", "content");
  const claude = pathArg(ctx, args, "claude", "content");
  const planned = await planImport(
    { ...(file === undefined ? {} : { file }), ...(claude === undefined ? {} : { claude }) },
    {
      scope: args.scope as string | undefined,
      confidence: args.confidence as number | undefined,
      identity: pathsArg(ctx, args, "identity", "key"),
      "passphrase-file": pathArg(ctx, args, "passphrase_file", "key"),
    },
    ctx.content,
    ctx.io.now(),
    ctx.io,
  );
  return { planned, path: (file ?? claude) as string, claude: claude !== undefined };
}

/**
 * The plan of an import as the person's own (card TW62), in core's words
 * (plans.import): the rows, the file's kind and sha256, and the import actor.
 */
async function importPlan(args: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const person = authorityOf(ctx, "importing as your person's own").id;
  const { planned, path } = await plannedImport(args, ctx);
  return plans.import(person, planned.length, importSource(args, path));
}

export const IMPORT: CliTool = {
  name: "memory_import",
  disclosure: {
    from: "route",
    reason: "each row one POST /items/import; it answers the routes' decisions and the id map",
  },
  toolset: "data",
  example: { claude: "memory.txt" },
  command: "import",
  description:
    "Import memories from a file: a bundle (as memory_export_subject writes, plain or age encrypted) or, with claude, a pasted Claude memory list. Each row is a candidate by import:<you>; the gate decides each. Your own content (model) unless as_person. Answers the id map.",
  inputSchema: schema({
    file: str("a bundle file"),
    claude: str(
      "instead, a pasted Claude memory list; each bullet, dated line or paragraph is one memory",
    ),
    scope: str(
      "write every row there (default each row's own scope; for claude, your person scope)",
    ),
    confidence: {
      type: "number",
      description: "claude only: each memory's confidence, 0 to 1 (default 0.7)",
      minimum: 0,
      maximum: 1,
    },
    identity: strs("age identity files to decrypt an encrypted bundle with"),
    passphrase_file: str("a file whose first line is the passphrase to decrypt with"),
    as_person: {
      type: "boolean",
      description:
        "import as your person's own list, recorded import as `engram import` does, when they ask: a plan first, then the act, a notice to them until seen",
    },
  }),
  annotations: notes("Import memories", {}),
  authority: false,
  async plan(args, ctx) {
    if (args.as_person !== true) return undefined;
    return {
      tool: this.name,
      steps: [await importPlan(args, ctx)],
      resolved: { ...args },
    };
  },
  async run(args, ctx) {
    const { planned, path, claude } = await plannedImport(args, ctx);
    const kindOf = claude ? "claude" : "bundle";
    // Card TW62: as the person's own, through the authority client, each row
    // as `engram import` writes it, named as this session's act for its person.
    if (args.as_person === true) {
      const person = authorityOf(ctx, "importing as your person's own");
      const plan = plans.import(person.id, planned.length, importSource(args, path));
      const asked = await askPersonFirst(ctx, `import ${planned.length} rows as your own`);
      if (asked === null)
        return {
          ok: true,
          text: `${this.name}: your person declined the import when the client asked them; nothing was imported`,
          structured: { outcome: "declined" },
        };
      const send = async (_actor: Actor, item: MemoryItem) =>
        result(
          await ctx.asAuthority(() =>
            ctx.authorityClient.POST("/api/v1/items/import", {
              body: { actor: person, item, plan, ...asked },
            }),
          ),
        );
      const importer = { ...person, source: "user" as const };
      const report = await importRows(ctx.client, importer, planned, ctx.io.newId, kindOf, send);
      return {
        ok: report.denied === 0,
        ...(report.denied === 0 ? {} : { outcome: "deny" as const }),
        text: `${this.name}: ${report.rows} rows as ${report.actor}, ${report.allowed} allowed, ${report.denied} denied${report.lineage_dropped > 0 ? `, ${report.lineage_dropped} lineage pointers dropped` : ""}; recorded as ${person.id}'s own (import), candidates they or you may accept, each your act for them under delegated authority, a notice to them until seen`,
        structured: { ...report, plan },
      };
    }
    // The session's own source; a content actor naming none fails closed as
    // model, as core's importKind reads it (review of card TW1).
    const importer = { ...ctx.content, source: ctx.content.source ?? "model" };
    const report = await importRows(ctx.client, importer, planned, ctx.io.newId, kindOf);
    // Card TW1: the rows take this session's own source, so an agent's import
    // is its own content (model), which no grant can share; say so, and that
    // as_person imports a person's own list as theirs (card TW62).
    const own = importKind("import", importer.source);
    const next =
      "\nnext: to import a person's own list as theirs, when they ask, call memory_import again with as_person";
    const note =
      own === "import"
        ? ""
        : `\nrows you import are your own content (source ${own}), which cannot be granted to anyone${report.denied === 0 ? next : ""}`;
    return {
      ok: report.denied === 0,
      ...(report.denied === 0 ? {} : { outcome: "deny" as const }),
      text: `${this.name}: ${report.rows} rows as ${report.actor}, ${report.allowed} allowed, ${report.denied} denied${report.lineage_dropped > 0 ? `, ${report.lineage_dropped} lineage pointers dropped` : ""}${note}`,
      structured: { ...report },
    };
  },
};

export const EXPORT_SUBJECT: CliTool = {
  name: "memory_export_subject",
  disclosure: {
    from: "route",
    reason: "POST /export/subject, whose report the option strips; the bundle is written to a file",
  },
  toolset: "data",
  example: {},
  command: "export --subject",
  description:
    "Your subject access export (GDPR Articles 15 and 20): your own memory bundle written to a new file (optionally age encrypted), and the report of what was derived from it elsewhere. Answers the path, the sha256, the counts and the report.",
  inputSchema: schema({
    out: str(
      "the bundle file, which must not exist (default exports/subject-<time>.jsonl in the workspace's .engram folder)",
    ),
    recipient: strs("encrypt with age to these public keys (age1...)"),
    passphrase_file: str("encrypt with age and the passphrase on this file's first line"),
  }),
  annotations: notes("Export your memories", {}),
  authority: false,
  async run(args, ctx) {
    const actor = ctx.content;
    const out =
      pathArg(ctx, args, "out", "out") ??
      checkedPath(
        ctx,
        "out",
        join(workspaceFolder(ctx), EXPORTS_FOLDER, `subject-${stamp(ctx.io.now())}.jsonl`),
        "out",
      );
    const passphraseFile = pathArg(ctx, args, "passphrase_file", "key");
    const keys = {
      recipients: (args.recipient as string[] | undefined) ?? [],
      passphrase:
        passphraseFile === undefined ? undefined : readPassphrase(ctx.io.cwd, passphraseFile),
    };
    const answer = result(
      await ctx.client.POST("/api/v1/export/subject", { body: { actor, subject: actor.id } }),
    ) as unknown as {
      bundle: Omit<BundleHeader, "rows"> & { rows: BundleRow[] };
      report: Record<string, unknown>;
    };
    const { rows, ...header } = answer.bundle;
    const text = await encryptBundle(bundleText(header, rows), keys);
    writeNew(out, text);
    const events = rows.reduce((n, r) => n + r.events.length, 0);
    // Card GV31: under the option the report counts nothing out of your reach.
    const ni = await servedNoninterference(ctx);
    return {
      ok: true,
      text: `${this.name}: ${rows.length} items with ${events} events written to ${out}${keys.passphrase !== undefined || keys.recipients.length > 0 ? ", encrypted" : ""}${ni ? "; the server answers under --noninterference, so the report names what you may ask for by id and does not count the items out of your reach" : ""}`,
      structured: {
        path: out,
        sha256: sha256(text),
        items: rows.length,
        events,
        encrypted: keys.passphrase !== undefined || keys.recipients.length > 0,
        report: answer.report,
        ...(ni ? { noninterference: true, withheld_counted: false } : {}),
      },
    };
  },
};

/** An erasure's arguments as it will run them. */
function erasure(args: Record<string, unknown>, ctx: ToolContext) {
  const actor = ctx.authority ?? ctx.content;
  const receipt = pathArg(ctx, args, "receipt", "out");
  const key = pathArg(ctx, args, "key", "key");
  if (receipt !== undefined && key === undefined)
    throw new ToolRefusal(
      "give key, the operator's Ed25519 private key the receipt is signed with",
    );
  if (key !== undefined && receipt === undefined)
    throw new ToolRefusal("key signs the receipt: give receipt, the file it goes to");
  const handover = (
    (args.handover as { scope: string; successor: string }[] | undefined) ?? []
  ).map(({ scope, successor }) => ({ scope, successor }));
  return {
    actor,
    person: args.person as string,
    handover,
    receipt,
    key,
    reclaim: args.reclaim === true,
  };
}

/**
 * The plane's plan of an offboarding as it stands (card GV50, item 4; POST
 * /acts/plan, act offboard), under delegated authority only: the person's
 * own act, and one under --authority model, names none.
 */
async function offboardPlan(
  ctx: ToolContext,
  e: ReturnType<typeof erasure>,
): Promise<string | undefined> {
  if (ctx.authority === undefined) return undefined;
  const answer = await ctx.asAuthority(() =>
    ctx.authorityClient.POST("/api/v1/acts/plan", {
      body: { actor: ctx.authority as Actor, act: "offboard", id: e.person, handover: e.handover },
    }),
  );
  const plan = (answer.data as { plan?: string | null } | undefined)?.plan;
  return typeof plan === "string" ? plan : undefined;
}

/** The plane's plan a confirmed erasure's token bound (ToolPlan.bound), or undefined. */
function shownPlan(confirmed: unknown): string | undefined {
  if (typeof confirmed !== "object" || confirmed === null) return undefined;
  const plan = (confirmed as { plan?: unknown }).plan;
  return typeof plan === "string" ? plan : undefined;
}

export const ERASE: CliTool = {
  name: "memory_erase",
  disclosure: {
    from: "route",
    under: "refused",
    refuses: (args) => args.receipt !== undefined,
    reason:
      "POST /erase, and POST /diff for the counts its plan shows; a receipt is signed evidence about the whole log (its chain head and the offboarding's seqs), so with receipt it is refused, as the server refuses one under the option (card GV31)",
  },
  toolset: "data",
  example: { person: "person:dana" },
  command: "erase",
  description:
    "Offboard a person: hand each role scope to a successor and erase their whole person scope, with a signed content-free receipt when receipt and key are given (not under --noninterference). A person's act. Irreversible: a plan and a confirm token first.",
  inputSchema: schema(
    {
      person: str("the person scope to erase, person:<id>"),
      handover: {
        type: "array",
        description: "the role scopes the person holds, each with its successor",
        items: {
          type: "object",
          properties: {
            scope: str("a role scope, role:<name>"),
            successor: str("the principal it is handed to"),
          },
          required: ["scope", "successor"],
          additionalProperties: false,
        },
      },
      receipt: str("write a signed receipt of the erasure to this new file"),
      key: str("the operator's Ed25519 private key (PEM) the receipt is signed with"),
      reclaim: {
        type: "boolean",
        description:
          "SQLite only: after the receipt, VACUUM the log so no erased byte stays in its file",
      },
    },
    ["person"],
  ),
  annotations: notes("Erase a person", { destructive: true }),
  authority: true,
  // Card GV50, item 4: never from a self-asserted actor.
  verifiedOnly: true,
  async plan(args, ctx): Promise<ToolPlan> {
    const e = erasure(args, ctx);
    // Card GV50, item 4: under delegated authority the plane's own plan of the
    // offboarding as it stands, bound into the token and named by the act.
    const core = await offboardPlan(ctx, e);
    // The counts the acting actor may see (the review's minor): each scope's
    // items, as the scope diff from before the first event shows them to it.
    const seen = async (scope: string) => {
      const answer = await ctx.client.POST("/api/v1/diff", {
        body: { actor: e.actor, scope, from: { seq: -1 } },
      });
      const d = answer.data as { answered?: boolean; counts?: { added: number } } | undefined;
      return d?.answered === true && d.counts !== undefined
        ? `${d.counts.added} item${d.counts.added === 1 ? "" : "s"} you may see`
        : "items you may not count";
    };
    const counted = [
      `${e.person}: ${await seen(e.person)}`,
      ...(await Promise.all(e.handover.map(async (h) => `${h.scope}: ${await seen(h.scope)}`))),
    ];
    return {
      tool: this.name,
      steps: [
        `offboard ${e.person} as ${e.actor.id} (source ${e.actor.source ?? "none"}); the plane decides, and a deny erases nothing`,
        ...(core === undefined
          ? []
          : [
              `the plane's plan, which the act names under your person's delegated authority: ${core}`,
            ]),
        `scopes: ${counted.join("; ")}`,
        ...e.handover.map((h) => `hand ${h.scope} and its items over to ${h.successor}`),
        `erase every item, version and status of ${e.person}, in the log and the store; this cannot be undone`,
        e.receipt === undefined
          ? "no receipt"
          : `create the new file ${e.receipt} and write in it a receipt signed with ${e.key}; the chain must verify first`,
        ...(e.reclaim
          ? ["reclaim the log's file (secure_delete, VACUUM, a truncating checkpoint)"]
          : []),
      ],
      resolved: {
        actor: e.actor.id,
        person: e.person,
        handover: e.handover,
        receipt: e.receipt ?? null,
        key: e.key ?? null,
        reclaim: e.reclaim,
        plan: core ?? null,
      },
      // Card GV50's review: the plane's plan bound into the token, so a
      // confirm after the offboarding moved is refused, and the act sends it.
      bound: { plan: core ?? null },
    };
  },
  async run(args, ctx) {
    const e = erasure(args, ctx);
    const signer = e.key === undefined ? undefined : signerAt(e.key);
    // Checked before anything is erased: the receipt can be put in place, and
    // is none of the files the erasure depends on; then claimed, so the
    // receipt replaces a file this tool made and nothing else (E8.20-2).
    const log = placesOf(ctx).log;
    // The receipt's name claimed (E8.20-2); placeReceipt renames the signed
    // receipt over it, so no link under the name is written through (N3).
    const claim = e.receipt === undefined ? undefined : claimNew(e.receipt);
    claim?.close();
    let target: ReturnType<typeof receiptTarget> | undefined;
    try {
      target =
        e.receipt === undefined
          ? undefined
          : receiptTarget(ctx.io, e.receipt, [
              ...(log === undefined
                ? []
                : [
                    { what: "the event log", path: log },
                    { what: "the event log's write-ahead log", path: `${log}-wal` },
                    { what: "the event log's shared memory", path: `${log}-shm` },
                  ]),
              ...(e.key === undefined ? [] : [{ what: "the operator's key", path: e.key }]),
            ]);
    } catch (err) {
      claim?.release();
      throw err;
    }
    // A person's act: under delegation the authority actor through its own
    // client, its events attested as delegated (ADR 0060); under --authority
    // model the content actor, which the plane denies.
    // Card GV50, item 4 and its review: under delegation the plan the confirm
    // step showed and bound into the token (ctx.confirmed), never worded
    // again here, so the plane refuses it (engram/delegated/stale) when the
    // offboarding moved between the confirm and the act. Outside the MCP
    // dispatch no plan was shown, so none is named and a delegated act is
    // refused (engram/delegated/plan): it fails closed.
    const core = shownPlan(ctx.confirmed);
    // Card TW62: the person is asked in the client first, where it can be.
    const asked =
      ctx.authority === undefined
        ? {}
        : await askPersonFirst(
            ctx,
            `erase ${e.person}, every item, version and status, which cannot be undone`,
          );
    if (asked === null) {
      claim?.release();
      return {
        ok: true,
        text: `${this.name}: your person declined the erasure when the client asked them; nothing was erased`,
        structured: { outcome: "declined" },
      };
    }
    const body = {
      actor: e.actor,
      person: e.person,
      handover: e.handover,
      receipt: target !== undefined,
      reclaim: e.reclaim,
      ...(core === undefined ? {} : { plan: core }),
      ...asked,
    };
    let called: Parameters<typeof result>[0];
    try {
      called =
        ctx.authority === undefined
          ? await ctx.client.POST("/api/v1/erase", { body })
          : await ctx.asAuthority(() => ctx.authorityClient.POST("/api/v1/erase", { body }));
    } catch (err) {
      claim?.release();
      throw err;
    }
    if (called.response.status !== 200) claim?.release();
    const answer = result(called) as unknown as {
      report: {
        decision: "allow" | "deny";
        reason: string;
        erased?: { items: string[] };
        unfinished?: string[];
      };
      statement: ReceiptStatement | null;
      reclaimed?: { truncated: boolean };
      reclaim_error?: string;
      receipt_error?: string;
    };
    const { report, statement } = answer;
    if (report.decision === "deny" || statement === null) claim?.release();
    if (report.decision === "deny")
      return {
        ok: false,
        text: `${this.name}: denied: ${report.reason}; nothing was erased`,
        structured: { decision: "deny", report },
        outcome: "deny",
      };
    // Card GV69: the erasure stands by now, so a receipt that fails is said beside its report.
    let receiptError = answer.receipt_error;
    if (statement !== null && target !== undefined && signer !== undefined)
      try {
        placeReceipt(target, envelopeText(signErasureReceipt(statement, signer)));
      } catch (err) {
        claim?.release();
        receiptError = err instanceof Error ? err.message : String(err);
      }
    const erased = report.erased?.items.length ?? 0;
    return {
      ok:
        report.unfinished === undefined &&
        answer.reclaim_error === undefined &&
        receiptError === undefined,
      text: `${this.name}: ${report.reason}${report.unfinished === undefined ? "" : `; not finished: ${report.unfinished.join(", ")}; call ${this.name} again to finish it`}${target === undefined ? "" : receiptError === undefined ? `; receipt signed and written to ${target.file}` : `; the receipt was not written (${receiptError}): the erasure and its report stand, and the receipt of another ${this.name} of ${e.person} names this offboarding`}${answer.reclaim_error === undefined ? "" : `; the log was not reclaimed (${answer.reclaim_error}), so verify-receipt answers unchecked at its bytes until it is`}`,
      structured: {
        decision: "allow",
        erased,
        receipt: receiptError === undefined ? (target?.file ?? null) : null,
        ...(receiptError === undefined ? {} : { receipt_error: receiptError }),
        report,
        ...(answer.reclaimed === undefined ? {} : { reclaimed: answer.reclaimed }),
        ...(answer.reclaim_error === undefined ? {} : { reclaim_error: answer.reclaim_error }),
      },
    };
  },
};

export const AUDIT_EXPORT: CliTool = {
  name: "engram_audit_export",
  disclosure: {
    from: "route",
    under: "refused",
    refuses: (args) => args.viewer === "whole_log",
    reason:
      "viewer self is POST /audit/export, whose statement the option strips; viewer whole_log reads the whole log on this machine (its counts, chain head and checkpoint), so it is refused",
  },
  toolset: "audit",
  example: { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z", key: "signing.pem" },
  command: "audit export",
  description:
    "A signed, content-free audit report of a window of the log (counts by decision, operation and rule, the chain head): of the events you may see, or with viewer whole_log every event. Written to a new file; engram_audit_verify checks it.",
  inputSchema: schema(
    {
      from: str("the window's start, ISO 8601 UTC: events at or after it count"),
      to: str("the window's end, ISO 8601 UTC: events before it count"),
      key: str("the operator's Ed25519 private key (PEM) the report is signed with"),
      out: str(
        "the report file, which must not exist (default audit/audit-<time>.json in the workspace's .engram folder)",
      ),
      viewer: {
        type: "string",
        description: "self (default): the events you may see; whole_log: every event",
        enum: ["self", "whole_log"],
      },
      declare: str(
        "whole_log only: a JSON array of actors (id, level, memberships) the oracle judges readers as",
      ),
      db: str("whole_log only: the event log file (default the log this server opened)"),
    },
    ["from", "to", "key"],
  ),
  annotations: notes("Export an audit report", {}),
  authority: false,
  async run(args, ctx) {
    const key = checkedPath(ctx, "key", args.key as string, "key");
    const signer = signerAt(key);
    const out =
      pathArg(ctx, args, "out", "out") ??
      checkedPath(
        ctx,
        "out",
        join(workspaceFolder(ctx), AUDIT_FOLDER, `audit-${stamp(ctx.io.now())}.json`),
        "out",
      );
    if (args.viewer !== "whole_log" && (args.declare !== undefined || args.db !== undefined))
      throw new ToolRefusal("declare and db apply to viewer whole_log only");
    if (args.viewer === "whole_log") return wholeLog(this.name, args, ctx, key, out);
    const { statement } = result(
      await ctx.client.POST("/api/v1/audit/export", {
        body: {
          actor: ctx.content,
          from: args.from as string,
          to: args.to as string,
          pin: signer.key,
        },
      }),
    ) as unknown as { statement: AuditStatement };
    const text = envelopeText(signAuditStatement(statement, signer));
    writeNew(out, text);
    const p = statement.predicate;
    // Card GV31: a statement served under the option carries no chain head.
    const ni = await servedNoninterference(ctx);
    return {
      ok: true,
      text: `${this.name}: ${p.events.counted} events counted, signed and written to ${out}${ni ? "; served under --noninterference, it carries no chain head, so it cannot be verified against the log (the operator runs engram audit export on the machine)" : ""}`,
      structured: {
        path: out,
        sha256: sha256(text),
        counted: p.events.counted,
        by_decision: p.by_decision,
        ...(ni ? { noninterference: true, verifiable: false } : { head: p.log.head }),
      },
    };
  },
};

/**
 * The whole log's report, an operator's: `engram audit export` without a
 * viewer, run as typed, reading the log file on this machine.
 */
async function wholeLog(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
  key: string,
  out: string,
): Promise<ToolAnswer> {
  authorityOf(ctx, "an audit report of the whole log");
  const db = logArg(ctx, args);
  const declare = pathArg(ctx, args, "declare", "content");
  // Every argument checked, then the new file claimed and held open; the
  // command prints the signed report and this tool writes it through the
  // claimed handle (findings E8.20-2, N2 and N3). Released on any failure.
  const claim = claimNew(out);
  try {
    return await wholeLogInto(name, args, ctx, key, out, db, declare, claim);
  } catch (e) {
    claim.release();
    throw e;
  }
}

async function wholeLogInto(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
  key: string,
  out: string,
  db: string | undefined,
  declare: string | undefined,
  claim: Claim,
): Promise<ToolAnswer> {
  const r = await runCli(
    [
      "audit",
      "export",
      "--from",
      args.from as string,
      "--to",
      args.to as string,
      "--key",
      key,
      ...(db === undefined ? [] : ["--db", db]),
      ...(ctx.launch.policy === undefined ? [] : ["--policy", ctx.launch.policy]),
      ...(declare === undefined ? [] : ["--declare", declare]),
    ],
    ctx,
  );
  if (r.code !== 0) {
    claim.release();
    return answerOf(name, r);
  }
  const text = r.out;
  const envelope = JSON.parse(text) as { payload: string };
  claim.write(text);
  const statement = JSON.parse(
    Buffer.from(envelope.payload, "base64").toString("utf8"),
  ) as AuditStatement;
  const p = statement.predicate;
  return {
    ok: true,
    text: `${name}: the whole log, ${p.events.counted} events counted, signed and written to ${out}`,
    structured: {
      path: out,
      sha256: sha256(text),
      counted: p.events.counted,
      by_decision: p.by_decision,
      head: p.log.head,
      oracle: p.oracle,
    },
  };
}

/** The workspace tools, in the order an agent's listing shows them. */
export const WORKSPACE_TOOLS: readonly CliTool[] = [IMPORT, EXPORT_SUBJECT, ERASE, AUDIT_EXPORT];

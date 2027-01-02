// The route table (card E8.1, ADR 0027 decision 1): the single source of the
// HTTP contract. Each route names its method, its path (OpenAPI style, with
// `{param}`), its request and response schemas from ./contract.ts, and a
// handler that calls the Plane or another core function and holds no policy
// logic (AGENTS.md rule 1). createApp serves the table; openapi.ts documents
// it; the generated client is built from that document.
//
// A decision is a response, not an error (ADR 0027 decision 6): allow, deny
// and ask are 200 with their event. Errors are thrown and mapped in app.ts;
// distill throws core's NotImplementedYet until a card implements it (the
// backlog row "Plane.distill and the /distill route"), which app.ts answers
// with 501 naming the card, `backlog` while none does.
import {
  type Actor,
  type ActRole,
  type AskAnswer,
  AuditChainError,
  acceptBatch,
  acceptedClosures,
  accessTime,
  admitProcedure,
  answerInterview,
  answerTwin,
  auditStatement,
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  BUNDLE_VERSION_CONSENT,
  batchQueue,
  checkLabelName,
  checkProcedure,
  clearReviewFirst,
  DEFAULT_AUDIT_SCOPE,
  type Delegation,
  disclosures,
  type ExportResult,
  editHeldAnswer,
  eventAttestations,
  eventById,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_ID,
  type GUARD_OVERLOADED_ID,
  type GUARD_RATE_ID,
  type GuardResult,
  grantFacet,
  guardSpanAttributes,
  guardTallies,
  heldAnswers,
  InvalidCallError,
  itemById,
  itemEvents,
  type KeyLookup,
  labelledCounts,
  listConflicts,
  listFindings,
  listSources,
  type MemoryItem,
  markReviewFirst,
  type PolicyHistory,
  planBatch,
  planFacetGrant,
  planSupersession,
  policyDiff,
  policyHistory,
  policySha256,
  principalStats,
  procedureQueue,
  purposeProblem,
  REPLAY_THRESHOLD,
  type ReviewTarget,
  readerCounts,
  readInterview,
  readTwinProfile,
  readVoice,
  refusedGuard,
  rejectBatch,
  releaseHeldAnswer,
  resolveConflict,
  resolveFinding,
  reviewMarks,
  rolledUpRead,
  runCaseSuite,
  SCHEMA_VERSION,
  scopeDiff,
  servedImport,
  sourceLineage,
  subjectAccessOf,
  subjectRefusal,
  syncBeforeRead,
  type TwinAnswerRenderer,
  timeline,
  twinAskEvidence,
  twinAsksAwaitingReview,
  twinDeliveries,
  twinEvidence,
  twinUnansweredAsks,
  type VoiceRead,
  voiceDraftPrompt,
  voiceStyleMark,
  WITHHELD_STEP,
  withheldCounts,
  writeClosures,
  writeFact,
  writeVoice,
} from "@engram/core";
import {
  TwinAnswerError,
  twinAnswerPrompt,
  twinDraftAnswer,
  twinEvidenceAnswer,
  twinProseAnswer,
  twinRefusalAnswer,
} from "@engram/tag";
import type { z } from "zod";
import { type AudienceDirectory, resolveAudience, UNRESOLVED_AUDIENCE } from "./auth.ts";
import * as C from "./contract.ts";
import { auditNotesUnderOption, subjectNotesUnderOption } from "./disclosure.ts";
import { eraseWorkspace, shownReport } from "./erase.ts";
import { REREAD_NOTE } from "./governance.ts";
import { type GuardReport, type GuardStats, StatsRefusedError, sloReport } from "./guard-stats.ts";
import { activeKeyRecord } from "./keys.ts";
import { signatureCheck } from "./signature.ts";
import { stepAudit } from "./stepped-audit.ts";
import { LogEndedError, storeOwner, type Workspace, wholeCheckWords } from "./workspace.ts";

export type Method = "get" | "post";

/**
 * Card TW15's rendering of an answer core's citation check decided (card
 * TW17): the cited prose labelled and stamped over the check's text, else the
 * one refusal. The pi extension injects the same two calls
 * (packages/pi-extension/src/twin-answer.ts), so both paths render alike.
 */
export const renderTwinAnswer: TwinAnswerRenderer = (evidence, check, reply, model, review) =>
  check.outcome === "answer"
    ? twinProseAnswer(
        evidence,
        {
          answer: check.text,
          citations: reply.citations ?? [],
          // Only the gaps and conflicts the check passed (card TW17's review, finding 1).
          gaps: check.gaps,
          conflicts: check.conflicts,
        },
        // Card TW18: a release names the person's review, and the label says so.
        review === undefined
          ? { model }
          : {
              model,
              reviewed: { ref: review.ref, ...(review.by === undefined ? {} : { by: review.by }) },
            },
      )
    : twinRefusalAnswer(evidence);

export interface RouteContext<Req> {
  workspace: Workspace;
  body: Req;
  params: Record<string, string>;
  /**
   * The server's clock: the time of every call and its events' ts. A request
   * names no time of its own (card RV5, finding RV-SRF-2); a read's `at` is
   * only the time its validity windows are judged at.
   */
  now: () => string;
  /**
   * The actor the request's credential names, on a server with credentials
   * (ADR 0042); undefined in process and under --insecure-loopback. Only
   * GET /viewer reads it (card E8.8): the inspector acts as its key's actor.
   */
  credentialActor?: Actor;
  /** Whether that credential is a key marked for delegated acts (card E8.18). */
  credentialDelegate?: boolean;
  /** The credential is a key an agent made for its person on a plan (card TW62's second review, finding E). */
  credentialMinted?: boolean;
  /**
   * The request's actor is self-asserted: a served app under
   * --insecure-loopback (ADR 0042's waiver). False on a server with
   * credentials, where the actor is the credential's, and in process, where
   * the caller is the operator's own process. A route that carries a replay
   * refuses a self-asserted actor (ADR 0046, decision 7, as card E9.6 amends it).
   */
  selfAsserted?: boolean;
  /**
   * The request is an agent's act under a person's delegated authority: a
   * key marked for delegation, or, with no credential (in process, under the
   * waiver), the MCP server's authority client's header (DELEGATION_HEADER);
   * with a credential its own mark decides, as the attestation does (card
   * TW62). The person acts (card TW62) read it: a delegated act names its
   * plan and is recorded as the agent's; the consent declaration and the
   * withhold read it to bound an agent's act.
   */
  delegated?: boolean;
  /**
   * The request came from the in-process client (no served surface): the MCP
   * agent profile's own session, whose record of the client's answer is the
   * person's acceptance (card TW62's review, finding 4). Over HTTP it is the
   * surface's claim.
   */
  inProcess?: boolean;
  /** The plan the request's key was made on, when an agent made it for its person (card TW62). */
  viaKey?: string;
  /** The served key file's lookup by key id, on a server with API keys (card TW62's review, finding 7). */
  keyRecord?: KeyLookup;
  /**
   * Where a guard's audience ids resolve (card GV34, auth.ts
   * resolveAudience): the credentials a server with them holds, else the
   * workspace's --audience-keys; absent, every audience is refused.
   */
  audience?: AudienceDirectory;
  /**
   * Adds attributes to the decision export's span of one event this request
   * appended (card GV1's fix pass: a guard's stage timings), when the server
   * exports decisions; the operator's surface, never the asker's answer.
   */
  annotate?: (eventId: string, attributes: Readonly<Record<string, number>>) => void;
  /**
   * The app's guard statistics (card GV23), which POST /guard/stats answers;
   * given only to that route.
   */
  guardStats?: GuardStats;
  /**
   * Whether this request may read them (guard-stats.ts statsAllowed),
   * decided when called; given only to the statistics route, absent is no.
   */
  statsAllowed?: () => boolean;
  /**
   * What a guard tells the statistics (card GV23): its stage times; the app
   * adds the served time and the surface once the answer is built. Never in
   * the answer.
   * Given only to the guard route.
   */
  observeGuard?: (o: GuardReport) => void;
  /**
   * Card GV22: how long the guard waited for its turn under admission
   * control, in milliseconds, taken off its deadline; absent without it.
   */
  waitedMs?: number;
}

/**
 * Why a route refuses an actor nobody verified, in the words of its 403: a
 * replay (ADR 0046, decision 7), whose presenter the plane trusts to be
 * user-sourced, which a self-asserted actor only claims; or an ask of a
 * person's twin (card TW13; ADR 0063, decision 6), which reads as the asker,
 * so a self-asserted asker would read as anyone it names.
 */
export const UNVERIFIED = {
  replay: {
    clause:
      "carries a replay, which the plane admits only from a verified user-sourced actor (ADR 0046, decision 7)",
    remedy: "present it in process",
    document:
      "a replay presented by a self-asserted actor under --insecure-loopback (unverified_actor, ADR 0046 decision 7)",
  },
  ask: {
    clause:
      "asks a person's twin, which reads as the asker and so answers only a verified asker (ADR 0063, decision 6)",
    remedy: "ask in process",
    document:
      "an ask by a self-asserted actor under --insecure-loopback (unverified_actor, ADR 0063 decision 6)",
  },
  delivered: {
    clause:
      "lists the answers held for review that were delivered to the asker, which answers only the verified asker they were addressed to (card TW18)",
    remedy: "read them in process",
    document:
      "a delivery list read by a self-asserted actor under --insecure-loopback (unverified_actor, card TW18)",
  },
  askPerson: {
    clause:
      "sends a question to a person in the asker's name, which the person sees as the asker's and answers with a grant to the asker, so it is taken only from a verified asker (card TW16)",
    remedy: "ask in process",
    document:
      "a question sent by a self-asserted actor under --insecure-loopback (unverified_actor, card TW16)",
  },
  viewAs: {
    clause:
      "shows what another actor's guard would be given among what the viewer reads, which reads as the viewer and records the view in the viewer's name, so it answers only a verified viewer",
    remedy: "view in process",
    document:
      "a view as by a self-asserted viewer under --insecure-loopback (unverified_actor, card GV24)",
  },
  erase: {
    clause:
      "erases a person scope for good, which is taken only from a verified member of every scope it names (card GV50, ADR 0071's amendment of 2026-12-23)",
    remedy: "erase in process (engram erase)",
    document:
      "an offboarding by a self-asserted actor under --insecure-loopback (unverified_actor, card GV50)",
  },
} as const;
export type Unverified = keyof typeof UNVERIFIED;

/**
 * A call an actor nobody verified may not make (UNVERIFIED): app.ts answers
 * it 403 `unverified_actor`, before the plane is called.
 */
export class UnverifiedActorError extends Error {
  constructor(what: string, why: Unverified = "replay") {
    const { clause, remedy } = UNVERIFIED[why];
    super(
      `${what} ${clause}: this server takes actors as they assert themselves (--insecure-loopback); serve with --keys or --issuer, or ${remedy}`,
    );
    this.name = "UnverifiedActorError";
  }
}

/** A log whose hash chain does not verify, so nothing is stated over it (card GV24): 400 `broken_chain`. */
export class BrokenChainError extends InvalidCallError {
  constructor(message: string) {
    super(message);
    this.name = "BrokenChainError";
  }
}

/**
 * What a person act's route hands core of its delegation (card TW62): the
 * delegation the surface knows, and from the body the plan and the client's
 * answer. A plan is read only under delegation; a stated answer without it is
 * core's to refuse (400).
 */
function delegationOf(
  ctx: Pick<RouteContext<unknown>, "delegated" | "inProcess" | "viaKey">,
  body: { plan?: string | undefined; asked?: "elicitation" | undefined },
): Delegation {
  const delegated = ctx.delegated === true;
  return {
    ...(delegated ? { delegated: true } : {}),
    ...(delegated && body.plan !== undefined ? { plan: body.plan } : {}),
    // Card TW62's review, finding 4: the client's answer is the person's
    // acceptance only as the in-process MCP session records it; a request
    // over HTTP that states it makes it the surface's claim.
    ...(body.asked === undefined
      ? {}
      : { asked: ctx.inProcess === true ? body.asked : ("claimed" as const) }),
    ...(ctx.viaKey === undefined ? {} : { viaKey: ctx.viaKey }),
  };
}

/**
 * The entries after the one whose id is `afterId` (card GV31's fix pass), in
 * a list the actor may see; all of them without one. An id the list does not
 * hold is refused alike, whether the log never held it or the actor may not
 * see it, so the cursor tells nothing of what others appended.
 */
function afterCursor<T>(
  list: readonly T[],
  afterId: string | undefined,
  idOf: (t: T) => string,
): T[] {
  if (afterId === undefined) return [...list];
  const at = list.findIndex((t) => idOf(t) === afterId);
  if (at < 0)
    throw new InvalidCallError(
      `after_id ${JSON.stringify(afterId)} is not an event you may see; page with the id of the last event a page answered`,
    );
  return list.slice(at + 1);
}

/** `o` without the fields a request left out, which its schema gives as undefined. */
type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> };
const defined = <T extends object>(o: T): Defined<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Defined<T>;

/** What every withheld-recall answer notes (card GV24): what the counts are, and what they are not. */
export const WITHHELD_NOTES = [
  "guards and released_nothing count the guards' read events by the purpose each declared, from the log's own record; a plain read is no guard, a read rolled up keeps no guard's reason, and a guard its deadline cut at the log's lock recorded nothing, so none of them is counted",
  "cut_by_clearance counts the active items no clearance entry for the purpose reaches, or whose level its reach stops below: what no asker but the item's owner is given under it, the floor of what clearance costs that purpose; a guard reads no partition above its asker's clearance, so no guard's event counts what its own clearance cut",
  `counts are told in steps of ${WITHHELD_STEP}: n means n to n + ${WITHHELD_STEP - 1}, and zero means none; a count from 1 to minimum - 1 is null, not shown, and so is one whose rest, of a total its reader knows, would be from 1 to ${WITHHELD_STEP - 1}`,
  "one act can still move a count across a step, so a reader who asks before and after an act may learn of it; a reader can also arrange the crossing, bringing a purpose's count to the edge of a step with guards of its own, which tells the exact count and shows the next act of anyone: an actor --stats-reader names is trusted as a reader of the decision export is",
  "no item, actor or scope is named: purposes and categories are the policy's own words",
] as const;

/**
 * Refuses (400) a purpose the workspace's policy does not list (card GV10,
 * core's purposeProblem), before a read's store sweep and adoption run.
 */
function refusePurpose(workspace: Workspace, call: string, purpose: string | undefined): void {
  const wrong = purposeProblem(workspace.deps.policy, purpose);
  if (wrong !== null) throw new InvalidCallError(`Plane.${call}: invalid purpose: ${wrong}`);
}

/** A key file's lookup by key id, read when asked (card TW62's review, finding 7). */
function fileKeyLookup(path: string, now: () => string): KeyLookup {
  return (id) => {
    const k = activeKeyRecord(path, id, now());
    return k === undefined
      ? undefined
      : {
          actor: k.actor.id,
          source: k.actor.source,
          expires: k.expires,
          ...(k.minted === undefined ? {} : { minted: k.minted }),
        };
  };
}

export interface Route<Req = unknown> {
  /** The operation id in the OpenAPI document. */
  id: string;
  /**
   * Which side of ADR 0060's division the route is on (card TW38): content
   * (a write or read of content, made as the agent), authority (a governance
   * act), or none, which no route whose request carries an actor may be.
   * The one list: the MCP agent profile's tools take theirs from it
   * (ROUTE_ACTS), and a request made with a key marked for delegation is the
   * model's unless the route is authority (core's actingSource, failing closed).
   */
  acts: ActRole;
  method: Method;
  /** Under /api/v1, OpenAPI style: `/explain/{readId}`. */
  path: string;
  summary: string;
  request?: z.ZodType<Req>;
  response: z.ZodType;
  /** The error statuses this route can answer with besides the guards' (app.ts). */
  errors: number[];
  /** Why the route refuses a self-asserted actor with 403, when it does (UNVERIFIED). */
  unverified?: Unverified;
  /**
   * The route is the guard or the guard's statistics (card GV23): the only
   * routes the app builds the statistics' plumbing for. A guard that fails on
   * the log (500 or 503) is counted as having released nothing.
   */
  observed?: "guard" | "stats";
  handler(ctx: RouteContext<Req>): Promise<unknown>;
}

export const API_PREFIX = "/api/v1";

const route = <Req>(r: Route<Req>): Route => r as unknown as Route;

const policyLabel = (w: Workspace) => `${w.policy.id} v${w.policy.version}`;

/**
 * What a policy history answer says beside its changes (card GV32b): how this
 * workspace records; to an auditor only, who its records name and, when this
 * workspace decides under another policy than the log last recorded, both
 * sha256s; and what is never recorded.
 */
function historyNotes(w: Workspace, shown: PolicyHistory): string[] {
  const g = w.governance;
  const own = policySha256(w.policy);
  const named = shown.auditor && g !== undefined ? ` (here ${g.recorder})` : "";
  return [
    g === undefined
      ? "this workspace records no governance: its opener was not asked to (a library or research handle), so it adds no change; the changes listed were recorded by governed openers"
      : g.records
        ? `this workspace records governance: an open under another policy appends one engram/policy/change event, and a served surface records each membership change it finds; changes are named for the actor who started the process${named}`
        : "this workspace was opened to list and writes nothing: it records no policy change and leaves the last recorded policy as it is; the next governed open that records does so",
    ...(shown.policy !== null && shown.policy.sha256 !== own
      ? [
          `this workspace decides under ${policyLabel(w)} (sha256 ${own}), not the policy the log last recorded (sha256 ${shown.policy.sha256})`,
        ]
      : []),
    ...(shown.auditor
      ? [
          "the last recorded policy is the policy of the latest governed open that recorded one, not a statement of what a process running now decides under: a server that opened the log earlier may still decide under another",
        ]
      : []),
    `a policy change is recorded when a governed opener opens the log, never while a process runs (the policy is read once, at start); ${REREAD_NOTE}`,
    "a membership record compares each actor's memberships, level and source only: a key's id, expiry and delegation mark (engram key create --delegate) changed alone leave no event",
    "a log's first governed open, and its first membership reread, take what they find as the baseline with no event; every later difference is a change",
  ];
}

/**
 * The background adoption's age as an asker receives it (card GV1's
 * follow-up): whole seconds, rounded down. A pass lists the owner's whole
 * store scope, so the exact age's phase against the schedule moves with how
 * much the owner holds; below a second no asker is told it. The operator
 * keeps the exact value (BackgroundAdoption.age).
 */
const servedAge = (ms: number | null): number | null =>
  ms === null ? null : Math.floor(ms / 1000) * 1000;

/** A guard's result as POST /guard answers it: no event, no timings (ADR 0073, decision 3). */
function guardAnswer(
  workspace: Workspace,
  adoption: Workspace["adoption"],
  r: GuardResult,
): z.infer<typeof C.GuardResponse> {
  return {
    items: r.items,
    explanations: r.explanations,
    filtered: r.filtered,
    decision_id: r.decision_id,
    policy_id: r.policy_id,
    complete: r.complete,
    cut: r.cut,
    adoption:
      adoption === undefined
        ? null
        : { interval_ms: adoption.interval_ms, age_ms: servedAge(adoption.age()) },
    policy: policyLabel(workspace),
  };
}

/**
 * What POST /guard answers for a guard the app's admission control refused
 * before the route ran (card GV22): core's refusedGuard, shaped as any guard's
 * answer, so a client reads it as an empty context with its rule.
 */
export function admissionAnswer(
  workspace: Workspace,
  rule: typeof GUARD_OVERLOADED_ID | typeof GUARD_RATE_ID,
): z.infer<typeof C.GuardResponse> {
  const { adoption } = workspace;
  return guardAnswer(workspace, adoption, refusedGuard(rule));
}

/** An export's answer as the bundle's header fields and rows (docs/bundle.md, version 2). */
const bundleOf = (
  exported: ExportResult,
  at: string,
  by: string,
  policy: string,
): z.infer<typeof C.ExportResponse> => ({
  format: BUNDLE_FORMAT,
  // A bundle carrying the exporter's declared opt-outs is version 3 (card
  // TW40's review, F9); one with none stays version 2, byte for byte.
  version: exported.consent.length === 0 ? BUNDLE_VERSION : BUNDLE_VERSION_CONSENT,
  exported_at: at,
  exported_by: by,
  policy,
  portable: exported.portable,
  classes: exported.classes,
  omitted: exported.omitted,
  rows: exported.rows,
  ...(exported.consent.length === 0 ? {} : { consent: exported.consent }),
});

/**
 * A draft labelled for the actor (card TW19 and its review): the name
 * checked, the voice read, the label hidden only when the plane allows the
 * act (Plane.hideVoiceLabel), and the stylometry's mark in the stamp.
 */
async function labelVoiceDraft(
  workspace: Workspace,
  body: z.infer<typeof C.TwinVoiceLabelRequest>,
  at: string,
  delegated: boolean,
) {
  const name = body.name === undefined ? undefined : checkLabelName(body.name);
  await syncStore(workspace, body.actor, at);
  const read = await readVoice(workspace.plane, body.actor, at);
  if (!read.answered)
    return {
      answered: false,
      reason: `${body.actor.id} labels drafts only in its own voice, from its own person context`,
      answer: null,
      voice_item_id: null,
      standing: null,
      hide: null,
      policy: policyLabel(workspace),
    };
  const hide =
    body.hide_label === true
      ? await workspace.plane.hideVoiceLabel(body.actor, at, {
          audience: body.audience,
          delegated,
        })
      : null;
  const voice = read.voice;
  let answer: ReturnType<typeof twinDraftAnswer>;
  try {
    answer = twinDraftAnswer({
      person: body.actor.id,
      audience: body.audience,
      body: body.draft,
      read_id: read.read_id,
      cited_item_ids: voice === null ? [] : [voice.item_id],
      model: body.model,
      ...(name === undefined ? {} : { name }),
      ...(hide?.decision === "allow" ? { ownerHidesLabel: true } : {}),
    });
  } catch (e) {
    if (e instanceof TwinAnswerError) throw new InvalidCallError(e.message);
    throw e;
  }
  const style = voiceStyleMark(voice?.voice ?? null, answer.body);
  return {
    answered: true,
    reason: `${
      voice === null
        ? "labelled; no voice to measure the draft against, so its style is unmeasured"
        : `labelled; measured against ${voice.standing === "confirmed" ? "the confirmed voice" : "the learned voice, a guess not yet confirmed"} ${voice.item_id}${style.below_bound ? ": its style is below the voice's bound, marked in the stamp" : ""}`
    }${hide === null ? "" : hide.decision === "allow" ? "; the label hidden on a draft to you alone" : `; the label stays: ${hide.event?.reason ?? "refused"}`}`,
    answer: {
      ...answer,
      path: "draft" as const,
      stamp: { ...answer.stamp, path: "draft" as const, style },
    },
    voice_item_id: voice?.item_id ?? null,
    standing: voice?.standing ?? null,
    hide,
    policy: policyLabel(workspace),
  };
}

/** A voice read as a surface is shown it (card TW19): each entry's lines in place of the item. */
const voiceShown = (r: VoiceRead) => {
  const entry = (e: NonNullable<VoiceRead["voice"]>) => {
    const { item, ...rest } = e;
    const content = item.content as { value?: unknown };
    return { ...rest, lines: Array.isArray(content.value) ? (content.value as string[]) : [] };
  };
  return { ...r, voice: r.voice === null ? null : entry(r.voice), all: r.all.map(entry) };
};

/** The projected item of an id, through core, for servedImport's held kind. */
const heldItem = (w: Workspace) => (id: string) => itemById(w.deps.db, id);

/**
 * What runs before a read (core's syncBeforeRead, card RV5, finding
 * RV-SRF-1): the store owner's sweep when the owner reads, at the server's
 * clock, and the adoption of the store's own memories; core decides what the
 * reader is shown, and the route only shapes it.
 */
async function syncStore(workspace: Workspace, reader: Actor, now: string) {
  return (await syncAndView(workspace, reader, now)).sync;
}

/**
 * syncStore, with the store as its adoption found it, for the read that
 * follows (card GV59d3): the read's text is matched without reading the store
 * again. `full` reads every file whatever its stamp says. A server with a
 * background adoption leaves the rechecks to it; a one-shot command does its
 * share itself (core's default).
 */
async function syncAndView(workspace: Workspace, reader: Actor, now: string, full = false) {
  const { store } = workspace;
  if (store === null) return { sync: null };
  const { forReader, view } = await syncBeforeRead(workspace.plane, {
    reader,
    now,
    store: { deps: workspace.deps, scope: store.scope, owner: storeOwner(store.owner) },
    onWhole: (whole) => {
      const line = wholeCheckWords(whole);
      if (line !== undefined) workspace.say?.(line);
    },
    ...(full
      ? { check: { kind: "whole" as const } }
      : workspace.adoption === undefined
        ? {}
        : { check: { kind: "none" as const } }),
  });
  const seen = view === undefined ? {} : { view };
  const [sweep] = forReader.sweeps;
  if (sweep === undefined || forReader.adoption === null) return { sync: null, ...seen };
  return {
    sync: {
      store: { name: store.name, root: store.root, scope: store.scope },
      retention: sweep.report,
      adoption: forReader.adoption,
    },
    ...seen,
  };
}

export const ROUTES: readonly Route[] = [
  route<z.infer<typeof C.WriteRequest>>({
    id: "write",
    acts: "content",
    method: "post",
    path: "/items",
    summary: "Write one item through the write gate; 200 with the decision's event.",
    request: C.WriteRequest,
    response: C.WriteResponse,
    errors: [400, 503],
    // An import-sourced actor's write is mapped as an imported row (core's
    // servedImport, card E9.8): a client can only lower trust.
    handler: ({ workspace, body, now }) => {
      const { actor, item } = servedImport(body.actor, body.item, heldItem(workspace));
      return workspace.plane.write(actor, item as MemoryItem, now());
    },
  }),
  route<z.infer<typeof C.WriteRequest>>({
    id: "checkWrite",
    acts: "content",
    method: "post",
    path: "/items/check",
    summary: "The decision a write would get now, with nothing stored and no event (decision D12).",
    request: C.WriteRequest,
    response: C.CheckResponse,
    errors: [400],
    handler: ({ workspace, body, now }) => {
      const { actor, item } = servedImport(body.actor, body.item, heldItem(workspace));
      return workspace.plane.checkWrite(actor, item as MemoryItem, now());
    },
  }),
  route<z.infer<typeof C.ReadRequest>>({
    id: "read",
    acts: "content",
    method: "post",
    path: "/read",
    summary:
      "Read through the plane as the actor at the server's clock, validity windows at `at` when given: with a store, its owner's sweep when the owner reads and the adoption of its memories run first; every returned item is explained. Over a store with a search of its own the text is matched by it, and the files, Letta and MCP memory stores want every word of it: ask a whole question of /guard.",
    request: C.ReadRequest,
    response: C.ReadResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      // Card GV10: a purpose the policy does not list is refused before the
      // store's sweep and adoption run, so a refused read changes nothing.
      refusePurpose(workspace, "read", body.purpose);
      // The sync report is the owner's own sweep and adoption (item ids,
      // reasons, a content hash); core gives it to the owner only (R3-3).
      const { sync, view } = await syncAndView(workspace, body.actor, at, body.full_check);
      const result = await workspace.plane.read(body.actor, {
        text: body.text,
        at,
        ...(view === undefined ? {} : { store: view }),
        ...(body.at === undefined ? {} : { valid_at: body.at }),
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
      });
      return { ...result, sync, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.ReadByIdRequest>>({
    id: "readById",
    acts: "content",
    method: "post",
    path: "/read/{itemId}",
    summary:
      "Read one item by its id through the plane's read filter as the actor at the server's clock (card E8.14): the item and its explanation when the actor may read it, nothing otherwise, and one read event; with a store, the same sweep and adoption as /read run first.",
    request: C.ReadByIdRequest,
    response: C.ReadResponse,
    errors: [400],
    handler: async ({ workspace, body, params, now }) => {
      const at = now();
      refusePurpose(workspace, "readById", body.purpose);
      const { sync } = await syncAndView(workspace, body.actor, at, body.full_check);
      const result = await workspace.plane.readById(body.actor, params.itemId ?? "", {
        at,
        ...(body.at === undefined ? {} : { valid_at: body.at }),
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
      });
      return { ...result, sync, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.GuardRequest>>({
    id: "guard",
    acts: "content",
    method: "post",
    path: "/guard",
    summary:
      "The guard (card GV1): what the actor may be told for a question before the model is asked, at the server's clock: the first k (default 10) of the admitted, ranked items that hold a word of the question, found by the plane's text index (card GV67; under engram serve --retrieval store, those /read finds for the same text), each explained, the id of the read event recorded and whether the call ran in full; never a stage time, which only the operator's decision export and statistics keep. Runs no sweep and no adoption (the server adopts its store in the background and states the age of its last pass, in whole seconds); its answer carries no event, so no seq, sync report or chain head. With candidates (card GV40), the item ids an external retriever proposes: the subset the read filter admits, in the retriever's order, each explained, capped at k. With audience (card GV34), the actor ids who will see or hear the answer, resolved from the credentials the server holds: only the items the actor and every one of them may read, at the lowest clearance among them; an id the server cannot resolve refuses the whole guard (400) in the same words whichever it was.",
    request: C.GuardRequest,
    response: C.GuardResponse,
    errors: [400],
    observed: "guard",
    // Card GV22: on a served app with admission control the app may refuse a
    // guard before this handler runs (app.ts), answering admissionAnswer.
    handler: async ({
      workspace,
      body,
      now,
      annotate,
      observeGuard,
      waitedMs,
      audience: directory,
    }) => {
      const at = now();
      // Card GV34: the audience's ids resolved from the credentials this
      // server holds, never from the request; one that resolves to none
      // refuses the whole guard, in the same words whichever it was, before
      // anything is decided or recorded.
      let audience: Actor[] | undefined;
      if (body.audience !== undefined) {
        audience = resolveAudience(directory, body.audience, body.actor.id, at);
        if (audience === undefined) throw new InvalidCallError(UNRESOLVED_AUDIENCE);
      }
      const r = await workspace.plane.guard(body.actor, {
        question: body.question,
        at,
        ...(body.k === undefined ? {} : { k: body.k }),
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        ...(audience === undefined ? {} : { audience }),
        ...(body.deadline_ms === undefined
          ? {}
          : { deadline_ms: Math.max(0, body.deadline_ms - (waitedMs ?? 0)) }),
        ...(body.candidates === undefined ? {} : { candidates: body.candidates }),
      });
      const { adoption } = workspace;
      // The stage timings go to the operator's decision export, never to the
      // asker: they grow with the whole log (card GV1's fix pass, finding 1).
      // A deadline missed at the lock (card GV7) appended no event to annotate.
      if (r.timings !== null && r.decision_id !== null)
        annotate?.(r.decision_id, guardSpanAttributes(r.timings));
      // And to the operator's statistics (card GV23), never to the asker;
      // a guard with a deadline is counted for the miss rate (card GV7).
      observeGuard?.({
        timings: r.timings,
        ...(r.policy_id === GUARD_CONNECTION_LOST_ID ? { lost: true as const } : {}),
        ...(body.deadline_ms === undefined
          ? {}
          : {
              deadline: {
                ms: body.deadline_ms,
                complete: r.complete,
                nothing: r.cut?.rule === GUARD_DEADLINE_ID && r.items.length === 0,
              },
            }),
      });
      // The event stays in the log: the answer names it by id alone (ADR 0073, decision 3).
      return guardAnswer(workspace, adoption, r);
    },
  }),
  route<z.infer<typeof C.GuardStatsRequest>>({
    id: "guardStats",
    acts: "none",
    method: "post",
    path: "/guard/stats",
    summary:
      "The guard's statistics since this server started (card GV23), the operator's: per stage (resolve, fetch, filter, rank, record, the plane's whole call and the served time) a fixed-bucket histogram with the buckets holding p50 and p99, the first guard after start kept apart, each surface's count, the guards that released nothing by reason, and the background adoption's counts; with a budget, the warm guards' p50 and p99 against it, which is not the registered measurement. Times and counts only, never per actor, scope or item. Answered in process, under the waiver, and on a server with credentials only to the actors --stats-reader names; anyone else gets one 403 whatever the log holds.",
    request: C.GuardStatsRequest,
    response: C.GuardStatsResponse,
    errors: [400, 403],
    observed: "stats",
    handler: async ({ workspace, body, guardStats, statsAllowed }) => {
      if (statsAllowed?.() !== true || guardStats === undefined) throw new StatsRefusedError();
      // Card GV52's row 10: the principal snapshot's hit rate, the operator's too.
      const snapshot = guardStats.snapshot(
        workspace.adoption?.stats(),
        principalStats(workspace.deps.db),
      );
      return body.budget === undefined
        ? snapshot
        : { ...snapshot, slo: sloReport(snapshot, body.budget) };
    },
  }),
  route<z.infer<typeof C.ViewAsRequest>>({
    id: "guardViewAs",
    acts: "content",
    method: "post",
    path: "/guard/view-as",
    summary:
      "View as (card GV24): for a named actor and purpose, which of the items the viewer may read that actor's guard would be given: the viewer's own read of the question (one read event, its reason ending `; viewing as <actor> (level <level>, member of <scopes>)`, the actor as the viewer described it, which the server does not check), then the named actor's guard over the viewer's returned ids, decided and recorded nowhere. Nothing about an item the viewer may not read, and no count; an item they reach only through a grant is shown to its owner alone. Runs no sweep and no adoption, as the guard runs none. Refused with 403 unverified_actor under --insecure-loopback, where the viewer is self-asserted.",
    request: C.ViewAsRequest,
    response: C.ViewAsResponse,
    errors: [400, 403],
    unverified: "viewAs",
    handler: async ({ workspace, body, now, selfAsserted }) => {
      if (selfAsserted === true) throw new UnverifiedActorError("POST /guard/view-as", "viewAs");
      const r = await workspace.plane.viewAs(body.actor, {
        actor: body.as,
        question: body.question,
        at: now(),
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        ...(body.k === undefined ? {} : { k: body.k }),
      });
      // The event stays in the log: the answer names it by id alone, as the guard's does.
      return {
        viewed: r.viewed,
        purpose: r.purpose,
        rows: r.rows,
        decision_id: r.decision_id,
        policy_id: r.policy_id,
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.WithheldRequest>>({
    id: "guardWithheld",
    acts: "none",
    method: "post",
    path: "/guard/withheld",
    summary:
      "The withheld-recall counts (card GV24): per purpose, the guards made and those that returned nothing, from the guards' read events; per purpose and category, the active items no clearance for that purpose reaches. Counts only, never an item, actor or scope, in steps of five, a count from 1 to the minimum (at least 5) less one answered null, and so is one whose rest of a known total would be from 1 to 4. One act can still move a count across a step. It counts every asker's guards, so it is the operator's, answered as POST /guard/stats is: in process, under the waiver, and on a server with credentials only to the actors --stats-reader names; anyone else gets one 403 whatever the log holds; refused (400) under responses.noninterference.",
    request: C.WithheldRequest,
    response: C.WithheldResponse,
    errors: [400, 403],
    observed: "stats",
    handler: async ({ workspace, body, guardStats, statsAllowed }) => {
      if (statsAllowed?.() !== true) throw new StatsRefusedError();
      // The same reader is told this server's guards exactly by POST /guard/stats.
      const told = guardStats?.snapshot(undefined).guards;
      const counts = withheldCounts({
        ...(told === undefined ? {} : { totals: [told] }),
        guards: guardTallies(workspace.deps.db, workspace.deps.timer),
        policy: workspace.policy,
        items: labelledCounts(workspace.deps.db),
        ...(body.minimum === undefined ? {} : { minimum: body.minimum }),
      });
      return { ...counts, notes: [...WITHHELD_NOTES], policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.ScopesRequest>>({
    id: "listScopes",
    acts: "content",
    method: "post",
    path: "/scopes",
    summary:
      "The scopes the actor can see at the server's clock (card E8.14): its member scopes the read matrix lets its level read, and the scope of every item a read would admit through a live grant; one read event records the decision; with a store, the same sweep and adoption as /read run first.",
    request: C.ScopesRequest,
    response: C.ScopesResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      // As for a read (review finding E8.14-11): a grant the store's own
      // memories carry is adopted before the scopes are listed.
      const sync = await syncStore(workspace, body.actor, at);
      return {
        ...(await workspace.plane.listScopes(body.actor, at)),
        sync,
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.ExplainRequest>>({
    id: "explain",
    acts: "content",
    method: "post",
    path: "/explain/{readId}",
    summary:
      "The explanations a read recorded and the counts its event's reason records as its reader is shown them (no count of the items outside its reach), for the actor who made it only (decision D5); another actor's read answers 404 as an id no read holds (card RD2).",
    request: C.ExplainRequest,
    response: C.ExplainResponse,
    errors: [400, 404],
    handler: async ({ workspace, body, params }) => {
      const readId = params.readId ?? "";
      // Plane.explain refuses an unknown read and another actor's read first, alike (card RD2).
      const explanations = await workspace.plane.explain(body.actor, readId);
      const event = eventById(workspace.deps.db, readId);
      // The counts as the reader is shown them: no out-of-reach number (card RD2).
      // A rolled-up read (card GV18) names the rollup that holds its rows.
      const rolled = event ? rolledUpRead(workspace.deps.db, event) : null;
      return {
        read_id: readId,
        explanations,
        counts: event ? readerCounts(event) : null,
        ...(rolled === null ? {} : { rolled_up: rolled }),
      };
    },
  }),
  route<z.infer<typeof C.ExplainAbsentRequest>>({
    id: "explainAbsent",
    acts: "content",
    method: "post",
    path: "/explain-absent",
    summary:
      "Why not this item (card E2.17): the first stage (match, status, ttl, validity, the rank cut; with guard, card GV7, the guard's own match, fetch-cut, cap-cut and, on the core pipeline, rank-cut at its read limit) that keeps one item out of a read (or a guard) with the same text and validity time over the projection as it stands, before the sweep and adoption /read runs first with a store, from the read's own predicates; or that the read returns it. With a store, an item past its ttl answers ttl where /read, after its sweep, counts it not active, and a record not yet adopted answers as an unknown id. Answered only for an actor who may ask for the item by id (ADR 0047); anyone else gets the refusal an unknown id gets. Runs no sweep or adoption; appends no event.",
    request: C.ExplainAbsentRequest,
    response: C.AbsenceExplanation,
    errors: [400],
    handler: ({ workspace, body, now }) =>
      workspace.plane.explainAbsent(
        body.actor,
        body.item_id,
        {
          at: now(),
          ...(body.text === undefined ? {} : { text: body.text }),
          ...(body.at === undefined ? {} : { valid_at: body.at }),
          // Card GV10's fix pass: the read asked about is the one made for this
          // purpose (core refuses one the policy does not list, 400).
          ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        },
        // Card GV7: the guard with the same question and cap, when asked.
        body.guard === undefined
          ? {}
          : { guard: body.guard.k === undefined ? {} : { k: body.guard.k } },
      ),
  }),
  route<z.infer<typeof C.PromoteRequest>>({
    id: "promote",
    acts: "authority",
    method: "post",
    path: "/promote",
    summary: "Promote an item through the promotion gate (ADR 0026); 200 with the decision.",
    request: C.PromoteRequest,
    response: C.GateResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now }) =>
      workspace.plane.promote(body.actor, body.item_id, body.to, now(), {
        review: body.review === true,
        // Card GV50, item 5: pinned to the version the promoter's plan showed.
        ...(body.reviewed_version === undefined ? {} : { reviewedVersion: body.reviewed_version }),
      }),
  }),
  route<z.infer<typeof C.ApprovalsRequest>>({
    id: "approvals",
    acts: "authority",
    method: "post",
    path: "/approvals",
    summary:
      "The approval queue at the server's clock as the actor may see it (card E8.8 over Plane.approvals, ADR 0053): every request on an item whose scope the read matrix lets the actor read as a member, in the order they opened, with its route, expiry and state, and whether the actor may decide it now. With batch, source, facet or kind (card TW24), only the pending requests on the actor's own items of that ingest batch, reader, profile facet or provenance kind, never a question asked of the actor. Decides nothing; appends no event.",
    request: C.ApprovalsRequest,
    response: C.ApprovalsResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const { actor, item_id, ...filter } = body;
      const at = now();
      if (item_id !== undefined && Object.keys(filter).length > 0)
        throw new InvalidCallError("approvals: item_id is given alone, without a batch filter");
      return {
        requests:
          Object.keys(filter).length === 0
            ? await workspace.plane.approvals(
                actor,
                at,
                item_id === undefined ? undefined : [item_id],
              )
            : await batchQueue(workspace.deps, actor, at, filter),
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.ApprovalsBatchRequest>>({
    id: "approvalsBatch",
    // A governance act (ADR 0060, decision 4): each acceptance or refusal is
    // an approval, made as the authority actor and attested so.
    acts: "authority",
    method: "post",
    path: "/approvals/batch",
    summary:
      "Review an ingest batch (card TW24, ADR 0053): without act, the plan alone, which appends no event: the actor's own pending requests of the batch, source, facet or kind, each with its content, the guard's and screen's holds first, which the owner's acceptance would admit and which it would not with each rule, the counts by kind and hold, what becomes grantable, and a digest. With act and planned (at most 500; a larger plan is sent in parts), the act: one Plane.promote as a reviewer (accept) or one Plane.refuse with the reason (reject) per planned request, in order, each pinned to the version the plan showed (engram/approval/stale when the item moved on, engram/approval/closed when the request closed after the plan), each its own event; a refusal does not stop the rest, and nothing opened after the plan is decided. Under delegated authority the act ends with one notice event to the person (engram/approval/batch-delegated).",
    request: C.ApprovalsBatchRequest,
    response: C.ApprovalsBatchResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated }) => {
      const at = now();
      const { actor, act, planned, reason, ...filter } = body;
      if ((act === undefined) !== (planned === undefined))
        throw new InvalidCallError(
          "approvals/batch: act and planned are given together, or neither",
        );
      if (reason !== undefined && act !== "reject")
        throw new InvalidCallError("approvals/batch: a reason is given with act reject only");
      const plan = planBatch(workspace.deps, actor, filter, at);
      // The act is given this plan, made in the same turn, rather than making it again (card GV59d2).
      const how = { delegated: delegated === true, plan };
      const done =
        act === undefined || planned === undefined
          ? null
          : act === "accept"
            ? await acceptBatch(
                workspace.plane,
                workspace.deps,
                actor,
                { ...filter, planned },
                at,
                how,
              )
            : await rejectBatch(
                workspace.plane,
                workspace.deps,
                actor,
                { ...filter, planned, reason: reason ?? "" },
                at,
                how,
              );
      return { plan, done, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.ApproveRequest>>({
    id: "approve",
    acts: "authority",
    method: "post",
    path: "/approvals/approve",
    summary:
      "Approve a request (card E8.8): the promotion of the item into the request's target as a reviewer, pinned to the version reviewed when given (Plane.promote with review); 200 with the decision. The promotion gate and the policy's route decide.",
    request: C.ApproveRequest,
    response: C.GateResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now }) =>
      workspace.plane.promote(body.actor, body.item_id, body.to, now(), {
        review: true,
        ...(body.reviewed_version === undefined ? {} : { reviewedVersion: body.reviewed_version }),
      }),
  }),
  route<z.infer<typeof C.RefuseRequest>>({
    id: "refuse",
    acts: "authority",
    method: "post",
    path: "/approvals/refuse",
    summary:
      "Refuse a request with a reason (card E8.8 over Plane.refuse): a held candidate refused in its own scope is retired under engram/approval/refused, a widening is one deny; 200 with the decision, one event either way. A twin's answer held for the actor's review (card TW18) is declined by its owner alone, as user or by an agent under delegated authority (then with a notice, card TW62's notice list): its asker is given the one refusal, never the reason. An empty reason is 400 with no event.",
    request: C.RefuseRequest,
    response: C.GateResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.refuse(body.actor, body.item_id, body.reason, now(), {
        ...(body.to === undefined ? {} : { target: body.to }),
        ...(body.reviewed_version === undefined ? {} : { reviewedVersion: body.reviewed_version }),
        // Card TW16, as card TW62 opens it: an agent declines a question for its person on a plan.
        ...delegationOf({ delegated, inProcess, viaKey }, body),
      }),
  }),
  route<z.infer<typeof C.AnswerAskRequest>>({
    id: "answerAsk",
    // A governance act of the person (card TW16): a key's call is bound as
    // one; since card TW62 an agent under delegated authority answers for its
    // person on a plan, its events named as the agent's act.
    acts: "authority",
    method: "post",
    path: "/approvals/answer",
    summary:
      "Answer a question asked of the actor (card TW16, ADR 0053 as amended): with a note of the actor's own, written to their person scope through the write gate and granted to the asker until expires, or with a time-boxed grant of an item the actor holds (as /grants); then the question closes as answered (engram/ask/answered), one retire. Only its owner, acting as user, answers: the person, or an agent under their delegated authority naming its plan (card TW62); anyone else is refused as for an unknown id (engram/ask/unknown). A decline is /approvals/refuse. 200 with what happened; a malformed answer is 400 with no event.",
    request: C.AnswerAskRequest,
    response: C.AnswerAskResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.answerAsk(
        body.actor,
        body.ask_id,
        // Core checks the answer's form (a note or an item, one of the two): 400 otherwise.
        {
          ...(body.note === undefined ? {} : { note: body.note }),
          ...(body.item_id === undefined ? {} : { item_id: body.item_id }),
          ...(body.class === undefined ? {} : { class: body.class }),
          ...(body.expires === undefined ? {} : { expires: body.expires }),
        } as AskAnswer,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.ProceduresRequest>>({
    id: "procedures",
    acts: "authority",
    method: "post",
    path: "/procedures",
    summary:
      "The procedure queue at the server's clock as the actor may see it (card E9.6, core's procedureQueue): for a user-sourced actor, every procedural item in a scope the read matrix lets it read as a member (any other actor gets none), in the order it was first written, with its admission and drift events (each with the counts and replay sha256 its reason records), its induction, the safety scan's verdict, the drift settings and its latest approval request. Decides nothing; appends no event.",
    request: C.ProceduresRequest,
    response: C.ProceduresResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const { replay_k, replay_n } = workspace.policy.promotion.procedural;
      return {
        procedures: await procedureQueue(workspace.deps, body.actor, now()),
        rule: { replay_k, replay_n, threshold: REPLAY_THRESHOLD },
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.CheckProcedureRequest>>({
    id: "checkProcedure",
    acts: "authority",
    method: "post",
    path: "/procedures/check",
    summary:
      "What a presented replay says of one procedural item now (card E9.6, core's checkProcedure): the validation record the plane counts from its outcomes, each held-out task's means, the visible events that judged the same replay, and the promotion gate's decision for the actor, with nothing stored and no event. A malformed replay is 400; an item the actor cannot access answers as an unknown id.",
    request: C.CheckProcedureRequest,
    response: C.ProcedureCheck,
    errors: [400],
    handler: async ({ workspace, body, now }) =>
      checkProcedure(workspace.deps, body.actor, body.item_id, body.replay, now(), {
        ...(body.review === undefined ? {} : { review: body.review }),
        ...(body.release === undefined ? {} : { release: body.release }),
      }),
  }),
  route<z.infer<typeof C.AdmitProcedureRequest>>({
    id: "admitProcedure",
    acts: "authority",
    method: "post",
    path: "/procedures/admit",
    summary:
      "Admit a procedural candidate (card E9.6, core's admitProcedure): Plane.promote into its own scope with the presented replay (any other scope, for an item the actor can reach, is 400), as a reviewer when `review` is set, pinned to the version reviewed when given; 200 with the decision. The promotion gate decides (ADR 0046): it checks the replay's form, binding and split and counts k of n itself, but cannot verify its rewards. Refused with 403 unverified_actor under --insecure-loopback, where the actor is self-asserted (ADR 0046, decision 7).",
    request: C.AdmitProcedureRequest,
    response: C.GateResponse,
    errors: [400, 403, 503],
    unverified: "replay",
    handler: ({ workspace, body, now, selfAsserted }) => {
      if (selfAsserted === true) throw new UnverifiedActorError("POST /procedures/admit", "replay");
      // Core admits in place only: another scope is 400 (E9.6-1).
      return admitProcedure(
        workspace.deps,
        workspace.plane,
        body.actor,
        body.item_id,
        body.to,
        now(),
        {
          replay: body.replay,
          review: body.review === true,
          ...(body.reviewed_version === undefined
            ? {}
            : { reviewedVersion: body.reviewed_version }),
          ...(body.release === undefined ? {} : { release: body.release }),
        },
      );
    },
  }),
  route<z.infer<typeof C.GrantRequest>>({
    id: "changeGrants",
    acts: "authority",
    method: "post",
    path: "/grants",
    summary:
      "Add or remove grants on one item as its owner (card E9.4, ADR 0034); 200 with the decision's update event.",
    request: C.GrantRequest,
    response: C.GrantResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now }) =>
      workspace.plane.changeGrants(
        body.actor,
        body.item_id,
        { add: body.add, remove: body.remove },
        now(),
        // Card GV50, item 5: pinned to the version the owner's plan showed.
        body.version === undefined ? undefined : { version: body.version },
      ),
  }),
  route<z.infer<typeof C.ConsentListRequest>>({
    id: "consent",
    // A list that appends nothing, on the side of the person acts its tool
    // also makes (card TW62: the seen mark), so one tool answers both.
    acts: "authority",
    method: "post",
    path: "/consent",
    summary:
      "What is not being recorded in a person scope now (card TW40): the consent opt-outs its person declared and the policy's own, each with whether its window holds. Answered only to a member who may read the scope. Appends no event.",
    request: C.ConsentListRequest,
    response: C.ConsentListResponse,
    errors: [400],
    handler: ({ workspace, body, now }) =>
      workspace.plane.consent(body.actor, body.scope ?? body.actor.id, now()),
  }),
  route<z.infer<typeof C.ConsentDeclareRequest>>({
    id: "declareConsent",
    // A governance act (ADR 0060, decision 4; ADR 0052's amendment): an
    // opt-out only narrows what is recorded, so an agent under delegated
    // authority may declare one for its person, as user, attested as delegated.
    acts: "authority",
    method: "post",
    path: "/consent/declare",
    summary:
      "Declare a consent opt-out for the actor's own person scope (card TW40, ADR 0052's amendment): a topic, a source, a window (Incognito) or carve-outs. Only the person acting as user declares, or an agent under their delegated authority (beyond 30 days on a plan, card TW62); from then on a covered write is denied under engram/write/consent. 200 with the decision's gate event.",
    request: C.ConsentDeclareRequest,
    response: C.ConsentChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.declareConsent(body.actor, body.opt_out, now(), {
        ...(body.for_seconds === undefined ? {} : { forSeconds: body.for_seconds }),
        ...delegationOf({ delegated, inProcess, viaKey }, body),
        delegated: delegated === true,
      }),
  }),
  route<z.infer<typeof C.ConsentWithdrawRequest>>({
    id: "withdrawConsent",
    // A person act (card TW62, ADR 0071): the person withdraws, or an agent
    // under their delegated authority does on a plan, as user, attested as
    // delegated and recorded as the agent's act, a notice until seen.
    acts: "authority",
    method: "post",
    path: "/consent/withdraw",
    summary:
      "Withdraw a consent opt-out the actor declared (card TW40): the person acting as user, or an agent under their delegated authority naming its plan (card TW62). An id naming no opt-out of the actor's own is refused alike, naming no scope. 200 with the decision's gate event.",
    request: C.ConsentWithdrawRequest,
    response: C.ConsentChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.withdrawConsent(
        body.actor,
        body.id,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.ConsentSeenRequest>>({
    id: "seeConsent",
    // A person act (card TW62): the person, or an agent for them on a plan.
    acts: "authority",
    method: "post",
    path: "/consent/seen",
    summary:
      "Mark a declaration of the actor's own scope seen (card TW40's review, F6): an agent's declaration of every write is a notice until the person, acting as user, or an agent under their delegated authority naming its plan (card TW62), marks it seen. 200 with the decision's gate event.",
    request: C.ConsentSeenRequest,
    response: C.ConsentChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.seeConsent(
        body.actor,
        body.id,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.WithholdRequest>>({
    id: "withhold",
    // A governance act (ADR 0060, decision 4; ADR 0069): a withhold only
    // narrows who reads, so an agent under delegated authority may set one
    // for its person, as user, attested as delegated, with an end within 30 days.
    acts: "authority",
    method: "post",
    path: "/withhold",
    summary:
      "Keep an item or a facet of the actor's own person scope from every reader but the actor (card TW11): until a date, for a length, or until released; WeClone's level (public holds nothing back; normal, private the default, sensitive). A reader is then answered as for an item out of its reach. 200 with the decision's gate event, which names no item and no scope.",
    request: C.WithholdRequest,
    response: C.WithholdChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.withhold(
        body.actor,
        {
          ...(body.item_id === undefined ? {} : { item_id: body.item_id }),
          ...(body.facet === undefined ? {} : { facet: body.facet }),
          ...(body.level === undefined ? {} : { level: body.level }),
          ...(body.until === undefined ? {} : { until: body.until }),
        },
        now(),
        {
          ...(body.for_seconds === undefined ? {} : { forSeconds: body.for_seconds }),
          ...delegationOf({ delegated, inProcess, viaKey }, body),
          delegated: delegated === true,
        },
      ),
  }),
  route<z.infer<typeof C.WithholdReleaseRequest>>({
    id: "releaseWithhold",
    // A person act (card TW62, ADR 0071): the person releases, or an agent
    // under their delegated authority does on a plan, as user, attested as
    // delegated and recorded as the agent's act, a notice until seen.
    acts: "authority",
    method: "post",
    path: "/withhold/release",
    summary:
      "Release a withhold or a pause the actor set (card TW11): the person acting as user, or an agent under their delegated authority naming its plan (card TW62). An id naming no row of the actor's own is refused alike, naming no scope. 200 with the decision's gate event.",
    request: C.WithholdReleaseRequest,
    response: C.WithholdChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.release(
        body.actor,
        body.id,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.PauseRequest>>({
    id: "pause",
    // A governance act, as /withhold: a pause only narrows who reads.
    acts: "authority",
    method: "post",
    path: "/pause",
    summary:
      "Pause the actor's twin (card TW11): every item of its person scope kept from every reader but the actor until it resumes, or until a date or a length; an agent pauses for its person only with an end within 30 days. A reader is answered as with no grant. 200 with the decision's gate event.",
    request: C.PauseRequest,
    response: C.WithholdChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.pause(body.actor, now(), {
        ...(body.until === undefined ? {} : { until: body.until }),
        ...(body.for_seconds === undefined ? {} : { forSeconds: body.for_seconds }),
        ...delegationOf({ delegated, inProcess, viaKey }, body),
        delegated: delegated === true,
      }),
  }),
  route<z.infer<typeof C.ResumeRequest>>({
    id: "resume",
    // A person act, as a release (card TW62).
    acts: "authority",
    method: "post",
    path: "/resume",
    summary:
      "Resume the actor's paused twin (card TW11): the person acting as user, or an agent under their delegated authority naming its plan (card TW62). 200 with the decision's gate event.",
    request: C.ResumeRequest,
    response: C.WithholdChangeResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.resume(
        body.actor,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.WithholdListRequest>>({
    id: "withholds",
    // A list that appends nothing, on the side of the release and resume its
    // tool also makes (card TW62), so one tool answers both.
    acts: "authority",
    method: "post",
    path: "/withholds",
    summary:
      "What the actor holds back in its own person scope now (card TW11): every withhold and pause, each with whether it is in force and whose act it was, and whether its twin is paused. Answered only from the actor's own person context. Appends no event.",
    request: C.WithholdListRequest,
    response: C.WithholdListResponse,
    errors: [400],
    handler: ({ workspace, body, now }) => workspace.plane.withholds(body.actor, now()),
  }),
  route<z.infer<typeof C.WhoCanReadItemRequest>>({
    id: "whoCanReadItem",
    acts: "content",
    method: "post",
    path: "/who-can-read/item",
    summary:
      "Who can read one item now (card E2.13): a symbolic set of readers, each with the rule or grant that admits it. Answered only for an actor who may read the item or its scope; grant holders named to its owner only; anyone else gets the refusal an unknown id gets. Appends no event.",
    request: C.WhoCanReadItemRequest,
    response: C.WhoCanReadAnswer,
    errors: [400],
    handler: ({ workspace, body, now }) =>
      workspace.plane.whoCanReadItem(body.actor, body.item_id, now()),
  }),
  route<z.infer<typeof C.WhoCanReadScopeRequest>>({
    id: "whoCanRead",
    acts: "content",
    method: "post",
    path: "/who-can-read/scope",
    summary:
      "Who can read a scope's items by the read matrix (card E2.13), each entry with its rule. Answered only for an actor who may read the scope as a member. Appends no event.",
    request: C.WhoCanReadScopeRequest,
    response: C.WhoCanReadAnswer,
    errors: [400],
    handler: ({ workspace, body, now }) =>
      workspace.plane.whoCanRead(body.actor, body.scope, now()),
  }),
  route<z.infer<typeof C.RetainRequest>>({
    id: "retain",
    acts: "authority",
    method: "post",
    path: "/retain",
    summary: "Sweep one scope's retention as a member of it (ADR 0025).",
    request: C.RetainRequest,
    response: C.RetentionReport,
    errors: [400],
    handler: ({ workspace, body, now }) => workspace.plane.retain(body.actor, body.scope, now()),
  }),
  route<z.infer<typeof C.EventsRequest>>({
    id: "events",
    acts: "content",
    method: "post",
    path: "/events",
    summary:
      "The events the actor may see: those naming a member scope the read matrix lets its level read, those it made that name no scope (except a recorded membership change, card GV32b, which is shown to the actor it changed and not to its recorder), and a write moving an item out of such a scope, shown as a move out without its target, item or reason when the actor may not read where it went (card E8.10); each item shown only if the read filter would return it (visibleEvents).",
    request: C.EventsRequest,
    response: C.EventsResponse,
    errors: [400],
    // Card GV59d4 (core's timeline): read by the timeline's tables, never from
    // the whole log, but where they do not reach its end and may not be filled.
    handler: async ({ workspace, body, now }) => {
      const { actor, filter, item_id, ...query } = body;
      const { after, after_id, ...paged } = defined(query);
      // One item's events alone are read by its index, whatever the tables hold (card GV59d2).
      if (item_id !== undefined && filter === undefined && Object.keys(paged).length === 0) {
        const own = itemEvents(workspace.deps, actor, item_id, now());
        return {
          events: afterCursor(
            own.filter((e) => e.seq > (after ?? -1)),
            after_id,
            (e) => e.id,
          ),
        };
      }
      const named = { ...defined(filter ?? {}), ...defined({ item_id }) };
      const page = timeline(workspace.deps, actor, now(), {
        ...defined(query),
        ...(Object.keys(named).length === 0 ? {} : { filter: named }),
      });
      return {
        events: page.entries.map((e) => e.shown),
        ...(body.limit === undefined ? {} : { more: page.more }),
        ...(page.counts === undefined
          ? {}
          : { counts: page.counts as z.infer<typeof C.EventsCounts> }),
        ...(page.preparing === true && (body.limit !== undefined || body.counts === true)
          ? { preparing: true as const }
          : {}),
      };
    },
  }),
  route<z.infer<typeof C.EventAttestationsRequest>>({
    id: "eventAttestations",
    acts: "content",
    method: "post",
    path: "/events/attestations",
    summary:
      "Whose act each event was (card TW4, ADR 0066): for each event /events shows the actor, by seq, how its actor was verified (event_attestations): the method and surface, the source where the event states it, the issuer and subject of the actor's own credential only (never to a self-asserted actor), a token's act claim naming the acting agent (card TW34; never to a self-asserted actor), `unattested` for an event no served surface recorded and `withheld` for an adoption made on another's read. Nothing for an event the actor may not see. Appends no event.",
    request: C.EventAttestationsRequest,
    response: C.EventAttestationsResponse,
    errors: [400],
    handler: async ({ workspace, body, now, selfAsserted, credentialDelegate }) => {
      const listed = eventAttestations(workspace.deps, body.actor, now(), {
        ...(body.after === undefined ? {} : { after: body.after }),
        ...(body.seqs === undefined ? {} : { seqs: body.seqs }),
        // Card GV31's fix pass: a page by an event id, and a filter by ids, neither naming a seq.
        ...(body.after_id === undefined ? {} : { after_id: body.after_id }),
        ...(body.event_ids === undefined ? {} : { event_ids: body.event_ids }),
        // No credential identifier to a self-asserted actor, nor to an agent's
        // key marked for delegation (review of card TW4, finding 3).
        credentials: selfAsserted !== true && credentialDelegate !== true,
        // A token's act claim to anyone not self-asserted (card TW34, as the
        // fix pass of PR #298 gated it apart), so an MCP session sees it too.
        acts: selfAsserted !== true,
      });
      return { attestations: listed };
    },
  }),
  route<z.infer<typeof C.DiffRequest>>({
    id: "scopeDiff",
    acts: "content",
    method: "post",
    path: "/diff",
    summary:
      "The diff of one scope between two points of the log, each an event seq or a time (card E8.10, core's scopeDiff): the items the actor could read at one point and not the other, and how those it could read at both changed, each version shown only as the timeline would show it now. Omitted, `from` is a day before the server's clock and `to` is the clock. Answered only for an actor who may read the scope as a member; anyone else gets one refusal whatever the scope holds. A point after the clock or past the last event is 400. Appends no event.",
    request: C.DiffRequest,
    response: C.ScopeDiff,
    errors: [400],
    handler: async ({ workspace, body, now }) =>
      scopeDiff(
        workspace.deps.db,
        workspace.policy,
        body.actor,
        {
          scope: body.scope,
          ...(body.from === undefined ? {} : { from: body.from }),
          ...(body.to === undefined ? {} : { to: body.to }),
        },
        now(),
      ),
  }),
  route<z.infer<typeof C.ExportRequest>>({
    id: "export",
    acts: "content",
    method: "post",
    path: "/export",
    summary:
      "The actor's memory bundle (card E9.8, docs/bundle.md): the items core's bundleRows picks, each with its visible events and its portability class (card TW31); `portable` keeps the provided and observed rows only. One read event by the actor records the export (Plane.export), counting the rows per class and what a portable export left out.",
    request: C.ExportRequest,
    response: C.ExportResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      // Plane.export picks and classes the rows (core's bundleRows) and records the export.
      const exported = await workspace.plane.export(body.actor, at, {
        portable: body.portable === true,
      });
      const bundle = bundleOf(exported, at, body.actor.id, policyLabel(workspace));
      return body.explain === true ? { ...bundle, left_out: exported.left_out } : bundle;
    },
  }),
  // Card E8.20: the subject access export, the offboarding and the audit
  // statement, which the CLI ran on the machine holding the log only. Each
  // calls core (subjectRefusal and subjectAccessOf, offboard through the
  // server's eraseWorkspace, auditStatement); a receipt or a report is
  // signed by the caller, who holds the operator's key.
  route<z.infer<typeof C.ExportSubjectRequest>>({
    id: "exportSubject",
    acts: "content",
    method: "post",
    path: "/export/subject",
    summary:
      "A subject access export (card E9.16): the subject's own bundle and the report of what was derived from it; only the subject, at the person level, takes it (core's subjectRefusal, else 400). One read event records the export.",
    request: C.ExportSubjectRequest,
    response: C.ExportSubjectResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const refusal = subjectRefusal(body.actor, body.subject);
      if (refusal !== undefined) throw new InvalidCallError(refusal);
      const at = now();
      // A subject access export keeps every class (card TW31).
      const exported = await workspace.plane.export(body.actor, at);
      const report = subjectAccessOf(
        workspace.deps.db,
        workspace.policy,
        body.actor,
        exported.rows,
        at,
      );
      return {
        bundle: bundleOf(exported, at, body.actor.id, policyLabel(workspace)),
        // Card GV31: under the option the note on what is counted is reworded.
        report:
          workspace.responses?.noninterference === true
            ? { ...report, notes: subjectNotesUnderOption(report.notes) }
            : report,
      };
    },
  }),
  route<z.infer<typeof C.EraseRequest>>({
    id: "erase",
    acts: "authority",
    method: "post",
    path: "/erase",
    summary:
      "Offboard a person (card E9.7, ADR 0010): hand each role over and erase the person scope; the plane decides, and a deny erases nothing. With `receipt` the chain must verify first, and the answer carries the receipt's unsigned statement for the caller to sign (card E9.14). Under delegated authority it names its plan (POST /acts/plan, act offboard), refused without one or with a stale one (card GV50); refused with 403 unverified_actor under --insecure-loopback, where the actor is self-asserted.",
    request: C.EraseRequest,
    response: C.EraseResponse,
    errors: [400, 403, 503],
    // Card GV50, item 4: an erasure is taken only from a verified actor, and
    // under delegation only on its plan, as every other person act.
    unverified: "erase",
    handler: async ({ workspace, body, now, selfAsserted, delegated, inProcess, viaKey }) => {
      if (selfAsserted === true) throw new UnverifiedActorError("POST /erase", "erase");
      const erasure = await eraseWorkspace(workspace, body.actor, {
        person: body.person,
        roles: body.handover ?? [],
        receipt: body.receipt === true,
        reclaim: body.reclaim === true,
        now,
        verify: signatureCheck,
        delegation: delegationOf({ delegated, inProcess, viaKey }, body),
      });
      return {
        report: shownReport(erasure.report, erasure.outside_log),
        statement: erasure.statement,
        ...(erasure.outside_log === undefined ? {} : { outside_log: erasure.outside_log }),
        ...(erasure.reclaimed === undefined ? {} : { reclaimed: erasure.reclaimed }),
        ...(erasure.reclaimError === undefined ? {} : { reclaim_error: erasure.reclaimError }),
        ...(erasure.receiptError === undefined ? {} : { receipt_error: erasure.receiptError }),
      };
    },
  }),
  route<z.infer<typeof C.AuditExportRequest>>({
    id: "auditExport",
    acts: "content",
    method: "post",
    path: "/audit/export",
    summary:
      "The audit statement of a window of the log (card E9.15), counted for the caller as viewer, unsigned: the caller signs it with the operator's key. 400 when the log does not verify (under `pin` when given). With within_ms the verification is taken in steps, each answered with its progress until the last answers the statement (card GV59d4).",
    request: C.AuditExportRequest,
    response: C.AuditExportResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const { db } = workspace.deps;
      const pin = body.pin === undefined ? {} : { pin: body.pin };
      const { id, level, memberships } = body.actor;
      // Under the option how many steps a log takes would tell its size, so it is verified at once.
      const stepped =
        body.within_ms === undefined || workspace.responses?.noninterference === true
          ? undefined
          : stepAudit(db, body.pin, body.within_ms, body.check);
      if (stepped !== undefined && "progress" in stepped) return stepped;
      let statement: ReturnType<typeof auditStatement>;
      try {
        statement = auditStatement(db, {
          from: body.from,
          to: body.to,
          at: now(),
          policy: workspace.policy,
          verify: signatureCheck,
          ...pin,
          viewer: { id, level, memberships },
          ...(stepped === undefined ? {} : { steps: stepped.steps }),
        });
      } catch (e) {
        // Core refuses a log that does not verify and names the break, so the
        // log is verified once (card GV59d4), and the caller gets a 400 that
        // names the broken link, not a 500.
        if (!(e instanceof AuditChainError)) throw e;
        // Told by its code (card GV24): a client never reads the words for it.
        throw new BrokenChainError(
          // Card GV31's fourth review: under the option the break's detail
          // (a chain position, a seq) is not given, only that it broke.
          workspace.responses?.noninterference === true
            ? "the log does not verify, so no statement is given; the operator runs engram log verify on the machine"
            : `the log does not verify (${e.check}: ${e.detail}); no statement is given`,
        );
      }
      // Card GV31: under the option the notes naming the head are left out.
      if (workspace.responses?.noninterference !== true) return { statement };
      const notes = auditNotesUnderOption(statement.predicate.notes);
      return { statement: { ...statement, predicate: { ...statement.predicate, notes } } };
    },
  }),
  route({
    id: "policy",
    acts: "none",
    method: "get",
    path: "/policy",
    summary: "The policy the workspace decides with.",
    response: C.PolicyResponse,
    errors: [],
    handler: async ({ workspace }) => ({ policy: workspace.policy, label: policyLabel(workspace) }),
  }),
  // Card E2.20: policy as code, at the decision level. Neither reads the log
  // or the store: the cases run on the write gate and the read filter alone,
  // and the diff compares two policy documents.
  route<z.infer<typeof C.PolicyTestRequest>>({
    id: "policyTest",
    acts: "none",
    method: "post",
    path: "/policy/test",
    summary:
      "Run a suite of policy cases (actor, item, time, expected decision and rule) against the workspace's policy or a candidate, each failure explained; no log or store is read (card E2.20).",
    request: C.PolicyTestRequest,
    response: C.CaseReport,
    errors: [400],
    handler: async ({ workspace, body }) =>
      runCaseSuite(body.policy ?? workspace.policy, body.suite),
  }),
  route<z.infer<typeof C.PolicyDiffRequest>>({
    id: "policyDiff",
    acts: "none",
    method: "post",
    path: "/policy/diff",
    summary:
      "The structural diff of a candidate policy against the workspace's, and where it widens a ceiling (the workspace's policy unless one is given); within is false on any widening (card E2.20).",
    request: C.PolicyDiffRequest,
    response: C.PolicyDiff,
    errors: [400],
    handler: async ({ workspace, body }) =>
      policyDiff(workspace.policy, body.candidate, body.ceiling ?? workspace.policy),
  }),
  // Card GV32b: who governs is governed. The changes the log recorded, read
  // from its events (core's policyHistory); appends nothing.
  route<z.infer<typeof C.PolicyHistoryRequest>>({
    id: "policyHistory",
    acts: "content",
    method: "post",
    path: "/policy/history",
    summary: `The policy and membership changes the log recorded (card GV32b): each engram/policy/change event (the log opened under a policy other than the one it last recorded: old and new sha256, the policy's id and version) and engram/membership/change event (an actor's configured memberships, level or source changed at a reread of the key or subjects file: what was added and removed), with the actor who started the process that recorded it. Every change, and the policy the log last recorded, to an auditor (a member of the audit scope the server names, --audit-scope, default ${DEFAULT_AUDIT_SCOPE}); each actor's own membership changes to that actor; nothing else. Notes: ${REREAD_NOTE}. Appends no event.`,
    request: C.PolicyHistoryRequest,
    response: C.PolicyHistoryResponse,
    errors: [400],
    handler: async ({ workspace, body }) => {
      const shown = policyHistory(workspace.deps.db, body.actor, {
        auditScope: workspace.governance?.auditScope ?? DEFAULT_AUDIT_SCOPE,
      });
      return { ...shown, notes: historyNotes(workspace, shown) };
    },
  }),
  route<z.infer<typeof C.LintRequest>>({
    id: "lint",
    acts: "content",
    method: "post",
    path: "/lint",
    summary:
      "Run the policy's enabled deterministic lints over one scope as a member of it; each finding is a lint event (card L1), after one run record under engram/lint/run naming the scope and the lints that ran (card E8.7).",
    request: C.LintRequest,
    response: C.LintResponse,
    errors: [400],
    // Every product surface lints through this route, so it records the run
    // (card E8.7): the findings projection closes what a clean run no longer finds.
    handler: ({ workspace, body, now }) =>
      workspace.plane.lint(body.actor, now(), body.scope, { recordRun: true }),
  }),
  // Card E8.7: the findings view. Core projects the open findings from the
  // log (plane/findings.ts) and builds each resolve action's next version;
  // the gate decides the write.
  route<z.infer<typeof C.FindingsRequest>>({
    id: "findings",
    acts: "content",
    method: "post",
    path: "/findings",
    summary:
      "The open lint findings the actor may see at the server's clock (card E8.7, a projection over the log): each lint event it may see that no later allowed change to its item, and no later finding of the same lint on it, has closed, with its item when the read filter returns it. Decides nothing; appends no event.",
    request: C.FindingsRequest,
    response: C.FindingsResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      findings: listFindings(workspace.deps, body.actor, now()),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.ResolveFindingRequest>>({
    id: "resolveFinding",
    acts: "authority",
    method: "post",
    path: "/findings/resolve",
    summary:
      "Resolve an open finding (card E8.7): retire its item, move it to another scope, or set its provenance ref, each the item's next version written through the write gate; 200 with the decision's event. An id that names no open finding the actor may see answers 404, alike for every such id.",
    request: C.ResolveFindingRequest,
    response: C.ResolveFindingResponse,
    errors: [400, 404, 503],
    handler: ({ workspace, body, now }) =>
      resolveFinding(workspace.deps, body.actor, body.finding_id, body.action, now()),
  }),
  // Card E9.3: the Knowledge screens. Core projects a source's lineage and the
  // open conflicts from the log as the actor may see them
  // (plane/knowledge.ts); a supersede resolution is the earlier side's close,
  // which the gate decides.
  route<z.infer<typeof C.SourcesRequest>>({
    id: "sources",
    acts: "content",
    method: "post",
    path: "/knowledge/sources",
    summary:
      "The sources the actor is shown items of at the server's clock (card E9.3): each provenance ref the items the read filter returns to it cite, with their kinds, hashes and count. Decides nothing; appends no event.",
    request: C.SourcesRequest,
    response: C.SourcesResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      sources: listSources(workspace.deps, body.actor, now()),
    }),
  }),
  route<z.infer<typeof C.LineageRequest>>({
    id: "lineage",
    acts: "content",
    method: "post",
    path: "/knowledge/lineage",
    summary:
      "A source's lineage at the server's clock (card E9.3): the items whose provenance cites the ref that the read filter returns to the actor, their versions on events it may see, their supersession links, and its own reads of each, never another actor's. Decides nothing; appends no event.",
    request: C.LineageRequest,
    response: C.LineageResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) =>
      sourceLineage(workspace.deps, body.actor, body.ref, now()),
  }),
  route<z.infer<typeof C.ConflictsRequest>>({
    id: "conflicts",
    acts: "content",
    method: "post",
    path: "/knowledge/conflicts",
    summary:
      "The open contradiction findings between two items the actor may see (card E9.3, over card E8.7's projection), each side as the read filter shows it, with card L6's proposal for the flagged item over the other. Decides nothing; appends no event.",
    request: C.ConflictsRequest,
    response: C.ConflictsResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      conflicts: listConflicts(workspace.deps, body.actor, now()),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.ResolveConflictRequest>>({
    id: "resolveConflict",
    acts: "authority",
    method: "post",
    path: "/knowledge/conflicts/resolve",
    summary:
      "Resolve an open conflict by superseding its earlier side (card E9.3): the earlier item's close, its valid_to set to the flagged item's valid_from (card L6), written through the write gate; 200 with the decision's event. An id that names no open finding the actor may see answers 404, alike for every such id.",
    request: C.ResolveConflictRequest,
    response: C.ResolveConflictResponse,
    errors: [400, 404, 503],
    handler: ({ workspace, body, now }) =>
      resolveConflict(workspace.deps, body.actor, body.finding_id, body.resolution, now()),
  }),
  route<z.infer<typeof C.SimulateRequest>>({
    id: "simulate",
    acts: "none",
    method: "post",
    path: "/simulate",
    summary:
      "Replay a recorded workload under the workspace's policy and a candidate, on scratch logs and stores; zero model calls.",
    request: C.SimulateRequest,
    response: C.SimReport,
    errors: [400],
    handler: ({ workspace, body }) =>
      workspace.plane.simulate(body.workload, body.policy ?? workspace.policy),
  }),
  route<z.infer<typeof C.DistillRequest>>({
    id: "distill",
    acts: "none",
    method: "post",
    path: "/distill",
    summary:
      "Candidate procedures from sessions; 501 until a card implements Plane.distill (docs/tasks/backlog.md).",
    request: C.DistillRequest,
    response: C.OpenReport,
    errors: [400, 501],
    handler: ({ workspace, body }) =>
      workspace.plane.distill(
        body.sessions as unknown as Parameters<typeof workspace.plane.distill>[0],
        body.method,
      ),
  }),
  route<z.infer<typeof C.SupersedeRequest>>({
    id: "supersede",
    acts: "content",
    method: "post",
    path: "/supersede",
    summary:
      "The supersession plan for a new version (card L6): the head of its chain and, for each ancestor the actor may read, a proposed close or a review flag; each accepted close is then one ordinary write through the gate.",
    request: C.SupersedeRequest,
    response: C.SupersedeResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const { db } = workspace.deps;
      // The store's sweep and adoption run first, as before a read (L6-7).
      await syncStore(workspace, body.actor, at);
      // Core plans and refuses an id with no proposed close; the gate decides each write.
      const plan = planSupersession(
        db,
        workspace.policy,
        body.actor,
        body.item_id,
        accessTime(db, at),
      );
      const closes = acceptedClosures(db, plan, body.accept ?? []);
      // Core writes each close and answers with the actor's view of it (card RD1).
      const written = await writeClosures(
        { plane: workspace.plane, db, policy: workspace.policy },
        body.actor,
        closes,
        at,
      );
      return { ...plan, ...written };
    },
  }),
  route<z.infer<typeof C.TwinProfileRequest>>({
    id: "twinProfile",
    acts: "content",
    method: "post",
    path: "/twin/profile",
    summary:
      "A person's twin profile as the actor may see it (card TW6, ADR 0063 decision 11): one read through the plane as the actor, its items of the person's scope arranged by facet, confirmed apart from guessed, each with its id, kind, validity and the rule that admitted it, the rest by class, within a budget in characters; a colleague gets only what was granted to it, and what was left out is told to the owner alone. With a store folder named, the route first runs the store's sweep and adoption, as /read does, which may append their own events; the plan itself appends none.",
    request: C.TwinProfileRequest,
    response: C.TwinProfileResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const sync = await syncStore(workspace, body.actor, at);
      const read = await readTwinProfile(workspace.plane, body.actor, body.person, {
        at,
        ...(body.at === undefined ? {} : { valid_at: body.at }),
        ...(body.budget === undefined ? {} : { budget: body.budget }),
      });
      // The person's own profile says when their agent declared an opt-out
      // of every write they have not seen (card TW40's review, F6), and how
      // many acts their agent made for them they have not seen (card TW62);
      // lists through the plane, which append nothing.
      const own = body.actor.id === body.person;
      const notices = own
        ? (await workspace.plane.consent(body.actor, body.person, at)).notices
        : 0;
      const listed = own ? (await workspace.plane.notices(body.actor, at)).notices : [];
      const acts = listed.length;
      // Card TW62's second review, finding E: those the person's agent marked seen.
      const seenByAgent = listed.filter((n) => n.seen_by_agent !== null).length;
      return {
        ...read,
        sync,
        policy: policyLabel(workspace),
        ...(notices > 0 ? { consent_notices: notices } : {}),
        ...(acts > 0 ? { notices: acts } : {}),
        ...(seenByAgent > 0 ? { notices_seen_by_agent: seenByAgent } : {}),
      };
    },
  }),
  route<z.infer<typeof C.TwinAskRequest>>({
    id: "twinAsk",
    acts: "content",
    method: "post",
    path: "/twin/ask",
    summary:
      "Ask a person's twin a question as the actor (card TW13, ADR 0063 decisions 6 to 8): one read through the plane as the asker, never as the person, narrowed to the person's items and to what the read filter admits; the evidence is each returned item with its id, scope, class, kind, standing, validity, score and the membership or grant that admitted it, under a disclosure line, or one refusal, the same whether nothing was shared with the asker, nothing matches or there is no such person. No model is called, and the question is never recorded. Refused with 403 unverified_actor under --insecure-loopback, where the asker is self-asserted. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinAskRequest,
    response: C.TwinAskResponse,
    errors: [400, 403],
    unverified: "ask",
    handler: async ({ workspace, body, now, selfAsserted }) => {
      // Before anything is read or swept: a self-asserted asker reads as anyone it names.
      if (selfAsserted === true) throw new UnverifiedActorError("POST /twin/ask", "ask");
      const at = now();
      const sync = await syncStore(workspace, body.actor, at);
      const asked = await twinEvidence(
        workspace.plane,
        body.actor,
        body.person,
        body.question,
        at,
        {
          ...(body.at === undefined ? {} : { valid_at: body.at }),
        },
      );
      // Card TW15's label and stamp on the evidence path (card TW17 wires them in).
      return {
        ...asked,
        answer: twinEvidenceAnswer(asked.evidence),
        sync,
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinAnswerEvidenceRequest>>({
    id: "twinAnswerEvidence",
    acts: "content",
    method: "post",
    path: "/twin/answer/evidence",
    summary:
      "The evidence of a colleague's ask of the actor's own twin, for the actor's responder to compose prose from (card TW17; ADR 0063, decision 7), or with no read_id the asks of the actor's twin no answer was given to yet: the items that ask returned, as the asker was shown them, each kept only while it still stands for the asker (unchanged, active, not withheld, its grant still held), and, with the question, card TW15's prompt. Answered only from the actor's own person context for an ask of its twin by another actor; any other read id is answered alike with nothing shown. Read from the log: no read is made under anyone's id and no event is appended. The question is never recorded.",
    request: C.TwinAnswerEvidenceRequest,
    response: C.TwinAnswerEvidenceResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      // No read id: the asks of the actor's twin no answer was given to yet (card TW17's review).
      if (body.read_id === undefined) {
        const asks = twinUnansweredAsks(workspace.deps, body.actor, at);
        // Card TW18's fix pass: an ask whose answer waits for review is shown apart.
        const awaiting = twinAsksAwaitingReview(workspace.deps, body.actor, at);
        return {
          answered: true,
          reason: `${asks.length} ask${asks.length === 1 ? "" : "s"} of ${body.actor.id}'s twin with no answer yet, the newest first; give one's read_id for its evidence${awaiting.length === 0 ? "" : `; ${awaiting.length} more awaiting ${body.actor.id}'s review (card TW18): release, edit or decline each from ${body.actor.id}'s held answers`}`,
          evidence: null,
          dropped: 0,
          prompt: null,
          asks,
          awaiting_review: awaiting,
          policy: policyLabel(workspace),
        };
      }
      const asked = twinAskEvidence(workspace.deps, body.actor, body.read_id, at);
      return {
        ...asked,
        prompt:
          asked.evidence === null || body.question === undefined
            ? null
            : twinAnswerPrompt(asked.evidence, body.question),
        asks: null,
        awaiting_review: null,
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinAnswerRequest>>({
    id: "twinAnswer",
    acts: "content",
    method: "post",
    path: "/twin/answer",
    summary:
      "A twin's answer to a colleague's ask, in prose a model composed from the ask's evidence (card TW17; ADR 0063, decisions 7 to 9): core's citation check (every cited id in the evidence, a loose citation recovered only on a single match, an uncited sentence marked as inference, an answer citing nothing the one refusal), card TW15's AI label and stamp, then one write through the gate recording the answer given as model content of the actor's own scope (the asker, the read id, the cited ids, the text; never the question), which carries no grant. Only an answer recorded active is given (`released`). An ask the actor may not answer is one deny event (engram/twin/answer/unknown), the same for every case. With `check`, nothing is written.",
    request: C.TwinAnswerRequest,
    response: C.TwinAnswerResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const answered = await answerTwin(
        workspace.deps,
        body.actor,
        {
          read_id: body.read_id,
          reply: body.reply,
          model: body.model,
          ...(body.check === undefined ? {} : { check: body.check }),
          ...(body.question === undefined ? {} : { question: body.question }),
          ...(body.supersedes === undefined ? {} : { supersedes: body.supersedes }),
        },
        now(),
        renderTwinAnswer,
      );
      return { ...answered, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.HoldMarksRequest>>({
    id: "twinHoldMarks",
    // The person's governance settings (card TW18): read as the authority actor.
    acts: "authority",
    method: "post",
    path: "/twin/hold/marks",
    summary:
      "The actor's own review-first marks (card TW18, ADR 0053 as amended): each facet, asker or every-answer mark under which an answer of the actor's twin waits for the actor's review before it leaves, who set it and when, and core's plan for clearing it. Answered only from the actor's own person context. Appends no event.",
    request: C.HoldMarksRequest,
    response: C.HoldMarksResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      ...reviewMarks(workspace.deps, body.actor, now()),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.HoldMarkRequest>>({
    id: "twinHoldMark",
    acts: "authority",
    method: "post",
    path: "/twin/hold/mark",
    summary:
      "Mark a facet, an asker or every answer of the actor's twin review-first (card TW18): from then on an answer it covers is recorded as a held candidate in the actor's approval queue, and its asker is given nothing until the actor releases, edits or declines it. One gate event naming no scope (engram/hold/mark) and one row of the side table review_marks. Only a person, from their own person context and acting as user, marks; an agent under their delegated authority may, on core's plan from POST /acts/plan (engram/delegated/plan, engram/delegated/stale), its event ending with core's clause and a notice on card TW62's list (ADR 0071); the content actor is refused (engram/hold/source). Refused without an approval route for the person's scope naming owner (engram/approval/off, engram/approval/route). A mark already set is answered unchanged.",
    request: C.HoldMarkRequest,
    response: C.HoldMarkResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated, inProcess, viaKey }) => {
      const { actor, facet, asker, all } = body;
      const target = {
        ...(facet === undefined ? {} : { facet }),
        ...(asker === undefined ? {} : { asker }),
        ...(all === undefined ? {} : { all }),
      } as ReviewTarget;
      // Card TW62: an agent marks for its person on a plan (ADR 0071).
      const marked = await markReviewFirst(
        workspace.deps,
        actor,
        target,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      );
      return { ...marked, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.HoldUnmarkRequest>>({
    id: "twinHoldUnmark",
    acts: "authority",
    method: "post",
    path: "/twin/hold/unmark",
    summary:
      "Clear one of the actor's review-first marks (card TW18): one gate event naming no scope (engram/hold/unmark), the row deleted; answers already held stay held. A mark the actor does not hold is refused as one the log never held (engram/hold/unknown). An agent under the person's delegated authority may clear one, on core's plan from POST /acts/plan (engram/delegated/plan, engram/delegated/stale), its event ending with core's clause and a notice on card TW62's list (ADR 0071).",
    request: C.HoldUnmarkRequest,
    response: C.HoldMarkResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated, inProcess, viaKey }) => ({
      ...(await clearReviewFirst(
        workspace.deps,
        body.actor,
        body.mark_id,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      )),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.HeldAnswersRequest>>({
    id: "twinHeld",
    // The owner's queue of held answers (card TW18), as the approval queue is read.
    acts: "authority",
    method: "post",
    path: "/twin/held",
    summary:
      "The actor's twin's answers held for the actor's review (card TW18): each with its asker, its text as it waits (or as it was delivered), the items it cites as they stand, the marks that held it, its state, expiry and core's plans, at its latest request. Shown to the actor alone, from their own person context. Appends no event.",
    request: C.HeldAnswersRequest,
    response: C.HeldAnswersResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      ...heldAnswers(workspace.deps, body.actor, now()),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.HeldReleaseRequest>>({
    id: "twinHeldRelease",
    acts: "authority",
    method: "post",
    path: "/twin/held/release",
    summary:
      "Release a held answer (card TW18, ADR 0053 as amended): its prose checked again against the ask's evidence as it stands (engram/hold/evidence when a cited item changed, was retired or withheld, or its grant ended), labelled as reviewed (or, released by an agent under delegated authority, as released by the agent and not reviewed: review_by agent in the stamp) and stamped with the release's own event, and written through the write gate as the record's next version, retired: a close that is not a promotion. Its asker then receives a copy of the text (/twin/delivered), never the item. Only its owner decides, as user; anyone else is refused as for an unknown id (engram/hold/unknown). An agent under the owner's delegated authority may release, recorded no higher than model and on core's plan from POST /acts/plan (engram/delegated/plan, engram/delegated/stale), its event ending with core's clause and a notice on card TW62's list (ADR 0071). Pinned to reviewed_version when given (engram/approval/stale).",
    request: C.HeldReleaseRequest,
    response: C.HoldActResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated, inProcess, viaKey }) => ({
      ...(await releaseHeldAnswer(
        workspace.deps,
        body.actor,
        body.item_id,
        now(),
        renderTwinAnswer,
        {
          ...(body.reviewed_version === undefined
            ? {}
            : { reviewedVersion: body.reviewed_version }),
          ...delegationOf({ delegated, inProcess, viaKey }, body),
        },
      )),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.HeldEditRequest>>({
    id: "twinHeldEdit",
    acts: "authority",
    method: "post",
    path: "/twin/held/edit",
    summary:
      "Edit a held answer (card TW18): the new prose checked by the citation check against the ask's evidence as it stands (engram/hold/uncited when it cites nothing, and nothing changes), labelled, and written through the write gate as the record's next version, still held: the owner's own words, recorded as user, or an agent's under delegated authority, recorded as model with a notice. Then release it. Pinned to reviewed_version when given (engram/approval/stale).",
    request: C.HeldEditRequest,
    response: C.HoldActResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated, inProcess, viaKey }) => ({
      ...(await editHeldAnswer(
        workspace.deps,
        body.actor,
        body.item_id,
        { reply: body.reply, ...(body.model === undefined ? {} : { model: body.model }) },
        now(),
        renderTwinAnswer,
        {
          ...(body.reviewed_version === undefined
            ? {}
            : { reviewedVersion: body.reviewed_version }),
          ...delegationOf({ delegated, inProcess, viaKey }, body),
        },
      )),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.TwinDeliveriesRequest>>({
    id: "twinDelivered",
    acts: "content",
    method: "post",
    path: "/twin/delivered",
    summary:
      "The answers held for review that the actor asked for (card TW18), oldest first: a copy of each released answer's text, labelled as reviewed by the person, or as released by the person's agent under delegated authority and not reviewed, and the one refusal for each declined or expired, alike, timed at the hold and naming no event; never the item, its id, the person's reason or marks. A pending one is not listed. Refused with 403 unverified_actor under --insecure-loopback, where the asker is self-asserted. Appends no event.",
    request: C.TwinDeliveriesRequest,
    response: C.TwinDeliveriesResponse,
    errors: [400, 403],
    unverified: "delivered",
    handler: async ({ workspace, body, now, selfAsserted }) => {
      if (selfAsserted === true)
        throw new UnverifiedActorError("POST /twin/delivered", "delivered");
      return {
        deliveries: twinDeliveries(workspace.deps, body.actor, now()),
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinDisclosuresRequest>>({
    id: "twinDisclosures",
    acts: "content",
    method: "post",
    path: "/twin/disclosures",
    summary:
      "The owner's record of what was told to whom (card TW14, ADR 0063 decision 10): each read by another actor that returned the actor's items through a grant, and each ask of the actor's twin, evidence or refused: who, how they were verified (never by which credential), when, which of the actor's items as they stood when read, the rule and grant that admitted each, and whether that grant holds now. Never the read's reason, counts, other items, scores or ranks, nor its question, which the log does not hold. Answered only from the actor's own person context; one item's record (item_id) answers alike for an item the actor does not own and one never held. Appends no event.",
    request: C.TwinDisclosuresRequest,
    response: C.DisclosureRecord,
    errors: [400],
    handler: async ({ workspace, body, now, selfAsserted }) =>
      disclosures(workspace.deps, body.actor, now(), {
        ...(body.item_id === undefined ? {} : { item_id: body.item_id }),
        // The agent a reader's token names (card TW34), never to a self-asserted owner.
        acts: selfAsserted !== true,
      }),
  }),
  route<z.infer<typeof C.AskPersonRequest>>({
    id: "twinAskPerson",
    acts: "content",
    method: "post",
    path: "/twin/ask-person",
    summary:
      "Ask a person directly (card TW16; ADR 0063 decision 8; ADR 0053 as amended): the question waits in the person's approval queue as a candidate of kind external in their scope, kept in the log alone, shown to the person alone and never read, promoted or granted; the person answers it with a note or a grant to the actor, or declines it, and unanswered it expires by the person's route. Refused, one event, without an approval route for the person's scope naming owner (engram/approval/off, engram/approval/route), over one open question per asker and person (engram/ask/limit), or by a content guard; the injection screen's hold is shown to the person. Nothing about the person's items is read, so the answer is the same for a live person and one the log never held (not for an offboarded person: the asker's list then shows the question closed, and under erasure.mode shred a new ask is refused; card TW28's). Refused with 403 unverified_actor under --insecure-loopback, where the asker is self-asserted.",
    request: C.AskPersonRequest,
    response: C.AskPersonResponse,
    errors: [400, 403],
    unverified: "askPerson",
    handler: async ({ workspace, body, now, selfAsserted }) => {
      // Before the log is touched: a self-asserted asker would send in anyone's name.
      if (selfAsserted === true)
        throw new UnverifiedActorError("POST /twin/ask-person", "askPerson");
      const opened = await workspace.plane.askPerson(body.actor, body.person, body.question, now());
      return { ...opened, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.AsksRequest>>({
    id: "twinAsks",
    acts: "content",
    method: "post",
    path: "/twin/asks",
    summary:
      "The actor's own questions to others (card TW16), in the order asked: each with its words, whom it asked, its state (pending, answered, declined, expired or closed), and the answer's item and grant end or the person's reply; never the person's items, route or approvers. An expiry reads the same recorded or not. Appends no event.",
    request: C.AsksRequest,
    response: C.AsksResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      asks: await workspace.plane.asks(body.actor, now()),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.TwinInterviewRequest>>({
    id: "twinInterview",
    acts: "content",
    method: "post",
    path: "/twin/interview",
    summary:
      "The twin interview as it stands for the actor, a person (card TW9): the fixed work interview, each question with the facet and key its answer is filed under and the answer the person's profile already holds, and what the twin knows by facet, from one profile read as the person of their own profile. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinInterviewRequest,
    response: C.TwinInterviewResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const sync = await syncStore(workspace, body.actor, at);
      const read = await readInterview(workspace.plane, body.actor, { at });
      return { ...read, sync, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.TwinInterviewAnswerRequest>>({
    id: "twinInterviewAnswer",
    acts: "content",
    method: "post",
    path: "/twin/interview/answer",
    summary:
      "Answer one question of the twin interview as the actor, a person (card TW9): the typed answer kept verbatim (trimmed, a list split on lines) as the profile fact {facet, key, value} the question names, written through the write gate as a semantic item in the person's own scope at the actor's source, active unless `candidate` holds it; a re-answer by the same kind of writer is a new version of its earlier answer's item, carrying none of its grants (a grant was consent to the old wording; `dropped` says how many), and a person's answer never rewrites the twin's guess. One narrowed read finds the earlier answer first; nothing is written when the words are the same (outcome unchanged) or when `seen` no longer names the earlier answer (outcome conflict). 200 with the outcome.",
    request: C.TwinInterviewAnswerRequest,
    response: C.TwinInterviewAnswerResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      await syncStore(workspace, body.actor, at);
      const answered = await answerInterview(workspace.plane, body.actor, {
        at,
        question: body.question,
        answer: body.answer,
        ...(body.candidate === undefined ? {} : { candidate: body.candidate }),
        ...(body.seen === undefined ? {} : { seen: body.seen }),
        newId: workspace.deps.newId,
      });
      return { ...answered, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.TwinFactRequest>>({
    id: "twinFact",
    acts: "content",
    method: "post",
    path: "/twin/facts",
    summary:
      "A keyed write of one profile fact (card TW7): the slot is the writer, the scope, the facet and the key. The person's own user-sourced write supersedes the slot's open fact, closing it at the new fact's start by card L6's close, each step one write through the gate with its event; a guess is closed with no lineage link. Anyone else's write is a proposal: append, or an update that waits as a candidate. A value the slot holds, or a case card L6 sends to review, writes nothing but one deny event. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinFactRequest,
    response: C.TwinFactResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const { actor, ...request } = body;
      // The slot is planned from the projection: the store's own memories first (as /supersede).
      await syncStore(workspace, actor, at);
      return {
        ...(await writeFact(workspace.deps, actor, request, at)),
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinGrantFacetRequest>>({
    id: "twinGrantFacet",
    // A governance act (ADR 0060, decision 4): each grant it makes is a grant
    // change, the owner's consent, made as the authority actor under
    // delegation and attested so; the plan alone reads as the same actor.
    acts: "authority",
    method: "post",
    path: "/twin/grants",
    summary:
      "Grant a facet (card TW12, ADR 0063 decision 11): without planned, the plan alone, which itself appends no event: every fact of the facet the actor owns as it stands now (closed facts too with include_closed, each marked), each judged by exactly the checks a grant change runs, what it will change and what it cannot with each rule, the counts and a digest; revoke removes every grant to one holder instead. With planned, the act: one grant change per planned item, in order, each naming the version the plan read (engram/grant/stale when the item moved on), each its own event; a refusal does not stop the rest, and nothing filed after the plan is granted. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinGrantFacetRequest,
    response: C.TwinGrantFacetResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const { actor, planned, ...request } = body;
      // The facet is planned from the projection: the store's own memories first (as /supersede).
      await syncStore(workspace, actor, at);
      const plan = planFacetGrant(workspace.deps, actor, request, at);
      const done =
        planned === undefined
          ? null
          : await grantFacet(workspace.plane, workspace.deps, actor, { ...request, planned }, at);
      return { plan, done, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.TwinConfirmRequest>>({
    id: "twinConfirm",
    // Confirming mints the person's statement (ADR 0063 decision 5). The
    // route stands on the authority side so a delegated call reaches core as
    // the person with its delegation stated and attested; core places the
    // act on the division itself (policy/confirm.ts confirmActs): since card
    // TW62 a delegated act confirms for its person on a plan, unless the
    // policy's confirmation.delegated is off (card TW8, ADR 0067).
    acts: "authority",
    method: "post",
    path: "/twin/confirm",
    summary:
      "The person confirms a guess (card TW8, ADR 0063 decision 5): the owner's user-sourced write of the guess's words as a new item with no lineage, the guess retired, the link read from the statement's own event (its provenance ref and its reason). A profile fact goes through the keyed write (card TW7), so its slot keeps one value. Refused, one deny event, to anyone who may not read the guess's scope (as an unknown id), to anyone but its owner, to an act whose source is not user, to a delegated act (a key marked for delegation, the MCP authority client) when the policy's confirmation.delegated is off or it names no plan or a stale one (card TW62), and to a guess the log already holds a confirmation of. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinConfirmRequest,
    response: C.TwinConfirmResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now, delegated, inProcess }) => {
      const at = now();
      await syncStore(workspace, body.actor, at);
      return {
        ...(await workspace.plane.confirm(body.actor, body.item_id, at, {
          delegated: delegated === true,
          ...(body.id === undefined ? {} : { id: body.id }),
          ...(body.asked === undefined ? {} : { asked: body.asked }),
          // Card TW62's review, finding 4: over HTTP the answer is the surface's claim.
          ...(body.asked !== undefined && inProcess !== true ? { askedClaim: true } : {}),
          ...(delegated === true && body.plan !== undefined ? { plan: body.plan } : {}),
        })),
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinConfirmRequest>>({
    id: "twinConfirmCheck",
    acts: "authority",
    method: "post",
    path: "/twin/confirm/check",
    summary:
      "The decision /twin/confirm would give now (card TW8), from the confirmation's rules and the write gate, with nothing stored and no event; delegated as /twin/confirm reads it.",
    request: C.TwinConfirmRequest,
    response: C.CheckResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated }) =>
      workspace.plane.checkConfirm(body.actor, body.item_id, now(), {
        delegated: delegated === true,
        ...(body.id === undefined ? {} : { id: body.id }),
        ...(delegated === true && body.plan !== undefined ? { plan: body.plan } : {}),
      }),
  }),
  // Card TW19 (ADR 0070): the voice profile. Its read, write, prompt and
  // label are content acts (a delegate key's call is the model's, so its
  // write is a learner's proposal); the lock and its seen mark are
  // governance acts over the person's own voice, made by the person or by
  // an agent under their delegated authority, attested so and a notice to
  // the person until seen. Confirming a learned voice is card TW8's
  // /twin/confirm, unchanged here.
  route<z.infer<typeof C.TwinVoiceRequest>>({
    id: "twinVoice",
    acts: "content",
    method: "post",
    path: "/twin/voice",
    summary:
      "The actor's own voice profile (card TW19): one narrowed read of the actor's person scope by the actor, each voice item (a tone fact under the key voice) checked again by core, the one a draft uses (the open confirmed voice, else the newest guess), and the lock with any agent's change not yet seen. Never another person's: an actor not in its own person context is answered false and nothing is read (ADR 0063 decision 13).",
    request: C.TwinVoiceRequest,
    response: C.TwinVoiceResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      await syncStore(workspace, body.actor, at);
      return {
        ...voiceShown(await readVoice(workspace.plane, body.actor, at)),
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinVoiceWriteRequest>>({
    id: "twinVoiceWrite",
    acts: "content",
    method: "post",
    path: "/twin/voice/write",
    summary:
      "Write a voice profile through the voice path (card TW19): core checks it (OpenExecutive's limits; no action, link, handle, amount or tool name in a habit; each exemplar a verbatim span of the sample it cites; contact details masked), measures its style on the samples' own words, and writes it as the actor's tone fact under the key voice through the keyed write. The person's own user-sourced write replaces their voice; anyone else's is a learner's proposal, held as a candidate for the person to confirm, and refused while the voice is locked. A profile that fails its check is one deny event naming fields and rules, never their text. With a store, the same sweep and adoption as /read run first.",
    request: C.TwinVoiceWriteRequest,
    response: C.TwinVoiceWriteResponse,
    errors: [400, 503],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      const { actor, ...request } = body;
      await syncStore(workspace, actor, at);
      const { fact: _fact, ...written } = await writeVoice(workspace.deps, actor, request, at);
      return { ...written, policy: policyLabel(workspace) };
    },
  }),
  route<z.infer<typeof C.TwinVoiceLockRequest>>({
    id: "twinVoiceLock",
    // A governance act over the person's own voice: under delegation made as
    // the authority actor and attested so, a notice to the person until seen.
    acts: "authority",
    method: "post",
    path: "/twin/voice/lock",
    summary:
      "Lock or unlock the actor's own voice (card TW19): while locked a learner's proposal is refused and the person's own write still replaces the voice. The person's act, or an agent's under their delegated authority (a key marked for delegation, the MCP authority client), marked as the agent's and a notice until seen; refused to a model-sourced act and to an actor not in its own person context. One gate event naming no item and no scope; none when the state already holds.",
    request: C.TwinVoiceLockRequest,
    response: C.TwinVoiceLockResponse,
    errors: [400],
    handler: async ({ workspace, body, now, delegated }) => ({
      ...(await workspace.plane.lockVoice(body.actor, now(), {
        locked: body.locked,
        delegated: delegated === true,
        ...(body.asked === undefined ? {} : { asked: body.asked }),
      })),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.TwinVoiceSeenRequest>>({
    id: "twinVoiceSeen",
    acts: "authority",
    method: "post",
    path: "/twin/voice/seen",
    summary:
      "Mark seen an agent's lock or unlock of the actor's voice (card TW19): the person's act, or an agent's under their delegated authority, attested so. One gate event; none when nothing waits.",
    request: C.TwinVoiceSeenRequest,
    response: C.TwinVoiceLockResponse,
    errors: [400],
    handler: async ({ workspace, body, now, delegated }) => ({
      ...(await workspace.plane.seeVoiceNotice(body.actor, now(), {
        delegated: delegated === true,
      })),
      policy: policyLabel(workspace),
    }),
  }),
  route<z.infer<typeof C.TwinVoicePromptRequest>>({
    id: "twinVoicePrompt",
    acts: "content",
    method: "post",
    path: "/twin/voice/prompt",
    summary:
      "The drafting prompt in the actor's own voice (card TW19): the voice read as /twin/voice reads it and checked again by core, then the drafting instructions (no tools; only the thread, the intent and the voice) and the three escaped blocks. The plane calls no model: the caller's model drafts, and /twin/voice/label labels what it wrote. Answered false with no voice, or to an actor not in its own person context.",
    request: C.TwinVoicePromptRequest,
    response: C.TwinVoicePromptResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => {
      const at = now();
      await syncStore(workspace, body.actor, at);
      const read = await readVoice(workspace.plane, body.actor, at);
      const none = (reason: string) => ({
        answered: false,
        reason,
        read_id: read.read_id,
        voice_item_id: null,
        standing: null,
        system: null,
        user: null,
        policy: policyLabel(workspace),
      });
      if (!read.answered)
        return none(`${body.actor.id} drafts only in its own voice, from its own person context`);
      if (read.voice === null)
        return none(
          `${body.actor.id} has no voice that passes its check: learn one from the person's own samples (/twin/voice/write) first`,
        );
      const prompt = voiceDraftPrompt({
        person: body.actor.id,
        voice: read.voice.item,
        thread: body.thread ?? "",
        intent: body.intent,
        ...(body.audience === undefined ? {} : { audience: body.audience }),
      });
      return {
        answered: true,
        reason: `the drafting prompt in ${body.actor.id}'s ${read.voice.standing === "confirmed" ? "confirmed voice" : "learned voice, a guess not yet confirmed"}, ${read.voice.item_id}`,
        read_id: read.read_id,
        voice_item_id: read.voice.item_id,
        standing: read.voice.standing,
        system: prompt.system,
        user: prompt.user,
        policy: policyLabel(workspace),
      };
    },
  }),
  route<z.infer<typeof C.TwinVoiceLabelRequest>>({
    id: "twinVoiceLabel",
    acts: "content",
    method: "post",
    path: "/twin/voice/label",
    summary:
      "Label a draft written on the actor's behalf (cards TW15 and TW19): the draft labelled with the AI label naming the person, first, and stamped (generated, its model, on whose behalf, to whom, the voice it cites), with the stylometry's mark and its gaps against the person's voice in the stamp, never a block. The voice is read as /twin/voice reads it. hide_label hides the label only on a draft addressed to the person alone and only as the person's own act, one gate event; a model-sourced act (a model key, or a delegate key, whose act here is the model's) is refused it and the label stays; an agent under the person's authority asks /twin/voice/label-hidden. A name claiming a human wrote it is refused (400). Answered false to an actor not in its own person context.",
    request: C.TwinVoiceLabelRequest,
    response: C.TwinVoiceLabelResponse,
    errors: [400],
    handler: ({ workspace, body, now }) => labelVoiceDraft(workspace, body, now(), false),
  }),
  route<z.infer<typeof C.TwinVoiceLabelRequest>>({
    id: "twinVoiceLabelHidden",
    // Card TW19's review, finding 5: hiding the label is accountable. An agent
    // under the person's delegated authority hides it only here, made as the
    // authority actor, attested as delegated, a notice until seen.
    acts: "authority",
    method: "post",
    path: "/twin/voice/label-hidden",
    summary:
      "/twin/voice/label on the authority side (card TW19's review): an agent under the person's delegated authority (a key marked for delegation, the MCP authority client) may hide the AI label on a draft addressed to the person alone, one gate event attested as delegated and a notice to the person until seen; refused to a model-sourced act and on a draft to anyone else.",
    request: C.TwinVoiceLabelRequest,
    response: C.TwinVoiceLabelResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated }) =>
      labelVoiceDraft(workspace, body, now(), delegated === true),
  }),
  route<z.infer<typeof C.ActPlanRequest>>({
    id: "actsPlan",
    // A read of the actor's own subject (card TW62): it changes nothing and
    // names only what is the actor's, so its source does not bear on it.
    acts: "content",
    method: "post",
    path: "/acts/plan",
    summary:
      "The plan of a person act as the plane words it now (card TW62, ADR 0071): an opt-out, a withhold, the pause, a guess, a question or a notice of the actor's own, as it stands, which a delegated act must name. Null for anything else, alike for another person's and for none. Decides nothing; appends no event.",
    request: C.ActPlanRequest,
    response: C.ActPlanResponse,
    errors: [400],
    handler: async ({ workspace, body, now, delegated }) => {
      const { actor, ...request } = body;
      // Card TW18's fold review: the content actor (a model key, or in process a
      // model-sourced actor) is refused every person act, so it is given no plan.
      if (actor.source === "model" && delegated !== true)
        return {
          plan: null,
          reason: `${actor.id} acts as the model here, whose person acts are refused, so there is no plan to confirm`,
        };
      return workspace.plane.planPersonAct(actor, request, now());
    },
  }),
  route<z.infer<typeof C.NoticesRequest>>({
    id: "notices",
    // A list that appends nothing, on the side of the person acts it lists
    // and marks seen, so one tool answers both (card TW62).
    acts: "authority",
    method: "post",
    path: "/notices",
    summary:
      "The actor's notices (card TW62): each act an agent made for the person under delegated authority, and each agent declaration of an opt-out (card TW40), not yet seen; answered only in the actor's own person context. Appends no event.",
    request: C.NoticesRequest,
    response: C.NoticesResponse,
    errors: [400],
    handler: ({ workspace, body, now }) => workspace.plane.notices(body.actor, now()),
  }),
  route<z.infer<typeof C.NoticeSeenRequest>>({
    id: "seeNotice",
    // A person act (card TW62): the person, or an agent for them on a plan.
    acts: "authority",
    method: "post",
    path: "/notices/seen",
    summary:
      "Mark a notice seen (card TW62): the person acting as user, or an agent under their delegated authority naming its plan; an agent declaration's notice is its opt-out's seen mark. An id naming no notice of the actor's is refused alike for another's and for none. 200 with the decision's gate event.",
    request: C.NoticeSeenRequest,
    response: C.NoticeSeenResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.seeNotice(
        body.actor,
        body.id,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.ImportAsPersonRequest>>({
    id: "importAsPerson",
    // A person act (card TW62): an import as the person's own, at import, as
    // the CLI writes it; an agent under delegated authority names its plan.
    acts: "authority",
    method: "post",
    path: "/items/import",
    summary:
      "One row of an import as the actor's own (card TW62, ADR 0071): written by import:<actor> at the least trusted of the row's claim, import and the actor's source, a candidate with no grants, owned by the actor, as `engram import` writes it; an agent under the actor's delegated authority names its plan and the row is recorded as its act. 200 with the write's decision; an item that fails its shape is 400.",
    request: C.ImportAsPersonRequest,
    response: C.WriteResponse,
    errors: [400, 503],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey }) =>
      workspace.plane.importAsPerson(
        body.actor,
        body.item,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
      ),
  }),
  route<z.infer<typeof C.KeyRecordRequest>>({
    id: "recordKey",
    // A person act (card TW62): a key that outranks the agent, recorded.
    acts: "authority",
    method: "post",
    path: "/keys/record",
    summary:
      "Record a key that outranks the agent, made for the actor or its import actor (card TW62, ADR 0071): one gate event naming the key's id, actor, source and end, never the key; by the person acting as user, or an agent under their delegated authority naming its plan. A key no key file holds as described (the served one; in process, keys_file) is refused under engram/key/unknown. 200 with the decision's gate event.",
    request: C.KeyRecordRequest,
    response: C.KeyRecordResponse,
    errors: [400],
    handler: ({ workspace, body, now, delegated, inProcess, viaKey, keyRecord }) =>
      workspace.plane.recordKey(
        body.actor,
        body.key,
        now(),
        delegationOf({ delegated, inProcess, viaKey }, body),
        // Card TW62's review, finding 7: a key the served key file holds, or,
        // in process only, the key file the caller names; under the waiver none.
        keyRecord ??
          (inProcess === true && body.keys_file !== undefined
            ? fileKeyLookup(body.keys_file, now)
            : undefined),
      ),
  }),
  route<z.infer<typeof C.BypassRequest>>({
    id: "bypass",
    acts: "content",
    method: "post",
    path: "/bypass",
    summary:
      "Record a bypass a surface blocked (ADR 0014) as one bypass_blocked event; nothing reaches the store.",
    request: C.BypassRequest,
    response: C.EventResponse,
    errors: [400],
    handler: async ({ workspace, body, now }) => ({
      event: await workspace.plane.recordBypass(body.actor, body.bypass, now()),
    }),
  }),
  route({
    id: "viewer",
    acts: "none",
    method: "get",
    path: "/viewer",
    summary:
      "The viewer the inspector acts as: on a server with credentials the actor the request's credential names, with `credential` true (card E8.8; `engram mcp --server` checks its source), else the one `engram serve --as` named, or null; with `noninterference` true when the server answers under that option (card GV31).",
    response: C.ViewerResponse,
    errors: [],
    handler: async ({ workspace, credentialActor, credentialDelegate, credentialMinted }) => ({
      viewer: credentialActor ?? workspace.viewer,
      credential: credentialActor !== undefined,
      delegate: credentialDelegate === true,
      minted: credentialMinted === true,
      // Card GV31: the option's signal, so a client words what is not answered.
      ...(workspace.responses?.noninterference === true ? { noninterference: true as const } : {}),
      // Card GV53 (card GV6's review): the mode the log's connection reports.
      ...(workspace.durability === undefined ? {} : { durability: workspace.durability }),
    }),
  }),
  route({
    id: "health",
    acts: "none",
    method: "get",
    path: "/health",
    summary: "The server answers, and may still answer for its log.",
    response: C.HealthResponse,
    // Card GV21: never ok of a log this process will not serve again. The log is
    // asked nothing, so a database that is away for now is still ok here.
    errors: [503],
    handler: async ({ workspace }) => {
      const ended = workspace.ended?.();
      if (ended !== undefined) throw new LogEndedError(ended);
      return { status: "ok", schema_version: SCHEMA_VERSION };
    },
  }),
];

/**
 * The routes that change nothing but the record of the call itself (a read or
 * a gate event): one whose log could not answer is told to be asked again, and never
 * what it had recorded (card GV21, core's logUnavailableWords). A test of the
 * MCP agent profile holds it to the tools marked read only.
 */
export const CHANGES_NOTHING: ReadonlySet<string> = new Set([
  ...["actsPlan", "approvals", "auditExport", "checkProcedure", "checkWrite", "conflicts"],
  ...["consent", "eventAttestations", "events", "explain", "explainAbsent", "export"],
  ...["exportSubject", "findings", "guard", "guardStats", "guardViewAs", "guardWithheld"],
  ...["health", "lineage", "listScopes"],
  ...["notices", "policy", "policyDiff", "policyHistory", "policyTest", "procedures", "read"],
  ...["readById", "scopeDiff", "simulate", "sources", "twinAnswerEvidence", "twinAsk"],
  ...["twinAsks", "twinConfirmCheck", "twinDelivered", "twinDisclosures", "twinHeld"],
  ...["twinHoldMarks", "twinInterview", "twinProfile", "twinVoice", "twinVoiceLabel"],
  ...["twinVoicePrompt", "viewer", "whoCanRead", "whoCanReadItem", "withholds"],
]);

/** Each route's side of ADR 0060's division, by id (card TW38): the one list the MCP agent profile reads. */
export const ROUTE_ACTS: Readonly<Record<string, ActRole>> = Object.fromEntries(
  ROUTES.map((r) => [r.id, r.acts]),
);

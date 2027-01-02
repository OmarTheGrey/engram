// What the inspector asks the server (cards E8.5, E8.6 and E9.4), every call through
// the generated client (ADR 0027 decision 2) and none to anything else. The
// lanes are a Plane.read as the viewer (POST /read), so they pass the read
// filter and leave a read event (AGENTS.md rule 2); the timeline is the
// events the server's visibleEvents gives the viewer (POST /events); explain
// is Plane.explain as the viewer (POST /explain/{readId}); a grant change is
// Plane.changeGrants as the viewer (POST /grants); who can read an item is
// Plane.whoCanReadItem as the viewer (POST /who-can-read/item, card E2.13);
// whose act each event was is core's eventAttestations as the viewer (POST
// /events/attestations, card TW4); a confirmation of a guess is Plane.confirm
// as the viewer (POST /twin/confirm, card TW8). The twin profile screen's acts
// (card TW10): a correction is a keyed write (POST /twin/facts, card TW7), a
// retire is the item's next version written retired (POST /items, after one
// read of the item by its id, POST /read/{itemId}), and a withhold or its
// release is card TW11's (POST /withhold, /withhold/release; the list is POST
// /withholds). Each is one call the plane decides. Ask a twin (card TW43):
// the question to a person's twin is TW13's read as the viewer (POST
// /twin/ask), the question sent to the person is TW16's (POST
// /twin/ask-person), and the viewer's own questions are POST /twin/asks.

import {
  actInSlices,
  attestationsByEvent,
  batchTargets,
  buildLanes,
  contentText,
  type ExplainView,
  explainTarget,
  explainView,
  type Lane,
  plainText,
} from "@engram/view";
import type {
  Actor,
  AnswerAskResponse,
  ApprovalsBatchRequest,
  ApprovalsBatchResponse,
  ApprovalsResponse,
  AskPersonResponse,
  AsksResponse,
  ConsentChangeResponse,
  ConsentListResponse,
  ConsentOptOut,
  DiffPoint,
  DisclosureRecord,
  EngramClient,
  EventAttestation,
  ExplainResponse,
  FindingAction,
  FindingsResponse,
  GateResponse,
  Grant,
  GrantResponse,
  HeldAnswerShape,
  HeldAnswersResponse,
  HoldActResponse,
  HoldMarkRequest,
  HoldMarkResponse,
  HoldMarksResponse,
  MemoryEvent,
  MemoryItem,
  ProcedureCheck,
  ProcedureEntry,
  ProceduresResponse,
  QueuedRequest,
  ReadResponse,
  Replay,
  ResolveFindingResponse,
  ScopeDiff,
  TwinAskResponse,
  TwinConfirmResponse,
  TwinFactResponse,
  TwinInterviewAnswerResponse,
  TwinInterviewResponse,
  TwinProfileResponse,
  TwinVoiceLabelResponse,
  TwinVoiceLockResponse,
  TwinVoiceResponse,
  WhoCanReadAnswer,
  WithholdChangeResponse,
  WithholdListResponse,
  WriteRequest,
  WriteResponse,
} from "./api/index.ts";

/** A call the server answered with an error, carrying its status, its code and its message in plain words. */
export class ApiError extends Error {
  readonly status: number;
  /** The contract's error code, or undefined for an answer that is not the contract's. */
  readonly code: string | undefined;
  constructor(status: number, message: string, code?: string) {
    super(plainText(message));
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function fail(response: Response, error: unknown): never {
  const said =
    typeof error === "object" && error !== null && "error" in error
      ? (error as { error: { message?: unknown; code?: unknown } }).error
      : undefined;
  throw new ApiError(
    response.status,
    said === undefined ? `HTTP ${response.status}` : String(said.message),
    typeof said?.code === "string" ? said.code : undefined,
  );
}

/** The viewer `engram serve --as` named, or null. */
export async function fetchViewer(client: EngramClient): Promise<Actor | null> {
  const { data, error, response } = await client.GET("/api/v1/viewer");
  if (data === undefined) fail(response, error);
  return data.viewer;
}

/** Who the page acts as and how the server answers it, in one GET /viewer (card GV24's header). */
export async function fetchSession(
  client: EngramClient,
): Promise<{ viewer: Actor | null; credential: boolean; noninterference: boolean }> {
  const { data, error, response } = await client.GET("/api/v1/viewer");
  if (data === undefined) fail(response, error);
  return {
    viewer: data.viewer,
    credential: data.credential,
    noninterference: data.noninterference === true,
  };
}

/**
 * Whether the server answers under --noninterference (GET /viewer's signal,
 * card GV31): a field it does not answer is then said to be not answered,
 * never read as zero or as an older format.
 */
export async function fetchNoninterference(client: EngramClient): Promise<boolean> {
  const { data, error, response } = await client.GET("/api/v1/viewer");
  if (data === undefined) fail(response, error);
  return data.noninterference === true;
}

/**
 * One read as the viewer with no query text: everything it may read now, by
 * scope. `fullCheck` has the server read every file of its store first,
 * whatever its stamp says (card GV59d3).
 */
export async function readLanes(
  client: EngramClient,
  viewer: Actor,
  fullCheck = false,
): Promise<{ read: ReadResponse; lanes: Lane[] }> {
  const { data, error, response } = await client.POST("/api/v1/read", {
    body: { actor: viewer, ...(fullCheck ? { full_check: true } : {}) },
  });
  if (data === undefined) fail(response, error);
  return { read: data, lanes: buildLanes(viewer, data) };
}

/** The events the viewer may see, in log order. */
export async function fetchTimeline(client: EngramClient, viewer: Actor): Promise<MemoryEvent[]> {
  const { data, error, response } = await client.POST("/api/v1/events", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data.events;
}

/** Whose act each event the viewer may see was (card TW4): one attestation per event, by seq. */
export async function fetchAttestations(
  client: EngramClient,
  viewer: Actor,
): Promise<EventAttestation[]> {
  const { data, error, response } = await client.POST("/api/v1/events/attestations", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data.attestations;
}

/**
 * The explain view of `event` for the viewer. Another actor's read is not
 * asked about; the server answers one as an unknown read (404, card RD2),
 * which shows the same line.
 */
export async function fetchExplain(
  client: EngramClient,
  viewer: Actor,
  event: MemoryEvent,
  contents: ReadonlyMap<string, string> = new Map(),
): Promise<ExplainView> {
  if (explainTarget(viewer, event) !== "own") return explainView(viewer, event, null, contents);
  const { data, error, response } = await client.POST("/api/v1/explain/{readId}", {
    params: { path: { readId: event.id } },
    body: { actor: viewer },
  });
  if (response.status === 404) return explainView(viewer, event, null, contents);
  if (data === undefined) fail(response, error);
  // Counts answered null: the server's signal says why (card GV31).
  const signal = data.counts === null ? await fetchNoninterference(client) : undefined;
  return explainView(viewer, event, data satisfies ExplainResponse, contents, signal);
}

/**
 * A grant change on one item as the viewer (card E9.4): Plane.changeGrants
 * through POST /grants, which decides it and records one update event either
 * way. The inspector is a person at a screen, so the viewer acts with source
 * `user`, as `engram write` does; like the viewer itself it is self-asserted
 * until authentication (ADR 0027 decision 5). A deny is a response, not an
 * error.
 */
export async function changeGrants(
  client: EngramClient,
  viewer: Actor,
  itemId: string,
  change: { add?: Grant[]; remove?: Grant[] },
): Promise<GrantResponse> {
  const { data, error, response } = await client.POST("/api/v1/grants", {
    body: { actor: { ...viewer, source: "user" }, item_id: itemId, ...change },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * Who can read one item, as the viewer may be told (card E2.13): the plane
 * answers only a viewer who may read the item or its scope, and names grant
 * holders to the owner only. A refusal is a response, not an error.
 */
export async function fetchWhoCanRead(
  client: EngramClient,
  viewer: Actor,
  itemId: string,
): Promise<WhoCanReadAnswer> {
  const { data, error, response } = await client.POST("/api/v1/who-can-read/item", {
    body: { actor: viewer, item_id: itemId },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * A person's twin profile as the viewer may see it (card TW6): one read as
 * the viewer through POST /twin/profile, asked only when the viewer opens it,
 * so the lanes' read stays the inspection's one read until then.
 */
export async function fetchProfile(
  client: EngramClient,
  viewer: Actor,
  person: string,
  at?: string,
): Promise<TwinProfileResponse> {
  // Card TW7: `at`, the time validity windows are judged at, shows a slot's earlier value.
  const { data, error, response } = await client.POST("/api/v1/twin/profile", {
    body: { actor: viewer, person, ...(at === undefined || at === "" ? {} : { at }) },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * The viewer confirms one of the twin's guesses as their own statement (card
 * TW8): POST /twin/confirm as the viewer, a user-sourced person at their own
 * inspector. The plane decides: on a served workspace the viewer's key does
 * (a key marked for delegation is refused unless the policy allows it); it
 * writes the statement, retires the guess, or refuses with one event.
 */
export async function confirmGuess(
  client: EngramClient,
  viewer: Actor,
  itemId: string,
): Promise<TwinConfirmResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/confirm", {
    body: { actor: { ...viewer, source: "user" }, item_id: itemId },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// The twin profile screen (card TW10). The inspector is a person at a screen,
// so each act is the viewer's own with source `user`, as the grants editor's;
// on a server with credentials the credential decides (ADR 0042). A deny is a
// response, not an error.

/**
 * A correction of a profile fact (card TW7): the keyed write of the right
 * value in the fact's slot as the viewer, which ends the slot's fact.
 */
export async function correctFact(
  client: EngramClient,
  viewer: Actor,
  fact: { facet: string; key: string; value: string | string[] },
): Promise<TwinFactResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/facts", {
    body: { actor: { ...viewer, source: "user" }, fact },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** One item by its id as the viewer may read it (POST /read/{itemId}, one read event), or null. */
export async function fetchItem(
  client: EngramClient,
  viewer: Actor,
  itemId: string,
): Promise<MemoryItem | null> {
  const { data, error, response } = await client.POST("/api/v1/read/{itemId}", {
    params: { path: { itemId } },
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data.items.find((i) => i.id === itemId) ?? null;
}

/** One write through the write gate as the viewer (POST /items), as `engram write --file` sends it. */
export async function writeItem(
  client: EngramClient,
  viewer: Actor,
  item: MemoryItem,
): Promise<WriteResponse> {
  const { data, error, response } = await client.POST("/api/v1/items", {
    body: { actor: { ...viewer, source: "user" }, item: item as unknown as WriteRequest["item"] },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** What the viewer holds back in their own person scope (card TW11); appends no event. */
export async function fetchWithholds(
  client: EngramClient,
  viewer: Actor,
): Promise<WithholdListResponse> {
  const { data, error, response } = await client.POST("/api/v1/withholds", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Withholds one item of the viewer's own person scope until released (card TW11). */
export async function withholdItem(
  client: EngramClient,
  viewer: Actor,
  itemId: string,
): Promise<WithholdChangeResponse> {
  const { data, error, response } = await client.POST("/api/v1/withhold", {
    body: { actor: { ...viewer, source: "user" }, item_id: itemId },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Releases a withhold the viewer set (card TW11): the person, acting as user (an agent may for them on a plan through the MCP, card TW62). */
export async function releaseWithhold(
  client: EngramClient,
  viewer: Actor,
  id: string,
): Promise<WithholdChangeResponse> {
  const { data, error, response } = await client.POST("/api/v1/withhold/release", {
    body: { actor: { ...viewer, source: "user" }, id },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * The twin interview as it stands for the viewer (card TW9): one profile read
 * of the viewer's own profile through POST /twin/interview, asked only when
 * the viewer opens the interview panel.
 */
export async function fetchInterview(
  client: EngramClient,
  viewer: Actor,
): Promise<TwinInterviewResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/interview", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * One interview answer as the viewer (card TW9): POST /twin/interview/answer,
 * the inspector's way to write an item, and its only one so far. The
 * inspector is a person at a screen typing their own words, so the viewer
 * acts with source `user`, as the grants editor does; on a server with
 * credentials the credential's source is used instead (ADR 0042). The write
 * gate decides; a deny is a response, not an error. `seen` is the earlier
 * answer the panel showed: an answer another session wrote since is never
 * overwritten unseen (outcome conflict).
 */
export async function answerInterview(
  client: EngramClient,
  viewer: Actor,
  question: string,
  answer: string | string[],
  seen: { item_id: string; version: number } | null,
): Promise<TwinInterviewAnswerResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/interview/answer", {
    body: { actor: { ...viewer, source: "user" }, question, answer, seen },
  });
  if (data === undefined) fail(response, error);
  return data;
}

export interface Inspection {
  viewer: Actor;
  read: ReadResponse;
  lanes: Lane[];
  events: MemoryEvent[];
  /** Whose act each event was, by seq (card TW4); asked after the timeline, so it covers every event in it. */
  attestations: ReadonlyMap<string, EventAttestation>;
  /** Item contents the lanes returned, by id, for the explain view's rows. */
  contents: Map<string, string>;
}

/**
 * What a full check of the store found, for whoever asked for it: the counts
 * the plane tells the store's owner alone, or that it was made.
 */
export function checkedWords({ sync }: Pick<ReadResponse, "sync">): string {
  const a = sync?.adoption;
  if (!a) return "The server read every file of its store, if it has one, before this read.";
  const changed = a.allowed + a.denied + a.retired;
  const named = a.refusals.slice(0, 3).map((r) => `${r.key} (${r.policy_id})`);
  const more = a.refused - named.length;
  const standing =
    a.refused === 0
      ? ""
      : `; ${a.refused} ${a.refused === 1 ? "was" : "were"} refused when last judged, and ${a.refused === 1 ? "is" : "are"} judged again once changed: ${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  return `Every file of the store was read, ${a.listed} memories: ${
    changed === 0
      ? "nothing had changed"
      : `${a.allowed} changed and taken in, ${a.denied} refused by policy, ${a.retired} gone and retired`
  }${standing}.`;
}

/** The lanes first, so the timeline that follows shows the read they made. */
export async function inspect(
  client: EngramClient,
  viewer: Actor,
  fullCheck = false,
): Promise<Inspection> {
  const { read, lanes } = await readLanes(client, viewer, fullCheck);
  const events = await fetchTimeline(client, viewer);
  const attestations = attestationsByEvent(await fetchAttestations(client, viewer));
  const contents = new Map(read.items.map((i) => [i.id, contentText(i)]));
  return { viewer, read, lanes, events, attestations, contents };
}

// The approval queue (card E8.8): the requests Plane.approvals gives the
// viewer (POST /approvals), and an approver's two decisions on one of them
// (POST /approvals/approve and /approvals/refuse), each pinned to the version
// the queue showed. The inspector is a person at a screen, so the viewer acts
// with source `user`, as for a grant change; the plane decides each one, and
// a deny is a response, not an error.

/** The approval queue as the viewer may see it, in the order its requests opened. */
export async function fetchApprovals(
  client: EngramClient,
  viewer: Actor,
): Promise<ApprovalsResponse> {
  const { data, error, response } = await client.POST("/api/v1/approvals", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Approves one request: the promotion into its target as a reviewer, of the version shown. */
export async function approveRequest(
  client: EngramClient,
  viewer: Actor,
  request: Pick<QueuedRequest, "item_id" | "target" | "version">,
): Promise<GateResponse> {
  const { data, error, response } = await client.POST("/api/v1/approvals/approve", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: request.item_id,
      to: request.target,
      reviewed_version: request.version,
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Refuses one request with the approver's reason, of the version shown. */
export async function refuseRequest(
  client: EngramClient,
  viewer: Actor,
  request: Pick<QueuedRequest, "item_id" | "target" | "version">,
  reason: string,
): Promise<GateResponse> {
  const { data, error, response } = await client.POST("/api/v1/approvals/refuse", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: request.item_id,
      to: request.target,
      reason,
      reviewed_version: request.version,
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// Batch review of an ingest (card TW24): a batch's plan (POST
// /approvals/batch without act), then the act over exactly the requests the
// plan showed, each pinned to the version shown. The plane decides each one;
// the inspector computes nothing but which of the plan's lists it sends. The
// review's fix pass: the act plans again first and acts only while the plan
// still has the digest the viewer read (as the CLI's --confirm does), and
// sends a long plan in parts of at most 500 (finding F1).

/** A batch filter: the ingest batch, the reader, the profile facet and the provenance kind, at least one. */
export type BatchFilter = Pick<ApprovalsBatchRequest, "batch" | "source" | "facet" | "kind">;

/** A batch's plan: the viewer's own pending requests it matches, holds first, with counts. Appends no event. */
export async function planBatchReview(
  client: EngramClient,
  viewer: Actor,
  filter: BatchFilter,
): Promise<ApprovalsBatchResponse["plan"]> {
  const { data, error, response } = await client.POST("/api/v1/approvals/batch", {
    body: { actor: { ...viewer, source: "user" }, ...filter },
  });
  if (data === undefined) fail(response, error);
  return data.plan;
}

/** What a batch act answered: what it did, or the plan as it stands now when it moved since it was read. */
export type BatchActed =
  | {
      changed: false;
      plan: ApprovalsBatchResponse["plan"];
      done: NonNullable<ApprovalsBatchResponse["done"]>;
    }
  | { changed: true; plan: ApprovalsBatchResponse["plan"] };

/**
 * Accepts or rejects the requests a plan showed: accept sends the plan's
 * will list, reject every request it listed, each at the version shown; one
 * event per request, and nothing opened after the plan is decided. It plans
 * again first: a plan whose digest moved since the viewer read it decides
 * nothing, and the new plan is returned to be read.
 */
export async function actBatchReview(
  client: EngramClient,
  viewer: Actor,
  plan: ApprovalsBatchResponse["plan"],
  act: "accept" | "reject",
  reason?: string,
): Promise<BatchActed> {
  const now = await planBatchReview(client, viewer, plan.filter);
  if (now.digest !== plan.digest) return { changed: true, plan: now };
  const targets = batchTargets(plan, act);
  if (targets.length === 0) throw new Error("approvals/batch: the plan has nothing to act on");
  const acted = await actInSlices(targets, async (part) => {
    const { data, error, response } = await client.POST("/api/v1/approvals/batch", {
      body: {
        actor: { ...viewer, source: "user" },
        ...plan.filter,
        act,
        planned: part,
        ...(act === "reject" ? { reason } : {}),
      },
    });
    if (data === undefined) fail(response, error);
    if (data.done === null) throw new Error("approvals/batch: the act returned no outcome");
    return { plan: data.plan, done: data.done };
  });
  return { changed: false, plan: acted.plan, done: acted.done };
}

/**
 * Answers a question asked of the viewer (card TW16): with a note of their
 * own, granted to the asker, or with a grant of an item they hold, until
 * `expires` (30 days from now when absent). The plane decides; a decline is
 * refuseRequest.
 */
export async function answerRequest(
  client: EngramClient,
  viewer: Actor,
  request: Pick<QueuedRequest, "item_id">,
  answer: { note: string } | { item_id: string },
  expires?: string,
): Promise<AnswerAskResponse> {
  const { data, error, response } = await client.POST("/api/v1/approvals/answer", {
    body: {
      actor: { ...viewer, source: "user" },
      ask_id: request.item_id,
      ...answer,
      ...(expires === undefined || expires === "" ? {} : { expires }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// What is not recorded (card TW40, ADR 0052's amendment): the opt-outs of
// the viewer's own person scope (POST /consent), a declaration of one (POST
// /consent/declare) and a withdrawal (POST /consent/withdraw). The inspector
// is a person at a screen, so the viewer acts with source `user`; the plane
// decides each one, and a deny is a response, not an error.

/**
 * The viewer's own record of what was told to whom (card TW14), or one
 * item's: core's projection through POST /twin/disclosures. Nothing is
 * appended; the plane answers anyone but the owner nothing.
 */
export async function fetchDisclosures(
  client: EngramClient,
  viewer: Actor,
  itemId?: string,
): Promise<DisclosureRecord> {
  const { data, error, response } = await client.POST("/api/v1/twin/disclosures", {
    body: {
      actor: { ...viewer, source: "user" },
      ...(itemId === undefined ? {} : { item_id: itemId }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** What is not recorded in the viewer's own person scope now. */
export async function fetchConsent(
  client: EngramClient,
  viewer: Actor,
): Promise<ConsentListResponse> {
  const { data, error, response } = await client.POST("/api/v1/consent", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * Declares an opt-out of the viewer's own person scope: its fields as the
 * person gave them. An Incognito length is sent as `for_seconds`, and the
 * plane makes the window from its own clock (card TW40's review, F8).
 */
export async function declareConsent(
  client: EngramClient,
  viewer: Actor,
  fields: Omit<ConsentOptOut, "scope">,
  forSeconds?: number,
): Promise<ConsentChangeResponse> {
  const { data, error, response } = await client.POST("/api/v1/consent/declare", {
    body: {
      actor: { ...viewer, source: "user" },
      opt_out: { ...fields, scope: viewer.id },
      ...(forSeconds === undefined ? {} : { for_seconds: forSeconds }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Marks an opt-out of the viewer's scope seen: the person's own act (card TW40's review, F6). */
export async function seeConsent(
  client: EngramClient,
  viewer: Actor,
  id: string,
): Promise<ConsentChangeResponse> {
  const { data, error, response } = await client.POST("/api/v1/consent/seen", {
    body: { actor: { ...viewer, source: "user" }, id },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Withdraws an opt-out the viewer declared. */
export async function withdrawConsent(
  client: EngramClient,
  viewer: Actor,
  id: string,
): Promise<ConsentChangeResponse> {
  const { data, error, response } = await client.POST("/api/v1/consent/withdraw", {
    body: { actor: { ...viewer, source: "user" }, id },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// The findings view (card E8.7): the open lint findings core's projection
// gives the viewer (POST /findings), and one resolve action on one of them
// (POST /findings/resolve), the item's next version written through the
// write gate. The inspector is a person at a screen, so the viewer acts with
// source `user`, as for a grant change; the plane decides, and a deny is a
// response, not an error.

/** The open findings the viewer may see, in the order they were found. */
export async function fetchFindings(
  client: EngramClient,
  viewer: Actor,
): Promise<FindingsResponse> {
  const { data, error, response } = await client.POST("/api/v1/findings", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Resolves one open finding with one action; the write gate decides and records it. */
export async function resolveFinding(
  client: EngramClient,
  viewer: Actor,
  findingId: string,
  action: FindingAction,
): Promise<ResolveFindingResponse> {
  const { data, error, response } = await client.POST("/api/v1/findings/resolve", {
    body: { actor: { ...viewer, source: "user" }, finding_id: findingId, action },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// The Procedures screens (card E9.6): the procedure queue core's
// procedureQueue gives the viewer (POST /procedures), a replay's check
// (POST /procedures/check, nothing stored) and its admission
// (POST /procedures/admit, Plane.promote with the replay). The viewer acts
// with source `user`: the person at the screen who brings the replay. The
// plane decides; a deny is a response, not an error. A server under
// --insecure-loopback refuses an admission with 403 (ADR 0046, decision 7),
// which the page shows as the server's message.

/** The procedure queue as the viewer may see it. */
export async function fetchProcedures(
  client: EngramClient,
  viewer: Actor,
): Promise<ProceduresResponse> {
  const { data, error, response } = await client.POST("/api/v1/procedures", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** What `replay` says of the procedure now: its counts and the gate's decision; no event. */
export async function checkReplay(
  client: EngramClient,
  viewer: Actor,
  entry: Pick<ProcedureEntry, "item" | "review">,
  replay: Replay,
): Promise<ProcedureCheck> {
  const { data, error, response } = await client.POST("/api/v1/procedures/check", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: entry.item.id,
      replay,
      review: entry.review,
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Admits the procedure with `replay`, in its own scope, of the version shown; the gate decides. */
export async function admitProcedure(
  client: EngramClient,
  viewer: Actor,
  entry: Pick<ProcedureEntry, "item" | "review">,
  replay: Replay,
  release?: string,
): Promise<GateResponse> {
  const { data, error, response } = await client.POST("/api/v1/procedures/admit", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: entry.item.id,
      to: entry.item.scope,
      replay,
      review: entry.review,
      reviewed_version: entry.item.version,
      ...(release === undefined || release.trim() === "" ? {} : { release }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// The diff between two snapshots of a scope (card E8.10): core's scopeDiff
// through POST /diff, as the viewer. A point left out is the server's default
// (a day before its clock for `from`, its clock for `to`). A refusal is a
// response, not an error; the diff appends no event.

/** The diff of `scope` between two points, as the viewer may be shown it. */
export async function fetchDiff(
  client: EngramClient,
  viewer: Actor,
  scope: string,
  from?: DiffPoint,
  to?: DiffPoint,
): Promise<ScopeDiff> {
  const { data, error, response } = await client.POST("/api/v1/diff", {
    body: {
      actor: viewer,
      scope,
      ...(from === undefined ? {} : { from }),
      ...(to === undefined ? {} : { to }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * The viewer asks `person`'s twin (card TW13, from card TW43's page): one
 * read as the viewer, never as the person, narrowed to the person's items.
 * A server under --insecure-loopback refuses it (403 unverified_actor),
 * since the viewer is self-asserted there.
 */
export async function fetchTwinAsk(
  client: EngramClient,
  viewer: Actor,
  person: string,
  question: string,
  at?: string,
): Promise<TwinAskResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/ask", {
    body: {
      actor: { ...viewer, source: "user" },
      person,
      question,
      ...(at === undefined || at === "" ? {} : { at }),
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** The viewer sends a question to the person themselves (card TW16): it waits in their queue. */
export async function askPerson(
  client: EngramClient,
  viewer: Actor,
  person: string,
  question: string,
): Promise<AskPersonResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/ask-person", {
    body: { actor: { ...viewer, source: "user" }, person, question },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** The viewer's own questions to others (card TW16), each with its state. */
export async function fetchAsks(client: EngramClient, viewer: Actor): Promise<AsksResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/asks", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// Card TW19: the viewer's own voice profile. The inspector is a person at a
// screen, so its acts carry source user, as the grants editor's do; on a
// server with credentials the credential's source is used instead (ADR 0042).

/** The viewer's own voice, its other voice items and its lock (POST /twin/voice). */
export async function fetchVoice(client: EngramClient, viewer: Actor): Promise<TwinVoiceResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/voice", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Locks (true) or unlocks (false) the viewer's own voice (POST /twin/voice/lock). */
export async function lockVoice(
  client: EngramClient,
  viewer: Actor,
  locked: boolean,
): Promise<TwinVoiceLockResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/voice/lock", {
    body: { actor: { ...viewer, source: "user" }, locked },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Marks seen the agent's last lock change of the viewer's voice (POST /twin/voice/seen). */
export async function seeVoice(
  client: EngramClient,
  viewer: Actor,
): Promise<TwinVoiceLockResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/voice/seen", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** A draft in the viewer's voice, labelled and stamped (POST /twin/voice/label). */
export async function labelVoiceDraft(
  client: EngramClient,
  viewer: Actor,
  draft: string,
  audience: string,
  model: string,
): Promise<TwinVoiceLabelResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/voice/label", {
    body: { actor: viewer, draft, audience, model },
  });
  if (data === undefined) fail(response, error);
  return data;
}

// Held answers (card TW18, ADR 0053 as amended): the viewer's twin's answers
// held for the viewer's review (POST /twin/held), each released (POST
// /twin/held/release), edited (POST /twin/held/edit) or declined (POST
// /approvals/refuse, Plane.refuse), every act pinned to the version shown;
// and the viewer's review-first marks (POST /twin/hold/marks), set (POST
// /twin/hold/mark) and cleared (POST /twin/hold/unmark). The inspector is a
// person at a screen, so the viewer acts with source `user`; the plane
// decides each act, and a refusal is a response, not an error.

/** The viewer's twin's held answers, shown to the viewer alone (none outside their own person context). */
export async function fetchHeldAnswers(
  client: EngramClient,
  viewer: Actor,
): Promise<HeldAnswersResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/held", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Releases one held answer to its asker, of the version shown. */
export async function releaseHeld(
  client: EngramClient,
  viewer: Actor,
  held: Pick<HeldAnswerShape, "item_id" | "version">,
): Promise<HoldActResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/held/release", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: held.item_id,
      reviewed_version: held.version,
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Replaces a held answer's prose with the viewer's own words, of the version shown; it stays held. */
export async function editHeld(
  client: EngramClient,
  viewer: Actor,
  held: Pick<HeldAnswerShape, "item_id" | "version">,
  answer: string,
): Promise<HoldActResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/held/edit", {
    body: {
      actor: { ...viewer, source: "user" },
      item_id: held.item_id,
      reply: { answer },
      reviewed_version: held.version,
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/**
 * Declines a held answer with the viewer's reason, of the version shown: the
 * request into the person's own scope refused (Plane.refuse). Its asker is
 * given the one refusal, never the reason.
 */
export async function declineHeld(
  client: EngramClient,
  viewer: Actor,
  person: string,
  held: Pick<HeldAnswerShape, "item_id" | "version">,
  reason: string,
): Promise<GateResponse> {
  return refuseRequest(
    client,
    viewer,
    { item_id: held.item_id, target: person, version: held.version },
    reason,
  );
}

/**
 * A held answer's prose without its label: the label is one line above a
 * blank line, ending in whether the person reviewed it (packages/tag's
 * twinLabel), and an edit is the prose alone, which the plane labels again.
 */
export function heldBody(text: string | null): string {
  if (text === null) return "";
  const gap = text.indexOf("\n\n");
  if (gap === -1) return text;
  const first = text.slice(0, gap);
  const label =
    first.startsWith("An AI ") &&
    !first.includes("\n") &&
    (first.endsWith(" has not reviewed it.") || first.endsWith(" reviewed it before it was sent."));
  return label ? text.slice(gap + 2) : text;
}

/** The viewer's own review-first marks. */
export async function fetchHoldMarks(
  client: EngramClient,
  viewer: Actor,
): Promise<HoldMarksResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/hold/marks", {
    body: { actor: { ...viewer, source: "user" } },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** What a review-first mark covers: one facet, one asker, or every answer. */
export type HoldTarget =
  | { facet: NonNullable<HoldMarkRequest["facet"]> }
  | { asker: string }
  | { all: true };

/** Marks a facet, an asker or every answer of the viewer's twin review-first. */
export async function markHold(
  client: EngramClient,
  viewer: Actor,
  target: HoldTarget,
): Promise<HoldMarkResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/hold/mark", {
    body: { actor: { ...viewer, source: "user" }, ...target },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Clears one of the viewer's review-first marks; answers it already held stay held. */
export async function unmarkHold(
  client: EngramClient,
  viewer: Actor,
  markId: string,
): Promise<HoldMarkResponse> {
  const { data, error, response } = await client.POST("/api/v1/twin/hold/unmark", {
    body: { actor: { ...viewer, source: "user" }, mark_id: markId },
  });
  if (data === undefined) fail(response, error);
  return data;
}

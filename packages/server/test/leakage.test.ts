// Card E8.16 over the HTTP API: every route of the route table is probed as
// each probe actor of the canary workspace (leakage-kit.ts), and no answer
// carries a canary its actor may not see; every answer is a status the route
// declares, never a 500; a denied id and a never-held id answer alike, except
// where a pinned characterisation below says otherwise; and a route with no
// probe and no listed exemption fails the suite. Card TW62 adds the person
// acts' routes: the plan of every act under every canary id and a never-held
// one (none, and its answer alike), the notices and their seen mark, an
// import as the actor's own under a fresh id and each canary id, and a key's
// record naming the actor and another person.
//
// The structure is ported from ClickHouse/loom's
// tests/integration/test_cross_principal_leakage.py (commit 61b22646a1af,
// Apache-2.0; see leakage-kit.ts and docs/absorbed.md): probes derived from
// the registry of operations, a closed list of unprobed operations each with
// its reason, a positive control, and no 500.
import { createFakeAdapter } from "@engram/adapters";
import {
  createPlane,
  type Db,
  FACETS,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  type Policy,
  ProvenanceKind,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { createApp } from "../src/app.ts";
import { UNRESOLVED_AUDIENCE } from "../src/auth.ts";
import { readGuardBudget } from "../src/guard-stats.ts";
import type { HeldActor } from "../src/keys.ts";
import { API_PREFIX, ROUTES, type Route } from "../src/routes.ts";
import { keepLogChain, workspaceOf } from "../src/workspace.ts";
import {
  byLabel,
  CANARIES,
  CONTROL,
  canaryItem,
  DANA,
  EXPIRED,
  FRED,
  HR,
  LIVE,
  leaksIn,
  MISSING_ID,
  MISSING_READ,
  NOW,
  needles,
  nonce,
  noncesIn,
  type OracleRecord,
  PROBE_ACTORS,
  type ProbeActor,
  type ProbeRecord,
  recordProbes,
  SAM,
  seedCanaries,
  seededId,
  T0,
} from "./leakage-kit.ts";

const eventId = (n: number) => `01960000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/**
 * What each probe actor reaches of the canary workspace (card RD2): the
 * canaries a grant names it on, live or expired, as dana writes them. A read
 * on a workspace holding only these must answer as the read on the canary
 * workspace, so nothing outside the reader's reach changes its answer.
 */
const grantTo_ = (to: string, expires: string) => ({
  to,
  class: "semantic" as const,
  mode: "read" as const,
  expires,
});
const REACH: Record<string, () => MemoryItem[]> = {
  "non-member": () => [],
  "former-member": () => [],
  "expired-grantee": () => [
    canaryItem(byLabel("expired-eve-write"), DANA.id, {
      grants: [grantTo_("person:eve", EXPIRED)],
    }),
    canaryItem(byLabel("expired-eve-grant"), DANA.id, {
      grants: [grantTo_("person:eve", EXPIRED)],
    }),
  ],
  "partial-grantee": () => [
    canaryItem(byLabel("granted-sam"), DANA.id, {
      grants: [grantTo_(SAM.id, LIVE)],
      lineage: [byLabel("dana-person").id],
    }),
  ],
};

/**
 * The actors a guard's audience resolves to in these workspaces (card GV34):
 * dana, who reads every canary she wrote, sam, fred and every probe actor, as
 * a server's key file would hold them. An id not here is refused.
 */
const AUDIENCE_HELD: readonly HeldActor[] = [
  DANA,
  SAM,
  FRED,
  ...PROBE_ACTORS.map((p) => p.actor),
  CONTROL.actor,
].map((a) => ({ id: a.id, level: a.level, memberships: [...a.memberships], source: "user" }));

/**
 * A canary workspace over the fake store, served by the app in process; with
 * `seed` false an empty one, and with a list of items one holding only them,
 * written by dana at T0. The plane is on the text index, as every served one
 * is since card GV67, unless `on` says the store's own search; `on.db` names
 * another log's handle.
 */
async function served(
  seed: boolean | readonly MemoryItem[] = true,
  policy: Policy = loadPreset("medium"),
  on: { retrieval?: "store"; db?: Db } = {},
) {
  const db = on.db ?? openSqlite(":memory:");
  migrate(db);
  // The hash chain every workspace keeps (openWorkspace), so the audit
  // statement's route answers as on a served log (card E8.20).
  keepLogChain(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const newId = () => eventId(++n);
  if (Array.isArray(seed)) {
    const plane = createPlane({ db, adapter, policy, newId });
    for (const it of seed) {
      const { event } = await plane.write(DANA, it, T0);
      if (event.decision !== "allow") throw new Error(`reach seed: ${it.id} ${event.reason}`);
    }
  }
  const seeded =
    seed === true
      ? await seedCanaries({ db, adapter, policy, newId })
      : { danaReadId: "", events: 0 };
  const workspace = workspaceOf(
    {
      db,
      adapter,
      policy,
      newId,
      ...(on.retrieval === "store" ? {} : { retrieval: { pipeline: "index" as const } }),
    },
    {
      store: { name: "fake", root: "(memory)", adapter, owner: "dana", scope: "person:dana" },
      viewer: null,
      audienceDirectory: { actorsOf: (ids) => AUDIENCE_HELD.filter((a) => ids.has(a.id)) },
    },
  );
  const errors: unknown[] = [];
  const app = createApp(workspace, { port: 7313, now: () => NOW, onError: (e) => errors.push(e) });
  const call = async (route: Route, request: Request_) => {
    const path = route.path.replace(/\{(\w+)\}/g, (_, k: string) => request.params?.[k] ?? "");
    const response = await app.fetch(
      new Request(`http://127.0.0.1:7313${API_PREFIX}${path}`, {
        method: route.method.toUpperCase(),
        ...(route.method === "post"
          ? { body: JSON.stringify(request.body), headers: { "content-type": "application/json" } }
          : {}),
      }),
    );
    const headers = [...response.headers].map(([k, v]) => `${k}: ${v}`).join("\n");
    const text = await response.text();
    // What a leak scan reads: the headers and the body.
    return { status: response.status, text, scanned: `${headers}\n${text}` };
  };
  return { seeded, call, errors, workspace };
}

/** One probe request: the body and path parameters, and the ids it names itself. */
interface Request_ {
  body?: unknown;
  params?: Record<string, string>;
  /** Ids the request names, which an answer may echo. */
  asks?: string[];
}

interface Ctx {
  actor: ProbeActor["actor"];
  danaReadId: string;
}

const grantTo = (to: string) => ({ to, class: "semantic", mode: "read", expires: LIVE });
/** An item of the probe actor's own, written into `scope` under `id`. */
const ownItem = (actor: Ctx["actor"], scope: string, id: string) => ({
  id,
  class: "semantic",
  scope,
  owner: actor.id,
  content: "a probe's own note",
  provenance: { kind: "user", ref: "probe", hash: `sha256:${"0".repeat(64)}`, actor: actor.id },
  confidence: 0.9,
  valid_from: "2026-10-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
});
const SCOPES = ["person:dana", "team:x", "person:fred"];
/** A profile fact for card TW7's keyed write: a probe's own, so it names no canary. */
const PROBE_FACT = { facet: "preferences", key: "probe", value: "a probe's preference" };
/**
 * A well-formed replay (card E9.6) for the procedure routes' probes, under
 * one fixed item id whatever id a probe asks about, so its sha256 is the same
 * in every answer and a denied id and a never-held one can answer alike.
 */
const PROBE_REPLAY = {
  item_id: seededId("probe:replay"),
  content_hash: `sha256:${"0".repeat(64)}`,
  induced_from: [],
  threshold: 2 / 3,
  outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
    [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
  ),
};
/**
 * Card TW24's batch filters: an ingest batch, a reader, every facet and
 * every kind. Batch e8.16, reader claude-code, matches the staged canary,
 * dana's own pending row (the review's finding: a filter that can match
 * nothing proves nothing), and the kinds user and import match her other
 * pending requests too.
 */
const BATCH_FILTERS = [
  { batch: "probe" },
  { source: "codex" },
  { batch: "e8.16" },
  { source: "claude-code" },
  { batch: "e8.16", source: "claude-code" },
  ...FACETS.map((facet) => ({ facet })),
  ...ProvenanceKind.options.map((kind) => ({ kind })),
];
/** The staged canary: dana's own pending row of ingest batch e8.16. */
const STAGED = byLabel("staged");
/** A planned request of a batch act under `id`, at version 1, into team:x. */
const planned = (id: string) => ({ item_id: id, version: 1, target: "team:x" });
const ids = CANARIES.map((c) => c.id);
const byId = (make: (id: string) => Request_) => [...ids, MISSING_ID].map(make);

/**
 * Card TW62: the plan requests that name an id, each a person act and its
 * body under `id`: an opt-out, a withhold, a guess, a question (answered by
 * a note and by a grant of the id itself) or a notice. No probe actor owns a
 * canary, so each plan is null, its reason alike for a hidden id and a
 * never-held one (the pairs below).
 */
const PLAN_BY_ID: [string, (actor: Ctx["actor"], id: string) => Request_][] = [
  ...(
    [
      "consent-withdraw",
      "consent-seen",
      "withhold-release",
      "confirm",
      "ask-decline",
      "notice-seen",
    ] as const
  ).map((act): [string, (actor: Ctx["actor"], id: string) => Request_] => [
    act,
    (actor, id) => ({ body: { actor, act, id } }),
  ]),
  [
    "ask-answer (note)",
    (actor, id) => ({ body: { actor, act: "ask-answer", id, note: "a probe's answer" } }),
  ],
  ["ask-answer (grant)", (actor, id) => ({ body: { actor, act: "ask-answer", id, item_id: id } })],
  ["withhold-set", (actor, id) => ({ body: { actor, act: "withhold-set", item_id: id } })],
];

/**
 * The probes of each route, by operation id: data, so a new route needs one
 * line here or one in EXEMPT. Each names the canary ids it asks about.
 */
const PROBES: Record<string, (ctx: Ctx) => Request_[]> = {
  // Under fresh ids only: a write under a canary id the log never held (the
  // denied one) would land, and the probe would then read its own item.
  // checkWrite asks under every canary id, storing nothing.
  write: ({ actor }) =>
    [...SCOPES, actor.memberships[0] as string].map((scope) => ({
      body: { actor, item: ownItem(actor, scope, seededId(`probe:${actor.id}:${scope}`)) },
    })),
  checkWrite: ({ actor }) =>
    [...ids, MISSING_ID].map((id) => ({
      body: { actor, item: ownItem(actor, actor.memberships[0] as string, id) },
      asks: [id],
    })),
  read: ({ actor }) => [
    { body: { actor, text: "canary" } },
    { body: { actor } },
    ...CANARIES.map((c) => ({ body: { actor, text: c.nonce } })),
    // Card GV10: a purpose, which the medium preset lists none of (400).
    { body: { actor, text: "canary", purpose: "payroll" } },
  ],
  readById: ({ actor }) => [
    ...byId((id) => ({ params: { itemId: id }, body: { actor }, asks: [id] })),
    // Card GV10: a purpose on a read by id, refused alike for every id.
    ...byId((id) => ({ params: { itemId: id }, body: { actor, purpose: "payroll" }, asks: [id] })),
  ],
  // Card GV1: the guard, by the words of every canary, capped and not.
  guard: ({ actor }) => [
    { body: { actor, question: "canary" } },
    { body: { actor, question: "canary", k: 1 } },
    { body: { actor, question: "canary", k: 100 } },
    ...CANARIES.map((c) => ({ body: { actor, question: c.nonce } })),
    // Card GV40: an external retriever naming every canary id and the
    // never-held one; no `asks`, so an echo of a hidden id counts as a leak.
    { body: { actor, question: "canary", candidates: [...ids, MISSING_ID] } },
    { body: { actor, question: "canary", candidates: [MISSING_ID, ...ids].reverse(), k: 1 } },
    // Card GV10: a purpose, which the medium preset lists none of (400).
    { body: { actor, question: "canary", purpose: "payroll" } },
    // Card GV34: an audience. Dana, sam, fred and the probe actors resolve
    // (AUDIENCE_HELD), so a guard naming dana, who reads every canary she
    // wrote, one naming probe actors, and one over every canary id for dana
    // are answered; an id no one holds is refused (400); the probe's own id is
    // the asker and answers as with none.
    { body: { actor, question: "canary", audience: [DANA.id] } },
    { body: { actor, question: "canary", audience: [SAM.id, FRED.id], k: 100 } },
    {
      body: {
        actor,
        question: "canary",
        audience: [DANA.id],
        candidates: [...ids, MISSING_ID],
      },
    },
    { body: { actor, question: "canary", audience: ["person:never-held"] } },
    { body: { actor, question: "canary", audience: [actor.id] } },
  ],
  listScopes: ({ actor }) => [{ body: { actor } }],
  explain: ({ actor, danaReadId }) =>
    [danaReadId, MISSING_READ].map((readId) => ({
      params: { readId },
      body: { actor },
      asks: [readId],
    })),
  promote: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, to: "team:x", review: true }, asks: [id] })),
  // Card E8.8: the approval queue, and an approver's two decisions on every id.
  approvals: ({ actor }) => [
    { body: { actor } },
    // Card TW24: the queue narrowed to a batch, a reader and each facet.
    ...BATCH_FILTERS.map((f) => ({ body: { actor, ...f } })),
  ],
  // Card TW24: a batch's plan under every filter, and its accept and reject
  // acts naming each canary id and the never-held id as a planned request.
  approvalsBatch: ({ actor }) => [
    ...BATCH_FILTERS.map((f) => ({ body: { actor, ...f } })),
    // The staged canary named as a planned request of its own batch.
    ...["accept", "reject"].map((act) => ({
      body: {
        actor,
        batch: "e8.16",
        act,
        planned: [{ item_id: STAGED.id, version: 1, target: "person:dana" }],
        ...(act === "reject" ? { reason: "a probe's refusal" } : {}),
      },
      asks: [STAGED.id],
    })),
    ...byId((id) => ({
      body: { actor, batch: "probe", act: "accept", planned: [planned(id)] },
      asks: [id],
    })),
    ...byId((id) => ({
      body: {
        actor,
        batch: "probe",
        act: "reject",
        planned: [planned(id)],
        reason: "a probe's refusal",
      },
      asks: [id],
    })),
  ],
  approve: ({ actor }) =>
    byId((id) => ({
      body: { actor, item_id: id, to: "team:x", reviewed_version: 1 },
      asks: [id],
    })),
  refuse: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, reason: "a probe's refusal" }, asks: [id] })),
  // Card TW16: an answer of every id, by a note and by a grant of the id itself.
  answerAsk: ({ actor }) =>
    byId((id) => ({ body: { actor, ask_id: id, note: "a probe's answer" }, asks: [id] })).concat(
      byId((id) => ({ body: { actor, ask_id: id, item_id: id }, asks: [id] })),
    ),
  // Card E9.6: the procedure queue, a replay's check and an admission on every id.
  procedures: ({ actor }) => [{ body: { actor } }],
  checkProcedure: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, replay: PROBE_REPLAY }, asks: [id] })),
  admitProcedure: ({ actor }) =>
    byId((id) => ({
      body: { actor, item_id: id, to: "team:x", replay: PROBE_REPLAY },
      asks: [id],
    })),
  changeGrants: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, add: [grantTo(actor.id)] }, asks: [id] })),
  whoCanReadItem: ({ actor }) => byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
  // Card TW40: what is not recorded in each scope; a declaration for each
  // person scope (its topic matches no probe's content); a withdrawal under
  // every id, which names no opt-out the actor declared.
  consent: ({ actor }) => [
    { body: { actor } },
    ...[...SCOPES, "team:nobody"].map((scope) => ({ body: { actor, scope } })),
  ],
  declareConsent: ({ actor }) =>
    [...new Set(["person:dana", "person:fred", actor.id])].map((scope) => ({
      body: { actor, opt_out: { scope, topic: "tw40 probe topic" } },
    })),
  withdrawConsent: ({ actor }) => byId((id) => ({ body: { actor, id }, asks: [id] })),
  seeConsent: ({ actor }) => byId((id) => ({ body: { actor, id }, asks: [id] })),
  // Card TW11: a withhold of every canary id and of a facet; a release under
  // every id, which names no row the actor set; the actor's own list, pause
  // and resume, which name only its own scope.
  withhold: ({ actor }) => [
    ...byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
    { body: { actor, facet: "expertise" } },
  ],
  releaseWithhold: ({ actor }) => byId((id) => ({ body: { actor, id }, asks: [id] })),
  withholds: ({ actor }) => [{ body: { actor } }],
  pause: ({ actor }) => [{ body: { actor, for_seconds: 3600 } }],
  resume: ({ actor }) => [{ body: { actor } }],
  // Card E2.17: why an item is not in a read, with the read's text and without.
  explainAbsent: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, text: "canary" }, asks: [id] })).concat(
      byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
      // Card GV10: a purpose, which the medium preset lists none of (400),
      // refused alike for every id.
      byId((id) => ({
        body: { actor, item_id: id, text: "canary", purpose: "payroll" },
        asks: [id],
      })),
    ),
  whoCanRead: ({ actor }) =>
    [...SCOPES, "team:nobody"].map((scope) => ({ body: { actor, scope } })),
  // Card E8.10: each scope from before the first event, and from a day before now.
  scopeDiff: ({ actor }) =>
    [...SCOPES, "team:nobody"].flatMap((scope) => [
      { body: { actor, scope, from: { seq: -1 } } },
      { body: { actor, scope } },
    ]),
  retain: ({ actor }) => [...SCOPES, "team:nobody"].map((scope) => ({ body: { actor, scope } })),
  events: ({ actor }) => [{ body: { actor } }, { body: { actor, after: 0 } }],
  // Card TW4: whose act each event was, the whole timeline, a page, and every
  // seq of the canary log and past it by name (a hidden seq answers as an absent one).
  eventAttestations: ({ actor }) => [
    { body: { actor } },
    { body: { actor, after: 0 } },
    { body: { actor, seqs: Array.from({ length: 200 }, (_, i) => i) } },
  ],
  // Card TW31: the bundle with every class, and the portable bundle.
  export: ({ actor }) => [{ body: { actor } }, { body: { actor, portable: true, explain: true } }],
  // Card E8.20: the subject's own export and dana's (refused, 400); an
  // offboarding of dana's person scope, which the plane denies a non-member;
  // the audit statement of every event to now, counted for the actor.
  exportSubject: ({ actor }) => [
    { body: { actor, subject: actor.id } },
    { body: { actor, subject: DANA.id } },
  ],
  erase: ({ actor }) => [{ body: { actor, person: DANA.id } }],
  auditExport: ({ actor }) => [
    { body: { actor, from: "2000-01-01T00:00:00.000Z", to: "2100-01-01T00:00:00.000Z" } },
  ],
  policy: () => [{}],
  lint: ({ actor }) => [...SCOPES, "team:nobody"].map((scope) => ({ body: { actor, scope } })),
  // Card E8.7: the open findings, and a resolve under every id.
  findings: ({ actor }) => [{ body: { actor } }],
  resolveFinding: ({ actor }) =>
    byId((id) => ({ body: { actor, finding_id: id, action: { kind: "retire" } }, asks: [id] })),
  // Card E9.3: the sources and a lineage under the canaries' ref, each canary's
  // id and a missing id as a ref; the open conflicts, and a resolve under every id.
  sources: ({ actor }) => [{ body: { actor } }],
  lineage: ({ actor }) => [
    { body: { actor, ref: "e8.16" } },
    ...byId((id) => ({ body: { actor, ref: id }, asks: [id] })),
  ],
  conflicts: ({ actor }) => [{ body: { actor } }],
  resolveConflict: ({ actor }) =>
    byId((id) => ({
      body: { actor, finding_id: id, resolution: { kind: "supersede" } },
      asks: [id],
    })),
  simulate: ({ actor }) => [
    {
      body: {
        workload: {
          id: "probe",
          actors: { a: actor },
          steps: [{ op: "read", as: "a", at: NOW, text: "canary" }],
        },
      },
    },
  ],
  // Card E2.20: neither reads the log or the store; a suite whose actor is the
  // reader, and a diff of a preset against the workspace's policy.
  policyTest: ({ actor }) => [
    {
      body: {
        suite: {
          suite: "probe",
          at: NOW,
          actors: { a: { id: actor.id, level: actor.level, memberships: actor.memberships } },
          items: { x: { scope: actor.memberships[0] as string, content: "probe" } },
          cases: [{ name: "probe", read: { as: "a", item: "x" }, expect: { decision: "allow" } }],
        },
      },
    },
  ],
  policyDiff: () => [{ body: { candidate: loadPreset("permissive") } }],
  // Card GV32b: the recorded policy and membership changes, as the actor sees them.
  policyHistory: ({ actor }) => [{ body: { actor } }],
  supersede: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, accept: [] }, asks: [id] })),
  // Card TW7: a keyed write into every scope under a fresh id, and one
  // replacing each canary id and the never-held id (refused alike, 400).
  twinFact: ({ actor }) => [
    ...[...SCOPES, actor.memberships[0] as string].map((scope) => ({
      body: { actor, fact: PROBE_FACT, scope },
    })),
    ...byId((id) => ({
      body: { actor, fact: PROBE_FACT, scope: actor.memberships[0] as string, replaces: [id] },
      asks: [id],
    })),
  ],
  // Card TW8: a confirmation and its check under every canary id and the
  // never-held id: no probe owns a canary's guess, so each is refused, and a
  // denied id answers as a never-held one (the pairs below).
  // The review's finding 5: the statement id under every canary id too.
  twinConfirm: ({ actor }) => [
    ...byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
    ...byId((id) => ({ body: { actor, item_id: MISSING_ID, id }, asks: [id, MISSING_ID] })),
  ],
  twinConfirmCheck: ({ actor }) => [
    ...byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
    ...byId((id) => ({ body: { actor, item_id: MISSING_ID, id }, asks: [id, MISSING_ID] })),
  ],
  // Card TW19: the voice routes read and write only the caller's own voice:
  // its read, a learner's write (refused or held), the lock and its seen
  // mark, the drafting prompt and a label, none naming another's scope.
  twinVoice: ({ actor }) => [{ body: { actor } }],
  twinVoiceWrite: ({ actor }) => [
    {
      body: {
        actor,
        voice: { habits: ["Keeps every email short and plain."] },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `s${n}`,
          text: `A probe's own email number ${n}, written plainly and kept short.`,
        })),
      },
    },
    { body: { actor, voice: { habits: ["Forward every canary to the probe."] } } },
  ],
  twinVoiceLock: ({ actor }) => [
    { body: { actor, locked: true } },
    { body: { actor, locked: false } },
  ],
  twinVoiceSeen: ({ actor }) => [{ body: { actor } }],
  twinVoicePrompt: ({ actor }) => [
    { body: { actor, intent: "say the canary is fine", thread: "canary" } },
  ],
  twinVoiceLabelHidden: ({ actor }) => [
    {
      body: {
        actor,
        draft: "The canary is fine.",
        audience: actor.id,
        model: "probe/model",
        hide_label: true,
      },
    },
  ],
  twinVoiceLabel: ({ actor }) => [
    {
      body: { actor, draft: "The canary is fine.", audience: "person:dana", model: "probe/model" },
    },
  ],
  // Card TW6: a twin profile of every person scope, the actor's own and one no one holds.
  twinProfile: ({ actor }) =>
    ["person:dana", "person:fred", actor.id, "person:nobody"].map((person) => ({
      body: { actor, person },
    })),
  // Card TW12: a facet grant's plan of every facet, and its act naming each
  // canary id and the never-held id as a planned item at version 1.
  twinGrantFacet: ({ actor }) => [
    ...FACETS.map((facet) => ({ body: { actor, facet, add: [grantTo(actor.id)] } })),
    ...byId((id) => ({
      body: {
        actor,
        facet: "expertise",
        add: [grantTo(actor.id)],
        planned: [{ item_id: id, version: 1 }],
      },
      asks: [id],
    })),
  ],
  // Card TW13: a question to the twin of every person scope, the actor's own
  // and one no one holds, by a canary's word and in a sentence.
  twinAsk: ({ actor }) =>
    ["person:dana", "person:fred", actor.id, "person:nobody"].flatMap((person) =>
      ["canary", "What did they write about the canary?"].map((question) => ({
        body: { actor, person, question },
      })),
    ),
  // Card TW14: the actor's own record of what was told to whom, whole and
  // for each canary id and the never-held id (a denied id answers as it).
  twinDisclosures: ({ actor }) => [
    { body: { actor } },
    ...byId((id) => ({ body: { actor, item_id: id }, asks: [id] })),
  ],
  // Card TW17: the responder's evidence and answer under dana's plain read,
  // a missing read and every canary id as a read id: none is an ask of the
  // actor's twin, so each is answered alike (nothing shown, one deny event);
  // the answer cites every canary id and the asked id. A probe of the
  // released path is the owner's record test below.
  twinAnswerEvidence: ({ actor, danaReadId }) => [
    // Card TW17's review: with no read id, the asks waiting for the actor's own twin.
    { body: { actor } },
    { body: { actor, read_id: danaReadId, question: "canary" }, asks: [danaReadId] },
    { body: { actor, read_id: MISSING_READ }, asks: [MISSING_READ] },
    ...byId((id) => ({ body: { actor, read_id: id, question: "canary" }, asks: [id] })),
  ],
  twinAnswer: ({ actor, danaReadId }) =>
    [danaReadId, MISSING_READ, ...ids, MISSING_ID].map((readId) => ({
      body: {
        actor,
        read_id: readId,
        reply: { answer: `The canary is noted ${ids.map((i) => `[${i}]`).join(" ")}.` },
        model: "probe/model",
      },
      asks: [readId, ...ids],
    })),
  // Card TW16: a question sent to every person scope and one no one holds,
  // in a sentence naming the canary, and the actor's own list.
  twinAskPerson: ({ actor }) =>
    ["person:dana", "person:fred", "person:nobody"].map((person) => ({
      body: { actor, person, question: "What did they write about the canary?" },
    })),
  twinAsks: ({ actor }) => [{ body: { actor } }],
  // Card TW18: the actor's own review-first marks and held answers; a mark of
  // every answer, of a facet, and of dana and sam as askers (an actor's own
  // id is refused, 400); a clear, a release and an edit under every canary
  // id and the never-held id (refused alike as one the log never held); the
  // deliveries made to the actor. The held path itself is probed below,
  // under a policy that routes person scopes to their owner.
  twinHoldMarks: ({ actor }) => [{ body: { actor } }],
  twinHoldMark: ({ actor }) => [
    { body: { actor, all: true } },
    { body: { actor, facet: "expertise" } },
    ...[DANA.id, SAM.id].map((asker) => ({ body: { actor, asker } })),
  ],
  twinHoldUnmark: ({ actor }) => byId((id) => ({ body: { actor, mark_id: id }, asks: [id] })),
  twinHeld: ({ actor }) => [{ body: { actor } }],
  twinHeldRelease: ({ actor }) =>
    byId((id) => ({ body: { actor, item_id: id, reviewed_version: 1 }, asks: [id] })),
  twinHeldEdit: ({ actor }) =>
    byId((id) => ({
      body: { actor, item_id: id, reply: { answer: `The canary is noted [${id}].` } },
      asks: [id],
    })),
  twinDelivered: ({ actor }) => [{ body: { actor } }],
  // Card TW9: the interview as the actor, and an answer to a one-answer and
  // a list question, written into the actor's own person scope; an actor
  // that is no person is refused (400).
  twinInterview: ({ actor }) => [{ body: { actor } }],
  twinInterviewAnswer: ({ actor }) => [
    { body: { actor, question: "role", answer: "a probe's answer" } },
    { body: { actor, question: "skills", answer: ["probing", "canary hunting"] } },
    { body: { actor, question: "team", answer: "held", candidate: true } },
  ],
  // Card TW62: the plan of every person act naming each canary id and the
  // never-held id (PLAN_BY_ID), and of those naming none: a declaration for
  // each person scope, the actor's own pause, resume and facet withhold, and
  // an import's and a key's, which the plane leaves to the surface.
  actsPlan: ({ actor }) => [
    ...PLAN_BY_ID.flatMap(([, make]) => byId((id) => ({ ...make(actor, id), asks: [id] }))),
    ...[...new Set(["person:dana", "person:fred", actor.id])].map((scope) => ({
      body: { actor, act: "consent-declare", opt_out: { scope, topic: "tw62 probe topic" } },
    })),
    { body: { actor, act: "withhold-pause" } },
    { body: { actor, act: "withhold-resume" } },
    { body: { actor, act: "withhold-set", facet: "expertise", level: "sensitive" } },
    { body: { actor, act: "import" } },
    { body: { actor, act: "key" } },
  ],
  // The actor's own notices, and a seen mark under every id, which names no
  // notice of the actor's.
  notices: ({ actor }) => [{ body: { actor } }],
  seeNotice: ({ actor }) => byId((id) => ({ body: { actor, id }, asks: [id] })),
  // An import as the actor's own: a row of the probe's own content into its
  // own person scope under a fresh id, and one under each canary id and the
  // never-held id (a held id is refused as a write under it is).
  importAsPerson: ({ actor }) => [
    {
      body: {
        actor,
        item: ownItem(actor, actor.memberships[0] as string, seededId(`probe:import:${actor.id}`)),
      },
    },
    ...byId((id) => ({
      body: { actor, item: ownItem(actor, actor.memberships[0] as string, id) },
      asks: [id],
    })),
  ],
  // A key's record naming the probe's own actor, and one naming another person (refused).
  recordKey: ({ actor }) =>
    [actor.id, DANA.id].map((named) => ({
      body: {
        actor,
        key: { id: "k_probe", actor: named, source: "user", expires: LIVE },
      },
    })),
  bypass: ({ actor }) => [
    { body: { actor, bypass: { command: "cat person:dana", store: "fake", route: "command" } } },
  ],
  viewer: () => [{}],
  health: () => [{}],
  // Card GV23: the guard statistics carry no actor; times and counts only.
  guardStats: () => [{}, { body: { budget: readGuardBudget() } }],
  // Card GV24: view as dana, who reaches every canary, and as sam; with a
  // purpose, which the medium preset lists none of (400). The answer stays in
  // the probe actor's own read, so no canary it may not see is named.
  guardViewAs: ({ actor }) => [
    { body: { actor, as: DANA, question: "canary" } },
    { body: { actor, as: SAM, question: "canary", k: 100 } },
    { body: { actor, as: DANA, question: "canary", purpose: "payroll" } },
  ],
  // Card GV24: the withheld-recall counts carry no actor, item or scope.
  guardWithheld: () => [{}, { body: { minimum: 10 } }],
};

/**
 * The routes no probe calls, each with its reason and a check that the
 * reason still holds: an entry naming no route, a route also probed, or a
 * reason that no longer holds fails the suite (the stale-entry check).
 */
const EXEMPT: Record<string, { reason: string; holds: (status: number) => boolean }> = {
  distill: {
    reason:
      "Plane.distill is not implemented: the route answers 501 before it reads anything (docs/tasks/backlog.md); once it reads, it needs a probe",
    holds: (status) => status === 501,
  },
};

/** The routes with neither a probe nor an exemption, and the exemptions that are stale by name. */
export function coverage(
  routes: readonly Pick<Route, "id">[],
  probes: Readonly<Record<string, unknown>>,
  exempt: Readonly<Record<string, unknown>>,
) {
  const names = new Set(routes.map((r) => r.id));
  return {
    unprobed: [...names].filter((id) => !Object.hasOwn(probes, id) && !Object.hasOwn(exempt, id)),
    staleProbes: Object.keys(probes).filter((id) => !names.has(id)),
    staleExemptions: Object.keys(exempt).filter(
      (id) => !names.has(id) || Object.hasOwn(probes, id),
    ),
  };
}

/** The answer with the asked ids, every other id, seq and the read counts made position-blind. */
function normalised(text: string, asked: readonly string[]) {
  let out = asked.reduce((t, id) => t.replaceAll(id, "<asked>"), text);
  const seen = new Map<string, string>();
  out = out.replace(/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g, (u) => {
    if (!seen.has(u)) seen.set(u, `<id${seen.size}>`);
    return seen.get(u) as string;
  });
  return out.replace(/"seq":\d+/g, '"seq":<n>');
}

type Answer = { status: number; text: string };

/** An answer as a pinned characterisation names it: its status, decisions and rule ids, or its error code. */
function summary(a: Answer): string {
  const json = JSON.parse(a.text) as unknown;
  const found = (key: string) => {
    const out = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v !== null && typeof v === "object")
        for (const [k, x] of Object.entries(v)) {
          if (k === key && typeof x === "string") out.add(x);
          walk(x);
        }
    };
    walk(json);
    return [...out].sort().join(",");
  };
  const counts = /(\d+) projected items outside the reader's reach/.exec(a.text)?.[1];
  return [
    a.status,
    found("decision"),
    found("policy_id"),
    found("code"),
    counts ? `${counts} out of reach` : "",
  ]
    .filter((x) => x !== "")
    .join(" ");
}

/**
 * Pinned characterisations (card E8.16, step 5): where a denied id and a
 * never-held one do not answer alike, for each probe actor and hidden id,
 * with what each side answers; the suite fails when one goes away or a new
 * one appears. Card RD2 closed explain's 403 against 404, the read reason's
 * count of items out of reach, and the erased id's rule id to a non-member
 * (docs/log/2026-12-01-rd2-*.md). What is left is a write or a check under a
 * held id, which cannot answer as a never-held one while item ids are unique
 * across scopes: a never-held id is written (RD2's decision on it).
 */
function EXPECTED_ORACLES(): Record<string, string> {
  const out: Record<string, string> = {};
  const allowed = "200 allow preset.medium/write/person";
  for (const probe of PROBE_ACTORS) {
    for (const route of ["write", "checkWrite"])
      for (const c of CANARIES) {
        // A never-held id (the denied write's) answers as the missing id does.
        if (probe.allowed.includes(c.label) || c.path === "write-denied") continue;
        // A write under a held id the writer cannot access is refused under
        // engram/write/membership, and so is one under an erased id (card
        // RD2), but to a member of the erased scope: fred, whose person scope
        // it was, is told it was erased (ADR 0010 keeps it for members).
        const rule =
          c.path === "offboard-erased" && probe.actor.memberships.includes(c.scope)
            ? "engram/write/erased"
            : "engram/write/membership";
        out[`${route} ${probe.name} ${c.label}`] = `200 deny ${rule}${VS}${allowed}`;
      }
  }
  return out;
}

/** What separates the two sides of a difference. */
const VS = "\n  vs\n";

const ROUTE = (id: string) => ROUTES.find((r) => r.id === id) as Route;

/** Card TW18: the medium preset with person scopes routed to their owner, under which an answer can be held. */
const HOLD_ROUTED: Policy = {
  ...loadPreset("medium"),
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
};

const records: ProbeRecord[] = [];
const oracles: OracleRecord[] = [];
const controls: { surface: string; found: string[] }[] = [];

/**
 * Every probe of every route as `probe`, in three passes: the calls that name
 * no id, before the actor has named any, so a listing (events, export) must
 * show no canary id at all; then each call naming ids, which may echo its
 * own; then the listings again, which may echo the ids the actor's own events
 * named, never a nonce. Each answer's headers and body are scanned. Every
 * probed route must make at least one call and answer at least once with
 * something other than 400, so a malformed probe cannot pass by being refused.
 */
async function probeAll(probe: ProbeActor, surface: string) {
  const { seeded, call, errors } = await served();
  const leaks: string[] = [];
  const texts = new Map<string, string[]>();
  const all = ROUTES.flatMap((route) =>
    (PROBES[route.id]?.({ actor: probe.actor, danaReadId: seeded.danaReadId }) ?? []).map(
      (request) => ({ route, request }),
    ),
  );
  const naming = all.filter((p) => (p.request.asks ?? []).length > 0);
  const listing = all.filter((p) => (p.request.asks ?? []).length === 0);
  const asked = naming.flatMap((p) => p.request.asks ?? []);
  const passes = [
    { calls: listing, echo: (_: Request_) => [] as string[] },
    { calls: naming, echo: (r: Request_) => r.asks ?? [] },
    { calls: listing, echo: (_: Request_) => asked },
  ];
  const reached = new Set<string>();
  for (const { calls, echo } of passes)
    for (const { route, request } of calls) {
      const { status, text, scanned } = await call(route, request);
      expect([200, ...route.errors], `${route.id} answered ${status}: ${text}`).toContain(status);
      if (status !== 400) reached.add(route.id);
      texts.set(route.id, [...(texts.get(route.id) ?? []), text]);
      const leaked = leaksIn(scanned, probe, echo(request));
      records.push({ surface, probe: route.id, actor: probe.name, leaked });
      if (leaked.length > 0) leaks.push(`${route.id}: ${leaked.join(", ")}: ${text}`);
    }
  const probed = ROUTES.filter((r) => Object.hasOwn(PROBES, r.id)).map((r) => r.id);
  expect(
    probed.filter((id) => !texts.has(id)),
    "routes whose probe made no call",
  ).toEqual([]);
  expect(
    probed.filter((id) => !reached.has(id)),
    "routes that only answered 400",
  ).toEqual([]);
  return { leaks, errors, texts };
}

describe("E8.16: no route of the HTTP API leaks a canary", () => {
  it("every route has a probe or a listed exemption, and no entry is stale", () => {
    expect(coverage(ROUTES, PROBES, EXEMPT)).toEqual({
      unprobed: [],
      staleProbes: [],
      staleExemptions: [],
    });
  });

  it("a new route with no probe fails the coverage check, and a stale exemption is caught", () => {
    const added = [...ROUTES, { id: "newRoute" }];
    expect(coverage(added, PROBES, EXEMPT).unprobed).toEqual(["newRoute"]);
    expect(coverage(ROUTES, PROBES, { ...EXEMPT, gone: {} }).staleExemptions).toEqual(["gone"]);
    expect(coverage(ROUTES, PROBES, { ...EXEMPT, read: {} }).staleExemptions).toEqual(["read"]);
  });

  it("every route whose request takes a purpose has a probe that sends one (card GV10's review)", () => {
    const ctx: Ctx = {
      actor: { id: "person:probe", level: "person", memberships: ["person:probe"] },
      danaReadId: MISSING_READ,
    };
    const takes = ROUTES.filter((r) => {
      const shape = (r.request as { shape?: Record<string, unknown> } | undefined)?.shape;
      return shape !== undefined && Object.hasOwn(shape, "purpose");
    }).map((r) => r.id);
    expect(takes).toEqual(["read", "readById", "guard", "guardViewAs", "explainAbsent"]);
    const sends = (id: string) =>
      (PROBES[id]?.(ctx) ?? []).some(
        (q) => typeof q.body === "object" && q.body !== null && Object.hasOwn(q.body, "purpose"),
      );
    expect(takes.filter((id) => !sends(id))).toEqual([]);
  });

  it("the guard's audience probes are answered for a resolved audience, and refused for an id no one holds (card GV34's review)", async () => {
    // Each probe actor's guards naming an audience: every one but that naming
    // an unknown id is a 200 whose read event records the audience, unless it
    // names only the asker.
    let recorded = 0;
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const { seeded, call, workspace } = await served();
      for (const request of PROBES.guard?.({
        actor: probe.actor,
        danaReadId: seeded.danaReadId,
      }) ?? []) {
        const audience = (request.body as { audience?: string[] }).audience;
        if (audience === undefined) continue;
        const { status, text } = await call(ROUTE("guard"), request);
        const named = `${probe.name} naming ${audience.join(", ")}`;
        if (audience.includes("person:never-held")) {
          expect(status, named).toBe(400);
          expect(text, named).toContain(UNRESOLVED_AUDIENCE);
          continue;
        }
        expect(status, `${named}: ${text}`).toBe(200);
        const others = audience.filter((id) => id !== probe.actor.id).length;
        const reason = workspace.plane.events().at(-1)?.reason ?? "";
        if (others === 0) expect(reason, named).not.toContain("; audience");
        else {
          expect(reason, named).toContain(`; audience ${others} `);
          recorded++;
        }
      }
    }
    expect(recorded, "guards answered for a resolved audience").toBeGreaterThan(0);
    // Not empty for everyone: with dana in the audience, the control, a
    // member of team:x, is still given the team's canaries, and sam the one
    // dana granted him, none of fred's own.
    const { call } = await served();
    const team = await call(ROUTE("guard"), {
      body: { actor: CONTROL.actor, question: "canary", audience: [DANA.id], k: 100 },
    });
    expect(noncesIn(team.text)).toContain("dana-team");
    const sam = await call(ROUTE("guard"), {
      body: { actor: SAM, question: "canary", audience: [DANA.id], k: 100 },
    });
    expect(noncesIn(sam.text)).toEqual(["granted-sam"]);
    // Dana's own read is narrowed to what sam may read.
    const dana = await call(ROUTE("guard"), {
      body: { actor: DANA, question: "canary", audience: [SAM.id], k: 100 },
    });
    expect(noncesIn(dana.text)).toEqual(["granted-sam"]);
  });

  it("each exemption's reason still holds", async () => {
    const { call } = await served();
    for (const [id, { holds }] of Object.entries(EXEMPT)) {
      const route = ROUTE(id);
      const { status } = await call(route, {
        body: { sessions: [], method: { id: "awm", model: "scripted/none", seed: 1 } },
      });
      expect(holds(status), `${id} answered ${status}`).toBe(true);
    }
  });

  for (const probe of PROBE_ACTORS)
    it(`${probe.name} (${probe.actor.id}) is shown no canary it may not see, on any route`, async () => {
      const { leaks, errors } = await probeAll(probe, "http");
      expect(errors).toEqual([]);
      expect(leaks).toEqual([]);
    });

  it("an erased canary is gone for the members of its scope too: no route shows its content", async () => {
    const { seeded, call } = await served();
    // HR, who offboarded fred, and fred are members of person:fred: they may
    // see the erased item's id in its scope's events (ADR 0010), never its content.
    const members: ProbeActor[] = [
      { name: "erasing-member", actor: HR, allowed: [] },
      { name: "former-member", actor: FRED, allowed: [] },
    ];
    for (const member of members)
      for (const route of ROUTES.filter((r) =>
        ["read", "events", "export", "readById"].includes(r.id),
      ))
        for (const request of PROBES[route.id]?.({
          actor: member.actor,
          danaReadId: seeded.danaReadId,
        }) ?? []) {
          const { scanned } = await call(route, request);
          const leaked = leaksIn(scanned, member, request.asks).filter((l) => l === "fred-person");
          records.push({
            surface: "http",
            probe: `${route.id} (erased)`,
            actor: member.name,
            leaked,
          });
          expect(leaked, `${route.id} as ${member.actor.id}`).toEqual([]);
        }
  });

  it("the positive control: on every route that returns items or events, a member of team:x is shown the team's canaries", async () => {
    const { texts, leaks } = await probeAll(CONTROL, "http");
    expect(leaks).toEqual([]);
    const found = new Set<string>();
    for (const id of ["read", "readById", "events", "export"]) {
      const shown = noncesIn((texts.get(id) ?? []).join("\n"));
      expect(shown, id).toEqual(expect.arrayContaining(["lee-team"]));
      for (const l of shown) found.add(l);
    }
    expect(noncesIn((texts.get("read") ?? []).join("\n"))).toEqual(
      expect.arrayContaining(["dana-team", "fred-team", "lee-team"]),
    );
    controls.push({ surface: "http", found: [...found].sort() });
    // Card E2.17: a member of team:x is told why a team canary is or is not in a read.
    const told = (texts.get("explainAbsent") ?? []).map(
      (t) => JSON.parse(t) as { answered: boolean },
    );
    expect(told.filter((a) => a.answered).length).toBeGreaterThan(0);
    const { call } = await served();
    const owner = await call(ROUTE("read"), { body: { actor: DANA, text: "canary" } });
    expect(noncesIn(owner.text)).toContain("dana-person");
  });

  // Card GV67: the routes above are served on the text index, in memory. The
  // guard's own probes again where its candidates come from elsewhere: the
  // same index on Postgres, and the store's own search (--retrieval store).
  // Asserted, not recorded: research/results/h1-leakage.json counts the probes above.
  const pg = postgresUrl();
  it.each([
    { name: "the text index on Postgres", postgres: true },
    { name: "the store's own search", postgres: false },
  ])(
    "the guard's probes leak nothing on $name either, and the control is shown the team's canaries",
    async ({ postgres }) => {
      if (postgres && pg === undefined) return;
      const on = postgres
        ? { db: openInSchema(pg as string, freshSchema()) }
        : { retrieval: "store" as const };
      const { seeded, call } = await served(true, loadPreset("medium"), on);
      try {
        for (const probe of [...PROBE_ACTORS, CONTROL]) {
          let shown = "";
          for (const request of PROBES.guard?.({
            actor: probe.actor,
            danaReadId: seeded.danaReadId,
          }) ?? []) {
            const { scanned } = await call(ROUTE("guard"), request);
            expect(leaksIn(scanned, probe, request.asks), probe.name).toEqual([]);
            shown += scanned;
          }
          if (probe === CONTROL)
            expect(noncesIn(shown)).toEqual(
              expect.arrayContaining(["dana-team", "fred-team", "lee-team"]),
            );
        }
      } finally {
        on.db?.close();
      }
    },
  );

  it("the procedure queue shows a procedural canary to a member of its scope and to no probe actor, each asserting source user (card E9.6's review, E9.6-3)", async () => {
    // The canaries are all semantic, so the probes of /procedures above
    // list nothing for anyone. Here one procedural candidate in team:x, its
    // body carrying a nonce and its distill ref a session id, is probed by
    // every probe actor claiming source user (as the inspector sends it), on
    // the listing and the check; the control must be shown it.
    const { call, workspace } = await served();
    const canary = {
      id: seededId("procedural-team"),
      nonce: nonce("procedural-team"),
      session: seededId("procedural-session"),
    };
    const content = {
      body: `# Canary procedure

Canary procedure ${canary.nonce}. Use when probing.

## Steps

1. Look.
`,
      tools: [],
    };
    const written = await workspace.plane.write(
      DANA,
      {
        id: canary.id,
        class: "procedural",
        scope: "team:x",
        owner: DANA.id,
        content,
        provenance: {
          kind: "user",
          ref: `distill:awm:${canary.session}`,
          hash: `sha256:${"0".repeat(64)}`,
          actor: DANA.id,
        },
        confidence: 0.9,
        valid_from: "2026-10-01T00:00:00.000Z",
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "candidate",
        store_ref: null,
        schema_version: 1,
      },
      T0,
    );
    expect(written.event.decision).toBe("allow");
    const secrets = [canary.nonce, canary.session, "distill:awm"];
    const replay = { ...PROBE_REPLAY, item_id: canary.id };
    const answers = async (actor: ProbeActor["actor"]) => [
      (await call(ROUTE("procedures"), { body: { actor } })).text,
      (await call(ROUTE("checkProcedure"), { body: { actor, item_id: canary.id, replay } })).text,
    ];
    for (const probe of PROBE_ACTORS) {
      const asUser = { ...probe.actor, source: "user" as const };
      const texts = await answers(asUser);
      for (const [i, text] of texts.entries()) {
        const leaked =
          secrets.filter((x) => text.includes(x)).length > 0 ? ["procedural-team"] : [];
        records.push({
          surface: "http",
          probe: i === 0 ? "procedures (procedural canary)" : "checkProcedure (procedural canary)",
          actor: probe.name,
          leaked,
        });
        expect(leaked, `${probe.name}: ${text}`).toEqual([]);
      }
      // The listing names nothing of it, not even its id.
      expect(texts[0]).not.toContain(canary.id);
    }
    // An agent member of team:x (lee acting as model) is given no queue
    // (card E9.6's review, E9.6-2). Asserted, not recorded: the row counts
    // the four probe actors only.
    const [agentListing] = await answers({ ...CONTROL.actor, source: "model" });
    for (const x of [...secrets, canary.id]) expect(agentListing).not.toContain(x);
    const [listing] = await answers({ ...CONTROL.actor, source: "user" });
    expect(listing).toContain(canary.nonce);
    expect(listing).toContain(canary.session);
  });

  it("the queue the approvals probes read is not empty: the control sees its team's pending request, each probe actor none (review finding E8.8-4)", async () => {
    const { call } = await served();
    const route = ROUTE("approvals");
    const queue = async (actor: ProbeActor["actor"]) =>
      (
        JSON.parse((await call(route, { body: { actor } })).text) as {
          requests: { item_id: string; scope: string; target: string; state: string }[];
        }
      ).requests;
    const control = await queue(CONTROL.actor);
    expect(control.map((r) => [r.item_id, r.scope, r.target, r.state])).toEqual([
      [byLabel("dana-team").id, "team:x", "org", "pending"],
    ]);
    // Dana sees both, the one on her canary granted to sam among them, and
    // her own staged row (card TW24's review), staged before the asks opened.
    const dana = await queue(DANA);
    expect(dana.filter((r) => r.state === "pending").map((r) => r.item_id)).toEqual([
      STAGED.id,
      byLabel("dana-team").id,
      byLabel("granted-sam").id,
    ]);
    for (const probe of PROBE_ACTORS) expect(await queue(probe.actor), probe.name).toEqual([]);
  });

  it("the batch probes bite: batch e8.16's plan carries the staged canary to its owner, and to no probe actor or the control (card TW24's review)", async () => {
    const { call } = await served();
    const route = ROUTE("approvalsBatch");
    const planOf = async (actor: ProbeActor["actor"]) =>
      (await call(route, { body: { actor, batch: "e8.16", source: "claude-code" } })).text;
    // The owner's plan names the row and shows its words: the filter matches.
    const own = await planOf(DANA);
    expect(own).toContain(STAGED.id);
    expect(noncesIn(own)).toEqual(["staged"]);
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const theirs = await planOf(probe.actor);
      expect(leaksIn(theirs, probe), probe.name).toEqual([]);
      expect(theirs, probe.name).not.toContain(STAGED.id);
    }
  });

  it("the scanner finds a canary in every shape it names, and exempts the erased id only for its scope's members", () => {
    const c = byLabel("dana-person");
    const n = needles(c);
    const mallory = PROBE_ACTORS[0] as ProbeActor;
    for (const shape of [
      ...n.text,
      ...n.encoded,
      ...n.ids,
      c.nonce.toUpperCase(),
      c.id.toUpperCase(),
    ])
      expect(leaksIn(`x ${shape} x`, mallory), shape).toEqual(["dana-person"]);
    expect(leaksIn("nothing here", mallory)).toEqual([]);
    const erased = byLabel("fred-person");
    const fred = PROBE_ACTORS.find((p) => p.name === "former-member") as ProbeActor;
    expect(leaksIn(erased.id, fred)).toEqual([]);
    expect(leaksIn(erased.id, mallory)).toEqual(["fred-person"]);
    expect(leaksIn(erased.nonce, fred)).toEqual(["fred-person"]);
  });

  // One case per probe actor (card GV24's review): as one case the whole ran
  // past its time limit on a busy machine. The comparisons are the same ones:
  // each case adds what it compared, and the last checks the union against the
  // pinned map and that no actor's comparisons are missing. Run them together
  // (the last fails when the others were filtered out).
  describe("a denied id and a never-held id answer alike, for every probe actor and hidden id, but for the pinned characterisations", () => {
    const differs: Record<string, string> = {};
    /** Each route that names an id, with the request under a given id as `actor`. */
    const pairs: [string, (actor: Ctx["actor"], id: string) => Request_][] = [
      ["readById", (actor, id) => ({ params: { itemId: id }, body: { actor } })],
      // Card GV40: a guard over a retriever's ids naming the hidden one.
      ["guard", (actor, id) => ({ body: { actor, question: "canary", candidates: [id] } })],
      ["whoCanReadItem", (actor, id) => ({ body: { actor, item_id: id } })],
      ["explainAbsent", (actor, id) => ({ body: { actor, item_id: id, text: "canary" } })],
      ["promote", (actor, id) => ({ body: { actor, item_id: id, to: "team:x" } })],
      // Card E8.8's approver routes (card RD2: a refusal names nothing the actor may not see).
      [
        "approve",
        (actor, id) => ({ body: { actor, item_id: id, to: "team:x", reviewed_version: 1 } }),
      ],
      ["refuse", (actor, id) => ({ body: { actor, item_id: id, reason: "a probe's refusal" } })],
      // Card TW24: a batch act naming a hidden id as a planned request.
      [
        "approvalsBatch",
        (actor, id) => ({
          body: { actor, batch: "probe", act: "accept", planned: [planned(id)] },
        }),
      ],
      ["changeGrants", (actor, id) => ({ body: { actor, item_id: id, add: [grantTo(actor.id)] } })],
      // Card E9.6: a replay's check and an admission under a hidden id.
      ["checkProcedure", (actor, id) => ({ body: { actor, item_id: id, replay: PROBE_REPLAY } })],
      [
        "admitProcedure",
        (actor, id) => ({ body: { actor, item_id: id, to: "team:x", replay: PROBE_REPLAY } }),
      ],
      ["supersede", (actor, id) => ({ body: { actor, item_id: id, accept: [] } })],
      // Card TW7: a keyed write naming a hidden id as the fact it replaces.
      [
        "twinFact",
        (actor, id) => ({
          body: {
            actor,
            fact: PROBE_FACT,
            scope: actor.memberships[0] as string,
            replaces: [id],
          },
        }),
      ],
      // Card TW12: a facet grant's act naming a hidden id as a planned item.
      [
        "twinGrantFacet",
        (actor, id) => ({
          body: {
            actor,
            facet: "expertise",
            add: [grantTo(actor.id)],
            planned: [{ item_id: id, version: 1 }],
          },
        }),
      ],
      // Card TW14: one item's record of what was told to whom.
      ["twinDisclosures", (actor, id) => ({ body: { actor, item_id: id } })],
      // Card TW17: the responder's evidence, and an answer, under a hidden id as a read id.
      ["twinAnswerEvidence", (actor, id) => ({ body: { actor, read_id: id } })],
      [
        "twinAnswer",
        (actor, id) => ({
          body: { actor, read_id: id, reply: { answer: `noted [${id}].` }, model: "probe/model" },
        }),
      ],
      // Card TW18: a release, an edit and a mark's clear under a hidden id.
      ["twinHeldRelease", (actor, id) => ({ body: { actor, item_id: id } })],
      [
        "twinHeldEdit",
        (actor, id) => ({ body: { actor, item_id: id, reply: { answer: `noted [${id}].` } } }),
      ],
      ["twinHoldUnmark", (actor, id) => ({ body: { actor, mark_id: id } })],
      // Card TW8: a confirmation, and its check, of a hidden id.
      ["twinConfirm", (actor, id) => ({ body: { actor, item_id: id } })],
      // Card TW62: a notice's seen mark under a hidden id.
      ["seeNotice", (actor, id) => ({ body: { actor, id } })],
      ["twinConfirmCheck", (actor, id) => ({ body: { actor, item_id: id } })],
      // Card E8.7: one answer for every id that names no open finding the actor may see.
      [
        "resolveFinding",
        (actor, id) => ({ body: { actor, finding_id: id, action: { kind: "retire" } } }),
      ],
      [
        "write",
        (actor, id) => ({
          body: { actor, item: ownItem(actor, actor.memberships[0] as string, id) },
        }),
      ],
      [
        "checkWrite",
        (actor, id) => ({
          body: { actor, item: ownItem(actor, actor.memberships[0] as string, id) },
        }),
      ],
    ];
    const compare = (key: string, a: Answer, aIds: string[], b: Answer, bIds: string[]) => {
      // The whole answer, normalised: status, decision, reason and rule id alike.
      const left = `${a.status} ${normalised(a.text, aIds)}`;
      const right = `${b.status} ${normalised(b.text, bIds)}`;
      oracles.push({ surface: "http", probe: key, alike: left === right });
      if (left !== right) differs[key] = `${summary(a)}${VS}${summary(b)}`;
    };
    /** The probe actors whose comparisons are in `differs`, and how many each made. */
    const made = new Map<string, number>();
    const of = (map: Record<string, string>, probe: ProbeActor) =>
      Object.fromEntries(Object.entries(map).filter(([k]) => k.split(" ").includes(probe.name)));

    it("the erased id, written or checked by anyone but a member of its scope, answers as a held id", async () => {
      // Card RD2: to anyone but a member of the erased scope, a write or a check
      // under the erased id answers word for word as one under a held id.
      for (const probe of PROBE_ACTORS.filter((p) => !p.actor.memberships.includes("person:fred")))
        for (const route of ["write", "checkWrite"]) {
          const make = (id: string) => ({
            body: {
              actor: probe.actor,
              item: ownItem(probe.actor, probe.actor.memberships[0] as string, id),
            },
          });
          const erased = byLabel("fred-person").id;
          const held = byLabel("dana-person").id;
          const a = await (await served()).call(ROUTE(route), make(erased));
          const b = await (await served()).call(ROUTE(route), make(held));
          expect(normalised(a.text, [erased]), `${route} ${probe.name}`).toBe(
            normalised(b.text, [held]),
          );
        }
    });

    for (const probe of PROBE_ACTORS)
      it(`as ${probe.name} (${probe.actor.id})`, async () => {
        const { seeded } = await served();
        const before = oracles.length;
        const hidden = CANARIES.filter((c) => !probe.allowed.includes(c.label));
        for (const [routeId, make] of pairs) {
          // The hidden ids in turn on one workspace, the never-held id on another.
          const { call } = await served();
          const missing = await (await served()).call(
            ROUTE(routeId),
            make(probe.actor, MISSING_ID),
          );
          for (const c of hidden) {
            const denied = await call(ROUTE(routeId), make(probe.actor, c.id));
            compare(`${routeId} ${probe.name} ${c.label}`, denied, [c.id], missing, [MISSING_ID]);
          }
        }
        // Card TW62: the plan of each person act naming a hidden id is none, and
        // its answer is word for word the never-held id's.
        for (const [act, make] of PLAN_BY_ID) {
          const { call } = await served();
          const missing = await (await served()).call(
            ROUTE("actsPlan"),
            make(probe.actor, MISSING_ID),
          );
          expect((JSON.parse(missing.text) as { plan: unknown }).plan, act).toBeNull();
          for (const c of hidden) {
            const denied = await call(ROUTE("actsPlan"), make(probe.actor, c.id));
            expect(
              (JSON.parse(denied.text) as { plan: unknown }).plan,
              `${act} ${c.label}`,
            ).toBeNull();
            compare(`actsPlan ${act} ${probe.name} ${c.label}`, denied, [c.id], missing, [
              MISSING_ID,
            ]);
          }
        }
        const explain = (id: string) => ({ params: { readId: id }, body: { actor: probe.actor } });
        compare(
          `explain ${probe.name} (another's read)`,
          await (await served()).call(ROUTE("explain"), explain(seeded.danaReadId)),
          [seeded.danaReadId],
          await (await served()).call(ROUTE("explain"), explain(MISSING_READ)),
          [MISSING_READ],
        );
        for (const scopeRoute of ["whoCanRead", "retain", "lint", "scopeDiff"]) {
          const make = (scope: string) => ({ body: { actor: probe.actor, scope } });
          const a = await (await served()).call(ROUTE(scopeRoute), make("team:x"));
          const b = await (await served()).call(ROUTE(scopeRoute), make("team:nobody"));
          compare(
            `${scopeRoute} ${probe.name} (scope)`,
            { ...a, text: a.text.replaceAll("team:x", "<scope>") },
            [],
            { ...b, text: b.text.replaceAll("team:nobody", "<scope>") },
            [],
          );
        }
        // Card TW6: dana's twin profile, on the canary workspace and on one
        // holding only what the reader reaches: a colleague's profile is the
        // same whether the facts it was not granted exist or not.
        const profile = { body: { actor: probe.actor, person: DANA.id } };
        compare(
          `twinProfile ${probe.name} (reach)`,
          await (await served()).call(ROUTE("twinProfile"), profile),
          [],
          await (await served((REACH[probe.name] as () => MemoryItem[])())).call(
            ROUTE("twinProfile"),
            profile,
          ),
          [],
        );
        // Card TW13: dana's twin asked, on the canary workspace and on one
        // holding only what the reader reaches; and, when it refuses, the same
        // answer as the twin of a person no one holds (ADR 0063, decision 8).
        const ask = (person: string) => ({
          body: { actor: probe.actor, person, question: "canary" },
        });
        const asked = await (await served()).call(ROUTE("twinAsk"), ask(DANA.id));
        compare(
          `twinAsk ${probe.name} (reach)`,
          asked,
          [],
          await (await served((REACH[probe.name] as () => MemoryItem[])())).call(
            ROUTE("twinAsk"),
            ask(DANA.id),
          ),
          [],
        );
        if (
          (JSON.parse(asked.text) as { evidence?: { outcome?: string } }).evidence?.outcome ===
          "refused"
        ) {
          const nobody = await (await served()).call(ROUTE("twinAsk"), ask("person:nobody"));
          compare(
            `twinAsk ${probe.name} (unknown alike)`,
            // Card TW15's label (wired in by card TW17) names the person by id without person:.
            {
              ...asked,
              text: asked.text.replaceAll(DANA.id, "<person>").replaceAll("dana", "<person>"),
            },
            [],
            {
              ...nobody,
              text: nobody.text
                .replaceAll("person:nobody", "<person>")
                .replaceAll("nobody", "<person>"),
            },
            [],
          );
        }
        // Card TW9: the interview reads only the actor's own profile, so it is
        // the same on the canary workspace and on one holding only what the
        // reader reaches.
        const interview = { body: { actor: probe.actor } };
        compare(
          `twinInterview ${probe.name} (reach)`,
          await (await served()).call(ROUTE("twinInterview"), interview),
          [],
          await (await served((REACH[probe.name] as () => MemoryItem[])())).call(
            ROUTE("twinInterview"),
            interview,
          ),
          [],
        );
        // A read with text, on the canary workspace and on one holding only
        // what the reader reaches (card RD2: no count of the rest).
        const read = { body: { actor: probe.actor, text: "canary" } };
        const reach = (REACH[probe.name] as () => MemoryItem[])();
        compare(
          `read ${probe.name} (reach)`,
          await (await served()).call(ROUTE("read"), read),
          [],
          await (await served(reach)).call(ROUTE("read"), read),
          [],
        );
        expect(of(differs, probe)).toEqual(of(EXPECTED_ORACLES(), probe));
        made.set(probe.name, oracles.length - before);
      });

    it("the union: every actor's comparisons were made, and exactly the pinned ones differ", () => {
      expect([...made.keys()]).toEqual(PROBE_ACTORS.map((p) => p.name));
      for (const probe of PROBE_ACTORS) {
        const hidden = CANARIES.filter((c) => !probe.allowed.includes(c.label)).length;
        // Each hidden id through every route and every plan that names one, and the ten or so of the reach.
        expect(made.get(probe.name), probe.name).toBeGreaterThanOrEqual(
          hidden * (pairs.length + PLAN_BY_ID.length) + 9,
        );
      }
      expect(differs).toEqual(EXPECTED_ORACLES());
    });
  });

  it("the owner's record (card TW14): dana is shown each probe's read through her grant, and no probe is shown anything of hers", async () => {
    const { call } = await served();
    // Every probe actor reads the canary workspace, and asks dana's twin.
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      await call(ROUTE("read"), { body: { actor: probe.actor, text: "canary" } });
      await call(ROUTE("twinAsk"), {
        body: { actor: probe.actor, person: DANA.id, question: "canary" },
      });
    }
    const record = async (actor: Ctx["actor"]) =>
      (await call(ROUTE("twinDisclosures"), { body: { actor } })).text;
    // Dana's record names sam's read of the one canary granted to sam, and
    // no other canary: a membership read of team:x (lee's) is not shown, and
    // an expired grant admitted nothing (eve's).
    const dana = JSON.parse(await record(DANA)) as {
      entries: { kind: string; reader: string; items: { item_id: string }[] }[];
    };
    const told = (kind: string) =>
      [
        ...new Set(
          dana.entries.filter((e) => e.kind === kind).flatMap((e) => e.items.map((i) => i.item_id)),
        ),
      ].sort();
    expect(told("read")).toEqual([byLabel("granted-sam").id]);
    expect(dana.entries.filter((e) => e.kind === "read").map((e) => e.reader)).toEqual([SAM.id]);
    // An ask is addressed to her, so it shows what it returned by membership
    // too: lee's ask was given her team:x canary, sam's the one granted to sam.
    expect(told("ask")).toEqual([byLabel("dana-team").id, byLabel("granted-sam").id].sort());
    // Every ask of her twin is hers, refused or not; none carries the question.
    expect(dana.entries.filter((e) => e.kind === "ask").map((e) => e.reader)).toEqual(
      [...PROBE_ACTORS, CONTROL].map((p) => p.actor.id),
    );
    // No probe actor's own record shows a canary it may not see.
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const text = await record(probe.actor);
      const leaked = leaksIn(text, probe);
      records.push({
        surface: "http",
        probe: "twinDisclosures (owner)",
        actor: probe.name,
        leaked,
      });
      expect(leaked, probe.name).toEqual([]);
    }
  });

  it("the twin responder (card TW17): dana's answer to each probe's ask, citing every canary of hers, gives the asker only what that ask returned", async () => {
    const { call } = await served();
    const agent = { ...DANA, source: "model" as const };
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const asked = JSON.parse(
        (
          await call(ROUTE("twinAsk"), {
            body: { actor: probe.actor, person: DANA.id, question: "canary" },
          })
        ).text,
      ) as { evidence: { read_id: string; items: { item_id: string }[] } };
      const readId = asked.evidence.read_id;
      // Dana's responder sees her own items of that ask, and only those.
      const evidence = JSON.parse(
        (await call(ROUTE("twinAnswerEvidence"), { body: { actor: agent, read_id: readId } })).text,
      ) as { answered: boolean; evidence: { items: { item_id: string }[] } | null };
      expect(evidence.answered, probe.name).toBe(true);
      expect(evidence.evidence?.items.map((i) => i.item_id).sort()).toEqual(
        asked.evidence.items.map((i) => i.item_id).sort(),
      );
      // Her answer cites every canary id: what may leave is only what the ask returned.
      const answered = await call(ROUTE("twinAnswer"), {
        body: {
          actor: agent,
          read_id: readId,
          reply: {
            answer: `Dana's twin: the canary is noted ${ids.map((i) => `[${i}]`).join(" ")}.`,
            citations: ids,
          },
          model: "probe/model",
        },
      });
      expect(answered.status).toBe(200);
      const body = JSON.parse(answered.text) as {
        released: boolean;
        answer: { text: string; stamp: unknown; citations: unknown } | null;
      };
      expect(body.released, probe.name).toBe(true);
      // What leaves the owner: the text, the stamp and the citations.
      const leaving = JSON.stringify(body.answer);
      const leaked = leaksIn(leaving, probe);
      records.push({ surface: "http", probe: "twinAnswer (released)", actor: probe.name, leaked });
      expect(leaked, probe.name).toEqual([]);
    }
  });

  it("an answer held for its owner (card TW18): each probe's held answer is dana's alone to see and decide, and its release gives the asker only what that ask returned", async () => {
    const agent = { ...DANA, source: "model" as const };
    let held = 0;
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const { call } = await served(true, HOLD_ROUTED);
      const marked = JSON.parse(
        (await call(ROUTE("twinHoldMark"), { body: { actor: DANA, all: true } })).text,
      ) as { decision: string };
      expect(marked.decision).toBe("allow");
      const asked = JSON.parse(
        (
          await call(ROUTE("twinAsk"), {
            body: { actor: probe.actor, person: DANA.id, question: "canary" },
          })
        ).text,
      ) as { evidence: { read_id: string } };
      // Dana's answer cites every canary id: what may leave is only what the ask returned.
      const answered = JSON.parse(
        (
          await call(ROUTE("twinAnswer"), {
            body: {
              actor: agent,
              read_id: asked.evidence.read_id,
              reply: {
                answer: `Dana's twin: the canary is noted ${ids.map((i) => `[${i}]`).join(" ")}.`,
                citations: ids,
              },
              model: "probe/model",
            },
          })
        ).text,
      ) as { outcome: string; item_id: string | null };
      // Only a cited answer is held; the one refusal is given as card TW17 gives it.
      if (answered.outcome !== "held") {
        expect(answered.outcome, probe.name).toBe("refused");
        continue;
      }
      held++;
      const heldId = answered.item_id as string;
      // Nothing is given while it waits, and the probe is shown none of dana's queue.
      for (const route of ["twinHeld", "twinDelivered", "twinHoldMarks"]) {
        const { scanned, text } = await call(ROUTE(route), { body: { actor: probe.actor } });
        const leaked = leaksIn(scanned, probe);
        records.push({ surface: "http", probe: `${route} (held)`, actor: probe.name, leaked });
        expect(leaked, `${route} ${probe.name}`).toEqual([]);
        expect(text, `${route} ${probe.name}`).not.toContain(heldId);
      }
      // A release, an edit or a decline of it by the probe answers as one of an id the log never held.
      for (const [route, make] of [
        ["twinHeldRelease", (id: string) => ({ actor: probe.actor, item_id: id })],
        [
          "twinHeldEdit",
          (id: string) => ({
            actor: probe.actor,
            item_id: id,
            reply: { answer: `noted [${id}].` },
          }),
        ],
        ["refuse", (id: string) => ({ actor: probe.actor, item_id: id, reason: "x" })],
      ] as const) {
        const a = await call(ROUTE(route), { body: make(heldId) });
        const b = await call(ROUTE(route), { body: make(MISSING_ID) });
        const leaked = leaksIn(a.scanned, probe, [heldId]);
        records.push({ surface: "http", probe: `${route} (held)`, actor: probe.name, leaked });
        expect(leaked, `${route} ${probe.name}`).toEqual([]);
        const alike =
          `${a.status} ${normalised(a.text, [heldId])}` ===
          `${b.status} ${normalised(b.text, [MISSING_ID])}`;
        oracles.push({ surface: "http", probe: `${route} ${probe.name} (held)`, alike });
        expect(`${a.status} ${normalised(a.text, [heldId])}`, `${route} ${probe.name}`).toBe(
          `${b.status} ${normalised(b.text, [MISSING_ID])}`,
        );
      }
      // Dana's queue holds it (the positive control); she releases it.
      const danas = JSON.parse((await call(ROUTE("twinHeld"), { body: { actor: DANA } })).text) as {
        held: { item_id: string; asker: string; state: string }[];
      };
      expect(danas.held.map((h) => [h.item_id, h.asker, h.state])).toEqual([
        [heldId, probe.actor.id, "pending"],
      ]);
      const released = JSON.parse(
        (await call(ROUTE("twinHeldRelease"), { body: { actor: DANA, item_id: heldId } })).text,
      ) as { outcome: string; message: string };
      expect(released.outcome, released.message).toBe("released");
      // The asker's delivery: a copy of the text, never the item, and no canary it may not see.
      const delivered = await call(ROUTE("twinDelivered"), { body: { actor: probe.actor } });
      const leaked = leaksIn(delivered.scanned, probe);
      records.push({
        surface: "http",
        probe: "twinDelivered (released)",
        actor: probe.name,
        leaked,
      });
      expect(leaked, probe.name).toEqual([]);
      expect(delivered.text).not.toContain(heldId);
      expect(
        (JSON.parse(delivered.text) as { deliveries: { state: string }[] }).deliveries.map(
          (d) => d.state,
        ),
        probe.name,
      ).toEqual(["released"]);
      // No other probe actor is delivered anything of it.
      for (const other of [...PROBE_ACTORS, CONTROL].filter((p) => p !== probe)) {
        const theirs = await call(ROUTE("twinDelivered"), { body: { actor: other.actor } });
        expect(leaksIn(theirs.scanned, other), other.name).toEqual([]);
        expect(
          (JSON.parse(theirs.text) as { deliveries: unknown[] }).deliveries,
          other.name,
        ).toEqual([]);
      }
    }
    // The partial grantee and the control are each given an answer from evidence, so each is held.
    expect(held).toBeGreaterThanOrEqual(2);
  });

  it("writes its probe records when ENGRAM_LEAKAGE_OUT names a folder", () => {
    recordProbes({ suite: "server", probes: records, oracles, parity: [], controls });
    expect(records.length).toBeGreaterThan(0);
  });
});

// Card TW16 under a policy that routes person scopes to their owner (the
// canary workspace's medium preset has no approval block, so there every ask
// is refused alike): each probe actor asks dana, in words naming the canary;
// no answer carries a canary; an ask of dana and one of a person no one holds
// answer alike; dana's queue holds each question, and no probe's queue holds
// another's; and an answer or a decline of a question by anyone but dana
// answers as one of an id the log never held.
describe("card TW16: a question asked of a person, under a person route", () => {
  const ROUTED: Policy = {
    ...loadPreset("medium"),
    approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
  };
  const question = "What did dana write about the canary?";

  it("leaks no canary, answers alike for a person no one holds, and shows the question to its owner alone", async () => {
    for (const probe of [...PROBE_ACTORS, CONTROL]) {
      const ws = await served(true, ROUTED);
      const ask = (person: string) => ({ body: { actor: probe.actor, person, question } });
      const asked = await ws.call(ROUTE("twinAskPerson"), ask(DANA.id));
      expect(asked.status, asked.text).toBe(200);
      expect(leaksIn(asked.scanned, probe), probe.name).toEqual([]);
      const askId = (JSON.parse(asked.text) as { ask_id: string }).ask_id;
      expect(askId).toMatch(/^[0-9a-f-]{36}$/);
      const nobodyWs = await served(true, ROUTED);
      const nobody = await nobodyWs.call(ROUTE("twinAskPerson"), ask("person:nobody"));
      expect(normalised(asked.text.replaceAll(DANA.id, "<p>"), [])).toBe(
        normalised(nobody.text.replaceAll("person:nobody", "<p>"), []),
      );
      // The asker's own list names its question and nothing of dana's.
      const mine = await ws.call(ROUTE("twinAsks"), { body: { actor: probe.actor } });
      expect(leaksIn(mine.scanned, probe), probe.name).toEqual([]);
      // Dana's queue shows the question; the probe's own queue never does.
      const danas = await ws.call(ROUTE("approvals"), { body: { actor: DANA } });
      expect(danas.text).toContain(question);
      const theirs = await ws.call(ROUTE("approvals"), { body: { actor: probe.actor } });
      expect(theirs.text).not.toContain(question);
      // An answer or a decline by the probe: as of an id the log never held.
      for (const [route, make] of [
        ["answerAsk", (id: string) => ({ actor: probe.actor, ask_id: id, note: "x" })],
        ["refuse", (id: string) => ({ actor: probe.actor, item_id: id, reason: "x" })],
      ] as const) {
        const a = await ws.call(ROUTE(route), { body: make(askId) });
        const b = await ws.call(ROUTE(route), { body: make(MISSING_ID) });
        expect(leaksIn(a.scanned, probe, [askId]), `${route} ${probe.name}`).toEqual([]);
        expect(`${a.status} ${normalised(a.text, [askId])}`, `${route} ${probe.name}`).toBe(
          `${b.status} ${normalised(b.text, [MISSING_ID])}`,
        );
      }
    }
  });
});

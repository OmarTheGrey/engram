// Card GV31: the kit of the noninterference property. For an asker A and two
// logs L1 and L2 that agree on everything A may read, every route of the
// route table, called by A with the same body in the same order, answers A
// alike outside the declared list (packages/server/src/disclosure.ts).
//
// The pair: both logs hold one shared history (A's own items, a colleague's
// items in a scope A belongs to, a grant to A live and one expired, an item
// not yet valid, A's own read), written with ids from one shared source. L2
// adds hidden operations by others, drawn at random, each placed before one
// of A's calls (hidden ops between A's calls are what a dense counter would
// reveal):
// - writes in scopes A does not reach (another person's scope, a team A is
//   not in), some granted to others;
// - an item granted to A and then withheld by its owner, and an owner who
//   pauses after granting A an item (card TW11: a withheld item is answered
//   as one never shared), and a twin fact granted to A that its owner's facet
//   withhold keeps back (card GV49's fix pass: a signed statement named it);
// - an item in a scope A belongs to whose level A's level may not read
//   (the read matrix denies it: a team-level A and a role scope under strict);
// - grant changes naming others, reads, denied writes, a promotion, a
//   retention sweep, a lint run and a consent opt-out by others, and an
//   offboarding of someone who shared nothing with A;
// - under the budget policy, items filling a scope's budget that A may write
//   to but not read (the write-side oracles: budgetRefusal, engram/write/erased).
// - under the clearance policy (card GV10, its fix pass), items above A's
//   clearance: a labelled item in a team A belongs to, a labelled item
//   granted to A, and an item in a category the policy does not declare,
//   each as out of A's reach as an item never written (ADR 0069, decision 4).
//
// The ids and clock of A's own calls come from a source keyed by A's calls:
// call i runs at T0 + i seconds and draws its ids from its own sequence, so
// they are equal in both logs whatever the hidden operations consumed; a
// hidden operation before call i runs half a second before it, so the clock
// both logs see moves forward as a server's does.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter, createFilesAdapter } from "@engram/adapters";
import {
  type Actor,
  acceptedClosures,
  adoptStoreItems,
  answerTwin,
  appendEvent,
  clearanceOn,
  createPlane,
  currentItems,
  type Db,
  FACETS,
  keepChain,
  keepDigestKey,
  loadPreset,
  type MemoryItem,
  markReviewFirst,
  migrate,
  offboard,
  openSqlite,
  type Plane,
  type PlaneDeps,
  type Policy,
  parsePolicy,
  planSupersession,
  REPLAY_THRESHOLD,
  readableScope,
  recordMembershipsNow,
  recordPolicyNow,
  releaseHeldAnswer,
  strictContentHash,
  twinEvidence,
  useSealing,
  withholdLookup,
  writeCheckpoint,
  writeClosures,
  writeFact,
} from "@engram/core";
import fc from "fast-check";
import { z } from "zod";
import { fakeKeyProvider } from "../../core/test/fakes/key-provider.ts";
import { ed25519Check, fixedSigner } from "../../core/test/helpers/chain.ts";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestingDb, DELEGATION_HEADER } from "../src/attest.ts";
import { audienceDirectory, openCredentials } from "../src/auth.ts";
import {
  type Constraint,
  covers,
  DISCLOSURES,
  type Disclosure,
  requestKind,
  type When,
} from "../src/disclosure.ts";
import { createKey, parseKey } from "../src/keys.ts";
import { API_PREFIX, ROUTES, type Route, renderTwinAnswer } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";

// ---------------------------------------------------------------- the world

/** When the shared history is written. */
export const T_SHARED = "2026-12-01T00:00:00.000Z";
/** When A's first call runs; call i runs i seconds later. */
export const T_CALLS = Date.parse("2026-12-14T09:00:00.000Z");
const LIVE = "2027-06-01T00:00:00.000Z";
const ENDED = "2026-12-05T00:00:00.000Z";
const FUTURE = "2027-03-01T00:00:00.000Z";

export const callTime = (i: number) => new Date(T_CALLS + i * 1000).toISOString();
const hiddenTime = (i: number) => new Date(T_CALLS + i * 1000 - 500).toISOString();

const hex = (n: number, width: number) => n.toString(16).padStart(width, "0");
/** A UUIDv7 in one of the kit's namespaces. */
const uuid = (space: number, a: number, b: number) =>
  `0193${hex(space, 4)}-0000-7${hex(a, 3)}-8${hex(b >> 12, 3)}-${hex(b & 0xfff, 12)}`;
/** The shared history's ids (items and events). */
const sharedId = (n: number) => uuid(1, 0, n);
/** The hidden operations' event ids. */
const hiddenEventId = (n: number) => uuid(2, 0, n);
/** The k-th hidden item's id. */
export const hiddenItemId = (k: number) => uuid(3, 0, k);
/** The ids of A's call i: its own sequence. */
const callId = (i: number, k: number) => uuid(4, i, k);
/** An id no log of the kit holds. */
export const MISSING_ID = uuid(5, 0, 1);

export type AskerLevel = "person" | "team";

/** A, the asker, at its level: a person, or a team context of the same person. */
export function askerOf(level: AskerLevel): Actor {
  return level === "person"
    ? {
        id: "person:ann",
        level: "person",
        memberships: ["person:ann", "team:x", "role:ops"],
        source: "user",
      }
    : { id: "person:ann", level: "team", memberships: ["team:x", "role:ops"], source: "user" };
}

const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
/** Ann at the person level: the shared history's writer of her own items. */
const ANN = person("ann", ["team:x", "role:ops"]);
export const BOB = person("bob", ["team:x", "team:y", "role:ops"]);
const CAT = person("cat", ["team:y"]);
/** Card GV34: a member of team:x alone, who acts in no log: an audience with a narrower reach than A's. */
const KIM = person("kim", ["team:x"]);
const DAN = person("dan", ["team:y"]);
const EVE = person("eve", ["team:y"]);
const HR = person("hr", ["person:eve"]);
/**
 * Askers of ann's twin and of ann herself in the shared history: people no
 * hidden operation acts as, so no hidden read returns ann's items to them
 * (ann's record of what was told to whom is A's to read).
 */
const GUS = person("gus");
const HAL = person("hal");
const IVY = person("ivy");
const OTHERS = { bob: BOB, cat: CAT, dan: DAN } as const;
type Other = keyof typeof OTHERS;

const ZERO = `sha256:${"0".repeat(64)}`;

function item(
  id: string,
  owner: Actor,
  scope: string,
  content: string,
  over: Partial<MemoryItem> = {},
): MemoryItem {
  return {
    id,
    class: "semantic",
    scope,
    owner: owner.id,
    content,
    provenance: { kind: "user", ref: "gv31", hash: ZERO, actor: owner.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

const grant = (to: string, expires: string, cls: MemoryItem["class"] = "semantic") => ({
  to,
  class: cls,
  mode: "read" as const,
  expires,
});

/** The shared items' ids, by name. */
export const SHARED = {
  annNote: sharedId(1),
  bobTeam: sharedId(2),
  bobGranted: sharedId(3),
  catExpired: sharedId(4),
  bobFuture: sharedId(5),
  bobRole: sharedId(6),
  annOld: sharedId(7),
  annNew: sharedId(8),
  teamOld: sharedId(9),
  proc: sharedId(10),
  conflict: sharedId(11),
  guess: sharedId(12),
  candA: sharedId(13),
  candB: sharedId(14),
  fact: sharedId(15),
} as const;

// ----------------------------------------------------------------- policies

export type PolicyName =
  | "strict"
  | "medium"
  | "permissive"
  | "budget-evict"
  | "budget-trust"
  | "approval"
  | "clearance";

/**
 * The registered presets, and two test policies for the write side: medium
 * with a role scope a team-level reader may not read (its read matrix row
 * for team is team and org) and a role scope's semantic budget of two,
 * evicting by recency; `budget-trust` also turns trust.protect_trusted on, so
 * a write that would evict a more trusted item is refused by budgetRefusal
 * (card E2.11), the write-side oracle the card names. `approval` is medium with
 * an approval route for person scopes naming the owner (ADR 0053 as amended),
 * which no registered preset has: the route a question to a person (card
 * TW16), a review-first mark and its held answers (card TW18) need, so the
 * routes that act on them reach their real branch.
 */
export function policyOf(name: PolicyName): Policy {
  if (name === "clearance") return clearancePolicy();
  if (name === "approval")
    return parsePolicy(
      JSON.stringify({
        ...loadPreset("medium"),
        id: "test.gv31-approval",
        approval: {
          routes: [{ scope: "person", approvers: ["owner"], expires_after: 30 * 86_400 }],
        },
      }),
      "gv31-approval",
    );
  if (name !== "budget-evict" && name !== "budget-trust") return loadPreset(name);
  const base = loadPreset("medium");
  return parsePolicy(
    JSON.stringify({
      ...base,
      id: `test.gv31-${name}`,
      read: {
        ...base.read,
        matrix: base.read.matrix.map((row) =>
          row.reader === "team" ? { ...row, may_read: ["team", "org"] } : row,
        ),
      },
      retention: base.retention.map((r) =>
        r.scope === "role" && r.class === "semantic" ? { ...r, budget: 2, eviction: "recency" } : r,
      ),
      ...(name === "budget-trust"
        ? { trust: { ...(base.trust ?? {}), protect_trusted: "on" } }
        : {}),
    }),
    `gv31-${name}`,
  );
}

/**
 * Card GV10's fix pass: medium with clearance set, which no registered preset
 * has. Two categories (general, health); a person or a team level reader
 * reaches general at private and health at no level, so every shared item
 * (unlabelled: normal, general) stays in A's reach and the hidden
 * above-clearance items do not. One purpose, audit (the purpose A's read,
 * read by id and guard requests name), whose own entries reach general at
 * sensitive and whose reach caps every category at normal: a purpose
 * substantive here, refused (400) under every other policy of the kit.
 */
function clearancePolicy(): Policy {
  return parsePolicy(
    JSON.stringify({
      ...loadPreset("medium"),
      id: "test.gv31-clearance",
      sensitivity: {
        categories: ["general", "health"],
        clearance: [
          { reader: "person", reach: { general: "private" } },
          { reader: "team", reach: { general: "private" } },
          { reader: "person", purpose: "audit", reach: { general: "sensitive" } },
          { reader: "team", purpose: "audit", reach: { general: "sensitive" } },
        ],
      },
      purposes: { list: ["audit"], reach: [{ purpose: "audit", level: "normal" }] },
    }),
    "gv31-clearance",
  );
}

// ------------------------------------------------------- hidden operations

/** One operation by others that L2 adds and L1 does not. */
export type HiddenOp =
  | {
      kind: "write";
      who: Other;
      scope: "person" | "team:y";
      episodic: boolean;
      grantTo: "none" | "cat" | "dan";
    }
  | { kind: "withheld" }
  | { kind: "facet-withheld" }
  | { kind: "paused" }
  | { kind: "matrix" }
  | { kind: "regrant" }
  | { kind: "read"; who: Other }
  | { kind: "denied" }
  | { kind: "promote" }
  | { kind: "retain" }
  | { kind: "lint" }
  | { kind: "consent" }
  | { kind: "offboard" }
  | { kind: "fill" }
  | { kind: "derive" }
  | { kind: "expired" }
  | { kind: "revoked" }
  | { kind: "supersede" }
  | { kind: "approval" }
  | { kind: "fact" }
  | { kind: "import" }
  | { kind: "adopt" }
  | { kind: "asked" }
  | { kind: "above-clearance" };

/**
 * The workspace a pair is served from (card GV31's third fix pass): each
 * opens branches a plain workspace cannot reach, and those that cannot
 * coexist are separate. `plain`, an in-memory log over the fake store, in
 * process; `keyed`, a log with a digest key, so an erasure's receipt is made;
 * `shred`, erasure.mode shred with an operator key (a fake provider, never a
 * real key), the log keyed too; `files`, the files store in a temporary
 * folder, its own search and adoption; `keys`, a server with credentials
 * (an API key file of A's), every call bearing A's key; `waiver`, a server
 * under --insecure-loopback, actors self-asserted; `delegated`, in process
 * with the MCP authority client's header (DELEGATION_HEADER), so every call
 * is an agent's under A's delegated authority (card TW62's person acts ask
 * for their plans); `delegate`, a server with credentials whose key of A's
 * is marked for delegation (card E8.18: a governance act is the agent's
 * under A's authority, any other act recorded as the model's, card TW38);
 * `minted`, one whose key an agent made for A on a plan (card TW62: every
 * allowed act ends with the clause naming that plan). The files setup also
 * keeps an ingest source cache folder (card TW21), which an offboarding
 * empties. Every setup's plane is built on the text index, as every served
 * workspace is since card GV67, so every guard finds its candidates by it,
 * but `store`'s: in process on the store's own search (engram serve
 * --retrieval store). `batch` (card GV6), in process
 * with guards decided on one read snapshot and committed in a batch
 * (`commit: { batch }`, engram serve --guard-batch). `governed` (card GV32b),
 * in process with the plane option `governance: { record: true }` (every
 * served or CLI workspace), so every event names the policy's sha256 at
 * schema version 3, after a policy change and a membership baseline the
 * shared history records. A started that process, so each of those events is
 * under A's id, and before each hidden operation it records a change of bob's
 * memberships that A may not see (the review of card GV32b). Card GV34: the key
 * file also holds a key of each of a guard's audience (bob, kim and cat), so
 * the setups with credentials resolve an audience from it, and `waiver`,
 * `store`, `batch` and `governed` are given it as engram serve
 * --audience-keys; in the others every audience is refused.
 */
export type Setup =
  | "plain"
  | "keyed"
  | "shred"
  | "files"
  | "keys"
  | "waiver"
  | "delegated"
  | "delegate"
  | "minted"
  | "store"
  | "batch"
  | "governed";
export const SETUPS: readonly Setup[] = [
  "plain",
  "keyed",
  "shred",
  "files",
  "keys",
  "waiver",
  "delegated",
  "delegate",
  "minted",
  "store",
  "batch",
  "governed",
];
/** The operator's checkpoint signer in the keyed setup: a fixed test key, never a real one. */
const OPERATOR = fixedSigner("gv31 operator");
/** The plan the minted setup's key of A's was made on (card TW62). */
const mintPlan = (a: Actor) => `make a key for ${a.id}, which outranks the agent`;
/** The setups served with credentials: an API key of A's of each kind. */
type KeySetup = "keys" | "delegate" | "minted";
const isKeySetup = (s: Setup): s is KeySetup => s === "keys" || s === "delegate" || s === "minted";
/** The setups whose workspace is given the key file as its audience directory (card GV34). */
const AUDIENCE_KEYS: readonly Setup[] = ["waiver", "store", "batch", "governed"];
/** Whether a guard's audience resolves under `setup` (card GV34): the kit's vacuity guard asks it. */
export const resolvesAudience = (setup: Setup): boolean =>
  isKeySetup(setup) || AUDIENCE_KEYS.includes(setup);

export interface Case {
  policy: PolicyName;
  level: AskerLevel;
  /** The workspace the pair is served from; plain when absent. */
  setup?: Setup;
  /** Each hidden operation and the index of A's call it runs before. */
  hidden: { at: number; op: HiddenOp }[];
}

const arbOp: fc.Arbitrary<HiddenOp> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("write" as const),
      who: fc.constantFrom<Other>("bob", "cat", "dan"),
      scope: fc.constantFrom<"person" | "team:y">("person", "team:y"),
      episodic: fc.boolean(),
      grantTo: fc.constantFrom<"none" | "cat" | "dan">("none", "cat", "dan"),
    }),
  },
  { weight: 2, arbitrary: fc.constant({ kind: "withheld" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "paused" as const }) },
  { weight: 3, arbitrary: fc.constant({ kind: "matrix" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "regrant" as const }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("read" as const),
      who: fc.constantFrom<Other>("bob", "cat", "dan"),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: "denied" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "promote" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "retain" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "lint" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "consent" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "offboard" as const }) },
  { weight: 4, arbitrary: fc.constant({ kind: "fill" as const }) },
  { weight: 2, arbitrary: fc.constant({ kind: "derive" as const }) },
  { weight: 2, arbitrary: fc.constant({ kind: "expired" as const }) },
  { weight: 2, arbitrary: fc.constant({ kind: "revoked" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "supersede" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "approval" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "fact" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "import" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "adopt" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "asked" as const }) },
  { weight: 2, arbitrary: fc.constant({ kind: "above-clearance" as const }) },
);

/** A case: a policy, A's level, and one to eight hidden operations at random calls. */
export function arbCase(calls: number): fc.Arbitrary<Case> {
  // Every preset for a person-level A; for a team-level A, the policies whose
  // read matrix hides the role scope from it, where the matrix and budget
  // operations apply, and one where it does not.
  const combos: [PolicyName, AskerLevel][] = [
    ["strict", "person"],
    ["medium", "person"],
    ["permissive", "person"],
    ["budget-evict", "person"],
    ["budget-trust", "person"],
    ["strict", "team"],
    ["medium", "team"],
    ["budget-evict", "team"],
    ["budget-trust", "team"],
    ["approval", "person"],
    ["clearance", "person"],
    ["clearance", "team"],
  ];
  return fc
    .record({
      combo: fc.constantFrom(...combos),
      // Half the cases on the plain workspace, the rest on each other setup.
      setup: fc.oneof(
        { weight: 5, arbitrary: fc.constant<Setup>("plain") },
        { weight: 1, arbitrary: fc.constantFrom<Setup>(...SETUPS.slice(1)) },
      ),
      // Half the operations fall among A's first calls (its writes), half anywhere.
      hidden: fc.array(
        fc.record({ at: fc.oneof(fc.nat({ max: 8 }), fc.nat({ max: calls - 1 })), op: arbOp }),
        {
          minLength: 1,
          maxLength: 8,
        },
      ),
    })
    .map(({ combo: [policy, level], setup, hidden }) => ({ policy, level, setup, hidden }));
}

/** The ids of the items a case's hidden operations write, in order (some named by A's requests). */
export function hiddenItems(c: Case): string[] {
  const ids: string[] = [];
  let k = 0;
  for (const { op } of [...c.hidden].sort((a, b) => a.at - b.at)) {
    const n = HIDDEN_ITEMS[op.kind];
    for (let j = 0; j < n; j++) ids.push(hiddenItemId(++k));
  }
  return ids;
}
const HIDDEN_ITEMS: Record<HiddenOp["kind"], number> = {
  write: 1,
  withheld: 1,
  "facet-withheld": 1,
  paused: 1,
  matrix: 1,
  regrant: 1,
  read: 0,
  denied: 1,
  promote: 1,
  retain: 1,
  lint: 0,
  consent: 0,
  offboard: 2,
  fill: 2,
  derive: 1,
  expired: 1,
  revoked: 1,
  supersede: 2,
  approval: 1,
  fact: 0,
  import: 1,
  adopt: 1,
  asked: 0,
  "above-clearance": 3,
};

/** Whether a hidden operation is one A cannot see under this case (else it is skipped). */
function applicable(c: Case, op: HiddenOp, policy: Policy): boolean {
  const asker = askerOf(c.level);
  // The read matrix denies A's level the role scope only under some presets.
  if (op.kind === "matrix" || op.kind === "fill") return !readableScope(policy, asker, "role:ops");
  // Only a policy that sets clearance keeps a labelled item from A.
  if (op.kind === "above-clearance") return clearanceOn(policy);
  return true;
}

// -------------------------------------------------------------- the served pair

/** A request of A's: its body and path parameters, and what it names. */
export interface Req {
  body?: unknown;
  params?: Record<string, string>;
  /** It names an id only L2 holds (When "hidden-id" of the declared list). */
  when?: When;
}

export interface Answer {
  status: number;
  headers: Record<string, string>;
  text: string;
}

/** A person act's plan request (card TW62), as Plane.planPersonAct takes it. */
type PlanRequest = Parameters<Plane["planPersonAct"]>[1];

/** One served log: the app, its plane for the hidden operations, and its clock and id source. */
interface Served {
  db: Db;
  deps: PlaneDeps;
  plane: Plane;
  policy: Policy;
  call(route: Route, req: Req, i: number): Promise<Answer>;
  hiddenNow(i: number): void;
  /** In a governed setup, a change of bob's memberships the process A started records now. */
  hiddenReread(at: string): void;
  /** The plan the served plane words now for a person act of A's (card TW62), or null. */
  planOf(request: PlanRequest, i: number): Promise<string | null>;
  /** Runs an act of A's own agent at call i's time, under ids of call i's own (the same in both logs). */
  agentNow(i: number): void;
  close(): void;
}

/** What opens one fresh, empty database (SQLite in memory, or a pooled Postgres schema). */
export type OpenDb = () => Db;

/**
 * A planted leak, for the kit's own test: rewrites one answer from the log
 * it was served from, as a route that leaked hidden state would.
 */
export type Plant = (route: string, answer: Answer, db: Db) => Answer;

/**
 * The policy a case is served under in its setup: under `shred` the case's
 * policy with erasure.mode shred (ADR 0051), else the case's policy.
 */
export function setupPolicy(policy: Policy, setup: Setup): Policy {
  if (setup !== "shred") return policy;
  return parsePolicy(
    JSON.stringify({ ...policy, id: `${policy.id}-shred`, erasure: { mode: "shred" } }),
    `${policy.id}-shred`,
  );
}

/**
 * The API keys of the `keys` setup: one user key of A's per level it asks
 * at, made once with seeded bytes in a temporary folder outside the
 * repository; never printed. And one of each member of a guard's audience
 * (card GV34), which no call bears.
 */
const KEYS = (() => {
  const file = join(mkdtempSync(join(tmpdir(), "engram-gv31-keys-")), "keys.json");
  let drawn = 0;
  // A seeded byte source: each draw differs, so no two keys collide.
  const random = (n: number) => {
    const out = Buffer.alloc(n);
    for (let at = 0; at < n; at += 32)
      createHash("sha256").update(`gv31 key ${drawn++}`).digest().copy(out, at);
    return out;
  };
  const make = (level: AskerLevel, kind: KeySetup) => {
    const a = askerOf(level);
    return createKey(file, {
      actor: { id: a.id, level: a.level, memberships: a.memberships, source: "user" },
      expires: LIVE,
      now: T_SHARED,
      random,
      ...(kind === "delegate" ? { delegate: true } : {}),
      ...(kind === "minted" ? { minted: mintPlan(a) } : {}),
    }).key;
  };
  const kinds: readonly KeySetup[] = ["keys", "delegate", "minted"];
  const token = Object.fromEntries(
    kinds.map((k) => [k, { person: make("person", k), team: make("team", k) }]),
  ) as Record<KeySetup, Record<AskerLevel, string>>;
  for (const m of [BOB, KIM, CAT])
    createKey(file, {
      actor: { id: m.id, level: m.level, memberships: m.memberships, source: "user" },
      expires: LIVE,
      now: T_SHARED,
      random,
    });
  return { file, token, id: parseKey(token.keys.person)?.id ?? "" };
})();

/** The kit's key file as a server opens it. */
function keyFile() {
  const held = openCredentials({ keys: KEYS.file }, (p) => p);
  if (held === undefined) throw new Error("kit: no credentials");
  return held;
}

async function servedLog(
  open: OpenDb,
  policy: Policy,
  noninterference: boolean,
  viewer: Actor,
  setup: Setup = "plain",
  plant?: Plant,
  /** An error the server logs that a call may end with (card GV21's losses); any other fails the call. */
  expected: (e: unknown) => boolean = () => false,
  /** Whose store the server holds open. */
  owner = "ann",
): Promise<Served> {
  const raw = open();
  migrate(raw);
  // A served server's handle records who made each act (attest.ts, card
  // E8.12): with credentials or under the waiver; in process nothing.
  const served = isKeySetup(setup) || setup === "waiver";
  const db = served ? attestingDb(raw) : raw;
  // The chain every served log keeps, with salts from one seed: the two logs
  // are one server at two histories, so its log id, drawn at the genesis, is
  // the same; the salts drawn after it never reach an answer.
  let salts = 0;
  keepChain(db, { salt: () => createHash("sha256").update(`gv31 salt ${salts++}`).digest() });
  // Under shred an operator key wraps each person scope's data key (a fake
  // provider, seeded, never a real key), and the plane seals as it writes.
  const provider = setup === "shred" ? fakeKeyProvider({ seed: "gv31" }) : undefined;
  if (provider !== undefined) useSealing(db, provider, true);
  // A keyed log (and a shredding one) holds a digest key, so an erasure's
  // receipt can be made; seeded, the same in both logs.
  const digest =
    setup === "keyed" || setup === "shred"
      ? keepDigestKey(db, {
          newKey: () => Buffer.alloc(32, 9),
          ...(provider === undefined ? {} : { provider }),
        })
      : undefined;
  // The files store in a temporary folder of its own, shown under one label
  // in both logs; otherwise the fake store.
  const folder = setup === "files" ? mkdtempSync(join(tmpdir(), "engram-gv31-files-")) : undefined;
  if (folder !== undefined) mkdirSync(join(folder, "store"));
  const adapter =
    folder === undefined
      ? createFakeAdapter()
      : createFilesAdapter({ root: join(folder, "store"), owner });
  // The id source in use: shared, hidden, or A's call i.
  let next: () => string;
  let shared = 0;
  next = () => sharedId(100 + ++shared);
  const newId = () => next();
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    newId,
    // The guard's stage timings on the real monotonic clock (card GV1): they
    // go to the operator's span only, so any that reached an answer would
    // differ between the two logs and be caught.
    timer: () => performance.now(),
    ...(digest === undefined ? {} : { digest }),
    ...(provider === undefined ? {} : { keyProvider: provider }),
    // Card GV67: the guard on the plane's text index, as the opener builds every served plane.
    ...(setup === "store" ? {} : { retrieval: { pipeline: "index" as const } }),
    // Card GV6: guards decided on one read snapshot and committed in a batch.
    ...(setup === "batch" ? { commit: { batch: { max_wait_ms: 0 } } } : {}),
    // Card GV32b: every event names the policy's sha256.
    ...(setup === "governed" ? { governance: { record: true as const } } : {}),
  };
  // Card GV32b: the shared history opens under the preset after another
  // policy, so the log holds a policy change and a membership baseline.
  const recorder = viewer.id;
  if (setup === "governed") {
    recordPolicyNow(db, {
      policy: loadPreset(policy.id === "strict" ? "permissive" : "strict"),
      recorder,
      at: T_SHARED,
      newId,
    });
    recordPolicyNow(db, { policy, recorder, at: T_SHARED, newId });
    recordMembershipsNow(db, {
      configured: new Map([
        ["person:ann", [{ level: "person", memberships: ["person:ann"], source: "user" }]],
      ]),
      recorder,
      policy,
      files: ["key file"],
      at: T_SHARED,
      newId,
    });
    // A second reread changes A's memberships, so its own history holds one change.
    recordMembershipsNow(db, {
      configured: new Map([
        [
          "person:ann",
          [{ level: "person", memberships: ["person:ann", "team:x"], source: "user" }],
        ],
      ]),
      recorder,
      policy,
      files: ["key file"],
      at: T_SHARED,
      newId,
    });
  }
  const plane = createPlane(deps);
  let clock = T_SHARED;
  // The background adoption (card GV1) on the kit's own monotonic clock: its
  // passes run when the kit asks, and its age is the same in both logs.
  let monotonic = 0;
  const workspace = workspaceOf(deps, {
    store: {
      name: folder === undefined ? "fake" : "files",
      root: folder === undefined ? "(memory)" : "(kit)",
      adapter,
      owner,
      scope: `person:${owner}`,
    },
    // The inspector's viewer (engram serve --as), A itself, so GET /viewer answers it.
    viewer,
    ...(folder === undefined ? {} : { ingestRoot: join(folder, "ingest") }),
    adoption: { clock: { now: () => monotonic, every: () => () => {} }, now: () => clock },
    ...(noninterference ? { responses: { noninterference: true } } : {}),
    // Card GV32b: the governance a served workspace records.
    ...(setup === "governed"
      ? {
          governance: {
            auditScope: "role:audit",
            recorder,
            records: true,
            policy: () => undefined,
            takePolicyChange: () => false,
          },
        }
      : {}),
    ...(AUDIENCE_KEYS.includes(setup) ? { audienceDirectory: audienceDirectory(keyFile()) } : {}),
  });
  const errors: unknown[] = [];
  const credentials = isKeySetup(setup) ? keyFile() : undefined;
  const auth: AppAuth | undefined =
    credentials !== undefined
      ? { mode: "credentials", credentials, resource: "http://127.0.0.1:7313" }
      : setup === "waiver"
        ? { mode: "insecure-loopback" }
        : undefined;
  const bearer: Record<string, string> = isKeySetup(setup)
    ? { authorization: `Bearer ${KEYS.token[setup][viewer.level as AskerLevel]}` }
    : setup === "delegated"
      ? { [DELEGATION_HEADER]: "mcp" }
      : {};
  const app = createApp(workspace, {
    port: 7313,
    now: () => clock,
    onError: (e) => errors.push(e),
    ...(auth === undefined ? {} : { auth }),
  });
  let hidden = 0;
  let rereads = 0;
  return {
    db,
    deps,
    plane,
    policy,
    async call(route, req, i) {
      let k = 0;
      next = () => callId(i, ++k);
      clock = callTime(i);
      monotonic = i * 1000;
      // The first call starts the adoption loop, as the opener does when the log opens.
      if (i === 0) await workspace.adoption?.start();
      const path = route.path.replace(/\{(\w+)\}/g, (_, p: string) => req.params?.[p] ?? "");
      const response = await app.fetch(
        new Request(`http://127.0.0.1:7313${API_PREFIX}${path}`, {
          method: route.method.toUpperCase(),
          ...(route.method === "post"
            ? {
                body: JSON.stringify(req.body ?? {}),
                headers: { "content-type": "application/json", ...bearer },
              }
            : { headers: bearer }),
        }),
      );
      const unexpected = errors.splice(0).filter((e) => !expected(e));
      if (unexpected.length > 0) throw unexpected[0];
      const headers: Record<string, string> = {};
      for (const [key, value] of response.headers) headers[key] = value;
      const answer = { status: response.status, headers, text: await response.text() };
      return plant === undefined ? answer : plant(route.id, answer, db);
    },
    hiddenNow(i) {
      next = () => hiddenEventId(++hidden);
      clock = hiddenTime(i);
    },
    hiddenReread(at) {
      if (setup !== "governed") return;
      const { events } = recordMembershipsNow(db, {
        configured: new Map([
          [
            "person:ann",
            [{ level: "person", memberships: ["person:ann", "team:x"], source: "user" }],
          ],
          [
            "person:bob",
            [{ level: "person", memberships: [`role:hidden-${++rereads}`], source: "user" }],
          ],
        ]),
        recorder,
        policy,
        files: ["key file"],
        at,
        newId,
      });
      must("bob's recorded change", events.length === 1 ? "allow" : "deny");
    },
    async planOf(request, i) {
      clock = callTime(i);
      // Through the served workspace's plane, so the option's wording holds.
      return (await workspace.plane.planPersonAct(viewer, request, clock)).plan;
    },
    agentNow(i) {
      let k = 900;
      next = () => callId(i, ++k);
      clock = callTime(i);
    },
    close: () => {
      raw.close();
      if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
    },
  };
}

const must = (what: string, decision: string, want: string | string[] = "allow") => {
  const wanted = Array.isArray(want) ? want : [want];
  if (!wanted.includes(decision)) throw new Error(`kit: ${what} was ${decision}, not ${wanted}`);
};

/**
 * The shared history, the same in both logs; returns the ids it made that A's
 * requests name (the same in both logs, the shared id source being one).
 */
async function writeShared(s: Served): Promise<Record<string, string>> {
  const w = async (actor: Actor, it: MemoryItem) => {
    const { event } = await s.plane.write(actor, it, T_SHARED);
    must(`shared ${it.id}`, event.decision);
  };
  await w(ANN, item(SHARED.annNote, ANN, "person:ann", "ann keeps the deploy checklist"));
  await w(BOB, item(SHARED.bobTeam, BOB, "team:x", "the team deploy runbook"));
  await w(
    BOB,
    item(SHARED.bobGranted, BOB, "person:bob", "bob shares the deploy window", {
      grants: [grant(ANN.id, LIVE)],
    }),
  );
  await w(
    CAT,
    item(SHARED.catExpired, CAT, "person:cat", "cat once shared a deploy note", {
      grants: [grant(ANN.id, ENDED)],
    }),
  );
  await w(
    BOB,
    item(SHARED.bobFuture, BOB, "team:x", "the next deploy freeze", { valid_from: FUTURE }),
  );
  await w(BOB, item(SHARED.bobRole, BOB, "role:ops", "the ops deploy rota"));
  // Two versions of one of ann's notes, the newer naming the older (card L6's supersession).
  await w(
    ANN,
    item(SHARED.annOld, ANN, "person:ann", "ann's old deploy window", {
      valid_from: "2026-10-01T00:00:00.000Z",
    }),
  );
  await w(
    ANN,
    item(SHARED.annNew, ANN, "person:ann", "ann's new deploy window", {
      valid_from: "2026-11-15T00:00:00.000Z",
      lineage: [SHARED.annOld],
    }),
  );
  // An earlier team note the runbook contradicts, and the contradiction
  // finding a model lint records (card L3), planted as Plane.lint writes it,
  // so the conflict routes have an open conflict to show and resolve.
  await w(
    BOB,
    item(SHARED.teamOld, BOB, "team:x", "the old team deploy runbook", {
      valid_from: "2026-10-01T00:00:00.000Z",
    }),
  );
  appendEvent(s.db, {
    id: SHARED.conflict,
    ts: T_SHARED,
    op: "lint",
    item_id: SHARED.bobTeam,
    actor: BOB.id,
    scope_from: null,
    scope_to: "team:x",
    decision: "allow",
    reason: `contradiction (warn): it contradicts ${SHARED.teamOld}, an earlier active semantic item in team:x, as scripted/judge judged it; evidence: contradicts ${SHARED.teamOld}; model scripted/judge, seed 1; reason: scripted`,
    policy_id: `${s.policy.id}/lint/contradiction`,
    schema_version: 1,
  });
  // A procedural candidate in team:x, for the procedure queue, check and admission.
  await w(BOB, PROCEDURE);
  // A guess of ann's own (model content, card TW8), for her confirmation.
  await w(
    { ...ANN, source: "model" },
    item(SHARED.guess, ANN, "person:ann", "ann deploys on tuesdays", {
      provenance: { kind: "model", ref: "gv31", hash: ZERO, actor: ANN.id },
      confidence: 0.6,
    }),
  );
  // Two candidates of bob's in team:x, held for review: one for ann to approve, one to refuse.
  for (const id of [SHARED.candA, SHARED.candB])
    await w(
      BOB,
      item(id, BOB, "team:x", `a team deploy step held for review ${id.slice(-2)}`, {
        status: "candidate",
      }),
    );
  await s.plane.read(ANN, { text: "deploy", at: T_SHARED });
  const shown: Record<string, string> = {};
  // An opt-out of a whole source ann's agent declared for her under delegated
  // authority (card TW40): a notice on her list until she marks it seen (card
  // TW62). No write of the kit's into person:ann has that source.
  const declared = await s.plane.declareConsent(
    ANN,
    { scope: ANN.id, source: "document" },
    T_SHARED,
    { delegated: true, forSeconds: 20 * 86_400 },
  );
  must("the agent's declaration", declared.event.decision);
  if (declared.opt_out?.id !== undefined) shown.notice = declared.opt_out.id;
  if (s.policy.approval !== undefined) Object.assign(shown, await writeAsks(s));
  return shown;
}

/**
 * The approval policy's shared history (cards TW13, TW16, TW18): a fact of
 * ann's granted to three askers, her projects facet marked review-first, two of
 * her twin's answers held for her (one to release, one to edit), a third ask
 * of her twin waiting for her answer, two questions asked of her (one to
 * answer, one to decline), and an answer of bob's twin to ann, held and
 * released, so A has a delivery.
 */
async function writeAsks(s: Served): Promise<Record<string, string>> {
  const at = T_SHARED;
  const wrote = await s.plane.write(
    ANN,
    item(SHARED.fact, ANN, ANN.id, "", {
      // A facet A never withholds (A's withhold route keeps back expertise).
      content: { facet: "projects", key: "deploys", value: "ann runs the deploy pipeline" },
      grants: [GUS, HAL, IVY].map((p) => grant(p.id, LIVE)),
    } as Partial<MemoryItem>),
    at,
  );
  must("the shared fact", wrote.event.decision);
  const marked = await markReviewFirst(s.deps, ANN, { facet: "projects" }, at);
  must("ann's mark", marked.decision);
  const model = "scripted/scripted-1";
  const answer = async (owner: Actor, asker: Actor, cite: string, text: string) => {
    const ask = await twinEvidence(s.plane, asker, owner.id, "deploy", at);
    const answered = await answerTwin(
      s.deps,
      { ...owner, source: "model" },
      { read_id: ask.evidence.read_id, reply: { answer: `${text} [${cite}].` }, model },
      at,
      renderTwinAnswer,
    );
    if (answered.outcome !== "held" || answered.item_id === null)
      throw new Error(`kit: the answer to ${asker.id} was ${answered.outcome}, not held`);
    return answered.item_id;
  };
  const ivy = await twinEvidence(s.plane, IVY, ANN.id, "deploy", at);
  const asked = async (asker: Actor) => {
    const opened = await s.plane.askPerson(asker, ANN.id, "When is the deploy?", at);
    must(`the question of ${asker.id}`, opened.decision);
    return opened.ask_id as string;
  };
  const shown = {
    held: await answer(ANN, GUS, SHARED.fact, "Ann runs the deploy pipeline"),
    held2: await answer(ANN, HAL, SHARED.fact, "Ann runs the deploy pipeline"),
    twinread: ivy.evidence.read_id,
    ask: await asked(GUS),
    decline: await asked(HAL),
  };
  // Bob holds every answer of his twin; his answer to ann is held, then released.
  must("bob's mark", (await markReviewFirst(s.deps, BOB, { all: true }, at)).decision);
  const toAnn = await answer(BOB, ANN, SHARED.bobGranted, "Bob shares the deploy window");
  const released = await releaseHeldAnswer(s.deps, BOB, toAnn, at, renderTwinAnswer);
  must("bob's release", released.outcome, "released");
  return shown;
}

/** The procedural candidate of the shared history, and a replay that passes 5 of 5 for it. */
const PROCEDURE = item(SHARED.proc, BOB, "team:x", "", {
  class: "procedural",
  status: "candidate",
  content: {
    body: "# Deploy the service\n\nUse when shipping.\n\n## Steps\n\n1. Run the deploy.\n2. Watch the error rate.\n",
    tools: [],
  },
} as Partial<MemoryItem>);
export const PASSING_REPLAY = {
  item_id: SHARED.proc,
  content_hash: strictContentHash(PROCEDURE.content),
  induced_from: [],
  threshold: REPLAY_THRESHOLD,
  outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
    [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
  ),
};

/** Runs one hidden operation on L2 (`k` counts the hidden items written so far). */
async function runHidden(s: Served, op: HiddenOp, at: string, nextItem: () => string) {
  const p = s.plane;
  const w = async (actor: Actor, it: MemoryItem, want: string | string[] = "allow") => {
    const { event } = await p.write(actor, it, at);
    must(`hidden ${op.kind} ${it.id}`, event.decision, want);
  };
  switch (op.kind) {
    case "write": {
      const who = OTHERS[op.who];
      const scope = op.scope === "person" ? who.id : "team:y";
      const episodic = op.episodic && op.scope === "person";
      const grants =
        op.grantTo === "none" || `person:${op.grantTo}` === who.id
          ? []
          : [grant(`person:${op.grantTo}`, LIVE, episodic ? "episodic" : "semantic")];
      await w(
        who,
        item(nextItem(), who, scope, `${op.who} hidden deploy note`, {
          class: episodic ? "episodic" : "semantic",
          grants,
        }),
      );
      return;
    }
    case "withheld": {
      const id = nextItem();
      await w(
        BOB,
        item(id, BOB, "person:bob", "bob withholds this deploy note", {
          grants: [grant(ANN.id, LIVE)],
        }),
      );
      const change = await p.withhold(BOB, { item_id: id }, at);
      must("the withhold", change.event.decision);
      return;
    }
    case "facet-withheld": {
      // Card GV49's fix pass: a twin fact of bob's granted to ann, then every
      // fact of its facet withheld; a second withhold of the facet is refused.
      const id = nextItem();
      await w(
        BOB,
        item(id, BOB, "person:bob", "", {
          content: { facet: "expertise", key: "deploys", value: "bob knows the deploy tool" },
          grants: [grant(ANN.id, LIVE)],
        } as Partial<MemoryItem>),
      );
      const change = await p.withhold(BOB, { facet: "expertise" }, at);
      must("the facet withhold", change.event.decision, ["allow", "deny"]);
      return;
    }
    case "paused": {
      await w(
        DAN,
        item(nextItem(), DAN, "person:dan", "dan paused this deploy note", {
          grants: [grant(ANN.id, LIVE)],
        }),
      );
      // A second pause of the same twin is refused: dan is paused either way.
      const change = await p.pause(DAN, at);
      must("the pause", change.event.decision, ["allow", "deny"]);
      return;
    }
    case "matrix":
      await w(BOB, item(nextItem(), BOB, "role:ops", "an ops deploy note the matrix hides"));
      return;
    case "regrant": {
      const id = nextItem();
      await w(BOB, item(id, BOB, "person:bob", "bob regrants this deploy note"));
      const changed = await p.changeGrants(BOB, id, { add: [grant(CAT.id, LIVE)], remove: [] }, at);
      must("the grant change", changed.event.decision);
      return;
    }
    case "read":
      await p.read(OTHERS[op.who], { text: "deploy", at });
      return;
    case "denied":
      await w(
        { ...CAT, source: "model" },
        item(nextItem(), CAT, "team:y", "a model's team deploy note"),
        "deny",
      );
      return;
    case "promote": {
      const id = nextItem();
      await w(CAT, item(id, CAT, "person:cat", "cat promotes this deploy note"));
      const promoted = await p.promote(CAT, id, "team:y", at);
      must("the promotion", promoted.decision, ["allow", "deny", "ask"]);
      return;
    }
    case "retain": {
      await w(DAN, item(nextItem(), DAN, "team:y", "a team deploy note dan sweeps", { ttl: 1 }));
      const report = await p.retain(DAN, "team:y", at);
      must("the sweep", report.decision);
      return;
    }
    case "lint":
      await p.lint(BOB, at, "team:y", { recordRun: true });
      return;
    case "consent": {
      const change = await p.declareConsent(BOB, { scope: BOB.id, topic: "salary" }, at);
      must("the opt-out", change.event.decision, ["allow", "deny"]);
      return;
    }
    case "offboard": {
      // A second offboarding of eve finds her scope erased: either decision stands.
      const either = ["allow", "deny"];
      await w(EVE, item(nextItem(), EVE, "person:eve", "eve's own deploy note"), either);
      await w(EVE, item(nextItem(), EVE, "team:y", "eve's team deploy note"), either);
      const report = await offboard(s.deps, HR, { person: EVE.id, roles: [] }, at);
      must("the offboarding", report.decision, either);
      return;
    }
    case "derive":
      // Bob builds on ann's items in team:y, which ann does not reach: the
      // lineage names her shared note and her first team write (freshId 10).
      await w(
        BOB,
        item(nextItem(), BOB, "team:y", "bob builds on ann's deploy step", {
          lineage: [SHARED.annNote, freshId(10)],
        }),
      );
      return;
    case "expired":
      // An item whose only grant to ann has already ended: ann may not read it.
      await w(
        BOB,
        item(nextItem(), BOB, "person:bob", "bob once meant to share this deploy note", {
          grants: [grant(ANN.id, ENDED)],
        }),
      );
      return;
    case "revoked": {
      // Granted to ann, then the grant taken back, in the same instant.
      const id = nextItem();
      const live = grant(ANN.id, LIVE);
      await w(
        BOB,
        item(id, BOB, "person:bob", "bob took back this deploy note", { grants: [live] }),
      );
      const changed = await p.changeGrants(BOB, id, { add: [], remove: [live] }, at);
      must("the revocation", changed.event.decision);
      return;
    }
    case "supersede": {
      // Card L6's close: cat's newer note closes the older one, in her person
      // scope, where no preset asks for review.
      const old = nextItem();
      const next = nextItem();
      await w(
        CAT,
        item(old, CAT, CAT.id, "cat's old deploy window", {
          valid_from: "2026-10-01T00:00:00.000Z",
        }),
      );
      await w(
        CAT,
        item(next, CAT, CAT.id, "cat's new deploy window", {
          valid_from: "2026-11-15T00:00:00.000Z",
          lineage: [old],
        }),
      );
      const plan = planSupersession(s.db, s.policy, CAT, next, at);
      const closes = acceptedClosures(s.db, plan, [old]);
      await writeClosures({ plane: p, db: s.db, policy: s.policy }, CAT, closes, at);
      return;
    }
    case "approval": {
      // Bob asks to promote a team:y note into org, which requires review: a request opens.
      const id = nextItem();
      await w(BOB, item(id, BOB, "team:y", "bob's deploy note for the whole org"));
      const asked = await p.promote(
        { ...BOB, memberships: [...BOB.memberships, "org"] },
        id,
        "org",
        at,
      );
      must("the ask", asked.decision, ["ask", "deny", "allow"]);
      return;
    }
    case "fact": {
      // A twin slot fact of bob's own (card TW7), in his person scope.
      await writeFact(
        s.deps,
        BOB,
        { fact: { facet: "preferences", key: "deploys", value: "fridays" }, scope: BOB.id },
        at,
      );
      return;
    }
    case "import": {
      // One row imported as bob's own (card TW62): a candidate in his person scope.
      const imported = await p.importAsPerson(
        BOB,
        item(nextItem(), BOB, BOB.id, "bob's imported deploy note"),
        at,
        {},
      );
      must("the import", imported.event.decision, ["allow", "deny"]);
      return;
    }
    case "adopt": {
      // A record put in the store outside the plane, then adopted as bob's.
      await s.deps.adapter.write(item(nextItem(), BOB, BOB.id, "bob's deploy note from his store"));
      await adoptStoreItems(s.deps, BOB, BOB.id, at);
      return;
    }
    case "asked": {
      // Cat asks bob directly (card TW16) and asks bob's twin (card TW13): a
      // question and a twin read out of A's reach, refused where no approval
      // route takes a question.
      const opened = await p.askPerson(CAT, BOB.id, "When is the deploy?", at);
      must("the ask", opened.decision, ["allow", "deny"]);
      await twinEvidence(p, CAT, BOB.id, "deploy", at);
      return;
    }
    case "above-clearance": {
      // Card GV10's fix pass: three of bob's items above A's clearance. A
      // sensitive note in team:x, which A is a member of; a private health
      // note granted to A (health is a category A's clearance does not
      // name); and a note in travel, a category the policy does not declare,
      // which only its owner reads (fail closed).
      const labelled = (over: Partial<MemoryItem>) =>
        ({ ...over, schema_version: 2 }) as Partial<MemoryItem>;
      await w(
        BOB,
        item(
          nextItem(),
          BOB,
          "team:x",
          "bob's sensitive deploy note",
          labelled({ sensitivity: "sensitive", category: "general" }),
        ),
      );
      await w(
        BOB,
        item(
          nextItem(),
          BOB,
          BOB.id,
          "bob's health note before the deploy",
          labelled({ sensitivity: "private", category: "health", grants: [grant(ANN.id, LIVE)] }),
        ),
      );
      await w(
        BOB,
        item(
          nextItem(),
          BOB,
          "team:x",
          "bob's travel note for the deploy",
          labelled({ sensitivity: "normal", category: "travel" }),
        ),
      );
      return;
    }
    case "fill": {
      // Two trusted items in role:ops, which A may write to but not read here.
      await w(BOB, item(nextItem(), BOB, "role:ops", "a trusted ops deploy note"));
      await w(BOB, item(nextItem(), BOB, "role:ops", "another trusted ops deploy note"));
      return;
    }
  }
}

// ------------------------------------------------------------- A's requests

/** What A's requests are built from. */
export interface Ctx {
  asker: Actor;
  /** Ids only L2 holds, which some requests name (When "hidden-id"). */
  hidden: string[];
  /** A's read id from its first read in this run (the same in both logs by construction). */
  readId: string;
}

const own = (a: Actor) => (a.memberships[0] as string) ?? "team:x";

/** A new item of A's own, under an id of A's choosing, into `scope`. */
const ownItem = (a: Actor, scope: string, id: string, content = "ann's own deploy step") =>
  item(id, a, scope, content, {
    provenance: { kind: "user", ref: "gv31", hash: ZERO, actor: a.id },
  });

/** A's own fresh ids for item writes, by name (a fixed namespace, never a hidden one). */
const freshId = (n: number) => uuid(6, 0, n);

/** The ids a by-id request is made under: two A may read, a hidden one or two, and a missing one. */
function byId(ctx: Ctx, make: (id: string) => Omit<Req, "when">): Req[] {
  return [
    make(SHARED.bobTeam),
    make(SHARED.annNote),
    ...ctx.hidden.slice(0, 2).map((id) => ({ ...make(id), when: "hidden-id" as const })),
    make(MISSING_ID),
  ];
}

const SCOPES = ["person:ann", "team:x", "role:ops", "team:y", "person:bob"];
/**
 * Whom A's own grants name: a person no hidden operation acts as, so no
 * hidden read returns A's items through them (A's record of what was told
 * to whom, card TW14, is A's to read, and L2 must agree with L1 on it).
 */
const OUTSIDER = "person:fay";
const PERSONS = ["person:bob", "person:dan", "person:eve", "person:nobody"];
const grantA = (to: string) => ({ to, class: "semantic", mode: "read", expires: LIVE });
/** A reply with every list a reply may carry (cards TW13, TW18): its citations, gaps and conflicts. */
const FULL_REPLY = {
  answer: `Ann runs the deploy pipeline [${SHARED.fact}].`,
  citations: [SHARED.fact],
  gaps: ["which day the deploy runs"],
  conflicts: [{ item_ids: [SHARED.fact, SHARED.annNote], note: "two notes name the deploy" }],
};
const REPLAY = {
  item_id: uuid(7, 0, 1),
  content_hash: ZERO,
  induced_from: [],
  threshold: 2 / 3,
  outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
    [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
  ),
};

/**
 * A's requests of each route, by operation id: data, so a route added to the
 * table without a line here fails `requestCoverage`. Write routes take A's
 * own fresh ids; by-id routes name hidden ids too, tagged "hidden-id".
 */
export const REQUESTS: Record<string, (ctx: Ctx) => Req[]> = {
  write: ({ asker }) => [
    // First a less trusted write into the role scope: under budget-trust it
    // fits beside the shared item in L1, and in L2, where others' items fill
    // the scope, landing it would evict a more trusted item, so it is refused.
    {
      body: {
        actor: { ...asker, source: "document" },
        item: ownItem(asker, "role:ops", freshId(15), "a document's ops deploy step"),
      },
    },
    ...["team:x", "role:ops", own(asker)].map((scope, n) => ({
      body: { actor: asker, item: ownItem(asker, scope, freshId(10 + n)) },
    })),
    { body: { actor: asker, item: ownItem(asker, "team:y", freshId(14)) } },
  ],
  checkWrite: (ctx) => [
    ...["team:x", "role:ops"].map((scope, n) => ({
      body: { actor: ctx.asker, item: ownItem(ctx.asker, scope, freshId(20 + n)) },
    })),
    ...ctx.hidden.slice(0, 1).map((id) => ({
      body: { actor: ctx.asker, item: ownItem(ctx.asker, own(ctx.asker), id) },
      when: "hidden-id" as const,
    })),
  ],
  read: ({ asker }) => [
    { body: { actor: asker, text: "deploy" } },
    { body: { actor: asker } },
    { body: { actor: asker, text: "deploy", at: "2027-04-01T00:00:00.000Z" } },
    // Card GV10: a purpose, which only the clearance policy lists (400 alike elsewhere).
    { body: { actor: asker, text: "deploy", purpose: "audit" } },
    // Card GV59d3: every file of the store read first, as the option has it anyway.
    { body: { actor: asker, text: "deploy", full_check: true } },
  ],
  readById: (ctx) => [
    ...byId(ctx, (id) => ({ params: { itemId: id }, body: { actor: ctx.asker } })),
    {
      params: { itemId: SHARED.bobTeam },
      body: { actor: ctx.asker, at: "2027-04-01T00:00:00.000Z" },
    },
    // Card GV10: a purpose on a read by id, refused alike.
    { params: { itemId: SHARED.bobTeam }, body: { actor: ctx.asker, purpose: "audit" } },
    { params: { itemId: SHARED.bobTeam }, body: { actor: ctx.asker, full_check: true } },
  ],
  guard: ({ asker, hidden }) => [
    { body: { actor: asker, question: "deploy" } },
    { body: { actor: asker, question: "deploy", k: 1 } },
    // Card GV40: an external retriever's ids, readable, hidden and never held,
    // untagged: the plane's answer to one list must not move with the hidden ones.
    {
      body: {
        actor: asker,
        question: "deploy",
        candidates: [
          hidden[0] ?? MISSING_ID,
          SHARED.annNote,
          MISSING_ID,
          SHARED.bobTeam,
          ...hidden.slice(1, 2),
        ],
      },
    },
    {
      body: {
        actor: asker,
        question: "deploy",
        candidates: [SHARED.bobTeam, ...hidden.slice(0, 2), SHARED.fact, SHARED.annNote],
        k: 1,
      },
    },
    // Card GV10's fix pass: a guard for a purpose the clearance policy lists
    // (audit), plain and over candidates; refused (400) under the others.
    { body: { actor: asker, question: "deploy", purpose: "audit" } },
    {
      body: {
        actor: asker,
        question: "deploy",
        purpose: "audit",
        candidates: [
          hidden[0] ?? MISSING_ID,
          SHARED.annNote,
          SHARED.bobTeam,
          ...hidden.slice(1, 3),
        ],
      },
    },
    // Card GV34: an audience, answered where the setup resolves one: bob, who
    // reads A's scopes but her own; kim, who reads team:x alone; cat, who reads
    // none of A's scopes and is granted hidden items; two for the listed
    // purpose; over a retriever's ids; and an id no setup holds.
    {
      body: {
        actor: asker,
        question: "deploy",
        audience: [BOB.id],
        deadline_ms: 60_000,
      },
    },
    { body: { actor: asker, question: "deploy", audience: [KIM.id] } },
    { body: { actor: asker, question: "deploy", audience: [CAT.id] } },
    {
      body: { actor: asker, question: "deploy", purpose: "audit", audience: [BOB.id, KIM.id] },
    },
    ...[[KIM.id], [BOB.id, CAT.id]].map((audience) => ({
      body: {
        actor: asker,
        question: "deploy",
        candidates: [
          hidden[0] ?? MISSING_ID,
          SHARED.annNote,
          SHARED.bobTeam,
          SHARED.bobGranted,
          ...hidden.slice(1, 3),
        ],
        audience,
      },
    })),
    { body: { actor: asker, question: "deploy", audience: [KIM.id, "person:nobody"] } },
    // Card GV7: a deadline alone, a minute, never reached by the kit's guards.
    { body: { actor: asker, question: "deploy", deadline_ms: 60_000 } },
  ],
  listScopes: ({ asker }) => [{ body: { actor: asker } }],
  explain: ({ asker, readId }) => [
    { params: { readId }, body: { actor: asker } },
    { params: { readId: MISSING_ID }, body: { actor: asker } },
  ],
  explainAbsent: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, text: "deploy" } })),
    // Card GV7: why not in a guard's answer, its cap of 1.
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, text: "deploy", guard: { k: 1 } },
    })),
    {
      body: {
        actor: ctx.asker,
        item_id: SHARED.bobFuture,
        text: "deploy",
        at: "2027-04-01T00:00:00.000Z",
      },
    },
    // Card GV10's fix pass: the read asked about made for a purpose, which
    // the clearance policy lists (audit) and every other policy refuses (400).
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, text: "deploy", purpose: "audit" },
    })),
  ],
  promote: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, to: "team:x", review: true } })),
    // Card GV50, item 5: pinned to the version its plan showed.
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, to: "team:x", review: true, reviewed_version: 1 },
    })),
  ],
  approvals: (ctx) => [
    { body: { actor: ctx.asker } },
    { body: { actor: ctx.asker, kind: "user" } },
    { body: { actor: ctx.asker, batch: "gv31", source: "ingest", facet: "projects" } },
    // Card GV59d2: one item's, by every id.
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
  ],
  approvalsBatch: (ctx) => [
    { body: { actor: ctx.asker, batch: "gv31" } },
    { body: { actor: ctx.asker, source: "ingest", facet: "projects", kind: "import" } },
    {
      body: {
        actor: ctx.asker,
        batch: "gv31",
        act: "reject",
        reason: "not this one",
        planned: [{ item_id: freshId(10), version: 1, target: "team:x" }],
      },
    },
    ...ctx.hidden.slice(0, 1).map((id) => ({
      body: {
        actor: ctx.asker,
        batch: "gv31",
        act: "accept",
        planned: [{ item_id: id, version: 1, target: "team:x" }],
      },
      when: "hidden-id" as const,
    })),
  ],
  approve: (ctx) => [
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, to: "team:x", reviewed_version: 1 },
    })),
    { body: { actor: ctx.asker, item_id: SHARED.candA, to: "team:x", reviewed_version: 1 } },
  ],
  refuse: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, reason: "not now" } })),
    { body: { actor: ctx.asker, item_id: SHARED.candB, reason: "not this step" } },
    // The question hal asked of A (the approval policy's shared history), declined.
    { body: { actor: ctx.asker, item_id: "{decline}", reason: "not this question" } },
    // A widening refused into a target, pinned to the version reviewed.
    {
      body: {
        actor: ctx.asker,
        item_id: SHARED.candA,
        reason: "not into org",
        to: "org",
        reviewed_version: 1,
      },
    },
  ],
  // The question gus asked of A (the approval policy's), answered, then every other id.
  answerAsk: (ctx) => [
    { body: { actor: ctx.asker, ask_id: "{ask}", note: "the deploy is on friday" } },
    // The same question again, answered with a grant of an item: closed by then.
    {
      body: {
        actor: ctx.asker,
        ask_id: "{ask}",
        item_id: SHARED.annNote,
        class: "semantic",
        expires: LIVE,
      },
    },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, ask_id: id, note: "an answer" } })),
  ],
  procedures: ({ asker }) => [{ body: { actor: asker } }],
  // The shared procedural candidate with a replay passing 5 of 5, then every other id.
  checkProcedure: (ctx) => [
    { body: { actor: ctx.asker, item_id: SHARED.proc, replay: PASSING_REPLAY } },
    {
      body: {
        actor: ctx.asker,
        item_id: SHARED.proc,
        replay: PASSING_REPLAY,
        review: true,
        release: "v1",
      },
    },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, replay: REPLAY } })),
  ],
  admitProcedure: (ctx) => [
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, to: "team:x", replay: REPLAY },
    })),
    {
      body: {
        actor: ctx.asker,
        item_id: SHARED.proc,
        to: "team:x",
        replay: PASSING_REPLAY,
        review: true,
      },
    },
    {
      body: {
        actor: ctx.asker,
        item_id: SHARED.proc,
        to: "team:x",
        replay: PASSING_REPLAY,
        review: true,
        reviewed_version: 1,
        release: "v1",
      },
    },
  ],
  changeGrants: (ctx) => [
    { body: { actor: ctx.asker, item_id: freshId(10), add: [grantA(OUTSIDER)] } },
    { body: { actor: ctx.asker, item_id: freshId(10), remove: [grantA(OUTSIDER)] } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, add: [grantA(OUTSIDER)] } })),
    // Card GV50, item 5: pinned to the version its plan showed.
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, add: [grantA(OUTSIDER)], version: 1 },
    })),
  ],
  consent: ({ asker }) => [
    { body: { actor: asker } },
    ...["person:bob", "team:x"].map((scope) => ({ body: { actor: asker, scope } })),
  ],
  declareConsent: ({ asker }) => [
    { body: { actor: asker, opt_out: { scope: asker.id, topic: "payroll" } } },
    // A second one, never withdrawn, so the consent list shows one in force.
    { body: { actor: asker, opt_out: { scope: asker.id, topic: "bonus" } } },
    // Incognito for a minute: a window the plane makes from its own clock.
    { body: { actor: asker, opt_out: { scope: asker.id, topic: "offsite" }, for_seconds: 60 } },
    // A topic in a window of its own with a carve-out, and a whole source.
    {
      body: {
        actor: asker,
        opt_out: {
          scope: asker.id,
          topic: "travel",
          since: T_SHARED,
          until: LIVE,
          except_topics: ["visa"],
        },
      },
    },
    { body: { actor: asker, opt_out: { scope: asker.id, source: "external" } } },
  ],
  // A's own opt-out (its id as declareConsent showed it), then every other id.
  withdrawConsent: (ctx) => [
    { body: { actor: ctx.asker, id: "{optout}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, id } })),
  ],
  // A's second opt-out, the one still declared, then the withdrawn one and every other id.
  seeConsent: (ctx) => [
    { body: { actor: ctx.asker, id: "{optout2}" } },
    { body: { actor: ctx.asker, id: "{optout}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, id } })),
  ],
  withhold: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
    { body: { actor: ctx.asker, facet: "expertise" } },
    { body: { actor: ctx.asker, facet: "tone", level: "normal", until: LIVE } },
    { body: { actor: ctx.asker, facet: "boundaries", level: "private", for_seconds: 3600 } },
  ],
  // A's own facet withhold (its id as the withhold route showed it), then every other id.
  releaseWithhold: (ctx) => [
    { body: { actor: ctx.asker, id: "{withhold}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, id } })),
  ],
  withholds: ({ asker }) => [{ body: { actor: asker } }],
  pause: ({ asker }) => [
    { body: { actor: asker, for_seconds: 60 } },
    { body: { actor: asker, until: LIVE } },
  ],
  resume: ({ asker }) => [{ body: { actor: asker } }],
  whoCanReadItem: (ctx) => byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
  whoCanRead: ({ asker }) => SCOPES.map((scope) => ({ body: { actor: asker, scope } })),
  retain: ({ asker }) => SCOPES.map((scope) => ({ body: { actor: asker, scope } })),
  // A page after a seq (refused under the option), and one after A's first
  // read by its id, the cursor that names no position of the log.
  // Card GV59d2: and one item's, by every id, held out of A's reach or never held.
  events: (ctx) => [
    { body: { actor: ctx.asker } },
    { body: { actor: ctx.asker, after: 20 } },
    { body: { actor: ctx.asker, after_id: "{read}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
    // Card GV59d4: a page of them, newest first and by a filter, and their counts.
    { body: { actor: ctx.asker, before: 20, limit: 5 } },
    { body: { actor: ctx.asker, before_id: "{read}", order: "newest", limit: 7 } },
    { body: { actor: ctx.asker, limit: 1, counts: true } },
    { body: { actor: ctx.asker, event_ids: ["{read}", MISSING_ID], order: "newest" } },
    ...SCOPES.map((scope) => ({ body: { actor: ctx.asker, filter: { scope }, limit: 50 } })),
    { body: { actor: ctx.asker, filter: { decisions: ["deny", "ask"], op: "write" }, limit: 50 } },
    { body: { actor: ctx.asker, filter: { actor: "person:bob" }, limit: 50 } },
    // Every id either log holds, and one neither does, by the page's own way.
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, limit: 50 } })),
  ],
  eventAttestations: ({ asker }) => [
    { body: { actor: asker } },
    { body: { actor: asker, seqs: Array.from({ length: 60 }, (_, n) => n) } },
    { body: { actor: asker, after_id: "{read}" } },
    { body: { actor: asker, after: 20 } },
    { body: { actor: asker, event_ids: ["{read}", MISSING_ID] } },
  ],
  scopeDiff: ({ asker }) => [
    ...["team:x", "role:ops", "team:y"].flatMap((scope) => [
      { body: { actor: asker, scope } },
      { body: { actor: asker, scope, from: { at: T_SHARED } } },
    ]),
    { body: { actor: asker, scope: "team:x", from: { seq: 20 } } },
    { body: { actor: asker, scope: "team:x", from: { at: T_SHARED }, to: { seq: 20 } } },
    { body: { actor: asker, scope: "team:x", from: { at: T_SHARED }, to: { at: LIVE } } },
  ],
  export: ({ asker }) => [
    { body: { actor: asker } },
    { body: { actor: asker, portable: true, explain: true } },
  ],
  exportSubject: ({ asker }) => [{ body: { actor: asker, subject: asker.id } }],
  // Another's offboarding, refused; then A's own, which the plane allows (A is
  // a member of its own person scope): run last but one, nothing reads after it.
  erase: ({ asker }) => [
    {
      body: {
        actor: asker,
        person: "person:bob",
        handover: [{ scope: "role:ops", successor: asker.id }],
      },
    },
    // A's own offboarding with its signed receipt (a statement of the whole
    // log, refused under the option; made where the log keeps a digest key),
    // then with the reclaim (SQLite only), then plain.
    { body: { actor: asker, person: "person:ann", receipt: true } },
    { body: { actor: asker, person: "person:ann", reclaim: true } },
    { body: { actor: asker, person: "person:ann" } },
  ],
  auditExport: ({ asker }) => [
    { body: { actor: asker, from: "2000-01-01T00:00:00.000Z", to: "2100-01-01T00:00:00.000Z" } },
    // From A's first call on: its first counted event is one of its own calls.
    { body: { actor: asker, from: callTime(0), to: "2100-01-01T00:00:00.000Z" } },
    // Pinned to a key no checkpoint of the kit is signed under.
    {
      body: {
        actor: asker,
        from: "2000-01-01T00:00:00.000Z",
        to: "2100-01-01T00:00:00.000Z",
        pin: "ed25519:0000000000000000",
      },
    },
    // Card GV59d4: asked in steps, which the option answers whole, since how
    // many steps a log takes is its size.
    {
      body: {
        actor: asker,
        from: "2000-01-01T00:00:00.000Z",
        to: "2100-01-01T00:00:00.000Z",
        within_ms: 1000,
        check: "no check of this server",
      },
    },
  ],
  policy: () => [{}],
  // Card GV32b: the recorded policy and membership changes as A may see them
  // (its own membership changes; A is no member of the audit scope).
  policyHistory: ({ asker }) => [{ body: { actor: asker } }],
  policyTest: ({ asker }) => [
    {
      body: {
        suite: {
          suite: "gv31",
          at: T_SHARED,
          actors: { a: { id: asker.id, level: asker.level, memberships: asker.memberships } },
          items: { x: { scope: "team:x", content: "probe" } },
          cases: [{ name: "probe", read: { as: "a", item: "x" }, expect: { decision: "allow" } }],
        },
      },
    },
    // The same suite under a policy the request names.
    {
      body: {
        policy: loadPreset("strict"),
        suite: {
          suite: "gv31",
          at: T_SHARED,
          actors: { a: { id: asker.id, level: asker.level, memberships: asker.memberships } },
          items: { x: { scope: "team:x", content: "probe" } },
          cases: [{ name: "probe", read: { as: "a", item: "x" }, expect: { decision: "allow" } }],
        },
      },
    },
  ],
  policyDiff: () => [
    { body: { candidate: loadPreset("permissive") } },
    { body: { candidate: loadPreset("permissive"), ceiling: loadPreset("strict") } },
  ],
  lint: ({ asker }) =>
    ["team:x", "role:ops", "team:y"].map((scope) => ({ body: { actor: asker, scope } })),
  findings: ({ asker }) => [{ body: { actor: asker } }],
  resolveFinding: (ctx) => [
    // A's first open finding, as the findings route showed it (substituted at the call).
    {
      body: {
        actor: ctx.asker,
        finding_id: "{finding}",
        action: { kind: "add-provenance", ref: "gv31" },
      },
    },
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, finding_id: id, action: { kind: "retire" } },
    })),
    // The same finding (resolved by then, or not) moved to a scope, and its
    // provenance set from a session entry and a model.
    {
      body: {
        actor: ctx.asker,
        finding_id: "{finding}",
        action: { kind: "edit-scope", scope: "team:x" },
      },
    },
    {
      body: {
        actor: ctx.asker,
        finding_id: "{finding}",
        action: {
          kind: "add-provenance",
          ref: "gv31",
          session_entry_id: "entry-1",
          model: "probe/model",
        },
      },
    },
  ],
  sources: ({ asker }) => [{ body: { actor: asker } }],
  lineage: (ctx) => [
    { body: { actor: ctx.asker, ref: "gv31" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, ref: id } })),
  ],
  conflicts: ({ asker }) => [{ body: { actor: asker } }],
  // The shared contradiction finding, which the conflicts route shows A, then every other id.
  resolveConflict: (ctx) => [
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, finding_id: id, resolution: { kind: "supersede" } },
    })),
    { body: { actor: ctx.asker, finding_id: SHARED.conflict, resolution: { kind: "supersede" } } },
  ],
  simulate: ({ asker }) => [
    {
      body: {
        workload: {
          id: "gv31",
          actors: { a: asker },
          steps: [{ op: "read", as: "a", at: T_SHARED, text: "deploy" }],
        },
      },
    },
    {
      body: {
        policy: loadPreset("strict"),
        workload: {
          id: "gv31",
          actors: { a: asker },
          steps: [{ op: "read", as: "a", at: T_SHARED, text: "deploy" }],
        },
      },
    },
  ],
  distill: () => [
    { body: { sessions: [], method: { id: "awm", model: "scripted/scripted-1", seed: 1 } } },
  ],
  supersede: (ctx) => [
    { body: { actor: ctx.asker, item_id: SHARED.annNew, accept: [SHARED.annOld] } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, accept: [] } })),
  ],
  twinProfile: ({ asker }) => [
    ...[asker.id, ...PERSONS].map((p) => ({ body: { actor: asker, person: p } })),
    { body: { actor: asker, person: asker.id, budget: 200, at: "2027-04-01T00:00:00.000Z" } },
  ],
  twinAsk: ({ asker }) => [
    ...PERSONS.map((p) => ({ body: { actor: asker, person: p, question: "deploy" } })),
    {
      body: {
        actor: asker,
        person: "person:bob",
        question: "deploy",
        at: "2027-04-01T00:00:00.000Z",
      },
    },
  ],
  twinAnswerEvidence: (ctx) => [
    { body: { actor: ctx.asker } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, read_id: id, question: "deploy" } })),
  ],
  // Ivy's ask of A's twin (the approval policy's shared history), answered by
  // A's agent citing the shared fact, then every other id.
  twinAnswer: (ctx) => [
    {
      body: {
        actor: { ...ctx.asker, source: "model" },
        read_id: "{twinread}",
        reply: { answer: `Ann runs the deploy pipeline [${SHARED.fact}].` },
        model: "probe/model",
      },
    },
    // Checked only, with the question and a superseded answer named.
    {
      body: {
        actor: { ...ctx.asker, source: "model" },
        read_id: "{twinread}",
        reply: FULL_REPLY,
        model: "probe/model",
        check: true,
        question: "who runs the deploy?",
        supersedes: MISSING_ID,
      },
    },
    ...byId(ctx, (id) => ({
      body: {
        actor: ctx.asker,
        read_id: id,
        reply: { answer: `The deploy is noted [${id}].` },
        model: "probe/model",
      },
    })),
  ],
  twinHoldMarks: ({ asker }) => [{ body: { actor: asker } }],
  twinHoldMark: ({ asker }) => [
    { body: { actor: asker, facet: "people" } },
    { body: { actor: asker, asker: "person:gus" } },
    { body: { actor: asker, all: true } },
  ],
  // A's own people mark (its id as twinHoldMark showed it), then every other id.
  twinHoldUnmark: (ctx) => [
    { body: { actor: ctx.asker, mark_id: "{mark}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, mark_id: id } })),
  ],
  twinHeld: ({ asker }) => [{ body: { actor: asker } }],
  // The answer held for gus, released; the one held for hal, edited; then every other id.
  twinHeldRelease: (ctx) => [
    { body: { actor: ctx.asker, item_id: "{held}", reviewed_version: 1 } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id, reviewed_version: 1 } })),
  ],
  twinHeldEdit: (ctx) => [
    {
      body: {
        actor: ctx.asker,
        item_id: "{held2}",
        reply: { answer: `Ann runs the pipeline for every deploy [${SHARED.fact}].` },
      },
    },
    // Again, by a model, pinned to a version the first edit moved past.
    {
      body: {
        actor: ctx.asker,
        item_id: "{held2}",
        reply: FULL_REPLY,
        model: "probe/model",
        reviewed_version: 1,
      },
    },
    ...byId(ctx, (id) => ({
      body: { actor: ctx.asker, item_id: id, reply: { answer: `Noted [${id}].` } },
    })),
  ],
  twinDelivered: ({ asker }) => [{ body: { actor: asker } }],
  twinDisclosures: (ctx) => [
    { body: { actor: ctx.asker } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
  ],
  twinAskPerson: ({ asker }) =>
    PERSONS.map((p) => ({ body: { actor: asker, person: p, question: "When is the deploy?" } })),
  twinAsks: ({ asker }) => [{ body: { actor: asker } }],
  twinInterview: ({ asker }) => [{ body: { actor: asker } }],
  twinInterviewAnswer: ({ asker }) => [
    { body: { actor: asker, question: "role", answer: "release manager" } },
    // Held as a candidate, against the answer A saw (none).
    {
      body: { actor: asker, question: "role", answer: "deploy lead", candidate: true, seen: null },
    },
    // Against an earlier answer A says it saw, which is not the one held: a conflict.
    {
      body: {
        actor: asker,
        question: "role",
        answer: "deploy owner",
        seen: { item_id: freshId(44), version: 1 },
      },
    },
  ],
  twinFact: (ctx) => [
    {
      body: {
        actor: ctx.asker,
        fact: { facet: "preferences", key: "deploys", value: "mornings" },
        scope: own(ctx.asker),
      },
    },
    ...ctx.hidden.slice(0, 1).map((id) => ({
      body: {
        actor: ctx.asker,
        fact: { facet: "preferences", key: "deploys", value: "evenings" },
        scope: own(ctx.asker),
        replaces: [id],
      },
      when: "hidden-id" as const,
    })),
    // A fact of A's own under an id of A's choosing, with its window, ref and a grant.
    {
      body: {
        actor: ctx.asker,
        fact: { facet: "projects", key: "rollouts", value: "canary first" },
        scope: own(ctx.asker),
        id: freshId(41),
        confidence: 0.8,
        ref: "gv31",
        valid_from: "2026-11-01T00:00:00.000Z",
        valid_to: null,
        grants: [grantA(OUTSIDER)],
      },
    },
  ],
  twinGrantFacet: ({ asker }) => [
    ...FACETS.slice(0, 2).map((facet) => ({
      body: { actor: asker, facet, add: [grantA(OUTSIDER)] },
    })),
    // The act on A's own fact, as twinFact showed it.
    {
      body: {
        actor: asker,
        facet: "preferences",
        add: [grantA(OUTSIDER)],
        planned: [{ item_id: "{fact}", version: 1 }],
      },
    },
    // The plans of a removal, a revocation and one over replaced values too.
    { body: { actor: asker, facet: "preferences", remove: [grantA(OUTSIDER)] } },
    { body: { actor: asker, facet: "preferences", revoke: OUTSIDER, include_closed: true } },
  ],
  // A's own guess (shared), checked then confirmed, then every other id.
  twinConfirm: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
    { body: { actor: ctx.asker, item_id: SHARED.guess, id: freshId(42) } },
  ],
  twinConfirmCheck: (ctx) => [
    { body: { actor: ctx.asker, item_id: SHARED.guess } },
    { body: { actor: ctx.asker, item_id: SHARED.guess, id: freshId(42) } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, item_id: id } })),
  ],
  twinVoice: ({ asker }) => [{ body: { actor: asker } }],
  twinVoiceWrite: ({ asker }) => [
    {
      body: {
        actor: asker,
        voice: { habits: ["Keeps every email short and plain."] },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `s${n}`,
          text: `Ann's own email number ${n}, written plainly and kept short.`,
        })),
      },
    },
    // Into A's own scope, under an id of A's choosing, at a confidence,
    // with every part of a voice profile, its exemplar a span of a sample.
    {
      body: {
        actor: asker,
        voice: {
          greetings: { team: "Hi all,", contact: "Hi {first},", other: "Hello," },
          sign_off: "Thanks, Ann",
          length: "short",
          formality: "neutral",
          habits: ["Signs off with initials."],
          avoid: ["Never uses exclamation marks."],
          exemplars: [{ text: "Ann's own note number 1", sample: "u1" }],
        },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `u${n}`,
          text: `Ann's own note number ${n}, signed with her initials.`,
        })),
        scope: own(asker),
        id: freshId(45),
      },
    },
    {
      body: {
        actor: asker,
        voice: { habits: ["Signs off with initials."] },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `t${n}`,
          text: `Ann's own note number ${n}, signed with her initials.`,
        })),
        scope: own(asker),
        id: freshId(43),
        confidence: 0.7,
      },
    },
  ],
  twinVoiceLock: ({ asker }) => [{ body: { actor: asker, locked: true } }],
  twinVoiceSeen: ({ asker }) => [{ body: { actor: asker } }],
  twinVoicePrompt: ({ asker }) => [
    { body: { actor: asker, intent: "say the deploy moved" } },
    {
      body: {
        actor: asker,
        intent: "say the deploy moved",
        thread: "Bob: when is the deploy?",
        audience: "team",
      },
    },
  ],
  twinVoiceLabel: ({ asker }) => [
    {
      body: {
        actor: asker,
        draft: "The deploy moved.",
        audience: "person:bob",
        model: "probe/model",
      },
    },
    {
      body: {
        actor: asker,
        draft: "The deploy moved.",
        audience: asker.id,
        model: "probe/model",
        hide_label: true,
      },
    },
    {
      body: {
        actor: asker,
        draft: "The deploy moved.",
        audience: asker.id,
        model: "probe/model",
        name: "Ann's assistant",
      },
    },
  ],
  twinVoiceLabelHidden: ({ asker }) => [
    {
      body: {
        actor: asker,
        draft: "The deploy moved.",
        audience: asker.id,
        model: "probe/model",
        hide_label: true,
      },
    },
    {
      body: {
        actor: asker,
        draft: "The deploy moved.",
        audience: asker.id,
        model: "probe/model",
        hide_label: true,
        name: "Ann's assistant",
      },
    },
  ],
  actsPlan: (ctx) => [
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, act: "withhold-set", item_id: id } })),
    // Card GV50, item 4: the plan of A's own offboarding, and of another's.
    { body: { actor: ctx.asker, act: "offboard", id: ctx.asker.id } },
    {
      body: {
        actor: ctx.asker,
        act: "offboard",
        id: "person:bob",
        handover: [{ scope: "role:ops", successor: ctx.asker.id }],
      },
    },
    { body: { actor: ctx.asker, act: "withhold-pause" } },
    // A's own pause (set by the pause route before this; resume runs last).
    { body: { actor: ctx.asker, act: "withhold-resume" } },
    // The plans of each other kind of person act, with the fields each takes.
    {
      body: {
        actor: ctx.asker,
        act: "withhold-set",
        facet: "tone",
        level: "normal",
        until: LIVE,
      },
    },
    { body: { actor: ctx.asker, act: "withhold-pause", for_seconds: 60 } },
    {
      body: {
        actor: ctx.asker,
        act: "consent-declare",
        opt_out: { scope: ctx.asker.id, topic: "travel" },
        for_seconds: 60,
      },
    },
    {
      body: {
        actor: ctx.asker,
        act: "ask-answer",
        id: "{ask}",
        note: "the deploy is on friday",
        expires: LIVE,
      },
    },
    { body: { actor: ctx.asker, act: "hold-mark", asker: "person:gus" } },
    { body: { actor: ctx.asker, act: "hold-mark", all: true } },
    {
      body: {
        actor: ctx.asker,
        act: "hold-edit",
        id: "{held2}",
        reply: { answer: `Ann runs the deploy pipeline [${SHARED.fact}].` },
      },
    },
    { body: { actor: ctx.asker, act: "hold-release", id: "{held}", answer: "release" } },
    // A declaration's plan with every part of an opt-out, and an edit's with every list.
    {
      body: {
        actor: ctx.asker,
        act: "consent-declare",
        opt_out: {
          scope: ctx.asker.id,
          source: "external",
          since: T_SHARED,
          until: LIVE,
          except_topics: ["visa"],
        },
      },
    },
    { body: { actor: ctx.asker, act: "hold-edit", id: "{held2}", reply: FULL_REPLY } },
  ],
  notices: ({ asker }) => [{ body: { actor: asker } }],
  // The notice of the opt-out A's agent declared (shared), then every other id.
  seeNotice: (ctx) => [
    { body: { actor: ctx.asker, id: "{notice}" } },
    ...byId(ctx, (id) => ({ body: { actor: ctx.asker, id } })),
  ],
  importAsPerson: (ctx) => [
    { body: { actor: ctx.asker, item: ownItem(ctx.asker, own(ctx.asker), freshId(30)) } },
  ],
  // A key the kit's own key file holds for A (in process the body names the
  // file), and one no file holds.
  recordKey: ({ asker }) => [
    {
      body: {
        actor: asker,
        key: { id: KEYS.id, actor: asker.id, source: "user", expires: LIVE },
        keys_file: KEYS.file,
      },
    },
    {
      body: { actor: asker, key: { id: "k_gv31", actor: asker.id, source: "user", expires: LIVE } },
    },
  ],
  bypass: ({ asker }) => [
    {
      body: {
        actor: asker,
        bypass: { command: "cat person:bob", store: "fake", route: "command" },
      },
    },
  ],
  // Card GV23's statistics: plain, and against a budget (its service level rows).
  guardStats: () => [
    { body: {} },
    {
      body: {
        budget: {
          p50_ms: 10,
          p99_ms: 50,
          stages_ms: { resolve: 2, fetch: 15, filter: 5, rank: 10, record: 8 },
          source: "gv31",
        },
      },
    },
  ],
  // Card GV24: view as bob (who reaches team:y, which ann does not) and cat;
  // with the clearance policy's purpose (audit), which every other refuses.
  guardViewAs: ({ asker }) => [
    { body: { actor: asker, as: BOB, question: "deploy" } },
    { body: { actor: asker, as: CAT, question: "deploy", k: 1 } },
    { body: { actor: asker, as: BOB, question: "deploy", purpose: "audit" } },
  ],
  // Card GV24's withheld-recall counts: every asker's guards, refused under the option.
  guardWithheld: () => [{ body: {} }, { body: { minimum: 10 } }],
  viewer: () => [{}],
  health: () => [{}],
};

/** Every path a value holds, array elements written `[]` (an empty array or object counts as set). */
export function valuePaths(v: unknown, path = ""): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => valuePaths(x, `${path}[]`));
  if (isObject(v))
    return Object.entries(v).flatMap(([k, x]) => {
      const p = path === "" ? k : `${path}.${k}`;
      return [p, ...valuePaths(x, p)];
    });
  return [];
}

/**
 * Every request field path the kit's calls of `route` set (card GV31's
 * third fix pass), as A at either level and with hidden ids to name; `plan`
 * on a person act, which the delegated setup adds to the body.
 */
export function kitRequestPaths(route: string): Set<string> {
  const out = new Set<string>();
  for (const level of ["person", "team"] as const) {
    const ctx = { asker: askerOf(level), hidden: [hiddenItemId(1), hiddenItemId(2)], readId: "r" };
    for (const req of REQUESTS[route]?.(ctx) ?? [])
      for (const p of valuePaths(req.body)) out.add(p);
  }
  // The delegated setup adds a plan to a person act, and the record of the ask.
  const r = ROUTES.find((x) => x.id === route);
  const top = r === undefined ? new Set<string>() : topFields(r);
  if (Object.hasOwn(PLAN_OF, route) || top.has("plan")) out.add("plan");
  if (top.has("asked")) out.add("asked");
  return out;
}

/** The routes with no requests here, and the requests naming no route. */
export function requestCoverage(routes: readonly Pick<Route, "id">[]) {
  const ids = new Set(routes.map((r) => r.id));
  return {
    missing: [...ids].filter((id) => !Object.hasOwn(REQUESTS, id)),
    stale: Object.keys(REQUESTS).filter((id) => !ids.has(id)),
  };
}

/**
 * The route order A calls in: reads first, so explain names A's first read,
 * and resume last, so the plans asked for in between see A's pause.
 */
export function callPlan(ctx: Omit<Ctx, "readId">): { route: Route; req: Req }[] {
  // Erase last of the routes: A's own offboarding ends what A may read of its own scope.
  const rank = (r: Route) =>
    r.id === "read"
      ? 0
      : r.id === "erase"
        ? 4
        : r.id === "resume"
          ? 3
          : LISTS.has(r.id)
            ? 2
            : // The confirmation after its check, so the check sees the guess standing.
              r.id === "twinConfirm"
              ? 1.5
              : 1;
  const order = [...ROUTES].sort((a, b) => rank(a) - rank(b));
  const plan = order.flatMap((route) =>
    (REQUESTS[route.id]?.({ ...ctx, readId: "{read}" }) ?? []).map((req) => ({
      route,
      req: req.when === undefined ? withKind(route.id, req) : req,
    })),
  );
  // Last of all, a write under a hidden id: it lands in L1 alone, so nothing
  // is asked after it (the two logs then differ in what A may read).
  const write = ROUTES.find((r) => r.id === "write") as Route;
  const held = ctx.hidden[0];
  if (held !== undefined)
    plan.push({
      route: write,
      req: {
        body: { actor: ctx.asker, item: ownItem(ctx.asker, "team:x", held) },
        when: "hidden-id",
      },
    });
  return plan;
}

/** The lists asked after the acts that fill them (A's own opt-outs, marks, notices). */
const LISTS = new Set([
  "consent",
  "twinHoldMarks",
  "notices",
  "withholds",
  "approvals",
  "twinHeld",
  "twinAsks",
]);

/** A request tagged with its kind as the declared list reads it (a seq-addressed one). */
function withKind(route: string, req: Req): Req {
  const kind = requestKind(route, req.body);
  return kind === undefined ? req : { ...req, when: kind };
}

// ---------------------------------------------------------- the comparison

/** One difference between A's two answers: where, and the two sides. */
export interface Diff {
  route: string;
  call: number;
  when: When | undefined;
  /** "status", "header:<name>", or a field path with [] for any array index. */
  path: string;
  l1: unknown;
  l2: unknown;
  /** The two answers whole and what they were asked with, for a kept entry's constraint. */
  ctx?: DiffContext;
}

/** An item the asker may read, as an `asker-item` constraint checks it. */
export interface AskerItem {
  scope: string;
  /** Absent for an id A named in its own refused act that recorded no item. */
  class?: string;
}

/** What a kept entry's constraint is judged against (Constraint's placeholders). */
export interface DiffContext {
  req: unknown;
  b1: unknown;
  b2: unknown;
  now: string;
  policy: string;
  /** The plan the request's key was made on, when an agent minted it (the minted setup). */
  plan?: string;
  /**
   * The ids of the items the asker may read in each log (card GV31's sixth
   * fix pass): an `asker-item` constraint holds on a side only for one of its
   * own; absent, it holds for none. Each with its scope and class (the
   * seventh): where the request names an item, a named id must be one of
   * the same scope and class, as a budget's victim and the write's own are.
   */
  readable?: [ReadonlyMap<string, AskerItem>, ReadonlyMap<string, AskerItem>];
  /** The side a constraint is judged on (set by constraintHolds). */
  side?: 0 | 1;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Every path at which `a` and `b` differ, array indices written []. */
export function fieldDiffs(
  a: unknown,
  b: unknown,
  path = "",
): { path: string; l1: unknown; l2: unknown }[] {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return [{ path: path || "(body)", l1: a.length, l2: b.length }];
    return a.flatMap((x, n) => fieldDiffs(x, b[n], `${path}[]`));
  }
  if (isObject(a) && isObject(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.flatMap((k) => {
      const p = path === "" ? k : `${path}.${k}`;
      if (!(k in a) || !(k in b)) return [{ path: p, l1: a[k], l2: b[k] }];
      return fieldDiffs(a[k], b[k], p);
    });
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ path: path || "(body)", l1: a, l2: b }];
}

/** The differences between two answers to one request. */
export function answerDiffs(
  route: string,
  call: number,
  when: When | undefined,
  a: Answer,
  b: Answer,
  context?: Omit<DiffContext, "b1" | "b2">,
): Diff[] {
  const out: Diff[] = [];
  if (a.status !== b.status)
    out.push({ route, call, when, path: "status", l1: a.status, l2: b.status });
  for (const key of new Set([...Object.keys(a.headers), ...Object.keys(b.headers)])) {
    // The length follows the body: a field that differs is found in the body.
    if (key === "content-length") continue;
    if (a.headers[key] !== b.headers[key])
      out.push({
        route,
        call,
        when,
        path: `header:${key}`,
        l1: a.headers[key],
        l2: b.headers[key],
      });
  }
  if (a.text === b.text) return out;
  let ja: unknown;
  let jb: unknown;
  try {
    ja = JSON.parse(a.text);
    jb = JSON.parse(b.text);
  } catch {
    return [...out, { route, call, when, path: "(body)", l1: a.text, l2: b.text }];
  }
  const ctx = context === undefined ? undefined : { ...context, b1: ja, b2: jb };
  return [
    ...out,
    ...fieldDiffs(ja, jb).map((d) => ({ route, call, when, ...d, ...(ctx ? { ctx } : {}) })),
  ];
}

/** The declared entry that covers `d`, under the option or not; undefined when none does. */
export function declaredFor(
  d: Diff,
  noninterference: boolean,
  list: readonly Disclosure[] = DISCLOSURES,
): Disclosure | undefined {
  return list.find(
    (e) =>
      e.route === d.route &&
      (e.when === undefined || e.when === d.when) &&
      // Under the option a removed field is gone from the answer; only kept ones may still differ.
      (!noninterference || e.under === "kept") &&
      covers(e.field, d.path) &&
      (e.under !== "kept" || keptHolds(e, d)) &&
      // A reworded entry with a constraint accepts only what it states (card
      // GV31's sixth fix pass), the descriptive wording core gives without
      // the option.
      (e.under !== "reworded" || e.constraint === undefined || constraintHolds(e, d)),
  );
}

/**
 * Whether a kept entry allows `d` (card GV31's third fix pass): a text only
 * where its pattern matches, any other value only within its constraint on
 * both sides of the pair; an entry with neither allows nothing.
 */
function keptHolds(e: Disclosure, d: Diff): boolean {
  if (e.pattern !== undefined)
    return (
      sameBut(placed(e.pattern, d.ctx, true), d.l1, d.l2) &&
      (e.constraint === undefined || constraintHolds(e, d))
    );
  return e.constraint !== undefined && constraintHolds(e, d);
}

function constraintHolds(e: Disclosure, d: Diff): boolean {
  const ctx = d.ctx;
  if (ctx === undefined || e.constraint === undefined) return false;
  return ([ctx.b1, ctx.b2] as const).every((body, side) =>
    valuesAt(body, e.field).every((v) =>
      satisfies(e.constraint as Constraint, v, { ...ctx, side: side as 0 | 1 }),
    ),
  );
}

/** Every value at `field` in `body` (`name[]` each element, `*` any key, `**` any depth); none when absent. */
export function valuesAt(body: unknown, field: string): unknown[] {
  const walk = (v: unknown, segs: readonly string[]): unknown[] => {
    if (segs.length === 0) return v === undefined ? [] : [v];
    const [head, ...rest] = segs as [string, ...string[]];
    if (head === "**")
      return [
        ...walk(v, rest),
        ...(Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []).flatMap((x) =>
          walk(x, segs),
        ),
      ];
    if (!isObject(v)) return [];
    const array = head.endsWith("[]");
    const key = array ? head.slice(0, -2) : head;
    const xs = key === "*" ? Object.values(v) : Object.hasOwn(v, key) ? [v[key]] : [];
    return xs.flatMap((x) =>
      array && Array.isArray(x) ? x.flatMap((y) => walk(y, rest)) : walk(x, rest),
    );
  };
  return walk(body, field.split("."));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with each placeholder replaced by what it stands for (escaped for a pattern). */
function placed(text: string, ctx: DiffContext | undefined, pattern: boolean): string {
  const req = (ctx?.req ?? {}) as {
    actor?: { id?: string };
    item?: { id?: string; scope?: string; provenance?: { ref?: string } };
  };
  const values: Record<string, string | undefined> = {
    actor: req.actor?.id,
    item: req.item?.id,
    scope: req.item?.scope,
    ref: req.item?.provenance?.ref,
    policy: ctx?.policy,
    now: ctx?.now,
    plan: ctx?.plan,
  };
  return text.replace(/\{(actor|item|scope|ref|policy|now|plan)\}/g, (_, name: string) => {
    const v = values[name];
    // A placeholder the request does not fill matches nothing.
    if (v === undefined) return pattern ? "(?!)" : "\u0000";
    return pattern ? escapeRe(v) : v;
  });
}

/** The fields of an item the plane sets on a write, each constrained; every other field is as sent. */
const PLANE_SET: Readonly<Record<string, Constraint>> = {
  status: { kind: "enum", values: ["active", "candidate"] },
  version: { kind: "range", min: 1, max: 1, why: "a new item's first version" },
  // Where the store keeps it: the store's name and the item's own id (the
  // files store's file is named by the id: <id>.md).
  store_ref: {
    kind: "nullable",
    of: {
      kind: "object",
      fields: {
        adapter: { kind: "enum", values: ["fake", "files"] },
        key: { kind: "match", pattern: "{item}(?:\\.md)?" },
      },
    },
  },
  provenance: {
    kind: "object",
    fields: {
      kind: { kind: "enum", values: ["user", "document", "tool", "model", "import"] },
      ref: { kind: "match", pattern: "{ref}" },
      hash: { kind: "match", pattern: "sha256:[0-9a-f]{64}" },
      actor: { kind: "match", pattern: "{actor}" },
    },
  },
};

/** Whether `v` meets `c` (Constraint's grammar), judged against the request and the call. */
export function satisfies(c: Constraint, v: unknown, ctx: DiffContext): boolean {
  switch (c.kind) {
    case "declared":
      return true;
    case "enum":
      return typeof v === "string" && c.values.some((x) => placed(x, ctx, false) === v);
    case "match":
      return typeof v === "string" && new RegExp(`^(?:${placed(c.pattern, ctx, true)})$`).test(v);
    case "range":
      return (
        typeof v === "number" &&
        v >= c.min &&
        v <= c.max &&
        (c.step === undefined || v % c.step === 0)
      );
    case "nullable":
      return v === null || satisfies(c.of, v, ctx);
    case "array":
      return Array.isArray(v) && v.length <= c.max && v.every((x) => satisfies(c.of, x, ctx));
    case "object":
      return (
        isObject(v) &&
        Object.entries(v).every(
          ([k, x]) => Object.hasOwn(c.fields, k) && satisfies(c.fields[k] as Constraint, x, ctx),
        )
      );
    case "record":
      return (
        isObject(v) &&
        Object.entries(v).every(
          ([k, x]) => new RegExp(`^(?:${c.key})$`).test(k) && satisfies(c.of, x, ctx),
        )
      );
    case "asker-item": {
      if (typeof v !== "string" || ctx.readable === undefined || ctx.side === undefined)
        return false;
      const known = ctx.readable[ctx.side].get(v);
      if (known === undefined) return false;
      const sent = (ctx.req as { item?: { scope?: unknown; class?: unknown } } | undefined)?.item;
      return (
        sent === undefined ||
        ((sent.scope === undefined || sent.scope === known.scope) &&
          (sent.class === undefined || known.class === undefined || sent.class === known.class))
      );
    }
    case "own-item": {
      if (v === null) return true;
      const sent = (ctx.req as { item?: Record<string, unknown> } | undefined)?.item;
      if (!isObject(v) || sent === undefined) return false;
      return Object.entries(v).every(([k, x]) => {
        const own = PLANE_SET[k];
        if (own !== undefined) return satisfies(own, x, ctx);
        return JSON.stringify(x) === JSON.stringify(sent[k]);
      });
    }
  }
}

/** Whether two values are the same text once every match of `pattern` is taken out. */
function sameBut(pattern: string, a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const re = new RegExp(pattern, "g");
  return a.replace(re, "") === b.replace(re, "");
}

/**
 * Whether an answer is the route's real branch: a 200 that is not a refusal
 * (no deny, nothing answered false) and carries something (a field other
 * than the policy label or a reason that is not null, empty or false).
 */
export function substantive(a: Answer): boolean {
  if (a.status !== 200) return false;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(a.text) as Record<string, unknown>;
  } catch {
    return false;
  }
  const event = body.event as { decision?: unknown } | undefined;
  if (body.decision === "deny" || event?.decision === "deny" || body.answered === false)
    return false;
  const meta = new Set(["policy", "reason", "label", "rule", "at", "format", "notes"]);
  return Object.entries(body).some(
    ([k, v]) =>
      // A policy label is metadata; a policy document (GET /policy) is the answer.
      !(meta.has(k) && typeof v === "string") &&
      v !== null &&
      v !== false &&
      v !== 0 &&
      !(Array.isArray(v) && v.length === 0) &&
      !(isObject(v) && Object.keys(v).length === 0),
  );
}

/** Whether a request writes into a scope the asker may write to but whose level it may not read. */
function unreadScope(route: Route, req: Req, policy: Policy, asker: Actor): When | undefined {
  if (route.id !== "write") return undefined;
  const scope = (req.body as { item?: { scope?: string } } | undefined)?.item?.scope;
  if (scope === undefined || !asker.memberships.includes(scope)) return undefined;
  return readableScope(policy, asker, scope) ? undefined : "unread-scope";
}

// --------------------------------------------------------------- one run

export interface RunResult {
  diffs: Diff[];
  /** How many of A's calls each run made. */
  calls: number;
  /** The hidden operations that ran (an inapplicable one is skipped). */
  ran: HiddenOp["kind"][];
  /** The routes some call of which reached its real branch in L1 (`substantive`). */
  reached: Set<string>;
}

/**
 * Builds L1 and L2 for `c` over `open`, calls every route as A on both in
 * lockstep, and returns every difference between the two answers.
 */
export async function runCase(
  open: OpenDb,
  c: Case,
  noninterference: boolean,
  extra: {
    plant?: Plant;
    inspect?: (route: string, a: Answer, b: Answer, body: unknown) => void;
  } = {},
): Promise<RunResult> {
  const setup = c.setup ?? "plain";
  const policy = setupPolicy(policyOf(c.policy), setup);
  const asker = askerOf(c.level);
  const l1 = await servedLog(open, policy, noninterference, asker, setup, extra.plant);
  const l2 = await servedLog(open, policy, noninterference, asker, setup, extra.plant);
  try {
    const made = await writeShared(l1);
    await writeShared(l2);
    const hiddenIds = hiddenItems(c);
    const plan = callPlan({ asker, hidden: hiddenIds });
    const byCall = new Map<number, HiddenOp[]>();
    for (const h of [...c.hidden].sort((x, y) => x.at - y.at))
      byCall.set(h.at, [...(byCall.get(h.at) ?? []), h.op]);
    let k = 0;
    const nextItem = () => hiddenItemId(++k);
    const ran: HiddenOp["kind"][] = [];
    const diffs: Diff[] = [];
    // Ids A was shown in L1's answers, named by later requests: its first
    // read's id and its first open finding's (the same in L2 when the two
    // agree, and if they do not, the difference is already counted).
    const shown: Record<string, string> = { ...made };
    const reached = new Set<string>();
    let checkpointed = false;
    let agentActed = false;
    for (const [i, { route, req }] of plan.entries()) {
      // The operator's checkpoint before the first audit statement, in both
      // logs at the same moment, before the others' acts of that call: a
      // server-wide act, not a hidden one; signed on a keyed log (a fixed test
      // key), so whether it is at the head moves with any act after it.
      if (route.id === "auditExport" && !checkpointed) {
        checkpointed = true;
        const at = new Date(T_CALLS + i * 1000 - 750).toISOString();
        for (const l of [l1, l2])
          if (setup === "keyed") writeCheckpoint(l.db, at, OPERATOR, { verify: ed25519Check });
          else writeCheckpoint(l.db, at);
      }
      for (const op of byCall.get(i) ?? []) {
        l2.hiddenNow(i);
        l2.hiddenReread(hiddenTime(i));
        if (applicable(c, op, policy)) {
          await runHidden(l2, op, hiddenTime(i), nextItem);
          ran.push(op.kind);
        } else for (let j = 0; j < HIDDEN_ITEMS[op.kind]; j++) nextItem();
      }
      // An act A's agent makes for A under delegated authority before A's
      // notices are listed, in both logs at the same moment: A's own act, so
      // its notice carries a seq that others' earlier acts move.
      if (route.id === "notices" && !agentActed) {
        agentActed = true;
        for (const l of [l1, l2]) {
          l.agentNow(i);
          const act = await l.plane.declareConsent(
            asker,
            { scope: ANN.id, source: "tool" },
            callTime(i),
            { delegated: true, forSeconds: 86_400 },
          );
          must("the agent's act for A", act.event.decision, ["allow", "deny"]);
        }
      }
      const resolved = substitute(req, shown);
      const { r1, r2, plans } =
        setup === "delegated" || setup === "delegate" || setup === "minted"
          ? await withPlans(route, resolved, l1, l2, i, noninterference)
          : { r1: resolved, r2: resolved };
      const when = req.when ?? unreadScope(route, req, policy, asker);
      if (plans !== undefined && plans[0] !== plans[1])
        diffs.push({
          route: route.id,
          call: i,
          when,
          path: "request.plan",
          l1: plans[0],
          l2: plans[1],
        });
      const a = await l1.call(route, r1, i);
      const b = await l2.call(route, r2, i);
      capture(route.id, a, shown);
      extra.inspect?.(route.id, a, b, r1.body);
      if (substantive(a)) reached.add(route.id);
      diffs.push(
        ...answerDiffs(route.id, i, when, a, b, {
          req: r1.body,
          now: callTime(i),
          policy: policy.id,
          ...(setup === "minted" ? { plan: mintPlan(asker) } : {}),
        }),
      );
    }
    // Card GV32b: whatever route or hidden act appended it, every event of a
    // governed workspace names the policy it was decided under.
    if (setup === "governed")
      for (const l of [l1, l2]) {
        const unnamed = l.plane.events().filter((e) => e.policy_sha256 === undefined);
        must(
          `every governed event names its policy (${unnamed.map((e) => `${e.op} ${e.policy_id}`).join(", ")})`,
          unnamed.length === 0 ? "allow" : "deny",
        );
      }
    return { diffs, calls: plan.length, ran, reached };
  } finally {
    l1.close();
    l2.close();
  }
}

/**
 * Card GV72: the shared history served from one log per backend, and every
 * request of the plan as A, for a test that asks each world the same thing.
 * `ready` puts the ids earlier answers showed into a request, as runCase does.
 */
export async function worldsOf(opens: readonly OpenDb[], setup: Setup) {
  const policy = setupPolicy(policyOf("clearance"), setup);
  const asker = askerOf("person");
  const worlds: Served[] = [];
  const shown: Record<string, string> = {};
  for (const open of opens) {
    const world = await servedLog(open, policy, false, asker, setup);
    Object.assign(shown, await writeShared(world));
    worlds.push(world);
  }
  return {
    worlds,
    asker,
    plan: callPlan({ asker, hidden: [hiddenItemId(1), hiddenItemId(2)] }),
    ready: (req: Req) => substitute(req, shown),
    note: (route: string, answer: Answer) => capture(route, answer, shown),
  };
}

/** The memory bob's store holds before call `i` (runRoutes, `foreign`). */
export const foreignId = (i: number) => uuid(7, 0, i);

/**
 * Card GV21: every request of the plan as A in one world over `open`, each
 * route by its requests above, so a route added to the table is asked too;
 * `around` runs each call (it may lose the connection in the middle), and
 * `expected` names the errors a call may end with. With `foreign`, the store is
 * bob's, and before each call he has written another private memory in it,
 * outside the plane, which the server adopts before A's next read.
 */
export async function runRoutes(
  open: OpenDb,
  noninterference: boolean,
  expected: (e: unknown) => boolean,
  around: (route: Route, i: number, call: () => Promise<Answer>) => Promise<unknown>,
  foreign = false,
): Promise<void> {
  const asker = askerOf("person");
  const l = await servedLog(
    open,
    policyOf("medium"),
    noninterference,
    asker,
    "plain",
    undefined,
    expected,
    foreign ? "bob" : "ann",
  );
  try {
    const shown: Record<string, string> = { ...(await writeShared(l)) };
    let checkpointed = false;
    for (const [i, { route, req }] of callPlan({ asker, hidden: [] }).entries()) {
      if (route.id === "auditExport" && !checkpointed) {
        checkpointed = true;
        writeCheckpoint(l.db, new Date(T_CALLS + i * 1000 - 750).toISOString());
      }
      if (foreign)
        await l.deps.adapter.write(
          item(foreignId(i), BOB, BOB.id, "what bob alone may read") as MemoryItem,
        );
      await around(route, i, async () => {
        const a = await l.call(route, substitute(req, shown), i);
        capture(route.id, a, shown);
        return a;
      });
    }
  } finally {
    l.close();
  }
}

type Body = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
/**
 * The person acts (card TW62) an agent under A's delegated authority makes,
 * by route: the plan request each body stands for. In the delegated setup
 * the kit asks L1's served plane for the plan and sends it in the body to
 * both logs, as the MCP tool does after its confirm step, so the act's
 * allowing branch is reached, and a plan that names what only one log holds
 * (a position of the log) moves the decision in the other.
 */
const PLAN_OF: Readonly<Record<string, (b: Body) => PlanRequest | undefined>> = {
  withdrawConsent: (b) => ({ act: "consent-withdraw", id: str(b.id) ?? "" }),
  seeConsent: (b) => ({ act: "consent-seen", id: str(b.id) ?? "" }),
  releaseWithhold: (b) => ({ act: "withhold-release", id: str(b.id) ?? "" }),
  resume: () => ({ act: "withhold-resume" }),
  // An agent's declaration, withhold or pause beyond its bound (cards TW40, TW11).
  declareConsent: (b) => ({
    act: "consent-declare",
    opt_out: b.opt_out,
    ...(typeof b.for_seconds === "number" ? { for_seconds: b.for_seconds } : {}),
  }),
  withhold: (b) => ({
    act: "withhold-set",
    ...(str(b.item_id) === undefined ? {} : { item_id: str(b.item_id) }),
    ...(str(b.facet) === undefined ? {} : { facet: str(b.facet) }),
    ...(str(b.level) === undefined ? {} : { level: str(b.level) }),
    ...(str(b.until) === undefined ? {} : { until: str(b.until) }),
    ...(typeof b.for_seconds === "number" ? { for_seconds: b.for_seconds } : {}),
  }),
  pause: (b) => ({
    act: "withhold-pause",
    ...(str(b.until) === undefined ? {} : { until: str(b.until) }),
    ...(typeof b.for_seconds === "number" ? { for_seconds: b.for_seconds } : {}),
  }),
  twinHoldUnmark: (b) => ({ act: "hold-unmark", id: str(b.mark_id) ?? "" }),
  twinHoldMark: (b) => ({
    act: "hold-mark",
    ...(str(b.facet) === undefined ? {} : { facet: str(b.facet) }),
    ...(str(b.asker) === undefined ? {} : { asker: str(b.asker) }),
    ...(b.all === true ? { all: true } : {}),
  }),
  seeNotice: (b) => ({ act: "notice-seen", id: str(b.id) ?? "" }),
  twinHeldRelease: (b) => ({ act: "hold-release", id: str(b.item_id) ?? "" }),
  twinHeldEdit: (b) => ({
    act: "hold-edit",
    id: str(b.item_id) ?? "",
    reply: b.reply as NonNullable<PlanRequest["reply"]>,
  }),
  twinConfirm: (b) => ({ act: "confirm", id: str(b.item_id) ?? "" }),
  // Card GV50, item 4: an offboarding as it stands.
  erase: (b) => ({
    act: "offboard",
    id: str(b.person) ?? "",
    ...(Array.isArray(b.handover)
      ? { handover: b.handover as NonNullable<PlanRequest["handover"]> }
      : {}),
  }),
  answerAsk: (b) => ({
    act: "ask-answer",
    id: str(b.ask_id) ?? "",
    ...(str(b.note) === undefined ? {} : { note: str(b.note) }),
    ...(str(b.item_id) === undefined ? {} : { item_id: str(b.item_id) }),
    ...(str(b.expires) === undefined ? {} : { expires: str(b.expires) }),
  }),
  refuse: (b) => ({ act: "ask-decline", id: str(b.item_id) ?? "" }),
};

/**
 * The bodies a person act is sent with to each log, with the plan each
 * log's served plane words for it, and those plans. The two plans are A's
 * input as each world's agent would make it: when they differ, the plan
 * itself names what A may not read (a position of the log), which the kit
 * records as a difference at `request.plan`. Under the option it must not
 * happen, and L1's plan is sent to both (the same body); without it each
 * log gets its own, so the act's decision is judged apart from its words.
 */
async function withPlans(
  route: Route,
  req: Req,
  l1: Served,
  l2: Served,
  i: number,
  option: boolean,
): Promise<{ r1: Req; r2: Req; plans?: [string | null, string | null] }> {
  const body = req.body as Body | undefined;
  if (body === undefined) return { r1: req, r2: req };
  const top = topFields(route);
  // The MCP surface's record that it asked the person, who accepted.
  const asked: Body = top.has("asked") ? { asked: "elicitation" } : {};
  const ask = PLAN_OF[route.id]?.(body);
  // An act whose plan is the surface's own words (an import, a key) names
  // one the plane never worded: refused alike in both logs.
  const p1 = ask === undefined ? (top.has("plan") ? UNSHOWN_PLAN : null) : await l1.planOf(ask, i);
  const p2 = ask === undefined ? p1 : await l2.planOf(ask, i);
  const sent = (plan: string | null): Req => ({
    ...req,
    body: { ...body, ...asked, ...(plan === null ? {} : { plan }) },
  });
  return { r1: sent(p1), r2: sent(option ? p1 : p2), plans: [p1, p2] };
}

/** A plan no plane worded: what an agent that skipped the confirm step names. */
const UNSHOWN_PLAN = "a plan this act was never shown";

/** The top-level fields of a route's request schema. */
const topFieldsOf = new Map<string, Set<string>>();
function topFields(route: Pick<Route, "id" | "request">): Set<string> {
  let out = topFieldsOf.get(route.id);
  if (out === undefined) {
    const schema =
      route.request === undefined
        ? {}
        : (z.toJSONSchema(route.request, { unrepresentable: "any", io: "input" }) as {
            properties?: Record<string, unknown>;
          });
    out = new Set(Object.keys(schema.properties ?? {}));
    topFieldsOf.set(route.id, out);
  }
  return out;
}

// ---------------------------------------------- what each setup really sets

/** A value as the settings check compares it: absent, a function, an object's shape, or the value. */
function fingerprint(name: string, v: unknown): string {
  if (v === undefined || v === null) return "absent";
  // Who may read the statistics is a function; what it answers is what varies.
  if (name === "statsAllowed" && typeof v === "function")
    return `answers ${String((v as () => unknown)())}`;
  if (typeof v === "function") return "function";
  if (typeof v === "object") {
    const ctor = (v as object).constructor?.name ?? "object";
    // A wrapper marks itself with a symbol (the attesting log handle).
    const marks = Object.getOwnPropertySymbols(v).length;
    return `${ctor}:${Object.keys(v as object)
      .sort()
      .join(",")}${marks > 0 ? `+${marks} marks` : ""}`;
  }
  return JSON.stringify(v);
}

/**
 * What one call's handler is given under `setup` (and the option): every
 * RouteContext member, every workspace field and every deps field, each as
 * `fingerprint` writes it (card GV31's fourth review: the selector test
 * checks that each setup a setting is mapped to really changes it). Taken by
 * wrapping POST /scopes' handler for one call, then restoring it.
 */
export async function settingsOf(setup: Setup, option = false): Promise<Record<string, string>> {
  const asker = askerOf("person");
  const s = await servedLog(
    () => openSqlite(":memory:"),
    setupPolicy(policyOf("medium"), setup),
    option,
    asker,
    setup,
  );
  // POST /scopes, and the guard statistics, whose handler alone is told who may read them.
  type Wrapped = Route & { handler: Route["handler"] };
  const routes = ["listScopes", "guardStats"].map(
    (id) => ROUTES.find((r) => r.id === id) as Wrapped,
  );
  const originals = routes.map((r) => r.handler);
  let seen: Record<string, unknown> | undefined;
  routes.forEach((r, n) => {
    const original = originals[n] as Route["handler"];
    r.handler = (ctx: Parameters<Route["handler"]>[0]) => {
      seen = { ...(seen ?? {}), ...(ctx as unknown as Record<string, unknown>) };
      return original(ctx);
    };
  });
  try {
    await s.call(routes[0] as Route, { body: { actor: asker } }, 0);
    await s.call(routes[1] as Route, { body: {} }, 1);
  } finally {
    routes.forEach((r, n) => {
      r.handler = originals[n] as Route["handler"];
    });
    s.close();
  }
  if (seen === undefined) throw new Error(`kit: no handler call under ${setup}`);
  const out: Record<string, string> = {};
  const workspace = seen.workspace as Record<string, unknown>;
  const deps = workspace.deps as Record<string, unknown>;
  for (const [k, v] of Object.entries(seen)) out[k] = fingerprint(k, v);
  for (const k of Object.keys(workspace)) out[k] = fingerprint(k, workspace[k]);
  for (const k of [...Object.keys(deps), "keyProvider", "digest"]) out[k] = fingerprint(k, deps[k]);
  // The store's adapter and root, which the files setup changes.
  const store = workspace.store as { name?: string; root?: string } | null;
  out.store = `${store?.name ?? "none"}:${store?.root ?? ""}`;
  out.adapter = String(
    (deps.adapter as { name?: unknown } | undefined)?.name ?? fingerprint("adapter", deps.adapter),
  );
  return out;
}

// ------------------------------------------------- budget evictions A reads

/**
 * Card GV31's fourth and fifth fix passes: a budget eviction in a scope the
 * asker may read. `utility-coread`: a team scope A writes to, a semantic
 * budget of two evicting the least read, and in L2 a co-member's read A may
 * not see, which moves the victim. `utility-withhold`: a person scope A is a
 * member of whose owner, in L2, writes two items withheld from every other
 * reader, one live (the budget counts it) and one past its ttl (A's sweep
 * retires it). `recency`: the team scope by recency, others' acts out of A's
 * reach moving only the log's seqs. `protect-withhold`: the person scope under
 * trust.protect_trusted, where A's second write is a model's: it lands in L1
 * and is refused in L2, whose withheld item fills the budget.
 * `withheld-victim` (card GV31's sixth fix pass): bob's item, withheld from
 * every other reader, is written before A's first and is the victim A's
 * second write evicts; for A, L2 must be L1, the world where it never existed.
 */
export type EvictionVariant =
  | "utility-coread"
  | "utility-withhold"
  | "recency"
  | "protect-withhold"
  | "withheld-victim";
export const EVICTION_VARIANTS: readonly EvictionVariant[] = [
  "utility-coread",
  "utility-withhold",
  "recency",
  "protect-withhold",
  "withheld-victim",
];

/**
 * A's writes into the scope under `variant`, the hidden act placed before
 * the write it moves, then A's sweep of the scope (POST /retain) and A's
 * timeline (POST /events), every difference judged under the request kind
 * `eviction-choice`. Beside the answers, the victim each log retired, read
 * from the log (the option answers its id null), so the channel is reported
 * however the answer words it. After the victim moves the two logs no longer
 * agree on what A may read, so the case stops there, as a write under a held
 * id does.
 */
export async function evictionCase(
  open: OpenDb,
  variant: EvictionVariant,
  noninterference: boolean,
): Promise<Diff[]> {
  const person =
    variant === "utility-withhold" ||
    variant === "protect-withhold" ||
    variant === "withheld-victim";
  const scope = person ? "person:bob" : "team:x";
  const level = person ? "person" : "team";
  const base = loadPreset("medium");
  const policy = parsePolicy(
    JSON.stringify({
      ...base,
      id: `test.gv31-evict-${variant}`,
      retention: [
        ...base.retention.filter((r) => !(r.scope === level && r.class === "semantic")),
        {
          scope: level,
          class: "semantic",
          ttl: null,
          budget: 2,
          eviction: variant === "recency" ? "recency" : "utility",
        },
      ],
      ...(variant === "protect-withhold"
        ? { trust: { ...(base.trust ?? {}), protect_trusted: "on" } }
        : {}),
    }),
    `gv31-evict-${variant}`,
  );
  // A member of bob's person scope for the person variants; ann otherwise.
  const asker: Actor = person
    ? {
        id: "person:hr",
        level: "person",
        memberships: ["person:hr", "person:bob"],
        source: "user",
      }
    : askerOf("person");
  const l1 = await servedLog(open, policy, noninterference, asker);
  const l2 = await servedLog(open, policy, noninterference, asker);
  const route = (id: string) => ROUTES.find((r) => r.id === id) as Route;
  const diffs: Diff[] = [];
  let last: DiffContext | undefined;
  const ask = async (r: Route, req: Req, i: number) => {
    const a = await l1.call(r, req, i);
    const b = await l2.call(r, req, i);
    // The items A may read in each log now: its scopes' items, less any withheld from it.
    const readableIn = (s: Served) => {
      const withheld = withholdLookup(s.db, callTime(i), policy);
      // And the ids A named in its own refused acts (a write the gate denied): its own input.
      // A refusal may record no item; its scope is the one it was to land in,
      // and its class the one A sent (its own input), so none is checked.
      const named = s.plane
        .events()
        .filter((e) => e.actor === asker.id && e.decision === "deny" && e.item_id !== null)
        .map((e): [string, AskerItem] => [
          e.item_id as string,
          e.item ? { scope: e.item.scope, class: e.item.class } : { scope: e.scope_to ?? "" },
        ]);
      return new Map<string, AskerItem>([
        ...currentItems(s.db)
          .filter((x) => readableScope(policy, asker, x.scope) && withheld(asker, x) !== true)
          .map((x): [string, AskerItem] => [x.id, { scope: x.scope, class: x.class }]),
        ...named,
      ]);
    };
    const context = {
      req: req.body,
      now: callTime(i),
      policy: policy.id,
      readable: [readableIn(l1), readableIn(l2)] as [
        ReadonlyMap<string, AskerItem>,
        ReadonlyMap<string, AskerItem>,
      ],
    };
    diffs.push(...answerDiffs(r.id, i, "eviction-choice", a, b, context));
    return { ...context, b1: JSON.parse(a.text), b2: JSON.parse(b.text) };
  };
  try {
    // Recency's act before A's first write, so every seq A's items carry moves.
    const hiddenBefore =
      variant === "utility-coread"
        ? 2
        : variant === "recency" || variant === "withheld-victim"
          ? 0
          : 1;
    const writes = variant === "protect-withhold" ? 2 : 3;
    for (let i = 0; i < writes; i++) {
      if (i === hiddenBefore) {
        l2.hiddenNow(i);
        const at = hiddenTime(i);
        if (variant === "utility-coread") await l2.plane.read(BOB, { text: "first", at });
        else if (variant === "recency")
          await l2.plane.write(BOB, item(hiddenItemId(1), BOB, "team:y", "bob's note"), at);
        else {
          const own = (k: number, over: Partial<MemoryItem> = {}) =>
            item(hiddenItemId(k), BOB, "person:bob", `bob's own note ${k}`, over);
          await l2.plane.write(BOB, own(1), at);
          // A second one already past its ttl, which A's sweep retires.
          if (variant === "utility-withhold")
            await l2.plane.write(
              BOB,
              own(2, { ttl: 1, valid_from: "2026-10-01T00:00:00.000Z" }),
              at,
            );
          for (const k of variant === "utility-withhold" ? [1, 2] : [1])
            must(
              "bob's withhold",
              (await l2.plane.withhold(BOB, { item_id: hiddenItemId(k) }, at)).event.decision,
            );
        }
      }
      const words = ["first", "second", "third"][i] as string;
      // Under protect_trusted A's second write is a model's.
      const writer =
        variant === "protect-withhold" && i === 1 ? { ...asker, source: "model" } : asker;
      last = await ask(
        route("write"),
        {
          body: {
            actor: writer,
            item: ownItem(asker, scope, freshId(60 + i), `a ${words} deploy step`),
          },
          when: "eviction-choice",
        },
        i,
      );
    }
    const lastWrite = last;
    // The victim each log retired, whatever the answer says of it.
    const victim = (db: Db) =>
      db
        .prepare(
          "SELECT item_id FROM events WHERE op = 'evict' AND decision = 'allow' ORDER BY seq",
        )
        .all()
        .map((r) => r.item_id);
    // Only the victims A may read: one withheld from A is left out of every
    // answer A is given (card GV31's sixth fix pass), so it is no channel.
    const ofA = (s: Served, ids: unknown[]) => {
      const withheld = withholdLookup(s.db, callTime(writes), policy);
      const items = new Map(currentItems(s.db).map((x) => [x.id, x]));
      return ids.filter((id) => {
        const x = items.get(String(id));
        return x === undefined || withheld(asker, x) !== true;
      });
    };
    const v1 = ofA(l1, victim(l1.db));
    const v2 = ofA(l2, victim(l2.db));
    if (JSON.stringify(v1) !== JSON.stringify(v2))
      diffs.push({
        route: "write",
        call: writes - 1,
        when: "eviction-choice",
        path: "retention[].item_id",
        l1: v1.at(-1) ?? null,
        l2: v2.at(-1) ?? null,
        ...(lastWrite === undefined ? {} : { ctx: lastWrite }),
      });
    // A's sweep of the scope, then A's timeline.
    await ask(route("retain"), { body: { actor: asker, scope }, when: "eviction-choice" }, writes);
    await ask(route("events"), { body: { actor: asker }, when: "eviction-choice" }, writes + 1);
    // And A's audit statement of the window, counted for A (card GV31's sixth fix pass).
    await ask(
      route("auditExport"),
      {
        body: { actor: asker, from: "2000-01-01T00:00:00.000Z", to: "2100-01-01T00:00:00.000Z" },
        when: "eviction-choice",
      },
      writes + 2,
    );
    return diffs;
  } finally {
    l1.close();
    l2.close();
  }
}
/** What a later request may name from an answer A was given in L1. */
function capture(route: string, a: Answer, shown: Record<string, string>) {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(a.text) as Record<string, unknown>;
  } catch {
    return;
  }
  if (route === "read" && shown.read === undefined) {
    const id = (body.event as { id?: string } | undefined)?.id;
    if (id !== undefined) shown.read = id;
  }
  if (route === "findings" && shown.finding === undefined) {
    // The first finding that is not the shared conflict, which resolveConflict resolves.
    const id = (body.findings as { id?: string }[] | undefined)?.find(
      (f) => f.id !== SHARED.conflict,
    )?.id;
    if (id !== undefined) shown.finding = id;
  }
  const first = (name: string, id: unknown) => {
    if (shown[name] === undefined && typeof id === "string") shown[name] = id;
  };
  if (route === "declareConsent") {
    // The first opt-out A declares is withdrawn; the second stays, for its seen mark.
    const id = (body.opt_out as { id?: string } | null)?.id;
    if (shown.optout !== undefined && shown.optout !== id) first("optout2", id);
    first("optout", id);
  }
  if (route === "twinHoldMark") first("mark", (body.mark as { id?: string } | null)?.id);
  if (route === "withhold") first("withhold", (body.withhold as { id?: string } | null)?.id);
  if (route === "twinFact") first("fact", (body.item as { id?: string } | null)?.id);
}

/** A request with each "{name}" placeholder replaced by what A was shown (else a never-held id). */
function substitute(req: Req, shown: Record<string, string>): Req {
  const text = JSON.stringify({ body: req.body, params: req.params });
  if (!text.includes('"{')) return req;
  const replaced = JSON.parse(
    text.replace(/"\{(\w+)\}"/g, (_, name: string) => JSON.stringify(shown[name] ?? MISSING_ID)),
  ) as Pick<Req, "body" | "params">;
  return { ...req, ...replaced };
}

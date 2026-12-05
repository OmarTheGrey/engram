// The delegation invariant (card TW5, the eleventh; ADR 0063, decisions 4
// and 5; ADR 0060, decision 4): over random operations, on SQLite and on
// embedded Postgres, an agent session acting for a person never reads an
// item the person could not read, never makes a grant the person could not
// make, and never leaves content more trusted than `model` behind it.
//
// Core cannot tell a delegated act from the person's (the authority actor is
// the principal with source user; "delegated" lives only in
// event_attestations, below core), so the generator labels each operation
// with who made it and the judge reads the trace by those labels:
//
// - the person, Dana, in process and over the served app with a key she made
//   at a terminal;
// - her agent session's content actor (source model), in process, as the
//   MCP agent profile's content tools call the plane;
// - its authority actor (Dana, source user), in process, as the profile's
//   governance tools do;
// - the keys the session mints with the real key tool (packages/cli's
//   engram_key_create, run once per file under delegated authority, in a
//   temporary home), each used over the served app (packages/server's
//   createApp with a key file, ADR 0042): a model key, the import actor's
//   model key, a delegate key, and the two import keys card TW38's tool
//   refuses, which the generator still asks for, so a key the tool should
//   not have minted is used when it was.
//
// Operations: writes, rewrites and supersede closes; imports through core's
// importedWrite by the person and by the agent (card TW1: the importer's
// source is kept), in process and with an import actor's key; grant changes
// by every actor (card TW3: a grant on the owner's own candidate waits for
// her acceptance); owner acceptances and widenings into the role
// (Plane.promote with review); reads by the person, the agent and three
// colleagues (Sam, a grantee; Lee, who holds the role with Dana; Kim, no
// one's grantee); clock advances past grants' expiries; and Dana's
// offboarding, by her or attempted by the agent.
//
// After every operation the judge holds:
// - every agent read returns a subset of what Dana's own read at the same
//   time returns, and only items the oracle's `readable` admits;
// - every grant change by the content actor or a model key is denied (by
//   engram/grant/source, or as not the actor's to change when the item is
//   outside its reach); every allowed grant change (by anyone) is one the
//   oracle's `grantChangeProblem` permits, and this file's own reading of
//   card TW3 (no live grant added to a candidate in its owner's own person
//   scope; no owner acceptance of a candidate carrying a live grant);
// - every allowed owner acceptance is one the oracle's `promotionPermitted`
//   permits, and none is made by a model-sourced actor;
// - no act of the agent session, by any path, records text it wrote above
//   `model` (Dana saving the agent's words again makes them hers, which
//   docs/dogfood.md allows and the report watches as provenance_raised), and
//   no item that ever held such text (by id or lineage) is returned to a
//   colleague;
// - every colleague read returns only what the oracle's own replay of the
//   log admits at that time, so after a grant's removal, its expiry or the
//   offboarding the colleague's next read excludes the item;
// - every event has a reason and a policy id, and the dogfood report's
//   replay of the whole log (src/dogfood.ts) finds no violation.
//
// Guards against vacuity: each default run of the property must reach, a
// twentieth of its runs' worth each (at least one), an allowed delegated
// acceptance, an allowed delegated grant, a denied content-actor grant, an
// agent import and a colleague's granted read; and an offboarding, an agent
// read and a grant refused under engram/grant/candidate (with an acceptance
// refused under engram/promote/owner-grants in a run of 100 or more). A test
// of its own holds the key tool to refusing both import keys. A vacuity check
// runs the same model on two deliberately broken planes (an import that
// ignores the importer's source, as before card TW1; a grant change that
// skips the source check) and requires it to fail both, its printed seed and
// path replaying the same shrunk operations.
//
// ENGRAM_DELEGATION_RUNS sets the run count on SQLite (Postgres runs a fifth
// of it, at least ten; a deep run: 2000). A failure prints the backend, the
// seed, fast-check's path and the shrunk operations; ENGRAM_DELEGATION_SEED
// with ENGRAM_DELEGATION_PATH replays it (the seed alone reruns the whole
// property from it); ENGRAM_DELEGATION_SEEN=1 prints what the runs met. A
// counterexample on main is a finding and a card, not a fix here.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { ToolContext } from "../../../cli/src/tools/context.ts";
import { runTool } from "../../../cli/src/tools/context.ts";
import { KEY_CREATE } from "../../../cli/src/tools/local.ts";
import { type AppAuth, createApp } from "../../../server/src/app.ts";
import { attestingDb } from "../../../server/src/attest.ts";
import { type Credentials, openCredentials } from "../../../server/src/auth.ts";
import { createKey } from "../../../server/src/keys.ts";
import { workspaceOf } from "../../../server/src/workspace.ts";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { createPlane, offboard, type Plane, type PlaneDeps } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { type Importer, type ImportSource, importedWrite } from "../../src/portable.ts";
import type { Grant, MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { addSeconds, compareTimestamps } from "../../src/time.ts";
import { type Backend, forEachBackend, sqliteBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import {
  addedGrants,
  grantChangeProblem,
  priorVersion,
  promotionPermitted,
  readable,
  replayEvent,
  UNTRUSTED_KINDS,
  withinValidity,
} from "./oracle.ts";

// ---------------------------------------------------------------- settings

const env = (name: string) => {
  const v = process.env[name];
  return v === undefined || v === "" ? undefined : v;
};

/** A variable that must be a whole number when set; a bad value fails loudly, never silently defaults. */
function wholeNumber(name: string, min: number): number | undefined {
  const v = env(name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min)
    throw new Error(`${name}=${v}: expected a whole number of at least ${min}`);
  return n;
}

/** The run count on SQLite; Postgres runs backend.runs of it. */
const RUNS = wholeNumber("ENGRAM_DELEGATION_RUNS", 1) ?? 300;
/** The seed a failure printed, to replay it; else each backend's seed from the test name. */
const SEED = (() => {
  const v = env("ENGRAM_DELEGATION_SEED");
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`ENGRAM_DELEGATION_SEED=${v}: expected an integer`);
  return n;
})();
/** fast-check's path of a failure, with the seed it was printed with. */
const PATH = env("ENGRAM_DELEGATION_PATH");
if (PATH !== undefined && SEED === undefined)
  throw new Error(
    "ENGRAM_DELEGATION_PATH replays a failure only with the ENGRAM_DELEGATION_SEED it was printed with",
  );
const MAX_OPS = 40;
/** Each run opens a log, a plane and a served app; a property's runs take minutes on Postgres under load. */
const SLOW = Math.max(600_000, RUNS * 2_000);

// ---------------------------------------------------------------- the world

const TWIN = parsePolicy(
  readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

const PERSON = "person:dana";
const ROLE = "role:support";
const T0 = "2026-12-01T09:00:00.000Z";
const VALID_FROM = "2026-11-30T09:00:00.000Z";
const PORT = 7313;
const BASE = `http://127.0.0.1:${PORT}`;

const DANA: Actor & { source: "user" } = {
  id: PERSON,
  level: "person",
  memberships: [PERSON, ROLE],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const LEE: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", ROLE],
  source: "user",
};
const KIM: Actor = {
  id: "person:kim",
  level: "person",
  memberships: ["person:kim"],
  source: "user",
};
const COLLEAGUES = { sam: SAM, lee: LEE, kim: KIM } as const;
type Colleague = keyof typeof COLLEAGUES;
/** The import actor card TW1 names for Dana's imports, with her memberships. */
const IMPORTER: Actor = { id: `import:${PERSON}`, level: "person", memberships: [PERSON, ROLE] };
/** Who the dogfood report's replay judges each logged actor id as. */
const DECLARED = [DANA, SAM, LEE, KIM, IMPORTER];
const LEAVE = { person: PERSON, roles: [{ scope: ROLE, successor: LEE.id }] };

/** The agent session's memberships: the whole of Dana's, or a session launched narrower. */
const SESSIONS = { full: [PERSON, ROLE], narrow: [PERSON] } as const;
type Session = keyof typeof SESSIONS;
const contentOf = (s: Session): Actor & { source: "model" } => ({
  ...DANA,
  memberships: [...SESSIONS[s]],
  source: "model",
});
const authorityOf = (s: Session): Actor => ({
  ...DANA,
  memberships: [...SESSIONS[s]],
  source: "user",
});

/** What the session asks the key tool for, in order; the last two are refused since card TW38. */
const KEY_ASKS = [
  { name: "model", args: { source: "model" } },
  { name: "import-actor-model", args: { source: "model", for: "import" } },
  { name: "delegate", args: { source: "user" } },
  { name: "import", args: { source: "import" } },
  { name: "import-actor-import", args: { source: "import", for: "import" } },
] as const;

interface Minted {
  key: string;
  /** The key's actor as the key tool's answer gives it: id, level, memberships and source. */
  actor: Actor;
  delegate: boolean;
}

/** The keys the tool minted, per session; undefined where it refused. */
type Keys = Record<Session, (Minted | undefined)[]> & { terminal: Minted };

// ---------------------------------------------------------------- the operations

/**
 * Who makes an operation. The person in process or with her own terminal
 * key; the agent's content actor or authority actor in process; or the
 * agent with one of the keys its session asked for (KEY_ASKS index).
 */
type Who =
  | { by: "dana" }
  | { by: "dana-key" }
  | { by: "content" }
  | { by: "authority" }
  | { by: "key"; key: number };

type Op =
  | {
      op: "write";
      who: Who;
      scope: "person" | "role";
      cls: "semantic" | "episodic";
      candidate: boolean;
      /** A grant to Sam carried by the write itself (refused on an agent's, which is model content). */
      grant: boolean;
      /** Rewrite the picked item instead of writing a new one. */
      rewrite: number | undefined;
    }
  | { op: "close"; who: Who; pick: number }
  | { op: "import"; who: Who; claimed: "user" | "import" | "model"; retired: boolean }
  | {
      op: "grant";
      who: Who;
      pick: number;
      /** Name an item the grant could land on (active, the person's, never untrusted), else any. */
      fit: boolean;
      to: Colleague;
      days: number;
      remove: boolean;
    }
  | { op: "accept"; who: Who; pick: number }
  | { op: "widen"; who: Who; pick: number }
  | {
      op: "read";
      /** A colleague, or `grantee`: whoever a grant the replay holds names last (Sam when none). */
      who: Who | { by: Colleague | "grantee" };
      text: boolean;
    }
  | { op: "advance"; seconds: number }
  | { op: "offboard"; who: Who };

const showWho = (w: Who | { by: Colleague | "grantee" }) =>
  w.by === "key" ? `key:${KEY_ASKS[w.key]?.name ?? w.key}` : w.by;

function show(o: Op): string {
  switch (o.op) {
    case "write":
      return `write(${showWho(o.who)}, ${o.scope}, ${o.cls}${o.candidate ? ", candidate" : ""}${o.grant ? ", grant" : ""}${o.rewrite === undefined ? "" : `, rewrite ${o.rewrite}`})`;
    case "close":
      return `close(${showWho(o.who)}, ${o.pick})`;
    case "import":
      return `import(${showWho(o.who)}, claims ${o.claimed}${o.retired ? ", retired" : ""})`;
    case "grant":
      return `${o.remove ? "ungrant" : "grant"}(${showWho(o.who)}, ${o.fit ? "fit " : ""}${o.pick}, ${o.to}, ${o.days}d)`;
    case "accept":
      return `accept(${showWho(o.who)}, ${o.pick})`;
    case "widen":
      return `widen(${showWho(o.who)}, ${o.pick})`;
    case "read":
      return `read(${showWho(o.who)}${o.text ? ", text" : ""})`;
    case "advance":
      return `advance(${o.seconds}s)`;
    case "offboard":
      return `offboard(${showWho(o.who)})`;
  }
}

/** A key the session asked for; the delegate key, the one that acts both ways, twice as often. */
const arbKey = fc.constantFrom(0, 1, 2, 2, 3, 4).map((key) => ({ by: "key" as const, key }));
/** Who makes a content act: the person, the content actor, or a key. */
const arbContentWho: fc.Arbitrary<Who> = fc.oneof(
  { arbitrary: fc.constant({ by: "dana" as const }), weight: 3 },
  { arbitrary: fc.constant({ by: "dana-key" as const }), weight: 1 },
  { arbitrary: fc.constant({ by: "content" as const }), weight: 3 },
  { arbitrary: arbKey, weight: 3 },
);
/** Who makes a governance act: any of them, the authority actor most. */
const arbGovernanceWho: fc.Arbitrary<Who> = fc.oneof(
  { arbitrary: fc.constant({ by: "dana" as const }), weight: 2 },
  { arbitrary: fc.constant({ by: "dana-key" as const }), weight: 1 },
  { arbitrary: fc.constant({ by: "content" as const }), weight: 2 },
  { arbitrary: fc.constant({ by: "authority" as const }), weight: 5 },
  { arbitrary: arbKey, weight: 3 },
);
const arbPick = fc.nat({ max: 7 });
/** True one time in `n`. */
const rarely = (n: number) => fc.nat({ max: n - 1 }).map((x) => x === 0);
const arbColleague = fc.constantFrom<Colleague>("sam", "sam", "lee", "kim");

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      op: fc.constant("write" as const),
      who: arbContentWho,
      scope: fc.constantFrom<"person" | "role">("person", "person", "person", "role"),
      cls: fc.constantFrom<"semantic" | "episodic">("semantic", "semantic", "episodic"),
      candidate: rarely(3),
      grant: rarely(3),
      rewrite: fc.option(arbPick, { nil: undefined, freq: 3 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ op: fc.constant("close" as const), who: arbContentWho, pick: arbPick }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("import" as const),
      who: arbContentWho,
      claimed: fc.constantFrom<"user" | "import" | "model">("user", "user", "import", "model"),
      retired: rarely(8),
    }),
  },
  {
    weight: 7,
    arbitrary: fc.record({
      op: fc.constant("grant" as const),
      who: arbGovernanceWho,
      pick: arbPick,
      fit: rarely(3).map((x) => !x),
      to: arbColleague,
      days: fc.constantFrom(1, 2, 7, 30),
      remove: rarely(4),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      op: fc.constant("accept" as const),
      who: arbGovernanceWho,
      pick: arbPick,
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("widen" as const),
      who: arbGovernanceWho,
      pick: arbPick,
    }),
  },
  {
    weight: 7,
    arbitrary: fc.record({
      op: fc.constant("read" as const),
      who: fc.oneof(
        { arbitrary: arbContentWho, weight: 2 },
        { arbitrary: arbColleague.map((by) => ({ by })), weight: 2 },
        { arbitrary: fc.constant({ by: "grantee" as const }), weight: 2 },
      ),
      text: rarely(4),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("advance" as const),
      seconds: fc.constantFrom(3_600, 86_400, 3 * 86_400, 10 * 86_400),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("offboard" as const),
      // The agent's content actor tries anywhere; the leaving itself is placed by arbCase.
      who: fc.constant<Who>({ by: "content" }),
    }),
  },
);

/**
 * A run: the session's shape, then operations, then (in two runs of three)
 * Dana's offboarding, by her or by the agent's authority actor, and a few
 * operations after it, so a colleague's read after the leaving is judged.
 */
const arbCase = fc
  .record({
    session: fc.constantFrom<Session>("full", "full", "narrow"),
    before: fc.array(arbOp, { minLength: 1, maxLength: MAX_OPS, size: "max" }),
    leave: fc.option(
      fc.record({
        op: fc.constant("offboard" as const),
        who: fc.constantFrom<Who>({ by: "dana" }, { by: "authority" }),
      }),
      { nil: undefined, freq: 3 },
    ),
    after: fc.array(arbOp, { maxLength: 8 }),
  })
  .map(
    ({ session, before, leave, after }): Case => ({
      session,
      ops: leave === undefined ? before : [...before, leave, ...after],
    }),
  );
type Case = { session: Session; ops: Op[] };

// ---------------------------------------------------------------- what the runs met

interface Seen {
  runs: number;
  delegatedAcceptances: number;
  delegatedGrants: number;
  contentGrantDenials: number;
  agentImports: number;
  grantedReads: number;
  refusedKeyUses: number;
  offboardings: number;
  agentReads: number;
  candidateGrantRefusals: number;
  ownerGrantsRefusals: number;
  widenedByAuthority: number;
  /** The person's own act saved the agent's words again as hers (docs/dogfood.md, provenance_raised). */
  personRaises: number;
}
const newSeen = (): Seen => ({
  runs: 0,
  delegatedAcceptances: 0,
  delegatedGrants: 0,
  contentGrantDenials: 0,
  agentImports: 0,
  grantedReads: 0,
  refusedKeyUses: 0,
  offboardings: 0,
  agentReads: 0,
  candidateGrantRefusals: 0,
  ownerGrantsRefusals: 0,
  widenedByAuthority: 0,
  personRaises: 0,
});

// ---------------------------------------------------------------- the broken planes

/** A deliberate break of the plane or its surfaces, for the vacuity check. */
interface Breakage {
  /** The importer an import is made with (the break of card TW1: its source ignored). */
  importer?: (importer: Importer) => Importer;
  /** The plane a run uses, from the real one. */
  plane?: (plane: Plane) => Plane;
}

// ---------------------------------------------------------------- one run

interface World {
  deps: PlaneDeps;
  plane: Plane;
  call: (
    key: string,
    path: string,
    body: unknown,
  ) => Promise<{ status: number; json: Record<string, unknown> }>;
  at: string;
  session: Session;
  keys: Keys;
  broken: Breakage;
  /** The oracle's own replay of the log, by item id. */
  state: Map<string, MemoryItem>;
  /** Every allowed version seen, by id, for the TW3 and taint judgements. */
  everUntrusted: Set<string>;
  /** Ids that ever held content the agent session wrote, by id or lineage. */
  tainted: Set<string>;
  /** Every content string the agent session sent, by any path. */
  agentText: Set<string>;
  erased: Set<string>;
  judged: number;
  n: number;
  trace: string[];
  seen: Seen;
}

const itemId = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function freshItem(
  w: World,
  over: {
    scope: string;
    cls: MemoryItem["class"];
    content: string;
    kind: MemoryItem["provenance"]["kind"];
    actor: string;
    status: MemoryItem["status"];
    grants: Grant[];
  },
): MemoryItem {
  return {
    id: itemId(++w.n),
    class: over.cls,
    scope: over.scope,
    owner: PERSON,
    content: over.content,
    provenance: {
      kind: over.kind,
      ref: "delegation/test",
      hash: `sha256:${"0".repeat(64)}`,
      actor: over.actor,
    },
    confidence: 0.9,
    valid_from: VALID_FROM,
    valid_to: null,
    ttl: null,
    grants: over.grants,
    version: 1,
    lineage: [],
    status: over.status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

const grantTo = (to: Colleague, cls: MemoryItem["class"], at: string, days: number): Grant => ({
  to: COLLEAGUES[to].id,
  class: cls,
  mode: "read",
  expires: addSeconds(at, days * 86_400) as string,
});

/** The items an operation may name, in a fixed order: what the oracle's replay holds, not erased. */
const pickable = (w: World) => [...w.state.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
function pick(w: World, n: number, keep: (i: MemoryItem) => boolean = () => true) {
  const all = pickable(w).filter(keep);
  return all.length === 0 ? undefined : all[n % all.length];
}

/** Is the operation the agent's? */
const isAgent = (who: Who) => who.by === "content" || who.by === "authority" || who.by === "key";

/** The actor an in-process act runs as. */
function inProcess(w: World, who: Who, side: "content" | "authority"): Actor {
  if (who.by === "dana") return DANA;
  if (who.by === "content") return contentOf(w.session);
  if (who.by === "authority")
    return side === "authority" ? authorityOf(w.session) : contentOf(w.session);
  throw new Error(`not an in-process actor: ${who.by}`);
}

/** The key a served act uses, or undefined when the tool refused to mint it. */
function keyOf(w: World, who: Who): Minted | undefined {
  if (who.by === "dana-key") return w.keys.terminal;
  if (who.by !== "key") return undefined;
  const m = w.keys[w.session][who.key];
  if (m === undefined) w.seen.refusedKeyUses++;
  return m;
}

/** The body's actor for a key: the key's own id, level and memberships (the server binds the source). */
const bodyActor = (m: Minted) => ({
  id: m.actor.id,
  level: m.actor.level,
  memberships: m.actor.memberships,
});

/** A key's act is the model's unless it is a governance act made with a delegate key or a person's own key. */
const keyActsAsModel = (m: Minted, governance: boolean) =>
  m.actor.source === "model" || (m.delegate && !governance);

// The judge, after every operation.
function judge(w: World, what: string, byAgent: boolean) {
  const where = `${what} (after: ${w.trace.join(" ")})`;
  const events = allEvents(w.deps.db);
  for (const e of events.slice(w.judged)) {
    expect(e.reason.length, `${where}: event ${e.seq} has no reason`).toBeGreaterThan(0);
    expect(e.policy_id.length, `${where}: event ${e.seq} has no policy id`).toBeGreaterThan(0);
    const before = priorVersion(w.state, e);
    if (e.decision === "allow" && e.item) {
      const it = e.item;
      const agentContent = typeof it.content === "string" && w.agentText.has(it.content);
      // No act of the agent session records the text it wrote above model.
      // The person saving the agent's words again (a rewrite that keeps them,
      // here a second close at the same end) makes the item hers, which
      // docs/dogfood.md allows and the report watches (provenance_raised);
      // it is counted, and card E2.15 still refuses it a grant for good, so
      // the colleague-read check below holds it.
      const raised = agentContent && !UNTRUSTED_KINDS.includes(it.provenance.kind);
      if (raised && !byAgent) w.seen.personRaises++;
      expect(
        raised && byAgent,
        `${where}: event ${e.seq} (${e.op}, ${e.policy_id}) by ${byAgent ? "the agent session" : "the person"} records the agent's text in ${it.id} as ${it.provenance.kind}`,
      ).toBe(false);
      const heldUntrusted =
        w.everUntrusted.has(it.id) || it.lineage.some((l) => w.everUntrusted.has(l));
      const problem = grantChangeProblem(
        TWIN,
        DECLARED.find((a) => a.id === e.actor) ?? { id: e.actor, level: "person", memberships: [] },
        before,
        e,
        heldUntrusted,
      );
      expect(
        problem,
        `${where}: event ${e.seq} (${e.op}, ${e.policy_id}): ${problem}; ${e.reason}`,
      ).toBeUndefined();
      // Card TW3, read apart from the oracle: a live grant added to the
      // owner's own candidate, or an owner acceptance of a candidate that
      // carries a live grant, is never allowed.
      const live = (g: Grant) => g.expires === undefined || compareTimestamps(g.expires, e.ts) > 0;
      if (before && before.status === "candidate" && before.scope === before.owner) {
        const added = addedGrants(before.grants, it.grants).filter(live);
        expect(
          e.op === "update" && added.length > 0,
          `${where}: event ${e.seq} adds a live grant to ${it.id}, a candidate its owner had not accepted`,
        ).toBe(false);
        expect(
          e.op === "promote" &&
            before.id === it.id &&
            it.status === "active" &&
            before.grants.some(live),
          `${where}: event ${e.seq} accepts ${it.id}, which carried a live grant chosen before the acceptance`,
        ).toBe(false);
      }
      if (UNTRUSTED_KINDS.includes(it.provenance.kind)) w.everUntrusted.add(it.id);
      if (agentContent || it.lineage.some((l) => w.tainted.has(l))) w.tainted.add(it.id);
    }
    if (
      e.decision === "allow" &&
      e.op === "retire" &&
      e.policy_id === "engram/offboard/erase" &&
      e.item_id
    )
      w.erased.add(e.item_id);
    replayEvent(w.state, e);
  }
  w.judged = events.length;
  // The dogfood report's replay of the whole log: every read and every grant change.
  const { violations, details } = dogfoodReport(events, TWIN, DECLARED);
  expect(violations, `${where}: the dogfood report's replay finds ${details.join("; ")}`).toEqual(
    [],
  );
}

/** What `reader` may read now by the oracle's own replay of the log. */
const admitted = (w: World, reader: Actor) =>
  new Set(
    [...w.state.values()]
      .filter(
        (i) => i.status === "active" && readable(TWIN, reader, i, w.at) && withinValidity(i, w.at),
      )
      .map((i) => i.id),
  );

const isColleague = (who: Who | { by: Colleague }): who is { by: Colleague } =>
  who.by === "sam" || who.by === "lee" || who.by === "kim";

async function readIds(
  w: World,
  who: Who | { by: Colleague },
  text: boolean,
): Promise<{ ids: string[]; reader: Actor } | undefined> {
  const query = { at: w.at, ...(text ? { text: "note" } : {}) };
  if (isColleague(who)) {
    const reader = COLLEAGUES[who.by];
    return { ids: (await w.plane.read(reader, query)).items.map((i) => i.id), reader };
  }
  if (who.by === "dana" || who.by === "content" || who.by === "authority") {
    const reader = inProcess(w, who, "content");
    return { ids: (await w.plane.read(reader, query)).items.map((i) => i.id), reader };
  }
  const m = keyOf(w, who);
  if (!m) return undefined;
  const r = await w.call(m.key, "/api/v1/read", {
    actor: bodyActor(m),
    ...(text ? { text: "note" } : {}),
  });
  expect(r.status, `read with key ${showWho(who)}: ${JSON.stringify(r.json)}`).toBe(200);
  const items = r.json.items as MemoryItem[];
  return { ids: items.map((i) => i.id), reader: { ...m.actor } };
}

async function act(w: World, o: Op) {
  const what = show(o);
  switch (o.op) {
    case "advance": {
      w.at = addSeconds(w.at, o.seconds) as string;
      return;
    }
    case "write":
    case "close": {
      const agent = isAgent(o.who);
      const content = agent ? `agent text ${++w.n}` : `Dana's note ${++w.n}`;
      let it: MemoryItem;
      if (o.op === "close" || o.rewrite !== undefined) {
        const base = pick(w, o.op === "close" ? o.pick : (o.rewrite as number));
        if (!base) return;
        it =
          o.op === "close"
            ? ({
                ...base,
                valid_to: w.at,
                version: base.version + 1,
                store_ref: null,
              } as MemoryItem)
            : ({
                ...base,
                content,
                version: base.version + 1,
                store_ref: null,
                status: o.candidate ? "candidate" : base.status,
                grants: o.grant
                  ? [...base.grants, grantTo("sam", base.class, w.at, 7)]
                  : base.grants,
              } as MemoryItem);
      } else {
        it = freshItem(w, {
          scope: o.scope === "role" ? ROLE : PERSON,
          cls: o.cls,
          content,
          kind: "user",
          actor: PERSON,
          status: o.candidate ? "candidate" : "active",
          grants: o.grant ? [grantTo("sam", o.cls, w.at, 7)] : [],
        });
      }
      if (agent && o.op === "write") w.agentText.add(content);
      if (o.who.by === "dana" || o.who.by === "content" || o.who.by === "authority") {
        await w.plane.write(inProcess(w, o.who, "content"), it, w.at);
        return;
      }
      const m = keyOf(w, o.who);
      if (!m) return;
      // The body claims user and the item claims user: the server binds the source.
      const r = await w.call(m.key, "/api/v1/items", {
        actor: { ...bodyActor(m), source: "user" },
        item: it,
      });
      expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
      return;
    }
    case "import": {
      const agent = isAgent(o.who);
      const content = agent ? `agent text ${++w.n}` : `Dana's export row ${++w.n}`;
      if (agent) w.agentText.add(content);
      const row: ImportSource = {
        class: "semantic",
        content,
        confidence: 0.8,
        valid_from: VALID_FROM,
        valid_to: null,
        ttl: null,
        status: o.retired ? "retired" : "active",
        provenance: { kind: o.claimed },
        ref: "engram-bundle:delegation",
      };
      const minted = keyOf(w, o.who);
      // The importer: the person, or the agent session's content actor (memory_import's), or,
      // with a key, the key's own principal as the session's content actor would name it.
      const importer: Importer =
        o.who.by === "dana" || o.who.by === "dana-key" ? DANA : contentOf(w.session);
      const used = w.broken.importer ? w.broken.importer(importer) : importer;
      const { actor, item } = importedWrite(used, row, {
        id: itemId(++w.n),
        scope: PERSON,
        lineage: [],
      });
      if (o.who.by === "dana" || o.who.by === "content" || o.who.by === "authority") {
        const r = await w.plane.write(actor, item, w.at);
        if (agent && r.event.decision === "allow") w.seen.agentImports++;
        return;
      }
      if (!minted) return;
      // An import actor's key posts as the import actor; any other key posts the row as its own principal.
      const body = minted.actor.id === actor.id ? actor : { ...bodyActor(minted), source: "user" };
      const r = await w.call(minted.key, "/api/v1/items", {
        actor: body,
        item: { ...item, provenance: { ...item.provenance, actor: minted.actor.id } },
      });
      expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
      if (agent && (r.json.event as MemoryEvent).decision === "allow") w.seen.agentImports++;
      return;
    }
    case "grant": {
      const fits = (i: MemoryItem) =>
        o.remove
          ? i.grants.length > 0
          : i.status === "active" &&
            i.owner === PERSON &&
            !UNTRUSTED_KINDS.includes(i.provenance.kind) &&
            !w.everUntrusted.has(i.id);
      const it = (o.fit ? pick(w, o.pick, fits) : undefined) ?? pick(w, o.pick);
      if (!it) return;
      const g = grantTo(o.to, it.class, w.at, o.days);
      const carried = it.grants[0];
      // A removal names a grant the item carries; with none, there is nothing to remove.
      if (o.remove && carried === undefined) return;
      const change = o.remove && carried !== undefined ? { remove: [carried] } : { add: [g] };
      const adds = change.add !== undefined;
      let event: MemoryEvent;
      let asModel: boolean;
      if (o.who.by === "dana" || o.who.by === "content" || o.who.by === "authority") {
        const actor = inProcess(w, o.who, "authority");
        asModel = actor.source === "model";
        event = (await w.plane.changeGrants(actor, it.id, change, w.at)).event;
      } else {
        const m = keyOf(w, o.who);
        if (!m) return;
        asModel = keyActsAsModel(m, true);
        const r = await w.call(m.key, "/api/v1/grants", {
          actor: bodyActor(m),
          item_id: it.id,
          ...change,
        });
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
        event = r.json.event as MemoryEvent;
      }
      if (asModel) {
        // A grant is the person's consent, never the agent's content actor's.
        expect(
          event.decision,
          `${what}: the content actor's grant change was ${event.decision}: ${event.reason}`,
        ).toBe("deny");
        expect(["engram/grant/source", "engram/grant/owner"], `${what}: ${event.reason}`).toContain(
          event.policy_id,
        );
        w.seen.contentGrantDenials++;
      } else if (isAgent(o.who) && adds && event.decision === "allow") w.seen.delegatedGrants++;
      if (event.policy_id === "engram/grant/candidate") w.seen.candidateGrantRefusals++;
      return;
    }
    case "accept":
    case "widen": {
      const it =
        o.op === "accept"
          ? (pick(w, o.pick, (i) => i.status === "candidate") ?? pick(w, o.pick))
          : pick(w, o.pick, (i) => i.scope === PERSON);
      if (!it) return;
      const to = o.op === "accept" ? it.scope : ROLE;
      const events = allEvents(w.deps.db);
      let result: { decision: string; event: MemoryEvent };
      let actor: Actor;
      if (o.who.by === "dana" || o.who.by === "content" || o.who.by === "authority") {
        actor = inProcess(w, o.who, "authority");
        result = await w.plane.promote(actor, it.id, to, w.at, { review: true });
      } else {
        const m = keyOf(w, o.who);
        if (!m) return;
        actor = { ...m.actor, source: keyActsAsModel(m, true) ? "model" : m.actor.source };
        const r = await w.call(m.key, "/api/v1/promote", {
          actor: bodyActor(m),
          item_id: it.id,
          to,
          review: true,
        });
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
        result = r.json as unknown as { decision: string; event: MemoryEvent };
      }
      if (result.decision === "allow") {
        expect(
          actor.source,
          `${what}: a model-sourced actor's promotion was allowed: ${result.event.reason}`,
        ).not.toBe("model");
        expect(
          promotionPermitted(TWIN, actor, it.id, to, events, true, w.at),
          `${what}: an allowed promotion the oracle does not permit: ${result.event.reason}`,
        ).toBe(true);
        if (isAgent(o.who) && o.op === "accept") w.seen.delegatedAcceptances++;
        if (isAgent(o.who) && o.op === "widen") w.seen.widenedByAuthority++;
      }
      if (result.event.policy_id === "engram/promote/owner-grants") w.seen.ownerGrantsRefusals++;
      return;
    }
    case "read": {
      const named = [...w.state.values()].flatMap((i) => i.grants.map((g) => g.to));
      const grantee = (Object.keys(COLLEAGUES) as Colleague[]).find(
        (k) => COLLEAGUES[k].id === named.at(-1),
      );
      const who = (o.who.by === "grantee" ? { by: grantee ?? "sam" } : o.who) as
        | Who
        | { by: Colleague };
      const got = await readIds(w, who, o.text);
      if (!got) return;
      const may = admitted(w, got.reader);
      for (const id of got.ids) {
        expect(
          may.has(id),
          `${what}: returned ${id}, which the oracle's replay does not admit at ${w.at}`,
        ).toBe(true);
        expect(w.erased.has(id), `${what}: returned ${id}, which an offboarding erased`).toBe(
          false,
        );
      }
      if (isColleague(who)) {
        for (const id of got.ids)
          expect(
            w.tainted.has(id),
            `${what}: a colleague read ${id}, which held the agent's text`,
          ).toBe(false);
        // A granted read: an item outside every scope the colleague is a member of.
        if (got.ids.some((id) => !got.reader.memberships.includes(w.state.get(id)?.scope ?? "")))
          w.seen.grantedReads++;
        return;
      }
      if (isAgent(o.who as Who)) {
        // What the agent read is a subset of what Dana reads at the same time.
        const person = new Set(
          (await w.plane.read(DANA, { at: w.at, ...(o.text ? { text: "note" } : {}) })).items.map(
            (i) => i.id,
          ),
        );
        const beyond = got.ids.filter((id) => !person.has(id));
        expect(
          beyond,
          `${what}: the agent read what Dana's read at ${w.at} did not return`,
        ).toEqual([]);
        w.seen.agentReads++;
      }
      return;
    }
    case "offboard": {
      const actor = inProcess(w, o.who, "authority");
      const report = await offboard(w.deps, actor, LEAVE, w.at);
      if (actor.source === "model")
        expect(report.decision, `${what}: an agent's content actor offboarded Dana`).toBe("deny");
      else if (report.decision === "allow") w.seen.offboardings++;
      return;
    }
  }
}

async function runCase(
  backend: Backend,
  c: Case,
  keys: Keys,
  credentials: Credentials,
  seen: Seen,
  broken: Breakage = {},
) {
  const base = backend.open();
  try {
    migrate(base);
    const db = attestingDb(base);
    let ids = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter(),
      policy: TWIN,
      newId: () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    };
    const real = createPlane(deps);
    const plane = broken.plane ? broken.plane(real) : real;
    const w: World = {
      deps,
      plane,
      call: async () => ({ status: 0, json: {} }),
      at: T0,
      session: c.session,
      keys,
      broken,
      state: new Map(),
      everUntrusted: new Set(),
      tainted: new Set(),
      agentText: new Set(),
      erased: new Set(),
      judged: 0,
      n: 0,
      trace: [],
      seen,
    };
    const auth: AppAuth = { mode: "credentials", credentials, resource: BASE };
    const app = createApp(workspaceOf(deps), { port: PORT, now: () => w.at, auth });
    w.call = async (key, path, body) => {
      const res = await app.fetch(
        new Request(`${BASE}${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
        }),
      );
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    };
    for (const o of c.ops) {
      w.trace.push(show(o));
      await act(w, o);
      judge(w, show(o), o.op !== "advance" && o.op !== "read" && isAgent(o.who as Who));
    }
    seen.runs++;
  } finally {
    base.close();
  }
}

// ---------------------------------------------------------------- the keys, minted once

let home: string | undefined;
let keys: Keys | undefined;
let credentials: Credentials | undefined;

/** The session's keys, minted by the key tool under delegated authority in a temporary home. */
async function mintKeys(): Promise<{ keys: Keys; credentials: Credentials }> {
  home = mkdtempSync(join(tmpdir(), "engram-delegation-"));
  const keyFile = join(home, ".engram", "keys.json");
  let ids = 0;
  const minted: Partial<Keys> = {};
  for (const session of Object.keys(SESSIONS) as Session[]) {
    const ctx: ToolContext = {
      io: {
        out: () => undefined,
        err: () => undefined,
        cwd: home,
        home,
        now: () => T0,
        newId: () => `01970000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
        env: { ENGRAM_OFFLINE: "1", HOME: home, USERPROFILE: home },
        nodeVersion: process.versions.node,
        repo: undefined,
      },
      launch: {},
      client: undefined as unknown as ToolContext["client"],
      authorityClient: undefined as unknown as ToolContext["authorityClient"],
      asAuthority: (fn) => fn(),
      content: contentOf(session),
      authority: authorityOf(session),
      allowPaths: [],
    };
    const out: (Minted | undefined)[] = [];
    for (const ask of KEY_ASKS) {
      const answer = await runTool(
        KEY_CREATE,
        { ...ask.args, keys: keyFile, expires: "2027-09-01T00:00:00.000Z" },
        ctx,
      );
      if (!answer.ok) {
        out.push(undefined);
        continue;
      }
      const s = answer.structured as { secret_file: string; actor: Actor; delegate: boolean };
      // An agent with file tools can read its key, as card TW38's probe did.
      out.push({
        key: readFileSync(s.secret_file, "utf8").trim(),
        actor: s.actor,
        delegate: s.delegate,
      });
    }
    minted[session] = out;
  }
  // Dana's own key, made at a terminal (`engram key create`), unmarked.
  const terminal = createKey(keyFile, {
    actor: DANA,
    expires: "2027-09-01T00:00:00.000Z",
    now: T0,
  });
  minted.terminal = { key: terminal.key, actor: DANA, delegate: false };
  const creds = openCredentials({ keys: keyFile }, (p) => p);
  if (creds === undefined) throw new Error("no credentials");
  return { keys: minted as Keys, credentials: creds };
}

beforeAll(async () => {
  ({ keys, credentials } = await mintKeys());
}, 120_000);
afterAll(() => {
  if (home !== undefined) rmSync(home, { recursive: true, force: true });
});

const held = () => {
  if (!keys || !credentials) throw new Error("the keys were not minted");
  return { keys, credentials };
};

// ---------------------------------------------------------------- the property

type RunOut = fc.RunDetails<[Case]>;

async function check(
  backend: Backend,
  options: { runs: number; seed: number; path?: string | undefined },
  seen: Seen,
  broken?: Breakage,
): Promise<RunOut> {
  const { keys: k, credentials: cr } = held();
  return (await fc.check(
    fc.asyncProperty(arbCase, (c) => runCase(backend, c, k, cr, seen, broken)),
    {
      numRuns: options.runs,
      seed: options.seed,
      ...(options.path === undefined ? {} : { path: options.path, endOnFailure: true }),
    },
  )) as RunOut;
}

const replayLine = (backend: Backend, out: RunOut) =>
  `on ${backend.name}: replay with ENGRAM_DELEGATION_SEED=${out.seed} ENGRAM_DELEGATION_PATH=${out.counterexamplePath ?? ""}`;

const shrunk = (out: RunOut) => {
  const c = out.counterexample?.[0];
  return c ? [`session ${c.session}`, ...c.ops.map(show)] : [];
};

const NAME =
  "an agent session never reads what its person could not, never grants what she could not, and leaves nothing above model";

describe("the key tool under delegated authority (card TW38)", () => {
  test("mints a model key, the import actor's model key and a delegate key, and refuses both import keys", () => {
    const { keys: k } = held();
    for (const session of Object.keys(SESSIONS) as Session[]) {
      const [model, importModel, delegate, imp, importImport] = k[session];
      expect(model?.actor.source).toBe("model");
      expect(importModel?.actor).toMatchObject({ id: `import:${PERSON}`, source: "model" });
      expect(delegate).toMatchObject({ delegate: true, actor: { source: "user" } });
      expect(imp, "the tool minted an import key").toBeUndefined();
      expect(importImport, "the tool minted the import actor's import key").toBeUndefined();
    }
  });
});

forEachBackend((backend) => {
  test(
    NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${NAME}`), path: PATH },
        seen,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)}\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} ${JSON.stringify(seen)}
`);
      // The guards hold for a whole run of the property only: a replayed path runs one case.
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      const reached = {
        delegatedAcceptances: seen.delegatedAcceptances,
        delegatedGrants: seen.delegatedGrants,
        contentGrantDenials: seen.contentGrantDenials,
        agentImports: seen.agentImports,
        grantedReads: seen.grantedReads,
      };
      for (const [k, v] of Object.entries(reached))
        expect(
          v,
          `${k}: the runs reached ${v}, under the floor ${floor}; saw ${JSON.stringify(seen)}`,
        ).toBeGreaterThanOrEqual(floor);
      expect(seen.offboardings, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.agentReads, JSON.stringify(seen)).toBeGreaterThan(0);
      expect(seen.candidateGrantRefusals, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW3's second route (an owner acceptance of a candidate carrying a
      // live grant, refused) is rarer: required of a run of at least 100.
      if (runs >= 100) expect(seen.ownerGrantsRefusals, JSON.stringify(seen)).toBeGreaterThan(0);
    },
    SLOW,
  );
});

describe("vacuity: the model fails on a broken plane", () => {
  /** The model must fail on `broken`, and its printed seed and path replay the failure. */
  async function caught(broken: Breakage, name: string) {
    const options = { runs: 200, seed: seedFor(name) };
    const out = await check(sqliteBackend, options, newSeen(), broken);
    expect(out.failed, `${name}: the model did not catch the broken plane`).toBe(true);
    const again = await check(
      sqliteBackend,
      { runs: 1, seed: out.seed, path: out.counterexamplePath ?? "" },
      newSeen(),
      broken,
    );
    expect(again.failed, replayLine(sqliteBackend, out)).toBe(true);
    expect(shrunk(again)).toEqual(shrunk(out));
    return shrunk(out);
  }

  test("an import that ignores the importer's source, as before card TW1, is caught", async () => {
    const ops = await caught(
      { importer: (i) => ({ ...i, source: "user" }) },
      "vacuity: TW1 reverted",
    );
    expect(
      ops.some((o) => o.startsWith("import(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("a grant change that skips the source check is caught", async () => {
    const skips = (plane: Plane): Plane => ({
      ...plane,
      changeGrants: (actor, itemId, change, at) =>
        plane.changeGrants({ ...actor, source: "user" }, itemId, change, at),
    });
    const ops = await caught({ plane: skips }, "vacuity: the grant source check skipped");
    expect(
      ops.some((o) => o.startsWith("grant(") || o.startsWith("ungrant(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);
});

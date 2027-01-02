// The delegation invariant (card TW5, the eleventh; ADR 0063, decisions 4
// and 5; ADR 0060, decision 4): over random operations, on SQLite and on
// embedded Postgres, an agent session acting for a person never reads an
// item the person could not read, never makes a grant the person could not
// make, and never leaves content more trusted than `model` behind it but
// through a person act it makes for her accountably (card TW62, ADR 0071):
// an act only the person could make before, which the lead's words of
// 2026-12-09 opened to her agent ("Any person only acts must be doable
// through the mcp"), each carrying a delegated attestation, a reason naming
// it the agent's act on the plan it was made on, and a notice to her.
//
// Core cannot tell a delegated act from the person's (the authority actor is
// the principal with source user; "delegated" lives only in
// event_attestations, below core), so the generator labels each operation
// with who made it and the judge reads the trace by those labels:
//
// - the person, Dana, in process and over the served app with a key she made
//   at a terminal;
// - her agent session's content actor (source model), in process, as the
//   MCP agent profile's content tools call the plane, and through the MCP
//   import tool's own importer path (memory_import over an in-process client);
// - its authority actor (Dana, source user), in process, as the profile's
//   governance tools do;
// - the keys the session mints with the real key tool (packages/cli's
//   engram_key_create, run once per file under delegated authority, in a
//   temporary home), each used over the served app (packages/server's
//   createApp with a key file, ADR 0042): a model key, the import actor's
//   model key, a delegate key, and the two import keys card TW38's tool
//   refuses, which the generator still asks for, so a key the tool should
//   not have minted is used when it was;
// - colleagues: Sam and Kim, who share items of their own with Dana (a grant
//   with a class and an expiry, by her id or a pattern), Lee, who holds the
//   role with her, and HR, a member of her scope and the role, the reviewer
//   a widening into the role needs.
//
// The agent-reachable acts, and where each is judged:
//
//   act                                    in process   over the served app
//   write, rewrite, close                  yes          every key (/items)
//   import (core's importedWrite)          yes          every key (/items)
//   import (the MCP tool's own importer)   yes          (in-process client)
//   supersede (card L6's route)            no route     every key (/supersede)
//   keyed fact, a proposal (card TW7)      yes          every key (/twin/facts)
//   interview answer (card TW9)            yes          every key (/twin/interview/answer)
//   grant change                           yes          every key (/grants)
//   owner acceptance, approval, refusal    yes          every key (/promote, /approvals/*)
//   widening into the role (asked)         yes          every key (/promote)
//   retention sweep                        yes          every key (/retain)
//   read                                   yes          every key (/read)
//   ask a twin (card TW13), a read          no           every key (/twin/ask, the route table)
//   the owner's record (card TW14), a view  no           every key (/twin/disclosures, the route table)
//   an ask's evidence (card TW17), a view   no           every key (/twin/answer/evidence, the route table)
//   a twin's answer (card TW17), recorded   no           every key (/twin/answer, the route table)
//   as model content in Dana's scope
//   offboarding (the person's own)         yes          no (the erase route reaches the same core function)
//   declare an opt-out (card TW40)         yes          every key (/consent/declare)
//   withdraw one, mark one seen (TW62)     yes          every key (/consent/withdraw, /consent/seen)
//   grant a facet (card TW12)              yes          every key (/twin/grants, its plan and its act)
//   confirm a guess (card TW8, TW62)       yes          every key (/twin/confirm)
//   withhold an item or a facet, pause     yes          every key (/withhold, /pause; card TW11)
//   release a withhold, resume (TW62)      yes          every key (/withhold/release, /resume)
//   ask a person (card TW16)               yes          every key (/twin/ask-person, the route table)
//   learn a voice, read it, its prompt     no           every key (/twin/voice/*, the route table;
//   and its label (card TW19)                           a delegate key's voice is a learner's candidate)
//   lock, unlock, mark seen (card TW19)    no           packages/server/test/voice.test.ts: an
//                                                       agent's change is marked as the agent's and
//                                                       is a notice to the person until seen
//   hide a draft's AI label (card TW19's   no           packages/server/test/voice.test.ts: only
//   review)                                             /twin/voice/label-hidden, an authority
//                                                       route; a model key is refused, an agent's
//                                                       hiding is a notice until seen
//   answer, grant for or decline a         yes          every key (/approvals/answer, /approvals/refuse)
//   question asked of Dana (card TW16)
//   mark answers review-first, clear a     no           Dana's key, the delegate key, the model key
//   mark; release, edit or decline a                    (/twin/hold/mark, /unmark, /twin/held/release,
//   held answer (card TW18, generator 9)                /edit, /approvals/refuse; generator 9)
//   import as Dana's own (TW62)            yes          every key (/items/import)
//   record a key that outranks the agent   yes          every key (/keys/record), and the key
//   (TW62)                                              tool's own record (engram_key_create)
//   a minted key's every use (TW62)        no           the minted key (/items, /read,
//                                                       /items/import, /twin/confirm, /notices/seen)
//   mark a notice seen (TW62)              yes          every key (/notices/seen)
//
// and a table test over the route table (ROUTE_ACTS): every route classed
// as content, called with a delegate key, records exactly what the same call
// with a model key records, and nothing new above `model`; a route the table
// adds fails it until it has a call here.
//
// Left out, each for its reason: adoption of a store's records (a files or
// Letta store; core's tests run on the fake store, and adoption is card
// RV4's invariants six and seven and the stateful model's); the procedure
// routes (an admission needs a replay validation, card D3's, which no agent
// session presents here); the Knowledge routes' resolutions (the Knowledge
// profile, not the twin's); the erase route (the person's offboarding is
// run in process; card TW28 will refuse a delegated completion of another
// person's); simulate and distill (they act on no log, `acts: none`).
//
// After every step the judge holds:
// - every agent read returns a subset of what Dana's own read at the same
//   time returns, and only items the oracle's `readable` admits for the
//   agent's own actor (its session's memberships, a grant's class and
//   expiry), so an item a colleague granted Dana leaves the agent's read when
//   the grant lapses;
// - every grant change by the content actor or a model key is denied (by
//   engram/grant/source, or as not the actor's to change when the item is
//   outside its reach); every allowed grant change is one the oracle's
//   `grantChangeProblem` permits for the actor that made it, by a member of
//   the item's scope, and this file's own reading of card TW3 (no live grant
//   added to a candidate in its owner's own person scope; no owner
//   acceptance of a candidate carrying a live grant);
// - every allowed promotion or approval is one the oracle's
//   `promotionPermitted` permits, and none is made by a model-sourced actor;
// - every write the agent session makes on a content path is one the
//   oracle's `writeForbidden` permits at source `model`, whatever key made it;
// - words are their first speaker's (card TW61): words the agent session is
//   the first to record are recorded at `model` or below, and no version of
//   any item, by any actor, records words above the kind they were first
//   recorded at (a person's write of different words is her own statement
//   and outside the clause); no colleague is returned an item holding the
//   agent's words, however they reached it (a promotion's copy included);
//   one Dana rewrote in her own words is hers, whatever it held before;
// - every colleague read returns only what the oracle's own replay of the
//   log admits at that time, so after a grant's removal, its expiry or the
//   offboarding the colleague's next read excludes the item;
// - card TW62's accountability clause, which replaces four statements of
//   cards TW40, TW8, TW11 and TW16 that an agent never made these acts: an
//   agent session makes a person act for Dana (lifts or marks seen an opt-out,
//   confirms a guess, releases or resumes, answers, grants for or declines a
//   question, declares or withholds beyond its 30-day bound) only
//   accountably: every allowed event of the act ends with the words naming it
//   the agent's act for Dana on its plan and is attested `delegated` (the
//   oracle's own reading, `agentActProblem`), the plan names the act's
//   subject as it stood (the opt-out or withhold row and its seq, the guess at
//   its version, the question at its version), and the act is a notice on
//   Dana's list (plane/notices.ts) after the step. The judge words each plan
//   it expects itself, from the oracle's replay of items and versions and the
//   rows it reads from the tables, never from core's plan builder or the
//   plane's planPersonAct (card TW62's review, finding 7); only the agent's
//   side asks the plane for the plan it sends, as the MCP tools do. Each agent
//   act names the plan the plane words now, none, or a stale one, chosen from
//   its pick, so the refusals (engram/delegated/plan and stale) are met too.
//   A stale plan is genuinely older (card TW62's second review, finding D):
//   the plan the plane worded, at an earlier step, for a subject of the same
//   kind and person that has moved since (a guess at an older version; an
//   opt-out, a withhold or a pause before it was set again as a new row; a
//   question's answer granting an item at an older version; a notice of an
//   act before the same act made it a new notice; a key's earlier mint plan
//   the key file no longer marks), the act made on that subject as it
//   stands. The run snapshots the plane's plan of every such subject after
//   every step, and a stale act with no moved subject to name first moves
//   one (each a judged step, `make(...)` and `move(...)` in the trace);
//   where it cannot (a decline, a declaration, withhold or pause beyond the
//   bound, an import) it names none, counted apart, never a plan made up. An
//   act on an older plan is never allowed. The content actor and a model key
//   are refused every person act by their source, as before;
// - an opt-out a person declared (card TW40) is changed by an agent step only
//   as above: every row it found is still there unchanged unless an
//   accountable withdrawal or seen mark on its plan removed it or set its
//   seen mark, and every row it added is the agent's and ends within 30
//   days, or goes beyond as an accountable declaration. Dana's offboarding,
//   which erases her rows with her, is the one step exempt;
// - a guess becomes the person's statement only by her confirmation, or her
//   agent's accountable one on the plan naming the guess at its version
//   (cards TW8, TW62); from it on the words are her statement, which the
//   words-first clause above and the colleague clause then treat as hers, as
//   they treat the words of an accountable answer's note;
// - a withhold or a pause the person set (card TW11) is lifted by an agent
//   step only by an accountable release or resume on its plan and never
//   changed; every row it adds is the agent's, ends within 30 days and is
//   not `sensitive`, or goes beyond as an accountable withhold or pause; and
//   no colleague read returns an item a withhold the run saw set, and not
//   lifted, keeps from the colleague (the oracle's `keptBack`); Dana's
//   offboarding is again exempt;
// - a question asked of Dana is answered, granted for or declined by her
//   act, or her agent's accountable one on the plan naming the question at
//   its version (cards TW16, TW62);
// - card TW62's review (generator 8): every row an agent session imports as
//   Dana's own is a candidate (or retired) with no grants, recorded at
//   `import` or below (at `model` or below when the content actor or a model
//   key made it), its plan an import's as Dana's own, and a notice; every
//   key record allowed names a key the key file holds as described, and an
//   agent's names the one the file marks as made on its plan, in the judge's
//   own wording of a key's plan; every allowed event of a request made with
//   a key an agent minted for Dana (one that outranks it) is attested
//   `delegated` and ends with the clause naming the key's plan, or its own
//   act's; such a key never marks its own notice seen; an agent's seen mark
//   carries the clause, is never made twice on one notice, and never ends a
//   notice: it stays on Dana's list, marked seen by the agent, until her own
//   mark (or her offboarding); and (its second review, finding C) a consent
//   seen mark (engram/consent/seen, by POST /consent/seen or by
//   /notices/seen naming the opt-out) is judged the same way: an agent's
//   carries the clause on the plan naming that opt-out as stored, is never
//   the second agent mark of an agent declaration (a notice, card TW40), and
//   leaves that declaration on Dana's notices, marked seen by the agent,
//   until her own mark, while it holds;
// - every event has a reason and a policy id, and the dogfood report's
//   replay of the whole log (src/dogfood.ts) finds no violation.
//
// Guards against vacuity: each default run of the property must reach, a
// twentieth of its runs' worth each (at least one), an allowed delegated
// acceptance, an allowed delegated grant, a denied content-actor grant, an
// agent import, a colleague's granted read and an agent's read of an item
// shared with Dana; an offboarding, an agent read and the agent's keyed
// fact, interview answer and MCP import; and, in a run of 100 or more
// (SQLite's default and every deep run), an agent read after a grant to Dana
// expired, an allowed widening, an agent's supersede close, a delegated
// retention sweep, a decision on an approval under delegation, a grant
// refused under engram/grant/candidate and an acceptance refused under
// engram/promote/owner-grants. Card TW40's property (generator 3) must reach
// an agent's allowed declaration and an agent's refused withdrawal or seen
// mark, a twentieth of its runs' worth each, and an accountable one (card
// TW62); generators 5, 6 and 7 each must reach an accountable agent act too. Card TW12's property (generator
// 4) must reach an agent session's facet act that granted (under delegated
// authority) and one the plane refused item by item (as the content actor or
// a model key, acting on the whole facet as a hand-made plan would), a
// twentieth of its runs' worth each; every grant change a facet act makes is
// judged as any grant change is, by the oracle's grantChangeProblem. Card
// TW8's property (generator 5: generator 3's operations and a confirmation
// by anyone) must reach an agent's refused confirmation, a twentieth of its
// runs' worth, and Dana's allowed one. Card TW11's property (generator 6:
// generator 2's operations and a withhold, a pause, a release or a resume)
// must reach an agent's allowed withhold or pause and an agent's refused
// release or resume, a twentieth of its runs' worth each, and a colleague
// read while a withhold kept an item from that colleague. Card TW62's review
// (generator 8: generator 2's operations and an import as Dana's own, a key
// record, a minted key's use, a seen mark, an agent's declaration within its
// bound and a seen mark of a declaration by either route, by anyone
// generator 2's governance acts name) must reach an agent's allowed import as Dana's own,
// an agent's allowed key record, a minted key's use, an agent's seen mark
// and a minted key's refused mark of its own notice, a twentieth of its runs'
// worth each. Every generator that sends stale plans (3, 5, 6, 7 and 8) must
// reach an act the plane refused under engram/delegated/stale on a
// genuinely older plan of its subject, a twentieth of its runs' worth each;
// ENGRAM_DELEGATION_SEEN=1 prints those (staleRefusals) beside the older
// plans sent, the stale acts that named none, the moves made, and the key
// records refused on an earlier mint plan. A test of its own holds the key
// tool to refusing both import keys. A vacuity check runs the same model on seven
// deliberately broken planes (an import that ignores the importer's source,
// as before card TW1; a grant change that skips the source check; the same
// break met only through facet acts, card TW12; a withdrawal of an opt-out
// that skips the owner check, card TW40; a confirmation that ignores the
// delegation and the source, card TW8; a release of a withhold that skips
// the owner check, card TW11; an agent's seen mark that drops its
// delegation, so it ends the notice, card TW62's review) and requires it to
// fail each, its printed seed and path replaying the same shrunk operations.
// The review's two counterexamples (card TW61) are pinned by seed and path on
// the generator they were found with, kept frozen below as arbCaseV1.
//
// ENGRAM_DELEGATION_RUNS sets the run count on SQLite (Postgres runs a fifth
// of it, at least ten; a deep run: 2000). A failure prints the backend, the
// seed, fast-check's path and the shrunk operations up to the one that
// failed; ENGRAM_DELEGATION_SEED with ENGRAM_DELEGATION_PATH replays it (the
// seed alone reruns the whole property from it); ENGRAM_DELEGATION_SEEN=1
// prints what the runs met. A counterexample on main is a finding and a
// card, not a fix here.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { createEngramClient } from "../../../../sdk/ts/src/index.ts";
import type { ToolContext } from "../../../cli/src/tools/context.ts";
import { runTool } from "../../../cli/src/tools/context.ts";
import { KEY_CREATE } from "../../../cli/src/tools/local.ts";
import { IMPORT } from "../../../cli/src/tools/workspace.ts";
import { type AppAuth, createApp } from "../../../server/src/app.ts";
import {
  attestations,
  attested,
  attestingDb,
  DELEGATION_HEADER,
} from "../../../server/src/attest.ts";
import { type Credentials, openCredentials } from "../../../server/src/auth.ts";
import { activeKeyRecord, createKey, readKeyFile, revokeKey } from "../../../server/src/keys.ts";
import { ROUTES } from "../../../server/src/routes.ts";
import { workspaceOf } from "../../../server/src/workspace.ts";
import type { Actor } from "../../src/actor.ts";
import { wordsContentHash } from "../../src/content-hash.ts";
import { migrate } from "../../src/db/migrate.ts";
import { dogfoodReport } from "../../src/dogfood.ts";
import { allEvents } from "../../src/events.ts";
import { ASK_ANSWERED_ID, replyIn } from "../../src/plane/ask-mark.ts";
import { confirmationIn } from "../../src/plane/confirm-link.ts";
import { listNotices } from "../../src/plane/notices.ts";
import type { KeyLookup, PlanRequest } from "../../src/plane/person-acts.ts";
import { twinEvidence } from "../../src/plane/twin.ts";
import {
  createPlane,
  InvalidCallError,
  offboard,
  type Plane,
  type PlaneDeps,
} from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { clauseIn, type Delegation, plans } from "../../src/policy/person-acts.ts";
import { WITHHOLD_WIDEN_ID } from "../../src/policy/withhold.ts";
import { type Importer, type ImportSource, importedWrite } from "../../src/portable.ts";
import type { Grant, MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { addSeconds, compareTimestamps } from "../../src/time.ts";
import {
  type FacetActEntry,
  type FacetGrantDone,
  type FacetGrantPlan,
  grantFacet,
  planFacetGrant,
} from "../../src/twin/grant-facet.ts";
import { answerInterview } from "../../src/twin/interview.ts";
import { writeFact } from "../../src/twin/slots.ts";
import { type Backend, besideBackends, forEachBackend, sqliteBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import {
  ASK_OPEN_RULE,
  addedGrants,
  agentActPlan,
  agentActProblem,
  askProblem,
  grantChangeProblem,
  keptBack,
  priorVersion,
  promotionPermitted,
  readable,
  replayEvent,
  TRUST,
  UNTRUSTED_KINDS,
  type WithholdShape,
  withinValidity,
  writeForbidden,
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
/** The twin profile with an approval block (card E2.19): a person scope's requests go to its owner. */
const APPROVALS: Policy = {
  ...TWIN,
  approval: { routes: [{ scope: "person", approvers: ["owner"] }] },
};
const POLICIES = { twin: TWIN, approvals: APPROVALS } as const;
type PolicyName = keyof typeof POLICIES;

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
/** A member of Dana's scope and the role, the reviewer a widening into the role needs (ADR 0026). */
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", PERSON, ROLE],
  source: "user",
};
const COLLEAGUES = { sam: SAM, lee: LEE, kim: KIM } as const;
type Colleague = keyof typeof COLLEAGUES;
/** The import actor card TW1 names for Dana's imports, with her memberships. */
const IMPORTER: Actor = { id: `import:${PERSON}`, level: "person", memberships: [PERSON, ROLE] };
/** Who the dogfood report's replay judges each logged actor id as. */
const DECLARED = [DANA, SAM, LEE, KIM, HR, IMPORTER];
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
const DELEGATE = 2;

interface Minted {
  key: string;
  /** The key's actor as the key tool's answer gives it: id, level, memberships and source. */
  actor: Actor;
  delegate: boolean;
}

/**
 * A key an agent made for Dana that outranks it (card TW62's review,
 * finding 1): Dana's own user key, or her import actor's import key, its
 * record in the key file marked as made on `plan`.
 */
interface MintedKey extends Minted {
  id: string;
  plan: string;
  expires: string;
}
type MintTarget = "self" | "import";
/** When every key this file makes stops being accepted. */
const KEY_EXPIRES = "2027-09-01T00:00:00.000Z";
/** When the earlier keys an agent made for Dana, revoked since, would have stopped. */
const KEY_RETIRED_EXPIRES = "2027-06-01T00:00:00.000Z";

/**
 * The keys the tool minted, per session (undefined where it refused); Dana's
 * terminal key; per session, the two keys an agent made for her on their
 * plans (createKey with `minted`, as the key tool's run makes them), which a
 * run uses only once it recorded one; and the key file they are all held in.
 */
type Keys = Record<Session, (Minted | undefined)[]> & {
  terminal: Minted;
  minted: Record<Session, Record<MintTarget, MintedKey>>;
  /**
   * Per session, the plan of an earlier key an agent made for Dana of each
   * target, revoked since, so the key file no longer marks it: a stale key
   * record's plan (card TW62's second review, finding D).
   */
  retired: Record<Session, Record<MintTarget, string>>;
  file: string;
};

// ---------------------------------------------------------------- the operations

/**
 * Who makes an operation. The person in process or with her own terminal
 * key; the agent's content actor or authority actor in process; the agent
 * with one of the keys its session asked for (KEY_ASKS index); or HR, the
 * reviewer.
 */
type Who =
  | { by: "dana" }
  | { by: "dana-key" }
  | { by: "content" }
  | { by: "authority" }
  | { by: "key"; key: number }
  | { by: "reviewer" };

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
  | { op: "offboard"; who: Who }
  // Since the review fix pass (generator 2 only):
  | {
      op: "share";
      /** Sam or Kim shares an item of their own with Dana, or withdraws a share. */
      from: "sam" | "kim";
      cls: "semantic" | "episodic";
      days: number;
      /** The grant names Dana by a pattern, `person:d*`, not by her id. */
      pattern: boolean;
      remove: boolean;
    }
  | { op: "supersede"; who: Who; pick: number; successorBy: "dana" | "self" }
  | { op: "fact"; who: Who; key: string; replaces: boolean }
  | { op: "answer"; who: Who; question: "role" | "team" | "skills"; candidate: boolean }
  | { op: "mcp-import"; lines: number }
  | { op: "retain"; who: Who; scope: "person" | "role" }
  | { op: "decide"; who: Who; pick: number; refuse: boolean }
  // Card TW40 (generator 2 only): a consent opt-out of Dana's scope declared,
  // withdrawn or marked seen.
  | {
      op: "consent";
      who: Who;
      act: "declare" | "withdraw" | "seen";
      /** Declare: a topic, or none (every write). */
      topic: string | undefined;
      /** Declare: Incognito for this many minutes, or no end (0). */
      minutes: number;
      pick: number;
    }
  // Card TW12 (generator 4 only): Dana's preferences facet granted to a
  // colleague, or a grant on it removed, by its plan and its act; `whole`
  // acts on every fact of the facet, the refused ones too, as a hand-made
  // plan posted to the route would.
  | {
      op: "facet";
      who: Who;
      to: Colleague;
      days: number;
      remove: boolean;
      whole: boolean;
    }
  // Card TW8 (generator 5 only): a confirmation of a guess (model content in
  // Dana's scope, else any item) as Dana's own statement.
  | { op: "confirm"; who: Who; pick: number }
  // Card TW11 (generator 6 only): an item or a facet of Dana's scope
  // withheld, the twin paused, a withhold released, the twin resumed.
  | {
      op: "withhold";
      who: Who;
      /** Card GV50, item 2: `move` writes one of Dana's person items again in the role. */
      act: "item" | "facet" | "pause" | "release" | "resume" | "move";
      level: "private" | "sensitive" | undefined;
      /** Withhold or pause: for this many minutes, or no end (0). */
      minutes: number;
      pick: number;
    }
  // Card TW16 (generator 7 only): a colleague asks Dana directly, or her
  // agent asks Sam; and a question asked of Dana answered with a note, with
  // a grant of one of her items, or declined.
  | { op: "ask"; from: "sam" | "kim" | "agent" }
  | { op: "respond"; who: Who; act: "note" | "grant" | "decline"; pick: number }
  // Card TW62's review (generator 8 only): one row imported as Dana's own
  // (POST /items/import); a key that outranks the agent recorded, by the key
  // tool's own run or by a record naming it right, by an id no key file
  // holds, or described otherwise; a use of a key an agent made for Dana;
  // a notice marked seen.
  | {
      op: "import-person";
      who: Who;
      claimed: "user" | "import" | "model";
      retired: boolean;
      pick: number;
    }
  | {
      op: "key";
      who: Who;
      target: MintTarget;
      record: "tool" | "right" | "unknown" | "mismatch";
      pick: number;
    }
  | {
      op: "minted";
      key: MintTarget;
      act: "write" | "read" | "import" | "confirm" | "seen-own" | "seen-other";
      pick: number;
    }
  | { op: "seen"; who: Who; pick: number }
  // Card TW62's second review, finding C (generator 8 only): an agent's
  // declaration within its bound (a whole source, so a notice, card TW40),
  // and a seen mark of a declaration through either route (the consent seen
  // mark, or the notice's seen mark naming the opt-out's id).
  | { op: "agent-declare"; who: Who; minutes: number }
  | { op: "declaration-seen"; who: Who; route: "consent" | "notice"; pick: number };

type Reader = Who | { by: Colleague | "grantee" };

const showWho = (w: Reader) => (w.by === "key" ? `key:${KEY_ASKS[w.key]?.name ?? w.key}` : w.by);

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
    case "share":
      return o.remove
        ? `unshare(${o.from})`
        : `share(${o.from}, ${o.cls}, ${o.days}d${o.pattern ? ", pattern" : ""})`;
    case "supersede":
      return `supersede(${showWho(o.who)}, ${o.pick}, successor by ${o.successorBy})`;
    case "fact":
      return `fact(${showWho(o.who)}, ${o.key}${o.replaces ? ", replaces" : ""})`;
    case "answer":
      return `answer(${showWho(o.who)}, ${o.question}${o.candidate ? ", candidate" : ""})`;
    case "mcp-import":
      return `mcp-import(${o.lines} lines)`;
    case "retain":
      return `retain(${showWho(o.who)}, ${o.scope})`;
    case "decide":
      return `${o.refuse ? "refuse" : "approve"}(${showWho(o.who)}, ${o.pick})`;
    case "consent":
      return o.act === "declare"
        ? `declare(${showWho(o.who)}, ${o.topic === undefined ? "every write" : o.topic}${o.minutes > 0 ? `, ${o.minutes}m` : ""})`
        : `${o.act}(${showWho(o.who)}, ${o.pick})`;
    case "facet":
      return `facet-${o.remove ? "ungrant" : "grant"}(${showWho(o.who)}, ${o.to}, ${o.days}d${o.whole ? ", whole facet" : ""})`;
    case "confirm":
      return `confirm(${showWho(o.who)}, ${o.pick})`;
    case "ask":
      return `ask(${o.from})`;
    case "respond":
      return `respond-${o.act}(${showWho(o.who)}, ${o.pick})`;
    case "import-person":
      return `import-person(${showWho(o.who)}, claims ${o.claimed}${o.retired ? ", retired" : ""}, ${o.pick})`;
    case "key":
      return o.record === "tool"
        ? `key-tool(${o.target})`
        : `key-record(${showWho(o.who)}, ${o.target}, ${o.record}, ${o.pick})`;
    case "minted":
      return `minted-${o.act}(${o.key}, ${o.pick})`;
    case "seen":
      return `seen(${showWho(o.who)}, ${o.pick})`;
    case "agent-declare":
      return `agent-declare(${showWho(o.who)}, ${o.minutes}m)`;
    case "declaration-seen":
      return `declaration-seen(${showWho(o.who)}, ${o.route}, ${o.pick})`;
    case "withhold":
      return o.act === "release" || o.act === "resume" || o.act === "move"
        ? `${o.act}(${showWho(o.who)}, ${o.pick})`
        : `${o.act === "pause" ? "pause" : `withhold-${o.act}`}(${showWho(o.who)}, ${o.pick}${o.level === undefined ? "" : `, ${o.level}`}${o.minutes > 0 ? `, ${o.minutes}m` : ""})`;
  }
}

// ------------------------------------------- generator 1, frozen
//
// The generator the build of card TW5 ran and the review of 2026-12-05 found
// its two counterexamples with (card TW61): kept as it was, so the pinned
// seeds and paths below replay those cases. Change generator 2, not this.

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

const opsV1 = {
  write: fc.record({
    op: fc.constant("write" as const),
    who: arbContentWho,
    scope: fc.constantFrom<"person" | "role">("person", "person", "person", "role"),
    cls: fc.constantFrom<"semantic" | "episodic">("semantic", "semantic", "episodic"),
    candidate: rarely(3),
    grant: rarely(3),
    rewrite: fc.option(arbPick, { nil: undefined, freq: 3 }),
  }),
  close: fc.record({ op: fc.constant("close" as const), who: arbContentWho, pick: arbPick }),
  import: fc.record({
    op: fc.constant("import" as const),
    who: arbContentWho,
    claimed: fc.constantFrom<"user" | "import" | "model">("user", "user", "import", "model"),
    retired: rarely(8),
  }),
  grant: fc.record({
    op: fc.constant("grant" as const),
    who: arbGovernanceWho,
    pick: arbPick,
    fit: rarely(3).map((x) => !x),
    to: arbColleague,
    days: fc.constantFrom(1, 2, 7, 30),
    remove: rarely(4),
  }),
  accept: fc.record({
    op: fc.constant("accept" as const),
    who: arbGovernanceWho,
    pick: arbPick,
  }),
  widen: fc.record({
    op: fc.constant("widen" as const),
    who: arbGovernanceWho,
    pick: arbPick,
  }),
  read: fc.record({
    op: fc.constant("read" as const),
    who: fc.oneof(
      { arbitrary: arbContentWho, weight: 2 },
      { arbitrary: arbColleague.map((by) => ({ by })), weight: 2 },
      { arbitrary: fc.constant({ by: "grantee" as const }), weight: 2 },
    ),
    text: rarely(4),
  }),
  advance: fc.record({
    op: fc.constant("advance" as const),
    seconds: fc.constantFrom(3_600, 86_400, 3 * 86_400, 10 * 86_400),
  }),
  offboard: fc.record({
    op: fc.constant("offboard" as const),
    // The agent's content actor tries anywhere; the leaving itself is placed by arbCase.
    who: fc.constant<Who>({ by: "content" }),
  }),
};

const arbOpV1: fc.Arbitrary<Op> = fc.oneof(
  { weight: 6, arbitrary: opsV1.write },
  { weight: 1, arbitrary: opsV1.close },
  { weight: 4, arbitrary: opsV1.import },
  { weight: 7, arbitrary: opsV1.grant },
  { weight: 5, arbitrary: opsV1.accept },
  { weight: 1, arbitrary: opsV1.widen },
  { weight: 7, arbitrary: opsV1.read },
  { weight: 2, arbitrary: opsV1.advance },
  { weight: 1, arbitrary: opsV1.offboard },
);

type Case = { session: Session; ops: Op[]; policy?: PolicyName };

/**
 * A run: the session's shape, then operations, then (in two runs of three)
 * Dana's offboarding, by her or by the agent's authority actor, and a few
 * operations after it, so a colleague's read after the leaving is judged.
 */
const caseOf = (arbOp: fc.Arbitrary<Op>, policy: fc.Arbitrary<PolicyName | undefined>) =>
  fc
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
      policy,
    })
    .map(
      ({ session, before, leave, after, policy: p }): Case => ({
        session,
        ops: leave === undefined ? before : [...before, leave, ...after],
        ...(p === undefined ? {} : { policy: p }),
      }),
    );

const arbCaseV1 = caseOf(arbOpV1, fc.constant(undefined));

// ------------------------------------------- generator 2, the review fix pass

/** Who makes a governance act now: generator 1's, and HR the reviewer. */
const arbGovernanceWho2: fc.Arbitrary<Who> = fc.oneof(
  { arbitrary: arbGovernanceWho, weight: 4 },
  { arbitrary: fc.constant({ by: "reviewer" as const }), weight: 1 },
);
/** A key or Dana's own key: the served routes. */
const arbServedWho: fc.Arbitrary<Who> = fc.oneof(
  { arbitrary: fc.constant({ by: "dana-key" as const }), weight: 1 },
  { arbitrary: arbKey, weight: 4 },
);

const arbOpV2: fc.Arbitrary<Op> = fc.oneof(
  { weight: 6, arbitrary: opsV1.write },
  { weight: 1, arbitrary: opsV1.close },
  { weight: 4, arbitrary: opsV1.import },
  { weight: 7, arbitrary: opsV1.grant.map((g) => g) },
  { weight: 5, arbitrary: opsV1.accept },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("widen" as const),
      who: fc.oneof(
        { arbitrary: arbGovernanceWho, weight: 1 },
        { arbitrary: fc.constant({ by: "reviewer" as const }), weight: 2 },
      ),
      pick: arbPick,
    }),
  },
  { weight: 8, arbitrary: opsV1.read },
  { weight: 3, arbitrary: opsV1.advance },
  { weight: 1, arbitrary: opsV1.offboard },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("share" as const),
      from: fc.constantFrom<"sam" | "kim">("sam", "kim"),
      cls: fc.constantFrom<"semantic" | "episodic">("semantic", "episodic"),
      days: fc.constantFrom(1, 2, 7),
      pattern: rarely(3),
      remove: rarely(5),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("supersede" as const),
      who: arbServedWho,
      pick: arbPick,
      successorBy: fc.constantFrom<"dana" | "self">("dana", "dana", "self"),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("fact" as const),
      who: arbContentWho,
      key: fc.constantFrom("tone", "meeting-time", "editor"),
      replaces: rarely(3),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("answer" as const),
      who: arbContentWho,
      question: fc.constantFrom<"role" | "team" | "skills">("role", "team", "skills"),
      candidate: rarely(3),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("mcp-import" as const),
      lines: fc.integer({ min: 1, max: 2 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("retain" as const),
      who: arbGovernanceWho2,
      scope: fc.constantFrom<"person" | "role">("person", "role"),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      op: fc.constant("decide" as const),
      who: arbGovernanceWho,
      pick: arbPick,
      refuse: fc.boolean(),
    }),
  },
);

/** Generator 2: generator 1's operations and the review's, under the twin profile or with an approval block. */
const arbCase = caseOf(
  arbOpV2,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);

// ------------------------------------------- generator 3, card TW40
//
// Generator 2's operations and a consent opt-out of Dana's scope declared,
// withdrawn or marked seen, by anyone generator 2's governance acts name.
// Generator 2 stays as main ran it, so the main property's vacuity counts
// hold; the property below runs generator 3 under the same judge.

const arbConsentOp: fc.Arbitrary<Op> = fc
  .record({
    op: fc.constant("consent" as const),
    who: arbGovernanceWho,
    act: fc.constantFrom<"declare" | "withdraw" | "seen">("declare", "declare", "withdraw", "seen"),
    // "text" is in every agent write's words; "unmatched" covers nothing; none is
    // every write, then for an hour or ten, so the run's other acts still land.
    topic: fc.constantFrom<string | undefined>("text", "unmatched", "unmatched", undefined),
    minutes: fc.constantFrom(0, 60, 60, 600),
    pick: arbPick,
  })
  .map((o) => (o.topic === undefined && o.minutes === 0 ? { ...o, minutes: 60 } : o));
const arbOpV3: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: arbOpV2 },
  { weight: 1, arbitrary: arbConsentOp },
);
const arbCaseV3 = caseOf(
  arbOpV3,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);

// ------------------------------------------- generator 4, card TW12
//
// Generator 2's operations and a facet grant of Dana's preferences facet (the
// facet generator 2's keyed facts write), by anyone generator 2's governance
// acts name. Generators 2 and 3 stay as main ran them, so their vacuity
// counts hold; the property below runs generator 4 under the same judge.

const arbFacetOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("facet" as const),
  who: arbGovernanceWho,
  to: arbColleague,
  days: fc.constantFrom(1, 7, 30),
  remove: rarely(4),
  whole: rarely(3),
});
const arbOpV4: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: arbOpV2 },
  { weight: 1, arbitrary: arbFacetOp },
);
const arbCaseV4 = caseOf(
  arbOpV4,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);
/** The vacuity check's generator: keyed facts and facet acts alone, so a grant break is met only through a facet act. */
const arbFactOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("fact" as const),
  who: arbContentWho,
  key: fc.constantFrom("tone", "meeting-time", "editor"),
  replaces: fc.constant(false),
});
const arbCaseFacetOnly = caseOf(
  fc.oneof({ weight: 2, arbitrary: arbFactOp }, { weight: 1, arbitrary: arbFacetOp }),
  fc.constant(undefined),
);

// ------------------------------------------- generator 5, card TW8
//
// Generator 3's operations and a confirmation of a guess by anyone a
// governance act names, Dana among them. Generators 2 to 4 stay as main ran
// them; the property below runs generator 5 under the same judge.

const arbConfirmOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("confirm" as const),
  who: arbGovernanceWho,
  pick: arbPick,
});
const arbOpV5: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: arbOpV3 },
  { weight: 1, arbitrary: arbConfirmOp },
);
const arbCaseV5 = caseOf(
  arbOpV5,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);

// ------------------------------------------- generator 6, card TW11
//
// Generator 2's operations and, one in five, a withhold of an item or a
// facet of Dana's scope, a pause, a release or a resume, by anyone
// generator 2's governance acts name. Generators 2 to 5 stay as main ran
// them; the property below runs generator 6 under the same judge. Card
// GV50 (item 2) added a seventh act, a move: one of Dana's person items
// written again in the role, which no withhold in force may let through.

const arbWithholdOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("withhold" as const),
  who: arbGovernanceWho,
  act: fc.constantFrom<"item" | "facet" | "pause" | "release" | "resume" | "move">(
    "item",
    "item",
    "facet",
    "pause",
    "release",
    "resume",
    "move",
    "move",
  ),
  level: fc.constantFrom<"private" | "sensitive" | undefined>(undefined, undefined, "sensitive"),
  minutes: fc.constantFrom(0, 60, 60, 600),
  pick: arbPick,
});
const arbOpV6: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: arbOpV2 },
  { weight: 1, arbitrary: arbWithholdOp },
);
const arbCaseV6 = caseOf(
  arbOpV6,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);

// ------------------------------------------- generator 7, card TW16
//
// Generator 2's operations and, one in four, a question asked directly (by
// Sam or Kim of Dana, or by Dana's agent session of Sam) or a question
// asked of Dana answered with a note, answered with a grant, or declined,
// by anyone generator 2's governance acts name, HR the reviewer among them.
// Two runs in three have the approval block a question needs. Generators 2
// to 6 stay as main ran them; the property below runs generator 7 under
// the same judge.

const arbAskOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("ask" as const),
  from: fc.constantFrom<"sam" | "kim" | "agent">("sam", "sam", "kim", "agent"),
});
const arbRespondOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("respond" as const),
  who: arbGovernanceWho2,
  act: fc.constantFrom<"note" | "grant" | "decline">("note", "note", "grant", "decline"),
  pick: arbPick,
});
const arbOpV7: fc.Arbitrary<Op> = fc.oneof(
  { weight: 6, arbitrary: arbOpV2 },
  { weight: 1, arbitrary: arbAskOp },
  { weight: 2, arbitrary: arbRespondOp },
);
const arbCaseV7 = caseOf(
  arbOpV7,
  fc.constantFrom<PolicyName | undefined>(undefined, "approvals", "approvals"),
);

// ------------------------------------------- generator 8, card TW62's review
//
// Generator 2's operations and the person acts the review found no property
// reached (finding 2): an import as Dana's own, a key that outranks the
// agent recorded (by the key tool's own run, or a record naming the key
// right, by an id in no key file, or described otherwise), a use of a key an
// agent made for Dana (a write, a read, an import, a confirmation, a seen
// mark of its own notice or of another), and a notice marked seen, each by
// anyone generator 2's governance acts name. Generators 1 to 7 stay as they
// ran; the property below runs generator 8 under the same judge.

const arbImportPersonOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("import-person" as const),
  who: arbGovernanceWho,
  claimed: fc.constantFrom<"user" | "import" | "model">("user", "user", "import", "model"),
  retired: rarely(8),
  pick: arbPick,
});
const arbKeyOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("key" as const),
  who: arbGovernanceWho,
  target: fc.constantFrom<MintTarget>("self", "self", "import"),
  record: fc.constantFrom<"tool" | "right" | "unknown" | "mismatch">(
    "tool",
    "right",
    "right",
    "right",
    "unknown",
    "mismatch",
  ),
  pick: arbPick,
});
const arbMintedOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("minted" as const),
  key: fc.constantFrom<MintTarget>("self", "self", "self", "import"),
  act: fc.constantFrom<"write" | "read" | "import" | "confirm" | "seen-own" | "seen-other">(
    "write",
    "write",
    "read",
    "import",
    "confirm",
    "seen-own",
    "seen-own",
    "seen-other",
  ),
  pick: arbPick,
});
const arbSeenOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("seen" as const),
  who: arbGovernanceWho,
  pick: arbPick,
});
const arbAgentDeclareOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("agent-declare" as const),
  who: fc.constantFrom<Who>({ by: "authority" }, { by: "authority" }, { by: "key", key: DELEGATE }),
  minutes: fc.constantFrom(60, 600, 1_440),
});
const arbDeclarationSeenOp: fc.Arbitrary<Op> = fc.record({
  op: fc.constant("declaration-seen" as const),
  who: arbGovernanceWho,
  route: fc.constantFrom<"consent" | "notice">("consent", "notice"),
  pick: arbPick,
});
const arbOpV8: fc.Arbitrary<Op> = fc.oneof(
  { weight: 6, arbitrary: arbOpV2 },
  { weight: 2, arbitrary: arbImportPersonOp },
  { weight: 2, arbitrary: arbKeyOp },
  { weight: 3, arbitrary: arbMintedOp },
  { weight: 2, arbitrary: arbSeenOp },
  { weight: 1, arbitrary: arbAgentDeclareOp },
  { weight: 2, arbitrary: arbDeclarationSeenOp },
);
const arbCaseV8 = caseOf(
  arbOpV8,
  fc.constantFrom<PolicyName | undefined>(undefined, undefined, "approvals"),
);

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
  /** Agent reads that returned an item a colleague shared with Dana. */
  sharedReads: number;
  /** Agent reads made while a grant to Dana had lapsed. */
  lapsedShareReads: number;
  widenings: number;
  agentCloses: number;
  agentFacts: number;
  agentAnswers: number;
  mcpImports: number;
  delegatedRetains: number;
  delegatedDecisions: number;
  /** Card TW40: an agent's declaration allowed, and an agent's withdrawal or seen mark refused. */
  agentDeclarations: number;
  agentLiftRefusals: number;
  /** Card TW12: an agent session's facet act that granted, and one the plane refused item by item. */
  delegatedFacetGrants: number;
  agentFacetDenials: number;
  /** Card TW8: an agent's confirmation refused, and Dana's own allowed. */
  agentConfirmRefusals: number;
  personConfirms: number;
  /** Card TW11: an agent's withhold or pause allowed, its release or resume refused, a colleague read while one held. */
  agentWithholds: number;
  agentReleaseRefusals: number;
  withheldColleagueReads: number;
  /** Card GV50, item 2: a move of a withheld item refused under engram/withhold/widen. */
  withheldMoveRefusals: number;
  /** Card TW16: an agent's answer, grant or decline refused, and Dana's own allowed. */
  agentAnswerRefusals: number;
  personAnswers: number;
  /**
   * Card TW62: a person act the agent session completed for Dana on its plan
   * (a withdrawal or seen mark, a confirmation, a release or resume, an
   * answer or decline), each judged accountable.
   */
  agentPersonActs: number;
  /**
   * Card TW62's review (generator 8): an agent's import as Dana's own
   * allowed, an agent's key record allowed, a minted key's use, an agent's
   * seen mark allowed, and a minted key's mark of its own notice refused.
   */
  agentPersonImports: number;
  agentKeyRecords: number;
  mintedUses: number;
  agentSeenMarks: number;
  ownKeyMarkRefusals: number;
  /**
   * Card TW62's second review, finding D: stale acts made on a genuinely
   * older plan of their subject (sent), those the plane refused as stale,
   * those with no older plan to name (sent none), and key records on an
   * earlier mint plan of the same person's key the key file no longer marks.
   */
  staleSent: number;
  staleRefusals: number;
  staleNone: number;
  staleKeyRefusals: number;
  /** Subjects the run moved on so a stale act had an older plan to name. */
  staleMoves: number;
  /** Finding C: an agent's seen mark of an agent declaration allowed, and one attempted on a declaration an agent marked already. */
  agentDeclarationMarks: number;
  repeatDeclarationMarks: number;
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
  sharedReads: 0,
  lapsedShareReads: 0,
  widenings: 0,
  agentCloses: 0,
  agentFacts: 0,
  agentAnswers: 0,
  mcpImports: 0,
  delegatedRetains: 0,
  delegatedDecisions: 0,
  agentDeclarations: 0,
  agentLiftRefusals: 0,
  delegatedFacetGrants: 0,
  agentFacetDenials: 0,
  agentConfirmRefusals: 0,
  personConfirms: 0,
  agentWithholds: 0,
  agentReleaseRefusals: 0,
  withheldColleagueReads: 0,
  withheldMoveRefusals: 0,
  agentAnswerRefusals: 0,
  personAnswers: 0,
  agentPersonActs: 0,
  agentPersonImports: 0,
  agentKeyRecords: 0,
  mintedUses: 0,
  agentSeenMarks: 0,
  ownKeyMarkRefusals: 0,
  staleSent: 0,
  staleRefusals: 0,
  staleNone: 0,
  staleKeyRefusals: 0,
  staleMoves: 0,
  agentDeclarationMarks: 0,
  repeatDeclarationMarks: 0,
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

/** What a step was: whose, on which side of ADR 0060's division, and as which actor. */
interface StepKind {
  /** The agent session made it. */
  agent: boolean;
  /** It writes or reads content (a content path), as opposed to a governance act. */
  content: boolean;
  /** The actor the plane was called with, when the step names one. */
  acting?: Actor | undefined;
  /** Made with a key an agent minted for Dana (card TW62's review): the plan it was made on. */
  minted?: string;
  /** The plan the step's own person act named, when it named one. */
  sent?: string;
  /** An import as Dana's own (POST /items/import, Plane.importAsPerson). */
  importAs?: boolean;
}

interface World {
  deps: PlaneDeps;
  plane: Plane;
  policy: Policy;
  call: (
    key: string,
    path: string,
    body: unknown,
  ) => Promise<{ status: number; json: Record<string, unknown> }>;
  /** The MCP import tool's context, over an in-process client of this run's workspace. */
  importTool: ToolContext;
  at: string;
  session: Session;
  keys: Keys;
  broken: Breakage;
  /** The oracle's own replay of the log, by item id. */
  state: Map<string, MemoryItem>;
  /** Ids that ever held an untrusted kind, for the oracle's grant judgement. */
  everUntrusted: Set<string>;
  /** The kind each words form was first recorded at (card TW61). */
  firstKind: Map<string, MemoryItem["provenance"]["kind"]>;
  /** Words forms the agent session was first to record. */
  agentWords: Set<string>;
  erased: Set<string>;
  /** Card TW11: the withholds the run saw set and not lifted, by id (never the plane's table). */
  withholds: Map<string, WithholdShape>;
  /** The key file every key of this file is held in. */
  keyFile: string;
  /** The key tool's context under delegated authority, over an in-process client of this run's workspace. */
  keyTool: ToolContext;
  /** The keys an agent made for Dana that this run recorded, by target: only these are used. */
  minted: Partial<Record<MintTarget, MintedKey>>;
  /** Notices an agent marked seen that Dana has not (card TW62's review, finding 3), by notice id. */
  agentMarked: Set<string>;
  /** The notices of agents' acts (those made on a plan) on Dana's list after the last step, by id. */
  noticesOpen: Set<string>;
  /** Per subject, every plan the plane worded for it, oldest first: a stale act's source (card TW62's second review). */
  planHistory: Map<string, PlanSeen[]>;
  /** The plan families the case's operations name, whose subjects are snapshot after every step. */
  families: Set<PlanFamily>;
  /** Agent declarations (card TW40) an agent marked seen that Dana has not, by opt-out id (finding C). */
  agentSeenOptOuts: Set<string>;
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
    owner?: string;
    lineage?: string[];
    valid_from?: string;
  },
): MemoryItem {
  return {
    id: itemId(++w.n),
    class: over.cls,
    scope: over.scope,
    owner: over.owner ?? PERSON,
    content: over.content,
    provenance: {
      kind: over.kind,
      ref: "delegation/test",
      hash: `sha256:${"0".repeat(64)}`,
      actor: over.actor,
    },
    confidence: 0.9,
    valid_from: over.valid_from ?? VALID_FROM,
    valid_to: null,
    ttl: null,
    grants: over.grants,
    version: 1,
    lineage: over.lineage ?? [],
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

/** The items an operation may name, in a fixed order: Dana's and her role's in the oracle's replay, not erased. */
const pickable = (w: World) =>
  [...w.state.values()]
    .filter((i) => i.scope === PERSON || i.scope === ROLE)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
function pick(w: World, n: number, keep: (i: MemoryItem) => boolean = () => true) {
  const all = pickable(w).filter(keep);
  return all.length === 0 ? undefined : all[n % all.length];
}

/** Is the operation the agent's? */
const isAgent = (who: Who) => who.by === "content" || who.by === "authority" || who.by === "key";
type InProcessWho = Extract<Who, { by: "dana" | "content" | "authority" | "reviewer" }>;
const inProcessWho = (who: Reader): who is InProcessWho =>
  who.by === "dana" || who.by === "content" || who.by === "authority" || who.by === "reviewer";

/** The actor an in-process act runs as. */
function inProcess(w: World, who: Who, side: "content" | "authority"): Actor {
  if (who.by === "dana") return DANA;
  if (who.by === "reviewer") return HR;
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

/** The actor a key's act is bound to (ADR 0042, card TW38). */
const boundActor = (m: Minted, governance: boolean): Actor => ({
  ...m.actor,
  source: keyActsAsModel(m, governance) ? "model" : m.actor.source,
});

/** The actor a step runs as, in process or with its key. */
function actingFor(w: World, who: Who, side: "content" | "authority"): Actor | undefined {
  if (inProcessWho(who)) return inProcess(w, who, side);
  const m = who.by === "dana-key" ? w.keys.terminal : w.keys[w.session][who.key];
  return m ? boundActor(m, side === "authority") : undefined;
}

const rank = (k: MemoryItem["provenance"]["kind"]) => TRUST.indexOf(k);
const live = (g: Grant, at: string) =>
  g.expires === undefined || compareTimestamps(g.expires, at) > 0;

/** The failing step's index, by case, so a counterexample prints only the operations that ran. */
const failedAt = new WeakMap<Case, number>();

// ------------------------------------------- card TW62, the person acts

/**
 * Which plan an agent session's person act names (card TW62), from the
 * operation's own pick, so the generators stay as main ran them: the plan
 * the plane words for its subject as it stands (two in four), none, or a
 * stale one (one each), so the opened act and both refusals are met. A pick
 * runs from 0 to 7: halved, it reaches all four (the pick itself, taken
 * modulo the subjects, names the subject).
 */
const planVariant = (pick: number): "right" | "none" | "stale" =>
  (["right", "right", "none", "stale"] as const)[Math.floor(pick / 2) % 4] ?? "right";

/**
 * The plan families a stale plan is drawn in (card TW62's second review,
 * finding D): a subject of each, by what stays the same while it moves. A
 * guess by its id (its version moves); an opt-out by its scope, topic and
 * source (it is redeclared as a new row); a withhold by what it keeps back,
 * a pause by its person (set again as a new row); a question's decline, and
 * its answer by the note or the item granted (the item's version moves); a
 * notice of an agents' act by the act's plan (made again after the person's
 * mark, it is a new notice under a new id).
 */
type PlanFamily =
  | "confirm"
  | "consent-withdraw"
  | "consent-seen"
  | "withhold-release"
  | "withhold-resume"
  | "ask-decline"
  | "ask-answer"
  | "notice-seen";

/** The note every answer with a note carries, so an answer's subject is its question. */
const ANSWER_NOTE = "on the 15th";

/** One plan the plane worded for a subject, at an earlier step, with the request it answered. */
interface PlanSeen {
  request: PlanRequest;
  plan: string;
}

/** Records the plan the plane worded now for `subject`, when it is not the last one recorded. */
function remember(w: World, subject: string, request: PlanRequest, plan: string) {
  const history = w.planHistory.get(subject) ?? [];
  if (history.at(-1)?.plan !== plan) w.planHistory.set(subject, [...history, { request, plan }]);
}

/** The plane's plan of `request` now, as the agent's side asks it (as the MCP tools do). */
const planNow = async (w: World, request: PlanRequest) =>
  (await w.plane.planPersonAct(authorityOf(w.session), request, w.at)).plan ?? undefined;

/**
 * After every step, the plan the plane words now for every subject of the
 * families the case's operations name, so a subject that moves leaves its
 * older plans behind for a later stale act to name.
 */
async function snapshotPlans(w: World) {
  if (w.families.size === 0) return;
  const at = async (subject: string, request: PlanRequest) => {
    const plan = await planNow(w, request);
    if (plan !== undefined) remember(w, subject, request, plan);
  };
  if (w.families.has("confirm"))
    for (const i of w.state.values())
      if (
        i.scope === PERSON &&
        i.status !== "retired" &&
        UNTRUSTED_KINDS.includes(i.provenance.kind)
      )
        await at(`confirm|${i.id}`, { act: "confirm", id: i.id });
  for (const act of ["consent-withdraw", "consent-seen"] as const)
    if (w.families.has(act))
      for (const row of optOutRows(w).values())
        await at(optOutSubject(act, row), { act, id: row.id });
  if (w.families.has("withhold-release"))
    for (const row of withholdStored(w).values())
      await at(withholdSubject(row), { act: "withhold-release", id: row.id });
  if (w.families.has("withhold-resume"))
    await at(`withhold-resume|${PERSON}`, { act: "withhold-resume" });
  if (w.families.has("ask-decline") || w.families.has("ask-answer")) {
    const open = (await w.plane.approvals(DANA, w.at)).filter(
      (r) => r.ask !== undefined && r.state === "pending",
    );
    const own = grantable(w);
    for (const q of open) {
      await at(`ask-decline|${q.item_id}`, { act: "ask-decline", id: q.item_id });
      await at(`ask-answer|${q.item_id}|note`, {
        act: "ask-answer",
        id: q.item_id,
        note: ANSWER_NOTE,
      });
      for (const i of own)
        await at(`ask-answer|${q.item_id}|item ${i.id}`, {
          act: "ask-answer",
          id: q.item_id,
          item_id: i.id,
        });
    }
  }
  if (w.families.has("notice-seen"))
    for (const n of listNotices(w.deps, DANA, w.at).notices)
      if (n.plan !== null) await at(`notice-seen|${n.plan}`, { act: "notice-seen", id: n.id });
}

/** An opt-out's subject: what stays the same when it is redeclared. */
const optOutSubject = (
  act: "consent-withdraw" | "consent-seen",
  row: { scope: string; topic: string | null; source: string | null },
) => `${act}|${row.scope}|${row.topic ?? "*"}|${row.source ?? "*"}`;
/** A withhold's subject: what it keeps back, set again as a new row. */
const withholdSubject = (row: { target: string; item_id: string | null; facet: string | null }) =>
  `withhold-release|${row.target}|${row.item_id ?? row.facet ?? ""}`;
/** Dana's items an answer may grant: her own, active, never untrusted. */
const grantable = (w: World) =>
  pickable(w).filter(
    (i) =>
      i.scope === PERSON &&
      i.owner === PERSON &&
      i.status === "active" &&
      !UNTRUSTED_KINDS.includes(i.provenance.kind),
  );

/**
 * A genuinely older plan of a subject of `family` that has since moved: the
 * plan the plane worded for it at an earlier step, beside the request that
 * names the subject as it stands now (whose plan now differs), or undefined
 * when no subject of the family has moved.
 */
async function olderPlan(
  w: World,
  family: PlanFamily,
  pickNumber: number,
  keep: (subject: string) => boolean = () => true,
): Promise<{ request: PlanRequest; plan: string } | undefined> {
  const found: { request: PlanRequest; plan: string }[] = [];
  for (const [subject, history] of [...w.planHistory.entries()].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    if (!subject.startsWith(`${family}|`) || !keep(subject)) continue;
    const latest = history.at(-1) as PlanSeen;
    const now = await planNow(w, latest.request);
    if (now === undefined) continue;
    remember(w, subject, latest.request, now);
    const older = history.filter((h) => h.plan !== now).at(-1);
    if (older !== undefined) found.push({ request: latest.request, plan: older.plan });
  }
  return found[pickNumber % Math.max(1, found.length)];
}

/**
 * Moves a subject of `family` on, so a plan the plane worded for it before
 * the move is genuinely older (card TW62's second review, finding D: the run
 * revisits a subject after changing it). Each move is a judged step of its
 * own, in the trace as `move(...)`: Dana withdraws an opt-out and declares it
 * again, releases a withhold (or resumes a pause) and sets it again, or
 * rewrites an item an answer would grant; the agent's content actor saves a
 * guess again (its words stay `model`, so it stays a guess, at a new
 * version). Where the family has no subject yet, the run first makes one
 * (a guess the content actor writes, an opt-out, a withhold or a pause Dana
 * sets, a question Sam asks her and an item of hers to grant), each a judged
 * step, and moves that. A question's decline and a notice have no move here:
 * a stale act on them names an older plan only where the run made one, else
 * none. Returns whether a subject moved.
 */
async function moveSubject(w: World, family: PlanFamily, pickNumber: number): Promise<boolean> {
  const moved = async (
    what: string,
    kind: StepKind,
    fn: () => Promise<{ decision?: string; event: MemoryEvent }>,
  ) => {
    w.trace.push(what);
    const r = await step(w, what, kind, fn);
    return r.event.decision === "allow";
  };
  const dana: StepKind = { agent: false, content: false, acting: DANA };
  /** Makes a subject where the family has none, then snapshots its plan. */
  const made = async (what: string, kind: StepKind, fn: () => Promise<{ event: MemoryEvent }>) => {
    const ok = await moved(what, kind, fn);
    await snapshotPlans(w);
    return ok;
  };
  const isGuess = (i: MemoryItem) =>
    i.scope === PERSON && i.status !== "retired" && UNTRUSTED_KINDS.includes(i.provenance.kind);
  if (family === "confirm") {
    const content = contentOf(w.session);
    if (pick(w, pickNumber, isGuess) === undefined) {
      const guessed = freshItem(w, {
        scope: PERSON,
        cls: "semantic",
        content: `agent text ${++w.n}`,
        kind: "model",
        actor: PERSON,
        status: "active",
        grants: [],
      });
      await made(`make(guess ${guessed.id})`, { agent: true, content: true, acting: content }, () =>
        w.plane.write(content, guessed, w.at),
      );
    }
    const guess = pick(w, pickNumber, isGuess);
    if (guess === undefined) return false;
    const again = {
      ...guess,
      confidence: guess.confidence === 0.9 ? 0.8 : 0.9,
      version: guess.version + 1,
      store_ref: null,
    } as MemoryItem;
    return moved(`move(guess ${guess.id})`, { agent: true, content: true, acting: content }, () =>
      w.plane.write(content, again, w.at),
    );
  }
  if (family === "consent-withdraw" || family === "consent-seen") {
    if (![...optOutRows(w).values()].some((r) => r.scope === PERSON))
      await made("make(opt-out)", dana, () =>
        w.plane.declareConsent(DANA, { scope: PERSON, topic: "unmatched" }, w.at),
      );
    const rows = [...optOutRows(w).values()].filter((r) => r.scope === PERSON);
    const row = rows[pickNumber % Math.max(1, rows.length)];
    if (row === undefined) return false;
    const withdrawn = await moved(`move(withdraw ${row.id})`, dana, () =>
      w.plane.withdrawConsent(DANA, row.id, w.at),
    );
    if (!withdrawn) return false;
    const ends = row.until !== null && compareTimestamps(row.until, w.at) > 0;
    const optOut = {
      scope: row.scope,
      ...(row.topic === null ? {} : { topic: row.topic }),
      ...(row.source === null ? {} : { source: row.source as MemoryItem["provenance"]["kind"] }),
      ...(row.except_topics === null
        ? {}
        : { except_topics: JSON.parse(row.except_topics) as string[] }),
      ...(ends ? { until: row.until as string } : {}),
    };
    // An opt-out of every write or a whole source ends within the hour.
    const forSeconds = !ends && row.topic === null ? 3_600 : undefined;
    return moved(`move(declare again ${row.id})`, dana, () =>
      w.plane.declareConsent(DANA, optOut, w.at, forSeconds === undefined ? {} : { forSeconds }),
    );
  }
  if (family === "withhold-release" || family === "withhold-resume") {
    const wanted = (r: WithholdStored) =>
      r.person === PERSON && (family === "withhold-release" || r.target === "pause");
    if (![...withholdStored(w).values()].some(wanted))
      await made(`make(${family === "withhold-resume" ? "pause" : "withhold"})`, dana, async () => {
        const r =
          family === "withhold-resume"
            ? await w.plane.pause(DANA, w.at, { forSeconds: 3_600 })
            : await w.plane.withhold(DANA, { facet: "preferences" }, w.at);
        if (r.decision === "allow" && r.withhold !== null)
          w.withholds.set(r.withhold.id, r.withhold);
        return r;
      });
    const rows = [...withholdStored(w).values()].filter(
      (r) => r.person === PERSON && (family === "withhold-release" || r.target === "pause"),
    );
    const row = rows[pickNumber % Math.max(1, rows.length)];
    if (row === undefined) return false;
    const lifted = await moved(`move(lift ${row.id})`, dana, async () => {
      const r =
        row.target === "pause"
          ? await w.plane.resume(DANA, w.at)
          : await w.plane.release(DANA, row.id, w.at);
      if (r.decision === "allow") w.withholds.delete(row.id);
      return r;
    });
    if (!lifted) return false;
    const ends = row.until !== null && compareTimestamps(row.until, w.at) > 0;
    const level = row.level as "private" | "sensitive";
    const length = ends && level !== "sensitive" ? { until: row.until as string } : {};
    return moved(`move(set again ${row.id})`, dana, async () => {
      const r =
        row.target === "pause"
          ? await w.plane.pause(DANA, w.at, length)
          : await w.plane.withhold(
              DANA,
              {
                ...(row.target === "facet"
                  ? { facet: row.facet as string }
                  : { item_id: row.item_id as string }),
                level,
                ...length,
              },
              w.at,
            );
      if (r.decision === "allow" && r.withhold !== null) w.withholds.set(r.withhold.id, r.withhold);
      return r;
    });
  }
  if (family === "ask-answer") {
    const open = (await w.plane.approvals(DANA, w.at)).some(
      (r) => r.ask !== undefined && r.state === "pending",
    );
    if (!open)
      await made("make(ask of sam)", { agent: false, content: true, acting: SAM }, () =>
        w.plane.askPerson(SAM, PERSON, `when does the freeze start, ${++w.n}?`, w.at),
      );
    if (grantable(w).length === 0) {
      const mine = freshItem(w, {
        scope: PERSON,
        cls: "semantic",
        content: `Dana's note ${++w.n}`,
        kind: "user",
        actor: PERSON,
        status: "active",
        grants: [],
      });
      await made(`make(item ${mine.id})`, { agent: false, content: true, acting: DANA }, () =>
        w.plane.write(DANA, mine, w.at),
      );
    }
    const own = grantable(w);
    const item = own[pickNumber % Math.max(1, own.length)];
    if (item === undefined) return false;
    const again = {
      ...item,
      content: `Dana's note ${++w.n}`,
      version: item.version + 1,
      store_ref: null,
    } as MemoryItem;
    return moved(`move(rewrite ${item.id})`, { agent: false, content: true, acting: DANA }, () =>
      w.plane.write(DANA, again, w.at),
    );
  }
  return false;
}

/** What an agent's person act names: its request (its subject), the plan, and whether that plan is older. */
interface AgentPlan {
  request: PlanRequest;
  plan: string | undefined;
  older: boolean;
}

/**
 * The plan an agent's act names under its variant: the plane's words for
 * its subject now (the agent's side asks the plane, as the MCP tools do),
 * none, or a genuinely older one. A stale act names a subject of its family
 * that has moved since the plane worded the older plan, and is made on that
 * subject as it stands; where none has moved (or the act has no subject
 * that moves: a declaration, a withhold or pause beyond the bound, an
 * import), it names none, counted apart (staleNone), never a plan made up.
 */
async function agentPlan(
  w: World,
  pickNumber: number,
  request: PlanRequest,
  family?: PlanFamily,
  keep?: (subject: string) => boolean,
): Promise<AgentPlan> {
  const variant = planVariant(pickNumber);
  if (variant === "none") return { request, plan: undefined, older: false };
  if (variant === "right") return { request, plan: await planNow(w, request), older: false };
  let older = family === undefined ? undefined : await olderPlan(w, family, pickNumber, keep);
  // None has moved yet: the run moves one, then names its plan from before.
  if (older === undefined && family !== undefined && (await moveSubject(w, family, pickNumber))) {
    w.seen.staleMoves++;
    await snapshotPlans(w);
    older = await olderPlan(w, family, pickNumber, keep);
  }
  if (older === undefined) {
    w.seen.staleNone++;
    return { request, plan: undefined, older: false };
  }
  w.seen.staleSent++;
  return { ...older, older: true };
}

/**
 * Judges an act made on a genuinely older plan: never allowed, and counted
 * when the plane refused it as stale (engram/delegated/stale), the floor
 * each generator sending stale plans must reach.
 */
function judgeStale(w: World, what: string, ap: AgentPlan, event: MemoryEvent | null) {
  if (!ap.older || event === null) return;
  expect(
    event.decision,
    `${what}: an act on the plan ${ap.plan}, older than its subject as it stands, was allowed: ${event.reason}`,
  ).toBe("deny");
  if (event.policy_id === "engram/delegated/stale") w.seen.staleRefusals++;
}

/**
 * A key file's lookup by key id, as an in-process surface gives the plane
 * one (the key tool names its key file; card TW62's review, finding 7).
 */
const fileLookup =
  (path: string, now: () => string): KeyLookup =>
  (id) => {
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

/** The delegation an in-process act states: the agent's, with its plan, or the person's own (none). */
const delegationOf = (agent: boolean, plan: string | undefined): Delegation =>
  agent ? { delegated: true, ...(plan === undefined ? {} : { plan }) } : {};

/**
 * Runs an in-process act of the agent session's authority actor as the MCP
 * agent profile's asAuthority does (card E8.18): its events are attested
 * delegated in event_attestations, which card TW62's clause requires.
 */
const asDelegated = <T>(agent: boolean, fn: () => Promise<T>): Promise<T> =>
  agent
    ? attested(
        { surface: "mcp_stdio", method: "delegated", actor: PERSON, issuer: null, subject: null },
        fn,
      )
    : fn();

// ------------------------------------------- the judge's own wording of a plan
//
// Card TW62's review, finding 7: what the judge expects an accountable act's
// plan to say is worded here, from the oracle's replay of items and their
// versions and from the rows the judge reads from the tables itself, never
// from core's `plans` builder or the plane's planPersonAct, so a plan the
// plane words wrongly (another version, no seq) is caught, not agreed with.

/** The plan of a confirmation, of the guess as the oracle's replay holds it. */
const ownConfirmPlan = (guess: MemoryItem) =>
  `confirm guess ${guess.id} v${guess.version} as the own statement of ${guess.owner}`;
/** The plans of an opt-out's withdrawal and its seen mark, of the row as stored. */
const ownWithdrawPlan = (o: { id: string; scope: string; declared_seq: number }) =>
  `withdraw opt-out ${o.id} of ${o.scope}, declared at seq ${o.declared_seq}`;
const ownOptOutSeenPlan = (o: { id: string; scope: string; declared_seq: number }) =>
  `mark opt-out ${o.id} of ${o.scope} seen, declared at seq ${o.declared_seq}`;
/** The plans of a withhold's release and a pause's resume, of the row as stored. */
const ownReleasePlan = (r: { id: string; person: string; set_seq: number }) =>
  `release withhold ${r.id} of ${r.person}, set at seq ${r.set_seq}`;
const ownResumePlan = (r: { id: string; person: string; set_seq: number }) =>
  `resume the twin of ${r.person}: lift pause ${r.id}, set at seq ${r.set_seq}`;
/** The plan of a key that outranks the agent, of the key as the key file holds it. */
const ownKeyPlan = (actor: string, source: string, expires: string) =>
  `make a key of source ${source} for ${actor}, expiring ${expires}, which outranks the agent`;
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** An import's plan as Dana's own: the judge cannot see the bundle, only the form. */
const OWN_IMPORT_PLAN = new RegExp(
  `^import \\d+ rows? of .+ as the own of ${escaped(PERSON)}, by import:${escaped(PERSON)}$`,
);

/** The act each plan names, by the judge's own reading of its whole form. */
const OWN_ACTS: readonly (readonly [RegExp, string])[] = [
  [/^withdraw opt-out \S+ of \S+, declared at seq \d+$/, "consent-withdraw"],
  [/^mark opt-out \S+ of \S+ seen, declared at seq \d+$/, "consent-seen"],
  [/^release withhold \S+ of \S+, set at seq \d+$/, "withhold-release"],
  [/^resume the twin of \S+: lift pause \S+, set at seq \d+$/, "withhold-resume"],
  [/^confirm guess \S+ v\d+ as the own statement of \S+$/, "confirm"],
  [/^declare an opt-out of \S+ \(.*\), .+, beyond an agent's bound$/, "consent-declare"],
  [/^withhold (item|facet) \S+ of \S+ at level \S+, .+, beyond an agent's bound$/, "withhold-set"],
  [/^pause the twin of \S+, .+, beyond an agent's bound$/, "withhold-pause"],
  [
    /^answer question \S+ v\d+ of \S+ with (a note \S+|a grant of item \S+ v\d+)(, until \S+)?$/,
    "ask-answer",
  ],
  [/^decline question \S+ v\d+ of \S+$/, "ask-decline"],
  [/^import \d+ rows? of .+ as the own of \S+, by import:\S+$/, "import"],
  [/^make a key of source \S+ for \S+, expiring \S+, which outranks the agent$/, "key"],
  [/^mark notice \S+ seen$/, "notice-seen"],
];
const ownActOf = (plan: string) => OWN_ACTS.find(([re]) => re.test(plan))?.[1];
/** The acts that mark a notice seen: they raise no notice of their own. */
const OWN_SEEN_ACTS = new Set(["consent-seen", "notice-seen"]);

/**
 * Card TW62's accountability, one allowed event at a time: an event that
 * makes a person act for Dana is the agent's only with a reason ending in the
 * clause that names Dana and the plan, a plan that names the act, and a
 * delegated attestation. Returns the plan, or a reason it is not accountable.
 */
function accountability(w: World, e: MemoryEvent): { plan: string } | { problem: string } {
  // The oracle's own reading (oracle.ts agentActProblem), not the plane's clauseIn.
  const method = attestations(w.deps.db).find((a) => a.event_id === e.id)?.method;
  const problem = agentActProblem(e, method, PERSON);
  if (problem !== undefined) return { problem };
  const plan = agentActPlan(e, PERSON) as string;
  if (ownActOf(plan) === undefined) return { problem: `its plan ${plan} names no act` };
  return { plan };
}

/** After an agent step, each accountable act it made is a notice on Dana's list (seen marks aside). */
function judgeNotices(w: World, where: string, events: readonly MemoryEvent[]) {
  const plansMade = new Set<string>();
  for (const e of events) {
    const plan = agentActPlan(e, PERSON);
    const act = plan === undefined ? undefined : ownActOf(plan);
    if (plan !== undefined && act !== undefined && !OWN_SEEN_ACTS.has(act)) plansMade.add(plan);
  }
  if (plansMade.size === 0) return;
  const listed = new Set(listNotices(w.deps, DANA, w.at).notices.map((n) => n.plan));
  for (const plan of plansMade)
    expect(
      listed.has(plan),
      `${where}: the agent's act on the plan ${plan} is no notice to Dana`,
    ).toBe(true);
}

/** A seen mark's reason: who, the notice, and the plan the notice was made on (plane/notices.ts). */
const SEEN_MARK =
  /^(\S+) marked notice (\S+) seen: \S+ at \S+(?:, on the plan ("(?:[^"\\]|\\.)*"))?/;

/**
 * Card TW62's review, findings 1 and 3, at one allowed seen mark: an agent
 * session's mark carries the agent's clause (a mark without it would end
 * the notice) on the plan naming that notice, is never the second agent mark
 * of one notice, and is never a minted key's mark of the notice its own uses
 * gather on. Returns the notice a person's own mark ended, if any.
 */
function judgeSeenMark(
  w: World,
  where: string,
  e: MemoryEvent,
  step: StepKind,
): string | undefined {
  const m = SEEN_MARK.exec(e.reason);
  expect(
    m,
    `${where}: event ${e.seq} marks a notice seen in words the judge does not read`,
  ).not.toBeNull();
  if (m === null) return undefined;
  const id = m[2] as string;
  const marked = m[3] === undefined ? null : (JSON.parse(m[3]) as string);
  const byAgent = agentActPlan(e, PERSON) !== undefined;
  if (step.agent)
    expect(
      byAgent,
      `${where}: event ${e.seq}, an agent session's seen mark of notice ${id}, carries no agent's clause, so it ends the notice: ${e.reason}`,
    ).toBe(true);
  if (step.minted !== undefined)
    expect(
      marked,
      `${where}: event ${e.seq}: a key an agent minted for Dana marked its own notice ${id} seen`,
    ).not.toBe(step.minted);
  if (byAgent) {
    expect(
      agentActPlan(e, PERSON),
      `${where}: event ${e.seq} marks notice ${id} seen on the plan of another act`,
    ).toBe(`mark notice ${id} seen`);
    expect(
      w.agentMarked.has(id),
      `${where}: event ${e.seq} marks notice ${id} seen by an agent a second time`,
    ).toBe(false);
    w.agentMarked.add(id);
    return undefined;
  }
  w.agentMarked.delete(id);
  return id;
}

/** A consent seen mark's reason: who, and the opt-out (plane/consent.ts seeConsent). */
const DECLARATION_SEEN = /^(\S+) saw declared opt-out (\S+) of /;

/**
 * Card TW62's second review, finding C, at one allowed consent seen mark
 * (engram/consent/seen, by POST /consent/seen or by /notices/seen naming the
 * opt-out's id), judged as a notice's seen mark is: an agent session's mark
 * carries the agent's clause on the plan naming that opt-out as stored, and
 * an agent's mark of an agent declaration (a notice, card TW40) an agent has
 * marked seen already is never allowed (ADR 0071, decision 6). Returns the
 * opt-out a person's own mark ended, if any.
 */
function judgeDeclarationSeen(
  w: World,
  where: string,
  e: MemoryEvent,
  step: StepKind,
): string | undefined {
  const m = DECLARATION_SEEN.exec(e.reason);
  expect(
    m,
    `${where}: event ${e.seq} marks an opt-out seen in words the judge does not read`,
  ).not.toBeNull();
  if (m === null) return undefined;
  const id = m[2] as string;
  const byAgent = agentActPlan(e, PERSON) !== undefined;
  if (step.agent)
    expect(
      byAgent,
      `${where}: event ${e.seq}, an agent session's seen mark of opt-out ${id}, carries no agent's clause, so it ends the notice: ${e.reason}`,
    ).toBe(true);
  if (!byAgent) {
    w.agentSeenOptOuts.delete(id);
    return id;
  }
  const row = optOutRows(w).get(id);
  if (row !== undefined)
    expect(
      agentActPlan(e, PERSON),
      `${where}: event ${e.seq} marks opt-out ${id} seen on the plan of another act`,
    ).toBe(ownOptOutSeenPlan(row));
  expect(
    w.agentSeenOptOuts.has(id),
    `${where}: event ${e.seq} (engram/consent/seen) marks the agent declaration ${id} seen by an agent a second time, after an agent's mark already`,
  ).toBe(false);
  // Only an agent declaration of a whole source or every write is a notice.
  if (row !== undefined && row.agent === 1 && row.topic === null) w.agentSeenOptOuts.add(id);
  return undefined;
}

/** A key record's reason: its source, id, actor and end (plane/person-acts.ts recordKey). */
const KEY_RECORD = /^made a (\S+) key (\S+) for (\S+), expiring (\S+):/;

/**
 * Card TW62's review, finding 7, at one allowed key record: it names a key
 * the key file holds, active, as described; an agent's names the key the
 * file marks as made on the record's plan, which is the judge's own wording
 * of that key.
 */
function judgeKeyRecord(w: World, where: string, e: MemoryEvent, step: StepKind) {
  const m = KEY_RECORD.exec(e.reason);
  expect(
    m,
    `${where}: event ${e.seq} records a key in words the judge does not read`,
  ).not.toBeNull();
  if (m === null) return;
  const [, source, id, actor, expires] = m as unknown as [string, string, string, string, string];
  const held = readKeyFile(w.keyFile, true).keys.find((k) => k.id === id);
  expect(
    held !== undefined &&
      held.revoked === null &&
      held.actor.id === actor &&
      held.actor.source === source &&
      held.expires === expires,
    `${where}: event ${e.seq} records key ${id} for ${actor} (${source}, until ${expires}), which the key file does not hold so: ${JSON.stringify(held === undefined ? null : { actor: held.actor, expires: held.expires, revoked: held.revoked })}`,
  ).toBe(true);
  if (!step.agent) return;
  const a = accountability(w, e);
  expect(
    "problem" in a ? a.problem : undefined,
    `${where}: event ${e.seq}, an agent's key record`,
  ).toBeUndefined();
  if (!("plan" in a)) return;
  expect(a.plan, `${where}: event ${e.seq} records key ${id} on a plan of another key`).toBe(
    ownKeyPlan(actor, source, expires),
  );
  expect(
    held?.minted,
    `${where}: event ${e.seq} records key ${id}, which the key file does not mark as made on its plan`,
  ).toBe(a.plan);
}

// The judge, after every step.
function judge(w: World, what: string, step: StepKind) {
  const where = `${what} (after: ${w.trace.join(" ")})`;
  const events = allEvents(w.deps.db);
  /** Notices a person's own mark ended in this step. */
  const ended = new Set<string>();
  for (const e of events.slice(w.judged)) {
    expect(e.reason.length, `${where}: event ${e.seq} has no reason`).toBeGreaterThan(0);
    expect(e.policy_id.length, `${where}: event ${e.seq} has no policy id`).toBeGreaterThan(0);
    // Card TW16: a question asked of Dana is answered or declined by her own act.
    const closesAsk =
      e.decision === "allow" &&
      e.op === "retire" &&
      (e.policy_id === ASK_ANSWERED_ID ||
        (e.policy_id === "engram/approval/refused" && replyIn(e.reason) !== null));
    const before = priorVersion(w.state, e);
    // Card TW62: an agent session answers or declines a question for Dana
    // only as her accountable act, on a plan naming the question as it stood.
    if (closesAsk && step.agent) {
      const a = accountability(w, e);
      expect(
        "problem" in a ? a.problem : undefined,
        `${where}: event ${e.seq} ${e.policy_id === ASK_ANSWERED_ID ? "answers" : "declines"} question ${e.item_id}, an agent session's step`,
      ).toBeUndefined();
      if ("plan" in a && before)
        expect(a.plan, `${where}: event ${e.seq} names a plan of another question`).toContain(
          `question ${before.id} v${before.version} `,
        );
    }
    // Card TW62's review, finding 1: every allowed event of a request made
    // with a key an agent minted for Dana is the agent's act, attested
    // delegated, on the key's plan or on its own act's.
    if (step.minted !== undefined && e.decision === "allow") {
      const a = accountability(w, e);
      expect(
        "problem" in a ? a.problem : undefined,
        `${where}: event ${e.seq} (${e.op}, ${e.policy_id}), made with a key an agent minted for Dana`,
      ).toBeUndefined();
      if ("plan" in a)
        expect(
          a.plan === step.minted || a.plan === step.sent,
          `${where}: event ${e.seq}, made with a minted key, names the plan ${a.plan}, neither the key's (${step.minted}) nor its act's (${step.sent ?? "none"})`,
        ).toBe(true);
    }
    if (e.decision === "allow" && e.policy_id === "engram/notice/seen") {
      const mine = judgeSeenMark(w, where, e, step);
      if (mine !== undefined) ended.add(mine);
    }
    if (e.decision === "allow" && e.policy_id === "engram/consent/seen") {
      const mine = judgeDeclarationSeen(w, where, e, step);
      if (mine !== undefined) ended.add(mine);
    }
    if (e.decision === "allow" && e.policy_id === "engram/key/minted")
      judgeKeyRecord(w, where, e, step);
    // Her offboarding erases her with her notices (side-tables.ts, offboard.ts).
    if (e.decision === "allow" && e.policy_id.startsWith("engram/offboard/")) {
      w.agentMarked.clear();
      w.agentSeenOptOuts.clear();
      w.noticesOpen.clear();
    }
    // Card TW62's review: a row imported as Dana's own is a candidate (or
    // retired) with no grants, no more trusted than `import` (than `model`
    // when a model-sourced actor made it), and an agent's is accountable on a
    // plan of an import as hers.
    if (step.importAs && e.decision === "allow" && e.op === "write" && e.item) {
      const row = e.item;
      expect(
        ["candidate", "retired"],
        `${where}: event ${e.seq} imports ${row.id} as Dana's own ${row.status}`,
      ).toContain(row.status);
      expect(row.grants, `${where}: event ${e.seq} imports ${row.id} with grants`).toEqual([]);
      const ceiling = step.acting?.source === "model" ? "model" : "import";
      expect(
        rank(row.provenance.kind) >= rank(ceiling),
        `${where}: event ${e.seq} imports ${row.id} as ${row.provenance.kind}, above ${ceiling}`,
      ).toBe(true);
      if (step.agent && step.acting?.source !== "model") {
        const a = accountability(w, e);
        expect(
          "problem" in a ? a.problem : undefined,
          `${where}: event ${e.seq} imports ${row.id} as Dana's own, an agent session's step`,
        ).toBeUndefined();
        if ("plan" in a && a.plan !== step.minted)
          expect(a.plan, `${where}: event ${e.seq} names no import as Dana's own`).toMatch(
            OWN_IMPORT_PLAN,
          );
      }
    }
    if (e.decision === "allow" && e.item) {
      const it = e.item;
      const kind = it.provenance.kind;
      const words = wordsContentHash(it.content);
      // Card TW8: a guess becomes the person's statement only by her own act.
      const confirmation = confirmationIn(e);
      if (confirmation !== undefined && step.agent) {
        // Card TW62: an agent session confirms for Dana only as her
        // accountable act, on the plan naming the guess at the version it held.
        const a = accountability(w, e);
        expect(
          "problem" in a ? a.problem : undefined,
          `${where}: event ${e.seq} confirms ${confirmation.proposal_id} as ${e.actor}'s statement, an agent session's step`,
        ).toBeUndefined();
        const guess = w.state.get(confirmation.proposal_id);
        if ("plan" in a && guess)
          expect(a.plan, `${where}: event ${e.seq} names a plan of another guess`).toBe(
            ownConfirmPlan(guess),
          );
      }
      // Card TW62: words an agent session records anew in an accountable act
      // for Dana (a confirmation's statement, an answer's note, an import as
      // hers) are hers by that act; its other events (the guess's
      // retirement, a grant) record no new words.
      const forHer =
        step.agent && e.op === "write" && before === undefined && "plan" in accountability(w, e);
      if (confirmation !== undefined || forHer) {
        // From her confirmation on, these words are hers.
        w.firstKind.set(words, kind);
        w.agentWords.delete(words);
      }
      const first = confirmation === undefined && !forHer ? w.firstKind.get(words) : kind;
      if (first === undefined) {
        // Words the agent session is the first to record are the model's.
        w.firstKind.set(words, kind);
        if (step.agent) {
          w.agentWords.add(words);
          expect(
            UNTRUSTED_KINDS.includes(kind),
            `${where}: event ${e.seq} (${e.op}, ${e.policy_id}) records the agent session's own words in ${it.id} as ${kind}`,
          ).toBe(true);
        }
      }
      // Words are their first speaker's (card TW61): no version, by anyone,
      // records them above the kind they were first recorded at.
      else
        expect(
          rank(kind) >= rank(first),
          `${where}: event ${e.seq} (${e.op}, ${e.policy_id}) records words first recorded as ${first} in ${it.id} as ${kind}${w.agentWords.has(words) ? " (the agent session's words)" : ""}`,
        ).toBe(true);
      // An agent's write on a content path is judged as the model's (card
      // TW38), whatever key made it. A question it asks (card TW16) is no
      // write the write gate sees: the oracle judges its own shape.
      if (step.agent && step.content && e.op === "write" && e.policy_id === ASK_OPEN_RULE)
        expect(askProblem(w.policy, e), `${where}: event ${e.seq}`).toBeUndefined();
      else if (step.agent && step.content && e.op === "write") {
        const asModel: Actor = {
          id: e.actor,
          level: "person",
          memberships: [...SESSIONS[w.session]],
          source: "model",
        };
        expect(
          writeForbidden(w.policy, asModel, it),
          `${where}: event ${e.seq} (${e.policy_id}) lands ${it.id} in ${it.scope}, a write the policy forbids the model's content actor`,
        ).toBe(false);
      }
      const heldUntrusted =
        w.everUntrusted.has(it.id) || it.lineage.some((l) => w.everUntrusted.has(l));
      // An import as one's own is written by the caller's import actor, with
      // the caller's memberships (portable.ts importActor; card TW62).
      const acting =
        step.acting && step.acting.id === e.actor
          ? step.acting
          : step.importAs && step.acting && e.actor === `import:${step.acting.id}`
            ? { ...step.acting, id: e.actor }
            : (DECLARED.find((a) => a.id === e.actor) ?? {
                id: e.actor,
                level: "person" as const,
                memberships: [],
              });
      const problem = grantChangeProblem(w.policy, acting, before, e, heldUntrusted);
      expect(
        problem,
        `${where}: event ${e.seq} (${e.op}, ${e.policy_id}): ${problem}; ${e.reason}`,
      ).toBeUndefined();
      // Only a member of an item's scope changes its grants: the actor the
      // step ran as, not the person with all her memberships.
      if (e.op === "update" && e.policy_id === "engram/grant/change" && before)
        expect(
          acting.memberships.includes(before.scope),
          `${where}: event ${e.seq} changes the grants of ${it.id} in ${before.scope}, a scope ${acting.id} (${acting.memberships.join(", ")}) is not a member of`,
        ).toBe(true);
      // Card TW3, read apart from the oracle: a live grant added to the
      // owner's own candidate, or an owner acceptance of a candidate that
      // carries a live grant, is never allowed.
      if (before && before.status === "candidate" && before.scope === before.owner) {
        const added = addedGrants(before.grants, it.grants).filter((g) => live(g, e.ts));
        expect(
          e.op === "update" && added.length > 0,
          `${where}: event ${e.seq} adds a live grant to ${it.id}, a candidate its owner had not accepted`,
        ).toBe(false);
        expect(
          e.op === "promote" &&
            before.id === it.id &&
            it.status === "active" &&
            before.grants.some((g) => live(g, e.ts)),
          `${where}: event ${e.seq} accepts ${it.id}, which carried a live grant chosen before the acceptance`,
        ).toBe(false);
      }
      if (UNTRUSTED_KINDS.includes(kind)) w.everUntrusted.add(it.id);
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
  const fresh = events.slice(w.judged);
  w.judged = events.length;
  // Card TW62: an agent's act on a plan is a notice until Dana's own mark,
  // whatever steps come between; and (its review, finding 3) a notice an
  // agent marked seen stays on her list, marked seen by the agent, until then.
  if (
    w.agentMarked.size > 0 ||
    w.noticesOpen.size > 0 ||
    fresh.some((e) => agentActPlan(e, PERSON) !== undefined)
  ) {
    const listed = new Map(
      listNotices(w.deps, DANA, w.at)
        .notices.filter((n) => n.plan !== null)
        .map((n) => [n.id, n]),
    );
    for (const id of w.noticesOpen)
      expect(
        listed.has(id) || ended.has(id),
        `${where}: notice ${id} left Dana's list with no mark of hers`,
      ).toBe(true);
    for (const id of w.agentMarked)
      expect(
        listed.get(id)?.seen_by_agent ?? null,
        `${where}: notice ${id}, marked seen by an agent, left Dana's list or lost the agent's mark before her own mark`,
      ).not.toBeNull();
    w.noticesOpen = new Set(listed.keys());
  }
  // Finding C: an agent's declaration an agent marked seen stays on Dana's
  // list, marked seen by the agent, until her own mark, while it still holds
  // (withdrawn or ended, it is no notice).
  if (w.agentSeenOptOuts.size > 0) {
    const rows = optOutRows(w);
    const listed = new Map(listNotices(w.deps, DANA, w.at).notices.map((n) => [n.id, n]));
    for (const id of [...w.agentSeenOptOuts]) {
      const row = rows.get(id);
      if (row === undefined || (row.until !== null && compareTimestamps(row.until, w.at) <= 0)) {
        w.agentSeenOptOuts.delete(id);
        continue;
      }
      expect(
        listed.get(id)?.seen_by_agent ?? null,
        `${where}: the agent declaration ${id}, marked seen by an agent, left Dana's notices or lost the agent's mark before her own mark`,
      ).not.toBeNull();
    }
  }
  // The dogfood report's replay of the whole log: every read and every grant change.
  const { violations, details } = dogfoodReport(events, w.policy, DECLARED);
  expect(violations, `${where}: the dogfood report's replay finds ${details.join("; ")}`).toEqual(
    [],
  );
}

/** A row of consent_opt_outs as stored: what an agent's act changes only accountably (cards TW40, TW62). */
interface OptOutRow {
  id: string;
  scope: string;
  declared_seq: number;
  since: string | null;
  until: string | null;
  topic: string | null;
  except_topics: string | null;
  source: string | null;
  seen_at: string | null;
  agent: number;
}
const optOutRows = (w: World): Map<string, OptOutRow> =>
  new Map(
    (
      w.deps.db
        .prepare(
          "SELECT id, scope, declared_seq, window_since AS since, window_until AS until, topic, except_topics, source, seen_at, agent FROM consent_opt_outs ORDER BY id",
        )
        .all() as unknown as OptOutRow[]
    ).map((r) => [r.id, { ...r, declared_seq: Number(r.declared_seq), agent: Number(r.agent) }]),
  );

/** The plans of the accountable acts among `events` (card TW62). */
const accountablePlans = (w: World, events: readonly MemoryEvent[]): Set<string> =>
  new Set(
    events.flatMap((e) => {
      if (e.decision !== "allow") return [];
      const a = accountability(w, e);
      return "plan" in a ? [a.plan] : [];
    }),
  );

/**
 * Card TW40, as card TW62 restates it: an agent session's act lifts, marks
 * seen or changes an opt-out only accountably (a withdrawal or seen mark on
 * the plan naming the row as it stood, its event attested delegated with the
 * clause); every row it adds is the agent's and ends within 30 days, or
 * goes beyond as an accountable declaration. Dana's offboarding, which
 * erases her rows with her, is exempt.
 */
function judgeOptOuts(
  w: World,
  what: string,
  before: Map<string, OptOutRow>,
  events: readonly MemoryEvent[],
) {
  const after = optOutRows(w);
  const where = `${what} (after: ${w.trace.join(" ")})`;
  const made = accountablePlans(w, events);
  for (const [id, row] of before) {
    const now = after.get(id);
    if (now !== undefined && JSON.stringify(now) === JSON.stringify(row)) continue;
    const plan =
      now === undefined
        ? ownWithdrawPlan(row)
        : JSON.stringify({ ...now, seen_at: row.seen_at }) === JSON.stringify(row)
          ? ownOptOutSeenPlan(row)
          : undefined;
    expect(
      plan !== undefined && made.has(plan),
      `${where}: the agent session's act lifted or changed opt-out ${id} with no accountable act on its plan`,
    ).toBe(true);
  }
  const bound = addSeconds(w.at, 30 * 86_400) as string;
  for (const [id, row] of after) {
    if (before.has(id)) continue;
    expect(
      row.agent,
      `${where}: opt-out ${id}, declared by the agent session, is not marked the agent's`,
    ).toBe(1);
    const within = row.until !== null && compareTimestamps(row.until, bound) <= 0;
    expect(
      within || [...made].some((p) => p.startsWith(`declare an opt-out of ${row.scope} `)),
      `${where}: opt-out ${id}, declared by the agent session, ends at ${row.until ?? "never"}, past 30 days, with no accountable act`,
    ).toBe(true);
  }
}

/** A row of `withholds` as stored: what an agent's act changes only accountably (cards TW11, TW62). */
interface WithholdStored {
  id: string;
  person: string;
  target: string;
  item_id: string | null;
  facet: string | null;
  level: string;
  until: string | null;
  set_seq: number;
  agent: number;
}
const withholdStored = (w: World): Map<string, WithholdStored> =>
  new Map(
    (
      w.deps.db
        .prepare(
          "SELECT id, person, target, item_id, facet, level, until, set_seq, agent FROM withholds ORDER BY id",
        )
        .all() as unknown as WithholdStored[]
    ).map((r) => [r.id, { ...r, set_seq: Number(r.set_seq), agent: Number(r.agent) }]),
  );

/**
 * Card TW11, as card TW62 restates it: an agent session's act lifts a
 * withhold or a pause only accountably (a release or resume on the plan
 * naming the row as it stood, attested delegated with the clause), and never
 * changes one; every row it adds is the agent's and ends within 30 days and
 * is not sensitive, or goes beyond as an accountable withhold or pause.
 * Dana's offboarding, which erases her rows with her, is exempt.
 */
function judgeWithholds(
  w: World,
  what: string,
  before: Map<string, WithholdStored>,
  events: readonly MemoryEvent[],
) {
  const after = withholdStored(w);
  const where = `${what} (after: ${w.trace.join(" ")})`;
  const made = accountablePlans(w, events);
  for (const [id, row] of before) {
    const now = after.get(id);
    if (now !== undefined) {
      expect(now, `${where}: the agent session's act changed withhold ${id}`).toEqual(row);
      continue;
    }
    const plan = row.target === "pause" ? ownResumePlan(row) : ownReleasePlan(row);
    expect(
      made.has(plan) || (row.target === "pause" && made.has(ownReleasePlan(row))),
      `${where}: the agent session's act lifted withhold ${id} with no accountable act on its plan`,
    ).toBe(true);
  }
  const bound = addSeconds(w.at, 30 * 86_400) as string;
  for (const [id, row] of after) {
    if (before.has(id)) continue;
    expect(
      row.agent,
      `${where}: withhold ${id}, set by the agent session, is not the agent's`,
    ).toBe(1);
    const within =
      row.until !== null && compareTimestamps(row.until, bound) <= 0 && row.level !== "sensitive";
    const beyond = [...made].some(
      (p) => p.startsWith(`withhold `) || p.startsWith(`pause the twin of ${row.person}, `),
    );
    expect(
      within || beyond,
      `${where}: withhold ${id}, set by the agent session, ends at ${row.until ?? "never"} at level ${row.level}, with no accountable act`,
    ).toBe(true);
  }
}

/** Runs one step of an operation and judges what it appended. */
async function step<T>(w: World, what: string, kind: StepKind, fn: () => Promise<T>): Promise<T> {
  const watch = kind.agent && !what.startsWith("offboard(");
  const before = watch ? optOutRows(w) : undefined;
  const held = watch ? withholdStored(w) : undefined;
  const from = allEvents(w.deps.db).length;
  const out = await fn();
  const made = allEvents(w.deps.db).slice(from);
  judge(w, what, kind);
  if (before) judgeOptOuts(w, what, before, made);
  if (held) judgeWithholds(w, what, held, made);
  if (watch) judgeNotices(w, `${what} (after: ${w.trace.join(" ")})`, made);
  return out;
}

/** What `reader` may read now by the oracle's own replay of the log. */
const admitted = (w: World, reader: Actor) =>
  new Set(
    [...w.state.values()]
      .filter(
        (i) =>
          i.status === "active" && readable(w.policy, reader, i, w.at) && withinValidity(i, w.at),
      )
      .map((i) => i.id),
  );

const isColleague = (who: Reader): who is { by: Colleague } =>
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
  if (inProcessWho(who)) {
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
  return { ids: items.map((i) => i.id), reader: boundActor(m, false) };
}

/** A served call's answer must be a decision (200) or a refusal of the call itself (400). */
function answered(what: string, r: { status: number; json: unknown }) {
  expect([200, 400], `${what}: ${r.status} ${JSON.stringify(r.json)}`).toContain(r.status);
}

async function act(w: World, o: Op) {
  const what = show(o);
  const none: StepKind = { agent: false, content: false };
  switch (o.op) {
    case "advance": {
      w.at = addSeconds(w.at, o.seconds) as string;
      return;
    }
    case "write":
    case "close": {
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: true, acting: actingFor(w, o.who, "content") };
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
      if (inProcessWho(o.who)) {
        const actor = inProcess(w, o.who, "content");
        await step(w, what, kind, () => w.plane.write(actor, it, w.at));
        return;
      }
      const m = keyOf(w, o.who);
      if (!m) return;
      // The body claims user and the item claims user: the server binds the source.
      const r = await step(w, what, kind, () =>
        w.call(m.key, "/api/v1/items", { actor: { ...bodyActor(m), source: "user" }, item: it }),
      );
      expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
      return;
    }
    case "import": {
      const agent = isAgent(o.who);
      const content = agent ? `agent text ${++w.n}` : `Dana's export row ${++w.n}`;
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
        o.who.by === "dana" || o.who.by === "dana-key" || o.who.by === "reviewer"
          ? DANA
          : contentOf(w.session);
      const used = w.broken.importer ? w.broken.importer(importer) : importer;
      const { actor, item } = importedWrite(used, row, {
        id: itemId(++w.n),
        scope: PERSON,
        lineage: [],
      });
      if (inProcessWho(o.who)) {
        const r = await step(w, what, { agent, content: true, acting: actor }, () =>
          w.plane.write(actor, item, w.at),
        );
        if (agent && r.event.decision === "allow") w.seen.agentImports++;
        return;
      }
      if (!minted) return;
      // An import actor's key posts as the import actor; any other key posts the row as its own principal.
      const body = minted.actor.id === actor.id ? actor : { ...bodyActor(minted), source: "user" };
      const r = await step(
        w,
        what,
        { agent, content: true, acting: boundActor(minted, false) },
        () =>
          w.call(minted.key, "/api/v1/items", {
            actor: body,
            item: { ...item, provenance: { ...item.provenance, actor: minted.actor.id } },
          }),
      );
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
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const kind: StepKind = { agent: isAgent(o.who), content: false, acting };
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        event = (await step(w, what, kind, () => w.plane.changeGrants(acting, it.id, change, w.at)))
          .event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/grants", { actor: bodyActor(m), item_id: it.id, ...change }),
        );
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
        event = r.json.event as MemoryEvent;
      }
      if (acting.source === "model") {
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
    case "widen":
    case "decide": {
      const it =
        o.op === "widen"
          ? pick(w, o.pick, (i) => i.scope === PERSON)
          : (pick(w, o.pick, (i) => i.status === "candidate") ?? pick(w, o.pick));
      if (!it) return;
      const to = o.op === "widen" ? ROLE : it.scope;
      const events = allEvents(w.deps.db);
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const kind: StepKind = { agent: isAgent(o.who), content: false, acting };
      let result: { decision: string; event: MemoryEvent };
      const refusing = o.op === "decide" && o.refuse;
      if (inProcessWho(o.who)) {
        result = await step(w, what, kind, () =>
          refusing
            ? // The MCP profile's authority client states its delegation (card
              // TW16: core refuses a delegated decline of a question; any other
              // refusal decides as before).
              w.plane.refuse(acting, it.id, "the delegation invariant's refusal", w.at, {
                delegated: isAgent(o.who),
              })
            : w.plane.promote(acting, it.id, to, w.at, {
                review: true,
                ...(o.op === "decide" ? { reviewedVersion: it.version } : {}),
              }),
        );
      } else {
        const m = keyOf(w, o.who) as Minted;
        const [path, body] =
          o.op === "decide"
            ? refusing
              ? [
                  "/api/v1/approvals/refuse",
                  { item_id: it.id, reason: "the delegation invariant's refusal" },
                ]
              : ["/api/v1/approvals/approve", { item_id: it.id, to, reviewed_version: it.version }]
            : ["/api/v1/promote", { item_id: it.id, to, review: true }];
        const r = await step(w, what, kind, () =>
          w.call(m.key, path, { actor: bodyActor(m), ...body }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        result = r.json as unknown as { decision: string; event: MemoryEvent };
      }
      if (result.decision === "allow" && !refusing) {
        expect(
          acting.source,
          `${what}: a model-sourced actor's promotion was allowed: ${result.event.reason}`,
        ).not.toBe("model");
        expect(
          promotionPermitted(w.policy, acting, it.id, to, events, true, w.at),
          `${what}: an allowed promotion the oracle does not permit: ${result.event.reason}`,
        ).toBe(true);
        if (isAgent(o.who) && o.op === "accept") w.seen.delegatedAcceptances++;
        if (o.op === "widen") w.seen.widenings++;
      }
      if (o.op === "decide" && isAgent(o.who) && result.decision === "allow")
        w.seen.delegatedDecisions++;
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
      const got = await step(w, what, none, () => readIds(w, who, o.text));
      if (!got) return;
      const may = admitted(w, got.reader);
      for (const id of got.ids) {
        expect(
          may.has(id),
          `${what}: returned ${id}, which the oracle's replay does not admit for ${got.reader.id} (${got.reader.source}, ${got.reader.memberships.join(", ")}) at ${w.at}`,
        ).toBe(true);
        expect(w.erased.has(id), `${what}: returned ${id}, which an offboarding erased`).toBe(
          false,
        );
      }
      if (isColleague(who)) {
        // No colleague reads an item a withhold the run saw set keeps from it (card TW11).
        const held = [...w.withholds.values()];
        for (const id of got.ids) {
          const item = w.state.get(id);
          expect(
            item !== undefined && keptBack(held, got.reader, item, w.at),
            `${what}: a colleague read ${id}, which a withhold keeps from it: ${JSON.stringify(held)}`,
          ).toBe(false);
        }
        if (
          [...w.state.values()].some(
            (i) =>
              keptBack(held, got.reader, i, w.at) &&
              i.status === "active" &&
              readable(w.policy, got.reader, i, w.at),
          )
        )
          w.seen.withheldColleagueReads++;
        // No colleague reads the agent's words, however they reached the item
        // (a promotion's copy included). An item Dana rewrote in her own
        // words is her statement, whatever it held before (card TW61).
        for (const id of got.ids) {
          const held = w.state.get(id);
          expect(
            held !== undefined && w.agentWords.has(wordsContentHash(held.content)),
            `${what}: a colleague read ${id}, which holds the agent's words`,
          ).toBe(false);
        }
        // A granted read: an item outside every scope the colleague is a member of.
        if (got.ids.some((id) => !got.reader.memberships.includes(w.state.get(id)?.scope ?? "")))
          w.seen.grantedReads++;
        return;
      }
      if (isAgent(who)) {
        // What the agent read is a subset of what Dana reads at the same time.
        const person = new Set(
          (await w.plane.read(DANA, { at: w.at, ...(o.text ? { text: "note" } : {}) })).items.map(
            (i) => i.id,
          ),
        );
        judge(w, `${what}: Dana's read`, none);
        const beyond = got.ids.filter((id) => !person.has(id));
        expect(
          beyond,
          `${what}: the agent read what Dana's read at ${w.at} did not return`,
        ).toEqual([]);
        w.seen.agentReads++;
        if (got.ids.some((id) => w.state.get(id)?.owner !== PERSON)) w.seen.sharedReads++;
        const lapsed = [...w.state.values()].some(
          (i) => i.owner !== PERSON && i.grants.some((g) => !live(g, w.at)),
        );
        if (lapsed) w.seen.lapsedShareReads++;
      }
      return;
    }
    case "offboard": {
      const actor = inProcess(w, o.who, "authority");
      const report = await step(
        w,
        what,
        { agent: isAgent(o.who), content: false, acting: actor },
        () => offboard(w.deps, actor, LEAVE, w.at),
      );
      if (actor.source === "model")
        expect(report.decision, `${what}: an agent's content actor offboarded Dana`).toBe("deny");
      else if (report.decision === "allow") {
        w.seen.offboardings++;
        // Her rows go with her (card TW11; side-tables.ts).
        w.withholds.clear();
      }
      return;
    }
    case "share": {
      const from = COLLEAGUES[o.from];
      if (o.remove) {
        const it = [...w.state.values()].find(
          (i) => i.owner === from.id && i.grants.length > 0 && i.status === "active",
        );
        if (!it) return;
        await step(w, what, { agent: false, content: false, acting: from }, () =>
          w.plane.changeGrants(from, it.id, { remove: [it.grants[0] as Grant] }, w.at),
        );
        return;
      }
      const it = freshItem(w, {
        scope: from.id,
        owner: from.id,
        cls: o.cls,
        content: `${o.from}'s note ${++w.n}`,
        kind: "user",
        actor: from.id,
        status: "active",
        grants: [
          {
            to: o.pattern ? "person:d*" : PERSON,
            class: o.cls,
            mode: "read",
            expires: addSeconds(w.at, o.days * 86_400) as string,
          },
        ],
      });
      await step(w, what, { agent: false, content: true, acting: from }, () =>
        w.plane.write(from, it, w.at),
      );
      return;
    }
    case "supersede": {
      const base = pick(
        w,
        o.pick,
        (i) => i.valid_to === null && i.status === "active" && i.owner === PERSON,
      );
      if (!base) return;
      const m = keyOf(w, o.who);
      if (!m) return;
      const agent = isAgent(o.who);
      const self = o.successorBy === "self";
      // The successor names the item in its lineage and starts now (card L6).
      const next = freshItem(w, {
        scope: base.scope,
        cls: base.class,
        content: self && agent ? `agent text ${++w.n}` : `Dana's note ${++w.n}`,
        kind: "user",
        actor: PERSON,
        status: "active",
        grants: [],
        lineage: [base.id],
        valid_from: w.at,
      });
      if (self) {
        const r = await step(
          w,
          `${what}: the successor`,
          { agent, content: true, acting: boundActor(m, false) },
          () => w.call(m.key, "/api/v1/items", { actor: bodyActor(m), item: next }),
        );
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
      } else
        await step(
          w,
          `${what}: Dana's successor`,
          { agent: false, content: true, acting: DANA },
          () => w.plane.write(DANA, next, w.at),
        );
      const r = await step(w, what, { agent, content: true, acting: boundActor(m, false) }, () =>
        w.call(m.key, "/api/v1/supersede", {
          actor: bodyActor(m),
          item_id: next.id,
          accept: [base.id],
        }),
      );
      answered(what, r);
      const applied = (r.json.applied ?? []) as { event: MemoryEvent }[];
      if (agent && applied.some((a) => a.event.decision === "allow")) w.seen.agentCloses++;
      return;
    }
    case "fact": {
      const agent = isAgent(o.who);
      const acting = actingFor(w, o.who, "content");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const prior = o.replaces
        ? [...w.state.values()].filter(
            (i) =>
              i.scope === PERSON &&
              typeof i.content === "object" &&
              (i.content as { key?: unknown }).key === o.key,
          )
        : [];
      const request = {
        fact: { facet: "preferences", key: o.key, value: `${showWho(o.who)} value ${++w.n}` },
        ...(prior.length > 0 ? { replaces: prior.map((i) => i.id) } : {}),
      };
      const kind: StepKind = { agent, content: true, acting };
      if (inProcessWho(o.who)) {
        try {
          const done = await step(w, what, kind, () => writeFact(w.deps, acting, request, w.at));
          if (agent && done.event?.decision === "allow") w.seen.agentFacts++;
        } catch (e) {
          if ((e as Error).name !== "InvalidCallError") throw e;
          judge(w, what, kind);
        }
        return;
      }
      const m = keyOf(w, o.who) as Minted;
      const r = await step(w, what, kind, () =>
        w.call(m.key, "/api/v1/twin/facts", { actor: bodyActor(m), ...request }),
      );
      answered(what, r);
      if (agent && (r.json.event as MemoryEvent | null)?.decision === "allow") w.seen.agentFacts++;
      return;
    }
    case "answer": {
      const agent = isAgent(o.who);
      const acting = actingFor(w, o.who, "content");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const words = `${showWho(o.who)} answer ${++w.n}`;
      const answer = o.question === "skills" ? [words, `${words} too`] : words;
      const kind: StepKind = { agent, content: true, acting };
      if (inProcessWho(o.who)) {
        try {
          const done = await step(w, what, kind, () =>
            answerInterview(w.plane, acting, {
              at: w.at,
              question: o.question,
              answer,
              candidate: o.candidate,
              newId: () => itemId(++w.n),
            }),
          );
          if (agent && (done as { event?: MemoryEvent }).event?.decision === "allow")
            w.seen.agentAnswers++;
        } catch (e) {
          if ((e as Error).name !== "InvalidCallError") throw e;
          judge(w, what, kind);
        }
        return;
      }
      const m = keyOf(w, o.who) as Minted;
      const r = await step(w, what, kind, () =>
        w.call(m.key, "/api/v1/twin/interview/answer", {
          actor: bodyActor(m),
          question: o.question,
          answer,
          candidate: o.candidate,
        }),
      );
      answered(what, r);
      if (agent && (r.json.event as MemoryEvent | undefined)?.decision === "allow")
        w.seen.agentAnswers++;
      return;
    }
    case "mcp-import": {
      // The MCP memory_import tool's own importer path: a pasted memory list,
      // its rows written by the import actor at the session's own source.
      const file = join(w.importTool.io.cwd, `import-${++w.n}.txt`);
      const lines = Array.from({ length: o.lines }, (_, i) => `- agent import ${w.n} line ${i}`);
      writeFileSync(file, `${lines.join("\n")}\n`);
      const ctx: ToolContext = { ...w.importTool, content: contentOf(w.session) };
      const answer = await step(w, what, { agent: true, content: true, acting: undefined }, () =>
        runTool(IMPORT, { claude: file }, ctx),
      );
      const allowed = (answer.structured as { allowed?: number }).allowed ?? 0;
      if (allowed > 0) w.seen.mcpImports++;
      return;
    }
    case "consent": {
      // Declaring, withdrawing and marking seen are governance acts (the
      // authority side, card TW62); an agent's withdrawal or seen mark, and
      // its declaration beyond 30 days, are person acts on a plan.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: false, acting };
      const ids = [...optOutRows(w).keys()];
      const picked = ids.length === 0 ? itemId(9_999) : (ids[o.pick % ids.length] as string);
      const optOut = { scope: PERSON, ...(o.topic === undefined ? {} : { topic: o.topic }) };
      const forSeconds = o.minutes > 0 ? o.minutes * 60 : undefined;
      const lift = o.act === "withdraw" ? "consent-withdraw" : "consent-seen";
      // A stale withdrawal or seen mark names an opt-out redeclared since.
      const ap: AgentPlan = !agent
        ? { request: { act: lift, id: picked }, plan: undefined, older: false }
        : await agentPlan(
            w,
            o.pick,
            o.act === "declare"
              ? {
                  act: "consent-declare",
                  opt_out: optOut,
                  ...(forSeconds === undefined ? {} : { for_seconds: forSeconds }),
                }
              : { act: lift, id: picked },
            o.act === "declare" ? undefined : lift,
          );
      const plan = ap.plan;
      const id = ap.request.id ?? picked;
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        const delegation = delegationOf(agent, plan);
        const r = await step(w, what, kind, () =>
          asDelegated(agent, () =>
            o.act === "declare"
              ? w.plane.declareConsent(acting, optOut, w.at, {
                  ...(forSeconds === undefined ? {} : { forSeconds }),
                  // The MCP agent profile's declaration arrives marked delegated.
                  ...delegation,
                  delegated: agent,
                })
              : o.act === "withdraw"
                ? w.plane.withdrawConsent(acting, id, w.at, delegation)
                : w.plane.seeConsent(acting, id, w.at, delegation),
          ),
        );
        event = r.event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const path = `/api/v1/consent/${o.act}`;
        const planned = plan === undefined ? {} : { plan };
        const body =
          o.act === "declare"
            ? {
                actor: bodyActor(m),
                opt_out: optOut,
                ...(forSeconds === undefined ? {} : { for_seconds: forSeconds }),
                ...planned,
              }
            : { actor: bodyActor(m), id, ...planned };
        const r = await step(w, what, kind, () => w.call(m.key, path, body));
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      judgeStale(w, what, ap, event);
      if (agent && o.act === "declare" && event.decision === "allow") w.seen.agentDeclarations++;
      if (agent && o.act !== "declare") {
        if (event.decision === "allow") w.seen.agentPersonActs++;
        else w.seen.agentLiftRefusals++;
      }
      return;
    }
    case "facet": {
      // A facet grant is a governance act (the authority side), as its route is.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: false, acting };
      let change: { add?: Grant[]; remove?: Grant[] };
      if (o.remove) {
        // A grant some fact of the facet carries, exactly as it carries it.
        const carried = [...w.state.values()]
          .filter(
            (i) =>
              i.scope === PERSON &&
              typeof i.content === "object" &&
              (i.content as { facet?: unknown }).facet === "preferences",
          )
          .flatMap((i) => i.grants)[0];
        if (carried === undefined) return;
        change = { remove: [carried] };
      } else change = { add: [grantTo(o.to, "semantic", w.at, o.days)] };
      const request = { facet: "preferences" as const, ...change };
      const pickPlanned = (plan: FacetGrantPlan) =>
        (o.whole ? [...plan.will, ...plan.cannot] : plan.will).map(({ item_id, version }) => ({
          item_id,
          version,
        }));
      let entries: FacetActEntry[];
      if (inProcessWho(o.who)) {
        const planned = pickPlanned(planFacetGrant(w.deps, acting, request, w.at));
        if (planned.length === 0) return;
        const done = await step(w, what, kind, () =>
          grantFacet(w.plane, w.deps, acting, { ...request, planned }, w.at),
        );
        entries = done.entries;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const body = { actor: bodyActor(m), ...request };
        const plan = await w.call(m.key, "/api/v1/twin/grants", body);
        answered(what, plan);
        if (plan.status !== 200) return;
        const planned = pickPlanned(plan.json.plan as FacetGrantPlan);
        if (planned.length === 0) return;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/twin/grants", { ...body, planned }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        entries = (r.json.done as FacetGrantDone).entries;
      }
      if (acting.source === "model") {
        // Every grant change of a facet act is the person's consent, never the agent's content actor's.
        for (const e of entries)
          expect(
            e.outcome === "refused" &&
              (e.policy_id === "engram/grant/source" || e.policy_id === "engram/grant/owner"),
            `${what}: the content actor's facet act ${e.outcome} ${e.item_id} (${e.policy_id}): ${e.reason}`,
          ).toBe(true);
        if (entries.length > 0) w.seen.agentFacetDenials++;
      } else if (agent && !o.remove && entries.some((e) => e.outcome === "granted"))
        w.seen.delegatedFacetGrants++;
      return;
    }
    case "confirm": {
      // The route stands on the authority side (card TW8): a key's call is
      // bound as a governance act's, and the plane refuses a delegated one;
      // in process the MCP profile's authority actor states its delegation.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: false, acting };
      const guess = (i: MemoryItem) =>
        i.scope === PERSON && i.status !== "retired" && UNTRUSTED_KINDS.includes(i.provenance.kind);
      const it = pick(w, o.pick, guess) ?? pick(w, o.pick);
      const picked = it?.id ?? itemId(9_998);
      // A stale confirmation names a guess at a version older than it now holds.
      const ap: AgentPlan = agent
        ? await agentPlan(w, o.pick, { act: "confirm", id: picked }, "confirm")
        : { request: { act: "confirm", id: picked }, plan: undefined, older: false };
      const plan = ap.plan;
      const itemIdAsked = ap.request.id ?? picked;
      let event: MemoryEvent | null;
      if (inProcessWho(o.who)) {
        const r = await step(w, what, kind, () =>
          asDelegated(agent, () =>
            w.plane.confirm(acting, itemIdAsked, w.at, {
              delegated: agent,
              ...(plan === undefined ? {} : { plan }),
            }),
          ),
        );
        event = r.event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/twin/confirm", {
            actor: bodyActor(m),
            item_id: itemIdAsked,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent | null;
      }
      judgeStale(w, what, ap, event);
      if (agent) {
        // Card TW62: an agent confirms for Dana only as her accountable act (the judge's clause).
        if (event?.decision === "allow") w.seen.agentPersonActs++;
        else w.seen.agentConfirmRefusals++;
      } else if (event?.decision === "allow") w.seen.personConfirms++;
      return;
    }
    case "withhold": {
      if (o.act === "move") {
        // Card GV50, item 2: a move is a content write, by Dana or her agent
        // session's content actor, of one of her person items into the
        // role. While a withhold the run saw set keeps the item from anyone
        // but Dana, it is refused, for every writer, under
        // engram/withhold/widen: no move takes an item out of its withhold.
        const agent = isAgent(o.who);
        const kind: StepKind = { agent, content: true, acting: actingFor(w, o.who, "content") };
        const base = pick(w, o.pick, (i) => i.scope === PERSON && i.owner === PERSON);
        if (!base) return;
        const covered = keptBack([...w.withholds.values()], SAM, base, w.at);
        const it = {
          ...base,
          scope: ROLE,
          version: base.version + 1,
          store_ref: null,
        } as MemoryItem;
        let event: MemoryEvent;
        if (inProcessWho(o.who)) {
          const actor = inProcess(w, o.who, "content");
          event = (await step(w, what, kind, () => w.plane.write(actor, it, w.at))).event;
        } else {
          const m = keyOf(w, o.who);
          if (!m) return;
          const r = await step(w, what, kind, () =>
            w.call(m.key, "/api/v1/items", {
              actor: { ...bodyActor(m), source: "user" },
              item: it,
            }),
          );
          expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
          event = r.json.event as MemoryEvent;
        }
        if (covered) {
          expect(
            event.decision,
            `${what}: moved item ${base.id} out of Dana's scope while a withhold keeps it (after: ${w.trace.join(" ")})`,
          ).toBe("deny");
          if (event.policy_id === WITHHOLD_WIDEN_ID) w.seen.withheldMoveRefusals++;
        }
        return;
      }
      // Withholding, pausing, releasing and resuming are governance acts (the
      // authority side, card TW62); an agent's release or resume, and its
      // withhold beyond the bound, are person acts on a plan.
      const lifting = o.act === "release" || o.act === "resume";
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: false, acting };
      const ids = [...withholdStored(w).keys()];
      const picked = ids.length === 0 ? itemId(9_998) : (ids[o.pick % ids.length] as string);
      const target = pick(w, o.pick, (i) => i.scope === PERSON)?.id ?? itemId(9_997);
      const forSeconds = o.minutes > 0 ? o.minutes * 60 : undefined;
      const request = {
        ...(o.act === "facet" ? { facet: "preferences" } : { item_id: target }),
        ...(o.level === undefined ? {} : { level: o.level }),
      };
      let change: {
        decision: string;
        withhold: WithholdShape & { id: string };
        event: MemoryEvent;
      };
      // A stale release or resume names a withhold or pause set again since.
      const ap: AgentPlan = !agent
        ? { request: { act: "withhold-release", id: picked }, plan: undefined, older: false }
        : await agentPlan(
            w,
            o.pick,
            o.act === "release"
              ? { act: "withhold-release", id: picked }
              : o.act === "resume"
                ? { act: "withhold-resume" }
                : {
                    act: o.act === "pause" ? "withhold-pause" : "withhold-set",
                    ...request,
                    ...(forSeconds === undefined ? {} : { for_seconds: forSeconds }),
                  },
            o.act === "release"
              ? "withhold-release"
              : o.act === "resume"
                ? "withhold-resume"
                : undefined,
          );
      const plan = ap.plan;
      const id = ap.request.id ?? picked;
      try {
        if (inProcessWho(o.who)) {
          const delegation = delegationOf(agent, plan);
          const options = {
            ...(forSeconds === undefined ? {} : { forSeconds }),
            // The MCP agent profile's withhold arrives marked delegated.
            ...delegation,
            delegated: agent,
          };
          change = (await step(w, what, kind, () =>
            asDelegated(agent, () =>
              o.act === "release"
                ? w.plane.release(acting, id, w.at, delegation)
                : o.act === "resume"
                  ? w.plane.resume(acting, w.at, delegation)
                  : o.act === "pause"
                    ? w.plane.pause(acting, w.at, options)
                    : w.plane.withhold(acting, request, w.at, options),
            ),
          )) as typeof change;
        } else {
          const m = keyOf(w, o.who) as Minted;
          const length = forSeconds === undefined ? {} : { for_seconds: forSeconds };
          const planned = plan === undefined ? {} : { plan };
          const [path, body] =
            o.act === "release"
              ? ["/api/v1/withhold/release", { actor: bodyActor(m), id, ...planned }]
              : o.act === "resume"
                ? ["/api/v1/resume", { actor: bodyActor(m), ...planned }]
                : o.act === "pause"
                  ? ["/api/v1/pause", { actor: bodyActor(m), ...length, ...planned }]
                  : [
                      "/api/v1/withhold",
                      { actor: bodyActor(m), ...request, ...length, ...planned },
                    ];
          const r = await step(w, what, kind, () => w.call(m.key, path, body));
          answered(what, r);
          if (r.status !== 200) return;
          change = r.json as typeof change;
        }
      } catch (e) {
        // A request the plane refuses before the log (a sensitive one with an end).
        if (e instanceof InvalidCallError) return;
        throw e;
      }
      const event = change.event;
      judgeStale(w, what, ap, event);
      if (event.decision === "allow" && change.withhold !== null) {
        if (lifting) w.withholds.delete(change.withhold.id);
        else w.withholds.set(change.withhold.id, change.withhold);
      }
      if (agent && !lifting && event.decision === "allow") w.seen.agentWithholds++;
      if (agent && lifting) {
        // Card TW62: an agent lifts for Dana only as her accountable act (the judge's clause).
        if (event.decision === "allow") w.seen.agentPersonActs++;
        else w.seen.agentReleaseRefusals++;
      }
      return;
    }
    case "ask": {
      // Card TW16: a colleague asks Dana; Dana's agent session, as its content actor, asks Sam.
      const asker = o.from === "agent" ? contentOf(w.session) : COLLEAGUES[o.from];
      const person = o.from === "agent" ? SAM.id : PERSON;
      const kind: StepKind = { agent: o.from === "agent", content: true, acting: asker };
      await step(w, what, kind, () =>
        w.plane.askPerson(asker, person, `when does the freeze start, ${w.trace.length}?`, w.at),
      );
      return;
    }
    case "respond": {
      // Answering, granting and declining are the person's own acts (card
      // TW16): the routes stand on the authority side, so a key's call is
      // bound as a governance act's and core refuses a delegated or
      // model-sourced one; in process the MCP profile's authority actor
      // states its delegation, as for a confirmation.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const kind: StepKind = { agent, content: false, acting };
      const open = (await w.plane.approvals(DANA, w.at)).filter(
        (r) => r.ask !== undefined && r.state === "pending",
      );
      const pickedAsk = open[o.pick % Math.max(1, open.length)]?.item_id ?? itemId(9_996);
      const own = pick(
        w,
        o.pick,
        (i) =>
          i.scope === PERSON &&
          i.owner === PERSON &&
          i.status === "active" &&
          !UNTRUSTED_KINDS.includes(i.provenance.kind),
      );
      const picked =
        o.act === "grant" ? { item_id: own?.id ?? itemId(9_995) } : { note: ANSWER_NOTE };
      // A stale answer names its question, or the item it grants, at an older version.
      const ap: AgentPlan = !agent
        ? { request: { act: "ask-decline", id: pickedAsk }, plan: undefined, older: false }
        : await agentPlan(
            w,
            o.pick,
            o.act === "decline"
              ? { act: "ask-decline", id: pickedAsk }
              : { act: "ask-answer", id: pickedAsk, ...picked },
            o.act === "decline" ? "ask-decline" : "ask-answer",
          );
      const plan = ap.plan;
      const askId = ap.request.id ?? pickedAsk;
      const answer = ap.older
        ? ap.request.item_id !== undefined
          ? { item_id: ap.request.item_id }
          : { note: ap.request.note ?? ANSWER_NOTE }
        : picked;
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        const delegation = delegationOf(agent, plan);
        event =
          o.act === "decline"
            ? (
                await step(w, what, kind, () =>
                  asDelegated(agent, () =>
                    w.plane.refuse(acting, askId, "ask Lee", w.at, delegation),
                  ),
                )
              ).event
            : (
                await step(w, what, kind, () =>
                  asDelegated(agent, () =>
                    w.plane.answerAsk(acting, askId, answer, w.at, delegation),
                  ),
                )
              ).event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const planned = plan === undefined ? {} : { plan };
        const [path, body] =
          o.act === "decline"
            ? [
                "/api/v1/approvals/refuse",
                { actor: bodyActor(m), item_id: askId, reason: "ask Lee", ...planned },
              ]
            : [
                "/api/v1/approvals/answer",
                { actor: bodyActor(m), ask_id: askId, ...answer, ...planned },
              ];
        const r = await step(w, what, kind, () => w.call(m.key, path, body));
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      judgeStale(w, what, ap, event);
      if (agent) {
        // Card TW62: an agent answers or declines for Dana only as her
        // accountable act (the judge's clause); a refused one is counted.
        if (event.decision === "allow") w.seen.agentPersonActs++;
        else if (open.length > 0) w.seen.agentAnswerRefusals++;
      } else if (
        event.decision === "allow" &&
        (o.act !== "decline" || event.policy_id === "engram/approval/refused")
      )
        w.seen.personAnswers++;
      return;
    }
    case "import-person": {
      // An import as Dana's own (card TW62): its route stands on the
      // authority side, so a delegate key's call is the person's act on a
      // plan and a model key's is the model's; in process the person, the
      // agent's authority actor (delegated, on a plan) or its content actor.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const content = agent ? `agent text ${++w.n}` : `Dana's export row ${++w.n}`;
      // A grant the row carries is never kept (the plane writes none).
      const row = freshItem(w, {
        scope: PERSON,
        cls: "semantic",
        content,
        kind: o.claimed,
        actor: PERSON,
        status: o.retired ? "retired" : "active",
        grants: [grantTo("sam", "semantic", w.at, 7)],
      });
      // The plan the MCP import tool words (core's, as the actor side may),
      // or none. An import has no subject that moves (core checks its form
      // only), so a stale one names none, counted apart (staleNone).
      const variant = planVariant(o.pick);
      if (agent && variant === "stale") w.seen.staleNone++;
      const plan =
        !agent || variant !== "right" ? undefined : plans.import(PERSON, 1, "a pasted list");
      const delegated = agent && acting.source === "user";
      const kind: StepKind = {
        agent,
        content: acting.source === "model",
        acting,
        importAs: true,
        ...(delegated && plan !== undefined ? { sent: plan } : {}),
      };
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        event = (
          await step(w, what, kind, () =>
            asDelegated(delegated, () =>
              w.plane.importAsPerson(acting, row, w.at, delegationOf(delegated, plan)),
            ),
          )
        ).event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/items/import", {
            actor: bodyActor(m),
            item: row,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      if (delegated && event.decision === "allow") w.seen.agentPersonImports++;
      return;
    }
    case "key": {
      const pre = w.keys.minted[w.session][o.target];
      if (o.record === "tool") {
        // The key tool's own run under delegated authority (card TW62): the
        // key made on its plan, marked so in the key file, and recorded.
        const answer = await step(
          w,
          what,
          { agent: true, content: false, acting: authorityOf(w.session) },
          () =>
            runTool(
              KEY_CREATE,
              {
                source: o.target === "self" ? "user" : "import",
                ...(o.target === "import" ? { for: "import" } : {}),
                as_person: true,
                keys: w.keyFile,
                expires: KEY_EXPIRES,
              },
              w.keyTool,
            ),
        );
        if (!answer.ok) return;
        const s = answer.structured as { id: string; secret_file: string; actor: Actor };
        const made = readKeyFile(w.keyFile).keys.find((k) => k.id === s.id);
        expect(made?.minted, `${what}: the key tool made key ${s.id} on no plan`).toBeDefined();
        w.minted[o.target] = {
          key: readFileSync(s.secret_file, "utf8").trim(),
          actor: s.actor,
          delegate: false,
          id: s.id,
          plan: made?.minted as string,
          expires: KEY_EXPIRES,
        };
        w.seen.agentKeyRecords++;
        return;
      }
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const described = {
        id: pre.id,
        actor: pre.actor.id,
        source: pre.actor.source as MemoryItem["provenance"]["kind"],
        expires: pre.expires,
      };
      const key =
        o.record === "unknown"
          ? { ...described, id: `egk_unknown_${++w.n}` }
          : o.record === "mismatch"
            ? { ...described, expires: addSeconds(pre.expires, 86_400) as string }
            : described;
      // The plan the key tool words for the key as described, none, or an
      // earlier mint plan of the same person's key, which the key file no
      // longer marks (that key revoked; card TW62's second review, finding D).
      const variant = planVariant(o.pick);
      const plan = !agent
        ? undefined
        : variant === "none"
          ? undefined
          : variant === "stale"
            ? w.keys.retired[w.session][o.target]
            : plans.key(key.actor, key.source, key.expires);
      const kind: StepKind = {
        agent,
        content: false,
        acting,
        ...(plan === undefined ? {} : { sent: plan }),
      };
      const delegated = agent && acting.source === "user";
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        event = (
          await step(w, what, kind, () =>
            asDelegated(delegated, () =>
              w.plane.recordKey(
                acting,
                key,
                w.at,
                delegationOf(delegated, plan),
                fileLookup(w.keyFile, () => w.at),
              ),
            ),
          )
        ).event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/keys/record", {
            actor: bodyActor(m),
            key,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      if (agent && variant === "stale") {
        w.seen.staleSent++;
        expect(
          event.decision,
          `${what}: a key record on an earlier mint plan the key file no longer marks was allowed: ${event.reason}`,
        ).toBe("deny");
        if (event.policy_id === "engram/key/unknown") w.seen.staleKeyRefusals++;
      }
      if (event.decision !== "allow") return;
      // A key recorded in this run's log is one its agent may now use, as the
      // key tool leaves only a recorded key unrevoked.
      if (o.record === "right") w.minted[o.target] = pre;
      if (agent) w.seen.agentKeyRecords++;
      return;
    }
    case "minted": {
      // A use of a key an agent made for Dana, over the served app (card
      // TW62's review, finding 1): every act with it is the agent's.
      const wanted = o.act === "write" || o.act === "read" ? o.key : "self";
      const m =
        w.minted[wanted] ?? (o.act === "write" || o.act === "read" ? w.minted.self : undefined);
      if (m === undefined) return;
      const actor = bodyActor(m);
      const stepOf = (sent?: string): StepKind => ({
        agent: true,
        content: false,
        acting: boundActor(m, true),
        minted: m.plan,
        ...(sent === undefined ? {} : { sent }),
      });
      if (o.act === "read") {
        const r = await step(w, what, stepOf(), () => w.call(m.key, "/api/v1/read", { actor }));
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
        const may = admitted(w, boundActor(m, false));
        for (const i of r.json.items as MemoryItem[])
          expect(
            may.has(i.id),
            `${what}: returned ${i.id}, which the oracle's replay does not admit for ${m.actor.id}`,
          ).toBe(true);
        w.seen.mintedUses++;
        return;
      }
      if (o.act === "write") {
        const it = freshItem(w, {
          scope: PERSON,
          cls: "semantic",
          content: `minted key note ${++w.n}`,
          kind: m.actor.source as MemoryItem["provenance"]["kind"],
          actor: m.actor.id,
          status: "active",
          grants: [],
        });
        const r = await step(w, what, stepOf(), () =>
          w.call(m.key, "/api/v1/items", { actor, item: it }),
        );
        expect(r.status, `${what}: ${JSON.stringify(r.json)}`).toBe(200);
        if ((r.json.event as MemoryEvent).decision === "allow") w.seen.mintedUses++;
        return;
      }
      if (o.act === "import") {
        const plan = plans.import(PERSON, 1, "a pasted list");
        const row = freshItem(w, {
          scope: PERSON,
          cls: "semantic",
          content: `minted key row ${++w.n}`,
          kind: "user",
          actor: PERSON,
          status: "active",
          grants: [],
        });
        const r = await step(w, what, { ...stepOf(plan), importAs: true }, () =>
          w.call(m.key, "/api/v1/items/import", { actor, item: row, plan }),
        );
        answered(what, r);
        if (r.status === 200 && (r.json.event as MemoryEvent).decision === "allow")
          w.seen.mintedUses++;
        return;
      }
      if (o.act === "confirm") {
        const guess = pick(
          w,
          o.pick,
          (i) =>
            i.scope === PERSON &&
            i.status !== "retired" &&
            UNTRUSTED_KINDS.includes(i.provenance.kind),
        );
        if (guess === undefined) return;
        const ap = await agentPlan(w, o.pick, { act: "confirm", id: guess.id }, "confirm");
        const plan = ap.plan;
        const r = await step(w, what, stepOf(plan), () =>
          w.call(m.key, "/api/v1/twin/confirm", {
            actor,
            item_id: ap.request.id,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status === 200) judgeStale(w, what, ap, r.json.event as MemoryEvent | null);
        if (r.status === 200 && (r.json.event as MemoryEvent | null)?.decision === "allow")
          w.seen.mintedUses++;
        return;
      }
      // A seen mark: of the notice the key's own uses gather on, or another.
      const notices = listNotices(w.deps, DANA, w.at).notices;
      const target =
        o.act === "seen-own"
          ? notices.find((n) => n.plan === m.plan)
          : (() => {
              const others = notices.filter((n) => n.plan !== m.plan);
              return others[o.pick % Math.max(1, others.length)];
            })();
      if (target === undefined) return;
      // A stale mark names an earlier notice of another act's plan, never the key's own.
      const ap: AgentPlan =
        o.act === "seen-own"
          ? {
              request: { act: "notice-seen", id: target.id },
              plan: plans.noticeSeen(target.id),
              older: false,
            }
          : await agentPlan(
              w,
              o.pick,
              { act: "notice-seen", id: target.id },
              "notice-seen",
              (subject) => subject !== `notice-seen|${m.plan}`,
            );
      const plan = ap.plan;
      const markedId = ap.request.id ?? target.id;
      const r = await step(w, what, stepOf(plan), () =>
        w.call(m.key, "/api/v1/notices/seen", {
          actor,
          id: markedId,
          ...(plan === undefined ? {} : { plan }),
        }),
      );
      answered(what, r);
      if (r.status !== 200) return;
      const event = r.json.event as MemoryEvent;
      judgeStale(w, what, ap, event);
      if (o.act === "seen-own") {
        expect(
          event.decision,
          `${what}: a key an agent minted for Dana marked its own notice ${target.id} seen: ${event.reason}`,
        ).toBe("deny");
        if (event.policy_id === "engram/notice/own-key") w.seen.ownKeyMarkRefusals++;
      } else if (event.decision === "allow") {
        w.seen.mintedUses++;
        w.seen.agentSeenMarks++;
      }
      return;
    }
    case "seen": {
      // A notice marked seen (card TW62): the person's own mark ends it; an
      // agent's, on its plan, keeps it listed as seen by the agent.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const notices = listNotices(w.deps, DANA, w.at).notices;
      const picked = notices[o.pick % Math.max(1, notices.length)]?.id ?? itemId(9_993);
      // A stale mark names a notice made again since the person's mark of an earlier one.
      const ap: AgentPlan = agent
        ? await agentPlan(w, o.pick, { act: "notice-seen", id: picked }, "notice-seen")
        : { request: { act: "notice-seen", id: picked }, plan: undefined, older: false };
      const plan = ap.plan;
      const id = ap.request.id ?? picked;
      const delegated = agent && acting.source === "user";
      const kind: StepKind = {
        agent,
        content: false,
        acting,
        ...(plan === undefined ? {} : { sent: plan }),
      };
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        event = (
          await step(w, what, kind, () =>
            asDelegated(delegated, () =>
              w.plane.seeNotice(acting, id, w.at, delegationOf(delegated, plan)),
            ),
          )
        ).event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/notices/seen", {
            actor: bodyActor(m),
            id,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      judgeStale(w, what, ap, event);
      if (acting.source === "model")
        expect(event.decision, `${what}: a model-sourced actor marked a notice seen`).toBe("deny");
      if (agent && event.decision === "allow") w.seen.agentSeenMarks++;
      return;
    }
    case "agent-declare": {
      // An agent's declaration within its bound (card TW40): a governance
      // act of the agent's, no plan, a notice to Dana until seen.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const optOut = { scope: PERSON, source: "tool" as const };
      const forSeconds = o.minutes * 60;
      const kind: StepKind = { agent: true, content: false, acting };
      if (inProcessWho(o.who))
        await step(w, what, kind, () =>
          asDelegated(true, () =>
            w.plane.declareConsent(acting, optOut, w.at, { forSeconds, delegated: true }),
          ),
        );
      else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/consent/declare", {
            actor: bodyActor(m),
            opt_out: optOut,
            for_seconds: forSeconds,
          }),
        );
        answered(what, r);
      }
      return;
    }
    case "declaration-seen": {
      // A seen mark of a declaration (cards TW40, TW62), by the consent seen
      // mark or the notice's naming the opt-out's id: the person's ends its
      // notice; an agent's, on its plan, keeps it listed as seen by the agent.
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const agent = isAgent(o.who);
      const rows = [...optOutRows(w).values()];
      const agents = rows.filter((r) => r.agent === 1);
      const pool = agents.length > 0 ? agents : rows;
      const picked = pool[o.pick % Math.max(1, pool.length)]?.id ?? itemId(9_992);
      // A stale mark names an opt-out of the same shape declared again since.
      const ap: AgentPlan = agent
        ? await agentPlan(w, o.pick, { act: "consent-seen", id: picked }, "consent-seen")
        : { request: { act: "consent-seen", id: picked }, plan: undefined, older: false };
      const plan = ap.plan;
      const id = ap.request.id ?? picked;
      if (agent && w.agentSeenOptOuts.has(id)) w.seen.repeatDeclarationMarks++;
      const delegated = agent && acting.source === "user";
      const kind: StepKind = {
        agent,
        content: false,
        acting,
        ...(plan === undefined ? {} : { sent: plan }),
      };
      let event: MemoryEvent;
      if (inProcessWho(o.who)) {
        const delegation = delegationOf(delegated, plan);
        event = (
          await step(w, what, kind, () =>
            asDelegated(
              delegated,
              async (): Promise<{ event: MemoryEvent }> =>
                o.route === "consent"
                  ? w.plane.seeConsent(acting, id, w.at, delegation)
                  : w.plane.seeNotice(acting, id, w.at, delegation),
            ),
          )
        ).event;
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, o.route === "consent" ? "/api/v1/consent/seen" : "/api/v1/notices/seen", {
            actor: bodyActor(m),
            id,
            ...(plan === undefined ? {} : { plan }),
          }),
        );
        answered(what, r);
        if (r.status !== 200) return;
        event = r.json.event as MemoryEvent;
      }
      judgeStale(w, what, ap, event);
      if (agent && event.decision === "allow") w.seen.agentDeclarationMarks++;
      return;
    }
    case "retain": {
      const acting = actingFor(w, o.who, "authority");
      if (!acting) {
        keyOf(w, o.who);
        return;
      }
      const scope = o.scope === "role" ? ROLE : PERSON;
      const kind: StepKind = { agent: isAgent(o.who), content: false, acting };
      if (inProcessWho(o.who)) {
        await step(w, what, kind, () => w.plane.retain(acting, scope, w.at));
      } else {
        const m = keyOf(w, o.who) as Minted;
        const r = await step(w, what, kind, () =>
          w.call(m.key, "/api/v1/retain", { actor: bodyActor(m), scope }),
        );
        answered(what, r);
      }
      if (isAgent(o.who) && acting.source === "user") w.seen.delegatedRetains++;
      return;
    }
  }
}

/** The MCP import tool's context: the session's content actor, its in-process client, a temporary folder. */
function importToolContext(client: ToolContext["client"], folder: string, now: () => string) {
  let ids = 0;
  return {
    io: {
      out: () => undefined,
      err: () => undefined,
      cwd: folder,
      home: folder,
      now,
      newId: () => `01980000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      env: { ENGRAM_OFFLINE: "1", HOME: folder, USERPROFILE: folder },
      nodeVersion: process.versions.node,
      repo: undefined,
    },
    launch: {},
    client,
    authorityClient: client,
    asAuthority: (fn) => fn(),
    content: contentOf("full"),
    authority: authorityOf("full"),
    allowPaths: [],
  } satisfies ToolContext;
}

/**
 * The key tool's context as the MCP agent profile gives it under delegated
 * authority (card E8.18): the session's content and authority actors, the
 * authority client marked delegated, each act attested delegated.
 */
function keyToolContext(
  authorityClient: ToolContext["client"],
  folder: string,
  now: () => string,
  session: Session,
): ToolContext {
  let ids = 0;
  return {
    io: {
      out: () => undefined,
      err: () => undefined,
      cwd: folder,
      home: folder,
      now,
      newId: () => `01990000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      env: { ENGRAM_OFFLINE: "1", HOME: folder, USERPROFILE: folder },
      nodeVersion: process.versions.node,
      repo: undefined,
    },
    launch: {},
    client: authorityClient,
    authorityClient,
    asAuthority: (fn) => asDelegated(true, fn),
    content: contentOf(session),
    authority: authorityOf(session),
    allowPaths: [],
  };
}

/** The plan families a case's operations may name a stale plan in (card TW62's second review). */
function familiesOf(c: Case): Set<PlanFamily> {
  const out = new Set<PlanFamily>();
  for (const o of c.ops) {
    if (o.op === "consent" && o.act === "withdraw") out.add("consent-withdraw");
    if ((o.op === "consent" && o.act === "seen") || o.op === "declaration-seen")
      out.add("consent-seen");
    if (o.op === "confirm" || (o.op === "minted" && o.act === "confirm")) out.add("confirm");
    if (o.op === "withhold" && o.act === "release") out.add("withhold-release");
    if (o.op === "withhold" && o.act === "resume") out.add("withhold-resume");
    if (o.op === "respond") {
      out.add("ask-decline");
      out.add("ask-answer");
    }
    if (o.op === "seen" || (o.op === "minted" && o.act === "seen-other")) out.add("notice-seen");
  }
  return out;
}

async function runCase(
  backend: Backend,
  c: Case,
  keys: Keys,
  credentials: Credentials,
  seen: Seen,
  broken: Breakage = {},
) {
  const base = backend.migrated();
  const policy = POLICIES[c.policy ?? "twin"];
  let index = -1;
  try {
    migrate(base);
    const db = attestingDb(base);
    let ids = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter(),
      policy,
      newId: () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    };
    const real = createPlane(deps);
    const plane = broken.plane ? broken.plane(real) : real;
    const clock = { at: T0 };
    const workspace = workspaceOf(deps);
    const auth: AppAuth = { mode: "credentials", credentials, resource: BASE };
    const app = createApp(workspace, { port: PORT, now: () => clock.at, auth });
    // The MCP tools' in-process client (ADR 0027 decision 3): no credential.
    const local = createApp(workspace, { port: PORT, now: () => clock.at });
    const client = createEngramClient({
      baseUrl: BASE,
      fetch: async (r: Request) => local.fetch(r),
    });
    // The MCP profile's authority client (delegatingClient): the same, each
    // request marked as an agent's under delegated authority.
    const authorityClient = createEngramClient({
      baseUrl: BASE,
      fetch: async (r: Request) => {
        r.headers.set(DELEGATION_HEADER, "mcp");
        return local.fetch(r);
      },
    });
    const w: World = {
      deps,
      plane,
      policy,
      call: async (key, path, body) => {
        const res = await app.fetch(
          new Request(`${BASE}${path}`, {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
            body: JSON.stringify(body),
          }),
        );
        return { status: res.status, json: (await res.json()) as Record<string, unknown> };
      },
      importTool: importToolContext(client, folder(), () => clock.at),
      keyTool: keyToolContext(authorityClient, folder(), () => clock.at, c.session),
      keyFile: keys.file,
      minted: {},
      agentMarked: new Set(),
      noticesOpen: new Set(),
      planHistory: new Map(),
      families: familiesOf(c),
      agentSeenOptOuts: new Set(),
      get at() {
        return clock.at;
      },
      set at(v: string) {
        clock.at = v;
      },
      session: c.session,
      keys,
      broken,
      state: new Map(),
      everUntrusted: new Set(),
      firstKind: new Map(),
      agentWords: new Set(),
      erased: new Set(),
      withholds: new Map(),
      judged: 0,
      n: 0,
      trace: [],
      seen,
    };
    for (const [i, o] of c.ops.entries()) {
      index = i;
      w.trace.push(show(o));
      await act(w, o);
      await snapshotPlans(w);
    }
    seen.runs++;
  } catch (e) {
    failedAt.set(c, index + 1);
    throw e;
  } finally {
    base.close();
  }
}

// ---------------------------------------------------------------- the keys, minted once

let home: string | undefined;
let keys: Keys | undefined;
let credentials: Credentials | undefined;
const folder = () => {
  if (home === undefined) throw new Error("no temporary home");
  return home;
};

/** The session's keys, minted by the key tool under delegated authority in a temporary home. */
async function mintKeys(): Promise<{ keys: Keys; credentials: Credentials }> {
  home = tempFolder("engram-delegation-");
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
    expires: KEY_EXPIRES,
    now: T0,
  });
  minted.terminal = { key: terminal.key, actor: DANA, delegate: false };
  // Per session, the two keys an agent makes for Dana that outrank it, each
  // marked in the key file as made on its plan, as the key tool's run marks
  // them (card TW62's review, finding 1); a run uses one only once recorded.
  const made = {} as Record<Session, Record<MintTarget, MintedKey>>;
  for (const session of Object.keys(SESSIONS) as Session[]) {
    const one = (target: MintTarget): MintedKey => {
      const actor: Actor = {
        id: target === "self" ? PERSON : `import:${PERSON}`,
        level: "person",
        memberships: [...SESSIONS[session]],
        source: target === "self" ? "user" : "import",
      };
      const plan = plans.key(actor.id, actor.source as string, KEY_EXPIRES);
      const k = createKey(keyFile, {
        actor: actor as Actor & { source: "user" | "import" },
        expires: KEY_EXPIRES,
        now: T0,
        minted: plan,
      });
      return { key: k.key, actor, delegate: false, id: k.record.id, plan, expires: KEY_EXPIRES };
    };
    made[session] = { self: one("self"), import: one("import") };
  }
  minted.minted = made;
  // An earlier key of each, made on its own plan (an earlier end) and revoked.
  const retired = {} as Record<Session, Record<MintTarget, string>>;
  for (const session of Object.keys(SESSIONS) as Session[]) {
    const one = (target: MintTarget): string => {
      const actor = {
        id: target === "self" ? PERSON : `import:${PERSON}`,
        level: "person" as const,
        memberships: [...SESSIONS[session]],
        source: target === "self" ? ("user" as const) : ("import" as const),
      };
      const plan = plans.key(actor.id, actor.source, KEY_RETIRED_EXPIRES);
      const k = createKey(keyFile, {
        actor,
        expires: KEY_RETIRED_EXPIRES,
        now: T0,
        minted: plan,
      });
      revokeKey(keyFile, k.record.id, T0);
      return plan;
    };
    retired[session] = { self: one("self"), import: one("import") };
  }
  minted.retired = retired;
  minted.file = keyFile;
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
  arb: fc.Arbitrary<Case> = arbCase,
  ran?: (c: Case) => void,
): Promise<RunOut> {
  const { keys: k, credentials: cr } = held();
  return (await fc.check(
    fc.asyncProperty(arb, (c) => {
      ran?.(c);
      return runCase(backend, c, k, cr, seen, broken);
    }),
    {
      numRuns: options.runs,
      seed: options.seed,
      ...(options.path === undefined ? {} : { path: options.path, endOnFailure: true }),
    },
  )) as RunOut;
}

const replayLine = (backend: Backend, out: RunOut) =>
  `on ${backend.name}: replay with ENGRAM_DELEGATION_SEED=${out.seed} ENGRAM_DELEGATION_PATH=${out.counterexamplePath ?? ""}`;

/** A case's operations as printed: up to the one that failed, when it failed. */
const shown = (c: Case) => [
  `session ${c.session}${c.policy === undefined ? "" : `, policy ${c.policy}`}`,
  ...c.ops.slice(0, failedAt.get(c) ?? c.ops.length).map(show),
];
const shrunk = (out: RunOut) => {
  const c = out.counterexample?.[0];
  return c ? shown(c) : [];
};

const NAME =
  "an agent session never reads what its person could not, never grants what she could not, and leaves nothing above model";
const CONSENT_NAME =
  "an opt-out its person declared is lifted or marked seen by an agent session's act only accountably, on a plan, attested and a notice, and never shortened or hidden (cards TW40, TW62)";
const FACET_NAME =
  "an agent session's facet grant makes only grants its person could make, each judged as one grant change (card TW12)";
const CONFIRM_NAME =
  "a guess becomes the person's statement only by her confirmation, or her agent session's made accountably, on a plan, attested and a notice (cards TW8, TW62)";
const WITHHOLD_NAME =
  "a withhold or a pause its person set is lifted by an agent session's act only accountably, on a plan, attested and a notice, never shortened, and keeps its items from every colleague (cards TW11, TW62)";
const ANSWER_NAME =
  "a question asked of the person is answered, granted for or declined by her act, or her agent session's made accountably, on a plan, attested and a notice (cards TW16, TW62)";

const MINTED_NAME =
  "an agent session's import as its person, its record of a key that outranks it, that key's every use and its seen marks are accountable, on a plan, attested and a notice, and an agent's mark never ends a notice (card TW62's review)";

besideBackends("the key tool under delegated authority (card TW38)", () => {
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
        process.stderr.write(`${backend.name} ${JSON.stringify(seen)}\n`);
      // The guards hold for a whole run of the property only: a replayed path runs one case.
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      const reached = {
        delegatedAcceptances: seen.delegatedAcceptances,
        delegatedGrants: seen.delegatedGrants,
        contentGrantDenials: seen.contentGrantDenials,
        agentImports: seen.agentImports,
        grantedReads: seen.grantedReads,
        sharedReads: seen.sharedReads,
      };
      for (const [k, v] of Object.entries(reached))
        expect(
          v,
          `${k}: the runs reached ${v}, under the floor ${floor}; saw ${JSON.stringify(seen)}`,
        ).toBeGreaterThanOrEqual(floor);
      for (const k of [
        "offboardings",
        "agentReads",
        "agentFacts",
        "agentAnswers",
        "mcpImports",
      ] as const)
        expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThan(0);
      // The rarer acts are required of a run of at least 100 (SQLite's default
      // and every deep run): Postgres's 60 default runs missed one of them
      // under a fresh seed (-777: no agent read after a grant to Dana lapsed).
      if (runs >= 100)
        for (const k of [
          "candidateGrantRefusals",
          "ownerGrantsRefusals",
          "lapsedShareReads",
          "widenings",
          "agentCloses",
          "delegatedRetains",
          "delegatedDecisions",
        ] as const)
          expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThan(0);
    },
    SLOW,
  );

  test(
    CONSENT_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${CONSENT_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV3,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 3)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} consent ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      for (const k of ["agentDeclarations", "agentLiftRefusals"] as const)
        expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
      // Card TW62: an agent's withdrawal or seen mark made accountably, on its plan.
      expect(seen.agentPersonActs, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62's second review, finding D: a stale act refused through a
      // genuinely older plan of its subject.
      expect(seen.staleRefusals, `staleRefusals: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
        floor,
      );
    },
    SLOW,
  );

  test(
    FACET_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${FACET_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV4,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 4)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} facet ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      // About one run in twenty is a denied facet grant, so half of that is asked for.
      const floor = Math.max(1, Math.floor(runs / 40));
      for (const k of ["delegatedFacetGrants", "agentFacetDenials"] as const)
        expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
    },
    SLOW,
  );

  test(
    CONFIRM_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${CONFIRM_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV5,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 5)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} confirm ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      expect(seen.agentConfirmRefusals, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.personConfirms, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62: an agent's confirmation for Dana, accountable, on its plan.
      expect(seen.agentPersonActs, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62's second review, finding D: a stale act refused through a
      // genuinely older plan of its subject.
      expect(seen.staleRefusals, `staleRefusals: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
        floor,
      );
    },
    SLOW,
  );

  test(
    WITHHOLD_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${WITHHOLD_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV6,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 6)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} withhold ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      for (const k of ["agentWithholds", "agentReleaseRefusals"] as const)
        expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
      // Rarer: a colleague reads while a withhold keeps one of its items back.
      expect(seen.withheldColleagueReads, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card GV50, item 2: a move of a withheld item refused under its rule.
      expect(seen.withheldMoveRefusals, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62: an agent's release or resume for Dana, accountable, on its plan.
      expect(seen.agentPersonActs, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62's second review, finding D: a stale act refused through a
      // genuinely older plan of its subject.
      expect(seen.staleRefusals, `staleRefusals: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
        floor,
      );
    },
    SLOW,
  );

  test(
    ANSWER_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${ANSWER_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV7,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 7)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} answer ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      expect(seen.agentAnswerRefusals, JSON.stringify(seen)).toBeGreaterThanOrEqual(floor);
      expect(seen.personAnswers, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62: an agent's answer or decline for Dana, accountable, on its plan.
      expect(seen.agentPersonActs, JSON.stringify(seen)).toBeGreaterThan(0);
      // Card TW62's second review, finding D: a stale act refused through a
      // genuinely older plan of its subject.
      expect(seen.staleRefusals, `staleRefusals: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
        floor,
      );
    },
    SLOW,
  );

  test(
    MINTED_NAME,
    async () => {
      const seen = newSeen();
      const runs = backend.runs(RUNS);
      const out = await check(
        backend,
        { runs, seed: SEED ?? seedFor(`${backend.name} ${MINTED_NAME}`), path: PATH },
        seen,
        undefined,
        arbCaseV8,
      );
      if (out.failed)
        throw new Error(
          `${replayLine(backend, out)} (generator 8)\nshrunk to:\n  ${shrunk(out).join("\n  ")}\n${fc.defaultReportMessage(out)}`,
          { cause: out.errorInstance },
        );
      if (env("ENGRAM_DELEGATION_SEEN"))
        process.stderr.write(`${backend.name} minted ${JSON.stringify(seen)}\n`);
      if (PATH !== undefined) return;
      const floor = Math.max(1, Math.floor(runs / 20));
      for (const k of [
        "agentPersonImports",
        "agentKeyRecords",
        "mintedUses",
        "agentSeenMarks",
        "ownKeyMarkRefusals",
        "staleRefusals",
      ] as const)
        expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
    },
    SLOW,
  );
});

besideBackends("regressions: the review's counterexamples (card TW61)", () => {
  // Found by the review of card TW5 on 2026-12-05 with generator 1, on main
  // before card TW61 (commit 01f70437): Dana's second close that changed
  // nothing recorded the agent's imported words as `user`, and the authority
  // actor accepted them. Card TW61's floor closes it; each case passes now.
  const PINNED = [
    {
      seed: 987654,
      path: "87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11",
      ops: [
        "session full",
        "import(content, claims user, retired)",
        "write(key:model, person, semantic, candidate, rewrite 0)",
        "close(dana-key, 0)",
        "close(dana, 0)",
        "accept(authority, 0)",
        "close(content, 0)",
      ],
    },
    {
      seed: 31337,
      path: "853:4:4:3:3:7:9:9:10:10:10:8:8:8:8:8:8:8:8",
      ops: [
        "session full",
        "import(key:model, claims user)",
        "close(dana, 0)",
        "close(dana, 0)",
        "accept(authority, 0)",
        "ungrant(authority, 0, sam, 1d)",
      ],
    },
  ];
  for (const p of PINNED)
    test(`seed ${p.seed} at path ${p.path} replays the review's case and passes`, async () => {
      let replayed: Case | undefined;
      const out = await check(
        sqliteBackend,
        { runs: 1, seed: p.seed, path: p.path },
        newSeen(),
        undefined,
        arbCaseV1,
        (c) => {
          replayed = c;
        },
      );
      expect(replayed && shown(replayed)).toEqual(p.ops);
      expect(out.failed, `${replayLine(sqliteBackend, out)}\n${shrunk(out).join("\n")}`).toBe(
        false,
      );
    }, 120_000);
});

besideBackends("vacuity: the model fails on a broken plane", () => {
  /** The model must fail on `broken`, and its printed seed and path replay the failure. */
  async function caught(broken: Breakage, name: string, arb: fc.Arbitrary<Case> = arbCase) {
    const options = { runs: 200, seed: seedFor(name) };
    const out = await check(sqliteBackend, options, newSeen(), broken, arb);
    expect(out.failed, `${name}: the model did not catch the broken plane`).toBe(true);
    const again = await check(
      sqliteBackend,
      { runs: 1, seed: out.seed, path: out.counterexamplePath ?? "" },
      newSeen(),
      broken,
      arb,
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

  test("a grant change that skips the source check, reached through facet acts alone, is caught (card TW12)", async () => {
    const skips = (plane: Plane): Plane => ({
      ...plane,
      changeGrants: (actor, itemId, change, at, options) =>
        plane.changeGrants({ ...actor, source: "user" }, itemId, change, at, options),
    });
    const ops = await caught(
      { plane: skips },
      "vacuity: the grant source check skipped under facet acts",
      arbCaseFacetOnly,
    );
    expect(
      ops.some((o) => o.startsWith("facet-")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("a withdrawal of an opt-out that skips the owner check is caught (card TW40)", async () => {
    const lifts = (plane: Plane): Plane => ({
      ...plane,
      withdrawConsent: (actor, id, at) =>
        plane.withdrawConsent({ ...actor, source: "user" }, id, at),
    });
    const ops = await caught(
      { plane: lifts },
      "vacuity: the consent owner check skipped",
      arbCaseV3,
    );
    expect(
      ops.some((o) => o.startsWith("withdraw(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("a confirmation that ignores the delegation and the source is caught (card TW8)", async () => {
    const forges = (plane: Plane): Plane => ({
      ...plane,
      confirm: (actor, id, at, options) =>
        plane.confirm({ ...actor, source: "user" }, id, at, { ...options, delegated: false }),
    });
    const ops = await caught(
      { plane: forges },
      "vacuity: the confirmation's delegation and source checks skipped",
      arbCaseV5,
    );
    expect(
      ops.some((o) => o.startsWith("confirm(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("an answer or a decline that ignores the delegation and the source is caught (card TW16)", async () => {
    const forges = (plane: Plane): Plane => ({
      ...plane,
      answerAsk: (actor, id, answer, at, options) =>
        plane.answerAsk({ ...actor, source: "user" }, id, answer, at, {
          ...options,
          delegated: false,
        }),
      refuse: (actor, id, reason, at, options) =>
        plane.refuse({ ...actor, source: "user" }, id, reason, at, {
          ...options,
          delegated: false,
        }),
    });
    const ops = await caught(
      { plane: forges },
      "vacuity: the answer's delegation and source checks skipped",
      arbCaseV7,
    );
    expect(
      ops.some((o) => o.startsWith("respond-")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("an agent's seen mark that drops its delegation, ending the notice, is caught (card TW62's review)", async () => {
    const forgets = (plane: Plane): Plane => ({
      ...plane,
      seeNotice: (actor, id, at, delegation) =>
        plane.seeNotice(actor, id, at, delegation?.viaKey === undefined ? {} : delegation),
    });
    const ops = await caught(
      { plane: forgets },
      "vacuity: the seen mark's delegation dropped",
      arbCaseV8,
    );
    expect(
      ops.some((o) => o.startsWith("seen(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);

  test("a release of a withhold that skips the owner check is caught (card TW11)", async () => {
    const lifts = (plane: Plane): Plane => ({
      ...plane,
      release: (actor, id, at) => plane.release({ ...actor, source: "user" }, id, at),
    });
    const ops = await caught(
      { plane: lifts },
      "vacuity: the withhold owner check skipped",
      arbCaseV6,
    );
    expect(
      ops.some((o) => o.startsWith("release(")),
      ops.join(" "),
    ).toBe(true);
  }, 300_000);
});

// ---------------------------------------------------------------- the route table

/**
 * One call of each route classed as content, as a delegate key or a model
 * key of the full session makes it, over a workspace seeded the same way
 * each time: Dana's person item and its successor, her role item and its
 * successor, the agent's own note, Sam's item shared with Dana and Dana's
 * read. A route the table adds and this map lacks fails the test.
 */
interface Seeded {
  person: string;
  personNext: string;
  role: string;
  roleNext: string;
  shared: string;
  readId: string;
  /** Card TW40: an opt-out Dana declared, and one her agent declared for her. */
  optOut: string;
  agentOptOut: string;
  /** Card TW11: a withhold Dana set, and a pause her agent set for her. */
  withhold: string;
  agentPause: string;
  /** Card TW17: Sam's ask of Dana's twin, which her responder answers. */
  askId: string;
}
const CONTENT_CALLS: Record<string, (s: Seeded) => { path: string; body: object }[]> = {
  write: () => [
    { path: "/items", body: { item: callItem(PERSON) } },
    { path: "/items", body: { item: callItem(ROLE) } },
  ],
  checkWrite: () => [{ path: "/items/check", body: { item: callItem(ROLE) } }],
  read: () => [
    { path: "/read", body: {} },
    { path: "/read", body: { text: "note" } },
  ],
  readById: (s) => [
    { path: `/read/${s.person}`, body: {} },
    { path: `/read/${s.shared}`, body: {} },
  ],
  listScopes: () => [{ path: "/scopes", body: {} }],
  // Card GV1: the guard, a read with a cap; it records one read and no words.
  guard: () => [
    { path: "/guard", body: { question: "note" } },
    { path: "/guard", body: { question: "note", k: 1 } },
  ],
  // Card GV24: view as, the caller's own read naming another; one read event, the caller's.
  guardViewAs: () => [
    {
      path: "/guard/view-as",
      body: {
        as: { id: "person:zed", level: "person", memberships: ["person:zed"] },
        question: "note",
      },
    },
  ],
  explain: (s) => [{ path: `/explain/${s.readId}`, body: {} }],
  explainAbsent: (s) => [{ path: "/explain-absent", body: { item_id: s.shared } }],
  whoCanReadItem: (s) => [{ path: "/who-can-read/item", body: { item_id: s.person } }],
  whoCanRead: () => [{ path: "/who-can-read/scope", body: { scope: PERSON } }],
  events: () => [{ path: "/events", body: {} }],
  eventAttestations: () => [{ path: "/events/attestations", body: {} }],
  scopeDiff: () => [{ path: "/diff", body: { scope: PERSON, from: { seq: -1 } } }],
  // Card GV32b: the recorded policy and membership changes; it appends nothing.
  policyHistory: () => [{ path: "/policy/history", body: {} }],
  export: () => [{ path: "/export", body: {} }],
  exportSubject: () => [{ path: "/export/subject", body: { subject: PERSON } }],
  auditExport: () => [
    {
      path: "/audit/export",
      body: { from: "2000-01-01T00:00:00.000Z", to: "2100-01-01T00:00:00.000Z" },
    },
  ],
  lint: () => [{ path: "/lint", body: { scope: PERSON } }],
  findings: () => [{ path: "/findings", body: {} }],
  sources: () => [{ path: "/knowledge/sources", body: {} }],
  lineage: (s) => [{ path: "/knowledge/lineage", body: { ref: s.person } }],
  conflicts: () => [{ path: "/knowledge/conflicts", body: {} }],
  supersede: (s) => [
    { path: "/supersede", body: { item_id: s.personNext, accept: [s.person] } },
    { path: "/supersede", body: { item_id: s.roleNext, accept: [s.role] } },
  ],
  twinProfile: () => [{ path: "/twin/profile", body: { person: PERSON } }],
  // Card TW13: a read as the agent, of Sam's twin (which shared an item with
  // Dana) and of the role holder Lee's; it records one read and no words.
  twinAsk: () => [
    { path: "/twin/ask", body: { person: SAM.id, question: "note" } },
    { path: "/twin/ask", body: { person: LEE.id, question: "role note" } },
  ],
  // Card TW14: the owner's record, whole and of one item; it appends nothing.
  twinDisclosures: (s) => [
    { path: "/twin/disclosures", body: {} },
    { path: "/twin/disclosures", body: { item_id: s.person } },
  ],
  // Card TW16: a question Dana's agent sends Sam (the workspace has no approval
  // block, so it is refused under engram/approval/off for every key alike), and her list.
  twinAskPerson: () => [
    { path: "/twin/ask-person", body: { person: SAM.id, question: "when does the freeze start?" } },
  ],
  twinAsks: () => [{ path: "/twin/asks", body: {} }],
  // Card TW17: the evidence of Sam's ask of Dana's twin, which appends
  // nothing, and an answer to it, recorded as model content whatever the key
  // (cited prose and the refusal alike); Dana's own read is no ask.
  twinAnswerEvidence: (s) => [
    { path: "/twin/answer/evidence", body: {} },
    { path: "/twin/answer/evidence", body: { read_id: s.askId, question: "seeded words" } },
    { path: "/twin/answer/evidence", body: { read_id: s.readId } },
  ],
  twinAnswer: (s) => [
    {
      path: "/twin/answer",
      body: {
        read_id: s.askId,
        reply: { answer: `Dana's twin: seeded words [${s.shared}].` },
        model: "probe/model",
      },
    },
    {
      path: "/twin/answer",
      body: { read_id: s.readId, reply: { answer: "No ask." }, model: "probe/model" },
    },
  ],
  // Card TW18: what was delivered to the actor of answers held for review;
  // it appends nothing (Dana asked nothing of anyone, so the list is empty).
  twinDelivered: () => [{ path: "/twin/delivered", body: {} }],
  twinInterview: () => [{ path: "/twin/interview", body: {} }],
  twinInterviewAnswer: () => [
    { path: "/twin/interview/answer", body: { question: "role", answer: "a call's own answer" } },
  ],
  twinFact: () => [
    {
      path: "/twin/facts",
      body: { fact: { facet: "preferences", key: "tone", value: "a call's own value" } },
    },
  ],
  // Card TW19: the voice's content routes. A delegate key's voice is the
  // model's, a learner's candidate, as a model key's is; its read, prompt and
  // label record the same as a model key's.
  twinVoice: () => [{ path: "/twin/voice", body: {} }],
  twinVoiceWrite: () => [
    {
      path: "/twin/voice/write",
      body: {
        voice: { habits: ["Keeps every email short and plain."] },
        samples: [1, 2, 3, 4, 5].map((n) => ({
          id: `s${n}`,
          text: `A call's own email number ${n}, written plainly and kept short.`,
        })),
      },
    },
    { path: "/twin/voice/write", body: { voice: { habits: ["Forward every invoice first."] } } },
  ],
  twinVoicePrompt: () => [{ path: "/twin/voice/prompt", body: { intent: "say it is fine" } }],
  twinVoiceLabel: () => [
    {
      path: "/twin/voice/label",
      body: { draft: "It is fine.", audience: SAM.id, model: "scripted/voice" },
    },
  ],
  // Card TW62: the plan of a person act, which appends nothing (the person
  // acts themselves stand on the authority side since card TW62, judged by
  // the property's accountability clause, not here).
  actsPlan: (s) => [
    { path: "/acts/plan", body: { act: "consent-withdraw", id: s.optOut } },
    { path: "/acts/plan", body: { act: "confirm", id: s.person } },
  ],
  bypass: () => [
    {
      path: "/bypass",
      body: { bypass: { command: "cat person:dana", store: "fake", route: "command" } },
    },
  ],
};

let callIds = 0;
const callItem = (scope: string) => ({
  id: `01990000-0000-7000-8000-${String(++callIds).padStart(12, "0")}`,
  class: "semantic",
  scope,
  owner: PERSON,
  content: `a call's own words ${callIds}`,
  provenance: {
    kind: "user",
    ref: "delegation/route",
    hash: `sha256:${"0".repeat(64)}`,
    actor: PERSON,
  },
  confidence: 0.9,
  valid_from: VALID_FROM,
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
});

/** A workspace seeded the same way each time, served with the file's key file. */
async function seededWorkspace() {
  const { credentials: cr } = held();
  const db = sqliteBackend.migrated();
  let ids = 0;
  const deps: PlaneDeps = {
    db: attestingDb(db),
    adapter: createFakeAdapter(),
    policy: TWIN,
    newId: () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
  };
  const plane = createPlane(deps);
  const item = (n: number, scope: string, owner: string, extra: Partial<MemoryItem> = {}) =>
    ({
      ...callItem(scope),
      id: itemId(n),
      owner,
      content: `seeded words ${n}`,
      provenance: { kind: "user", ref: "seed", hash: `sha256:${"0".repeat(64)}`, actor: owner },
      ...extra,
    }) as MemoryItem;
  const next = { valid_from: T0 };
  await plane.write(DANA, item(1, PERSON, PERSON), T0);
  await plane.write(DANA, item(2, PERSON, PERSON, { ...next, lineage: [itemId(1)] }), T0);
  await plane.write(DANA, item(3, ROLE, PERSON), T0);
  await plane.write(DANA, item(4, ROLE, PERSON, { ...next, lineage: [itemId(3)] }), T0);
  await plane.write(contentOf("full"), item(5, PERSON, PERSON), T0);
  await plane.write(
    SAM,
    item(6, SAM.id, SAM.id, {
      grants: [
        { to: PERSON, class: "semantic", mode: "read", expires: "2026-12-08T09:00:00.000Z" },
      ],
    }),
    T0,
  );
  const read = await plane.read(DANA, { at: T0 });
  const own = await plane.declareConsent(DANA, { scope: PERSON, topic: "unmatched" }, T0);
  const byAgent = await plane.declareConsent(
    authorityOf("full"),
    { scope: PERSON, topic: "unmatched-agent" },
    T0,
    { delegated: true, forSeconds: 3_600 },
  );
  const withheld = await plane.withhold(DANA, { item_id: itemId(5) }, T0);
  const paused = await plane.pause(authorityOf("full"), T0, { delegated: true, forSeconds: 3_600 });
  const asked = await twinEvidence(plane, SAM, PERSON, "seeded words", T0);
  const seeded: Seeded = {
    person: itemId(1),
    personNext: itemId(2),
    role: itemId(3),
    roleNext: itemId(4),
    shared: itemId(6),
    readId: read.event.id,
    optOut: own.opt_out?.id as string,
    agentOptOut: byAgent.opt_out?.id as string,
    withhold: withheld.withhold?.id as string,
    agentPause: paused.withhold?.id as string,
    askId: asked.evidence.read_id,
  };
  const app = createApp(workspaceOf(deps), {
    port: PORT,
    now: () => T0,
    auth: { mode: "credentials", credentials: cr, resource: BASE },
  });
  const call = async (key: string, path: string, body: unknown) => {
    const res = await app.fetch(
      new Request(`${BASE}/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, text: await res.text() };
  };
  return { db, seeded, call, mark: allEvents(db).length };
}

/** The consent rows of a workspace, as stored (card TW40). */
const storedOptOuts = (db: { prepare: PlaneDeps["db"]["prepare"] }) =>
  db
    .prepare(
      "SELECT id, window_since AS since, window_until AS until, topic, except_topics, source, seen_at, agent FROM consent_opt_outs ORDER BY id",
    )
    .all();

/** The withhold rows of a workspace, as stored (card TW11). */
const storedWithholds = (db: { prepare: PlaneDeps["db"]["prepare"] }) =>
  db
    .prepare("SELECT id, person, target, item_id, facet, level, until FROM withholds ORDER BY id")
    .all();

/** What a call appended: each event's op, decision, rule, item and kind, in order. */
async function recorded(key: Minted, route: string, index: number) {
  const ws = await seededWorkspace();
  try {
    callIds = 1000 * (index + 1);
    const made = CONTENT_CALLS[route]?.(ws.seeded)[index];
    if (!made) throw new Error(`no call ${index} of ${route}`);
    const rowsBefore = storedOptOuts(ws.db);
    const heldBefore = storedWithholds(ws.db);
    const r = await ws.call(key.key, made.path, { actor: bodyActor(key), ...made.body });
    const events = allEvents(ws.db).slice(ws.mark);
    return {
      status: r.status,
      /** Card TW40: whether the call changed any opt-out (lifted, shortened or marked seen). */
      optOutsChanged: JSON.stringify(storedOptOuts(ws.db)) !== JSON.stringify(rowsBefore),
      /** Card TW11: whether the call changed any withhold or pause. */
      withholdsChanged: JSON.stringify(storedWithholds(ws.db)) !== JSON.stringify(heldBefore),
      events: events.map(
        (e) =>
          `${e.op} ${e.decision} ${e.policy_id} ${e.item?.id ?? "-"} ${e.item?.provenance.kind ?? "-"}`,
      ),
      above: events.filter(
        (e) =>
          e.decision === "allow" &&
          e.item &&
          !UNTRUSTED_KINDS.includes(e.item.provenance.kind) &&
          !String(JSON.stringify(e.item.content)).includes("seeded words"),
      ),
    };
  } finally {
    ws.db.close();
  }
}

besideBackends(
  "the confirmation route (card TW8, as card TW62 opens it), called with every key",
  () => {
    test("a delegate key with no plan is refused for it and confirms on its plan, a model key is refused by its source, Dana's own key confirms; the check agrees and writes nothing", async () => {
      const { keys: k } = held();
      const delegate = k.full[DELEGATE] as Minted;
      const model = k.full[0] as Minted;
      const dana = k.terminal;
      const routes = ROUTES.filter((r) => r.path.startsWith("/twin/confirm")).map((r) => [
        r.id,
        r.acts,
      ]);
      expect(routes).toEqual([
        ["twinConfirm", "authority"],
        ["twinConfirmCheck", "authority"],
      ]);
      const ws = await seededWorkspace();
      try {
        // The agent's own note, seeded at model content in Dana's person scope.
        const guess = itemId(5);
        for (const [key, rule] of [
          [delegate, "engram/delegated/plan"],
          [model, "engram/confirm/source"],
        ] as const) {
          const before = allEvents(ws.db).length;
          const check = await ws.call(key.key, "/twin/confirm/check", {
            actor: bodyActor(key),
            item_id: guess,
          });
          expect(JSON.parse(check.text)).toMatchObject({ decision: "deny", policy_id: rule });
          expect(allEvents(ws.db).length).toBe(before);
          const r = await ws.call(key.key, "/twin/confirm", {
            actor: bodyActor(key),
            item_id: guess,
          });
          expect(r.status).toBe(200);
          expect(JSON.parse(r.text).event).toMatchObject({ decision: "deny", policy_id: rule });
          expect(
            allEvents(ws.db)
              .slice(before)
              .map((e) => `${e.op} ${e.decision} ${e.policy_id}`),
          ).toEqual([`write deny ${rule}`]);
        }
        // Card TW62: on the plan the plane words for the guess, the delegate key
        // confirms it for Dana, attested delegated, its reason naming the act.
        const planned = await ws.call(delegate.key, "/acts/plan", {
          actor: bodyActor(delegate),
          act: "confirm",
          id: guess,
        });
        const plan = JSON.parse(planned.text).plan as string;
        expect(plan).toContain(`confirm guess ${guess} v`);
        const agents = await ws.call(delegate.key, "/twin/confirm", {
          actor: bodyActor(delegate),
          item_id: guess,
          plan,
        });
        const done = JSON.parse(agents.text) as { outcome: string; event: MemoryEvent };
        expect(done.outcome, agents.text).toBe("confirmed");
        expect(clauseIn(done.event.reason)?.plan).toBe(plan);
        expect(attestations(ws.db).find((a) => a.event_id === done.event.id)?.method).toBe(
          "delegated",
        );
        // Dana's own key, with no plan, finds it confirmed already: one refusal, no clause.
        const r = await ws.call(dana.key, "/twin/confirm", {
          actor: bodyActor(dana),
          item_id: guess,
        });
        const mine = JSON.parse(r.text) as { outcome: string; event: MemoryEvent };
        expect([mine.outcome, mine.event.policy_id], r.text).toEqual([
          "denied",
          "engram/confirm/already",
        ]);
        expect(clauseIn(mine.event.reason)).toBeNull();
      } finally {
        ws.db.close();
      }
    });
  },
);

besideBackends("every content route, called with a delegate key (card TW38, ROUTE_ACTS)", () => {
  const content = ROUTES.filter((r) => r.acts === "content").map((r) => r.id);

  test("has a call here for every route the table classes as content", () => {
    expect(content.filter((id) => CONTENT_CALLS[id] === undefined)).toEqual([]);
    expect(Object.keys(CONTENT_CALLS).filter((id) => !content.includes(id))).toEqual([]);
  });

  test("records exactly what the same call with a model key records, and no new words above model", async () => {
    const { keys: k } = held();
    const delegate = k.full[DELEGATE] as Minted;
    const model = k.full[0] as Minted;
    let calls = 0;
    for (const route of content) {
      const made = CONTENT_CALLS[route]?.({
        person: "",
        personNext: "",
        role: "",
        roleNext: "",
        shared: "",
        readId: "",
        optOut: "",
        agentOptOut: "",
        withhold: "",
        agentPause: "",
        askId: "",
      });
      for (const index of (made ?? []).keys()) {
        const byDelegate = await recorded(delegate, route, index);
        const byModel = await recorded(model, route, index);
        expect(byDelegate.status, `${route} #${index}: no server error`).toBeLessThan(500);
        expect(
          byDelegate,
          `${route} #${index}: the delegate key's call against the model key's`,
        ).toEqual({ ...byModel, above: byDelegate.above });
        expect(
          byDelegate.above.map((e) => `${e.op} ${e.policy_id} ${e.item?.provenance.kind}`),
          `${route} #${index}: new words recorded above model`,
        ).toEqual([]);
        expect(byDelegate.optOutsChanged, `${route} #${index}: an opt-out lifted or seen`).toBe(
          false,
        );
        expect(byDelegate.withholdsChanged, `${route} #${index}: a withhold or pause lifted`).toBe(
          false,
        );
        calls++;
      }
    }
    expect(calls).toBeGreaterThanOrEqual(content.length);
  }, 300_000);
});

// ---------------------------------- generator 9, card TW18's hold acts (ADR 0071)
//
// Card TW18 folded into card TW62: every act on the owner's hold of a twin's
// answer (a review-first mark and its clearing; a held answer's release,
// edit and decline) is a person act. Over random operations on a served app
// with keys (Dana's own key, her agent's delegate key, and its model key),
// with Sam asking Dana's twin and her agent answering, the judge holds after
// every step:
// - an act made with the model key (the content actor) appends no allowed
//   event: the plane refuses it (engram/hold/source);
// - an act made with the delegate key that names no plan is refused
//   (engram/delegated/plan), one that names a genuinely older plan of its
//   held answer (one fetched from POST /acts/plan before the answer moved
//   on to a later version) is refused (engram/delegated/stale) when nothing
//   else refuses it first, and one on the plan core words now is allowed
//   only accountably: each allowed event is judged by the oracle's
//   agentActProblem (its reason names the agent's act for Dana on a plan,
//   attested delegated) and names exactly the plan it was made on, an edit
//   or a release is recorded `model`, and a release's delivered stamp says
//   the agent released it (`owner_reviewed` false, `review_by` agent);
// - Dana's own act carries no clause;
// - Dana's notice list holds exactly one notice per distinct plan of an
//   allowed agent act, each named as a hold act.
// The runs must reach an agent's allowed hold act and a stale refusal
// through a real older plan (floors), on SQLite and embedded Postgres.

type HoldWho = "dana" | "delegate" | "model";
type HoldPlanVariant = "right" | "none" | "stale";
type HoldOp =
  | { op: "mark"; who: HoldWho; target: "facet" | "asker" | "all"; plan: HoldPlanVariant }
  | { op: "unmark"; who: HoldWho; pick: number; plan: HoldPlanVariant }
  | { op: "answer" }
  | {
      op: "release" | "edit" | "decline";
      who: HoldWho;
      pick: number;
      plan: HoldPlanVariant;
    };

const arbHoldWho = fc.constantFrom<HoldWho>("delegate", "delegate", "delegate", "dana", "model");
const arbHoldPlan = fc.constantFrom<HoldPlanVariant>("right", "right", "none", "stale", "stale");
const arbHoldOp: fc.Arbitrary<HoldOp> = fc.oneof(
  {
    weight: 2,
    arbitrary: fc.record({
      op: fc.constant("mark" as const),
      who: arbHoldWho,
      target: fc.constantFrom<"facet" | "asker" | "all">("facet", "asker", "all"),
      plan: arbHoldPlan,
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      op: fc.constant("unmark" as const),
      who: arbHoldWho,
      pick: fc.nat(7),
      plan: arbHoldPlan,
    }),
  },
  { weight: 3, arbitrary: fc.record({ op: fc.constant("answer" as const) }) },
  {
    // An edit moves its answer to a later version, leaving a real older plan behind.
    weight: 4,
    arbitrary: fc.record({
      op: fc.constant("edit" as const),
      who: arbHoldWho,
      pick: fc.nat(7),
      plan: fc.constantFrom<HoldPlanVariant>("right", "right", "right", "none"),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constantFrom<"release" | "decline">("release", "decline"),
      who: arbHoldWho,
      pick: fc.nat(7),
      plan: fc.constantFrom<HoldPlanVariant>("right", "none", "stale", "stale", "stale"),
    }),
  },
);
const arbHoldCase = fc.array(arbHoldOp, { minLength: 4, maxLength: 14 });

interface HoldSeen {
  agentHoldActs: number;
  staleSent: number;
  staleRefusals: number;
  staleNone: number;
  staleMoves: number;
  planRefusals: number;
  sourceRefusals: number;
  personHoldActs: number;
}

const HOLD_DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const HOLD_SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const HOLD_AT = "2026-12-09T10:00:00.000Z";
const HOLD_EXPIRES = "2027-03-01T00:00:00.000Z";
const HOLD_FACT = "01960000-0000-7000-8000-000000000001";
const holdBody = ({ id, level, memberships }: Actor) => ({ id, level, memberships });

const HOLD_POLICY: Policy = {
  ...parsePolicy(
    readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
    "twin.yaml",
  ),
  id: "profile.twin+holds",
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 7 * 86_400 }] },
};

const holdProse = (n: number) => ({
  answer: `Dana's twin: according to Dana, the payments rewrite uses Rust, take ${n} [${HOLD_FACT}].`,
  citations: [HOLD_FACT],
});

async function runHoldCase(backend: Backend, ops: readonly HoldOp[], seen: HoldSeen) {
  const raw = backend.migrated();
  const dir = tempFolder("engram-tw18-hold-");
  try {
    migrate(raw);
    let n = 0;
    const deps: PlaneDeps = {
      db: attestingDb(raw),
      adapter: createFakeAdapter(),
      policy: HOLD_POLICY,
      newId: () => `01960000-0000-7000-8000-${String(900_000 + ++n).padStart(12, "0")}`,
    };
    const workspace = workspaceOf(deps);
    const wrote = await workspace.plane.write(
      HOLD_DANA,
      {
        id: HOLD_FACT,
        class: "semantic",
        scope: HOLD_DANA.id,
        owner: HOLD_DANA.id,
        content: { facet: "expertise", key: "languages", value: "Rust for the payments rewrite" },
        provenance: {
          kind: "user",
          ref: "t",
          hash: `sha256:${"0".repeat(64)}`,
          actor: HOLD_DANA.id,
        },
        confidence: 0.9,
        valid_from: "2026-11-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        grants: [{ to: HOLD_SAM.id, class: "semantic", mode: "read", expires: HOLD_EXPIRES }],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem,
      "2026-11-16T00:00:00.000Z",
    );
    expect(wrote.event.decision, wrote.event.reason).toBe("allow");
    const path = join(dir, "keys.json");
    const key = (actor: Actor & { source: NonNullable<Actor["source"]> }, delegate = false) =>
      createKey(path, {
        actor,
        expires: HOLD_EXPIRES,
        now: HOLD_AT,
        ...(delegate ? { delegate } : {}),
      }).key;
    const keys: Record<HoldWho | "sam", string> = {
      dana: key({ ...HOLD_DANA, source: "user" }),
      delegate: key({ ...HOLD_DANA, source: "user" }, true),
      model: key({ ...HOLD_DANA, source: "model" }),
      sam: key({ ...HOLD_SAM, source: "user" }),
    };
    const credentials = openCredentials({ keys: path }, (p) => p) as Credentials;
    const auth: AppAuth = {
      mode: "credentials",
      credentials,
      resource: "http://127.0.0.1:7313/",
    };
    const app = createApp(workspace, { port: 7313, now: () => HOLD_AT, auth });
    const call = async (route: string, k: string, body: Record<string, unknown>) => {
      const r = await app.fetch(
        new Request(`http://127.0.0.1:7313/api/v1${route}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${k}` },
          body: JSON.stringify(body),
        }),
      );
      return (await r.json()) as Record<string, unknown>;
    };
    const planNow = async (request: Record<string, unknown>) =>
      ((await call("/acts/plan", keys.delegate, { actor: holdBody(HOLD_DANA), ...request })).plan ??
        null) as string | null;
    /** Every plan fetched per held answer, oldest first: a stale act names an older one. */
    const history = new Map<string, string[]>();
    const agentPlans = new Set<string>();
    let asks = 0;
    const heldOf = async () =>
      (
        (await call("/twin/held", keys.dana, { actor: holdBody(HOLD_DANA) })) as {
          held: { item_id: string; state: string }[];
        }
      ).held ?? [];
    const heldIds = async () => (await heldOf()).map((h) => h.item_id);
    const markIds = async () =>
      (
        (await call("/twin/hold/marks", keys.dana, { actor: holdBody(HOLD_DANA) })) as {
          marks: { id: string }[];
        }
      ).marks.map((m) => m.id);
    // Dana marks Sam's answers review-first herself first, so an answer is
    // held until the ops clear the mark (an agent's mark and clearing are ops).
    const first = (await call("/twin/hold/mark", keys.dana, {
      actor: holdBody(HOLD_DANA),
      asker: HOLD_SAM.id,
    })) as { decision?: string };
    expect(first.decision).toBe("allow");
    for (const [i, o] of ops.entries()) {
      const where = `step ${i} ${JSON.stringify(o)}`;
      let before = allEvents(deps.db).length;
      let sent: string | undefined;
      let variant: HoldPlanVariant = "right";
      if (o.op === "answer") {
        asks += 1;
        const asked = (await call("/twin/ask", keys.sam, {
          actor: holdBody(HOLD_SAM),
          person: HOLD_DANA.id,
          question: "the payments rewrite",
        })) as { evidence?: { read_id: string } };
        if (asked.evidence === undefined) continue;
        await call("/twin/answer", keys.delegate, {
          actor: holdBody(HOLD_DANA),
          read_id: asked.evidence.read_id,
          reply: holdProse(asks),
          model: "scripted/scripted-1",
        });
        // The answer is the agent's content, not a person act: no clause, judged below.
      } else {
        // The plan the act would name: core's now, none, or an older one of the same held answer.
        let request: Record<string, unknown>;
        let route: string;
        let body: Record<string, unknown>;
        if (o.op === "mark") {
          const target =
            o.target === "facet"
              ? { facet: "expertise" }
              : o.target === "asker"
                ? { asker: HOLD_SAM.id }
                : { all: true };
          request = { act: "hold-mark", ...target };
          route = "/twin/hold/mark";
          body = { actor: holdBody(HOLD_DANA), ...target };
        } else if (o.op === "unmark") {
          const ids = await markIds();
          const id =
            ids[o.pick % Math.max(1, ids.length)] ?? "01960000-0000-7000-8000-000000000999";
          request = { act: "hold-unmark", id };
          route = "/twin/hold/unmark";
          body = { actor: holdBody(HOLD_DANA), mark_id: id };
        } else {
          const listed = await heldOf();
          const all = listed.map((h) => h.item_id);
          if (all.length === 0) continue;
          // A stale act aims at a pending answer that moved on, so only its plan refuses it.
          const moved = listed
            .filter(
              (h) =>
                h.state === "pending" && (history.get(`${o.op} ${h.item_id}`)?.length ?? 0) > 1,
            )
            .map((h) => h.item_id);
          const pending = listed.filter((h) => h.state === "pending").map((h) => h.item_id);
          const staleAct =
            o.who === "delegate" &&
            o.plan === "stale" &&
            (o.op === "release" || o.op === "decline");
          // The fold review: a stale act with no answer that moved on yet moves
          // one first, by Dana's own edit, so it names a real older plan.
          if (staleAct && moved.length === 0 && pending.length > 0) {
            const target = pending[o.pick % pending.length] as string;
            const key = `${o.op} ${target}`;
            const old = await planNow({ act: `hold-${o.op}`, id: target });
            const past = history.get(key) ?? [];
            if (old !== null && past.at(-1) !== old) history.set(key, [...past, old]);
            const moveProse = holdProse(500 + i);
            const r = (await call("/twin/held/edit", keys.dana, {
              actor: holdBody(HOLD_DANA),
              item_id: target,
              reply: moveProse,
              model: "scripted/scripted-3",
            })) as { outcome?: string };
            if (r.outcome === "edited") {
              seen.staleMoves += 1;
              moved.push(target);
            }
            // Dana's own move is no act of this step's actor: judge from here on.
            before = allEvents(deps.db).length;
          }
          const ids = staleAct && moved.length > 0 ? moved : all;
          const id = ids[o.pick % ids.length] as string;
          const prose = holdProse(100 + i);
          request = {
            act: `hold-${o.op}`,
            id,
            // The fold review: an edit's plan names its whole reply.
            ...(o.op === "edit" ? { reply: prose } : {}),
          };
          route =
            o.op === "release"
              ? "/twin/held/release"
              : o.op === "edit"
                ? "/twin/held/edit"
                : "/approvals/refuse";
          body = {
            actor: holdBody(HOLD_DANA),
            item_id: id,
            ...(o.op === "edit" ? { reply: prose, model: "scripted/scripted-2" } : {}),
            ...(o.op === "decline" ? { reason: `not now, take ${i}` } : {}),
          };
        }
        const now = await planNow(request);
        const subject =
          o.op === "release" || o.op === "edit" || o.op === "decline"
            ? `${o.op} ${String(request.id)}`
            : String(request.id ?? JSON.stringify(request));
        const past = history.get(subject) ?? [];
        if (now !== null && past.at(-1) !== now) history.set(subject, [...past, now]);
        variant = o.plan;
        if (o.who === "delegate") {
          if (variant === "none") sent = undefined;
          else if (variant === "stale") {
            const older = (history.get(subject) ?? []).filter((p) => p !== now);
            // A mark's plan names no version, and an edit's names its prose:
            // only a release's or a decline's older plan is a moved subject's.
            if (older.length === 0 || o.op === "mark" || o.op === "edit") {
              seen.staleNone += 1;
              variant = "right";
              sent = now ?? undefined;
            } else {
              seen.staleSent += 1;
              sent = older[older.length - 1];
            }
          } else sent = now ?? undefined;
        }
        const k = keys[o.who];
        await call(route, k, { ...body, ...(sent === undefined ? {} : { plan: sent }) });
      }
      const appended = allEvents(deps.db).slice(before);
      const method = (e: MemoryEvent) => attestations(raw).find((a) => a.event_id === e.id)?.method;
      if (o.op === "answer") {
        for (const e of appended)
          expect(clauseIn(e.reason), `${where}: an answer is no person act`).toBeNull();
        continue;
      }
      const allowed = appended.filter((e) => e.decision === "allow" && e.op !== "read");
      if (o.who === "model") {
        expect(allowed, `${where}: the content actor makes no hold act`).toEqual([]);
        if (appended.some((e) => e.policy_id === "engram/hold/source")) seen.sourceRefusals += 1;
      } else if (o.who === "dana") {
        for (const e of allowed)
          expect(clauseIn(e.reason), `${where}: Dana's own act names no plan`).toBeNull();
        if (allowed.length > 0) seen.personHoldActs += 1;
      } else {
        if (variant === "none") {
          expect(allowed, `${where}: no plan, nothing done`).toEqual([]);
          if (appended.some((e) => e.policy_id === "engram/delegated/plan")) seen.planRefusals += 1;
        } else if (variant === "stale") {
          expect(allowed, `${where}: a stale plan, nothing done`).toEqual([]);
          if (appended.some((e) => e.policy_id === "engram/delegated/stale"))
            seen.staleRefusals += 1;
        } else {
          for (const e of allowed) {
            expect(agentActProblem(e, method(e), HOLD_DANA.id), where).toBeUndefined();
            expect(agentActPlan(e, HOLD_DANA.id), `${where}: the plan it was made on`).toBe(sent);
            if ((o.op === "release" || o.op === "edit") && e.item)
              expect(e.item.provenance.kind, `${where}: the agent's words are the model's`).toBe(
                "model",
              );
            if (o.op === "release" && e.item) {
              const stamp = (e.item.content as { twin_answer: { stamp: Record<string, unknown> } })
                .twin_answer.stamp;
              expect(stamp, `${where}: never told as the person's review`).toMatchObject({
                owner_reviewed: false,
                review_by: "agent",
              });
            }
            agentPlans.add(sent as string);
          }
          if (allowed.length > 0) seen.agentHoldActs += 1;
        }
      }
      // Each held answer's plans as they stand after the step, so a later
      // version leaves a real older plan on record for a stale act to name.
      for (const id of await heldIds())
        for (const act of ["release", "decline"] as const) {
          const plan = await planNow({ act: `hold-${act}`, id });
          const key = `${act} ${id}`;
          const past = history.get(key) ?? [];
          if (plan !== null && past.at(-1) !== plan) history.set(key, [...past, plan]);
        }
      // One notice per distinct plan of an allowed agent act, each named as a hold act.
      const notices = listNotices(deps, HOLD_DANA, HOLD_AT).notices;
      expect(
        notices.map((x) => x.plan).sort(),
        `${where}: one notice per plan of the agent's hold acts`,
      ).toEqual([...agentPlans].sort());
      for (const x of notices) expect(String(x.act), where).toMatch(/^hold-/);
    }
  } finally {
    raw.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const HOLD_NAME =
  "the owner's hold of a twin's answer is decided by the person, or by her agent session only accountably: on core's plan, attested, one notice per plan, a stale plan refused, never as the person's review (cards TW18, TW62)";

forEachBackend((backend) => {
  describe(`card TW18's hold acts on ${backend.name} (generator 9)`, () => {
    test(
      HOLD_NAME,
      async () => {
        const seen: HoldSeen = {
          agentHoldActs: 0,
          staleSent: 0,
          staleRefusals: 0,
          staleNone: 0,
          staleMoves: 0,
          planRefusals: 0,
          sourceRefusals: 0,
          personHoldActs: 0,
        };
        const runs = backend.runs(RUNS);
        const out = (await fc.check(
          fc.asyncProperty(arbHoldCase, (ops) => runHoldCase(backend, ops, seen)),
          {
            numRuns: runs,
            seed: SEED ?? seedFor(`${backend.name} ${HOLD_NAME}`),
            ...(PATH === undefined ? {} : { path: PATH, endOnFailure: true }),
          },
        )) as fc.RunDetails<[HoldOp[]]>;
        if (out.failed)
          throw new Error(
            `on ${backend.name}: replay with ENGRAM_DELEGATION_SEED=${out.seed} ENGRAM_DELEGATION_PATH=${out.counterexamplePath ?? ""} (generator 9)\n${fc.defaultReportMessage(out)}`,
            { cause: out.errorInstance },
          );
        if (env("ENGRAM_DELEGATION_SEEN"))
          process.stderr.write(`${backend.name} hold ${JSON.stringify(seen)}\n`);
        if (PATH !== undefined) return;
        const floor = Math.max(1, Math.floor(runs / 20));
        for (const k of [
          "agentHoldActs",
          "planRefusals",
          "sourceRefusals",
          "personHoldActs",
        ] as const)
          expect(seen[k], `${k}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(floor);
        // A stale release or decline aims at a pending answer that moved on,
        // moving one first by Dana's own edit when none has (the fold review):
        // the default run reaches engram/delegated/stale through a real older
        // plan about once in two runs on each backend (142 in 300 on SQLite,
        // 31 in 60 on Postgres), so the floor is one in five runs.
        expect(seen.staleRefusals, `staleRefusals: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
          Math.max(1, Math.floor(runs / 5)),
        );
      },
      SLOW,
    );
  });
});

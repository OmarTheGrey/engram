// The workload of card TW18's byte-for-byte case (its Guard): a run through
// the real Plane under the twin profile with an approval route for the
// person level, with no review-first mark and no held answer in it. Its
// answers and events were written to answer-hold.golden.json by the base's
// code, at origin/post-dogfood 61f7d30b (before card TW18 changed anything),
// with only this file present; the acceptance test runs it again on the
// card's code and compares the two byte for byte. It touches every path the
// card changes for a log that holds no hold: the twin's answers (given in
// prose, the one refusal, a superseding answer, a second answer refused), the
// approval queue with a question asked of the person and a held write of
// another kind, Plane.approvals as the owner, the owner's record of what was
// told to whom (card TW14), and the promotion and write gates over those
// items. It uses only what the base exports, so the golden can be made again
// from any commit before the card.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents } from "../../../src/events.ts";
import { approvalQueue } from "../../../src/plane/approvals.ts";
import { disclosures } from "../../../src/plane/disclosures.ts";
import { twinEvidence } from "../../../src/plane/twin.ts";
import {
  answerTwin,
  type RenderedTwinAnswer,
  type TwinAnswerRenderer,
  twinAnswersOf,
} from "../../../src/plane/twin-answer.ts";
import { createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
/** The twin profile with an approval route for the person level: the owner decides, within a week. */
export const ROUTED: Policy = {
  ...TWIN,
  id: "profile.twin+holds",
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 7 * 86_400 }] },
};

const WRITTEN = "2026-11-16T00:00:00Z";
const ASKED = "2026-12-09T09:00:00Z";
const ANSWERED = "2026-12-09T09:05:00Z";
const LATER = "2026-12-09T10:00:00Z";
const LIVE = "2027-03-01T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
  source: "user",
});
const DANA = person("dana");
const DANAS_AGENT: Actor = { ...DANA, source: "model" };
const SAM = person("sam");
const KIM = person("kim");

const fact = (n: number, facet: string, key: string, value: string, to: string[]): MemoryItem =>
  ({
    id: ID(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: { facet, key, value },
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: to.map((t) => ({
      to: t,
      class: "semantic" as const,
      mode: "read" as const,
      expires: LIVE,
    })),
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

/** A renderer of the shape card TW15's gives: the check's text labelled, or the refusal. */
export const goldenRender: TwinAnswerRenderer = (evidence, check, _reply, model) => {
  const answer = check.outcome === "answer";
  const label = answer
    ? "An AI twin of dana wrote this. dana has not reviewed it."
    : "An AI system sent this reply about dana. dana has not reviewed it.";
  const body = answer ? check.text : (evidence.refusal ?? "dana's twin has nothing it may tell");
  const cited = answer ? check.cited_item_ids : [];
  const shown: RenderedTwinAnswer = {
    path: answer ? "answer" : "refusal",
    label,
    body,
    text: `${label}\n\n${body}`,
    citations: cited.map((item_id) => ({ item_id, trust: "stated" as const })),
    gaps: [],
    conflicts: [],
    stamp: {
      format: "engram.twin.stamp/1",
      path: answer ? "answer" : "refusal",
      ai_system: true,
      generated: answer,
      model: answer ? model : null,
      on_behalf_of: evidence.person,
      audience: evidence.asker,
      read_id: evidence.read_id,
      cited_item_ids: cited,
      owner_reviewed: false,
      review_ref: null,
      labelled: true,
    },
  };
  return shown;
};

/** The run: every answer the card's paths give for a log with no hold, and the log, as JSON. */
export async function noHoldRun(): Promise<Record<string, unknown>> {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy: ROUTED,
    newId: () => ID(900_000 + ++n),
  };
  const plane = createPlane(deps);
  const out: Record<string, unknown> = {};
  out.w1 = await plane.write(
    DANA,
    fact(1, "expertise", "languages", "Rust and TypeScript for the payments rewrite", [SAM.id]),
    WRITTEN,
  );
  out.w2 = await plane.write(
    DANA,
    fact(2, "projects", "current", "the payments rewrite ships in January", [SAM.id, KIM.id]),
    WRITTEN,
  );
  // A held write of another kind: Dana's own candidate in her scope.
  out.w3 = await plane.write(
    DANA,
    { ...fact(3, "preferences", "meetings", "no meetings on Fridays", []), status: "candidate" },
    WRITTEN,
  );
  const samAsk = await twinEvidence(plane, SAM, DANA.id, "the payments rewrite", ASKED);
  const kimAsk = await twinEvidence(plane, KIM, DANA.id, "the payments rewrite", ASKED);
  out.samAsk = samAsk.evidence;
  out.kimAsk = kimAsk.evidence;
  const prose = (id: string) => ({
    answer: `Dana's twin: according to Dana, the payments rewrite uses Rust [${id}].`,
    citations: [id],
  });
  out.a1 = await answerTwin(
    deps,
    DANAS_AGENT,
    { read_id: samAsk.evidence.read_id, reply: prose(ID(1)), model: "scripted/scripted-1" },
    ANSWERED,
    goldenRender,
  );
  out.a2 = await answerTwin(
    deps,
    DANAS_AGENT,
    { read_id: kimAsk.evidence.read_id, reply: { answer: "Dana is busy." }, model: "m/x" },
    ANSWERED,
    goldenRender,
  );
  out.a3 = await answerTwin(
    deps,
    DANAS_AGENT,
    { read_id: samAsk.evidence.read_id, reply: prose(ID(2)), model: "scripted/scripted-1" },
    ANSWERED,
    goldenRender,
  );
  const first = (out.a1 as { item_id: string }).item_id;
  out.a4 = await answerTwin(
    deps,
    DANAS_AGENT,
    {
      read_id: samAsk.evidence.read_id,
      reply: prose(ID(2)),
      model: "scripted/scripted-1",
      supersedes: first,
    },
    LATER,
    goldenRender,
  );
  // A question asked of Dana herself, which waits in her queue.
  out.ask = await plane.askPerson(KIM, DANA.id, "When does the rewrite ship?", ANSWERED);
  // The gates over an answer's record: no promotion widens it, no grant reaches it.
  out.promote = await plane.promote(DANA, first, DANA.id, LATER, { review: true });
  out.grant = await plane.changeGrants(
    DANA,
    first,
    { add: [{ to: SAM.id, class: "episodic", mode: "read", expires: LIVE }] },
    LATER,
  );
  out.queue = approvalQueue(ROUTED, allEvents(db), LATER);
  out.approvalsDana = await plane.approvals(DANA, LATER);
  out.approvalsSam = await plane.approvals(SAM, LATER);
  out.answers = twinAnswersOf(allEvents(db), DANA.id);
  out.record = disclosures(deps, DANA, LATER);
  out.events = allEvents(db);
  return out;
}

/** The run as the golden holds it. */
export async function noHoldGolden(): Promise<string> {
  return `${JSON.stringify(await noHoldRun(), null, 2)}\n`;
}

// The inspector's fixture workspaces, built at test time: fixtures/workspaces/
// inspector/ (cards E8.5 and E8.6) with its own policy, and fixtures/
// workspaces/twin/ (card E9.4) under the twin profile itself
// (packages/pi-package/profiles/twin.yaml). Each is a workload of writes and
// reads with fixed item ids and times, each step one call of the generated
// client bound to the app in process. Event ids come from a counter, so the
// log is the same on every run. The UI's tests and the layer 6 Playwright
// tests (test/e2e/inspector.e2e.test.ts, test/e2e/twin.e2e.test.ts) share them.
// The findings view's (card E8.7, fixtures/workspaces/findings/) runs its
// writes under an earlier policy (`seed_policy`) and its lints under its own.
// The Knowledge screens' (card E9.3, fixtures/workspaces/knowledge/) runs
// under the Knowledge profile with a scripted contradiction judge
// (`lint_model`), a ModelCall in the manner of core's test fake, no model.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import {
  currentItems,
  type ModelCall,
  type ModelLintSetup,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
  REPLAY_THRESHOLD,
  strictContentHash,
  visibleEvents,
} from "@engram/core";
import { createApp, keepLogChain, workspaceOf } from "@engram/server";
import { type Actor, createEngramClient, type ReadResponse } from "../src/api/index.ts";

// What the layer 6 test needs from core and the server, which the repository
// root does not depend on.
export { createFakeAdapter } from "@engram/adapters";
// Card TW4: a log that attests, for the whose-act test (test/e2e/whose-act.e2e.test.ts).
// Card TW14: the twin profile, for the record's test (test/e2e/disclosures.e2e.test.ts).
export { loadPreset, migrate, openSqlite, parsePolicy, readCounts } from "@engram/core";
export {
  attestingDb,
  builtUi,
  createApp,
  // Card E8.8: a server with credentials for the inspector's key.
  createKey,
  DELEGATION_HEADER,
  type Listening,
  listen,
  openCredentials,
  UI_DIST,
  workspaceOf,
} from "@engram/server";

export const FIXTURE_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/inspector/", import.meta.url),
);
export const TWIN_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/twin/", import.meta.url),
);
export const DIFF_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/diff/", import.meta.url),
);
export const APPROVALS_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/approvals/", import.meta.url),
);
export const PROCEDURES_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/procedures/", import.meta.url),
);
export const PROCEDURES_REVIEW_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/procedures-review/", import.meta.url),
);
export const FINDINGS_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/findings/", import.meta.url),
);
/** Card GV24: the Govern console's fixture workspace. */
export const GOVERN_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/govern/", import.meta.url),
);
export const KNOWLEDGE_DIR = fileURLToPath(
  new URL("../../../fixtures/workspaces/knowledge/", import.meta.url),
);
export const KNOWLEDGE_PROFILE = fileURLToPath(
  new URL("../../pi-package/profiles/knowledge.yaml", import.meta.url),
);
export const TWIN_PROFILE = fileURLToPath(
  new URL("../../pi-package/profiles/twin.yaml", import.meta.url),
);
export const PORT = 7313;
export const BASE = `http://127.0.0.1:${PORT}`;

export type Step =
  | { op: "write"; as: string; at: string; item: Record<string, unknown> }
  | { op: "read"; as: string; at: string; text?: string }
  // Card E8.8: an approval attempted through POST /approvals/approve.
  | { op: "approve"; as: string; at: string; item_id: string; to: string }
  // Card E8.7: a lint through POST /lint, and the switch from the seed policy to the workspace's.
  | { op: "lint"; as: string; at: string; scope: string }
  | { op: "policy"; as: string; at: string }
  // Card E9.6: a replay file presented through POST /procedures/admit, by the item's owner into its scope.
  | { op: "present"; as: string; at: string; item_id: string; replay: string }
  // Card GV24: a guard through POST /guard, with its purpose when it declares one.
  | { op: "guard"; as: string; at: string; question: string; purpose?: string };

export interface Workload {
  now: string;
  viewer: string;
  actors: Record<string, Actor>;
  steps: Step[];
  /** A policy file beside the workload the steps before a `policy` step run under (card E8.7). */
  seed_policy?: string;
  /**
   * A scripted judge for the model lints (card E9.3): each pair of contents
   * listed contradicts, every other pair is consistent and every claim
   * supported. No model is called.
   */
  lint_model?: { model: string; seed: number; contradictions: [string, string][] };
}

/** The scripted judge a workload names: a ModelCall that answers from its table alone. */
function scriptedJudge(spec: NonNullable<Workload["lint_model"]>): ModelLintSetup {
  const contradicts = (a: unknown, b: unknown) =>
    spec.contradictions.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
  const call: ModelCall = async (request) => {
    const lint = (request.responseSchema?.name ?? "").replace(/^engram_lint_/, "");
    const input = JSON.parse(request.messages.at(-1)?.content ?? "{}") as Record<string, unknown>;
    const verdict =
      lint === "contradiction"
        ? contradicts(input.A, input.B)
          ? "contradiction"
          : "consistent"
        : "supported";
    return {
      text: JSON.stringify({ verdict, reason: "the fixture's scripted judge" }),
      usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 },
    };
  };
  return { call, model: spec.model, seed: spec.seed };
}

export const workload = (dir = FIXTURE_DIR, file = "workload.json"): Workload =>
  JSON.parse(readFileSync(`${dir}${file}`, "utf8")) as Workload;

/** An item as the fixture names it, with every other field at its plain default. */
function itemOf(actor: Actor, over: Record<string, unknown>) {
  return {
    class: "semantic",
    owner: actor.id,
    provenance: {
      kind: "user",
      ref: "fixture/inspector",
      hash: `sha256:${"0".repeat(64)}`,
      actor: actor.id,
    },
    confidence: 0.9,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  };
}

/** The client bound to an app over `workspace`, in process. */
export function clientOf(app: { fetch: (r: Request) => Response | Promise<Response> }) {
  return createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
}

/** The inspector's fixture workspace (cards E8.5 and E8.6). */
export const inspectorWorkspace = () => fixtureWorkspace(FIXTURE_DIR, `${FIXTURE_DIR}policy.yaml`);

/**
 * The item page's fixture workspace (card E8.11): lineage across person:dana
 * and team:core, a rewrite and a denied rewrite, under the inspector's policy.
 */
export const provenanceWorkspace = () =>
  fixtureWorkspace(FIXTURE_DIR, `${FIXTURE_DIR}policy.yaml`, "provenance.json");

/** The diff screen's fixture workspace (card E8.10): team:core's known history, under the inspector's policy. */
export const diffWorkspace = () => fixtureWorkspace(DIFF_DIR, `${FIXTURE_DIR}policy.yaml`);

/** The approval queue's fixture workspace (card E8.8), under its own routed policy. */
export const approvalsWorkspace = () =>
  fixtureWorkspace(APPROVALS_DIR, `${APPROVALS_DIR}policy.yaml`);

/**
 * The procedures screens' fixture workspace (card E9.6): card D2's candidates
 * and card D3's replays, written by packages/runner/scripts/procedures-workspace.ts,
 * under its own policy, with the session index the plane checks a replay's split with.
 */
export const proceduresWorkspace = () =>
  fixtureWorkspace(PROCEDURES_DIR, `${PROCEDURES_DIR}policy.yaml`, "workload.json", {
    distillTasks: new Map(
      Object.entries(
        JSON.parse(readFileSync(`${PROCEDURES_DIR}sessions.json`, "utf8")) as Record<
          string,
          string
        >,
      ),
    ),
  });

/**
 * The procedures screens' review fixture (card E9.6's review, E9.6-4): three
 * procedures omar wrote into team:platform, held for review and routed to
 * role:lead, the third held by the safety scan; ada reviews them.
 */
export const proceduresReviewWorkspace = () =>
  fixtureWorkspace(PROCEDURES_REVIEW_DIR, `${PROCEDURES_REVIEW_DIR}policy.yaml`);

/**
 * A replay that passes 5 of 5 held-out tasks for an item induced from no
 * recorded session, made from its content (the review fixture's items carry
 * no distill ref, so their replays name no induction task).
 */
export function passingReplay(item: {
  id: string;
  content: Parameters<typeof strictContentHash>[0];
}) {
  return {
    item_id: item.id,
    content_hash: strictContentHash(item.content),
    induced_from: [] as string[],
    threshold: REPLAY_THRESHOLD,
    outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
      [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
    ),
  };
}

/** A replay file of the procedures fixture, by its path under the fixture's folder. */
export const replayFile = (path: string) => `${PROCEDURES_DIR}${path}`;

/** The findings view's fixture workspace (card E8.7): seeded under seed-policy.yaml, linted under policy.yaml. */
export const findingsWorkspace = () => fixtureWorkspace(FINDINGS_DIR, `${FINDINGS_DIR}policy.yaml`);

/**
 * The Govern console's fixture workspace (card GV24): a clearance policy, a
 * pay team the viewer is not in, a denied and a held write, and guards by
 * purpose (fixtures/workspaces/govern/). Its log keeps the hash chain, as
 * every opened workspace's does, so the chain page has a head; its guards are
 * timed by a scripted timer (guardTimer), so the latency page's figures are
 * the fixture's, the same on every run, and no measurement.
 */
export const governWorkspace = (extra: { before?: readonly Step[] } = {}) =>
  fixtureWorkspace(GOVERN_DIR, `${GOVERN_DIR}policy.yaml`, "workload.json", {
    chain: true,
    timer: guardTimer(),
    ...extra,
  });

/**
 * A scripted timer (card GV24): each call moves it by the next of a fixed
 * list of milliseconds, so every stage of every guard takes a stated time.
 * The list's length shares no factor with the calls a guard makes, so stages
 * vary from guard to guard; one entry is long, so a histogram has a tail.
 */
export function guardTimer(): () => number {
  const steps = [0.3, 1.2, 0.4, 2.6, 0.7, 1.9, 0.2, 3.4, 0.6, 0.9, 1.4, 0.3, 5.5, 0.8, 1.1, 2.1];
  const long = [22, 38, 64];
  let t = 0;
  let n = 0;
  return () => {
    const step =
      n % 197 === 196
        ? (long[Math.floor(n / 197) % long.length] as number)
        : (steps[(n * 7) % 16] as number);
    n++;
    t += step;
    return t;
  };
}

/** The Knowledge screens' fixture workspace (card E9.3), under the Knowledge profile. */
export const knowledgeWorkspace = () => fixtureWorkspace(KNOWLEDGE_DIR, KNOWLEDGE_PROFILE);

/** The twin screens' fixture workspace (card E9.4), under the twin profile. */
export const twinWorkspace = () => fixtureWorkspace(TWIN_DIR, TWIN_PROFILE);

/**
 * The twin profile screen's fixture workspace (card TW10): dana's facts by
 * facet, two of them granted to sam, two guesses of her agent's and a note,
 * under the twin profile. A sibling of the twin screens' workload, whose
 * lanes and counts other tests pin (fixtures/workspaces/twin/profile.json).
 */
export const twinProfileWorkspace = () => fixtureWorkspace(TWIN_DIR, TWIN_PROFILE, "profile.json");

/**
 * Ask a twin's fixture workspace (card TW43): the twin screens' workload and
 * one more note dana shares with sam, a note of markup the screens must show
 * as text (fixtures/workspaces/twin/ask.json), under the twin profile with an
 * approval route for person scopes to their owner added here, so a refused
 * question can be sent to the person (card TW16). The profile itself is not
 * edited (card TW30 does that).
 */
export const twinAskWorkspace = () =>
  fixtureWorkspace(TWIN_DIR, TWIN_PROFILE, "ask.json", {
    policy: (p) => ({
      ...p,
      approval: {
        routes: [{ scope: "person" as const, approvers: ["owner"], expires_after: 604_800 }],
      },
    }),
  });

/** The workspace after a fixture's workload, with each read's response by actor name. */
export async function fixtureWorkspace(
  dir: string,
  policyFile: string,
  file = "workload.json",
  extra: {
    distillTasks?: ReadonlyMap<string, string>;
    /** The policy as the workspace decides with it, from the file's (card TW43's approval route). */
    policy?: (p: Policy) => Policy;
    /** Card GV24: keep the log's hash chain from its first event, as an opened workspace does. */
    chain?: boolean;
    /** Card GV24: the plane's and the app's timer; without one no guard is timed. */
    timer?: () => number;
    /** Card GV24: steps run before the workload's own. */
    before?: readonly Step[];
  } = {},
) {
  const w = workload(dir, file);
  const load = (path: string) => {
    const p = parsePolicy(readFileSync(path, "utf8"), path);
    return extra.policy === undefined ? p : extra.policy(p);
  };
  const policy = load(policyFile);
  const db = openSqlite(":memory:");
  migrate(db);
  if (extra.chain === true) keepLogChain(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const newId = () => `01940000-0000-7000-8000-1${String(++n).padStart(11, "0")}`;
  const viewer = w.actors[w.viewer] as Actor;
  // The server's clock, set to each step's time while the workload runs: a
  // request names no time of its own (card RV5, ADR 0027's amendment).
  let clock = w.now;
  /** The workspace over the one log and store under `p`, served in process. */
  const lintModel = w.lint_model === undefined ? undefined : scriptedJudge(w.lint_model);
  const serve = (p: Policy) => {
    const workspace = workspaceOf(
      {
        db,
        adapter,
        policy: p,
        newId,
        ...(extra.timer === undefined ? {} : { timer: extra.timer }),
        ...(lintModel === undefined ? {} : { lintModel }),
        ...(extra.distillTasks === undefined ? {} : { distillTasks: extra.distillTasks }),
      },
      { viewer },
    );
    const app = createApp(workspace, { port: PORT, now: () => clock });
    return { workspace, app, client: clientOf(app) };
  };
  let served = serve(w.seed_policy === undefined ? policy : load(`${dir}${w.seed_policy}`));
  const reads = new Map<string, ReadResponse>();
  const decisions: string[] = [];
  for (const step of [...(extra.before ?? []), ...w.steps]) {
    const actor = w.actors[step.as] as Actor;
    const { client } = served;
    clock = step.at;
    if (step.op === "write") {
      const { data, error } = await client.POST("/api/v1/items", {
        body: { actor, item: itemOf(actor, step.item) },
      });
      if (data === undefined) throw new Error(`fixture write failed: ${JSON.stringify(error)}`);
      decisions.push(`${step.item.id} ${data.event.decision}`);
    } else if (step.op === "present") {
      // In process, so the actor is the operator's own (ADR 0046, decision 7).
      const replay = JSON.parse(readFileSync(`${dir}${step.replay}`, "utf8"));
      const { data, error } = await client.POST("/api/v1/procedures/admit", {
        body: { actor, item_id: step.item_id, to: actor.id, replay },
      });
      if (data === undefined)
        throw new Error(`fixture presentation failed: ${JSON.stringify(error)}`);
      decisions.push(`${step.item_id} ${data.event.decision} ${data.event.policy_id}`);
    } else if (step.op === "approve") {
      const { data, error } = await client.POST("/api/v1/approvals/approve", {
        body: { actor, item_id: step.item_id, to: step.to },
      });
      if (data === undefined) throw new Error(`fixture approval failed: ${JSON.stringify(error)}`);
      decisions.push(`${step.item_id} ${data.event.decision} ${data.event.policy_id}`);
    } else if (step.op === "lint") {
      const { data, error } = await client.POST("/api/v1/lint", {
        body: { actor, scope: step.scope },
      });
      if (data === undefined) throw new Error(`fixture lint failed: ${JSON.stringify(error)}`);
      for (const f of data.findings) decisions.push(`${f.item_id} lint ${f.lint_id}`);
    } else if (step.op === "policy") {
      served = serve(policy);
    } else if (step.op === "guard") {
      const { data, error } = await client.POST("/api/v1/guard", {
        body: {
          actor,
          question: step.question,
          ...(step.purpose === undefined ? {} : { purpose: step.purpose }),
        },
      });
      if (data === undefined) throw new Error(`fixture guard failed: ${JSON.stringify(error)}`);
      decisions.push(`guard ${step.purpose ?? "-"} ${data.items.length}`);
    } else {
      const { data, error } = await client.POST("/api/v1/read", {
        body: { actor, ...(step.text ? { text: step.text } : {}) },
      });
      if (data === undefined) throw new Error(`fixture read failed: ${JSON.stringify(error)}`);
      reads.set(step.as, data);
    }
  }
  if (served.workspace.policy !== policy) served = serve(policy);
  const { workspace, app, client } = served;
  clock = w.now;
  /**
   * The timeline core's visibleEvents gives `actor` over the log as it is now,
   * at the server's clock: the events it may see, each item withheld unless
   * the read filter would return it (what POST /events answers).
   */
  const timelineOf = (actor: Actor) => {
    const items = new Map(currentItems(db).map((i) => [i.id, i]));
    return visibleEvents(actor, workspace.plane.events(), {
      policy,
      at: w.now,
      current: (id) => items.get(id),
    });
  };
  return { workload: w, workspace, policy, viewer, app, client, reads, decisions, timelineOf };
}

/**
 * A workspace with a long log (card E8.11): `count` writes by dana and sam
 * under the inspector's policy, one event each, at one write a second from a
 * fixed start. One in a hundred is allowed; the rest are below their scope's
 * confidence floor, so the gate denies them, which is what keeps tens of
 * thousands of events to seconds (a denied write never reaches the store).
 * Written through Plane.write directly, not the client. Three in four go to
 * team:core, the rest to the writer's person scope; the viewer is dana, who
 * sees team:core's events and her own scope's, not sam's.
 */
export async function longLogWorkspace(count: number) {
  const policyFile = `${FIXTURE_DIR}policy.yaml`;
  const policy = parsePolicy(readFileSync(policyFile, "utf8"), policyFile);
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core"],
    source: "user",
  };
  const sam: Actor = {
    id: "person:sam",
    level: "person",
    memberships: ["person:sam", "team:core"],
    source: "user",
  };
  const workspace = workspaceOf(
    {
      db,
      adapter: createFakeAdapter(),
      policy,
      newId: () => `01990000-0000-7000-8000-1${String(++n).padStart(11, "0")}`,
    },
    { viewer: dana },
  );
  const start = Date.parse("2026-10-01T00:00:00.000Z");
  for (let i = 0; i < count; i++) {
    const actor = i % 3 === 2 ? sam : dana;
    const item = itemOf(actor, {
      id: `01990000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`,
      scope: i % 4 === 3 ? actor.id : "team:core",
      content: `Long log note ${i + 1}.`,
      valid_from: "2026-10-01T00:00:00.000Z",
      confidence: i % 100 === 0 ? 0.9 : 0.1,
    }) as unknown as Parameters<typeof workspace.plane.write>[1];
    await workspace.plane.write(actor, item, new Date(start + i * 1000).toISOString());
  }
  const now = new Date(start + count * 1000).toISOString();
  /** What POST /events answers `actor` at `now`, as fixtureWorkspace's timelineOf. */
  const timelineOf = (actor: Actor) => {
    const items = new Map(currentItems(db).map((i) => [i.id, i]));
    return visibleEvents(actor, workspace.plane.events(), {
      policy,
      at: now,
      current: (id) => items.get(id),
    });
  };
  return { workspace, policy, viewer: dana, now, timelineOf };
}

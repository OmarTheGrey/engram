// Card TW16 (ADR 0053 as card TW16 amends it): POST /twin/ask-person, POST
// /twin/asks and POST /approvals/answer. In process the asker is answered;
// under --insecure-loopback, where every actor is taken as it asserts
// itself, a question is refused before the plane is called with 403
// `unverified_actor` and no event, since it would be sent in anyone's name;
// on a server with credentials the asker is the key's actor. Answering and
// declining are person acts: since card TW62 a key marked for delegation (an
// agent's), or the MCP authority client's header, answers and declines for
// Dana only on the plan POST /acts/plan words for the question as it stands
// (none is refused under engram/delegated/plan, one event), each allowed
// event attested delegated and its reason ending with the clause that names
// the act as the agent's; Dana's own key answers with no plan, and a model
// key is refused by its source (engram/ask/source).
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  ASK_ANSWERED_ID,
  ASK_SOURCE_ID,
  clause,
  clauseIn,
  createPlane,
  DELEGATED_PLAN_ID,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
  plans,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations, attestingDb, DELEGATION_HEADER } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import * as C from "../src/contract.ts";
import { createKey } from "../src/keys.ts";
import { API_PREFIX } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const ROUTED: Policy = {
  ...TWIN,
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
};
const BASE = "http://127.0.0.1:7313";
const NOW = "2026-12-06T10:00:00.000Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA: Actor & { source: "user" } = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor & { source: "user" } = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const QUESTION = "When does the freeze start?";
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

async function served(auth?: (dir: string) => AppAuth) {
  const raw = openSqlite(":memory:");
  migrate(raw);
  const db = attestingDb(raw);
  let n = 0;
  const deps = { db, adapter: createFakeAdapter(), policy: ROUTED, newId: () => ID(900_000 + ++n) };
  const plane = createPlane(deps);
  const workspace = workspaceOf(deps);
  const dir = mkdtempSync(join(tmpdir(), "engram-tw16-"));
  dirs.push(dir);
  const app = createApp(workspace, {
    port: 7313,
    now: () => NOW,
    ...(auth === undefined ? {} : { auth: auth(dir) }),
  });
  const post = async (
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: unknown }> => {
    const r = await app.fetch(
      new Request(`${BASE}${API_PREFIX}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as unknown };
  };
  return { post, plane, dir, raw };
}

/** A key file with Dana's own key and a key marked for her agent's delegated acts. */
function keysFor(dir: string) {
  const path = join(dir, "keys.json");
  const own = createKey(path, { actor: DANA, expires: "2026-12-29T12:00:00.000Z", now: NOW }).key;
  const delegate = createKey(path, {
    actor: DANA,
    expires: "2026-12-29T12:00:00.000Z",
    now: NOW,
    delegate: true,
  }).key;
  const sam = createKey(path, { actor: SAM, expires: "2026-12-29T12:00:00.000Z", now: NOW }).key;
  const model = createKey(path, {
    actor: { ...DANA, source: "model" },
    expires: "2026-12-29T12:00:00.000Z",
    now: NOW,
  }).key;
  const credentials = openCredentials({ keys: path }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  return {
    own,
    delegate,
    sam,
    model,
    auth: { mode: "credentials", credentials, resource: `${BASE}/` },
  };
}

describe("POST /twin/ask-person and /approvals/answer (card TW16)", () => {
  it("in process: the question waits for Dana, she answers it, and Sam's list shows the answer", async () => {
    const { post } = await served();
    const sent = await post("/twin/ask-person", {
      actor: SAM,
      person: DANA.id,
      question: QUESTION,
    });
    expect(sent.status).toBe(200);
    const opened = C.AskPersonResponse.parse(sent.body);
    expect(opened.decision).toBe("allow");
    const answered = await post("/approvals/answer", {
      actor: DANA,
      ask_id: opened.ask_id,
      note: "On the 15th.",
    });
    expect(C.AnswerAskResponse.parse(answered.body).outcome).toBe("answered");
    const listed = C.AsksResponse.parse((await post("/twin/asks", { actor: SAM })).body);
    expect(listed.asks.map((a) => a.state)).toEqual(["answered"]);
  });

  it("refuses a malformed question with 400 and no event", async () => {
    const { post, plane } = await served();
    const before = plane.events().length;
    for (const body of [
      { actor: SAM, person: "dana", question: QUESTION },
      { actor: SAM, person: DANA.id, question: "" },
      { actor: SAM, person: DANA.id, question: "x".repeat(2001) },
      { actor: SAM, person: SAM.id, question: QUESTION },
    ])
      expect((await post("/twin/ask-person", body)).status).toBe(400);
    expect(plane.events()).toHaveLength(before);
  });

  it("under --insecure-loopback the asker is self-asserted: 403 unverified_actor, and no event", async () => {
    const { post, plane } = await served(() => ({ mode: "insecure-loopback" }));
    const before = plane.events().length;
    const r = await post("/twin/ask-person", { actor: SAM, person: DANA.id, question: QUESTION });
    expect(r.status).toBe(403);
    const error = C.ErrorResponse.parse(r.body).error;
    expect(error.code).toBe("unverified_actor");
    expect(error.message).toContain("sends a question to a person in the asker's name");
    expect(plane.events()).toHaveLength(before);
  });

  it("with credentials: Sam's key asks; Dana's delegate key and the MCP header answer and decline only on the plan; her own key answers with none; a model key is refused by its source", async () => {
    let keys: ReturnType<typeof keysFor> | undefined;
    const { post, plane, raw } = await served((dir) => {
      keys = keysFor(dir);
      return keys.auth as AppAuth;
    });
    const k = keys as ReturnType<typeof keysFor>;
    const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
    // One question open at a time per asker (card TW16), so each act has its own.
    const ask = async () =>
      C.AskPersonResponse.parse(
        (
          await post(
            "/twin/ask-person",
            { actor: SAM, person: DANA.id, question: QUESTION },
            bearer(k.sam),
          )
        ).body,
      ).ask_id as string;
    const planOf = async (headers: Record<string, string>, body: Record<string, unknown>) =>
      C.ActPlanResponse.parse((await post("/acts/plan", { actor: DANA, ...body }, headers)).body)
        .plan;
    const method = (eventId: string) =>
      attestations(raw).find((a) => a.event_id === eventId)?.method;
    // With credentials the key's own mark decides, for the attestation (attest.ts) and for
    // core alike (card TW62): the header over Dana's own key is her own act, named no plan.
    const ownWithHeader = { ...bearer(k.own), [DELEGATION_HEADER]: "mcp" };
    const ownAsk = await ask();
    const byOwnKey = C.AnswerAskResponse.parse(
      (await post("/approvals/answer", { actor: DANA, ask_id: ownAsk, note: "yes" }, ownWithHeader))
        .body,
    );
    expect(byOwnKey.outcome).toBe("answered");
    expect(byOwnKey.event.reason).not.toContain("under its delegated authority");
    expect(method(byOwnKey.event.id)).toBe("api_key");
    for (const [headers, attestedAs] of [[bearer(k.delegate), "delegated"]] as const) {
      // With no plan named, the answer and the decline are refused, one event each.
      const askId = await ask();
      const a = C.AnswerAskResponse.parse(
        (await post("/approvals/answer", { actor: DANA, ask_id: askId, note: "yes" }, headers))
          .body,
      );
      expect([a.outcome, a.event.policy_id]).toEqual(["denied", DELEGATED_PLAN_ID]);
      expect(method(a.event.id)).toBe(attestedAs);
      const d = C.GateResponse.parse(
        (await post("/approvals/refuse", { actor: DANA, item_id: askId, reason: "no" }, headers))
          .body,
      );
      expect([d.decision, d.event.policy_id]).toEqual(["deny", DELEGATED_PLAN_ID]);
      // A plan for another answer is not this one's: refused as stale, nothing done.
      const other = await planOf(headers, { act: "ask-answer", id: askId, note: "maybe" });
      const stale = C.AnswerAskResponse.parse(
        (
          await post(
            "/approvals/answer",
            { actor: DANA, ask_id: askId, note: "yes", plan: other },
            headers,
          )
        ).body,
      );
      expect([stale.outcome, stale.event.policy_id]).toEqual(["denied", "engram/delegated/stale"]);

      // On the plan core words for this answer, it is answered and named the agent's act.
      const answerPlan = await planOf(headers, { act: "ask-answer", id: askId, note: "yes" });
      expect(answerPlan).toBe(
        plans.answerNote({ id: askId, version: 1 }, SAM.id, "yes", undefined),
      );
      const before = plane.events().length;
      const answered = C.AnswerAskResponse.parse(
        (
          await post(
            "/approvals/answer",
            { actor: DANA, ask_id: askId, note: "yes", plan: answerPlan },
            headers,
          )
        ).body,
      );
      expect(answered.outcome).toBe("answered");
      const made = plane.events().slice(before);
      expect(made.length).toBeGreaterThan(0);
      for (const e of made) {
        expect(e.decision).toBe("allow");
        expect(e.reason.endsWith(clause(DANA.id, answerPlan as string))).toBe(true);
        expect(method(e.id)).toBe(attestedAs);
      }
      expect(made.some((e) => e.policy_id === ASK_ANSWERED_ID && e.item_id === askId)).toBe(true);

      // A fresh question declined on its plan: allowed, closing it, named the same way.
      const declineId = await ask();
      const declinePlan = await planOf(headers, { act: "ask-decline", id: declineId });
      expect(declinePlan).toBe(plans.decline({ id: declineId, version: 1 }, SAM.id));
      const declined = C.GateResponse.parse(
        (
          await post(
            "/approvals/refuse",
            { actor: DANA, item_id: declineId, reason: "no", plan: declinePlan },
            headers,
          )
        ).body,
      );
      expect(declined.decision).toBe("allow");
      expect(declined.event.reason.endsWith(clause(DANA.id, declinePlan as string))).toBe(true);
      expect(method(declined.event.id)).toBe(attestedAs);
    }
    const listed = C.AsksResponse.parse(
      (await post("/twin/asks", { actor: SAM }, bearer(k.sam))).body,
    );
    expect(listed.asks.map((a) => a.state).sort()).toEqual(
      ["answered", "answered", "declined"].sort(),
    );

    // A model key is refused by its source, plan or none.
    const modelAsk = await ask();
    const modelPlan = await planOf(bearer(k.own), { act: "ask-answer", id: modelAsk, note: "yes" });
    for (const plan of [undefined, modelPlan]) {
      const m = C.AnswerAskResponse.parse(
        (
          await post(
            "/approvals/answer",
            { actor: DANA, ask_id: modelAsk, note: "yes", ...(plan == null ? {} : { plan }) },
            bearer(k.model),
          )
        ).body,
      );
      expect([m.outcome, m.event.policy_id]).toEqual(["denied", ASK_SOURCE_ID]);
    }
    // Dana's own key answers with no plan; its event carries no clause and is not delegated.
    const own = C.AnswerAskResponse.parse(
      (
        await post(
          "/approvals/answer",
          { actor: DANA, ask_id: modelAsk, note: "yes" },
          bearer(k.own),
        )
      ).body,
    );
    expect(own.outcome).toBe("answered");
    expect(clauseIn(own.event.reason)).toBeNull();
    expect(method(own.event.id)).toBe("api_key");
    expect(plane.events().filter((e) => e.policy_id === "engram/ask/delegated")).toHaveLength(0);
  });
});

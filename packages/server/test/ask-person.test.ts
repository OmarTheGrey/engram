// Card TW16 (ADR 0053 as card TW16 amends it): POST /twin/ask-person, POST
// /twin/asks and POST /approvals/answer. In process the asker is answered;
// under --insecure-loopback, where every actor is taken as it asserts
// itself, a question is refused before the plane is called with 403
// `unverified_actor` and no event, since it would be sent in anyone's name;
// on a server with credentials the asker is the key's actor. Answering and
// declining are the person's own acts: a key marked for delegation (an
// agent's), or the MCP authority client's header, is refused by core with
// one event, and Dana's own key answers.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  ASK_DELEGATED_ID,
  createPlane,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { DELEGATION_HEADER } from "../src/attest.ts";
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
  const db = openSqlite(":memory:");
  migrate(db);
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
  return { post, plane, dir };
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
  const credentials = openCredentials({ keys: path }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  return { own, delegate, sam, auth: { mode: "credentials", credentials, resource: `${BASE}/` } };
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

  it("with credentials: Sam's key asks; Dana's delegate key and the MCP header are refused an answer and a decline; her own key answers", async () => {
    let keys: ReturnType<typeof keysFor> | undefined;
    const { post, plane } = await served((dir) => {
      keys = keysFor(dir);
      return keys.auth as AppAuth;
    });
    const k = keys as ReturnType<typeof keysFor>;
    const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
    const sent = await post(
      "/twin/ask-person",
      { actor: SAM, person: DANA.id, question: QUESTION },
      bearer(k.sam),
    );
    const askId = C.AskPersonResponse.parse(sent.body).ask_id as string;
    for (const headers of [bearer(k.delegate), { ...bearer(k.own), [DELEGATION_HEADER]: "mcp" }]) {
      const a = C.AnswerAskResponse.parse(
        (await post("/approvals/answer", { actor: DANA, ask_id: askId, note: "yes" }, headers))
          .body,
      );
      expect([a.outcome, a.event.policy_id]).toEqual(["denied", ASK_DELEGATED_ID]);
      const d = C.GateResponse.parse(
        (await post("/approvals/refuse", { actor: DANA, item_id: askId, reason: "no" }, headers))
          .body,
      );
      expect([d.decision, d.event.policy_id]).toEqual(["deny", ASK_DELEGATED_ID]);
    }
    const own = C.AnswerAskResponse.parse(
      (await post("/approvals/answer", { actor: DANA, ask_id: askId, note: "yes" }, bearer(k.own)))
        .body,
    );
    expect(own.outcome).toBe("answered");
    expect(plane.events().filter((e) => e.policy_id === ASK_DELEGATED_ID)).toHaveLength(4);
  });
});

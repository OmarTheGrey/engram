// Card TW40 over HTTP (ADR 0052's amendment of 2026-12-05): POST /consent,
// /consent/declare and /consent/withdraw. A person declares an opt-out with
// their own key; an agent with the person's delegate key declares one too,
// as the person's governance act, attested as delegated (the route acts as
// authority), and a covered write by it is refused; the same delegate key's
// withdrawal is the model's (the route acts as content) and is refused;
// the person's own key withdraws it. A list is answered to the person and
// to nobody else, and appends no event.
import { join } from "node:path";
import { CONSENT_DECLARE_ID, CONSENT_ID, CONSENT_OWNER_ID } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { ROUTES } from "../src/routes.ts";
import { attestedWorkspace, DANA, EVE, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const asEve = { id: "person:eve", level: "person", memberships: ["person:eve"] };

type Change = {
  decision: string;
  opt_out: { id: string; topic?: string } | null;
  event: { id: string; decision: string; policy_id: string; reason: string; scope_to: string };
};

async function served() {
  const dir = await tempDir();
  const path = join(dir, "keys.json");
  const personKey = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
  const delegateKey = createKey(path, {
    actor: DANA,
    expires: EXPIRES,
    now: NOW,
    delegate: true,
  }).key;
  const eveKey = createKey(path, { actor: EVE, expires: EXPIRES, now: NOW }).key;
  const creds = openCredentials({ keys: path }, (p) => p);
  if (creds === undefined) throw new Error("no credentials");
  const { raw, workspace } = attestedWorkspace();
  const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
  const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
  const call = async (path: string, key: string, body: unknown) => {
    const r = await app.fetch(
      new Request(`${BASE}/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return { raw, workspace, call, personKey, delegateKey, eveKey };
}

describe("consent over HTTP (card TW40)", () => {
  it("declares as the person's governance act through a delegate key, refuses its covered write and its withdrawal, and lets the person's own key withdraw", async () => {
    const { raw, workspace, call, personKey, delegateKey } = await served();
    const declared = (
      await call("/consent/declare", delegateKey, {
        actor: { ...asDana, source: "user" },
        opt_out: { scope: "person:dana", topic: "salary" },
      })
    ).body as Change;
    expect(declared.decision, declared.event.reason).toBe("allow");
    expect(declared.event.policy_id).toBe(CONSENT_DECLARE_ID);
    expect(attestations(raw).find((a) => a.event_id === declared.event.id)?.method).toBe(
      "delegated",
    );
    const optOut = declared.opt_out?.id as string;

    // The same key's write of covered content is the model's, and refused.
    const written = (
      await call("/items", delegateKey, {
        actor: asDana,
        item: itemFor(1, { content: "Dana's salary review is in March." }),
      })
    ).body as Change;
    expect(written.event).toMatchObject({ decision: "deny", policy_id: CONSENT_ID });
    expect(written.event.reason).toContain(`declared opt-out ${optOut}`);
    expect(written.event.reason.toLowerCase()).not.toContain("salary");

    // Its withdrawal is the model's: an agent never lifts an opt-out.
    const byAgent = (await call("/consent/withdraw", delegateKey, { actor: asDana, id: optOut }))
      .body as Change;
    expect(byAgent.event).toMatchObject({ decision: "deny", policy_id: CONSENT_OWNER_ID });

    const listed = (await call("/consent", personKey, { actor: asDana })).body as {
      answered: boolean;
      declared: { id: string; topic: string; active: boolean }[];
    };
    expect(listed.answered).toBe(true);
    expect(listed.declared).toMatchObject([{ id: optOut, topic: "salary", active: true }]);

    const byPerson = (await call("/consent/withdraw", personKey, { actor: asDana, id: optOut }))
      .body as Change;
    expect(byPerson.decision, byPerson.event.reason).toBe("allow");
    expect(attestations(raw).find((a) => a.event_id === byPerson.event.id)?.method).toBe("api_key");
    expect(workspace.plane.events().filter((e) => e.op === "gate")).toHaveLength(3);
  });

  it("answers a list of another person's scope with nothing, appending no event; refuses a malformed declaration with 400", async () => {
    const { call, personKey, eveKey, workspace } = await served();
    await call("/consent/declare", personKey, {
      actor: asDana,
      opt_out: { scope: "person:dana", topic: "salary" },
    });
    const before = workspace.plane.events().length;
    const eves = (await call("/consent", eveKey, { actor: asEve, scope: "person:dana" })).body as {
      answered: boolean;
      declared: unknown[];
    };
    expect(eves).toMatchObject({ answered: false, declared: [], policy_opt_outs: [] });
    expect(JSON.stringify(eves)).not.toContain("salary");
    expect(workspace.plane.events()).toHaveLength(before);

    const bad = await call("/consent/declare", personKey, {
      actor: asDana,
      opt_out: { scope: "person:dana", topic: "health", except_topics: ["health"] },
    });
    expect(bad.status).toBe(400);
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("places declaring on the authority side and listing and withdrawing on the content side", () => {
    const acts = Object.fromEntries(ROUTES.map((r) => [r.id, r.acts]));
    expect(acts).toMatchObject({
      consent: "content",
      declareConsent: "authority",
      withdrawConsent: "content",
    });
  });
});

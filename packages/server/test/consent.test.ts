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
    // An agent's declaration always ends (card TW40's review, F6).
    const open = (
      await call("/consent/declare", delegateKey, {
        actor: { ...asDana, source: "user" },
        opt_out: { scope: "person:dana", topic: "salary" },
      })
    ).body as Change;
    expect(open.event).toMatchObject({ decision: "deny", policy_id: "engram/consent/agent-bound" });
    const declared = (
      await call("/consent/declare", delegateKey, {
        actor: { ...asDana, source: "user" },
        opt_out: { scope: "person:dana", topic: "salary" },
        for_seconds: 7200,
      })
    ).body as Change;
    // The window is the server's: [NOW, NOW + two hours) (F8).
    expect(declared.opt_out).toMatchObject({ since: NOW, agent: true });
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
      declared: {
        id: string;
        topic: string;
        active: boolean;
        agent: boolean;
        attestation: { delegated: boolean; method: string } | null;
      }[];
    };
    expect(listed.answered).toBe(true);
    // Whose act it was: the agent's, attested as delegated (F6, card TW4).
    expect(listed.declared).toMatchObject([
      { id: optOut, topic: "salary", active: true, agent: true },
    ]);
    expect(listed.declared[0]?.attestation).toMatchObject({ delegated: true, method: "delegated" });
    // The person sees it; the delegate key cannot mark it seen.
    const agentSeen = (await call("/consent/seen", delegateKey, { actor: asDana, id: optOut }))
      .body as Change;
    expect(agentSeen.event).toMatchObject({ decision: "deny", policy_id: CONSENT_OWNER_ID });
    const personSeen = (await call("/consent/seen", personKey, { actor: asDana, id: optOut }))
      .body as Change;
    expect(personSeen.event).toMatchObject({ decision: "allow", policy_id: "engram/consent/seen" });

    const byPerson = (await call("/consent/withdraw", personKey, { actor: asDana, id: optOut }))
      .body as Change;
    expect(byPerson.decision, byPerson.event.reason).toBe("allow");
    expect(attestations(raw).find((a) => a.event_id === byPerson.event.id)?.method).toBe("api_key");
    expect(workspace.plane.events().filter((e) => e.op === "gate")).toHaveLength(6);
  });

  it("heads the person's own twin profile with an agent's unseen opt-out of every write, and no one else's (F6)", async () => {
    const { call, personKey, delegateKey, eveKey } = await served();
    const every = (
      await call("/consent/declare", delegateKey, {
        actor: { ...asDana, source: "user" },
        opt_out: { scope: "person:dana" },
        for_seconds: 3600,
      })
    ).body as Change;
    expect(every.decision, every.event.reason).toBe("allow");
    const profile = async (key: string, actor: typeof asDana) =>
      (await call("/twin/profile", key, { actor, person: "person:dana" })).body as {
        consent_notices?: number;
      };
    expect((await profile(personKey, asDana)).consent_notices).toBe(1);
    // A colleague's view of dana's profile carries no notice.
    expect("consent_notices" in (await profile(eveKey, asEve))).toBe(false);
    await call("/consent/seen", personKey, { actor: asDana, id: every.opt_out?.id });
    expect("consent_notices" in (await profile(personKey, asDana))).toBe(false);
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

  it("places declaring on the authority side and listing, withdrawing and seeing on the content side", () => {
    const acts = Object.fromEntries(ROUTES.map((r) => [r.id, r.acts]));
    expect(acts).toMatchObject({
      consent: "content",
      declareConsent: "authority",
      withdrawConsent: "content",
      seeConsent: "content",
    });
  });

  it("puts the exporter's own declarations in its bundle, version 3, and in its subject export's report; never in anyone else's (F9)", async () => {
    const { call, personKey, eveKey } = await served();
    const before = (await call("/export", personKey, { actor: asDana })).body as {
      version: number;
      consent?: unknown;
    };
    expect(before.version).toBe(2);
    expect(before.consent).toBeUndefined();
    await call("/consent/declare", personKey, {
      actor: asDana,
      opt_out: { scope: "person:dana", topic: "salary" },
    });
    const mine = (await call("/export", personKey, { actor: asDana })).body as {
      version: number;
      consent: { topic: string; agent: boolean }[];
    };
    expect(mine.version).toBe(3);
    expect(mine.consent).toMatchObject([{ topic: "salary", agent: false }]);
    const eves = (await call("/export", eveKey, { actor: asEve })).body as {
      version: number;
      consent?: unknown;
    };
    expect(eves.version).toBe(2);
    expect(JSON.stringify(eves)).not.toContain("salary");
    const subject = (
      await call("/export/subject", personKey, { actor: asDana, subject: "person:dana" })
    ).body as { report: { consent?: { declared: number; by_agent: number } } };
    expect(subject.report.consent).toEqual({ declared: 1, by_agent: 0 });
  });
});

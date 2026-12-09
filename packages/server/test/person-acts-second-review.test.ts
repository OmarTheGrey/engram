// Card TW62's second review over HTTP, test first. A: a twin's ask made with
// a key an agent made for its person stays on the owner's record (card TW14)
// and answerable (card TW17), its read's counts parsed. C: a second agent
// seen mark of an agent's declaration (card TW40) is refused, through
// /consent/seen and /notices/seen alike. E: /viewer says a key was made by an
// agent for its person.
import { join } from "node:path";
import { CONSENT_SEEN_ID, parseReadReason, plans, readAskedOf } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { attestedWorkspace, DANA, EVE, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const asEve = { id: "person:eve", level: "person", memberships: ["person:eve"] };
type Event = { id: string; decision: string; policy_id: string; reason: string; op: string };

async function served() {
  const dir = await tempDir();
  const path = join(dir, "keys.json");
  const danaKey = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
  const eveKey = createKey(path, { actor: EVE, expires: EXPIRES, now: NOW }).key;
  const delegateKey = createKey(path, {
    actor: DANA,
    expires: EXPIRES,
    now: NOW,
    delegate: true,
  }).key;
  const mintPlan = plans.key("person:dana", "user", EXPIRES);
  const minted = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW, minted: mintPlan });
  const creds = openCredentials({ keys: path }, (p) => p);
  if (creds === undefined) throw new Error("no credentials");
  const { workspace } = attestedWorkspace();
  const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
  const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
  const call = async (route: string, key: string, body?: unknown) => {
    const r = await app.fetch(
      new Request(`${BASE}/api/v1${route}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return (await r.json()) as Record<string, unknown>;
  };
  return { call, workspace, danaKey, eveKey, delegateKey, minted: minted.key, mintPlan };
}

describe("card TW62's second review over HTTP", () => {
  it("finding A: a minted key's twin ask is on the owner's record, answerable, and its counts parse", async () => {
    const s = await served();
    const shared = itemFor(61, {
      scope: "person:eve",
      owner: "person:eve",
      content: "the deploy freeze starts on 20 December",
      grants: [
        { to: "person:dana", class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" },
      ],
    });
    const written = (await s.call("/items", s.eveKey, { actor: asEve, item: shared })) as {
      event: Event;
    };
    expect(written.event.decision, written.event.reason).toBe("allow");
    const question = "When is the deploy freeze?";
    const own = (await s.call("/twin/ask", s.danaKey, {
      actor: asDana,
      person: "person:eve",
      question,
    })) as { evidence: { read_id: string } };
    const viaKey = (await s.call("/twin/ask", s.minted, {
      actor: asDana,
      person: "person:eve",
      question,
    })) as { evidence: { read_id: string } };
    const readEvent = s.workspace.plane
      .events()
      .find((e) => e.id === viaKey.evidence.read_id) as Event;
    expect(readEvent.op).toBe("read");
    expect(parseReadReason(readEvent.reason)).not.toBeNull();
    expect(readAskedOf(readEvent as never)).toBe("person:eve");
    // Eve's own record lists both asks.
    const record = (await s.call("/twin/disclosures", s.eveKey, { actor: asEve })) as {
      entries: { kind: string; reader: string }[];
    };
    expect(record.entries.filter((e) => e.kind === "ask").map((e) => e.reader)).toEqual([
      "person:dana",
      "person:dana",
    ]);
    // Eve's responder may answer it (card TW17).
    const evidence = (await s.call("/twin/answer/evidence", s.eveKey, {
      actor: { ...asEve, source: "model" },
      read_id: viaKey.evidence.read_id,
      question,
    })) as { answered: boolean };
    expect(evidence.answered).toBe(true);
    expect(own.evidence.read_id).not.toBe(viaKey.evidence.read_id);
  });

  it("finding C: a second agent seen mark of an agent's declaration is refused through either route", async () => {
    const s = await served();
    const declared = (await s.call("/consent/declare", s.delegateKey, {
      actor: { ...asDana, source: "user" },
      opt_out: { scope: "person:dana", source: "document" },
      for_seconds: 7200,
    })) as { decision: string; opt_out: { id: string } };
    expect(declared.decision).toBe("allow");
    const id = declared.opt_out.id;
    const plan = (
      (await s.call("/acts/plan", s.delegateKey, { actor: asDana, act: "consent-seen", id })) as {
        plan: string;
      }
    ).plan;
    const first = (await s.call("/consent/seen", s.delegateKey, { actor: asDana, id, plan })) as {
      event: Event;
    };
    expect([first.event.decision, first.event.policy_id]).toEqual(["allow", CONSENT_SEEN_ID]);
    const again = (await s.call("/consent/seen", s.delegateKey, { actor: asDana, id, plan })) as {
      event: Event;
    };
    expect(again.event.decision).toBe("deny");
    const viaNotice = (await s.call("/notices/seen", s.delegateKey, {
      actor: asDana,
      id,
      plan,
    })) as { event: Event };
    expect(viaNotice.event.decision).toBe("deny");
  });

  it("finding E: /viewer says a key was made by an agent for its person", async () => {
    const s = await served();
    expect(await s.call("/viewer", s.minted)).toMatchObject({
      credential: true,
      delegate: false,
      minted: true,
    });
    expect(await s.call("/viewer", s.delegateKey)).toMatchObject({ delegate: true, minted: false });
    expect(await s.call("/viewer", s.danaKey)).toMatchObject({ delegate: false, minted: false });
  });
});

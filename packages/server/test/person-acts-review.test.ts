// Card TW62's review over HTTP. Finding 1: a key an agent made for its
// person (engram key create --minted-plan, the MCP key tool) outranks the
// agent, so every act made with it is the agent's: attested delegated, each
// allowed event's reason ending with the clause naming the plan the key was
// made on, so its uses gather on the key's notice; and the key may not mark
// its own notice seen (engram/notice/own-key). Finding 3: a notice an agent
// marked seen stays listed, as seen by the agent, until the person's own
// mark. Finding 4: over HTTP an `asked` in the body is the calling surface's
// claim and is worded as one; only the in-process MCP session's own record
// is worded as the person's acceptance. Finding 7: a key's record names a key
// the server's key file holds as described; any other id is refused
// (engram/key/unknown), and under the waiver, with no key file, every record is.
import { join } from "node:path";
import {
  clause,
  clauseIn,
  KEY_MINTED_ID,
  KEY_UNKNOWN_ID,
  NOTICE_OWN_KEY_ID,
  NOTICE_SEEN_ID,
  plans,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations, DELEGATION_HEADER } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { attestedWorkspace, DANA, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };

type Event = { id: string; decision: string; policy_id: string; reason: string };
type Notice = {
  id: string;
  act: string;
  plan: string | null;
  events: number;
  seen_by_agent: unknown;
};

async function served(auth: "credentials" | "waiver" | "in-process") {
  const dir = await tempDir();
  const path = join(dir, "keys.json");
  const personKey = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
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
  const { raw, workspace } = attestedWorkspace();
  const mode: AppAuth | undefined =
    auth === "credentials"
      ? { mode: "credentials", credentials: creds, resource: BASE }
      : auth === "waiver"
        ? { mode: "insecure-loopback" }
        : undefined;
  const app = createApp(workspace, {
    port: PORT,
    now: () => NOW,
    ...(mode === undefined ? {} : { auth: mode }),
  });
  const call = async (route: string, key: string | null, body: unknown) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    // A key; null, the MCP authority client's header in process; "", neither.
    if (key) headers.authorization = `Bearer ${key}`;
    else if (key === null) headers[DELEGATION_HEADER] = "mcp";
    const r = await app.fetch(
      new Request(`${BASE}/api/v1${route}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  const method = (eventId: string) => attestations(raw).find((a) => a.event_id === eventId)?.method;
  const keyOf = (r: typeof minted.record) => ({
    id: r.id,
    actor: r.actor.id,
    source: r.actor.source,
    expires: r.expires,
  });
  return { call, method, personKey, delegateKey, minted, mintPlan, keyOf, path };
}

describe("card TW62's review over HTTP", () => {
  it("finding 7: a key's record names a key the server's key file holds as described; finding 1: a minted key's acts are the agent's, on its notice, which it may not mark seen", async () => {
    const s = await served("credentials");
    const { call, method } = s;
    const key = s.keyOf(s.minted.record);

    // An id in no key file, or the key described otherwise: refused, nothing recorded.
    for (const k of [
      { ...key, id: "egk_in_no_file" },
      { ...key, expires: "2026-12-30T12:00:00.000Z" },
    ]) {
      const r = (
        await call("/keys/record", s.delegateKey, {
          actor: asDana,
          key: k,
          plan: plans.key(k.actor, k.source, k.expires),
        })
      ).body as { event: Event };
      expect([r.event.decision, r.event.policy_id]).toEqual(["deny", KEY_UNKNOWN_ID]);
    }
    // The person's own key not made on a plan: an agent's record of it is refused.
    const plain = s.keyOf(createKey(s.path, { actor: DANA, expires: EXPIRES, now: NOW }).record);
    const unmarked = (
      await call("/keys/record", s.delegateKey, { actor: asDana, key: plain, plan: s.mintPlan })
    ).body as { event: Event };
    expect(unmarked.event.policy_id).toBe(KEY_UNKNOWN_ID);
    // The key made on its plan: recorded, the agent's act.
    const recorded = (
      await call("/keys/record", s.delegateKey, { actor: asDana, key, plan: s.mintPlan })
    ).body as { event: Event };
    expect([recorded.event.decision, recorded.event.policy_id]).toEqual(["allow", KEY_MINTED_ID]);
    expect(method(recorded.event.id)).toBe("delegated");

    // The minted key's own write: attested delegated, its reason naming the key's plan.
    const written = (
      await call("/items", s.minted.key, { actor: { ...asDana, source: "user" }, item: itemFor(1) })
    ).body as { event: Event };
    expect(written.event.decision, written.event.reason).toBe("allow");
    expect(written.event.reason.endsWith(clause("person:dana", s.mintPlan))).toBe(true);
    expect(method(written.event.id)).toBe("delegated");

    // The key's notice gathers its record and its use.
    const listed = (await call("/notices", s.personKey, { actor: asDana })).body as {
      notices: Notice[];
    };
    const keyNotice = listed.notices.find((n) => n.plan === s.mintPlan) as Notice;
    expect(keyNotice).toMatchObject({ act: "key", seen_by_agent: null });
    expect(keyNotice.events).toBeGreaterThanOrEqual(2);

    // The minted key may not mark its own notice seen; a delegate key may, and it stays listed.
    const own = (
      await call("/notices/seen", s.minted.key, {
        actor: asDana,
        id: keyNotice.id,
        plan: plans.noticeSeen(keyNotice.id),
      })
    ).body as { event: Event };
    expect([own.event.decision, own.event.policy_id]).toEqual(["deny", NOTICE_OWN_KEY_ID]);
    const byAgent = (
      await call("/notices/seen", s.delegateKey, {
        actor: asDana,
        id: keyNotice.id,
        plan: plans.noticeSeen(keyNotice.id),
      })
    ).body as { event: Event };
    expect([byAgent.event.decision, byAgent.event.policy_id]).toEqual(["allow", NOTICE_SEEN_ID]);
    const still = (await call("/notices", s.personKey, { actor: asDana })).body as {
      notices: Notice[];
    };
    expect(still.notices.find((n) => n.id === keyNotice.id)?.seen_by_agent).not.toBeNull();
    // The person's own mark ends it; the key's next use is a new notice.
    const byPerson = (await call("/notices/seen", s.personKey, { actor: asDana, id: keyNotice.id }))
      .body as { event: Event };
    expect(byPerson.event.decision).toBe("allow");
    expect(
      ((await call("/notices", s.personKey, { actor: asDana })).body as { notices: Notice[] })
        .notices,
    ).toEqual([]);
    await call("/items", s.minted.key, { actor: { ...asDana, source: "user" }, item: itemFor(2) });
    const again = (await call("/notices", s.personKey, { actor: asDana })).body as {
      notices: Notice[];
    };
    expect(again.notices.map((n) => [n.act, n.plan])).toEqual([["key", s.mintPlan]]);
  });

  it("finding 4: an asked over HTTP is the surface's claim; in process it is the person's acceptance", async () => {
    for (const where of ["credentials", "in-process"] as const) {
      const s = await served(where);
      const agent = where === "credentials" ? s.delegateKey : null;
      const person = where === "credentials" ? s.personKey : null;
      const body = { actor: { ...asDana, source: "user" } };
      const paused = (await s.call("/pause", person ?? "", body)).body as { decision: string };
      expect(paused.decision).toBe("allow");
      const plan = (
        (await s.call("/acts/plan", agent, { ...body, act: "withhold-resume" })).body as {
          plan: string;
        }
      ).plan;
      const resumed = (await s.call("/resume", agent, { ...body, plan, asked: "elicitation" }))
        .body as { event: Event };
      expect(resumed.event.decision, resumed.event.reason).toBe("allow");
      const parsed = clauseIn(resumed.event.reason);
      if (where === "credentials") {
        expect(parsed).toMatchObject({ plan, asked: false, claimed: true });
        expect(resumed.event.reason).toContain(
          "which the calling surface says the person accepted",
        );
      } else {
        expect(parsed).toMatchObject({ plan, asked: true, claimed: false });
      }
    }
  });

  it("finding 7: under the waiver no key file decides, so every key record is refused", async () => {
    const s = await served("waiver");
    const key = s.keyOf(s.minted.record);
    const r = await s.call("/keys/record", null, {
      actor: { ...asDana, source: "user" },
      key,
      plan: s.mintPlan,
      keys_file: s.path,
    });
    expect((r.body as { event: Event }).event.policy_id).toBe(KEY_UNKNOWN_ID);
  });
});

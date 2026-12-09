// Card TW11 over HTTP (ADR 0069): POST /withhold, /withhold/release, /pause,
// /resume and /withholds. Dana grants Eve an item; an agent with Dana's
// delegate key withholds it for her, as her governance act attested as
// delegated (the route acts as authority), within its bound with no plan;
// Eve's read then answers as for an item never granted to her. Since card
// TW62 every one of these routes acts as authority: the same delegate key
// releases and resumes for Dana, and withholds or pauses beyond its bound
// (no end, a sensitive level), each only on the plan POST /acts/plan words
// for its subject as it stands (none is refused under engram/delegated/plan,
// a beyond-bound act with none under engram/withhold/agent-bound as before),
// each allowed event attested delegated and its reason ending with the
// clause that names it the agent's act. Dana's own key lifts with no plan, as
// before. A list is answered to Dana and holds nothing for Eve.
import { join } from "node:path";
import {
  clause,
  clauseIn,
  DELEGATED_PLAN_ID,
  plans,
  WITHHOLD_AGENT_BOUND_ID,
  WITHHOLD_SET_ID,
} from "@engram/core";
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
const KIM = { ...EVE, id: "person:kim", memberships: ["person:kim", "team:platform"] };
const asKim = { id: KIM.id, level: "person", memberships: KIM.memberships };

type Change = {
  decision: string;
  withhold: { id: string; agent: boolean; until?: string } | null;
  event: { id: string; decision: string; policy_id: string; reason: string; scope_to: null };
};
type Read = { items: { id: string }[]; filtered: number; event: { reason: string } };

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
  // Kim shares Dana's team, and reads its items by membership (TW11's review, F2).
  const kimKey = createKey(path, { actor: KIM, expires: EXPIRES, now: NOW }).key;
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
  // Dana's two items, the first granted to Eve.
  const granted = itemFor(1, { content: "Dana's travel plan" });
  const other = itemFor(2, { content: "Dana's other note" });
  for (const item of [granted, other])
    expect((await call("/items", personKey, { actor: asDana, item })).status).toBe(200);
  const grant = await call("/grants", personKey, {
    actor: asDana,
    item_id: granted.id,
    add: [{ to: "person:eve", class: "semantic", mode: "read", expires: EXPIRES }],
  });
  expect((grant.body as { decision: string }).decision).toBe("allow");
  return {
    raw,
    workspace,
    call,
    personKey,
    delegateKey,
    eveKey,
    kimKey,
    granted: granted.id as string,
  };
}

describe("withhold and pause over HTTP (card TW11)", () => {
  it("lets a delegate key withhold for its person with an end, keeps the item from a grantee, releases it only on a plan, and withholds beyond its bound only on one", async () => {
    const { raw, call, personKey, delegateKey, eveKey, granted } = await served();
    const method = (eventId: string) =>
      attestations(raw).find((a) => a.event_id === eventId)?.method;
    const planOf = async (body: Record<string, unknown>) =>
      (
        (await call("/acts/plan", delegateKey, { actor: asDana, ...body })).body as {
          plan: string | null;
        }
      ).plan;
    const before = (await call(`/read/${granted}`, eveKey, { actor: asEve })).body as Read;
    expect(before.items.map((i) => i.id)).toEqual([granted]);

    const open = (await call("/withhold", delegateKey, { actor: asDana, item_id: granted }))
      .body as Change;
    expect(open.event).toMatchObject({ decision: "deny", policy_id: WITHHOLD_AGENT_BOUND_ID });
    // Within the bound no plan is asked.
    expect(await planOf({ act: "withhold-set", item_id: granted, for_seconds: 7200 })).toBeNull();
    const held = (
      await call("/withhold", delegateKey, { actor: asDana, item_id: granted, for_seconds: 7200 })
    ).body as Change;
    expect(held.decision, held.event.reason).toBe("allow");
    expect(held.event).toMatchObject({ policy_id: WITHHOLD_SET_ID, scope_to: null });
    expect(clauseIn(held.event.reason)).toBeNull();
    expect(held.withhold).toMatchObject({ agent: true, until: "2026-10-29T14:00:00.000Z" });
    expect(method(held.event.id)).toBe("delegated");

    // Eve, a grantee, reads it as an id the log never held.
    const byId = (await call(`/read/${granted}`, eveKey, { actor: asEve })).body as Read;
    const none = (
      await call("/read/01920000-0000-7000-8000-000000000999", eveKey, { actor: asEve })
    ).body as Read;
    expect(byId.items).toEqual([]);
    expect(byId.filtered).toBe(none.filtered);
    expect(byId.event.reason).toBe(
      none.event.reason.replace("01920000-0000-7000-8000-000000000999", granted),
    );
    // Dana reads it.
    const own = (await call(`/read/${granted}`, personKey, { actor: asDana })).body as Read;
    expect(own.items.map((i) => i.id)).toEqual([granted]);

    // The delegate key's release: no plan, refused; on the plan of the withhold as it stands, allowed.
    const id = held.withhold?.id as string;
    const byAgent = (await call("/withhold/release", delegateKey, { actor: asDana, id }))
      .body as Change;
    expect(byAgent.event).toMatchObject({ decision: "deny", policy_id: DELEGATED_PLAN_ID });
    expect(method(byAgent.event.id)).toBe("delegated");
    const releasePlan = (await planOf({ act: "withhold-release", id })) as string;
    expect(releasePlan).toMatch(
      new RegExp(`^release withhold ${id} of person:dana, set at seq \\d+$`),
    );
    const released = (
      await call("/withhold/release", delegateKey, { actor: asDana, id, plan: releasePlan })
    ).body as Change;
    expect(released.decision, released.event.reason).toBe("allow");
    expect(released.event.reason.endsWith(clause("person:dana", releasePlan))).toBe(true);
    expect(method(released.event.id)).toBe("delegated");
    const after = (await call(`/read/${granted}`, eveKey, { actor: asEve })).body as Read;
    expect(after.items.map((i) => i.id)).toEqual([granted]);

    // Beyond its bound (sensitive, which has no end): refused with no plan, allowed on its plan.
    const sensitive = { actor: asDana, item_id: granted, level: "sensitive" };
    const unplanned = (await call("/withhold", delegateKey, sensitive)).body as Change;
    expect(unplanned.event).toMatchObject({ decision: "deny", policy_id: WITHHOLD_AGENT_BOUND_ID });
    const setPlan = (await planOf({
      act: "withhold-set",
      item_id: granted,
      level: "sensitive",
    })) as string;
    expect(setPlan).toBe(
      plans.withhold("person:dana", `item ${granted}`, "sensitive", "with no end"),
    );
    const beyond = (await call("/withhold", delegateKey, { ...sensitive, plan: setPlan }))
      .body as Change;
    expect(beyond.decision, beyond.event.reason).toBe("allow");
    expect(beyond.event.reason.endsWith(clause("person:dana", setPlan))).toBe(true);
    expect(method(beyond.event.id)).toBe("delegated");
    expect(((await call(`/read/${granted}`, eveKey, { actor: asEve })).body as Read).items).toEqual(
      [],
    );
    // Dana's own key lifts it with no plan: no clause, attested by her key.
    const byPerson = (
      await call("/withhold/release", personKey, { actor: asDana, id: beyond.withhold?.id })
    ).body as Change;
    expect(byPerson.decision, byPerson.event.reason).toBe("allow");
    expect(clauseIn(byPerson.event.reason)).toBeNull();
    expect(method(byPerson.event.id)).toBe("api_key");
    expect(
      ((await call(`/read/${granted}`, eveKey, { actor: asEve })).body as Read).items.map(
        (i) => i.id,
      ),
    ).toEqual([granted]);
  });

  it("pauses through a delegate key with an end; it resumes only on a plan, and pauses with no end only on one; the person's own key resumes with none", async () => {
    const { raw, call, personKey, delegateKey, eveKey } = await served();
    const method = (eventId: string) =>
      attestations(raw).find((a) => a.event_id === eventId)?.method;
    const planOf = async (body: Record<string, unknown>) =>
      (
        (await call("/acts/plan", delegateKey, { actor: asDana, ...body })).body as {
          plan: string | null;
        }
      ).plan;
    const paused = (await call("/pause", delegateKey, { actor: asDana, for_seconds: 3600 }))
      .body as Change;
    expect(paused.decision, paused.event.reason).toBe("allow");
    const eves = (await call("/read", eveKey, { actor: asEve })).body as Read;
    expect(eves.items).toEqual([]);
    const byAgent = (await call("/resume", delegateKey, { actor: asDana })).body as Change;
    expect(byAgent.event).toMatchObject({ decision: "deny", policy_id: DELEGATED_PLAN_ID });
    const listed = (await call("/withholds", personKey, { actor: asDana })).body as {
      paused: boolean;
      withholds: { target: string; agent: boolean; attestation: { method: string } | null }[];
    };
    expect(listed.paused).toBe(true);
    expect(listed.withholds).toMatchObject([{ target: "pause", agent: true }]);
    expect(listed.withholds[0]?.attestation).toMatchObject({ method: "delegated" });
    // The delegate key's list is answered too: the route is on the authority side.
    expect((await call("/withholds", delegateKey, { actor: asDana })).body).toMatchObject({
      answered: true,
      paused: true,
    });
    // Eve's list is of her own scope: nothing of Dana's.
    const evesList = (await call("/withholds", eveKey, { actor: asEve })).body;
    expect(evesList).toMatchObject({ answered: true, paused: false, withholds: [] });
    expect(JSON.stringify(evesList)).not.toContain("person:dana");

    const resumePlan = (await planOf({ act: "withhold-resume" })) as string;
    expect(resumePlan).toMatch(/^resume the twin of person:dana: lift pause \S+, set at seq \d+$/);
    const resumed = (await call("/resume", delegateKey, { actor: asDana, plan: resumePlan }))
      .body as Change;
    expect(resumed.decision, resumed.event.reason).toBe("allow");
    expect(resumed.event.reason.endsWith(clause("person:dana", resumePlan))).toBe(true);
    expect(method(resumed.event.id)).toBe("delegated");
    expect(((await call("/read", eveKey, { actor: asEve })).body as Read).items).toHaveLength(1);

    // A pause with no end is beyond the agent's bound: refused with no plan, allowed on its plan.
    const unplanned = (await call("/pause", delegateKey, { actor: asDana })).body as Change;
    expect(unplanned.event).toMatchObject({ decision: "deny", policy_id: WITHHOLD_AGENT_BOUND_ID });
    const pausePlan = (await planOf({ act: "withhold-pause" })) as string;
    expect(pausePlan).toBe(plans.pause("person:dana", "with no end"));
    const endless = (await call("/pause", delegateKey, { actor: asDana, plan: pausePlan }))
      .body as Change;
    expect(endless.decision, endless.event.reason).toBe("allow");
    expect(endless.event.reason.endsWith(clause("person:dana", pausePlan))).toBe(true);
    expect(method(endless.event.id)).toBe("delegated");
    expect(((await call("/read", eveKey, { actor: asEve })).body as Read).items).toEqual([]);
    const byPerson = (await call("/resume", personKey, { actor: asDana })).body as Change;
    expect(byPerson.decision, byPerson.event.reason).toBe("allow");
    expect(clauseIn(byPerson.event.reason)).toBeNull();
    expect(method(byPerson.event.id)).toBe("api_key");
    expect(((await call("/read", eveKey, { actor: asEve })).body as Read).items).toHaveLength(1);
  });

  it("POST /twin/ask (card TW13): a withheld item is no evidence, and a paused twin refuses as for a person the log never held", async () => {
    const { call, personKey, eveKey, granted } = await served();
    const ask = async (person: string) =>
      (await call("/twin/ask", eveKey, { actor: asEve, person, question: "travel plan" })).body as {
        evidence: { outcome: string; items: { item_id: string }[] };
        event: { reason: string };
      };
    expect((await ask("person:dana")).evidence.items.map((i) => i.item_id)).toEqual([granted]);
    await call("/withhold", personKey, { actor: asDana, item_id: granted, for_seconds: 3600 });
    const withheld = await ask("person:dana");
    const none = await ask("person:nobody");
    // The same answer, but the person named and the read event's own id and seq.
    const neutral = (b: object, person: string) =>
      JSON.parse(
        JSON.stringify(b)
          .replaceAll(person, "<person>")
          // Card TW15's label (wired in by card TW17) names the person by id without person:.
          .replaceAll(person.replace(/^person:/, ""), "<person>")
          .replace(/"(id|seq|read_id)":("[^"]*"|\d+)/g, '"$1":0'),
      );
    expect(withheld.evidence.outcome).toBe("refused");
    expect(neutral(withheld, "person:dana")).toEqual(neutral(none, "person:nobody"));
    await call("/withhold/release", personKey, {
      actor: asDana,
      id: (
        (await call("/withholds", personKey, { actor: asDana })).body.withholds as { id: string }[]
      )[0]?.id,
    });
    await call("/pause", personKey, { actor: asDana });
    const paused = await ask("person:dana");
    expect(neutral(paused, "person:dana")).toEqual(
      neutral(await ask("person:nobody"), "person:nobody"),
    );
  });

  it("POST /twin/ask (TW11's review, F2): a paused twin answers from no scope, an active team item of the person's included", async () => {
    const { call, personKey, kimKey } = await served();
    const team = itemFor(3, { scope: "team:platform", content: "Dana's team ships on Fridays" });
    const wrote = await call("/items", personKey, {
      actor: { ...asDana, memberships: ["person:dana", "team:platform"] },
      item: team,
    });
    expect((wrote.body as { item: { status: string } }).item.status).toBe("active");
    const ask = async (person: string) =>
      (await call("/twin/ask", kimKey, { actor: asKim, person, question: "team ships Fridays" }))
        .body as { evidence: { outcome: string; items: { item_id: string }[] } };
    expect((await ask("person:dana")).evidence.items.map((i) => i.item_id)).toEqual([team.id]);
    const paused = (await call("/pause", personKey, { actor: asDana })).body as Change;
    expect(paused.decision, paused.event.reason).toBe("allow");
    const neutral = (b: object, person: string) =>
      JSON.parse(
        JSON.stringify(b)
          .replaceAll(person, "<person>")
          // Card TW15's label (wired in by card TW17) names the person by id without person:.
          .replaceAll(person.replace(/^person:/, ""), "<person>")
          .replace(/"(id|seq|read_id)":("[^"]*"|\d+)/g, '"$1":0'),
      );
    const asked = await ask("person:dana");
    expect(asked.evidence.outcome).toBe("refused");
    expect(neutral(asked, "person:dana")).toEqual(
      neutral(await ask("person:nobody"), "person:nobody"),
    );
    // The team item itself stays Kim's to read: the pause is the twin's.
    const read = (await call(`/read/${team.id}`, kimKey, { actor: asKim })).body as Read;
    expect(read.items.map((i) => i.id)).toEqual([team.id]);
    await call("/resume", personKey, { actor: asDana });
    expect((await ask("person:dana")).evidence.items.map((i) => i.item_id)).toEqual([team.id]);
  });

  it("refuses a malformed withhold with 400 and appends nothing", async () => {
    const { call, personKey, workspace, granted } = await served();
    const before = workspace.plane.events().length;
    for (const body of [
      { actor: asDana },
      { actor: asDana, item_id: granted, facet: "expertise" },
      { actor: asDana, item_id: granted, level: "public" },
      { actor: asDana, item_id: granted, level: "sensitive", for_seconds: 600 },
      { actor: asDana, facet: "hobbies" },
    ])
      expect((await call("/withhold", personKey, body)).status, JSON.stringify(body)).toBe(400);
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("places withholding, pausing, listing, releasing and resuming on the authority side (card TW62)", () => {
    const acts = Object.fromEntries(ROUTES.map((r) => [r.id, r.acts]));
    expect(acts).toMatchObject({
      withhold: "authority",
      pause: "authority",
      releaseWithhold: "authority",
      resume: "authority",
      withholds: "authority",
    });
  });
});

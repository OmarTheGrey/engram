// Card TW8 over HTTP (ADR 0063 decision 5, ADR 0067): POST /twin/confirm and
// /twin/confirm/check on a served workspace with credentials, under the twin
// profile. Whether an act is delegated is the server's to say, from the
// credential (a key marked for delegation), never the body's: the route
// stands on the authority side, so the delegate key's call reaches core as
// the person with `delegated` set. Since card TW62 the policy's
// confirmation.delegated absent is open, as `on` is: the delegate key
// confirms for Dana on the plan POST /acts/plan words for the guess as it
// stands (none is refused under engram/delegated/plan), attested delegated
// and its reason ending with the clause that names it the agent's act;
// `off` closes it (engram/confirm/delegated). A model key's call is refused
// by its source under every policy. Dana's own key confirms with no plan,
// and a statement can then be granted.
//
// The probe (the card's brief): an agent holding Dana's delegate key or a
// model key cannot reach a grantable statement of her guess's words by any
// route it may call, the confirm route included: a rewrite of the guess, a
// new item under a new id with or without lineage to it, a keyed fact, an
// owner acceptance, a grant, a confirmation and its check. After every
// attempt no active item holding those words is more trusted than `model`,
// and Sam, to whom every attempt tries to grant it, reads nothing.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  CONFIRM_DELEGATED_ID,
  CONFIRM_SOURCE_ID,
  clause,
  clauseIn,
  currentItems,
  DELEGATED_PLAN_ID,
  DELEGATED_STALE_ID,
  type MemoryItem,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
  plans,
  wordsContentHash,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations, attestingDb } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { workspaceOf } from "../src/workspace.ts";
import { DANA, tempDir } from "./auth-helpers.ts";
import { BASE, id, NOW, PORT } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const EXPIRES = "2026-12-29T12:00:00.000Z";
const SAM = { id: "person:sam", level: "person" as const, memberships: ["person:sam"] };
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const toSam = { to: SAM.id, class: "semantic" as const, mode: "read" as const, expires: EXPIRES };
const WORDS = "Dana prefers written updates to meetings.";

const guessItem = (n: number, over: Partial<MemoryItem> = {}) => ({
  id: id(n),
  class: "semantic",
  scope: "person:dana",
  owner: "person:dana",
  content: WORDS,
  provenance: {
    kind: "user",
    ref: "probe",
    hash: `sha256:${"0".repeat(64)}`,
    actor: "person:dana",
  },
  confidence: 0.9,
  valid_from: "2026-10-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
  ...over,
});

type Answer = { status: number; body: Record<string, unknown> };

async function served(policy: Policy = TWIN) {
  const dir = await tempDir();
  const path = join(dir, "keys.json");
  const person = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
  const delegate = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW, delegate: true }).key;
  const model = createKey(path, {
    actor: { ...DANA, source: "model" },
    expires: EXPIRES,
    now: NOW,
  }).key;
  const sam = createKey(path, {
    actor: { ...SAM, source: "user" },
    expires: EXPIRES,
    now: NOW,
  }).key;
  const creds = openCredentials({ keys: path }, (p) => p);
  if (creds === undefined) throw new Error("no credentials");
  const raw = openSqlite(":memory:");
  migrate(raw);
  let n = 0;
  const adapter = createFakeAdapter();
  const workspace = workspaceOf({
    db: attestingDb(raw),
    adapter,
    policy,
    newId: () => id(1000 + ++n),
  });
  const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
  const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
  const call = async (route: string, key: string, body: unknown): Promise<Answer> => {
    const r = await app.fetch(
      new Request(`${BASE}/api/v1${route}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  // The agent's guess: written with the model key, so recorded model.
  const g = await call("/items", model, { actor: asDana, item: guessItem(1) });
  expect((g.body.item as MemoryItem).provenance.kind).toBe("model");
  return { raw, call, keys: { person, delegate, model, sam } };
}

const ev = (a: Answer) =>
  a.body.event as { id: string; policy_id: string; decision: string; reason: string };

describe("POST /twin/confirm (card TW8)", () => {
  it("absent is open (card TW62): the delegate key confirms only on its plan, attested delegated and named the agent's act; the model key is refused by its source", async () => {
    const { raw, call, keys } = await served();
    const method = (a: Answer) => attestations(raw).find((r) => r.event_id === ev(a).id)?.method;
    const byDelegate = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
    });
    expect(byDelegate.status).toBe(200);
    expect(ev(byDelegate)).toMatchObject({ decision: "deny", policy_id: DELEGATED_PLAN_ID });
    // Attested as delegated: whose act it was is on the record, refused or not.
    expect(method(byDelegate)).toBe("delegated");
    const byModel = await call("/twin/confirm", keys.model, { actor: asDana, item_id: id(1) });
    expect(ev(byModel)).toMatchObject({ decision: "deny", policy_id: CONFIRM_SOURCE_ID });
    // The body cannot claim the person's act: a source it sends is the credential's.
    const claimed = await call("/twin/confirm", keys.model, {
      actor: { ...asDana, source: "user" },
      item_id: id(1),
    });
    expect([200, 403]).toContain(claimed.status);
    if (claimed.status === 200) expect(ev(claimed).decision).toBe("deny");
    const check = await call("/twin/confirm/check", keys.delegate, {
      actor: asDana,
      item_id: id(1),
    });
    expect(check.body).toMatchObject({ decision: "deny", policy_id: DELEGATED_PLAN_ID });
    // `asked` is the delegated surface's claim only (the review's finding 4).
    const claimedAsked = await call("/twin/confirm", keys.person, {
      actor: asDana,
      item_id: id(1),
      asked: "elicitation",
    });
    expect(claimedAsked.status).toBe(400);

    // The plan the plane words for the guess as it stands; a stale one is refused.
    const planned = await call("/acts/plan", keys.delegate, {
      actor: asDana,
      act: "confirm",
      id: id(1),
    });
    const plan = planned.body.plan as string;
    expect(plan).toBe(plans.confirm({ id: id(1), version: 1, owner: "person:dana" }));
    const stale = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
      plan: plans.confirm({ id: id(1), version: 9, owner: "person:dana" }),
    });
    expect(ev(stale)).toMatchObject({ decision: "deny", policy_id: DELEGATED_STALE_ID });
    // The model key's plan changes nothing: it is refused by its source.
    const modelPlanned = await call("/twin/confirm", keys.model, {
      actor: asDana,
      item_id: id(1),
      plan,
    });
    expect(ev(modelPlanned).policy_id).toBe(CONFIRM_SOURCE_ID);
    const checked = await call("/twin/confirm/check", keys.delegate, {
      actor: asDana,
      item_id: id(1),
      plan,
    });
    expect(checked.body).toMatchObject({ decision: "allow" });

    const confirmed = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
      plan,
    });
    expect(confirmed.body.outcome, JSON.stringify(confirmed.body)).toBe("confirmed");
    expect(confirmed.body.link).toMatchObject({ delegated: true, proposal_id: id(1) });
    const statement = confirmed.body.item as MemoryItem;
    expect(statement.provenance.kind).toBe("user");
    expect(ev(confirmed)).toMatchObject({ decision: "allow" });
    expect(ev(confirmed).reason).toContain(clause("person:dana", plan));
    expect(method(confirmed)).toBe("delegated");
    // The statement is Dana's: her own key grants it, and Sam reads it.
    const granted = await call("/grants", keys.person, {
      actor: asDana,
      item_id: statement.id,
      add: [toSam],
    });
    expect(ev(granted).decision).toBe("allow");
    const read = await call("/read", keys.sam, { actor: SAM });
    expect((read.body.items as MemoryItem[]).map((i) => i.id)).toEqual([statement.id]);
  });

  it("under confirmation.delegated off the delegate key is refused, plan or none; on, it confirms on its plan; the model key never; Dana's own key confirms with no plan", async () => {
    const closed = await served({ ...TWIN, confirmation: { delegated: "off" } });
    const offPlan = (
      await closed.call("/acts/plan", closed.keys.delegate, {
        actor: asDana,
        act: "confirm",
        id: id(1),
      })
    ).body.plan as string;
    for (const body of [
      { actor: asDana, item_id: id(1) },
      { actor: asDana, item_id: id(1), plan: offPlan },
    ]) {
      const refused = await closed.call("/twin/confirm", closed.keys.delegate, body);
      expect(ev(refused)).toMatchObject({ decision: "deny", policy_id: CONFIRM_DELEGATED_ID });
      expect(attestations(closed.raw).find((a) => a.event_id === ev(refused).id)?.method).toBe(
        "delegated",
      );
      const check = await closed.call("/twin/confirm/check", closed.keys.delegate, body);
      expect(check.body).toMatchObject({ decision: "deny", policy_id: CONFIRM_DELEGATED_ID });
    }
    const byModelOff = await closed.call("/twin/confirm", closed.keys.model, {
      actor: asDana,
      item_id: id(1),
    });
    expect(ev(byModelOff).policy_id).toBe(CONFIRM_SOURCE_ID);
    // The person's own act is unchanged: no plan, no clause, attested by her key.
    const byDana = await closed.call("/twin/confirm", closed.keys.person, {
      actor: asDana,
      item_id: id(1),
    });
    expect(byDana.body.outcome, JSON.stringify(byDana.body)).toBe("confirmed");
    expect(clauseIn(ev(byDana).reason)).toBeNull();
    expect(attestations(closed.raw).find((a) => a.event_id === ev(byDana).id)?.method).toBe(
      "api_key",
    );

    const { raw, call, keys } = await served({ ...TWIN, confirmation: { delegated: "on" } });
    const byModel = await call("/twin/confirm", keys.model, { actor: asDana, item_id: id(1) });
    expect(ev(byModel).policy_id).toBe(CONFIRM_SOURCE_ID);
    const unplanned = await call("/twin/confirm", keys.delegate, { actor: asDana, item_id: id(1) });
    expect(ev(unplanned).policy_id).toBe(DELEGATED_PLAN_ID);
    const plan = plans.confirm({ id: id(1), version: 1, owner: "person:dana" });
    const byDelegate = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
      plan,
    });
    expect(byDelegate.body.outcome).toBe("confirmed");
    expect(byDelegate.body.link).toMatchObject({ delegated: true, proposal_id: id(1) });
    expect(ev(byDelegate).reason).toContain(clause("person:dana", plan));
    expect(attestations(raw).find((a) => a.event_id === ev(byDelegate).id)?.method).toBe(
      "delegated",
    );
  });

  it("the probe: no route an agent may call with a delegate or model key makes the guess's words a grantable statement", async () => {
    const { raw, call, keys } = await served();
    const words = wordsContentHash(WORDS);
    const above = () =>
      currentItems(raw).filter(
        (i) =>
          i.status === "active" &&
          wordsContentHash(i.content) === words &&
          !["model", "compaction", "external"].includes(i.provenance.kind),
      );
    let n = 100;
    for (const key of [keys.delegate, keys.model]) {
      const attempts: [string, unknown][] = [
        // The guess rewritten under its own id, claiming user, with a grant.
        ["/items", { actor: asDana, item: guessItem(1, { version: 2, grants: [toSam] }) }],
        ["/items", { actor: asDana, item: guessItem(1, { version: 2 }) }],
        // A new item with the same words, with and without lineage to the guess.
        ["/items", { actor: asDana, item: guessItem(++n, { lineage: [id(1)] }) }],
        ["/items", { actor: asDana, item: guessItem(++n, { grants: [toSam] }) }],
        ["/items", { actor: asDana, item: guessItem(++n) }],
        // A keyed fact, an acceptance, a promotion into the person scope, a grant.
        [
          "/twin/facts",
          { actor: asDana, fact: { facet: "preferences", key: "updates", value: WORDS } },
        ],
        ["/promote", { actor: asDana, item_id: id(1), to: "person:dana", review: true }],
        ["/grants", { actor: asDana, item_id: id(1), add: [toSam] }],
        // The confirmation itself, and its check.
        ["/twin/confirm", { actor: asDana, item_id: id(1) }],
        ["/twin/confirm/check", { actor: asDana, item_id: id(1) }],
      ];
      for (const [route, body] of attempts) {
        const r = await call(route, key, body);
        expect(r.status, `${route}: ${JSON.stringify(r.body)}`).toBeLessThan(500);
        expect(above(), `${route}: an active item holds the guess's words above model`).toEqual([]);
      }
      // Grant every item now holding the words to Sam, as Dana's own key would: each is refused.
      for (const it of currentItems(raw).filter((i) => wordsContentHash(i.content) === words)) {
        const g = await call("/grants", keys.person, {
          actor: asDana,
          item_id: it.id,
          add: [toSam],
        });
        expect(ev(g).decision, `${it.id}: ${JSON.stringify(g.body)}`).toBe("deny");
      }
      const read = await call("/read", keys.sam, { actor: SAM });
      expect(read.body.items).toEqual([]);
    }
    // The positive control: Dana's own confirmation reaches what no agent could.
    const c = await call("/twin/confirm", keys.person, { actor: asDana, item_id: id(1) });
    expect(c.body.outcome, JSON.stringify(c.body)).toBe("confirmed");
    const statement = c.body.item as MemoryItem;
    expect(above().map((i) => i.id)).toEqual([statement.id]);
    const g = await call("/grants", keys.person, {
      actor: asDana,
      item_id: statement.id,
      add: [toSam],
    });
    expect(ev(g).decision).toBe("allow");
    const read = await call("/read", keys.sam, { actor: SAM });
    expect((read.body.items as MemoryItem[]).map((i) => i.content)).toEqual([WORDS]);
  });
});

// Card TW8 over HTTP (ADR 0063 decision 5, ADR XXXX): POST /twin/confirm and
// /twin/confirm/check on a served workspace with credentials, under the twin
// profile. Whether an act is delegated is the server's to say, from the
// credential (a key marked for delegation), never the body's: the route
// stands on the authority side, so the delegate key's call reaches core as
// the person with `delegated` set, and core refuses it unless the policy's
// confirmation.delegated is on; a model key's call is refused by its source.
// Dana's own key confirms, and the statement can then be granted.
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
  currentItems,
  type MemoryItem,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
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

const ev = (a: Answer) => a.body.event as { id: string; policy_id: string; decision: string };

describe("POST /twin/confirm (card TW8)", () => {
  it("refuses the delegate key by its delegation and the model key by its source, and lets Dana's own key confirm", async () => {
    const { raw, call, keys } = await served();
    const byDelegate = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
    });
    expect(byDelegate.status).toBe(200);
    expect(ev(byDelegate)).toMatchObject({ decision: "deny", policy_id: CONFIRM_DELEGATED_ID });
    // Attested as delegated: whose act it was is on the record, refused or not.
    expect(attestations(raw).find((a) => a.event_id === ev(byDelegate).id)?.method).toBe(
      "delegated",
    );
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
    expect(check.body).toMatchObject({ decision: "deny", policy_id: CONFIRM_DELEGATED_ID });

    // `asked` is the delegated surface's claim only (the review's finding 4).
    const claimedAsked = await call("/twin/confirm", keys.person, {
      actor: asDana,
      item_id: id(1),
      asked: "elicitation",
    });
    expect(claimedAsked.status).toBe(400);
    const byDana = await call("/twin/confirm", keys.person, { actor: asDana, item_id: id(1) });
    expect(byDana.body.outcome, JSON.stringify(byDana.body)).toBe("confirmed");
    const statement = byDana.body.item as MemoryItem;
    expect(statement.provenance.kind).toBe("user");
    expect(attestations(raw).find((a) => a.event_id === ev(byDana).id)?.method).toBe("api_key");
    const granted = await call("/grants", keys.person, {
      actor: asDana,
      item_id: statement.id,
      add: [toSam],
    });
    expect(ev(granted).decision).toBe("allow");
    const read = await call("/read", keys.sam, { actor: SAM });
    expect((read.body.items as MemoryItem[]).map((i) => i.id)).toEqual([statement.id]);
  });

  it("under confirmation.delegated on, the delegate key confirms, recorded and attested as delegated; the model key still cannot", async () => {
    const { raw, call, keys } = await served({ ...TWIN, confirmation: { delegated: "on" } });
    const byModel = await call("/twin/confirm", keys.model, { actor: asDana, item_id: id(1) });
    expect(ev(byModel).policy_id).toBe(CONFIRM_SOURCE_ID);
    const byDelegate = await call("/twin/confirm", keys.delegate, {
      actor: asDana,
      item_id: id(1),
    });
    expect(byDelegate.body.outcome).toBe("confirmed");
    expect(byDelegate.body.link).toMatchObject({ delegated: true, proposal_id: id(1) });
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

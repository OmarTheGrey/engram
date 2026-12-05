// Card TW4's acceptance test: whose act it was, on the timeline. On a served
// workspace with credentials (a person's API key, the same person's key
// marked for delegation, an agent's model key, another person's token) and
// one act made in process, POST /events/attestations answers, for a viewer,
// one entry per event /events shows it, by seq: the attestation method and
// surface, `delegated` told apart from `api_key`, the source where the event
// itself states it, and `unattested` for an event no served surface
// recorded. A viewer gets nothing for an event visibleEvents hides (the same
// answer for a hidden seq and an absent one), and the issuer and subject of
// a credential that is not the viewer's own never reach it; a self-asserted
// viewer (the loopback waiver) is shown no credential identifier at all.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { AGENT, attestedWorkspace, DANA, EVE, ISSUER, issuer, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";

interface Shown {
  seq: number;
  event_id: string;
  status: "attested" | "unattested" | "withheld";
  surface: string | null;
  method: string | null;
  delegated: boolean;
  requester: string | null;
  own: boolean;
  issuer: string | null;
  subject: string | null;
  source: string | null;
  source_basis: string | null;
}

type Call = (path: string, body: unknown, key?: string) => Promise<Response>;

function caller(app: ReturnType<typeof createApp>): Call {
  return async (path, body, key) =>
    app.fetch(
      new Request(`${BASE}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify(body),
      }),
    );
}

const team = (n: number) =>
  itemFor(n, {
    scope: "team:platform",
    owner: DANA.id,
    content: `team fact ${n}`,
    provenance: { kind: "user", ref: "test", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
  });

/** A served workspace with four credentials and one act of each kind the card names. */
async function scene() {
  const dir = await tempDir();
  const keys = join(dir, "keys.json");
  const dana = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW });
  const delegate = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW, delegate: true });
  const agent = createKey(keys, { actor: AGENT, expires: EXPIRES, now: NOW });
  const iss = await issuer(dir);
  const creds = openCredentials(
    { keys, issuer: ISSUER, jwks: iss.jwks, subjects: iss.subjects },
    (p) => p,
  );
  if (creds === undefined) throw new Error("no credentials");
  const { raw, workspace } = attestedWorkspace();
  const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
  const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
  const call = caller(app);
  const eveToken = await iss.token("sub-eve", BASE);
  const asDana = { id: DANA.id, level: DANA.level, memberships: DANA.memberships };
  const eventOf = async (r: Response) => {
    expect(r.status).toBe(200);
    return ((await r.json()) as { event: { id: string; seq: number } }).event;
  };
  // 1. Dana's own key writes a team item: her act, verified by API key.
  const byPerson = await eventOf(
    await call("/api/v1/items", { actor: asDana, item: team(1) }, dana.key),
  );
  // 2. Her key marked for delegation writes one: an agent's content act, the model's.
  const byDelegateContent = await eventOf(
    await call("/api/v1/items", { actor: asDana, item: team(2) }, delegate.key),
  );
  // 3. The delegate key grants on her item: a governance act, the person's, attested delegated.
  const byDelegateGrant = await eventOf(
    await call(
      "/api/v1/grants",
      {
        actor: asDana,
        item_id: team(1).id,
        add: [{ to: "person:eve", class: "semantic", mode: "read", expires: EXPIRES }],
      },
      delegate.key,
    ),
  );
  // 4. An act made in process: no served surface, no row.
  const inProcess = (
    await workspace.plane.write({ ...asDana, source: "user" }, team(4) as never, NOW)
  ).event;
  // 5. Eve's token writes in her own person scope: hidden from dana and the agent.
  const byEve = await eventOf(
    await call(
      "/api/v1/items",
      {
        actor: { id: EVE.id, level: EVE.level, memberships: EVE.memberships },
        item: itemFor(5, {
          scope: "person:eve",
          owner: EVE.id,
          content: "eve's own note",
          provenance: {
            kind: "user",
            ref: "test",
            hash: `sha256:${"0".repeat(64)}`,
            actor: EVE.id,
          },
        }),
      },
      eveToken,
    ),
  );
  // 6. The agent's own model key writes a team item.
  const byAgent = await eventOf(
    await call(
      "/api/v1/items",
      {
        actor: { id: AGENT.id, level: AGENT.level, memberships: AGENT.memberships },
        item: itemFor(6, {
          scope: "team:platform",
          owner: AGENT.id,
          content: "agent's note",
          provenance: {
            kind: "model",
            ref: "test",
            hash: `sha256:${"0".repeat(64)}`,
            actor: AGENT.id,
          },
        }),
      },
      agent.key,
    ),
  );
  const attest = async (
    key: string,
    actor: { id: string; level: string; memberships: string[] },
    extra: Record<string, unknown> = {},
  ) => {
    const r = await call("/api/v1/events/attestations", { actor, ...extra }, key);
    expect(r.status).toBe(200);
    return { text: await r.clone().text(), body: (await r.json()) as { attestations: Shown[] } };
  };
  const events = async (key: string, actor: { id: string; level: string; memberships: string[] }) =>
    (
      (await (await call("/api/v1/events", { actor }, key)).json()) as {
        events: { seq: number; id: string }[];
      }
    ).events;
  return {
    raw,
    workspace,
    keys: { dana, delegate, agent },
    eveToken,
    asDana,
    asAgent: { id: AGENT.id, level: AGENT.level, memberships: AGENT.memberships },
    acts: { byPerson, byDelegateContent, byDelegateGrant, inProcess, byEve, byAgent },
    attest,
    events,
  };
}

describe("card TW4: the attestation of each event a viewer may see", () => {
  it("answers one entry per event /events shows the viewer, by seq, and none for a hidden one", async () => {
    const s = await scene();
    const shown = await s.events(s.keys.dana.key, s.asDana);
    const { body } = await s.attest(s.keys.dana.key, s.asDana);
    expect(body.attestations.map((a) => [a.seq, a.event_id])).toEqual(
      shown.map((e) => [e.seq, e.id]),
    );
    expect(body.attestations.map((a) => a.seq)).not.toContain(s.acts.byEve.seq);
    // The rows exist for every served act: the side table holds them all.
    expect(attestations(s.raw).map((r) => r.seq)).toEqual(
      expect.arrayContaining([
        s.acts.byPerson.seq,
        s.acts.byDelegateContent.seq,
        s.acts.byDelegateGrant.seq,
        s.acts.byEve.seq,
        s.acts.byAgent.seq,
      ]),
    );
  });

  it("tells a person's act, a delegated act, an agent's key and an act made in process apart", async () => {
    const s = await scene();
    const { body } = await s.attest(s.keys.dana.key, s.asDana);
    const at = (seq: number) => body.attestations.find((a) => a.seq === seq);
    expect(at(s.acts.byPerson.seq)).toMatchObject({
      status: "attested",
      method: "api_key",
      surface: "http",
      delegated: false,
      requester: DANA.id,
      own: true,
      issuer: null,
      subject: s.keys.dana.record.id,
      source: "user",
      source_basis: "provenance",
    });
    expect(at(s.acts.byDelegateContent.seq)).toMatchObject({
      status: "attested",
      method: "delegated",
      surface: "http",
      delegated: true,
      own: true,
      subject: s.keys.delegate.record.id,
      source: "model",
      source_basis: "provenance",
    });
    expect(at(s.acts.byDelegateGrant.seq)).toMatchObject({
      status: "attested",
      method: "delegated",
      delegated: true,
      source: "user",
      source_basis: "delegated_governance",
    });
    expect(at(s.acts.inProcess.seq)).toMatchObject({
      status: "unattested",
      method: null,
      surface: null,
      delegated: false,
      requester: null,
      issuer: null,
      subject: null,
    });
    expect(at(s.acts.byAgent.seq)).toMatchObject({
      status: "attested",
      method: "api_key",
      delegated: false,
      requester: AGENT.id,
      own: false,
      issuer: null,
      subject: null,
      source: "model",
    });
  });

  it("gives the same answer for a hidden seq and an absent one, and for an empty page", async () => {
    const s = await scene();
    const hidden = await s.attest(s.keys.dana.key, s.asDana, { seqs: [s.acts.byEve.seq] });
    const absent = await s.attest(s.keys.dana.key, s.asDana, { seqs: [999_999] });
    const after = await s.attest(s.keys.dana.key, s.asDana, { after: 999_999 });
    expect(hidden.body).toEqual({ attestations: [] });
    expect(hidden.text).toBe(absent.text);
    expect(hidden.text).toBe(after.text);
    // A visible seq asked by name is answered alone.
    const one = await s.attest(s.keys.dana.key, s.asDana, { seqs: [s.acts.byPerson.seq] });
    expect(one.body.attestations.map((a) => a.seq)).toEqual([s.acts.byPerson.seq]);
  });

  it("never gives a viewer the issuer or subject of a credential that is not its own", async () => {
    const s = await scene();
    const asEve = { id: EVE.id, level: EVE.level, memberships: EVE.memberships };
    const dana = await s.attest(s.keys.dana.key, s.asDana);
    const agent = await s.attest(s.keys.agent.key, s.asAgent);
    const eve = await s.attest(s.eveToken, asEve);
    // Each sees its own credential's identifiers on its own acts.
    expect(eve.body.attestations.find((a) => a.seq === s.acts.byEve.seq)).toMatchObject({
      method: "jwt",
      own: true,
      issuer: ISSUER,
      subject: "sub-eve",
    });
    // A model-sourced viewer is an agent, shown no credential identifier at all,
    // its own key's included (review of card TW4, finding 3).
    expect(agent.body.attestations.find((a) => a.seq === s.acts.byAgent.seq)).toMatchObject({
      own: true,
      subject: null,
    });
    // And no other's, anywhere in its answer.
    for (const other of [s.keys.agent.record.id, "sub-eve", ISSUER])
      expect(dana.text).not.toContain(other);
    for (const other of [s.keys.dana.record.id, s.keys.delegate.record.id, "sub-eve", ISSUER])
      expect(agent.text).not.toContain(other);
    for (const other of [s.keys.dana.record.id, s.keys.delegate.record.id, s.keys.agent.record.id])
      expect(eve.text).not.toContain(other);
    // The agent sees dana's delegated act as delegated, without her key's id.
    expect(
      agent.body.attestations.find((a) => a.seq === s.acts.byDelegateContent.seq),
    ).toMatchObject({ method: "delegated", own: false, subject: null, issuer: null });
  });

  it("shows a self-asserted viewer the method and surface but no credential identifier", async () => {
    const s = await scene();
    // The same log served under the loopback waiver, where anyone may claim dana's id.
    const waived = createApp(s.workspace, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const r = await caller(waived)("/api/v1/events/attestations", { actor: s.asDana });
    expect(r.status).toBe(200);
    const text = await r.text();
    const body = JSON.parse(text) as { attestations: Shown[] };
    expect(body.attestations.find((a) => a.seq === s.acts.byPerson.seq)).toMatchObject({
      method: "api_key",
      own: true,
      issuer: null,
      subject: null,
    });
    for (const id of [s.keys.dana.record.id, s.keys.delegate.record.id])
      expect(text).not.toContain(id);
  });
});

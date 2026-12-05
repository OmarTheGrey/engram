// The review of card TW4 (ADR 0066), over the route: a refused governance act
// made under delegation states no source (finding 1), and a viewer whose
// credential is marked for delegation, an agent under the person's id, is
// shown no credential identifier, the person's own key's included (finding 3).
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { DELEGATION_HEADER } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { attestedWorkspace, DANA, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: DANA.id, level: DANA.level, memberships: DANA.memberships };

interface Shown {
  seq: number;
  method: string | null;
  own: boolean;
  issuer: string | null;
  subject: string | null;
  source: string | null;
  source_basis: string | null;
}

function caller(app: ReturnType<typeof createApp>) {
  return async (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.fetch(
      new Request(`${BASE}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );
}

describe("the review of card TW4", () => {
  it("finding 1: a delegated grant the plane refuses for a model source is shown with no source, not the person's", async () => {
    const { workspace } = attestedWorkspace();
    const call = caller(
      createApp(workspace, { port: PORT, now: () => NOW, auth: { mode: "insecure-loopback" } }),
    );
    const written = await call("/api/v1/items", {
      actor: { ...asDana, source: "user" },
      item: itemFor(1),
    });
    expect(written.status).toBe(200);
    const refused = (await (
      await call(
        "/api/v1/grants",
        {
          actor: { ...asDana, source: "model" },
          item_id: itemFor(1).id,
          add: [{ to: "person:eve", mode: "read" }],
        },
        { [DELEGATION_HEADER]: "mcp" },
      )
    ).json()) as { event: { seq: number; decision: string; policy_id: string } };
    expect(refused.event.decision).toBe("deny");
    const body = (await (
      await call("/api/v1/events/attestations", { actor: asDana, seqs: [refused.event.seq] })
    ).json()) as { attestations: Shown[] };
    expect(body.attestations).toEqual([
      expect.objectContaining({ method: "delegated", source: null, source_basis: null }),
    ]);
  });

  it("finding 3: a viewer on a key marked for delegation is shown none of the person's credential identifiers", async () => {
    const dir = await tempDir();
    const keys = join(dir, "keys.json");
    const person = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW });
    const delegate = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW, delegate: true });
    const creds = openCredentials({ keys }, (p) => p);
    if (creds === undefined) throw new Error("no credentials");
    const { workspace } = attestedWorkspace();
    const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
    const call = caller(createApp(workspace, { port: PORT, now: () => NOW, auth }));
    const bearer = (k: string) => ({ authorization: `Bearer ${k}` });
    expect(
      (await call("/api/v1/items", { actor: asDana, item: itemFor(1) }, bearer(person.key))).status,
    ).toBe(200);
    expect(
      (await call("/api/v1/items", { actor: asDana, item: itemFor(2) }, bearer(delegate.key)))
        .status,
    ).toBe(200);
    const asAgent = await (
      await call("/api/v1/events/attestations", { actor: asDana }, bearer(delegate.key))
    ).text();
    const shown = (JSON.parse(asAgent) as { attestations: Shown[] }).attestations;
    expect(shown.map((a) => [a.method, a.own, a.subject, a.issuer])).toEqual([
      ["api_key", true, null, null],
      ["delegated", true, null, null],
    ]);
    for (const id of [person.record.id, delegate.record.id]) expect(asAgent).not.toContain(id);
    // The person's own key still sees both of its own credentials' ids.
    const asPerson = await (
      await call("/api/v1/events/attestations", { actor: asDana }, bearer(person.key))
    ).text();
    for (const id of [person.record.id, delegate.record.id]) expect(asPerson).toContain(id);
  });
});

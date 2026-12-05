// Card E8.18's review finding 3: a governance act an agent makes under
// delegation is told apart from a person's on a served workspace too. Under
// the waiver, a request carrying DELEGATION_HEADER is attested under method
// `delegated`, one without it under `insecure_loopback`; with credentials, an
// API key `engram key create --delegate` marked attests every event it makes
// under `delegated`, and GET /viewer says so (`delegate`), while a plain key
// stays `api_key`. Only a user-sourced key may carry the mark.
import { join } from "node:path";
import type { MemoryItem } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations, DELEGATION_HEADER } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey, KeyFileError } from "../src/keys.ts";
import { ROUTES } from "../src/routes.ts";
import { AGENT, attestedWorkspace, DANA, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };

function caller(app: ReturnType<typeof createApp>) {
  return (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.fetch(
      new Request(`${BASE}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
}

describe("delegated acts on a served workspace (card E8.18, finding 3)", () => {
  it("under the waiver, the delegation header is attested as delegated; a request without it as before", async () => {
    const { raw, workspace } = attestedWorkspace();
    const app = createApp(workspace, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const call = caller(app);
    const plain = await call("/api/v1/items", {
      actor: { ...asDana, source: "user" },
      item: itemFor(1),
    });
    const delegated = await call(
      "/api/v1/items",
      { actor: { ...asDana, source: "user" }, item: itemFor(2) },
      { [DELEGATION_HEADER]: "mcp" },
    );
    const of = async (r: Response) => {
      const id = ((await r.json()) as { event: { id: string } }).event.id;
      return attestations(raw).find((a) => a.event_id === id)?.method;
    };
    expect(await of(plain)).toBe("insecure_loopback");
    expect(await of(delegated)).toBe("delegated");
  });

  it("with credentials, a key marked for delegation attests its events as delegated and the viewer says so; a plain key does not, and the header changes nothing", async () => {
    const dir = await tempDir();
    const path = join(dir, "keys.json");
    const plainKey = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
    const delegateKey = createKey(path, {
      actor: DANA,
      expires: EXPIRES,
      now: NOW,
      delegate: true,
    }).key;
    const creds = openCredentials({ keys: path }, (p) => p);
    if (creds === undefined) throw new Error("no credentials");
    const { raw, workspace } = attestedWorkspace();
    const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
    const call = caller(createApp(workspace, { port: PORT, now: () => NOW, auth }));
    const bearer = (k: string) => ({ authorization: `Bearer ${k}` });
    const methodOf = async (r: Response) => {
      expect(r.status).toBe(200);
      const id = ((await r.json()) as { event: { id: string } }).event.id;
      return attestations(raw).find((a) => a.event_id === id)?.method;
    };
    const asked = { actor: asDana, item: itemFor(1) };
    expect(await methodOf(await call("/api/v1/items", asked, bearer(plainKey)))).toBe("api_key");
    expect(
      await methodOf(
        await call(
          "/api/v1/items",
          { ...asked, item: itemFor(2) },
          { ...bearer(plainKey), [DELEGATION_HEADER]: "mcp" },
        ),
      ),
    ).toBe("api_key");
    expect(
      await methodOf(
        await call("/api/v1/items", { ...asked, item: itemFor(3) }, bearer(delegateKey)),
      ),
    ).toBe("delegated");
    const viewer = async (k: string) =>
      (await (await call("/api/v1/viewer", undefined, bearer(k))).json()) as {
        delegate: boolean;
        credential: boolean;
      };
    expect(await viewer(delegateKey)).toMatchObject({ credential: true, delegate: true });
    expect(await viewer(plainKey)).toMatchObject({ credential: true, delegate: false });
  });

  it("card TW38: a delegate key's content act is recorded as the model's, its governance act as the person's", async () => {
    const dir = await tempDir();
    const path = join(dir, "keys.json");
    const plainKey = createKey(path, { actor: DANA, expires: EXPIRES, now: NOW }).key;
    const delegateKey = createKey(path, {
      actor: DANA,
      expires: EXPIRES,
      now: NOW,
      delegate: true,
    }).key;
    const creds = openCredentials({ keys: path }, (p) => p);
    if (creds === undefined) throw new Error("no credentials");
    const { raw, workspace } = attestedWorkspace();
    const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
    const call = caller(createApp(workspace, { port: PORT, now: () => NOW, auth }));
    const bearer = (k: string) => ({ authorization: `Bearer ${k}` });
    type Answer = { event: { id: string; decision: string; policy_id: string; reason: string } };
    type Written = Answer & { item: MemoryItem | null };
    const asUser = { ...asDana, source: "user" };
    // A content route: the delegate key's write is model content, attested as delegated.
    const byDelegate = (await (
      await call("/api/v1/items", { actor: asUser, item: itemFor(1) }, bearer(delegateKey))
    ).json()) as Written;
    expect(byDelegate.item?.provenance.kind).toBe("model");
    expect(attestations(raw).find((a) => a.event_id === byDelegate.event.id)?.method).toBe(
      "delegated",
    );
    // A plain key of the same person is unchanged.
    const byPerson = (await (
      await call("/api/v1/items", { actor: asUser, item: itemFor(2) }, bearer(plainKey))
    ).json()) as Written;
    expect(byPerson.item?.provenance.kind).toBe("user");
    // A governance route: the grant on her own user item is the person's, attested as delegated.
    const grant = { to: "person:bob", class: "semantic", mode: "read", expires: EXPIRES };
    const granted = (await (
      await call(
        "/api/v1/grants",
        { actor: asDana, item_id: byPerson.item?.id, add: [grant] },
        bearer(delegateKey),
      )
    ).json()) as Answer;
    expect(granted.event).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
    expect(attestations(raw).find((a) => a.event_id === granted.event.id)?.method).toBe(
      "delegated",
    );
    // The same key's grant on the model content it wrote is refused (ADR 0021, decision D4).
    const refused = (await (
      await call(
        "/api/v1/grants",
        { actor: asDana, item_id: byDelegate.item?.id, add: [grant] },
        bearer(delegateKey),
      )
    ).json()) as Answer;
    expect(refused.event).toMatchObject({ decision: "deny", policy_id: "engram/write/grant" });
    // GET /viewer still names the key's own source, so engram mcp's check holds.
    const viewer = (await (
      await call("/api/v1/viewer", undefined, bearer(delegateKey))
    ).json()) as {
      viewer: { source: string };
    };
    expect(viewer.viewer.source).toBe("user");
  });

  it("card TW38: every route whose request carries an actor declares content or authority, never none", () => {
    for (const r of ROUTES) {
      const shape = (r.request as { shape?: Record<string, unknown> } | undefined)?.shape;
      if (shape !== undefined && "actor" in shape)
        expect(["content", "authority"], r.id).toContain(r.acts);
    }
    // The table has routes of both kinds, so the check above is not empty.
    expect(ROUTES.filter((r) => r.acts === "none").length).toBeGreaterThan(0);
    expect(ROUTES.filter((r) => r.acts !== "none").length).toBeGreaterThan(0);
  });

  it("refuses to mark a key that is not user-sourced", async () => {
    const dir = await tempDir();
    expect(() =>
      createKey(join(dir, "keys.json"), {
        actor: AGENT,
        expires: EXPIRES,
        now: NOW,
        delegate: true,
      }),
    ).toThrow(KeyFileError);
  });
});

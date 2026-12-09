// Card TW13 (ADR 0063, decision 6; ADR 0068): POST /twin/ask. In process the
// caller is the operator's own process and is answered; on a server with
// credentials the asker is the key's actor, whatever the body names; under
// --insecure-loopback, where every actor is taken as it asserts itself, the
// ask is refused before the plane is called with 403 `unverified_actor` and
// no event, since a twin read as a self-asserted asker would read as anyone.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  createPlane,
  type Grant,
  type MemoryItem,
  migrate,
  openSqlite,
  parsePolicy,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { openCredentials } from "../src/auth.ts";
import * as C from "../src/contract.ts";
import { createKey } from "../src/keys.ts";
import { API_PREFIX } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const BASE = "http://127.0.0.1:7313";
const NOW = "2026-12-06T10:00:00.000Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const KIM: Actor = { id: "person:kim", level: "person", memberships: ["person:kim"] };
const toSam: Grant = {
  to: SAM.id,
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function note(n: number, grants: Grant[]): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: `deploy note ${n}`,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

async function served(auth?: (dir: string) => AppAuth) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy: TWIN,
    newId: () => ID(900_000 + ++n),
  };
  const plane = createPlane(deps);
  for (const it of [note(1, [toSam]), note(2, [])]) {
    const w = await plane.write(DANA, it, "2026-11-16T00:00:00Z");
    if (w.event.decision !== "allow") throw new Error(w.event.reason);
  }
  const workspace = workspaceOf(deps);
  const dir = mkdtempSync(join(tmpdir(), "engram-tw13-"));
  dirs.push(dir);
  const app = createApp(workspace, {
    port: 7313,
    now: () => NOW,
    ...(auth === undefined ? {} : { auth: auth(dir) }),
  });
  const post = async (body: unknown, key?: string) => {
    const r = await app.fetch(
      new Request(`${BASE}${API_PREFIX}/twin/ask`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as unknown };
  };
  return { post, workspace };
}

describe("POST /twin/ask (card TW13)", () => {
  it("in process answers the asker's evidence, the read event with it, and nothing of the rest", async () => {
    const { post } = await served();
    const r = await post({ actor: SAM, person: DANA.id, question: "the deploy notes" });
    expect(r.status).toBe(200);
    const a = C.TwinAskResponse.parse(r.body);
    expect(a.evidence.outcome).toBe("evidence");
    expect(a.evidence.items.map((i) => i.item_id)).toEqual([ID(1)]);
    expect(a.evidence.items[0]?.admitted_by).toBe("grant");
    expect(a.event.id).toBe(a.evidence.read_id);
    expect(a.event.item_ids).toEqual([ID(1)]);
    expect(JSON.stringify(a)).not.toContain(ID(2));
    expect(a.sync).toBeNull();
    expect(a.policy).toBe("profile.twin v1");
  });

  it("answers a person who shared nothing and one who does not exist with the same refusal", async () => {
    const { post } = await served();
    const neutral = (body: unknown, who: string) =>
      JSON.stringify(body)
        .replaceAll(who, "<person>")
        // Card TW15's label (wired in by card TW17) names the person by id without person:.
        .replaceAll(who.replace(/^person:/, ""), "<person>")
        .replace(/"seq":\d+/g, '"seq":0')
        .replace(/01990000-0000-7000-8000-0000009\d{5}/g, "<event>");
    const a = await post({ actor: KIM, person: DANA.id, question: "deploy" });
    const b = await post({ actor: KIM, person: "person:nobody", question: "deploy" });
    expect(a.status).toBe(200);
    expect(C.TwinAskResponse.parse(a.body).evidence.outcome).toBe("refused");
    expect(neutral(a.body, DANA.id)).toBe(neutral(b.body, "person:nobody"));
  });

  it("refuses a malformed person or question with 400 and no event", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    for (const body of [
      { actor: SAM, person: "dana", question: "deploy" },
      { actor: SAM, person: DANA.id, question: "" },
      { actor: SAM, person: DANA.id, question: "x".repeat(2001) },
    ])
      expect((await post(body)).status).toBe(400);
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("under --insecure-loopback the asker is self-asserted: 403 unverified_actor, and no event", async () => {
    const { post, workspace } = await served(() => ({ mode: "insecure-loopback" }));
    const before = workspace.plane.events().length;
    const r = await post({ actor: SAM, person: DANA.id, question: "deploy" });
    expect(r.status).toBe(403);
    const error = C.ErrorResponse.parse(r.body).error;
    expect(error.code).toBe("unverified_actor");
    expect(error.message).toContain("asks a person's twin");
    expect(error.message).toContain("ADR 0063, decision 6");
    expect(error.message).not.toContain("carries a replay");
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("on a server with credentials the key's actor asks, whatever the body names", async () => {
    let key = "";
    const { post } = await served((dir) => {
      const path = join(dir, "keys.json");
      key = createKey(path, {
        actor: { ...SAM, source: "user" },
        expires: "2026-12-29T12:00:00.000Z",
        now: NOW,
      }).key;
      const credentials = openCredentials({ keys: path }, (p) => p);
      if (credentials === undefined) throw new Error("no credentials");
      return { mode: "credentials", credentials, resource: `${BASE}/` };
    });
    const r = await post({ actor: SAM, person: DANA.id, question: "deploy" }, key);
    expect(r.status).toBe(200);
    expect(C.TwinAskResponse.parse(r.body).evidence.items.map((i) => i.item_id)).toEqual([ID(1)]);
    // The body naming Dana herself is the key's actor's call or none (ADR 0042).
    expect((await post({ actor: DANA, person: DANA.id, question: "deploy" }, key)).status).toBe(
      403,
    );
  });
});

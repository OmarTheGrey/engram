// Card TW14 (ADR 0063, decision 10): POST /twin/disclosures, the owner's
// record of what was told to whom. On a server with credentials a grantee's
// read is attested, and the owner's record says how the grantee was verified
// (the method and surface) and never by which credential; the record is the
// key's actor's own, whatever the body names; it appends no event; a
// malformed item id is refused with 400; under --insecure-loopback the
// record is answered, as /events is, since there anyone may already claim
// any id and see that actor's own reads.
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
import { attestingDb } from "../src/attest.ts";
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
const NOW = "2026-12-08T10:00:00.000Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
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

/** Keys for dana and sam, written to a key file in a temporary folder. */
function keyed(dir: string) {
  const path = join(dir, "keys.json");
  const make = (actor: Actor) =>
    createKey(path, {
      actor: { ...actor, source: "user" },
      expires: "2026-12-29T12:00:00.000Z",
      now: NOW,
    });
  const dana = make(DANA);
  const sam = make(SAM);
  const credentials = openCredentials({ keys: path }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  return { dana, sam, auth: { mode: "credentials", credentials, resource: `${BASE}/` } as AppAuth };
}

async function served(mode: "credentials" | "insecure-loopback" | "none") {
  const db = attestingDb(openSqlite(":memory:"));
  migrate(db);
  let n = 0;
  const deps = { db, adapter: createFakeAdapter(), policy: TWIN, newId: () => ID(900_000 + ++n) };
  const plane = createPlane(deps);
  for (const it of [note(1, [toSam]), note(2, [])]) {
    const w = await plane.write(DANA, it, "2026-11-16T00:00:00Z");
    if (w.event.decision !== "allow") throw new Error(w.event.reason);
  }
  const dir = mkdtempSync(join(tmpdir(), "engram-tw14-"));
  dirs.push(dir);
  const keys = keyed(dir);
  const auth =
    mode === "credentials"
      ? keys.auth
      : mode === "insecure-loopback"
        ? ({ mode: "insecure-loopback" } as AppAuth)
        : undefined;
  const workspace = workspaceOf(deps);
  const app = createApp(workspace, { port: 7313, now: () => NOW, ...(auth ? { auth } : {}) });
  const post = async (path: string, body: unknown, key?: string) => {
    const r = await app.fetch(
      new Request(`${BASE}${API_PREFIX}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as unknown, text: "" };
  };
  return { post, workspace, keys };
}

describe("POST /twin/disclosures (card TW14)", () => {
  it("on a server with credentials: sam's read through dana's grant, how sam was verified, never by which key", async () => {
    const { post, workspace, keys } = await served("credentials");
    const read = await post("/read", { actor: SAM, text: "deploy" }, keys.sam.key);
    expect(read.status).toBe(200);
    const before = workspace.plane.events().length;
    const r = await post("/twin/disclosures", { actor: DANA }, keys.dana.key);
    expect(r.status).toBe(200);
    const record = C.DisclosureRecord.parse(r.body);
    expect(record.answered).toBe(true);
    expect(record.owner).toBe(DANA.id);
    expect(record.entries).toHaveLength(1);
    const [e] = record.entries;
    expect(e?.reader).toBe(SAM.id);
    expect(e?.verified).toMatchObject({ status: "attested", surface: "http", method: "api_key" });
    expect(e?.items.map((i) => [i.item_id, i.admitted_by, i.grant])).toEqual([
      [ID(1), "grant", toSam],
    ]);
    const text = JSON.stringify(r.body);
    expect(text).not.toContain(keys.sam.record.id);
    expect(text).not.toContain(ID(2));
    // Viewing the record appends nothing.
    expect(workspace.plane.events()).toHaveLength(before);
    // The record is the key's actor's own, whatever the body names.
    const asSam = await post("/twin/disclosures", { actor: DANA }, keys.sam.key);
    expect(asSam.status).toBe(403);
    const sams = await post("/twin/disclosures", { actor: SAM }, keys.sam.key);
    expect(C.DisclosureRecord.parse(sams.body).entries).toEqual([]);
  });

  it("one item's record: an id dana does not hold answers as one never held; a malformed id is 400", async () => {
    const { post, keys } = await served("credentials");
    await post("/read", { actor: SAM, text: "deploy" }, keys.sam.key);
    const one = (id: string) =>
      post("/twin/disclosures", { actor: DANA, item_id: id }, keys.dana.key);
    const granted = C.DisclosureRecord.parse((await one(ID(1))).body);
    expect(granted.entries.map((e) => e.items.map((i) => i.item_id))).toEqual([[ID(1)]]);
    const kept = JSON.stringify((await one(ID(2))).body).replaceAll(ID(2), "<id>");
    const never = JSON.stringify((await one(ID(777))).body).replaceAll(ID(777), "<id>");
    expect(kept).toBe(never);
    expect((await one("not-an-id")).status).toBe(400);
  });

  it("under --insecure-loopback the record is answered, as /events is", async () => {
    const { post } = await served("insecure-loopback");
    await post("/read", { actor: SAM, text: "deploy" });
    const r = await post("/twin/disclosures", { actor: DANA });
    expect(r.status).toBe(200);
    const [e] = C.DisclosureRecord.parse(r.body).entries;
    expect(e?.verified).toMatchObject({ status: "attested", method: "insecure_loopback" });
  });

  it("in process (no served surface) a read is unattested", async () => {
    const { post } = await served("none");
    await post("/read", { actor: SAM, text: "deploy" });
    const [e] = C.DisclosureRecord.parse(
      (await post("/twin/disclosures", { actor: DANA })).body,
    ).entries;
    expect(e?.verified.status).toBe("unattested");
  });
});

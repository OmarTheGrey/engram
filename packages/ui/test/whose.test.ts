// Card TW4 (ADR XXXX): whose act each event was, as the inspector and the
// terminal interface show it (@engram/view): a badge per way an act was
// verified, never a person's for an unattested act; the detail's fields; and
// the inspector's calls, which fetch exactly one attestation per event its
// timeline shows.
import {
  attestationBadge,
  attestationCounts,
  attestationFields,
  attestationLine,
  attestationsBySeq,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { EventAttestation } from "../src/api/index.ts";
import { fetchAttestations, inspect } from "../src/data.ts";
import { inspectorWorkspace } from "./workspace.ts";

const base: EventAttestation = {
  seq: 1,
  event_id: "01940000-0000-7000-8000-000000000001",
  status: "attested",
  surface: "http",
  method: "api_key",
  delegated: false,
  requester: "person:dana",
  own: true,
  issuer: null,
  subject: "1a2b3c4d5e6f",
  source: "user",
  source_basis: "provenance",
};
const at = (over: Partial<EventAttestation>): EventAttestation => ({ ...base, ...over });

describe("attestationBadge", () => {
  it("reads the viewer's own key as theirs, and another's as an API key or a token", () => {
    expect(attestationBadge(base)).toMatchObject({ kind: "verified", label: "your key" });
    expect(attestationBadge(at({ own: false, subject: null }))).toMatchObject({
      kind: "verified",
      label: "API key",
    });
    expect(attestationBadge(at({ method: "jwt", own: false }))).toMatchObject({
      kind: "verified",
      label: "token",
    });
    expect(attestationBadge(at({ method: "jwt" }))?.label).toBe("your token");
  });

  it("marks a delegated act as an agent's, the viewer's own agent when it acted for the viewer", () => {
    const own = attestationBadge(at({ method: "delegated", delegated: true, source: "model" }));
    expect(own).toMatchObject({ kind: "delegated", label: "your agent" });
    expect(own?.title).toContain("on your delegated authority");
    expect(own?.title).toContain("source model, as the plane recorded it on the write");
    const theirs = attestationBadge(
      at({
        method: "delegated",
        delegated: true,
        own: false,
        source: "user",
        source_basis: "delegated_governance",
      }),
    );
    expect(theirs).toMatchObject({ kind: "delegated", label: "delegated" });
    expect(theirs?.title).toContain("on person:dana's delegated authority");
    expect(theirs?.title).toContain("a governance act keeps the person's source");
  });

  it("marks a model-sourced credential's act as an agent's key", () => {
    expect(attestationBadge(at({ source: "model" }))).toMatchObject({
      kind: "agent",
      label: "model key",
    });
  });

  it("never shows an unattested act as a person's, nor a self-asserted one as verified", () => {
    const none = at({
      status: "unattested",
      method: null,
      surface: null,
      requester: null,
      own: false,
      subject: null,
    });
    expect(attestationBadge(none)).toMatchObject({ kind: "unattested", label: "unattested" });
    expect(attestationBadge(none)?.title).toContain("not shown as anyone's verified act");
    expect(attestationBadge({ ...none, source: "model" })?.label).toBe("unattested, model");
    expect(attestationBadge(at({ method: "insecure_loopback" }))).toMatchObject({
      kind: "self-asserted",
      label: "self-asserted",
    });
    expect(attestationBadge(at({ method: "insecure_loopback" }))?.title).toContain(
      "nobody verified it",
    );
  });

  it("shows a withheld adoption as withheld, and nothing loaded as nothing", () => {
    expect(
      attestationBadge(at({ status: "withheld", method: null, requester: null, source: null })),
    ).toMatchObject({ kind: "withheld", label: "withheld" });
    expect(attestationBadge(undefined)).toBeNull();
    expect(attestationLine(undefined)).toBe("not loaded");
  });
});

describe("attestationFields and attestationCounts", () => {
  it("lists the credential only when the route gave it, and the source with its basis", () => {
    expect(attestationFields(base)).toEqual([
      ["whose act", "your key"],
      ["verified", "api_key"],
      ["surface", "the HTTP API"],
      ["requester", "person:dana"],
      ["credential", "1a2b3c4d5e6f"],
      ["source", "source user, as the plane recorded it on the write"],
    ]);
    expect(attestationFields(at({ own: false, subject: null })).map(([k]) => k)).not.toContain(
      "credential",
    );
    expect(attestationFields(undefined)).toEqual([["whose act", "not loaded"]]);
  });

  it("counts each kind", () => {
    const counts = attestationCounts([
      base,
      at({ seq: 2, method: "delegated", delegated: true }),
      at({ seq: 3, status: "unattested", method: null }),
    ]);
    expect(counts).toMatchObject({ verified: 1, delegated: 1, unattested: 1, withheld: 0 });
    expect(attestationsBySeq([base]).get(1)).toBe(base);
  });
});

describe("the inspector's calls", () => {
  it("fetch one attestation per event the timeline shows, by seq", async () => {
    const { client, viewer } = await inspectorWorkspace();
    const view = await inspect(client, viewer);
    expect([...view.attestations.keys()]).toEqual(view.events.map((e) => e.seq));
    // The fixture workspace is built in process: no event of it is attested.
    expect(new Set([...view.attestations.values()].map((a) => a.status))).toEqual(
      new Set(["unattested"]),
    );
    expect(await fetchAttestations(client, viewer)).toHaveLength(view.events.length);
  });
});

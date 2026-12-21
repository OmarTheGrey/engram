// Card TW4 (ADR 0066): whose act each event was, as the inspector and the
// terminal interface show it (@engram/view): a badge per way an act was
// verified, never a person's for an unattested act; the detail's fields; and
// the inspector's calls, which fetch exactly one attestation per event its
// timeline shows.
import {
  ACT_LEGEND,
  actChain,
  actLegend,
  attestationBadge,
  attestationChips,
  attestationFields,
  attestationLine,
  attestationsByEvent,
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
  act: null,
};
const at = (over: Partial<EventAttestation>): EventAttestation => ({ ...base, ...over });

describe("card TW34: a token's act claim", () => {
  const act = '{"act":{"sub":"agent:orchestrator"},"sub":"agent:claude-code/sam"}';
  it("names the acting agent first, then each it acted through, as the issuer's claim", () => {
    expect(actChain(act)).toEqual(["agent:claude-code/sam", "agent:orchestrator"]);
    expect(actChain(null)).toBeNull();
    expect(actChain('{"client_id":"x"}')).toBeNull();
    const token = at({ method: "jwt", own: false, requester: "person:sam", subject: null, act });
    const badge = attestationBadge(token);
    expect(badge).toMatchObject({ kind: "verified", label: "token" });
    expect(badge?.title).toContain(
      "the token names agent:claude-code/sam as the acting agent, through agent:orchestrator",
    );
    expect(badge?.title).toContain("Engram checked the token, not the agent");
    expect(attestationFields(token)).toContainEqual([
      "acting agent",
      expect.stringContaining("agent:claude-code/sam"),
    ]);
    // A claim with no sub is shown as it is stored, and none adds nothing.
    expect(attestationLine(at({ method: "jwt", act: '{"client_id":"x"}' }))).toContain(
      'an act claim {"client_id":"x"}',
    );
    expect(attestationFields(at({ method: "jwt" })).map(([k]) => k)).not.toContain("acting agent");
  });

  // Fix pass of PR #298: the inspector's legend under the acting agent row.
  it("gives the acting agent row a legend, and none without the row", () => {
    expect(actLegend(at({ method: "jwt", act }))).toBe(ACT_LEGEND);
    expect(ACT_LEGEND).toContain("Engram checked the token, not the agent");
    expect(actLegend(at({ method: "jwt" }))).toBeNull();
    expect(actLegend(undefined)).toBeNull();
  });

  it("never draws a name from a row edited to hold a control or bidi character", () => {
    for (const tampered of [
      '{"sub":"agent:sam\\u001b[31m"}',
      '{"sub":"agent:sam\u202eevil"}',
      '{"sub":"agent:sam","act":{"sub":"agent:x\u200b"}}',
      '{"iss":"https://x\u2028y","sub":"agent:sam"}',
    ]) {
      expect(actChain(tampered), tampered).toBeNull();
      const text = attestationBadge(at({ method: "jwt", act: tampered }))?.title ?? "";
      expect(text).toContain("an act claim that cannot be shown");
      expect(text).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
    }
    // Deeper than the server ever records (eight levels): no chain.
    let deep = '{"sub":"agent:0"}';
    for (let i = 1; i <= 8; i++) deep = `{"act":${deep},"sub":"agent:${i}"}`;
    expect(actChain(deep)).toBeNull();
  });
});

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
    expect(theirs?.title).toContain("an allowed governance act keeps the person's source");
  });

  it("marks a model-sourced credential's act as an agent's key", () => {
    expect(attestationBadge(at({ source: "model" }))).toMatchObject({
      kind: "agent",
      label: "model key",
    });
  });

  it("review finding 4: tells an agent's unverified act from a person's, and either from one that states no source", () => {
    const none = at({
      status: "unattested",
      method: null,
      surface: null,
      requester: null,
      own: false,
      subject: null,
    });
    const agent = attestationBadge({ ...none, source: "model" });
    expect(agent).toMatchObject({ kind: "agent-unverified", label: "agent, unverified" });
    expect(attestationBadge(none, true)).toMatchObject({
      kind: "person-unverified",
      label: "you, unverified",
    });
    expect(attestationBadge(none, false)).toMatchObject({
      kind: "person-unverified",
      label: "person, unverified",
    });
    for (const b of [agent, attestationBadge(none, true)])
      expect(b?.title).toContain("nobody verified it");
    const sourceless = { ...none, source: null, source_basis: null };
    expect(attestationBadge(sourceless)).toMatchObject({ kind: "unattested", label: "unattested" });
    expect(attestationBadge(sourceless)?.title).toContain("not shown as anyone's verified act");
    expect(attestationBadge(at({ method: "insecure_loopback" }))).toMatchObject({
      kind: "self-asserted",
      label: "self-asserted",
    });
    expect(attestationBadge(at({ method: "insecure_loopback" }))?.title).toContain(
      "nobody verified it",
    );
  });

  it("card GV1's fix pass: shows a background adoption pass as the server's own act, verified by no credential", () => {
    const pass = attestationBadge(
      at({ method: "background", surface: "server", issuer: null, subject: null }),
    );
    expect(pass).toMatchObject({ kind: "server", label: "server" });
    expect(pass?.title).toContain("The server's own act: its background adoption of your store");
    expect(pass?.title).toContain("no request and no credential behind it");
    expect(attestationFields(at({ method: "background", surface: "server" }))).toContainEqual([
      "surface",
      "the server itself, outside any request",
    ]);
  });

  it("shows a withheld adoption as withheld, and nothing loaded as nothing", () => {
    expect(
      attestationBadge(at({ status: "withheld", method: null, requester: null, source: null })),
    ).toMatchObject({ kind: "withheld", label: "withheld" });
    const withheld = attestationBadge(at({ status: "withheld" }))?.title ?? "";
    expect(withheld).toContain("a store's adoption on a read");
    expect(withheld).toContain("a row naming neither the event's actor nor you");
    expect(attestationBadge(undefined)).toBeNull();
    expect(attestationLine(undefined)).toBe("not loaded");
  });
});

describe("attestationFields and attestationChips", () => {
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

  it("review finding 4: a chip says exactly what its badges say, counted apart per word", () => {
    const unattested = { status: "unattested" as const, method: null, requester: null, own: false };
    // Joined by event id (card GV31's fix pass), each event its own row.
    const idOf = (seq: number) => `01940000-0000-7000-8000-00000000000${seq}`;
    const marks = attestationsByEvent([
      base,
      at({ seq: 2, event_id: idOf(2), method: "delegated", delegated: true, source: "model" }),
      at({ seq: 3, event_id: idOf(3), ...unattested }),
      at({ seq: 4, event_id: idOf(4), ...unattested, source: "model" }),
      at({ seq: 5, event_id: idOf(5), ...unattested, source: "model" }),
    ]);
    const events = [1, 2, 3, 4, 5].map((seq) => ({ seq, id: idOf(seq), actor: "person:dana" }));
    const chips = attestationChips(events, marks, "person:dana");
    expect(chips.map((c) => [c.label, c.count])).toEqual([
      ["your key", 1],
      ["your agent", 1],
      ["you, unverified", 1],
      ["agent, unverified", 2],
    ]);
    for (const e of events)
      expect(chips.map((c) => c.label)).toContain(attestationBadge(marks.get(e.id), true)?.label);
  });
});

describe("the inspector's calls", () => {
  it("fetch one attestation per event the timeline shows, by event id (card GV31)", async () => {
    const { client, viewer } = await inspectorWorkspace();
    const view = await inspect(client, viewer);
    expect([...view.attestations.keys()]).toEqual(view.events.map((e) => e.id));
    // The fixture workspace is built in process: no event of it is attested.
    expect(new Set([...view.attestations.values()].map((a) => a.status))).toEqual(
      new Set(["unattested"]),
    );
    expect(await fetchAttestations(client, viewer)).toHaveLength(view.events.length);
  });
});

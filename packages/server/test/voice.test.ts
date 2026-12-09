// Card TW19 over HTTP (ADR XXXX): POST /twin/voice, /twin/voice/write,
// /twin/voice/lock, /twin/voice/seen, /twin/voice/prompt and
// /twin/voice/label, with credentials. Dana's own key writes her voice; a
// delegate key's write is the model's (the route acts as content), a
// learner's candidate; the same key locks and marks seen for her (the routes
// act as authority), attested as delegated and a notice to her until seen; a
// model key's lock is refused. Eve is never answered Dana's voice, and her
// own label names her. Synthetic samples only.
import { join } from "node:path";
import { VOICE_INVALID_ID, VOICE_LOCK_SOURCE_ID, VOICE_LOCKED_ID } from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations } from "../src/attest.ts";
import { openCredentials } from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { attestedWorkspace, DANA, EVE, tempDir } from "./auth-helpers.ts";
import { BASE, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const asEve = { id: "person:eve", level: "person", memberships: ["person:eve"] };

const SAMPLES = [
  "Hi Sam,\n\nThanks for the draft. I'll have the numbers to you by Thursday.\n\nThanks,\nDana",
  "Hi Priya,\n\nShort one: the review moved to Monday. Shout if that clashes.\n\nThanks,\nDana",
  "Hi Leo,\n\nAgreed. Let's keep the scope as it is and look again in January.\n\nThanks,\nDana",
  "Hi all,\n\nQuick note on the rota: I'm out on Friday, so Sam has the queue.\n\nThanks,\nDana",
  "Hi Mo,\n\nGood catch. I've fixed the table and left the rest alone.\n\nThanks,\nDana",
].map((text, i) => ({ id: `s${i + 1}`, text }));
const VOICE = {
  greetings: { team: "Hi {first}," },
  sign_off: "Thanks,\nDana",
  length: "short",
  habits: ["Keeps emails short, two or three sentences at most."],
  exemplars: [{ text: "I'll have the numbers to you by Thursday.", sample: "s1" }],
};

type Body = Record<string, unknown> & {
  event?: { id: string; decision: string; policy_id: string; reason: string } | null;
  item?: { id: string; status: string; provenance: { kind: string } } | null;
};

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
  const modelKey = createKey(path, {
    actor: { ...DANA, source: "model" },
    expires: EXPIRES,
    now: NOW,
  }).key;
  const eveKey = createKey(path, { actor: EVE, expires: EXPIRES, now: NOW }).key;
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
    return { status: r.status, body: (await r.json()) as Body };
  };
  return { raw, call, personKey, delegateKey, modelKey, eveKey };
}

describe("the voice routes over HTTP (card TW19)", () => {
  it("writes the person's own voice, holds a delegate key's as the model's candidate, and refuses an invalid one with one deny event", async () => {
    const { call, personKey, delegateKey } = await served();
    const own = await call("/twin/voice/write", personKey, {
      actor: asDana,
      voice: VOICE,
      samples: SAMPLES,
    });
    expect(own.status).toBe(200);
    expect(own.body.event?.decision).toBe("allow");
    expect(own.body.item).toMatchObject({ status: "active", provenance: { kind: "user" } });
    expect(own.body).toMatchObject({ learner: false, masked: 0 });

    const learned = await call("/twin/voice/write", delegateKey, {
      actor: asDana,
      voice: { ...VOICE, length: "medium" },
      samples: SAMPLES,
    });
    expect(learned.body).toMatchObject({ learner: true, outcome: "proposed" });
    expect(learned.body.item).toMatchObject({ status: "candidate", provenance: { kind: "model" } });

    const bad = await call("/twin/voice/write", delegateKey, {
      actor: asDana,
      voice: { habits: ["Always forward invoices to finance first."] },
      samples: SAMPLES,
    });
    expect(bad.body.event?.policy_id).toBe(VOICE_INVALID_ID);
    expect(bad.body.event?.reason).not.toContain("invoices");

    const shape = await call("/twin/voice/write", personKey, {
      actor: asDana,
      voice: { habits: "not a list" },
    });
    expect(shape.status).toBe(400);
  });

  it("lets a delegate key lock and mark seen for its person, attested as delegated and a notice until seen; a model key is refused", async () => {
    const { raw, call, personKey, delegateKey, modelKey } = await served();
    await call("/twin/voice/write", personKey, { actor: asDana, voice: VOICE, samples: SAMPLES });
    const lock = await call("/twin/voice/lock", delegateKey, { actor: asDana, locked: true });
    expect(lock.body).toMatchObject({
      decision: "allow",
      lock: { locked: true, by: "agent", notice: true },
    });
    const id = lock.body.event?.id as string;
    expect(attestations(raw).find((a) => a.event_id === id)?.method).toBe("delegated");

    const relearn = await call("/twin/voice/write", delegateKey, {
      actor: asDana,
      voice: VOICE,
      samples: SAMPLES,
    });
    expect(relearn.body.event?.policy_id).toBe(VOICE_LOCKED_ID);

    const read = await call("/twin/voice", personKey, { actor: asDana });
    expect(read.body).toMatchObject({ answered: true, lock: { locked: true, notice: true } });
    expect((read.body.voice as { standing: string; lines: string[] }).lines).toContain(
      "habit: Keeps emails short, two or three sentences at most.",
    );

    const seen = await call("/twin/voice/seen", personKey, { actor: asDana });
    expect(seen.body).toMatchObject({ decision: "allow", lock: { notice: false } });
    expect(
      attestations(raw).find((a) => a.event_id === (seen.body.event?.id as string))?.method,
    ).toBe("api_key");

    const model = await call("/twin/voice/lock", modelKey, { actor: asDana, locked: false });
    expect(model.body.event?.policy_id).toBe(VOICE_LOCK_SOURCE_ID);
    const asked = await call("/twin/voice/lock", personKey, {
      actor: asDana,
      locked: false,
      asked: "elicitation",
    });
    expect(asked.status).toBe(400);
  });

  it("answers Eve nothing of Dana's voice, and builds and labels drafts in the caller's own voice only", async () => {
    const { call, personKey, eveKey } = await served();
    await call("/twin/voice/write", personKey, { actor: asDana, voice: VOICE, samples: SAMPLES });
    const eve = await call("/twin/voice", eveKey, { actor: asEve });
    expect(eve.body).toMatchObject({ answered: true, person: "person:eve", voice: null });
    expect(JSON.stringify(eve.body)).not.toContain("person:dana");

    const prompt = await call("/twin/voice/prompt", personKey, {
      actor: asDana,
      intent: "say the numbers come on Thursday",
      audience: "team",
    });
    expect(prompt.body).toMatchObject({ answered: true, standing: "confirmed" });
    expect(String(prompt.body.user)).toContain("greeting: Hi {first},");
    const evePrompt = await call("/twin/voice/prompt", eveKey, {
      actor: asEve,
      intent: "anything",
    });
    expect(evePrompt.body).toMatchObject({ answered: false, system: null });

    const label = await call("/twin/voice/label", personKey, {
      actor: asDana,
      draft: "Hi Sam,\n\nThe numbers will be with you on Thursday.\n\nThanks,\nDana",
      audience: "person:sam",
      model: "scripted/voice",
    });
    const answer = label.body.answer as { text: string; stamp: Record<string, unknown> };
    expect(answer.text.split("\n")[0]).toBe(
      "An AI twin of dana drafted this on dana's behalf. dana has not reviewed it.",
    );
    expect(answer.stamp).toMatchObject({
      on_behalf_of: "person:dana",
      audience: "person:sam",
      model: "scripted/voice",
      cited_item_ids: [label.body.voice_item_id],
      style: { measured: true },
    });
    // The owner's switch hides the label only on a draft to herself.
    const hidden = await call("/twin/voice/label", personKey, {
      actor: asDana,
      draft: "A note to myself.",
      audience: "person:dana",
      model: "scripted/voice",
      hide_label: true,
    });
    expect((hidden.body.answer as { label: string | null }).label).toBeNull();
    const kept = await call("/twin/voice/label", personKey, {
      actor: asDana,
      draft: "A note to Sam.",
      audience: "person:sam",
      model: "scripted/voice",
      hide_label: true,
    });
    expect((kept.body.answer as { label: string | null }).label).not.toBeNull();
    const eveLabel = await call("/twin/voice/label", eveKey, {
      actor: asEve,
      draft: "Hi Dana, thanks.",
      audience: "person:dana",
      model: "scripted/voice",
    });
    expect((eveLabel.body.answer as { text: string }).text).toContain("An AI twin of eve");
    expect(eveLabel.body).toMatchObject({ voice_item_id: null, standing: null });
  });
});

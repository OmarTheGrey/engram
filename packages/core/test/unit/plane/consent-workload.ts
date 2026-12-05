// The workload of card TW40's byte-for-byte case (its Guard): a run through
// the real Plane under the twin profile, and under the twin profile with a
// consent block of its own, that declares no opt-out. Its events and check
// answers were written to consent-declared.golden.json by main's code, at
// origin/main 33fc3a3c (before card TW40 changed anything), with only this
// file present; the acceptance test runs it again on the card's code and
// compares the two byte for byte. It uses only what main exports, so the
// golden can be made again from any commit before the card.
import { readFileSync } from "node:fs";
import type { Actor } from "../../../src/actor.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { type Importer, type ImportSource, importedWrite } from "../../../src/portable.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { fresh, id, item } from "./helpers.ts";

export const TWIN: Policy = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

/** The twin profile with the consent block its comment shows, filled in for Dana. */
export const TWIN_CONSENT: Policy = {
  ...TWIN,
  consent: {
    opt_outs: [
      { scope: "person:dana", topic: "health" },
      { scope: "person:dana", source: "model", except_topics: ["calendar"] },
      { scope: "person:dana", since: "2026-12-01T00:00:00Z", until: "2026-12-02T00:00:00Z" },
    ],
  },
};

export const T1 = "2026-11-10T09:00:00Z";
export const T2 = "2026-11-11T09:00:00Z";
export const T3 = "2026-12-01T12:00:00Z";

/** Dana as herself, user-sourced, a member of her own scope and her team's. */
export const dana: Importer = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
/** Dana's agent: the same principal, source model (ADR 0060's content actor). */
export const danaAgent: Actor = { ...dana, source: "model" };

const mine = (n: number, content: string) =>
  item(n, { scope: "person:dana", owner: "person:dana", content });

/** The workload under `policy`: every event and every check's answer, in order. */
export async function noDeclaredRowRun(policy: Policy) {
  const { plane } = fresh(policy);
  const checks: unknown[] = [];
  const write = async (who: Actor, it: MemoryItem, at: string) => {
    checks.push(await plane.checkWrite(who, it, at));
    return plane.write(who, it, at);
  };
  await write(dana, mine(1, "Dana prefers morning meetings."), T1);
  await write(danaAgent, mine(2, "Dana's salary review is in March."), T1);
  await write(danaAgent, mine(3, "Dana's health insurance renews in May."), T1);
  await write(danaAgent, mine(4, "Dana's calendar is full on Mondays."), T1);
  await write(dana, item(5, { scope: "team:core", owner: "person:dana" }), T1);
  // A retire of item 2, the same content: never judged by consent.
  const two = (await plane.readById(dana, id(2), { at: T2 })).items[0];
  if (two) await write(danaAgent, { ...two, status: "retired", version: two.version + 1 }, T2);
  // An import candidate in her person scope, then her own acceptance (ADR 0049).
  const row: ImportSource = {
    class: "semantic",
    content: "Dana's health plan covers physiotherapy.",
    confidence: 0.7,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    status: "active",
    provenance: { kind: "user" },
    ref: "engram-bundle:tw40",
  };
  const imported = importedWrite(dana, row, { id: id(6), scope: "person:dana", lineage: [] });
  await write(imported.actor, imported.item, T2);
  await plane.promote(dana, id(6), "person:dana", T2, { review: true });
  // Inside the consent block's window, by Dana herself.
  await write(dana, mine(7, "Dana is on leave this afternoon."), T3);
  await plane.read(dana, { text: "Dana", at: T3 });
  return { events: plane.events(), checks };
}

/** The golden's whole text: both runs, as main wrote them. */
export async function noDeclaredRowGolden(): Promise<string> {
  const out = {
    twin: await noDeclaredRowRun(TWIN),
    twin_consent: await noDeclaredRowRun(TWIN_CONSENT),
  };
  return `${JSON.stringify(out, null, 2)}\n`;
}

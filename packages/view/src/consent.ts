// What is not recorded, as every surface shows it (card TW40 and its review,
// F6 and F7): `engram consent`'s lines, the terminal interface's consent
// screen and the inspector's page, from POST /consent's answer. Pure: it
// labels what the plane decided and the viewer may see, and decides nothing
// (AGENTS.md rule 1). Whose act a declaration was is the agent's when the
// plane marked it so (a delegated declaration), else its event's attestation
// as card TW4's badge words say it, else the person's own unverified act (a
// declaration made at a terminal in process carries no attestation).
import type { ConsentListResponse, ConsentOptOut } from "@engram/sdk";
import { attestationBadge } from "./view.ts";

type Listed = ConsentListResponse["declared"][number];

/** The words every declare surface states about matching (F7). */
export const TOPIC_MATCH_NOTE =
  "a topic matches whole words only: plurals, other forms and paraphrase get through (salaries is not salary)";

/**
 * An opt-out's fields in words, for the person's own screen: its topic's
 * words included. One with neither topic nor source holds back every write,
 * and says so first, its window after (F8).
 */
export function consentWords(o: ConsentOptOut): string {
  const parts = [
    ...(o.topic === undefined && o.source === undefined ? ["every write"] : []),
    ...(o.topic === undefined ? [] : [`topic "${o.topic}"`]),
    ...(o.source === undefined ? [] : [`source ${o.source}`]),
    ...(o.since === undefined && o.until === undefined
      ? []
      : [`window [${o.since ?? "open"}, ${o.until ?? "open"})`]),
    ...((o.except_topics ?? []).length === 0
      ? []
      : [`except ${(o.except_topics ?? []).map((t) => `"${t}"`).join(", ")}`]),
  ];
  return parts.join(", ");
}

/** Whose act a declaration was, in TW4's words: `your agent`, a badge's label, or `you, unverified`. */
export function consentWhose(o: Pick<Listed, "agent" | "attestation">): string {
  if (o.agent) return "your agent";
  // A declaration not attested by a served surface was the person's own
  // act at a terminal (the plane takes one only from the person acting as
  // user, or an agent it marks): unverified, but not anonymous.
  const badge = o.attestation?.status === "attested" ? attestationBadge(o.attestation, true) : null;
  return badge?.label ?? "you, unverified";
}

/** The notice a list starts with when an agent declared every write and the person has not seen it; null otherwise. */
export function consentNotice(list: Pick<ConsentListResponse, "notices">): string | null {
  return list.notices === 0
    ? null
    : `${list.notices === 1 ? "Your agent declared an opt-out" : `Your agent declared ${list.notices} opt-outs`} of every write you have not seen: nothing in your scope is recorded while ${list.notices === 1 ? "it holds" : "they hold"}. Mark ${list.notices === 1 ? "it" : "each"} seen, or withdraw ${list.notices === 1 ? "it" : "them"}.`;
}

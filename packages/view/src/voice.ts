// The voice profile as every surface words it (card TW19 and its review):
// the style mark's gaps, the lock and the voice's lines, from the generated
// client's types only, shared by the inspector, the terminal interface, the
// CLI and the MCP tools so they say the same thing.
import type { StyleMarkShape, TwinVoiceResponse } from "@engram/sdk";

const num = (n: number) => String(Math.round(n * 10) / 10);

/**
 * The features a draft differs on most from the person's samples, and by how
 * much, in one line ("style gaps: emoji per text: draft 3, samples 0; ..."),
 * or null when the style is unmeasured or nothing differs much.
 */
export function styleGapsText(style: StyleMarkShape): string | null {
  if (!style.measured || style.gaps.length === 0) return null;
  return `style gaps: ${style.gaps
    .map((g) => `${g.label}: draft ${num(g.generated)}, samples ${num(g.reference)}`)
    .join("; ")}`;
}

/** The style mark in words: the match, the bound, and whether the draft is below it. */
export function styleMarkText(style: StyleMarkShape): string {
  if (!style.measured) return "style unmeasured";
  return `style match ${style.match} against your samples (bound ${style.bound})${style.below_bound ? ": below the bound, marked" : ""}`;
}

/** The lock in words, with any change of the agent's not yet seen. */
export function voiceLockText(lock: TwinVoiceResponse["lock"]): string {
  const notices = [
    ...(lock.lock_notice ? ["a notice you have not marked seen"] : []),
    ...(lock.label_hidden_by_agent
      ? ["your agent hid the AI label on a draft to you, a notice you have not marked seen"]
      : []),
  ];
  return `${lock.locked ? "locked" : "not locked"}${lock.by === null ? "" : `, last changed by ${lock.by === "agent" ? "your agent" : "you"}${lock.at === null ? "" : ` at ${lock.at}`}`}${notices.length === 0 ? "" : `; ${notices.join("; ")}`}`;
}

/** A line of a voice: its field and its text, a two-line sign-off on one line. */
export function voiceLineParts(line: string): { field: string; text: string } {
  const at = line.indexOf(": ");
  return at < 0
    ? { field: "", text: line }
    : { field: line.slice(0, at), text: line.slice(at + 2).replaceAll("\n", " / ") };
}

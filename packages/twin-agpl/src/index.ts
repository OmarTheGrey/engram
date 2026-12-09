// SPDX-License-Identifier: AGPL-3.0-only
//
// Honcho's extraction rules, ported for card TW25 (ADR 0064, decision 3).
// Source: plastic-labs/honcho, src/deriver/prompts.py, commit
// 5a6e523534e884b0b1535f423f06d91d31561750, licensed under the GNU Affero
// General Public License, version 3 (LICENSE read at the commit). This file
// is under the same licence, not the repository's Apache-2.0 (its full text
// in LICENSE beside package.json; README.md).
//
// Taken: `format_deriver_message` (each message wrapped in a tag that carries
// its index, author, target flag and time, with any `<message` inside the
// content neutralised so a message cannot forge its own tag), and the rules
// of `minimal_deriver_prompt`: facts only from the target's messages, other
// messages as context only, each fact listing the indices it rests on, an
// answer to a proposal counted as assent and a bare acknowledgement not, few
// or no facts when the target says little, no conversational mechanics, one
// independent fact each, no repeats, attribution kept, nothing left
// unresolved, and the person's id as the subject.
//
// Changed: "conclusions" and "observations" are card TW25's candidates, each
// with a type and spans (an index and a range of that message's text) in
// place of `source_indices`, and a candidate may be a verbatim quote of one
// span. Relative times are left for the runner to resolve, not resolved
// against the time attribute in the text. The peer and time attributes are
// escaped, since a peer here is any author id, not Honcho's restricted one.
// Custom instructions and the token estimates are not taken. Written in
// TypeScript.

/** Where the rules come from, for the run's record. */
export const HONCHO_SOURCE = {
  repository: "plastic-labs/honcho",
  path: "src/deriver/prompts.py",
  commit: "5a6e523534e884b0b1535f423f06d91d31561750",
  licence: "AGPL-3.0-only",
} as const;

/** A message of the batch as the prompt shows it. */
export interface HonchoMessage {
  idx: number;
  /** Who wrote it: the person's id, or the other party's. */
  peer: string;
  /** Whether the target person wrote it. */
  target: boolean;
  /** When it was written (ISO 8601), when known. */
  time: string | null;
  content: string;
}

const MESSAGE_TAG = /<(?=\/?message\b)/gi;

/** `2026-09-30T12:00:00.000Z` as Honcho's `%Y-%m-%d %H:%M:%S`. */
const honchoTime = (iso: string | null) =>
  iso === null ? "unknown" : iso.replace("T", " ").replace(/(\.\d+)?Z$/, "");

/**
 * An attribute value as the tag carries it: `&`, `"`, `<` and `>` escaped.
 * Honcho restricts peer ids to `[a-zA-Z0-9_-]` upstream; a staged record's
 * author id is any text (an address, a display name), so here it is escaped
 * and cannot close its attribute or add another (card TW25's review,
 * finding 2).
 */
const attribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One message wrapped in its tag (Honcho's format_deriver_message). */
export function formatMessage(m: HonchoMessage): string {
  const safe = m.content.replace(MESSAGE_TAG, "&lt;");
  return `<message idx="${m.idx}" peer="${attribute(m.peer)}" target="${m.target}" time="${attribute(honchoTime(m.time))}">${safe}</message>`;
}

/** The rules of Honcho's minimal deriver prompt, for the target person `person`, as card TW25's candidates. */
export function honchoRules(person: string): string {
  return [
    "Analyze messages to extract explicit atomic facts about the target peer.",
    "",
    "EXPLICIT: facts about the target peer that can be derived directly from their messages.",
    "- Transform statements into one or several candidates.",
    "- Each candidate must be self-contained, with enough context.",
    "",
    "RULES:",
    "- The target peer is the peer identified below under `Target peer:`.",
    "- A peer can be a human user, AI agent, bot, service, or other actor.",
    '- Each message is wrapped as `<message idx="N" peer="..." target="true|false" time="...">`. `target="true"` marks messages authored by the target peer; `target="false"` marks everyone else.',
    '- Extract all candidates from `target="true"` messages. Use `target="false"` messages only as context to interpret them; never derive a fact about the target peer from what another peer said, did, or reported.',
    '- When the target peer answers a question or accepts a proposal from another peer ("yes", "the first one"), the details in that question or proposal count as stated by the target peer. A bare acknowledgement ("ok", "thanks") does not.',
    '- A batch may contain few or no `target="true"` messages, even when it holds many long messages from other peers (agent turns, tool output, system notices). In that case produce few or no candidates.',
    '- For each candidate, list as spans the messages it rests on: the `target="true"` messages that state it, plus any `target="false"` message needed to interpret them (e.g. the question answered by "the first one"). Cite only messages that directly support it.',
    "- Do not record conversational mechanics (greeting, thanking, acknowledging, asking or answering a question) or anything true of nearly every participant.",
    "- Each candidate states exactly one independent fact. Keep a fact's reason, purpose, tool, place, and qualifiers attached to it. Split when a candidate joins independent facts.",
    "- Do not emit two candidates that state the same fact in different words.",
    "- Properly attribute candidates to the correct subject. If the target peer is referencing someone or something else, make that clear.",
    "- Write each paraphrase for a reader who knows only the peer id: leave no pronoun, `it`, `there`, or relative time unresolved.",
    "- Include only what is needed to identify who or what the candidate is about and to state the fact.",
    "",
    "Target peer:",
    person,
    "",
    `Write \`${person}\` as the subject of every paraphrase about this peer. Never write "the target peer" or "the user" in its place.`,
  ].join("\n");
}

// The twin interview as every surface shows it (card TW9): `engram twin
// interview`'s questions and summary, the terminal interface's interview
// screen and the inspector's interview panel, from POST /twin/interview's
// state. Pure: it words and groups what the plane returned (AGENTS.md rule 1)
// and decides nothing; the finish line itself is core's, in the state.
import type { InterviewState } from "@engram/sdk";

type QuestionState = InterviewState["questions"][number];
type Value = string | string[];

/** The facets in the profile's order, as core's FACETS lists them. */
const FACET_ORDER = [
  "identity",
  "expertise",
  "projects",
  "people",
  "decisions",
  "preferences",
  "tone",
  "boundaries",
  "employment",
] as const;

/** An answer's value on one line: a list's entries joined by "; ". */
export const answerLine = (v: Value) =>
  (typeof v === "string" ? v : v.map((e) => e.trim()).join("; ")).replace(/\s+/g, " ").trim();

/** How a question is asked: one line of text, or a list of lines, ended by an empty one. */
export const answerHow = (q: Pick<QuestionState, "answer" | "words">) =>
  q.answer === "list"
    ? `one per line, about ${q.words} words each; an empty line ends the list`
    : `about ${q.words} words`;

/** The topic's title of a question. */
export function topicOf(state: InterviewState, q: Pick<QuestionState, "topic">): string {
  return state.topics.find((t) => t.id === q.topic)?.title ?? q.topic;
}

/** The questions left to ask: the unanswered ones, or every one with `again`. */
export function toAsk(state: InterviewState, again = false): QuestionState[] {
  return again ? state.questions : state.questions.filter((q) => q.current === null);
}

/** "3 of 13 answered; your twin knows 5 things in 4 facets". */
export function interviewProgress(state: InterviewState): string {
  const k = state.knows;
  return `${state.answered} of ${state.total} answered; your twin knows ${k.facts} thing${k.facts === 1 ? "" : "s"} in ${k.facets} facet${k.facets === 1 ? "" : "s"}`;
}

/** What a question's current answer is, in a line: its standing and value, or that none is held. */
export function currentLine(q: QuestionState): string {
  const c = q.current;
  const guesses =
    q.guesses.length === 0
      ? ""
      : `; the twin guesses ${q.guesses.map((g) => `"${answerLine(g.value)}"`).join(", ")}, until you answer`;
  if (c === null) return `no answer yet${guesses}`;
  const standing = c.standing === "waiting" ? "waiting for you to accept" : c.standing;
  const held =
    q.held !== null && q.held.item_id !== c.item_id
      ? `; your held answer "${answerLine(q.held.value)}" waits for you to accept`
      : "";
  return `${standing}: ${answerLine(c.value)}${grantsLine(c)}${held}${guesses}`;
}

/**
 * Who reads an answer through a grant now, and that a new answer is shared
 * with none of them (card TW9's review): said before the person answers
 * again. The interview is always its owner's, who may see who they are.
 */
export function grantsLine(
  a: Pick<NonNullable<QuestionState["current"]>, "grants" | "grantees">,
): string {
  if (a.grants === 0) return "";
  const who = a.grantees.length === 0 ? "" : ` (${a.grantees.join(", ")})`;
  return `; read by ${a.grants === 1 ? "1 grantee" : `${a.grants} grantees`}${who} now, who stop reading it if you answer with other words: a grant was consent to these`;
}

/** What answering did, in a line, from POST /twin/interview/answer's answer. */
export function answeredLine(a: {
  outcome: "written" | "unchanged" | "conflict";
  message: string;
  fact: { facet: string; key: string };
  item: { id: string; version: number; status: string } | null;
  event: { decision: string; reason: string; policy_id: string } | null;
  dropped: { grants: number; grantees: string[] };
}): string {
  const slot = `${a.fact.facet}.${a.fact.key}`;
  if (a.outcome !== "written" || a.event === null) return `${slot}: ${a.message}`;
  if (a.event.decision !== "allow" || a.item === null)
    return `not saved: ${a.event.decision} ${a.event.reason} (${a.event.policy_id})`;
  const standing = a.item.status === "active" ? "confirmed" : `${a.item.status}, waiting for you`;
  const who = a.dropped.grantees.length === 0 ? "" : ` (${a.dropped.grantees.join(", ")})`;
  const dropped =
    a.dropped.grants === 0
      ? ""
      : `; the earlier answer's ${a.dropped.grants === 1 ? "grant" : `${a.dropped.grants} grants`}${who} not carried: a grant was consent to the old wording, so grant the new answer to share it again`;
  return `saved ${slot}, ${standing}: item ${a.item.id} v${a.item.version} (${a.event.policy_id})${dropped}`;
}

/**
 * The grant that shares one answer, as `engram grants` takes it: the item
 * just written, its class, an expiry; the colleague is the one value only
 * the person can name.
 */
export function shareCommand(share: NonNullable<InterviewState["share"]>): string {
  return `engram grants ${share.item_id} --add person:<colleague>,class=${share.class},mode=read,expires=${share.expires}`;
}

/** The share line the interview ends with, or nothing when no answer is confirmed. */
export function shareLine(state: InterviewState): string {
  const s = state.share;
  if (s === null) return "";
  return `share your ${s.facet}.${s.key} with a colleague: ${shareCommand(s)} (put their person id in place of <colleague>); nothing is shared until you do`;
}

/** One facet of the summary: its answers in the script's order. */
export interface InterviewFacet {
  facet: string;
  rows: { questionId: string; key: string; value: string; standing: string; itemId: string }[];
}

/** The answers the interview holds, grouped by facet in the profile's order. */
export function interviewByFacet(state: InterviewState): InterviewFacet[] {
  const out: InterviewFacet[] = [];
  for (const facet of FACET_ORDER) {
    const rows = state.questions
      .filter((q) => q.facet === facet && q.current !== null)
      .map((q) => ({
        questionId: q.id,
        key: q.key,
        value: answerLine(q.current?.value ?? ""),
        standing: q.current?.standing ?? "",
        itemId: q.current?.item_id ?? "",
      }));
    if (rows.length > 0) out.push({ facet, rows });
  }
  return out;
}

/** The summary as text lines, as `engram twin interview` ends: the answers by facet, then the finish line. */
export function interviewSummaryLines(state: InterviewState): string[] {
  const lines = ["", "your twin profile from the interview, by facet"];
  const facets = interviewByFacet(state);
  if (facets.length === 0) lines.push("  (no answers yet)");
  for (const f of facets) {
    lines.push(f.facet);
    for (const r of f.rows)
      lines.push(`  ${r.key}: ${r.value}${r.standing === "confirmed" ? "" : `  (${r.standing})`}`);
  }
  lines.push("", state.finish);
  const share = shareLine(state);
  if (share !== "") lines.push(share);
  return lines;
}

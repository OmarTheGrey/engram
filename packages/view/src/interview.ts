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

/** "3 of 12 answered; your twin knows 5 things in 4 facets". */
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
  return `${standing}: ${answerLine(c.value)}${guesses}`;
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
  return lines;
}

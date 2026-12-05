// The twin interview panel (card TW9): on the viewer's own person lane, the
// fixed work interview one question at a time. Opening it asks POST
// /twin/interview as the viewer (one read of the viewer's own profile);
// each Save is POST /twin/interview/answer with the viewer's typed words,
// written by the plane as the viewer's own fact (source user), the
// inspector's way to write an item. A list question takes one entry a line.
// The profile the answers build grows below, by facet, and the finish line
// is the plane's. Nothing here decides anything: what is answered, the
// standings and the decision are the answers'.
import {
  answeredLine,
  answerHow,
  currentLine,
  interviewByFacet,
  interviewProgress,
  shareCommand,
  topicOf,
} from "@engram/view";
import { useState } from "react";
import type {
  Actor,
  EngramClient,
  InterviewState,
  TwinInterviewAnswerResponse,
} from "./api/index.ts";
import { answerInterview, fetchInterview } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function InterviewPanel({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [state, setState] = useState<InterviewState | null>(null);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [saved, setSaved] = useState<TwinInterviewAnswerResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = () => {
    setBusy(true);
    setError(null);
    fetchInterview(client, viewer)
      .then((r) => {
        setState(r.state);
        const first = r.state.questions.findIndex((q) => q.current === null);
        setIndex(first < 0 ? 0 : first);
        setTyped("");
      })
      .catch((e) => setError(message(e)))
      .finally(() => setBusy(false));
  };

  const move = (step: number) => {
    if (state === null) return;
    setIndex(Math.max(0, Math.min(state.questions.length - 1, index + step)));
    setTyped("");
  };

  const save = () => {
    const q = state?.questions[index];
    if (state === null || q === undefined) return;
    // The person's words verbatim: a list's lines as its entries; core trims and drops blank lines.
    const answer = q.answer === "list" ? typed.split(/\r?\n/) : typed;
    setBusy(true);
    setError(null);
    // The answer this panel showed for the question: a re-answer replaces it, and only it.
    const own = q.current?.standing === "confirmed" && q.current.kind === "user";
    const seen =
      own && q.current !== null ? { item_id: q.current.item_id, version: q.current.version } : null;
    answerInterview(client, viewer, q.id, answer, seen)
      .then((a) => {
        setSaved(a);
        setState(a.state);
        if (a.outcome === "conflict") return;
        if (a.outcome === "written" && a.event?.decision !== "allow") return;
        setTyped("");
        const next = a.state.questions.findIndex((x, i) => i > index && x.current === null);
        setIndex(next >= 0 ? next : Math.min(a.state.questions.length - 1, index + 1));
      })
      .catch((e) => setError(message(e)))
      .finally(() => setBusy(false));
  };

  const q = state?.questions[index];
  return (
    <section className="interview" data-testid="interview-panel">
      <button type="button" data-testid="interview-open" onClick={open} disabled={busy}>
        {state === null ? "Twin interview" : "Read the interview again"}
      </button>
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {state !== null && (
        <>
          <p className="muted" data-testid="interview-progress">
            {interviewProgress(state)}
          </p>
          {q !== undefined && (
            <form
              data-testid="interview-question"
              data-question={q.id}
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <h5>
                {index + 1}/{state.total} {topicOf(state, q)}
              </h5>
              <label htmlFor="interview-answer">
                <strong>{q.question}</strong>
              </label>
              <p className="muted">
                {q.hint} ({answerHow(q)})
              </p>
              {(q.current !== null || q.guesses.length > 0) && (
                <p className="muted" data-testid="interview-current">
                  now {currentLine(q)}
                </p>
              )}
              {q.answer === "list" ? (
                <textarea
                  id="interview-answer"
                  data-testid="interview-answer"
                  rows={4}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              ) : (
                <input
                  id="interview-answer"
                  data-testid="interview-answer"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              )}
              <div className="interview-buttons">
                <button
                  type="submit"
                  data-testid="interview-save"
                  disabled={busy || typed.trim() === ""}
                >
                  Save
                </button>
                <button type="button" data-testid="interview-skip" onClick={() => move(1)}>
                  Skip
                </button>
                <button type="button" data-testid="interview-back" onClick={() => move(-1)}>
                  Back
                </button>
              </div>
            </form>
          )}
          {saved !== null && (
            <p
              data-testid="interview-saved"
              data-outcome={saved.outcome}
              data-decision={saved.event?.decision ?? ""}
              data-event={saved.event?.id ?? ""}
            >
              {answeredLine(saved)}
            </p>
          )}
          <div data-testid="interview-grown">
            <h5>Your twin so far, from your answers</h5>
            <ul>
              {interviewByFacet(state).flatMap((f) =>
                f.rows.map((r) => (
                  <li
                    key={r.itemId}
                    data-testid="interview-fact"
                    data-facet={f.facet}
                    data-id={r.itemId}
                  >
                    <span className="muted">{f.facet}</span> <strong>{r.key}</strong>: {r.value}
                    {r.standing === "confirmed" ? "" : ` (${r.standing})`}
                  </li>
                )),
              )}
            </ul>
            <p data-testid="interview-finish">{state.finish}</p>
            {state.share !== null && (
              <p className="muted" data-testid="interview-share" data-id={state.share.item_id}>
                Share your {state.share.facet}.{state.share.key} from its grants editor on your lane
                (item <code>{state.share.item_id}</code>), or at your terminal:{" "}
                <code>{shareCommand(state.share)}</code>. Nothing is shared until you do.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

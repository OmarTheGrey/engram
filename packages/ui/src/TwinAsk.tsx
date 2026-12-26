// Ask a twin, the colleague's side (card TW43; ADR 0063, decisions 6 to 9):
// at `#/ask` (and `#/ask/<person>`), a question box for a named person's
// twin. Asking is card TW13's route as the viewer (data.ts, fetchTwinAsk):
// the answer shows card TW15's label first (built by TW15's own functions,
// twin-label.ts, from the route's answer, and laid out by @engram/view's
// twinAskView), then each cited item with how far it is to be trusted and
// the membership or grant and rule that admitted it, then the stamp. The one
// refusal is laid out the same whatever its reason, with Ask the person,
// which sends the question to the person as card TW16's request (askPerson);
// the viewer's own questions are listed below with their states. Prose is
// shown only where a responder's answer reaches this read (card TW17's seam,
// twinProseOf), and never without its label. Every word from the log is a
// React text node, so markup in a memory is shown as text and never run.
// Nothing here decides: under the loopback waiver the server refuses to ask
// (the viewer is self-asserted there), and the page says so plainly.

import {
  itemHref,
  type ProsePart,
  TWIN_ASK_NOTE,
  type TwinAskView,
  twinAskView,
} from "@engram/view";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Actor, AskPersonResponse, AskStatus, EngramClient } from "./api/index.ts";
import { useLatest, useRefresh } from "./console/live.ts";
import { Time, Timed } from "./console/Time.tsx";
import { ApiError, askPerson, fetchAsks, fetchTwinAsk } from "./data.ts";
import { twinLabelling } from "./twin-label.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What the page says when the server refuses an ask from a self-asserted viewer. */
export const UNVERIFIED_ASK =
  "This inspector is served under --insecure-loopback, where the viewer is self-asserted, so the server refuses to ask a twin: a twin is read only as a verified asker. Serve the workspace with credentials (engram serve --keys or --issuer) and open the page with your own key.";

/** The element id of an evidence row, which a citation in prose links to (card TW43's fix pass, 6). */
const rowAnchor = (itemId: string) => `twin-ask-row-${itemId}`;

/**
 * A responder's prose (card TW17), its citations links to their evidence
 * rows: a click focuses the row in place (the page's address names the page,
 * so a fragment link would leave it); the link's own address is the item's
 * page.
 */
function ProseBody({ parts }: { parts: readonly ProsePart[] }) {
  return (
    <p data-testid="twin-ask-prose-body">
      {parts.map((p, i) =>
        "cite" in p ? (
          <a
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts are a fixed sequence of one body
            key={i}
            href={itemHref(p.cite)}
            data-testid="twin-ask-prose-cite"
            data-id={p.cite}
            title={p.cite}
            onClick={(e) => {
              e.preventDefault();
              const row = document.getElementById(rowAnchor(p.cite));
              row?.scrollIntoView({ block: "nearest" });
              row?.focus();
            }}
          >
            [{p.rank}]
          </a>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts are a fixed sequence of one body
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

/** One cited item: its words, its trust, and what admitted it. */
function EvidenceRow({ row }: { row: TwinAskView["rows"][number] }) {
  return (
    <li
      className="told-item twin-ask-item"
      data-testid="twin-ask-item"
      data-id={row.itemId}
      data-rule={row.policy_id}
      id={rowAnchor(row.itemId)}
      tabIndex={-1}
    >
      <a href={itemHref(row.itemId)} data-testid="twin-ask-item-open">
        <code>{row.itemId.slice(-12)}</code>
      </a>{" "}
      {row.fact !== null && <span className="muted">{row.fact}: </span>}
      <span className="told-content">{row.content}</span>
      <div className="muted told-how">
        <span data-testid="twin-ask-item-trust" data-trust={row.trust}>
          {row.trust}, {row.trustWords}
        </span>
        {" · "}
        {row.kind}, {row.class}, in {row.scope}, v{row.version} · <Timed text={row.validity} /> ·{" "}
        <span data-testid="twin-ask-item-admitted">
          <Timed text={row.admitted} />
        </span>{" "}
        · rule <code data-testid="twin-ask-item-rule">{row.policy_id}</code>
      </div>
    </li>
  );
}

/** Ask the person (card TW16): the refused question, editable, sent to the person's queue. */
function AskPersonForm({
  person,
  question,
  onSend,
}: {
  person: string;
  question: string;
  onSend: (question: string) => Promise<AskPersonResponse>;
}) {
  const [words, setWords] = useState(question);
  const [sent, setSent] = useState<AskPersonResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    onSend(words)
      .then(setSent)
      .catch((x) => setError(message(x)));
  };
  return (
    <form className="twin-ask-person" data-testid="twin-ask-person-form" onSubmit={send}>
      <p className="muted">
        Send this question to {person} themselves. It waits in their approval queue, shown to them
        alone; they answer with a note or a grant to you, or decline, and unanswered it expires.
      </p>
      <label>
        Question{" "}
        <input
          data-testid="twin-ask-person-question"
          value={words}
          maxLength={2000}
          onChange={(e) => setWords(e.target.value)}
        />
      </label>{" "}
      <button type="submit" data-testid="twin-ask-person-send" disabled={sent !== null}>
        Send to {person}
      </button>
      {sent !== null && (
        <p data-testid="twin-ask-person-result" data-decision={sent.decision}>
          {sent.decision === "allow" ? (
            <>
              Sent as question {sent.ask_id ?? ""}:{" "}
              <Timed text={sent.message} recorded={sent.event.reason} />
            </>
          ) : (
            `Not sent: ${sent.event.reason} (${sent.event.policy_id})`
          )}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** A twin's answer: the label first, then the evidence or the one refusal, then the stamp. */
function Answer({
  view,
  onAskPerson,
}: {
  view: TwinAskView;
  onAskPerson: (person: string, question: string) => Promise<AskPersonResponse>;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <section
      className="twin-ask-answer"
      data-testid="twin-ask-answer"
      data-outcome={view.outcome}
      data-read={view.readId}
    >
      <p className="twin-ask-label" role="note" data-testid="twin-ask-label">
        {view.label}
      </p>
      <h3 data-testid="twin-ask-heading">{view.heading}</h3>
      {view.prose !== null && (
        <div className="twin-ask-prose" data-testid="twin-ask-prose">
          <p className="twin-ask-label" role="note" data-testid="twin-ask-prose-label">
            {view.prose.label}
          </p>
          <ProseBody parts={view.prose.parts} />
        </div>
      )}
      {view.disclosure !== null && (
        <p className="muted" data-testid="twin-ask-disclosure">
          {view.disclosure}
        </p>
      )}
      {view.outcome === "evidence" ? (
        <ol className="told-items" data-testid="twin-ask-items">
          {view.rows.map((r) => (
            <EvidenceRow key={r.itemId} row={r} />
          ))}
        </ol>
      ) : (
        <p data-testid="twin-ask-refusal">{view.refusal}</p>
      )}
      {view.askPerson !== null && !asking && (
        <button type="button" data-testid="twin-ask-person-open" onClick={() => setAsking(true)}>
          Ask the person
        </button>
      )}
      {view.askPerson !== null && asking && (
        <AskPersonForm
          person={view.askPerson.person}
          question={view.askPerson.question}
          onSend={(q) => onAskPerson(view.askPerson?.person ?? view.person, q)}
        />
      )}
      <p className="muted twin-ask-stamp" data-testid="twin-ask-stamp">
        {view.stamp}
      </p>
    </section>
  );
}

/** The viewer's own questions to others (card TW16), each with its state. */
function YourQuestions({ asks }: { asks: readonly AskStatus[] }) {
  return (
    <section className="twin-asks" data-testid="twin-asks">
      <h3>Your questions to people</h3>
      {asks.length === 0 ? (
        <p className="muted">You have asked no one directly.</p>
      ) : (
        <ul>
          {asks.map((a) => (
            <li key={a.ask_id} data-testid="twin-asks-row" data-state={a.state}>
              {a.state}: to {a.person}, <Time iso={a.opened_at} />
              {a.question !== null && <> · “{a.question}”</>}
              {a.answer !== null && (
                <>
                  {" "}
                  · answered:{" "}
                  <a href={itemHref(a.answer.item_id)}>
                    <code>{a.answer.item_id.slice(-12)}</code>
                  </a>
                  {a.answer.expires !== null && (
                    <>
                      , shared until <Time iso={a.answer.expires} />
                    </>
                  )}
                </>
              )}
              {a.reply !== null && <> · their reply: “{a.reply}”</>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TwinAsk({
  client,
  viewer,
  person: initial,
}: {
  client: EngramClient;
  viewer: Actor;
  person: string | null;
}) {
  const [person, setPerson] = useState(initial ?? "");
  const [question, setQuestion] = useState("");
  // Card TW43's fix pass, finding 5: the time validity windows are judged at, as the terminal offers it.
  const [at, setAt] = useState("");
  const [view, setView] = useState<TwinAskView | null>(null);
  const [asked, setAsked] = useState(0);
  const [unverified, setUnverified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asks, setAsks] = useState<AskStatus[] | null>(null);

  const refresh = useRefresh();
  const latest = useLatest();
  const listAsks = useCallback(() => {
    // Refresh lists the viewer's own questions again; it never asks a twin again, which is an ask of its own.
    void refresh;
    fetchAsks(client, viewer)
      .then((r) => setAsks(r.asks))
      .catch(() => setAsks(null));
  }, [client, viewer, refresh]);
  useEffect(listAsks, [listAsks]);

  const ask = (e: FormEvent) => {
    e.preventDefault();
    const who = person.trim();
    const words = question.trim();
    if (who === "" || words === "") return;
    const newest = latest();
    setBusy(true);
    setError(null);
    fetchTwinAsk(client, viewer, who, words, at.trim())
      .then((answer) => {
        if (!newest()) return;
        setUnverified(false);
        setView(twinAskView(answer, twinLabelling, words));
        setAsked((n) => n + 1);
      })
      .catch((x) => {
        if (!newest()) return;
        setView(null);
        if (x instanceof ApiError && x.status === 403) setUnverified(true);
        else setError(message(x));
      })
      .finally(() => setBusy(false));
  };

  const sendToPerson = async (to: string, words: string) => {
    const sent = await askPerson(client, viewer, to, words);
    listAsks();
    return sent;
  };

  return (
    <section className="told twin-ask" data-testid="twin-ask">
      <h1>Ask a twin</h1>
      <p className="muted">{TWIN_ASK_NOTE}</p>
      <form className="twin-ask-form" data-testid="twin-ask-form" onSubmit={ask}>
        <label>
          Person{" "}
          <input
            data-testid="twin-ask-person"
            placeholder="person:dana"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          />
        </label>{" "}
        <label>
          Question{" "}
          <textarea
            data-testid="twin-ask-question"
            rows={2}
            maxLength={2000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>{" "}
        <label>
          Validity at{" "}
          <input
            data-testid="twin-ask-at"
            placeholder="empty for now"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </label>{" "}
        <button type="submit" data-testid="twin-ask-submit" disabled={busy}>
          Ask, as {viewer.id}
        </button>
      </form>
      {unverified && (
        <p className="error" role="alert" data-testid="twin-ask-unverified">
          {UNVERIFIED_ASK}
        </p>
      )}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {view !== null && (
        <Answer key={`${view.readId} ${asked}`} view={view} onAskPerson={sendToPerson} />
      )}
      {asks !== null && <YourQuestions asks={asks} />}
    </section>
  );
}

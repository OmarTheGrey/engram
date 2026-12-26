// The twin profile screen (card TW10, ADR 0063 decisions 1 and 5): at
// `#/twin` the viewer's own twin, at `#/twin/<person>` a person's as the
// viewer may see it. What the twin holds, by facet, confirmed apart from
// guessed, each line with its source and who can read it; and on the
// person's own lines the four acts the card names, each one call the plane
// decides: Correct (a keyed write, POST /twin/facts, card TW7), Retire (the
// item's next version retired, POST /items, after one read of the item by
// its id, refused when that item is not the version the page showed), Confirm as mine (POST /twin/confirm, card TW8), and Withhold or
// Release (POST /withhold and /withhold/release, card TW11).
//
// The page asks the plane, as the viewer: the profile (POST /twin/profile,
// one read), who can read each line (POST /who-can-read/item, which appends
// nothing) and, on the person's own page, what they hold back (POST
// /withholds, which appends nothing). @engram/view's twinScreen arranges the
// answers; it and this page hold no rule. Each act asks first, in words, and
// shows the plane's decision with its rule, reason and event, a refusal as
// it came; the profile is then read again, so the page shows the new state.

import {
  actQuestion,
  askedLines,
  askHref,
  confirmOutcome,
  correctionOf,
  correctOutcome,
  retireOf,
  retireOutcome,
  TWIN_ACT_WORDS,
  type TwinAct,
  type TwinLine,
  type TwinOutcome,
  type TwinScreenView,
  twinHref,
  twinScreen,
  withholdOutcome,
} from "@engram/view";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  Actor,
  EngramClient,
  TwinProfileResponse,
  WhoCanReadAnswer,
  WithholdListResponse,
} from "./api/index.ts";
import { useLatest, useRefresh } from "./console/live.ts";
import { Waiting } from "./console/parts.tsx";
import { Time, Timed, Window } from "./console/Time.tsx";
import {
  confirmGuess,
  correctFact,
  fetchItem,
  fetchProfile,
  fetchWhoCanRead,
  fetchWithholds,
  releaseWithhold,
  withholdItem,
  writeItem,
} from "./data.ts";
import { reasonAndNext } from "./next-step.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Loaded {
  answer: TwinProfileResponse;
  readers: Map<string, WhoCanReadAnswer>;
  withholds: WithholdListResponse | null;
}

/** The profile, who can read each line and, for the person, what they hold back: reads only. */
async function load(
  client: EngramClient,
  viewer: Actor,
  person: string,
  at: string,
): Promise<Loaded> {
  const answer = await fetchProfile(client, viewer, person, at);
  const asked = askedLines(twinScreen(answer));
  const readers = new Map(
    await Promise.all(
      asked.map(async (l) => [l.itemId, await fetchWhoCanRead(client, viewer, l.itemId)] as const),
    ),
  );
  const withholds = viewer.id === person ? await fetchWithholds(client, viewer) : null;
  return { answer, readers, withholds };
}

/** One act on one line, through the plane; the outcome as the plane gave it. */
async function perform(
  client: EngramClient,
  viewer: Actor,
  act: TwinAct,
  line: TwinLine,
  typed: string,
): Promise<TwinOutcome | string> {
  switch (act) {
    case "correct": {
      const request = correctionOf(line, typed);
      if (typeof request === "string") return request;
      return correctOutcome(line.itemId, await correctFact(client, viewer, request.fact));
    }
    case "retire": {
      // The item now, by its id; refused when it is not the version this page showed (fix pass).
      const next = retireOf(line, await fetchItem(client, viewer, line.itemId));
      if (typeof next === "string") return next;
      return retireOutcome(line.itemId, await writeItem(client, viewer, next));
    }
    case "confirm":
      return confirmOutcome(line.itemId, await confirmGuess(client, viewer, line.itemId));
    case "withhold":
      return withholdOutcome(
        "withhold",
        line.itemId,
        await withholdItem(client, viewer, line.itemId),
      );
    case "release": {
      const held = line.withheld.find((w) => w.releasable);
      if (held === undefined) return "nothing on this line is held back by a withhold you can lift";
      return withholdOutcome(
        "release",
        line.itemId,
        await releaseWithhold(client, viewer, held.id),
      );
    }
  }
}

export function TwinProfile({
  client,
  viewer,
  person,
}: {
  client: EngramClient;
  viewer: Actor;
  person: string;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState("");
  const [outcome, setOutcome] = useState<TwinOutcome | null>(null);
  const [asking, setAsking] = useState<{ act: TwinAct; line: TwinLine } | null>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [other, setOther] = useState(person);

  const refresh = useRefresh();
  const latest = useLatest();
  const read = useCallback(
    (when: string) => {
      const newest = latest();
      setBusy(true);
      setError(null);
      return load(client, viewer, person, when.trim())
        .then((l) => {
          if (newest()) setLoaded(l);
        })
        .catch((e) => {
          if (newest()) setError(message(e));
        })
        .finally(() => {
          if (newest()) setBusy(false);
        });
    },
    [client, viewer, person, latest],
  );

  // On arrival and on Refresh, at the time typed when there is one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a time half typed asks nothing
  useEffect(() => {
    void read(at);
  }, [read, refresh]);

  const view: TwinScreenView | null = useMemo(
    () =>
      loaded === null
        ? null
        : twinScreen(loaded.answer, { readers: loaded.readers, withholds: loaded.withholds }),
    [loaded],
  );

  const ask = (act: TwinAct, line: TwinLine) => {
    setProblem(null);
    setTyped(act === "correct" ? line.values.join("\n") : "");
    setAsking({ act, line });
  };

  const go = () => {
    if (asking === null) return;
    const { act, line } = asking;
    setBusy(true);
    setProblem(null);
    perform(client, viewer, act, line, typed)
      .then((r) => {
        if (typeof r === "string") {
          setProblem(r);
          setBusy(false);
          return;
        }
        setAsking(null);
        setOutcome(r);
        return read(at);
      })
      .catch((e) => {
        setError(message(e));
        setBusy(false);
      });
  };

  return (
    <section className="twin" data-testid="twin-page" data-person={person}>
      <h1>Twin profile</h1>
      <div className="twin-hero">
        <div>
          <h2 data-testid="twin-heading">
            {view?.heading ?? (viewer.id === person ? "Your twin" : `${person}'s twin`)}
          </h2>
          <p className="muted">
            {viewer.id === person
              ? "What your twin holds about you, by facet: your own words apart from the twin's guesses, each with where it came from and who can read it. Correct, retire, confirm or withhold any line; the plane decides each act."
              : `What ${person}'s twin holds that you may read: only what was granted to you. Nothing here is yours to change.`}
          </p>
          {/* Card TW43: ask this twin a question, as the viewer. */}
          {viewer.id !== person && (
            <p>
              <a href={askHref(person)} data-testid="twin-ask-link">
                Ask {person}'s twin a question
              </a>
            </p>
          )}
          {view !== null && (
            <p>
              <strong data-testid="twin-counts">{view.counts}</strong>{" "}
              <span className="muted">
                from one read through the plane (read <code>{view.readId}</code>
                {view.asOf !== null && (
                  <>
                    , as of <Time iso={view.asOf} />
                  </>
                )}
                ); {view.budget}.
              </span>
            </p>
          )}
        </div>
        <form
          className="twin-controls"
          onSubmit={(e) => {
            e.preventDefault();
            const next = other.trim();
            if (next === "" || next === person) void read(at);
            else window.location.hash = twinHref(next);
          }}
        >
          <label>
            Person
            <input
              data-testid="twin-person"
              value={other}
              onChange={(e) => setOther(e.target.value)}
            />
          </label>
          <label>
            As of
            <input
              data-testid="twin-at"
              placeholder="now"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
          </label>
          <button type="submit" data-testid="twin-read" disabled={busy}>
            Read
          </button>
        </form>
      </div>
      {view !== null && <Legend view={view} />}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {view?.paused && (
        <p className="notice" role="status" data-testid="twin-paused">
          Your twin is paused: no one but you reads your person scope until you resume it (engram
          resume).
        </p>
      )}
      {outcome !== null && <Outcome outcome={outcome} />}
      {asking !== null && (
        <div
          className="twin-dialog"
          role="dialog"
          aria-label={TWIN_ACT_WORDS[asking.act].label}
          data-testid="twin-dialog"
          data-act={asking.act}
        >
          <p data-testid="twin-dialog-question">{actQuestion(asking.act, asking.line)}</p>
          {asking.act === "correct" && (
            <label className="twin-correct">
              The right value
              {asking.line.values.length > 1 ? ", one entry a line" : ""}
              <textarea
                data-testid="twin-correct-value"
                rows={Math.max(2, asking.line.values.length)}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
          )}
          <p className="muted">
            One call, <code>{TWIN_ACT_WORDS[asking.act].route}</code>, as you; the plane decides it
            and records the decision with its rule.
          </p>
          {problem !== null && (
            <p className="error" data-testid="twin-dialog-problem">
              {problem}
            </p>
          )}
          <button type="button" data-testid="twin-dialog-go" onClick={go} disabled={busy}>
            {TWIN_ACT_WORDS[asking.act].label}
          </button>{" "}
          <button type="button" data-testid="twin-dialog-cancel" onClick={() => setAsking(null)}>
            Cancel
          </button>
        </div>
      )}
      <div className="twin-lines" data-testid="twin-lines" data-busy={busy ? "true" : "false"}>
        {view === null ? (
          <Waiting what="the twin" failed={!busy} />
        ) : (
          <Body view={view} onAct={busy || view.asOf !== null ? undefined : ask} />
        )}
      </div>
    </section>
  );
}

function Legend({ view }: { view: TwinScreenView }) {
  return (
    <div className="twin-legend">
      <ul className="twin-standings">
        {view.standings.map((s) => (
          <li
            key={s.standing}
            data-testid="twin-standing"
            data-standing={s.standing}
            data-count={s.count}
            title={s.words}
          >
            <span className={`standing ${s.standing}`}>{s.standing}</span>{" "}
            <strong>{s.count}</strong> <span className="muted">{s.words}</span>
          </li>
        ))}
      </ul>
      <div className="twin-audience" data-testid="twin-audience">
        <span className="muted">
          {view.own ? "Who reads part of your twin now:" : "Who else reads what you see:"}
        </span>{" "}
        {view.audience.length === 0 ? (
          <span data-testid="twin-audience-none">nobody but {view.own ? "you" : view.person}</span>
        ) : (
          view.audience.map((a) => (
            <span
              key={a.who}
              className="chip reader"
              data-testid="twin-audience-who"
              data-who={a.who}
              data-lines={a.lines}
            >
              {a.who}{" "}
              <span className="muted">reads {a.lines === 1 ? "1 line" : `${a.lines} lines`}</span>
            </span>
          ))
        )}
        {view.withheldCount > 0 && (
          <span className="chip held" data-testid="twin-audience-held">
            {view.withheldCount} held back
          </span>
        )}
      </div>
    </div>
  );
}

function Outcome({ outcome }: { outcome: TwinOutcome }) {
  const { reason, next } = reasonAndNext(outcome.reason);
  return (
    <p
      className={`twin-outcome ${outcome.decision}`}
      role="status"
      data-testid="twin-outcome"
      data-act={outcome.act}
      data-item={outcome.itemId}
      data-decision={outcome.decision}
      data-event={outcome.eventId ?? ""}
    >
      <span className={`decision ${outcome.decision}`}>{outcome.decision}</span>{" "}
      <strong>{TWIN_ACT_WORDS[outcome.act].label}</strong> <code>{outcome.itemId}</code>{" "}
      <code data-testid="twin-outcome-policy">{outcome.policyId}</code>:{" "}
      <span data-recorded="">{reason}</span>
      {next !== null && (
        <>
          <br />
          <strong>Next step: {next}</strong>
        </>
      )}
      {outcome.eventId !== null && <span className="muted"> (event {outcome.eventId})</span>}
    </p>
  );
}

function Body({
  view,
  onAct,
}: {
  view: TwinScreenView;
  onAct: ((act: TwinAct, line: TwinLine) => void) | undefined;
}) {
  return (
    <>
      <div className="twin-grid">
        {view.sections.map((s) => (
          <section
            key={s.facet}
            className="twin-facet"
            data-testid="twin-facet"
            data-facet={s.facet}
          >
            <h3 className="twin-facet-title">
              {s.facet} <span className="muted">{s.lines.length}</span>
            </h3>
            {s.lines.map((l) => (
              <Line key={l.itemId} line={l} onAct={onAct} />
            ))}
          </section>
        ))}
      </div>
      {view.empty.length > 0 && (
        <p className="muted" data-testid="twin-empty">
          Nothing {view.own ? "your twin holds" : "you may read"} under {view.empty.join(", ")}.
        </p>
      )}
      {view.notes.length > 0 && (
        <section className="twin-facet twin-notes" data-testid="twin-notes">
          <h3 className="twin-facet-title">
            Notes, no facet <span className="muted">{view.notes.length}</span>
          </h3>
          {view.notes.map((l) => (
            <Line key={l.itemId} line={l} onAct={onAct} />
          ))}
        </section>
      )}
      {view.waiting.length > 0 && (
        <section className="twin-facet twin-waiting" data-testid="twin-waiting">
          <h3 className="twin-facet-title">
            Waiting for you <span className="muted">your own candidates, not yet accepted</span>
          </h3>
          {view.waiting.map((l) => (
            <Line key={l.itemId} line={l} onAct={undefined} />
          ))}
        </section>
      )}
    </>
  );
}

function Line({
  line,
  onAct,
}: {
  line: TwinLine;
  onAct: ((act: TwinAct, line: TwinLine) => void) | undefined;
}) {
  const held = line.withheld.length > 0 || line.readers?.closed != null;
  return (
    <article
      className={`twin-line ${line.badge}${held ? " withheld" : ""}`}
      data-testid="twin-line"
      data-id={line.itemId}
      data-badge={line.badge}
      data-standing={line.standing ?? ""}
      data-withheld={held ? "true" : "false"}
    >
      <div className="twin-line-head">
        <span className={`standing ${line.badge}`}>{line.badge}</span> <strong>{line.label}</strong>{" "}
        <span className="twin-value" data-testid="twin-value">
          {line.value}
        </span>
        {held && (
          <span className="chip held" data-testid="twin-withheld">
            withheld
            {line.withheld[0] !== undefined && (
              <Timed
                text={` (${line.withheld[0].what}, until ${line.withheld[0].until ?? "released"})`}
              />
            )}
          </span>
        )}
      </div>
      <div className="twin-line-meta muted">
        <span data-testid="twin-source">{line.source}</span>
        {" · "}
        {line.kind}
        {line.scope === null ? "" : `, in ${line.scope}`},{" "}
        <Window from={line.valid_from} to={line.valid_to} />
        {line.policyId === null ? (
          ""
        ) : (
          <>
            , <code>{line.policyId}</code>
          </>
        )}
        {" · "}
        <code>{line.itemId}</code>
      </div>
      <Readers line={line} />
      {line.notes.map((n) => (
        <div key={n} className="muted" data-testid="twin-note">
          {n}
        </div>
      ))}
      {onAct !== undefined && line.acts.length > 0 && (
        <div className="twin-acts">
          {line.acts.map((a) => (
            <button
              key={a}
              type="button"
              className={`twin-act ${a}`}
              data-testid="twin-act"
              data-act={a}
              title={TWIN_ACT_WORDS[a].does}
              onClick={() => onAct(a, line)}
            >
              {TWIN_ACT_WORDS[a].label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function Readers({ line }: { line: TwinLine }) {
  const r = line.readers;
  if (r === null) return null;
  const reach = r.closed !== null ? "held" : r.shared ? "shared" : "private";
  return (
    <div className="twin-readers">
      <span className="muted">Who can read it:</span>{" "}
      <span className={`reach ${reach}`} data-testid="twin-readers" data-reach={reach}>
        <Timed text={r.summary} />
      </span>
      <details className="twin-why">
        <summary>why</summary>
        <ul>
          {r.readers.map((x) => (
            <li
              key={`${x.kind}:${x.who}:${x.how}`}
              className={`reader ${x.kind}`}
              data-testid="twin-reader"
              data-who={x.who}
            >
              <strong>{x.who}</strong> <Timed text={x.how} />, <code>{x.policyId}</code>:{" "}
              <Timed text={x.reason} />
            </li>
          ))}
          {r.closed !== null && (
            <li data-testid="twin-readers-closed">
              <code>{r.closed.policyId}</code>: <Timed text={r.closed.reason} />
            </li>
          )}
          {r.dormant.map((d) => (
            <li key={d.grant} data-testid="twin-readers-dormant">
              <Timed text={d.reason} />
            </li>
          ))}
        </ul>
      </details>
      {r.yoursOnly && (
        <div className="muted" data-testid="twin-readers-yours">
          Only the grants naming you are shown; its owner sees all of them.
        </div>
      )}
    </div>
  );
}

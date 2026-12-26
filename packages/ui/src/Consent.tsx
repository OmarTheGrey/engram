// What is not recorded (card TW40, ADR 0052's amendment of 2026-12-05): at
// `#/consent`, the opt-outs of the viewer's own person scope as core gives
// them (POST /consent): the ones the person declared, each with whether its
// window holds now and a Withdraw button, and the policy's own, which only
// the policy file changes. A form declares a new one: a topic, a source, or
// Incognito (nothing recorded from now for a length of time, or until a
// time), with carve-outs. Each change is one call the plane decides
// (data.ts), and its decision, rule and reason are shown before the list is
// read again. Nothing here decides: the plane refuses an agent's withdrawal
// and a declaration for another person's scope, and this page shows it.
// Card TW40's review: each declared row says whose act it was (TW4's words,
// @engram/view's consentWhose), an agent's unseen opt-out of every write is a
// notice at the top with a Seen button, the person's own act (F6); the form
// says a topic matches whole words only (F7), offers Every write, and sends
// an Incognito length for the plane to make the window from its own clock
// (F8).

import { consentNotice, consentWhose, TOPIC_MATCH_NOTE } from "@engram/view";
import { useEffect, useState } from "react";
import type {
  Actor,
  ConsentChangeResponse,
  ConsentListResponse,
  ConsentOptOut,
  EngramClient,
} from "./api/index.ts";
import { useClearOnRefresh, useRefresh } from "./console/live.ts";
import { Waiting } from "./console/parts.tsx";
import { Time, Timed } from "./console/Time.tsx";
import { declareConsent, fetchConsent, seeConsent, withdrawConsent } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const SOURCES = ["user", "document", "tool", "model", "import", "compaction", "external"] as const;

/** The Incognito lengths the form offers, in minutes. */
const LENGTHS: readonly [string, number][] = [
  ["30 minutes", 30],
  ["2 hours", 120],
  ["8 hours", 480],
  ["1 day", 1440],
  ["1 week", 10_080],
];

/** An opt-out's fields in words: its topic's words included, for the person's own screen. */
export function optOutText(o: ConsentOptOut): string {
  const parts = [
    ...(o.topic === undefined && o.source === undefined ? ["every write"] : []),
    ...(o.topic === undefined ? [] : [`topic "${o.topic}"`]),
    ...(o.source === undefined ? [] : [`source ${o.source}`]),
    ...(o.since === undefined && o.until === undefined
      ? []
      : [`from ${o.since ?? "the beginning"} until ${o.until ?? "withdrawn"}`]),
    ...((o.except_topics ?? []).length === 0
      ? []
      : [`except ${(o.except_topics ?? []).map((t) => `"${t}"`).join(", ")}`]),
  ];
  return parts.join(", ");
}

/** The form's fields. */
export interface ConsentDraft {
  /** Every write: no topic and no source, whatever the two fields hold. */
  every: boolean;
  topic: string;
  source: string;
  minutes: number;
  until: string;
  except: string;
}

/**
 * The declaration the form's fields make: absent fields left out, and an
 * Incognito length as seconds for the plane to make the window from its own
 * clock (F8), never a window from this browser's clock. Null when the fields
 * hold nothing to declare.
 */
export function draftDeclaration(
  draft: ConsentDraft,
): { opt_out: Omit<ConsentOptOut, "scope">; for_seconds?: number } | null {
  const topic = draft.every ? "" : draft.topic.trim();
  const source = draft.every ? "" : draft.source;
  const except = draft.except
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");
  const until =
    draft.minutes === 0 && draft.until.trim() !== ""
      ? { until: new Date(draft.until).toISOString() }
      : {};
  const opt_out = {
    ...(topic === "" ? {} : { topic }),
    ...(source === "" ? {} : { source: source as ConsentOptOut["source"] }),
    ...until,
    ...(except.length === 0 ? {} : { except_topics: except }),
  };
  if (!draft.every && draft.minutes === 0 && Object.keys(opt_out).length === 0) return null;
  return { opt_out, ...(draft.minutes > 0 ? { for_seconds: draft.minutes * 60 } : {}) };
}

export function Consent({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [list, setList] = useState<ConsentListResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ConsentChangeResponse | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useRefresh();
  useClearOnRefresh(setProblem);
  const [draft, setDraft] = useState<ConsentDraft>({
    every: false,
    topic: "",
    source: "",
    minutes: 0,
    until: "",
    except: "",
  });

  useEffect(() => {
    let live = true;
    void reload;
    void refresh;
    fetchConsent(client, viewer)
      .then((l) => live && setList(l))
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload, refresh]);

  const changed = (call: Promise<ConsentChangeResponse>) =>
    call
      .then((answer) => {
        setProblem(null);
        setOutcome(answer);
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

  const declaration = draftDeclaration(draft);
  const notice = list?.answered ? consentNotice(list) : null;

  return (
    <div className="consent" data-testid="consent">
      <section>
        <h1>Not recorded</h1>
        <p className="muted">
          The opt-outs of your person scope <code>{viewer.id}</code>: a write naming a topic, from a
          source or inside a window is refused, never recorded, and its refusal names the opt-out,
          never the content. You declare and withdraw your own; an agent may declare one for you but
          only you withdraw it. The plane decides each change and records it as an event.
        </p>
        {notice !== null && (
          <p className="notice" role="status" data-testid="consent-notice">
            {notice}
          </p>
        )}
        {problem !== null && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        {outcome !== null && <Outcome answer={outcome} />}
        {list === null ? (
          <Waiting what="what is not recorded" failed={problem !== null} />
        ) : !list.answered ? (
          <p className="empty" data-testid="consent-refused">
            {list.reason}
          </p>
        ) : (
          <>
            <h3>Declared for you</h3>
            {list.declared.length === 0 ? (
              <p className="empty" data-testid="consent-empty">
                None. Declare one below.
              </p>
            ) : (
              <table className="consent-table">
                <thead>
                  <tr>
                    <th>Now</th>
                    <th>Not recorded</th>
                    <th>Declared by</th>
                    <th>Act</th>
                  </tr>
                </thead>
                <tbody>
                  {list.declared.map((o) => (
                    <tr
                      key={o.id}
                      data-testid="consent-declared"
                      data-id={o.id}
                      data-active={String(o.active)}
                    >
                      <td className={o.active ? "state state-pending" : "state"}>
                        {o.active ? "in force" : "outside its window"}
                      </td>
                      <td>
                        <Timed text={optOutText(o)} /> <code className="muted">{o.id}</code>
                      </td>
                      <td data-testid="consent-whose" data-agent={String(o.agent)}>
                        {consentWhose(o)}{" "}
                        <span className="muted">
                          <Time iso={o.declared_at} />
                        </span>
                        {o.notice && <span className="muted"> (not yet seen)</span>}
                      </td>
                      <td>
                        {o.notice && (
                          <button
                            type="button"
                            data-testid="consent-seen"
                            onClick={() => changed(seeConsent(client, viewer, o.id))}
                          >
                            Seen
                          </button>
                        )}{" "}
                        <button
                          type="button"
                          data-testid="consent-withdraw"
                          onClick={() => changed(withdrawConsent(client, viewer, o.id))}
                        >
                          Withdraw
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <h3>In the policy</h3>
            {list.policy_opt_outs.length === 0 ? (
              <p className="empty" data-testid="consent-policy-empty">
                Policy <code>{list.policy}</code> holds none for your scope.
              </p>
            ) : (
              <ul className="consent-policy">
                {list.policy_opt_outs.map((p) => (
                  <li key={p.index} data-testid="consent-policy" data-active={String(p.active)}>
                    <Timed text={optOutText(p.opt_out)} />{" "}
                    <span className="muted">
                      ({p.active ? "in force" : "outside its window"}; consent.opt_outs[{p.index}]
                      of {list.policy}, changed only in its file)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <h3>Declare an opt-out</h3>
        <form
          className="consent-declare"
          onSubmit={(e) => {
            e.preventDefault();
            if (declaration === null) return;
            changed(declareConsent(client, viewer, declaration.opt_out, declaration.for_seconds));
          }}
        >
          <label>
            <input
              type="checkbox"
              data-testid="consent-every"
              checked={draft.every}
              onChange={(e) => setDraft({ ...draft, every: e.target.checked })}
            />{" "}
            Every write
          </label>{" "}
          <label>
            Topic{" "}
            <input
              data-testid="consent-topic"
              placeholder="salary, bank account"
              disabled={draft.every}
              value={draft.topic}
              onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
            />
          </label>{" "}
          <label>
            Source{" "}
            <select
              data-testid="consent-source"
              disabled={draft.every}
              value={draft.source}
              onChange={(e) => setDraft({ ...draft, source: e.target.value })}
            >
              <option value="">any</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>{" "}
          <label>
            Incognito{" "}
            <select
              data-testid="consent-incognito"
              value={String(draft.minutes)}
              onChange={(e) => setDraft({ ...draft, minutes: Number(e.target.value) })}
            >
              <option value="0">no</option>
              {LENGTHS.map(([label, minutes]) => (
                <option key={minutes} value={String(minutes)}>
                  for {label}
                </option>
              ))}
            </select>
          </label>{" "}
          <label>
            or until{" "}
            <input
              data-testid="consent-until"
              type="datetime-local"
              disabled={draft.minutes > 0}
              value={draft.until}
              onChange={(e) => setDraft({ ...draft, until: e.target.value })}
            />
          </label>{" "}
          <label>
            Except topics{" "}
            <input
              data-testid="consent-except"
              placeholder="comma-separated"
              value={draft.except}
              onChange={(e) => setDraft({ ...draft, except: e.target.value })}
            />
          </label>{" "}
          <button type="submit" data-testid="consent-declare" disabled={declaration === null}>
            Declare
          </button>
        </form>
        <p className="muted" data-testid="consent-topic-note">
          {TOPIC_MATCH_NOTE}.
        </p>
      </section>
    </div>
  );
}

function Outcome({ answer }: { answer: ConsentChangeResponse }) {
  const e = answer.event;
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      data-testid="consent-outcome"
      data-recorded=""
      data-decision={answer.decision}
    >
      {`${answer.decision}: ${e.reason}`} <code>{e.policy_id}</code>
    </p>
  );
}

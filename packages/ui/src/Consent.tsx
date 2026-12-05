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

import { useEffect, useState } from "react";
import type {
  Actor,
  ConsentChangeResponse,
  ConsentListResponse,
  ConsentOptOut,
  EngramClient,
} from "./api/index.ts";
import { declareConsent, fetchConsent, withdrawConsent } from "./data.ts";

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
    ...(o.topic === undefined ? [] : [`topic "${o.topic}"`]),
    ...(o.source === undefined ? [] : [`source ${o.source}`]),
    ...(o.since === undefined && o.until === undefined
      ? []
      : [`from ${o.since ?? "the beginning"} until ${o.until ?? "withdrawn"}`]),
    ...((o.except_topics ?? []).length === 0
      ? []
      : [`except ${(o.except_topics ?? []).map((t) => `"${t}"`).join(", ")}`]),
  ];
  return parts.length === 0 ? "every write" : parts.join(", ");
}

/** The declaration the form's fields make: absent fields left out; `now` and `minutes` make the Incognito window. */
export function draftOptOut(
  draft: { topic: string; source: string; minutes: number; until: string; except: string },
  now: Date,
): Omit<ConsentOptOut, "scope"> {
  const topic = draft.topic.trim();
  const except = draft.except
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");
  const window =
    draft.minutes > 0
      ? {
          since: now.toISOString(),
          until: new Date(now.getTime() + draft.minutes * 60_000).toISOString(),
        }
      : draft.until.trim() !== ""
        ? { until: new Date(draft.until).toISOString() }
        : {};
  return {
    ...(topic === "" ? {} : { topic }),
    ...(draft.source === "" ? {} : { source: draft.source as ConsentOptOut["source"] }),
    ...window,
    ...(except.length === 0 ? {} : { except_topics: except }),
  };
}

export function Consent({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [list, setList] = useState<ConsentListResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ConsentChangeResponse | null>(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState({ topic: "", source: "", minutes: 0, until: "", except: "" });

  useEffect(() => {
    let live = true;
    void reload;
    fetchConsent(client, viewer)
      .then((l) => live && setList(l))
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload]);

  const changed = (call: Promise<ConsentChangeResponse>) =>
    call
      .then((answer) => {
        setProblem(null);
        setOutcome(answer);
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

  const fields = draftOptOut(draft, new Date());
  const empty = Object.keys(fields).length === 0;

  return (
    <main className="consent" data-testid="consent">
      <section>
        <h2>What is not recorded</h2>
        <p className="muted">
          The opt-outs of your person scope <code>{viewer.id}</code>: a write naming a topic, from a
          source or inside a window is refused, never recorded, and its refusal names the opt-out,
          never the content. You declare and withdraw your own; an agent may declare one for you but
          only you withdraw it. The plane decides each change and records it as an event.
        </p>
        {problem !== null && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        {outcome !== null && <Outcome answer={outcome} />}
        {list === null ? (
          <p className="empty">Reading what is not recorded.</p>
        ) : !list.answered ? (
          <p className="empty" data-testid="consent-refused">
            {list.reason}
          </p>
        ) : (
          <>
            <h3>Declared by you</h3>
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
                    <th>Declared</th>
                    <th>Withdraw</th>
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
                        {optOutText(o)} <code className="muted">{o.id}</code>
                      </td>
                      <td>
                        {o.declared_by} <span className="muted">{o.declared_at}</span>
                      </td>
                      <td>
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
                    {optOutText(p.opt_out)}{" "}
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
            if (empty) return;
            changed(declareConsent(client, viewer, fields));
          }}
        >
          <label>
            Topic{" "}
            <input
              data-testid="consent-topic"
              placeholder="salary, bank account"
              value={draft.topic}
              onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
            />
          </label>{" "}
          <label>
            Source{" "}
            <select
              data-testid="consent-source"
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
          <button type="submit" data-testid="consent-declare" disabled={empty}>
            Declare
          </button>
        </form>
      </section>
    </main>
  );
}

function Outcome({ answer }: { answer: ConsentChangeResponse }) {
  const e = answer.event;
  return (
    <p
      className={`outcome decision-${answer.decision}`}
      data-testid="consent-outcome"
      data-decision={answer.decision}
    >
      {`${answer.decision}: ${e.reason}`} <code>{e.policy_id}</code>
    </p>
  );
}

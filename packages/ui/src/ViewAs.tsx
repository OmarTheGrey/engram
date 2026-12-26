// View as (card GV24): for a named actor and purpose, which of the items the
// viewer may read that actor's guard would be given (POST /guard/view-as).
// The answer stays inside the viewer's own read: an item the named actor
// reaches that the viewer may not read is never named, counted or hinted at,
// so the page shows rows and their level and category, and no total of
// anything else. The viewer's read is recorded with a reason naming the actor
// viewed; nothing is recorded in the named actor's name. A server under
// --insecure-loopback refuses it, since its viewer is self-asserted.
import {
  formatMemberships,
  LEVELS,
  scopeProblem,
  VIEW_AS_LIMITS,
  type ViewAsLine,
  viewAsHeadline,
  viewAsLines,
  viewAsMix,
  viewerFrom,
} from "@engram/view";
import { useEffect, useRef, useState } from "react";
import type { Actor, EngramClient, ViewAsResponse } from "./api/index.ts";
import { BarList } from "./console/charts.tsx";
import { type Column, DataTable } from "./console/DataTable.tsx";
import { Id } from "./console/Id.tsx";
import { useLatest, useRefresh } from "./console/live.ts";
import { Load, type Loaded, Page, Panel } from "./console/parts.tsx";
import { fetchPolicy, fetchViewAs, loaded } from "./govern-data.ts";

const columns: Column<ViewAsLine>[] = [
  {
    key: "rank",
    header: "Your rank",
    cell: (r) => r.rank,
    value: (r) => r.rank,
    align: "right",
    mono: true,
  },
  { key: "text", header: "Item", cell: (r) => r.text, value: (r) => r.text, prose: true },
  { key: "scope", header: "Scope", cell: (r) => r.scope, value: (r) => r.scope },
  {
    key: "level",
    header: "Level",
    cell: (r) => <span className={`level-${r.level}`}>{r.level}</span>,
    value: (r) => ["public", "normal", "private", "sensitive"].indexOf(r.level),
  },
  { key: "category", header: "Category", cell: (r) => r.category, value: (r) => r.category },
  {
    key: "rule",
    header: "Admitted to them by",
    cell: (r) => <code>{r.admittedBy}</code>,
    value: (r) => r.admittedBy,
  },
  { key: "id", header: "Id", cell: (r) => <Id id={r.id} />, value: (r) => r.id },
];

export function ViewAs({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [id, setId] = useState("");
  const [level, setLevel] = useState<string>("person");
  const [memberships, setMemberships] = useState("");
  const [question, setQuestion] = useState("");
  const [purpose, setPurpose] = useState("");
  const [k, setK] = useState("10");
  const refresh = useRefresh();
  const [purposes, setPurposes] = useState<Loaded<string[]>>({ state: "loading" });
  const [problem, setProblem] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Loaded<ViewAsResponse> | null>(null);
  const latest = useLatest();
  // What was last asked, which Refresh asks again, whatever is half typed since.
  const asked = useRef<Parameters<typeof fetchViewAs>[2] | null>(null);
  useEffect(() => {
    let live = true;
    void refresh;
    void loaded(fetchPolicy(client).then((p) => [...(p.policy.purposes?.list ?? [])])).then(
      (v) => live && setPurposes(v),
    );
    return () => {
      live = false;
    };
  }, [client, refresh]);
  const submit = () => {
    const as = viewerFrom(id, level, memberships);
    if (typeof as === "string") return setProblem(as);
    const scope = scopeProblem(as.memberships);
    if (scope !== null) return setProblem(scope);
    if (question.trim() === "")
      return setProblem("Type the question their assistant would be asked.");
    const cap = Number(k);
    if (!Number.isInteger(cap) || cap < 1 || cap > 100)
      return setProblem("The cap is a whole number from 1 to 100.");
    setProblem(null);
    asked.current = {
      as,
      question: question.trim(),
      ...(purpose === "" ? {} : { purpose }),
      k: cap,
    };
    setAnswer({ state: "loading" });
    ask();
  };
  const ask = () => {
    if (asked.current === null) return;
    // An answer that comes late never replaces a newer one (card GV24's review, finding 10).
    const newest = latest();
    void loaded(fetchViewAs(client, viewer, asked.current)).then((v) => {
      if (newest()) setAnswer(v);
    });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again only when Refresh is pressed
  useEffect(ask, [refresh]);
  return (
    <Page
      title="View as"
      summary="What another actor's guard would be given for a question, among what you may read yourself."
      about="Your own read of the question, then the guard of the actor you describe over the items it returned. Your read is recorded with the description; nothing is recorded in their name."
      routes={["POST /guard/view-as", "GET /policy"]}
      testid="view-as"
    >
      <Panel
        title="Whose guard, for what question"
        note="Describe them as you know them. The server does not check the description, and the answer never leaves your own read."
        testid="view-as-form-panel"
      >
        <form
          className="form-row"
          data-testid="view-as-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label>
            Their id
            <input
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="person:sam"
              data-testid="view-as-id"
            />
          </label>
          <label>
            Level
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              data-testid="view-as-level"
            >
              {LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            Their scopes
            <input
              value={memberships}
              onChange={(e) => setMemberships(e.target.value)}
              placeholder={formatMemberships(["person:sam", "team:core"])}
              data-testid="view-as-memberships"
            />
          </label>
          <label>
            Question
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="release freeze"
              data-testid="view-as-question"
            />
          </label>
          <label>
            Purpose
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              data-testid="view-as-purpose"
            >
              <option value="">none</option>
              {(purposes.state === "ready" ? purposes.data : []).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Cap
            <input
              value={k}
              onChange={(e) => setK(e.target.value)}
              inputMode="numeric"
              className="short"
              data-testid="view-as-k"
            />
          </label>
          <button type="submit" className="primary" data-testid="view-as-submit">
            View as
          </button>
          {problem !== null && (
            <span className="error" role="alert" data-testid="view-as-problem">
              {problem}
            </span>
          )}
        </form>
        {purposes.state !== "ready" && purposes.state !== "loading" && (
          <Load value={purposes} what="the policy's purposes" ready={() => null} />
        )}
      </Panel>
      {answer === null ? (
        <p className="panel-state" data-testid="view-as-idle">
          Name an actor and a question to see what their guard would be given of what you read.
        </p>
      ) : (
        <Load
          value={answer}
          what="the view"
          next={{
            refused:
              "this server takes actors as they assert themselves; serve with --keys or --issuer, or view in process (memory_view_as)",
            invalid: "correct the id, a scope or the purpose, as the message says, then ask again",
          }}
          ready={(v) => {
            const lines = viewAsLines(v);
            const mix = viewAsMix(v);
            return (
              <div className="panels">
                <Panel title="What they would be given" wide testid="view-as-result">
                  <p className="rows-note" data-testid="view-as-headline">
                    {viewAsHeadline(v)}
                  </p>
                  <DataTable
                    rows={lines}
                    columns={columns}
                    rowKey={(r) => r.id}
                    label="items they would be given"
                    testid="view-as-table"
                    empty="None of what you read would reach them."
                  />
                  <ul className="limits" data-testid="view-as-limits">
                    {VIEW_AS_LIMITS.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                    <li>
                      Your read{" "}
                      <span data-testid="view-as-read">
                        <Id id={v.decision_id} />
                      </span>{" "}
                      under {v.policy} records this view and the description.
                    </li>
                  </ul>
                </Panel>
                <Panel title="By level" testid="view-as-levels">
                  <BarList rows={mix.levels} label="Items by level" plain names />
                </Panel>
                <Panel title="By category" testid="view-as-categories">
                  <BarList rows={mix.categories} label="Items by category" plain names />
                </Panel>
              </div>
            );
          }}
        />
      )}
    </Page>
  );
}

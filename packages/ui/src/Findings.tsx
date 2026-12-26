// The findings view (card E8.7): at `#/findings`, the open lint findings core's
// projection gives the viewer (POST /findings), grouped by lint and linted
// scope, the most serious first. Each finding names its item (its content
// only when the read filter returns it to the viewer, else its id), the
// lint's message and evidence, and offers three resolve actions: retire, move
// to another scope, add provenance. Each is one call the plane decides
// (data.ts): the item's next version written through the write gate, whose
// decision, rule and reason the view shows before the findings are read
// again. A finding answered by an allowed change is gone from the list; a
// deny leaves it open. Nothing here decides: the form only names an action.

import {
  type ActionKind,
  actionFrom,
  emptyResolveDraft,
  type FindingGroup,
  findingGroups,
  findingSubject,
  itemHref,
  RESOLVE_ACTIONS,
  type ResolveDraft,
  type ResolveOutcome,
  resolveOutcome,
  retireQuestion,
  scopeChoices,
  suggestedAction,
} from "@engram/view";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Actor, EngramClient, FindingAction, OpenFinding } from "./api/index.ts";
import { Id } from "./console/Id.tsx";
import { useClearOnRefresh, useRefresh } from "./console/live.ts";
import { Page, State, toneOf, Waiting } from "./console/parts.tsx";
import { Time, Timed } from "./console/Time.tsx";
import { fetchFindings, resolveFinding } from "./data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Findings({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [findings, setFindings] = useState<OpenFinding[] | null>(null);
  const [policy, setPolicy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ResolveOutcome | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useRefresh();
  useClearOnRefresh(setProblem);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let live = true;
    void reload;
    void refresh;
    fetchFindings(client, viewer)
      .then((answer) => {
        if (!live) return;
        setFindings(answer.findings);
        setPolicy(answer.policy);
      })
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload, refresh]);

  // The plane's decision takes the focus, so a keyboard or screen reader user hears it.
  useEffect(() => {
    if (outcome !== null) outcomeRef.current?.focus();
  }, [outcome]);

  const groups = useMemo(() => findingGroups(findings ?? []), [findings]);

  const resolve = (findingId: string, action: FindingAction) =>
    resolveFinding(client, viewer, findingId, action)
      .then((r) => {
        setProblem(null);
        setOutcome(resolveOutcome(r));
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

  return (
    <Page
      title="Findings"
      summary="What a lint found in memories you may see. Each stays open until a change to its item answers it."
      about={
        <>
          The open findings of the lints, those you may see, under policy{" "}
          <code data-testid="findings-policy">{policy}</code>. Each action writes the item's next
          version through the plane, which decides it and records it as an event.
        </>
      }
      aboutTitle="How a finding is resolved"
      testid="findings"
    >
      {problem !== null && (
        <p className="error" role="alert" data-testid="findings-problem">
          {problem}
        </p>
      )}
      {outcome !== null && <Outcome outcome={outcome} focusRef={outcomeRef} />}
      {findings === null ? (
        <Waiting what="the findings" failed={problem !== null} />
      ) : groups.length === 0 ? (
        <p className="empty" data-testid="findings-empty">
          No open findings you may see. Lint a scope you are a member of to look for some.
        </p>
      ) : (
        groups.map((g) => <Group key={g.key} group={g} viewer={viewer} onResolve={resolve} />)
      )}
    </Page>
  );
}

function Group({
  group,
  viewer,
  onResolve,
}: {
  group: FindingGroup;
  viewer: Actor;
  onResolve: (findingId: string, action: FindingAction) => void;
}) {
  const titleId = `group-${group.key.replace(/[^A-Za-z0-9_-]/g, "-")}`;
  return (
    <section
      className="panel"
      data-testid="finding-group"
      data-lint={group.lintId}
      data-scope={group.scope}
      aria-labelledby={titleId}
    >
      <header className="panel-head">
        <h2 id={titleId}>{group.lintId}</h2>
        <State tone={toneOf(group.severity ?? "none")}>{group.severity ?? "no severity"}</State>
        <p className="panel-note">
          {group.findings.length} {group.findings.length === 1 ? "finding" : "findings"} in{" "}
          {group.scope}
        </p>
      </header>
      <div className="panel-body entries">
        {group.findings.map((f) => (
          <Finding key={f.id} finding={f} viewer={viewer} onResolve={onResolve} />
        ))}
      </div>
    </section>
  );
}

function Finding({
  finding: f,
  viewer,
  onResolve,
}: {
  finding: OpenFinding;
  viewer: Actor;
  onResolve: (findingId: string, action: FindingAction) => void;
}) {
  // Nothing is preselected (review finding E8.7-2): the viewer picks.
  const [draft, setDraft] = useState<ResolveDraft>(() => emptyResolveDraft());
  const [problem, setProblem] = useState<string | null>(null);
  // A retire asks first, naming the item (review finding E8.7-10).
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // The question takes the focus, so the keyboard answers it next.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);
  const subject = findingSubject(f);
  const choices = scopeChoices(viewer, f);
  const chosen = RESOLVE_ACTIONS.find((a) => a.kind === draft.kind);
  const usually = RESOLVE_ACTIONS.find((a) => a.kind === suggestedAction(f.lint_id));
  const set = (key: keyof ResolveDraft) => (value: string) => setDraft({ ...draft, [key]: value });
  const field = (name: string) => `finding-${f.id}-${name}`;
  return (
    <article
      className="entry"
      data-testid="finding"
      data-id={f.id}
      data-item={f.item_id}
      data-lint={f.lint_id}
      aria-labelledby={field("subject")}
    >
      <h3
        className="entry-title"
        id={field("subject")}
        data-testid="finding-subject"
        data-readable={String(subject.readable)}
      >
        {subject.readable ? subject.text : <Id id={subject.text} />}
      </h3>
      {!subject.readable && (
        <p className="muted">You may not read this item now; it is named by its id alone.</p>
      )}
      <p data-testid="finding-message" data-recorded="">
        {f.message}
      </p>
      {f.evidence !== "" && <p className="muted">Evidence: {f.evidence}</p>}
      <p className="muted">
        Found by {f.linter} at <Time iso={f.ts} /> under <code>{f.policy_id}</code>.{" "}
        <a href={itemHref(f.item_id)}>The item's page</a>
      </p>
      <form
        className="resolve"
        onSubmit={(e) => {
          e.preventDefault();
          const action = actionFrom(draft);
          if (typeof action === "string") return setProblem(action);
          setProblem(null);
          if (action.kind === "retire" && !confirming) return setConfirming(true);
          setConfirming(false);
          onResolve(f.id, action);
        }}
      >
        <fieldset>
          <legend className="sr-only">Resolve it by</legend>
          {RESOLVE_ACTIONS.map((a) => (
            <label key={a.kind}>
              <input
                type="radio"
                name={field("kind")}
                value={a.kind}
                data-testid={`resolve-kind-${a.kind}`}
                checked={draft.kind === a.kind}
                onChange={() => {
                  setConfirming(false);
                  setDraft({ ...draft, kind: a.kind as ActionKind });
                }}
              />
              {a.label}
              {a.kind === usually?.kind && (
                <span className="hint" data-testid="resolve-recommended">
                  recommended
                </span>
              )}
            </label>
          ))}
        </fieldset>
        {draft.kind === "edit-scope" && (
          <label>
            Scope
            <select
              data-testid="resolve-scope"
              value={draft.scope}
              onChange={(e) => set("scope")(e.target.value)}
            >
              <option value="">choose a scope</option>
              {choices.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        {draft.kind === "add-provenance" && (
          <>
            <label>
              Provenance ref
              <input
                data-testid="resolve-ref"
                placeholder="doc/handbook#freeze or an item id"
                value={draft.ref}
                onChange={(e) => set("ref")(e.target.value)}
              />
            </label>
            <label>
              Model (optional)
              <input
                data-testid="resolve-model"
                placeholder="provider/model-id"
                value={draft.model}
                onChange={(e) => set("model")(e.target.value)}
              />
            </label>
            <label>
              Session entry (optional)
              <input
                data-testid="resolve-session"
                value={draft.sessionEntryId}
                onChange={(e) => set("sessionEntryId")(e.target.value)}
              />
            </label>
          </>
        )}
        <p className="muted wide" data-testid="resolve-note">
          {chosen?.note ?? "Choose an action."}
        </p>
        {confirming ? (
          <span role="alertdialog" aria-label="Confirm the retire" data-testid="resolve-confirm">
            <span data-testid="resolve-question">
              <Timed text={retireQuestion(f)} />
            </span>{" "}
            <button
              type="submit"
              className="danger"
              data-testid="resolve-confirm-yes"
              ref={confirmRef}
            >
              Retire it
            </button>{" "}
            <button
              type="button"
              data-testid="resolve-confirm-no"
              onClick={() => setConfirming(false)}
            >
              Keep it
            </button>
          </span>
        ) : (
          <button
            type="submit"
            className={draft.kind === "retire" ? "danger" : "primary"}
            data-testid="resolve-submit"
            disabled={draft.kind === null}
          >
            {chosen?.label ?? "Resolve"}
          </button>
        )}
        {problem !== null && (
          <span className="error" role="alert" data-testid="resolve-problem">
            {problem}
          </span>
        )}
      </form>
    </article>
  );
}

function Outcome({
  outcome: o,
  focusRef,
}: {
  outcome: ResolveOutcome;
  focusRef: RefObject<HTMLParagraphElement | null>;
}) {
  return (
    <p
      ref={focusRef}
      tabIndex={-1}
      role="status"
      className="outcome"
      data-testid="findings-outcome"
      data-finding={o.findingId}
      data-action={o.action}
      data-decision={o.decision}
      data-op={o.op}
      data-event={o.eventId}
    >
      <State tone={toneOf(o.decision)}>{o.decision}</State>
      {` ${o.action} of `}
      {o.itemId === null ? "the item" : <Id id={o.itemId} copy={false} />}
      {`: ${o.op} event, `}
      <span data-recorded="">{o.reason}</span>{" "}
      <code data-testid="findings-outcome-policy">{o.policyId}</code>
    </p>
  );
}

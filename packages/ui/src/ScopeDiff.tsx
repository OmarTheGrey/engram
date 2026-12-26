// The diff screen (card E8.10): at `#/diff`, the viewer picks one of its
// member scopes and two points, each a time or an event seq, and sees the
// items added, removed and changed between them (core's scopeDiff through
// POST /diff, data.ts). The first point defaults to the viewer's last visit
// to that scope's diff, kept in this browser only, else to a day before the
// server's clock; the second to the clock. A changed item's content is shown
// with the item page's TextDiff, every other field as two values. Only a
// comparison up to now is kept as a visit, and a kept visit the server
// refuses (a time after its clock) is forgotten and the default asked
// instead (review finding E8.10-5). Which items
// appear, which versions are withheld and which fields differ are core's
// answer; nothing here decides (AGENTS.md rule 1).

import {
  countsText,
  type DiffRow,
  type DiffSection,
  diffSections,
  forgetsVisit,
  itemHref,
  type PointKind,
  pointFrom,
  sideText,
  visitToRemember,
} from "@engram/view";
import { useCallback, useEffect, useId, useState } from "react";
import type { Actor, DiffPoint, EngramClient, ScopeDiff } from "./api/index.ts";
import { Id } from "./console/Id.tsx";
import { useLatest, useRefresh } from "./console/live.ts";
import { Page } from "./console/parts.tsx";
import { Timed } from "./console/Time.tsx";
import { ApiError, fetchDiff } from "./data.ts";
import { TextDiff } from "./TextDiff.tsx";
import { browserStorage, readVisit, type StorageOf, writeVisit } from "./visit.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface PointDraft {
  kind: PointKind;
  text: string;
}

/** The first point's draft: the last visit when there is one, else the server's default. */
const fromDraft = (storage: StorageOf, viewer: string, scope: string): PointDraft => {
  const visit = readVisit(storage, viewer, scope);
  return visit === null ? { kind: "default", text: "" } : { kind: "at", text: visit };
};

const DEFAULT_DRAFT: PointDraft = { kind: "default", text: "" };

export function ScopeDiffScreen({
  client,
  viewer,
  storage = browserStorage,
}: {
  client: EngramClient;
  viewer: Actor;
  storage?: StorageOf;
}) {
  const scopes = viewer.memberships;
  const [scope, setScope] = useState(scopes[0] ?? "");
  const [from, setFrom] = useState<PointDraft>(() =>
    fromDraft(storage, viewer.id, scopes[0] ?? ""),
  );
  const [to, setTo] = useState<PointDraft>({ kind: "default", text: "" });
  const [diff, setDiff] = useState<ScopeDiff | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scopeField = useId();

  const refresh = useRefresh();
  const latest = useLatest();
  const compare = useCallback(
    (forScope: string, a: PointDraft, b: PointDraft) => {
      const pa = pointFrom(a.kind, a.text);
      const pb = pointFrom(b.kind, b.text);
      if (typeof pa === "string" || typeof pb === "string") {
        setProblem(typeof pa === "string" ? `First point: ${pa}` : `Second point: ${pb}`);
        return;
      }
      // A comparison of the scope left behind never lands under the scope chosen since.
      const newest = latest();
      setBusy(true);
      setProblem(null);
      fetchDiff(client, viewer, forScope, pa as DiffPoint | undefined, pb as DiffPoint | undefined)
        .then((d) => {
          if (!newest()) return;
          setDiff(d);
          const visit = visitToRemember(b.kind, d);
          if (visit !== null) writeVisit(storage, viewer.id, forScope, visit);
        })
        .catch((e) => {
          if (!newest()) return;
          // A kept visit the server refuses as after now (a clock that went back):
          // forget it, ask the default. Any other refusal is shown, and From and
          // the kept visit stay as they were (verification V-2).
          const kept = readVisit(storage, viewer.id, forScope);
          if (
            e instanceof ApiError &&
            forgetsVisit(e.status, e.message, a.kind, a.text, b.kind, kept)
          ) {
            writeVisit(storage, viewer.id, forScope, null);
            setFrom(DEFAULT_DRAFT);
            compare(forScope, DEFAULT_DRAFT, b);
            return;
          }
          setProblem(message(e));
        })
        .finally(() => newest() && setBusy(false));
    },
    [client, viewer, storage, latest],
  );

  // The first comparison runs on arrival, from the last visit (or a day ago) to now, and again on Refresh.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on arrival and on Refresh alone
  useEffect(() => {
    if (scope !== "") compare(scope, from, to);
  }, [refresh]);

  const chooseScope = (next: string) => {
    // What was asked for the scope left behind is no longer waited for.
    latest();
    setBusy(false);
    setScope(next);
    setFrom(fromDraft(storage, viewer.id, next));
    setDiff(null);
  };

  return (
    <Page
      title="Scope diff"
      summary="What came into a scope, what left it and what changed, between two points of the log."
      about="A scope you may read as a member. Each side is what a read would have shown you then. A version the timeline would not show you now is withheld, and an item you could read at neither point is not counted. Comparing records nothing."
      aboutTitle="What is compared, and what is not counted"
      testid="scope-diff"
    >
      {scopes.length === 0 ? (
        <p className="empty" data-testid="scope-diff-no-scope">
          The viewer is a member of no scope. Name its member scopes above.
        </p>
      ) : (
        <form
          className="scope-diff-form"
          onSubmit={(e) => {
            e.preventDefault();
            compare(scope, from, to);
          }}
        >
          <div>
            <label htmlFor={scopeField}>Scope</label>
            <select
              id={scopeField}
              data-testid="scope-diff-scope"
              value={scope}
              onChange={(e) => chooseScope(e.target.value)}
            >
              {scopes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <PointField
            name="From"
            testId="scope-diff-from"
            draft={from}
            defaultText="a day before now"
            onChange={setFrom}
          />
          <PointField
            name="To"
            testId="scope-diff-to"
            draft={to}
            defaultText="now"
            onChange={setTo}
          />
          <button type="submit" className="primary" data-testid="scope-diff-run" disabled={busy}>
            Compare
          </button>
        </form>
      )}
      {problem !== null && (
        <p className="error" role="alert" data-testid="scope-diff-problem">
          {problem}
        </p>
      )}
      <div aria-live="polite" aria-busy={busy}>
        {diff !== null && <Answer diff={diff} />}
      </div>
    </Page>
  );
}

function PointField({
  name,
  testId,
  draft,
  defaultText,
  onChange,
}: {
  name: string;
  testId: string;
  draft: PointDraft;
  defaultText: string;
  onChange: (draft: PointDraft) => void;
}) {
  const hint = useId();
  const kind = useId();
  const value = useId();
  return (
    <fieldset className="scope-diff-point">
      <legend className="sr-only">{name}</legend>
      {/* Each control's name carries its fieldset's, so From and To never share one (E8.10-8). */}
      <div>
        <label htmlFor={kind}>
          <span>{name}</span>
          <span className="sr-only">: Kind</span>
        </label>
        <select
          id={kind}
          data-testid={`${testId}-kind`}
          value={draft.kind}
          onChange={(e) => onChange({ ...draft, kind: e.target.value as PointKind })}
        >
          <option value="default">{defaultText}</option>
          <option value="at">a time</option>
          <option value="seq">an event seq</option>
        </select>
      </div>
      {draft.kind !== "default" && (
        <div>
          <label htmlFor={value}>
            <span className="sr-only">{name}: </span>
            {draft.kind === "at" ? "Time (UTC)" : "Seq"}
          </label>
          <input
            id={value}
            data-testid={testId}
            aria-describedby={hint}
            value={draft.text}
            placeholder={draft.kind === "at" ? "2026-11-01" : "-1"}
            onChange={(e) => onChange({ ...draft, text: e.target.value })}
          />{" "}
          <span id={hint} className="muted">
            {draft.kind === "at"
              ? "a UTC day or time, as 2026-11-01 or 2026-11-01T12:00:00Z"
              : "after this event; -1 is before the first"}
          </span>
        </div>
      )}
    </fieldset>
  );
}

function Answer({ diff }: { diff: ScopeDiff }) {
  if (!diff.answered)
    return (
      <p className="empty" data-testid="scope-diff-refused">
        {diff.reason}
      </p>
    );
  const sections = diffSections(diff);
  return (
    <div data-testid="scope-diff-answer" data-scope={diff.scope}>
      <dl className="scope-diff-sides">
        <dt>First point</dt>
        <dd data-testid="scope-diff-side-from">
          {diff.from && <Timed text={sideText(diff.from)} />}
        </dd>
        <dt>Second point</dt>
        <dd data-testid="scope-diff-side-to">{diff.to && <Timed text={sideText(diff.to)} />}</dd>
      </dl>
      <p data-testid="scope-diff-counts">
        <strong>{countsText(diff)}</strong>{" "}
        {(["added", "removed", "changed", "unchanged"] as const).map((k) => (
          <span key={k} hidden data-testid={`scope-diff-count-${k}`} data-count={diff.counts[k]} />
        ))}
      </p>
      {sections.map((s) => (
        <Section key={s.change} section={s} />
      ))}
    </div>
  );
}

function Section({ section }: { section: DiffSection }) {
  const heading = useId();
  return (
    <section
      className={`scope-diff-section ${section.change}`}
      aria-labelledby={heading}
      data-testid="scope-diff-section"
      data-change={section.change}
    >
      <h3 id={heading}>
        {section.title} ({section.rows.length})
      </h3>
      {section.rows.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul>
          {section.rows.map((r) => (
            <Row key={r.itemId} row={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ row }: { row: DiffRow }) {
  return (
    <li
      className="entry"
      data-testid="scope-diff-entry"
      data-change={row.change}
      data-id={row.itemId}
    >
      <p>
        <Id id={row.itemId} href={itemHref(row.itemId)} />{" "}
        <span className="muted" data-testid="scope-diff-cause">
          {row.cause}
        </span>
      </p>
      {row.content !== null && row.change !== "changed" && (
        <p data-testid="scope-diff-content">{row.content}</p>
      )}
      {row.withheld !== null && (
        <p className="muted" data-testid="scope-diff-withheld">
          {row.withheld}
        </p>
      )}
      {row.change === "changed" && row.fields.length === 0 && !row.fieldsWithheld && (
        <p className="muted">Changed only in what you may not see of it.</p>
      )}
      {row.fields.map((f) =>
        f.text ? (
          <TextDiff
            key={f.field}
            before={f.before}
            after={f.after}
            beforeLabel="Content at the first point"
            afterLabel="Content at the second point"
          />
        ) : null,
      )}
      {row.fields.some((f) => !f.text) && (
        <table className="scope-diff-fields" data-testid="scope-diff-fields">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">At the first point</th>
              <th scope="col">At the second point</th>
            </tr>
          </thead>
          <tbody>
            {row.fields
              .filter((f) => !f.text)
              .map((f) => (
                <tr key={f.field} data-testid="scope-diff-field" data-field={f.field}>
                  <th scope="row">{f.label}</th>
                  <td>
                    <Timed text={f.before} />
                  </td>
                  <td>
                    <Timed text={f.after} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </li>
  );
}

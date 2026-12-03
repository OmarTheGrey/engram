// The Knowledge screens (card E9.3): at `#/knowledge`, the sources the viewer
// is shown items of, a source's lineage panel (the items whose provenance
// cites it, each with its source revision, its versions, its supersession
// links and the viewer's own reads that returned it), and the open conflicts
// between two items, each settled by superseding the earlier side by the
// later (card L6's close) or retiring the later (card E8.7's retire). Every
// call goes through the generated client (knowledge-data.ts, data.ts); what
// the viewer may see is core's answer, and every resolution is the write
// gate's decision, shown with its event's rule and reason before the lists
// are read again. Nothing here decides: the view labels what the answers hold.

import {
  type ConflictOutcome,
  type ConflictView,
  conflictOutcome,
  conflictView,
  FINDINGS_HASH,
  itemHref,
  type LineageRow,
  type LinkedId,
  lineageRows,
  READS_NOTE,
  readCount,
  retireFlaggedQuestion,
  shortHash,
  sourceLabel,
  supersedeQuestion,
} from "@engram/view";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type {
  Actor,
  EngramClient,
  LineageResponse,
  OpenConflict,
  SourceSummary,
} from "./api/index.ts";
import { resolveFinding } from "./data.ts";
import { fetchConflicts, fetchLineage, fetchSources, supersedeConflict } from "./knowledge-data.ts";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Knowledge({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [sources, setSources] = useState<SourceSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lineage, setLineage] = useState<LineageResponse | null>(null);
  const [conflicts, setConflicts] = useState<OpenConflict[] | null>(null);
  const [policy, setPolicy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ConflictOutcome | null>(null);
  // A resolution reads the sources, the lineage and the conflicts again.
  const [reload, setReload] = useState(0);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let live = true;
    void reload;
    Promise.all([fetchSources(client, viewer), fetchConflicts(client, viewer)])
      .then(([s, c]) => {
        if (!live) return;
        setSources(s);
        setConflicts(c.conflicts);
        setPolicy(c.policy);
      })
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, reload]);

  useEffect(() => {
    let live = true;
    void reload;
    if (selected === null) return setLineage(null);
    fetchLineage(client, viewer, selected)
      .then((l) => live && setLineage(l))
      .catch((e) => live && setProblem(message(e)));
    return () => {
      live = false;
    };
  }, [client, viewer, selected, reload]);

  // The plane's decision takes the focus, so a keyboard or screen reader user hears it.
  useEffect(() => {
    if (outcome !== null) outcomeRef.current?.focus();
  }, [outcome]);

  const settle = (findingId: string, how: "supersede" | "retire") =>
    (how === "supersede"
      ? supersedeConflict(client, viewer, findingId)
      : resolveFinding(client, viewer, findingId, { kind: "retire" })
    )
      .then((r) => {
        setProblem(null);
        setOutcome(conflictOutcome(findingId, how, r.event));
        setReload((n) => n + 1);
      })
      .catch((e) => setProblem(message(e)));

  return (
    <main className="knowledge" data-testid="knowledge">
      {problem !== null && (
        <p className="error" role="alert" data-testid="knowledge-problem">
          {problem}
        </p>
      )}
      <section aria-labelledby="sources-title" className="sources">
        <h2 id="sources-title">Sources</h2>
        <p className="muted">
          Each source the items you may read cite: a document by its path and the hash of the
          revision each item records, or any other provenance ref. Choose one for its lineage.
        </p>
        {sources === null ? (
          <p className="empty">Reading the sources.</p>
        ) : sources.length === 0 ? (
          <p className="empty" data-testid="sources-empty">
            No item you may read cites a source.
          </p>
        ) : (
          <ul className="source-list">
            {sources.map((s) => (
              <li key={s.ref}>
                <button
                  type="button"
                  data-testid="source"
                  data-ref={s.ref}
                  aria-pressed={selected === s.ref}
                  onClick={() => setSelected(s.ref)}
                >
                  <code>{s.ref}</code>
                </button>{" "}
                <span className="muted">{sourceLabel(s)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {lineage !== null && <Lineage lineage={lineage} />}
      <section aria-labelledby="conflicts-title" className="conflicts" data-testid="conflicts">
        <h2 id="conflicts-title">Conflicts</h2>
        <p className="muted">
          The open contradiction findings between two items you may see, under policy{" "}
          <code data-testid="conflicts-policy">{policy}</code>. Settle one by superseding the
          earlier item with the later, which ends the earlier one's validity where the later one
          starts, or by retiring the later; each writes one version through the plane, which decides
          it and records it as an event. The <a href={FINDINGS_HASH}>findings view</a> offers the
          other resolve actions.
        </p>
        {outcome !== null && <Outcome outcome={outcome} focusRef={outcomeRef} />}
        {conflicts === null ? (
          <p className="empty">Reading the conflicts.</p>
        ) : conflicts.length === 0 ? (
          <p className="empty" data-testid="conflicts-empty">
            No open conflict you may see.
          </p>
        ) : (
          conflicts.map((c) => (
            <Conflict key={c.finding.id} conflict={conflictView(c)} onSettle={settle} />
          ))
        )}
      </section>
    </main>
  );
}

function Lineage({ lineage }: { lineage: LineageResponse }) {
  const rows = useMemo(() => lineageRows(lineage), [lineage]);
  return (
    <section
      aria-labelledby="lineage-title"
      className="lineage"
      data-testid="lineage"
      data-ref={lineage.ref}
    >
      <h2 id="lineage-title">
        Lineage of <code>{lineage.ref}</code>
      </h2>
      <p className="muted">
        {rows.length} {rows.length === 1 ? "item" : "items"} you may read cite it, from{" "}
        {lineage.hashes.length} {lineage.hashes.length === 1 ? "revision" : "revisions"}
        {lineage.hashes.length > 0 && ": "}
        {lineage.hashes.map((h, i) => (
          <span key={h}>
            {i > 0 && ", "}
            {i + 1} <code title={h}>{shortHash(h)}</code>
          </span>
        ))}
        ; {readCount(lineage)} of your reads returned them.
      </p>
      <p className="muted" data-testid="lineage-reads-note">
        {READS_NOTE}
      </p>
      {rows.length === 0 ? (
        <p className="empty" data-testid="lineage-empty">
          No item you may read now cites this source.
        </p>
      ) : (
        <ol className="lineage-items">
          {rows.map((row) => (
            <LineageEntry key={row.id} row={row} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Links({ label, ids, testid }: { label: string; ids: LinkedId[]; testid: string }) {
  if (ids.length === 0) return null;
  return (
    <p className="muted">
      {label}{" "}
      {ids.map((l, i) => (
        <span key={l.id} data-testid={testid} data-id={l.id} data-listed={String(l.listed)}>
          {i > 0 && ", "}
          <a href={itemHref(l.id)}>
            <code>{l.id}</code>
          </a>
          {!l.listed && " (not from this source, or not readable now)"}
        </span>
      ))}
    </p>
  );
}

function LineageEntry({ row }: { row: LineageRow }) {
  const title = `lineage-${row.id}`;
  return (
    <li className="card" data-testid="lineage-item" data-id={row.id} aria-labelledby={title}>
      <h3 id={title}>{row.text}</h3>
      <p className="muted">
        <code>{row.id}</code> in {row.scope}, owned by {row.owner}, {row.status}, {row.validity}.
        From revision {row.revision} of {row.revisions}{" "}
        <code title={row.hash}>{shortHash(row.hash)}</code>.{" "}
        <a href={itemHref(row.id)} data-testid="lineage-item-open">
          The item's page and its provenance graph
        </a>
      </p>
      <Links label="Supersedes" ids={row.supersedes} testid="lineage-supersedes" />
      <Links label="Superseded by" ids={row.supersededBy} testid="lineage-superseded-by" />
      <h4>Versions</h4>
      <ul>
        {row.versions.map((v) => (
          <li key={v.key} data-testid="lineage-version" data-event={v.key}>
            {v.label}
          </li>
        ))}
      </ul>
      <h4>Your reads that returned it</h4>
      {row.reads.length === 0 ? (
        <p className="muted" data-testid="lineage-no-read">
          None of your reads returned it.
        </p>
      ) : (
        <ul>
          {row.reads.map((r) => (
            <li
              key={r.eventId}
              data-testid="lineage-read"
              data-event={r.eventId}
              data-by-id={String(r.byId)}
            >
              {r.label}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Side({
  title,
  side,
  testid,
}: {
  title: string;
  side: ConflictView["flagged"];
  testid: string;
}) {
  return (
    <div className="conflict-side" data-testid={testid} data-id={side.id}>
      <h4>{title}</h4>
      {side.text === null ? (
        <p className="muted">
          <code>{side.id}</code>: you may not read this item now; it is named by its id alone.
        </p>
      ) : (
        <>
          <p>{side.text}</p>
          <p className="muted">
            <a href={itemHref(side.id)}>
              <code>{side.id}</code>
            </a>
            , {side.validity}
          </p>
        </>
      )}
    </div>
  );
}

function Conflict({
  conflict: c,
  onSettle,
}: {
  conflict: ConflictView;
  onSettle: (findingId: string, how: "supersede" | "retire") => void;
}) {
  // Each resolution asks first, naming both items (as card E8.7's retire does).
  const [asking, setAsking] = useState<"supersede" | "retire" | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking !== null) confirmRef.current?.focus();
  }, [asking]);
  const title = `conflict-${c.findingId}`;
  return (
    <article
      className="conflict"
      data-testid="conflict"
      data-finding={c.findingId}
      data-flagged={c.flagged.id}
      data-other={c.other.id}
      aria-labelledby={title}
    >
      <h3 id={title}>
        In {c.scope}: <span data-testid="conflict-message">{c.message}</span>
      </h3>
      <div className="conflict-sides">
        <Side title="Earlier" side={c.other} testid="conflict-other" />
        <Side title="Later, flagged" side={c.flagged} testid="conflict-flagged" />
      </div>
      {asking === null ? (
        <p>
          <button
            type="button"
            data-testid="conflict-supersede"
            disabled={!c.canSupersede}
            onClick={() => setAsking("supersede")}
          >
            Supersede the earlier by the later
          </button>{" "}
          <button type="button" data-testid="conflict-retire" onClick={() => setAsking("retire")}>
            Retire the later, keep the earlier
          </button>
          {!c.canSupersede && (
            <span className="muted" data-testid="conflict-no-close">
              {" "}
              No close is proposed for the earlier item: both are not shown to you, or their
              validity windows do not let the later one end it.
            </span>
          )}
        </p>
      ) : (
        <p role="alertdialog" aria-label="Confirm the resolution" data-testid="conflict-confirm">
          <span data-testid="conflict-question">
            {asking === "supersede" ? supersedeQuestion(c) : retireFlaggedQuestion(c)}
          </span>{" "}
          <button
            type="button"
            data-testid="conflict-confirm-yes"
            ref={confirmRef}
            onClick={() => {
              setAsking(null);
              onSettle(c.findingId, asking);
            }}
          >
            {asking === "supersede" ? "Supersede it" : "Retire it"}
          </button>{" "}
          <button type="button" data-testid="conflict-confirm-no" onClick={() => setAsking(null)}>
            Keep both
          </button>
        </p>
      )}
    </article>
  );
}

function Outcome({
  outcome: o,
  focusRef,
}: {
  outcome: ConflictOutcome;
  focusRef: RefObject<HTMLParagraphElement | null>;
}) {
  return (
    <p
      ref={focusRef}
      tabIndex={-1}
      role="status"
      className={`outcome decision-${o.decision}`}
      data-testid="knowledge-outcome"
      data-finding={o.findingId}
      data-resolution={o.resolution}
      data-decision={o.decision}
      data-op={o.op}
      data-item={o.itemId ?? ""}
      data-event={o.eventId}
    >
      <span className={`decision ${o.decision}`}>{o.decision}</span>
      {` ${o.resolution} on ${o.itemId ?? "the item"}: ${o.op} event, ${o.reason}`}{" "}
      <code data-testid="knowledge-outcome-policy">{o.policyId}</code>
    </p>
  );
}

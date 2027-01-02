// The console's event log and chain page (card GV24): the hash chain's head
// and latest checkpoint from the audit statement of the whole log counted for
// the viewer (POST /audit/export, card E9.15; unsigned, never content), the
// log's growth as the viewer sees it, and every event the viewer may see in
// the inspector's virtualised event table with whose act each was, a page at a
// time (POST /events and /events/attestations; timeline-pages.ts). A log whose links do not follow answers
// the statement 400 with the code broken_chain, which the page shows as a
// broken chain with what to run. Links that do follow are said to be
// consistent and no more: the page cannot see a tail that was cut off, and
// checks no signature, so it names what engram log verify needs to say OK.
// Under responses.noninterference the head and checkpoint are not answered,
// and the page says so rather than showing zeros. Rollups, sealed segments
// and the snapshot at open (cards GV18 and GV19) have no route yet: card
// GV24c serves them.
import {
  chainStatus,
  chainWords,
  checkedAsOf,
  checkpointLag,
  decisionSeries,
  growth,
  plainText,
  timesOf,
} from "@engram/view";
import { useEffect, useMemo, useState } from "react";
import type { Actor, EngramClient, MemoryEvent } from "./api/index.ts";
import { GrowthLine, Stat } from "./console/charts.tsx";
import { useRefresh } from "./console/live.ts";
import { Load, type Loaded, Page, Panel, Preparing } from "./console/parts.tsx";
import { EventTable } from "./EventTable.tsx";
import { type ChainProgress, fetchAudit, loaded, OPERATOR } from "./govern-data.ts";
import { EventDetail } from "./parts.tsx";
import { useTimeline } from "./timeline-pages.ts";

export function Log({
  client,
  viewer,
  now,
}: {
  client: EngramClient;
  viewer: Actor;
  now: () => string;
}) {
  const [audit, setAudit] = useState<Loaded<unknown>>({ state: "loading" });
  const [progress, setProgress] = useState<ChainProgress | null>(null);
  /** Whether a check is under way: what is shown of one before it is said to be the old one's. */
  const [checking, setChecking] = useState(true);
  const [selected, setSelected] = useState<MemoryEvent | null>(null);
  const refresh = useRefresh();
  // The events first (card GV59d4): the check reads the whole log, and a
  // server answers one call at a time.
  const [events, setEvents] = useState<{ here: unknown }>({ here: null });
  const {
    pages: timeline,
    filter,
    setFilter,
    paged,
    onShown,
  } = useTimeline(client, viewer, refresh, () =>
    setEvents((e) => (e.here === refresh ? e : { here: refresh })),
  );
  useEffect(() => {
    if (events.here === null) return;
    let live = true;
    setProgress(null);
    setChecking(true);
    void loaded(
      fetchAudit(
        client,
        viewer,
        (p) => live && setProgress(p),
        () => live,
      ),
      OPERATOR,
    ).then((v) => {
      if (!live) return;
      setAudit(v);
      setChecking(false);
    });
    return () => {
      live = false;
    };
  }, [client, viewer, events]);
  const notes = audit.state === "ready" ? chainStatus(audit.data).notes : [];
  const counts = timeline.state === "ready" ? timeline.data.counts : undefined;
  const points = useMemo(
    () => (counts === undefined ? [] : growth(decisionSeries(timesOf(counts, null)))),
    [counts],
  );
  return (
    <Page
      title="Event log and chain"
      summary="Whether the log's links follow one from the other, what vouches for its end, and every event you may see."
      about="The hash chain's head and latest checkpoint from the audit statement of the whole log, unsigned and counted for you; the events you may see; and whose act each was."
      routes={["POST /audit/export", "POST /events", "POST /events/attestations"]}
      testid="log"
    >
      {checking && (audit.state !== "loading" || progress !== null) && (
        <p className="panel-state" role="status" data-testid="chain-progress">
          {audit.state !== "loading" &&
            "What is said below is of the check before this one. The log is being checked again. "}
          {progress !== null &&
            (progress.read < progress.of
              ? `Checking that each link follows the one before: ${progress.read} of ${progress.of} links so far.`
              : `Every link was read. Counting what you may see: ${progress.counted} events read so far.`)}
        </p>
      )}
      <Chain audit={audit} now={now} />
      <Load
        value={timeline}
        what="your events"
        next={{ invalid: "check the viewer in the header" }}
        ready={(t) => (
          <div className="panels">
            <Preparing when={t.preparing === true} />
            <Panel
              title="Growth"
              note="Events you may see, running total."
              wide
              testid="log-growth"
            >
              <GrowthLine points={points} testid="log-growth-chart" />
            </Panel>
            <Panel
              title="Events"
              note="Each as the log keeps it: a write held for review reads allow, since it was let in as a candidate."
              wide
              testid="log-events"
            >
              {t.unattested !== undefined && (
                <p className="panel-state" role="status" data-testid="log-unattested">
                  {t.unattested}
                </p>
              )}
              <EventTable
                events={t.events}
                {...(t.attestations === undefined ? {} : { attestations: t.attestations })}
                viewer={viewer.id}
                filter={filter}
                onFilter={setFilter}
                selected={selected}
                onSelect={setSelected}
                prefix="log-"
                paged={paged}
                onShown={onShown}
              />
              {selected !== null && (
                <div data-testid="log-detail">
                  <EventDetail
                    event={selected}
                    attestation={t.attestations?.get(selected.id)}
                    attested={t.attestations !== undefined}
                    viewer={viewer.id}
                  />
                </div>
              )}
            </Panel>
          </div>
        )}
      />
      {notes.length > 0 && (
        <details className="about">
          <summary>Technical notes on the check above</summary>
          <ul className="notes" data-testid="chain-notes">
            {notes.map((n) => (
              <li key={n}>{plainText(n)}</li>
            ))}
          </ul>
        </details>
      )}
    </Page>
  );
}

/** The chain's figures, or in red that its links do not follow: the one thing on the page that cannot wait. */
function Chain({ audit, now }: { audit: Loaded<unknown>; now: () => string }) {
  if (audit.state === "unanswered" && audit.code === "broken_chain")
    return (
      <div className="panel-state panel-state-error" role="alert" data-testid="chain-broken">
        <p className="panel-state-title">The log's hash chain does not verify</p>
        <p className="panel-state-message">{audit.message}</p>
        <p className="panel-state-next">
          Next: run engram log verify on the machine that holds the log, with the latest checkpoint
          kept outside it, and trust no figure below until it passes.
        </p>
      </div>
    );
  return (
    <Load
      value={audit}
      what="the chain's figures"
      next={{
        unanswered: "the operator takes the audit statement on the machine (engram audit export)",
      }}
      ready={(statement) => {
        const c = chainStatus(statement);
        const lag = checkpointLag(c, now());
        const words = chainWords(c, lag);
        const asOf = checkedAsOf(statement);
        return (
          <>
            <div className="stats" data-testid="chain-stats">
              <Stat
                label="Hash chain"
                value={words.links.value}
                sub={words.links.sub}
                testid="chain-verified"
              />
              <Stat
                label="Head"
                value={c.head.size === null ? "not answered" : `${c.head.size} links`}
                sub={
                  c.head.hash === null
                    ? "under the server's option"
                    : `${c.head.hash.slice(0, 16)}...`
                }
                testid="chain-head"
              />
              <Stat
                label="Latest checkpoint"
                value={words.checkpoint.value}
                sub={words.checkpoint.sub}
                tone={words.checkpoint.missing ? "warn" : "neutral"}
                testid="chain-checkpoint"
              />
              <Stat
                label="Checkpoint age"
                value={lag.hours === null ? "-" : hoursText(lag.hours)}
                sub={
                  c.headSigned === true
                    ? "it covers the head"
                    : "links after it are under no checkpoint"
                }
                testid="chain-age"
              />
              <Stat
                label="Yours to see, chained"
                value={c.counted === null ? "-" : String(c.counted)}
                sub={
                  c.unchained === null || c.unchained === 0
                    ? "none from before the chain"
                    : `${c.unchained} from before the chain`
                }
                testid="chain-counted"
              />
            </div>
            <div className="chain-says">
              {asOf !== null && <p data-testid="chain-as-of">{asOf}</p>}
              <p data-testid="chain-needs">{words.needs}</p>
            </div>
          </>
        );
      }}
    />
  );
}

/** An age in the unit a person would say it in. */
const hoursText = (h: number): string =>
  h < 1
    ? `${Math.round(h * 60)} min`
    : h < 48
      ? `${h.toFixed(0)} h`
      : `${(h / 24).toFixed(0)} days`;

// The console's overview (card GV24): the writes first, since a read is nearly
// always allowed and a figure over both hides what the gate did; then what
// waits for someone, what the write gate stopped, and every act by operation
// and rule. A write held for review is counted and drawn as held, never as
// allowed (@engram/view's outcomeOf, which the decisions page counts by too).
// Every figure is a count of the viewer's own timeline (POST /events' counts,
// card GV59d4) or a route's answer; none is timed here, and none of the calls appends an event.
import {
  attention,
  byOperation,
  decisionSeries,
  decisionTotals,
  heldAmong,
  OUTCOME_TEXT,
  OUTCOMES,
  openedRequests,
  percent,
  serviceLevel,
  timesOf,
  VERDICT_TEXT,
} from "@engram/view";
import { useEffect, useMemo, useState } from "react";
import type {
  Actor,
  ApprovalsResponse,
  EngramClient,
  FindingsResponse,
  GuardStatsResponse,
  MemoryEvent,
} from "./api/index.ts";
import { BarList, DecisionColumns, OutcomeLegend, Stat } from "./console/charts.tsx";
import { useRefresh } from "./console/live.ts";
import { Load, type Loaded, missingText, Page, Panel, Preparing } from "./console/parts.tsx";
import { fetchApprovals, fetchFindings } from "./data.ts";
import {
  type Counted,
  fetchCounts,
  fetchEventsById,
  fetchGuardStats,
  loaded,
  OPERATOR,
} from "./govern-data.ts";
import { actsOf, byRule } from "./rules.ts";

const LOADING = { state: "loading" } as const;
const dataOf = <T,>(l: Loaded<T>): T | undefined => (l.state === "ready" ? l.data : undefined);

export function Overview({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [events, setEvents] = useState<Loaded<Counted>>(LOADING);
  const [heldWrites, setHeld] = useState<Loaded<MemoryEvent[]>>(LOADING);
  const [stats, setStats] = useState<Loaded<GuardStatsResponse>>(LOADING);
  const [requests, setRequests] = useState<Loaded<ApprovalsResponse>>(LOADING);
  const [findings, setFindings] = useState<Loaded<FindingsResponse>>(LOADING);
  const refresh = useRefresh();
  useEffect(() => {
    let live = true;
    void refresh;
    const into =
      <T,>(set: (v: Loaded<T>) => void) =>
      (v: Loaded<T>) => {
        if (live) set(v);
      };
    void loaded(fetchCounts(client, viewer)).then(into(setEvents));
    void loaded(fetchGuardStats(client), OPERATOR).then(into(setStats));
    void loaded(fetchApprovals(client, viewer))
      .then((answer) => {
        into(setRequests)(answer);
        // The writes the queue says opened a request, to be counted apart.
        if (answer.state !== "ready") return answer;
        return loaded(fetchEventsById(client, viewer, openedRequests(answer.data.requests)));
      })
      .then(into(setHeld));
    void loaded(fetchFindings(client, viewer)).then(into(setFindings));
    return () => {
      live = false;
    };
  }, [client, viewer, refresh]);
  const counts = dataOf(events);
  const queue = dataOf(requests)?.requests;
  const opening = dataOf(heldWrites);
  // Which writes opened a request is the queue's to say: while it has not, no write is called allowed.
  const held = useMemo(
    () =>
      queue === undefined || opening === undefined
        ? null
        : heldAmong(opening, openedRequests(queue)),
    [queue, opening],
  );
  const told = counts !== undefined && held !== null;
  const acts = useMemo(() => (counts === undefined ? [] : actsOf(counts, held)), [counts, held]);
  const of = (which: (a: (typeof acts)[number]) => boolean) => acts.filter(which);
  const writes = of((a) => a.op === "write");
  // A guard is a read the plane marks as one: what an assistant was given before it answered.
  const guards = decisionTotals(of((a) => a.guard !== undefined)).total;
  const nothing = decisionTotals(of((a) => a.guard === "nothing")).total;
  const w = decisionTotals(writes);
  const r = decisionTotals(of((a) => a.op === "read" && a.guard === undefined));
  const others = decisionTotals(of((a) => a.op !== "write" && a.op !== "read"));
  const guard = dataOf(stats);
  const level = guard === undefined ? undefined : serviceLevel(guard);
  const waiting = attention({ requests: queue, findings: dataOf(findings)?.findings, level });
  const asked = requests.state !== "loading" && findings.state !== "loading";
  // Why a figure over the events is not here yet, or will not be.
  const noEvents = missingText(events);
  const noQueue = missingText(requests.state === "ready" ? heldWrites : requests);
  const splitOf = (c: typeof w) =>
    OUTCOMES.filter((o) => o !== "ask" || c.ask > 0)
      .map((o) => `${c[o]} ${OUTCOME_TEXT[o]}`)
      .join(", ") + (c.deny === 0 ? "" : ` (${percent(c.deny, c.total)})`);
  return (
    <Page
      title="Overview"
      summary={`What the plane decided in everything ${viewer.id} may see, writes first, and what waits for someone.`}
      about="Counts of the events you may see, a write held for review told apart by the approval queue's own answer; the guard's median from the statistics the server keeps. Loading this page records nothing."
      routes={["POST /events", "POST /approvals", "POST /findings", "POST /guard/stats"]}
      testid="overview"
    >
      <div className="stats" data-testid="overview-stats">
        <Stat
          label="Writes"
          value={counts === undefined ? "-" : String(w.total)}
          sub={
            counts === undefined
              ? noEvents
              : told
                ? splitOf(w)
                : `held writes not told apart: ${noQueue}`
          }
          testid="stat-writes"
        />
        <Stat
          label="Held for review"
          value={told ? String(w.held) : "-"}
          sub={told ? "writes waiting as candidates, or since decided" : noEvents || noQueue}
          testid="stat-held"
        />
        <Stat
          label="Other changes"
          value={counts === undefined ? "-" : String(others.total)}
          sub={
            counts === undefined ? noEvents : `grants, promotions, retirals; ${others.deny} denied`
          }
          testid="stat-others"
        />
        <Stat
          label="Guards"
          value={counts === undefined ? "-" : String(guards)}
          sub={counts === undefined ? noEvents : `${nothing} given nothing`}
          testid="stat-guards"
        />
        <Stat
          label="Reads"
          value={counts === undefined ? "-" : String(r.total)}
          sub={counts === undefined ? noEvents : `other than guards; ${r.deny} denied`}
          testid="stat-reads"
        />
        <Stat
          label="Guard, median served"
          value={level === undefined ? "-" : level.p50.text}
          sub={
            level === undefined
              ? missingText(stats)
              : level.p50.verdict === "within" || level.p50.verdict === "over"
                ? `${VERDICT_TEXT[level.p50.verdict]} the 10 ms level`
                : VERDICT_TEXT[level.p50.verdict]
          }
          tone={
            level?.p50.verdict === "over"
              ? "deny"
              : level?.p50.verdict === "within"
                ? "allow"
                : "neutral"
          }
          testid="stat-guard"
        />
      </div>
      <Load
        value={events}
        what="your events"
        next={{ invalid: "check the viewer in the header" }}
        ready={(all) =>
          all.total === 0 ? (
            <p className="panel-state" data-testid="overview-empty">
              Nothing has been written or read in what you may see. Write a first memory (engram
              write, or the memory_write tool) and its decision appears here.
            </p>
          ) : (
            <div className="panels">
              <Preparing when={all.preparing === true} />
              <Panel title="Writes over time" wide testid="overview-series">
                <OutcomeLegend counts={w} />
                <DecisionColumns
                  buckets={decisionSeries(timesOf(all, held, "write"))}
                  what="writes"
                  testid="overview-columns"
                />
              </Panel>
              <Panel title="Waiting for someone" testid="overview-attention">
                {waiting.length === 0 ? (
                  <p className="muted" data-testid="attention-none">
                    {asked
                      ? "No open request, no open finding, no guard over its level."
                      : "Loading."}
                  </p>
                ) : (
                  <ul className="attention">
                    {waiting.map((x) => (
                      <li key={x.id} data-testid="attention-row" data-id={x.id}>
                        <span className="count">{x.count}</span>
                        <span>{x.text}</span>
                        <a href={x.hash}>{x.action}</a>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Writes by rule" testid="overview-gate">
                {writes.length === 0 ? (
                  <p className="muted">No write in what you may see.</p>
                ) : (
                  <BarList rows={byRule(writes)} label="Writes by rule" limit={8} />
                )}
              </Panel>
              <Panel
                title="Every act, by operation"
                note="Allowed unless it says."
                testid="overview-ops"
              >
                <BarList rows={byOperation(acts)} label="Decisions by operation" split names />
              </Panel>
              <Panel
                title="Every act, by rule"
                note="Allowed unless it says."
                testid="overview-rules"
              >
                <BarList rows={byRule(acts)} label="Decisions by rule" limit={8} split />
                <p className="muted">
                  <a href="#/govern/decisions">Every rule, scope and actor</a>
                </p>
              </Panel>
            </div>
          )
        }
      />
    </Page>
  );
}

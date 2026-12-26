// The console's decisions page (card GV24): the policy's decisions by rule,
// by operation, by scope and by actor, and the denials and holds one by one,
// each from the events the viewer may see (POST /events), a write held for
// review counted as held by the same tally the overview uses. Per-actor and
// per-scope counts are of the viewer's own timeline, so they never count an
// act it may not see: under responses.noninterference (card GV31) that
// timeline is answered alike whatever the viewer may not read, and these
// counts with it. Should the queue give no answer the page still counts, and
// says that held writes are not told apart.
import {
  type Breakdown,
  byActor,
  byScope,
  decisionTotals,
  itemHref,
  type Opened,
  OUTCOME_TEXT,
  type Outcome,
  openedRequests,
  outcomeOf,
  percent,
} from "@engram/view";
import { useEffect, useMemo, useState } from "react";
import type { Actor, EngramClient, MemoryEvent } from "./api/index.ts";
import { BarList, OutcomeLegend } from "./console/charts.tsx";
import { type Column, DataTable } from "./console/DataTable.tsx";
import { useRefresh } from "./console/live.ts";
import { Load, type Loaded, missingText, Page, Panel, State, toneOf } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { fetchApprovals } from "./data.ts";
import { fetchEvents, loaded } from "./govern-data.ts";
import { byOperation } from "./guard-reads.ts";
import { byRule } from "./rules.ts";

const count = (key: Outcome | "total", header: string): Column<Breakdown> => ({
  key,
  header,
  cell: (r) => r[key],
  value: (r) => r[key],
  align: "right",
  mono: true,
});

const breakdownColumns = (keyHeader: string): Column<Breakdown>[] => [
  {
    key: "key",
    header: keyHeader,
    // A rule is in monospace; an actor is a name.
    cell: (r) => (keyHeader === "Rule" ? <code>{r.key}</code> : r.key),
    value: (r) => r.key,
  },
  count("allow", "Allowed"),
  count("held", "Held"),
  count("ask", "Asked"),
  count("deny", "Denied"),
  count("total", "Total"),
  {
    key: "denied",
    header: "Denied share",
    cell: (r) => percent(r.deny, r.total),
    value: (r) => (r.total === 0 ? 0 : r.deny / r.total),
    align: "right",
    mono: true,
  },
];

const eventColumns = (opened: Opened): Column<MemoryEvent>[] => [
  {
    key: "ts",
    header: "Time (UTC)",
    cell: (e) => <Time iso={e.ts} zoned />,
    value: (e) => e.ts,
  },
  { key: "op", header: "Operation", cell: (e) => e.op, value: (e) => e.op },
  {
    key: "decision",
    header: "Outcome",
    cell: (e) => {
      const o = outcomeOf(e, opened);
      return <State tone={toneOf(o)}>{OUTCOME_TEXT[o as Outcome] ?? o}</State>;
    },
    value: (e) => outcomeOf(e, opened),
  },
  { key: "actor", header: "Actor", cell: (e) => e.actor, value: (e) => e.actor },
  {
    key: "scope",
    header: "Scope",
    cell: (e) => e.scope_to ?? e.scope_from ?? "-",
    value: (e) => e.scope_to ?? e.scope_from ?? "",
  },
  {
    key: "rule",
    header: "Rule",
    cell: (e) => <code>{e.policy_id}</code>,
    value: (e) => e.policy_id,
  },
  {
    key: "reason",
    header: "Reason",
    cell: (e) => <span data-recorded="">{e.reason}</span>,
    value: (e) => e.reason,
    prose: true,
  },
];

export function Decisions({ client, viewer }: { client: EngramClient; viewer: Actor }) {
  const [events, setEvents] = useState<Loaded<MemoryEvent[]>>({ state: "loading" });
  const [opened, setOpened] = useState<Loaded<ReadonlySet<string>>>({ state: "loading" });
  const refresh = useRefresh();
  useEffect(() => {
    let live = true;
    void refresh;
    void loaded(fetchEvents(client, viewer)).then((v) => live && setEvents(v));
    void loaded(
      fetchApprovals(client, viewer).then((a) => openedRequests(a.requests) as ReadonlySet<string>),
    ).then((v) => live && setOpened(v));
    return () => {
      live = false;
    };
  }, [client, viewer, refresh]);
  // Both, or neither: no write is drawn as allowed before the queue has said which were held.
  const both: Loaded<MemoryEvent[]> = opened.state === "loading" ? { state: "loading" } : events;
  return (
    <Page
      title="Decisions"
      summary="Every decision you may see, by the rule that made it, where it acted, and who acted."
      about="Counts of the events you may see; an event you may not see is in no count. A write that opened a request for review is held, by the approval queue's own answer, though its event says allow: it was let in as a candidate only."
      routes={["POST /events", "POST /approvals"]}
      testid="decisions"
    >
      <Load
        value={both}
        what="your events"
        next={{ invalid: "check the viewer in the header" }}
        ready={(all) => (
          <>
            {opened.state !== "ready" && (
              <p className="panel-state" role="status" data-testid="decisions-no-queue">
                Held writes are not told apart from allowed ones: the approval queue,{" "}
                {missingText(opened)}.
              </p>
            )}
            <DecisionBody all={all} opened={opened.state === "ready" ? opened.data : null} />
          </>
        )}
      />
    </Page>
  );
}

function DecisionBody({ all, opened }: { all: MemoryEvent[]; opened: Opened }) {
  const totals = useMemo(() => decisionTotals(all, opened), [all, opened]);
  const rules = useMemo(() => byRule(all, opened), [all, opened]);
  const ops = useMemo(() => byOperation(all, opened), [all, opened]);
  const scopes = useMemo(() => byScope(all, opened), [all, opened]);
  const actors = useMemo(() => byActor(all, opened), [all, opened]);
  const flagged = useMemo(
    () => all.filter((e) => outcomeOf(e, opened) !== "allow").reverse(),
    [all, opened],
  );
  const columns = useMemo(() => eventColumns(opened), [opened]);
  if (totals.total === 0)
    return (
      <p className="panel-state" data-testid="decisions-empty">
        No decisions in what you may see yet. Write or read through the plane (engram write,
        memory_write) and they appear here.
      </p>
    );
  return (
    <div className="panels">
      <Panel title="By rule" wide testid="decisions-rules">
        <OutcomeLegend counts={totals} />
        <DataTable
          rows={rules}
          columns={breakdownColumns("Rule")}
          rowKey={(r) => r.key}
          label="decisions by rule"
          testid="decisions-rule-table"
          initialSort={{ key: "total", dir: "desc" }}
        />
      </Panel>
      <Panel title="By operation" note="A guard is a read, counted apart." testid="decisions-ops">
        <BarList rows={ops} label="Decisions by operation" split names />
      </Panel>
      <Panel
        title="By scope"
        note="Where the event acted; a read names no scope."
        testid="decisions-scopes"
      >
        <BarList rows={scopes} label="Decisions by scope" limit={10} split names />
      </Panel>
      <Panel
        title="By actor"
        note="Of the events you may see; their other acts are in no count."
        wide
        testid="decisions-actors"
      >
        <DataTable
          rows={actors}
          columns={breakdownColumns("Actor")}
          rowKey={(r) => r.key}
          label="decisions by actor"
          testid="decisions-actor-table"
          initialSort={{ key: "total", dir: "desc" }}
        />
      </Panel>
      <Panel
        title="Denied, held and asked"
        note="Newest first, with the reason the plane recorded. Open a row for its item."
        wide
        testid="decisions-flagged"
      >
        <DataTable
          rows={flagged}
          columns={columns}
          rowKey={(e) => e.id}
          label="denied, held and asked decisions"
          testid="decisions-flagged-table"
          empty="Nothing was denied, held or asked in what you may see."
          onOpen={(e) => {
            if (e.item_id !== null) window.location.hash = itemHref(e.item_id);
          }}
        />
      </Panel>
    </div>
  );
}

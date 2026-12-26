// An item's page (card E8.11), at `#/item/<id>`: the provenance graph, the
// diff between two versions with the event that made the later one, and the
// events naming the item in the event table. Everything is built from what
// the workspace page already fetched for the viewer (its read and its
// events, data.ts), by the pure functions of @engram/view (provenance.ts); nothing is asked
// of the server here. The leak rule is @engram/view's: an ancestor the
// viewer may not see leaves no node, no edge and no count. App.tsx loads
// this module lazily, so xyflow and dagre are fetched only on this page.
//
// Who can read this memory (card E2.13) is the one panel that asks the
// server: the plane's answer for the viewer (WhoCanRead.tsx), shown for any
// id, so an item the viewer may not see gets the refusal an unknown id gets.
// Who was told this (card TW14) asks the plane for the item's rows of the
// viewer's own record, which answer alike for an item that is not the
// viewer's and one never held.

import {
  eventName,
  type GraphNode,
  type ItemNode,
  itemEvents,
  itemHref,
  itemVersions,
  NO_FILTER,
  provenanceGraph,
  type TimelineFilter,
  type Version,
  versionText,
} from "@engram/view";
import { useMemo, useState } from "react";
import { FROZEN } from "#frozen";
import type { DisclosureRecord, MemoryEvent } from "./api/index.ts";
import { Panel, State, toneOf } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import type { Inspection } from "./data.ts";
import { EventTable } from "./EventTable.tsx";
import { NodeLine, ProvenanceGraphView } from "./ProvenanceGraph.tsx";
import { EventDetail } from "./parts.tsx";
import { TextDiff } from "./TextDiff.tsx";
import { ToldPanel as Told } from "./Told.tsx";
import { type Ask, WhoCanRead } from "./WhoCanRead.tsx";

/** Who was told this: this build's panel. */
const ToldPanel = FROZEN?.ToldPanel ?? Told;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function ItemPage({
  itemId,
  inspection,
  onAsk,
  onTold,
}: {
  itemId: string;
  inspection: Inspection;
  /** Asks the plane who can read an item, as the viewer (card E2.13). */
  onAsk: Ask;
  /** Asks the plane who was told an item, from the viewer's own record (card TW14). */
  onTold?: (itemId: string) => Promise<DisclosureRecord>;
}) {
  const { items } = inspection.read;
  const { events } = inspection;
  const graph = useMemo(() => provenanceGraph(itemId, items, events), [itemId, items, events]);
  const versions = useMemo(() => itemVersions(itemId, items, events), [itemId, items, events]);
  const naming = useMemo(() => itemEvents(itemId, events), [itemId, events]);
  const [selected, setSelected] = useState<MemoryEvent | null>(null);
  const [active, setActive] = useState<ItemNode | null>(null);
  const [filter, setFilter] = useState<TimelineFilter>(NO_FILTER);
  const focus = graph?.nodes.find((n): n is ItemNode => n.kind === "item" && n.focus) ?? null;

  const activate = (node: GraphNode) => {
    if (node.kind === "event") {
      setActive(null);
      setSelected(node.event);
    } else {
      setSelected(null);
      setActive(node);
    }
  };

  const detail = (e: MemoryEvent) => (
    <EventDetail
      event={e}
      attestation={inspection.attestations.get(e.id)}
      attested
      viewer={inspection.viewer.id}
    />
  );

  return (
    <div className="page" data-testid="item-page" data-id={itemId}>
      {graph === null || focus === null ? (
        <p className="empty" data-testid="item-unknown">
          Nothing this viewer may see shows this item.
        </p>
      ) : (
        <section data-testid="item-summary">
          {focus.state === null ? (
            <p className="empty">
              This viewer sees the decisions about this item, not its content.
            </p>
          ) : (
            <>
              <p className="item-words">{versionText(focus.state)}</p>
              <dl className="fact-row">
                {(
                  [
                    ["Status", focus.state.status],
                    ["Scope", focus.state.scope],
                    ["Owner", focus.state.owner],
                    ["Class", focus.state.class],
                    ["Version", String(focus.state.version)],
                  ] as const
                ).map(([term, value]) => (
                  <div key={term}>
                    <dt>{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </section>
      )}
      <div className="panels">
        <WhoCanRead itemId={itemId} onAsk={onAsk} />
        {onTold !== undefined && <ToldPanel itemId={itemId} onTold={onTold} />}
        {graph !== null && focus !== null && (
          <>
            <Panel
              title="Provenance"
              note={
                <span data-testid="graph-summary">
                  {plural(graph.items, "item", "items")} and{" "}
                  {plural(graph.decisions, "decision", "decisions")} this viewer may see.
                </span>
              }
              wide
              testid="provenance"
            >
              <ProvenanceGraphView graph={graph} onActivate={activate} />
              {active !== null && (
                <section className="chosen" data-testid="graph-active">
                  <div className="wide">
                    <h3>{active.focus ? "This item" : "Item"}</h3>
                    <p>
                      <NodeLine node={active} />
                    </p>
                    {!active.focus && (
                      <p>
                        <a href={itemHref(active.id)}>Its page</a>
                      </p>
                    )}
                  </div>
                </section>
              )}
              {selected !== null && detail(selected)}
              <details className="graph-list">
                <summary data-testid="graph-list-open">The graph as a list</summary>
                <ul data-testid="graph-list">
                  {graph.nodes.map((n) => (
                    <li key={n.id} data-testid="graph-list-item" data-id={n.id} data-kind={n.kind}>
                      {n.kind === "item" ? (
                        <a href={itemHref(n.id)}>
                          <NodeLine node={n} />
                        </a>
                      ) : (
                        <button type="button" onClick={() => activate(n)}>
                          <NodeLine node={n} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            </Panel>

            <Versions versions={versions} />

            <Panel title="Events naming this item" note="Choose one to read it whole." wide>
              <EventTable
                prefix="item-"
                events={naming}
                attestations={inspection.attestations}
                viewer={inspection.viewer.id}
                filter={filter}
                onFilter={setFilter}
                selected={selected}
                onSelect={(e) => {
                  setActive(null);
                  setSelected(e);
                }}
              />
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

/** Two versions side by side, the later one's event below; the last two by default. */
export function Versions({ versions }: { versions: Version[] }) {
  const [beforeKey, setBefore] = useState(versions.at(-2)?.key ?? "");
  const [afterKey, setAfter] = useState(versions.at(-1)?.key ?? "");
  const before = versions.find((v) => v.key === beforeKey);
  const after = versions.find((v) => v.key === afterKey);
  const options = versions.map((v) => (
    <option key={v.key} value={v.key}>
      {v.label}
    </option>
  ));
  const pair = versions.length >= 2 && before !== undefined && after !== undefined;
  return (
    <Panel
      title="Versions"
      note={pair ? "Two versions, side by side." : undefined}
      wide
      testid="versions"
    >
      {!pair ? (
        <p className="empty" data-testid="versions-one">
          This viewer may see one version of this item
          {versions[0] ? `: ${versions[0].label}.` : "."}
        </p>
      ) : (
        <>
          <div className="filters">
            <label>
              Before
              <select
                data-testid="version-before"
                value={beforeKey}
                onChange={(e) => setBefore(e.target.value)}
              >
                {options}
              </select>
            </label>
            <label>
              After
              <select
                data-testid="version-after"
                value={afterKey}
                onChange={(e) => setAfter(e.target.value)}
              >
                {options}
              </select>
            </label>
          </div>
          <TextDiff
            before={before.text}
            after={after.text}
            beforeLabel={before.label}
            afterLabel={after.label}
          />
          {after.event === null ? (
            <p className="muted" data-testid="version-event" data-event="">
              No event this viewer may see made this version: it is the item as the read returns it
              now.
            </p>
          ) : (
            <p data-testid="version-event" data-event={after.event.id}>
              Made by {eventName(after.event)}, {after.event.op}{" "}
              <State tone={toneOf(after.event.decision)}>{after.event.decision}</State>, by{" "}
              {after.event.actor} at <Time iso={after.event.ts} />, under{" "}
              <code>{after.event.policy_id}</code>:{" "}
              <span data-recorded="">{after.event.reason}</span>
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

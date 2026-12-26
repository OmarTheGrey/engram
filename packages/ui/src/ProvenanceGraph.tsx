// The provenance graph (card E8.11), drawn with xyflow (@xyflow/react, MIT)
// at the positions dagre gives (layout.ts). Read only: nothing is dragged,
// connected or edited from the graph. Every node is focusable (xyflow gives
// each a tab stop and the label set here); Enter or Space on a focused node,
// or a click, shows what it is beside the graph. Colours come from the
// inspector's own variables, so the graph follows the colour scheme, and
// xyflow's own parts follow it through colorMode="system". Imported only by
// the item page, so xyflow is loaded only there.
import {
  Background,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  type EventNode,
  eventName,
  type GraphNode,
  humanTime,
  type ItemNode,
  type ProvenanceGraph,
  versionText,
} from "@engram/view";
import { type KeyboardEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Id } from "./console/Id.tsx";
import { State, toneOf } from "./console/parts.tsx";
import { Time } from "./console/Time.tsx";
import { graphFrame, layoutGraph } from "./layout.ts";

type ItemFlowNode = Node<{ node: ItemNode }, "item">;
type EventFlowNode = Node<{ node: EventNode }, "event">;

const snippet = (text: string, n = 80) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** What a node says, in one line: its accessible label. */
export function nodeLabel(n: GraphNode): string {
  if (n.kind === "event") {
    const e = n.event;
    return `${eventName(e)}: ${e.op} ${e.decision} by ${e.actor} at ${humanTime(e.ts)} UTC`;
  }
  return `${n.focus ? "this item" : "item"} ${n.id}: ${itemWords(n)}`;
}

/** What an item's node says of it. */
const itemWords = (n: ItemNode) =>
  n.state === null ? "its content is not shown to this viewer" : snippet(versionText(n.state));

/** The same line on the page, an event's time a `Time` with its exact value. */
export function NodeLine({ node: n }: { node: GraphNode }) {
  if (n.kind !== "event")
    return (
      <>
        {n.focus ? "this item" : "item"} <Id id={n.id} copy={false} />: {itemWords(n)}
      </>
    );
  const e = n.event;
  return (
    <>
      {`${eventName(e)}: ${e.op} ${e.decision} by ${e.actor} at `}
      <Time iso={e.ts} />
    </>
  );
}

function ItemNodeView({ data }: NodeProps<ItemFlowNode>) {
  const n = data.node;
  return (
    <div
      className={`graph-node item${n.focus ? " focus" : ""}`}
      data-testid="graph-node"
      data-kind="item"
      data-id={n.id}
      data-focus={n.focus ? "true" : "false"}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="graph-node-head">
        {n.focus ? "this item" : "item"} <Id id={n.id} copy={false} />
      </div>
      {n.state === null ? (
        <div className="muted">content not shown to this viewer</div>
      ) : (
        <>
          <div className="graph-node-body">{snippet(versionText(n.state), 90)}</div>
          <div className="muted">
            {n.state.scope}, v{n.state.version}, {n.state.status}
          </div>
        </>
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

function EventNodeView({ data }: NodeProps<EventFlowNode>) {
  const e = data.node.event;
  return (
    <div className="graph-node event" data-testid="graph-node" data-kind="event" data-id={e.id}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="graph-node-head">
        {e.op} <State tone={toneOf(e.decision)}>{e.decision}</State>{" "}
        <span className="muted">{eventName(e)}</span>
      </div>
      <div className="muted">
        {e.actor}, <Time iso={e.ts} />
      </div>
      <div className="graph-node-body">
        <code>{e.policy_id}</code>
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

const nodeTypes = { item: ItemNodeView, event: EventNodeView };

export function ProvenanceGraphView({
  graph,
  onActivate,
}: {
  graph: ProvenanceGraph;
  onActivate: (node: GraphNode) => void;
}) {
  // The frame's width, known once it is in the page: the graph is drawn to it.
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => setWidth(frame.current?.clientWidth ?? 0), []);
  const { nodes, edges, byId, at } = useMemo(() => {
    const at = layoutGraph(graph);
    const nodes: (ItemFlowNode | EventFlowNode)[] = graph.nodes.map((n) => {
      const common = {
        id: n.id,
        position: at.get(n.id) ?? { x: 0, y: 0 },
        ariaLabel: nodeLabel(n),
        draggable: false,
        connectable: false,
      };
      return n.kind === "item"
        ? { ...common, type: "item" as const, data: { node: n } }
        : { ...common, type: "event" as const, data: { node: n } };
    });
    const edges: Edge[] = graph.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      className: `edge-${e.kind}`,
      markerEnd: { type: MarkerType.ArrowClosed },
      focusable: false,
    }));
    return {
      nodes,
      edges,
      byId: new Map(graph.nodes.map((n) => [n.id, n])),
      at,
    };
  }, [graph]);

  const { height, whole, viewport } = useMemo(
    () => graphFrame(graph, at, width),
    [graph, at, width],
  );

  // Enter or Space on the node that has the focus: xyflow's node wrapper carries its id.
  const onKeyDown = (k: KeyboardEvent<HTMLDivElement>) => {
    if (k.key !== "Enter" && k.key !== " ") return;
    const id = (k.target as HTMLElement).closest(".react-flow__node")?.getAttribute("data-id");
    const node = id ? byId.get(id) : undefined;
    if (node) onActivate(node);
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the keys reach the focusable nodes inside */}
      <div
        className="graph"
        data-testid="provenance-graph"
        data-whole={whole}
        ref={frame}
        onKeyDown={onKeyDown}
        style={{ height }}
      >
        {width > 0 && (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView={whole}
            fitViewOptions={{ padding: 0.02, maxZoom: 1 }}
            defaultViewport={viewport}
            minZoom={0.1}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            colorMode="system"
            onNodeClick={(_, n) => {
              const node = byId.get(n.id);
              if (node) onActivate(node);
            }}
          >
            <Background />
            <Controls showInteractive={false} position="top-right" />
          </ReactFlow>
        )}
      </div>
      {width > 0 && !whole && (
        <p className="muted">Wider than this screen: drag it, or open it as a list.</p>
      )}
    </>
  );
}

// The provenance graph's layout (card E8.11): dagre (@dagrejs/dagre, MIT)
// ranks the graph top to bottom, so every version sits below the versions
// its lineage names and every decision below the item it is about. elkjs is
// EPL or GPL and is not used (docs/conventions/absorption.md). Imported only
// by the item page, so dagre is loaded only there.
import dagre from "@dagrejs/dagre";
import type { ProvenanceGraph } from "@engram/view";

/** Each node kind's box, in pixels, as the item page draws it. */
export const NODE_SIZE = {
  item: { width: 260, height: 96 },
  event: { width: 220, height: 76 },
} as const;

/** The frame, in pixels: its least and greatest height, and the room round the graph. */
const FRAME = { least: 160, most: 640, around: 32 } as const;
/** The room the graph's own buttons take at its right edge. */
const BUTTONS = 52;
/** Drawn smaller than this, a node's words cannot be read. */
const READABLE = 0.8;

export interface GraphFrame {
  /** The frame's height: the graph's, no more. */
  height: number;
  /** Whether the whole graph is drawn; else it opens at the node it is about, and is moved by hand. */
  whole: boolean;
  /** Where the frame opens when it is not. */
  viewport: { x: number; y: number; zoom: number };
}

/** How a graph is framed at a width: whole where its words can still be read, else at the item it is about. */
export function graphFrame(
  graph: ProvenanceGraph,
  at: ReadonlyMap<string, { x: number; y: number }>,
  width: number,
): GraphFrame {
  const boxes = graph.nodes.map((n) => {
    const { x, y } = at.get(n.id) ?? { x: 0, y: 0 };
    return { x, y, ...NODE_SIZE[n.kind], focus: n.kind === "item" && n.focus };
  });
  const wide = Math.max(0, ...boxes.map((b) => b.x + b.width));
  const tall = Math.max(0, ...boxes.map((b) => b.y + b.height));
  const zoom = Math.min(1, width / (wide + FRAME.around));
  const whole = zoom >= READABLE;
  const drawn = tall * (whole ? zoom : 1) + FRAME.around;
  const focus = boxes.find((b) => b.focus) ?? { x: 0, y: 0, width: 0 };
  return {
    height: Math.round(Math.min(FRAME.most, Math.max(FRAME.least, drawn))),
    whole,
    viewport: {
      // In the middle, or left of the graph's buttons where the frame is that narrow.
      x: Math.min(
        width / 2 - (focus.x + focus.width / 2),
        width - BUTTONS - (focus.x + focus.width),
      ),
      y: FRAME.around / 2 - focus.y,
      zoom: 1,
    },
  };
}

/** Every node's top-left corner. */
export function layoutGraph(graph: ProvenanceGraph): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "TB", nodesep: 32, ranksep: 48, marginx: 8, marginy: 8 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of graph.nodes) g.setNode(n.id, { ...NODE_SIZE[n.kind] });
  for (const e of graph.edges) g.setEdge(e.source, e.target);
  dagre.layout(g);
  const at = new Map<string, { x: number; y: number }>();
  for (const n of graph.nodes) {
    const { x, y } = g.node(n.id);
    const { width, height } = NODE_SIZE[n.kind];
    // dagre gives centres; the graph view places nodes by their corner.
    at.set(n.id, { x: x - width / 2, y: y - height / 2 });
  }
  return at;
}

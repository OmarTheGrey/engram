// The provenance graph's layout (card E8.11): dagre ranks it top to bottom,
// each version below the versions its lineage names, no two boxes overlap,
// and the same graph is laid out the same way every time.
import { describe, expect, it } from "vitest";
import { graphFrame, layoutGraph, NODE_SIZE } from "../src/layout.ts";
import type { GraphEdge, GraphNode, ProvenanceGraph } from "../src/provenance.ts";

const item = (id: string): GraphNode => ({ kind: "item", id, focus: id === "c", state: null });
const decision = (id: string): GraphNode => ({
  kind: "event",
  id,
  event: {} as never,
});
const edge = (source: string, target: string, kind: GraphEdge["kind"]): GraphEdge => ({
  id: `${kind}:${source}>${target}`,
  source,
  target,
  kind,
});

const graph: ProvenanceGraph = {
  nodes: [item("a"), item("b"), item("c"), decision("e1"), decision("e2"), decision("e3")],
  edges: [
    edge("a", "b", "lineage"),
    edge("b", "c", "lineage"),
    edge("a", "c", "lineage"),
    edge("a", "e1", "decision"),
    edge("b", "e2", "decision"),
    edge("c", "e3", "decision"),
  ],
  items: 3,
  decisions: 3,
};

describe("the provenance graph's layout", () => {
  const at = layoutGraph(graph);
  const box = (id: string) => {
    const p = at.get(id);
    const n = graph.nodes.find((x) => x.id === id);
    if (!p || !n) throw new Error(`no position for ${id}`);
    return { ...p, ...NODE_SIZE[n.kind] };
  };

  it("places every node", () => {
    expect([...at.keys()].sort()).toEqual(graph.nodes.map((n) => n.id).sort());
  });

  it("puts each version below the versions its lineage names, and each decision below its item", () => {
    for (const e of graph.edges) {
      const s = box(e.source);
      const t = box(e.target);
      expect(s.y + s.height).toBeLessThanOrEqual(t.y);
    }
  });

  it("overlaps no two boxes", () => {
    const boxes = graph.nodes.map((n) => box(n.id));
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
  });

  it("lays out the same graph the same way every time", () => {
    expect([...layoutGraph(graph)]).toEqual([...at]);
  });
});

describe("the graph's frame (card GV24's polish)", () => {
  const item = (id: string, focus = false) => ({ id, kind: "item", focus, state: null }) as never;
  const event = (id: string) => ({ id, kind: "event", event: { id } }) as never;
  const graph = {
    items: 1,
    decisions: 3,
    nodes: [item("a", true), event("e1"), event("e2"), event("e3")],
    edges: [],
  } as unknown as ProvenanceGraph;
  const at = new Map([
    ["a", { x: 240, y: 0 }],
    ["e1", { x: 0, y: 150 }],
    ["e2", { x: 260, y: 150 }],
    ["e3", { x: 520, y: 150 }],
  ]);

  it("is as tall as its nodes where they are drawn at their own size", () => {
    expect(graphFrame(graph, at, 1080)).toMatchObject({ height: 150 + 76 + 32, whole: true });
  });

  it("is drawn whole while its words can be read, and no smaller", () => {
    expect(graphFrame(graph, at, 660).whole).toBe(true);
    const phone = graphFrame(graph, at, 336);
    expect(phone.whole).toBe(false);
    // It opens with the item it is about at the top, left of the buttons.
    expect(phone.viewport).toEqual({ x: 336 - 52 - (240 + 260), y: 16, zoom: 1 });
  });
});

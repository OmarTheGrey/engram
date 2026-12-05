---
id: repo-graph-viz-react
title: Graph drawing for a person's knowledge graph with a time slider in a React inspector (sigma.js with graphology, react-force-graph, Cytoscape.js, vis-network, reagraph)
authors: sigma.js, graphology, react-force-graph, Cytoscape.js, vis-network and reagraph maintainers
venue: GitHub repositories and npm, verified 2026-12-05
year: 2026
tier: new
topics: [ui, graph, inspector, temporal]
engram: [twin, govern]
code: https://github.com/jacomyal/sigma.js
sources_read: [gh api repos/jacomyal/sigma.js, graphology/graphology, vasturiano/react-force-graph, cytoscape/cytoscape.js, visjs/vis-network, reaviz/reagraph; npm sigma, graphology, @react-sigma/core, react-force-graph, cytoscape, react-cytoscapejs, vis-network, vis-data, reagraph; READMEs of sigma.js, react-force-graph, reagraph, vis-network; sigma packages/sigma/src/types.ts (reducers)]
---

## Claim
None of the common graph libraries has a timeline slider, but each can hide what was not valid at a chosen time by filtering at render; sigma.js does it with node and edge reducers that leave the layout untouched, which suits a graph of a person's facts with validity windows.

## Method
Read on 2026-12-05. sigma.js renders a graphology graph in WebGL and calls `nodeReducer` and `edgeReducer` per frame, so a slider can hide or restyle items without moving the layout. react-force-graph draws 2D, 3D, VR and AR force graphs with `nodeVisibility` and `linkVisibility` accessors. Cytoscape.js has the richest layouts but its React wrapper was last published in 2022. vis-network filters through a `vis-data` DataView. reagraph is React-native with WebGL.

## Key numbers
- sigma.js: MIT, 12,268 stars, 4.0.6 (2026-11-10); graphology MIT, 0.26.0; `@react-sigma/core` 6.0.0 (MIT).
- react-force-graph: MIT, 3,387 stars, 1.48.4 (2026-11-27).
- Cytoscape.js: MIT, 11,326 stars, 3.35.0; `react-cytoscapejs` 2.0.0 last published 2022-09-02.
- vis-network: Apache-2.0 or MIT, 10.1.5; reagraph: Apache-2.0, 4.32.0.

## What Engram borrows
For proposal TW49 in `docs/research/twin/07-integration-reopened.md`: the inspector already depends on `@xyflow/react` 12.12.1 and `@dagrejs/dagre` 3.1.3 (`packages/ui/package.json`), so a first person graph needs no new dependency; sigma.js with graphology is the choice if the graph grows past what xyflow draws well or the slider must keep a force layout still.

## What Engram does differently
Nothing in these libraries decides what a viewer sees; the graph a viewer is shown is built from that viewer's own read, so the slider filters time, never permission.

## Risk to our claims
A graph drawn from the owner's read and then filtered for a colleague would be the wrong design (read as owner, filter after), against ADR 0063 decision 6.

## Open question
Does a 3D force graph help a committee understand the person, or only impress it?

## Notes
See `repo-xyflow.md` for the provenance graph the inspector already draws.

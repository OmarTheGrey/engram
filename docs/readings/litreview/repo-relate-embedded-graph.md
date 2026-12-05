---
id: repo-relate-embedded-graph
title: Relate, an embedded graph database with Windows and Node builds, and the embedded graph options for a person graph in December 2026
authors: Relate maintainers; Graphiti and cognee maintainers for the drivers
venue: GitHub repositories, PyPI and npm, verified 2026-12-05
year: 2026
tier: new
topics: [store, graph, temporal, local]
engram: [twin, plane]
code: https://github.com/relatedb/relate
sources_read: [gh api repos/relatedb/relate (metadata, head commit, README), gh api repos/getzep/graphiti/contents/graphiti_core/driver/relate_driver.py, getzep/graphiti pyproject.toml and README (grep), gh api repos/kuzudb/kuzu (archived flag), PyPI JSON for relate-db 1.0.1 and 1.5.0, kuzu 0.11.3, ladybug 0.22.3, falkordblite 0.13.1, npm metadata for @relate/relate 1.5.0 and @ladybugdb/core 0.23.1, topoteretes/cognee graph, vector and relational config files]
---

## Claim
An in-process graph database now runs on Windows from both Python and Node with no server, and Graphiti ships a driver for it, so a temporal graph of a person no longer needs Neo4j, FalkorDB or Docker; Kuzu, the earlier embedded choice, is archived.

## Method
Read repository metadata and registries on 2026-12-05. Graphiti (head `736cc2a1bf96a375242c94d2642b5ecb1b1fe1e2`) has `graphiti_core/driver/relate_driver.py` (14,783 bytes) and the extra `relate = ["relate-db==1.0.1; python_version>='3.11'"]`; its README calls Relate "embedded, Python 3.11+, no server". PyPI lists a `cp39-abi3-win_amd64` wheel for `relate-db` 1.0.1. npm has `@relate/relate` 1.5.0 with a `win32-x64` build. cognee's defaults are embedded too: graph `ladybug` (LadybugDB, Windows wheels for at least cp310 and cp311), vector `lancedb`, relational SQLite.

## Key numbers
- relatedb/relate: Apache-2.0, 743 stars, created 2026-11-04, last push 2026-12-05 (gh api).
- kuzudb/kuzu: archived, last push 2025-10-10 (gh api); last PyPI release 0.11.3.
- FalkorDBLite 0.13.1 lists only macOS and manylinux wheels (PyPI).

## What Engram borrows
An option for proposal TW49 (`docs/research/twin/07-integration-reopened.md`): the person graph is first a projection over plane items, drawn in the inspector; Relate in process from Node is the store to add if Cypher queries over it are wanted, fed only from items the plane admitted for the viewer and rebuilt on demand, so it holds nothing the plane cannot erase.

## What Engram does differently
Graphiti and cognee keep the graph as the memory; Engram keeps items in its own log and stores, and a graph is a derived view that is deleted whole and rebuilt.

## Risk to our claims
Relate is one month old with 743 stars; a demonstration that depends on it carries that risk, which is why the projection comes first.

## Open question
Does Relate support the full-text and vector search that Graphiti's hybrid search uses (not read)?

## Notes
Whether Graphiti's own tests pass on the Relate driver on Windows was not checked. cognee also has a Rust engine with Node bindings (`@cognee/cognee-ts` 0.2.0, win32-x64 build, last modified 2026-07-30).

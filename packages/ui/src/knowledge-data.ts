// What the Knowledge screens ask the server (card E9.3), every call through
// the generated client (ADR 0027 decision 2): the sources the viewer is shown
// items of (POST /knowledge/sources), one source's lineage (POST
// /knowledge/lineage), the open conflicts (POST /knowledge/conflicts) and the
// supersede resolution (POST /knowledge/conflicts/resolve). The other way to
// settle a conflict, card E8.7's retire of the flagged item, is data.ts's
// resolveFinding. The inspector is a person at a screen, so the viewer acts
// with source `user` when it resolves, as for a grant change; the plane
// decides, and a deny is a response, not an error.
import type {
  Actor,
  ConflictsResponse,
  EngramClient,
  LineageResponse,
  ResolveConflictResponse,
  SourceSummary,
} from "./api/index.ts";
import { fail } from "./data.ts";

/** The sources the viewer is shown items of, by ref. */
export async function fetchSources(client: EngramClient, viewer: Actor): Promise<SourceSummary[]> {
  const { data, error, response } = await client.POST("/api/v1/knowledge/sources", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data.sources;
}

/** One source's lineage as the viewer may see it. */
export async function fetchLineage(
  client: EngramClient,
  viewer: Actor,
  ref: string,
): Promise<LineageResponse> {
  const { data, error, response } = await client.POST("/api/v1/knowledge/lineage", {
    body: { actor: viewer, ref },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** The open conflicts the viewer may see, with both sides and card L6's proposal. */
export async function fetchConflicts(
  client: EngramClient,
  viewer: Actor,
): Promise<ConflictsResponse> {
  const { data, error, response } = await client.POST("/api/v1/knowledge/conflicts", {
    body: { actor: viewer },
  });
  if (data === undefined) fail(response, error);
  return data;
}

/** Supersedes a conflict's earlier side by its flagged one; the write gate decides and records it. */
export async function supersedeConflict(
  client: EngramClient,
  viewer: Actor,
  findingId: string,
): Promise<ResolveConflictResponse> {
  const { data, error, response } = await client.POST("/api/v1/knowledge/conflicts/resolve", {
    body: {
      actor: { ...viewer, source: "user" },
      finding_id: findingId,
      resolution: { kind: "supersede" },
    },
  });
  if (data === undefined) fail(response, error);
  return data;
}

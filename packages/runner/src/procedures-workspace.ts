// Card E9.6: the inspector's procedures fixture workspace
// (fixtures/workspaces/procedures/), written from card D3's run, which
// replays card D2's induction and D3's sessions from their committed
// cassettes with zero new calls. It holds:
//
// - workload.json: each of D3's candidates written by its owner with the
//   source of its provenance kind, as the runner writes it; then the replays
//   of the candidates D3 left candidates presented by the owner acting as
//   user, so the queue has recorded validation records to show; the
//   candidate D3 admitted is left for the inspector to admit;
// - replays/<skill name>.json: each candidate's replay, exactly as D3
//   presented it to Plane.promote (ReplayEvidence, distill/validate.ts);
// - sessions.json: session id to task id for the sessions the candidates
//   were induced from (card D1's index), the plane's `distillTasks`.
//
// The texts are pure functions of the run; the script writes them and a
// test checks the committed files against a fresh run.
import type { MemoryItem } from "@engram/core";
import { parseDistillRef } from "@engram/core";
import type { ReplayConfig, ReplayResult } from "./replay-validate.ts";
import { sessionTasks } from "./replay-validate.ts";

/** When the owner presents the failing replays: an hour after D3's writes. */
export const PRESENTED_AT = "2026-11-21T14:00:00.000Z";
/** The workspace's clock when the inspector opens it. */
export const WORKSPACE_NOW = "2026-11-22T09:00:00.000Z";

type Kind = MemoryItem["provenance"]["kind"];

/** The fixture's files, by path relative to its folder, as text. */
export type WorkspaceFiles = Record<string, string>;

const json = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

/**
 * The fixture workspace's files from D3's run: the candidates' writes, the
 * failing candidates' presentations, every replay and the session index.
 */
export function proceduresWorkspace(
  config: Pick<ReplayConfig, "name" | "at" | "sessions_index">,
  result: Pick<ReplayResult, "candidates" | "mismatches" | "events">,
): WorkspaceFiles {
  if (result.mismatches.length > 0)
    throw new Error(`D3's run does not match its fixture: ${result.mismatches.join("; ")}`);
  // Each candidate as D3 wrote it: its first allowed write's item.
  const items = new Map<string, MemoryItem>();
  for (const e of result.events)
    if (e.op === "write" && e.decision === "allow" && e.item && !items.has(e.item.id))
      items.set(e.item.id, e.item);
  const owners = new Set<string>();
  const kinds = new Set<Kind>();
  const writes = result.candidates.map((c) => {
    const item = items.get(c.item_id);
    if (item === undefined) throw new Error(`D3 wrote no item ${c.item_id}`);
    owners.add(item.owner);
    kinds.add(item.provenance.kind);
    return { name: c.name, item };
  });
  if (owners.size !== 1) throw new Error(`D3's candidates have ${owners.size} owners, not one`);
  const owner = [...owners][0] as string;
  const scopes = [...new Set(writes.map((w) => w.item.scope))];
  const name = (o: string) => o.replace(/^person:/, "");
  const actors: Record<string, unknown> = {
    // The owner at the screen, acting as user: the person who ran the replay.
    [name(owner)]: { id: owner, level: "person", memberships: scopes, source: "user" },
    // Someone who may read none of it.
    eve: { id: "person:eve", level: "person", memberships: ["person:eve"], source: "user" },
  };
  // The owner writing as the induction did: with the candidate's own kind.
  for (const k of [...kinds].sort())
    actors[`${name(owner)}-${k}`] = { id: owner, level: "person", memberships: scopes, source: k };
  const steps = [
    ...writes.map((w) => ({
      op: "write",
      as: `${name(owner)}-${w.item.provenance.kind}`,
      at: config.at,
      item: { ...w.item, store_ref: null },
    })),
    ...result.candidates
      .filter((c) => c.status === "candidate")
      .map((c) => ({
        op: "present",
        as: name(owner),
        at: PRESENTED_AT,
        item_id: c.item_id,
        replay: `replays/${c.name}.json`,
      })),
  ];
  const workload = {
    description: `The procedures screens' fixture workspace (card E9.6), written by packages/runner/scripts/procedures-workspace.ts from card D3's run (${config.name}), which replays card D2's induction and D3's sessions from their cassettes with zero new calls. D3's candidates are written by their owner with their provenance kind; the replays of the ones D3 left candidates are presented by the owner acting as user, so each has a recorded validation record; the one D3 admitted waits for the inspector. Each replay is in replays/, as D3 presented it; sessions.json is the session index the plane checks a replay's split with. Run through the generated client in process by packages/ui/test/workspace.ts.`,
    now: WORKSPACE_NOW,
    viewer: name(owner),
    actors,
    steps,
  };
  const index = sessionTasks(config);
  const sessions: Record<string, string> = {};
  for (const w of writes) {
    const ref = parseDistillRef(w.item.provenance.ref);
    for (const s of ref?.sessions ?? []) {
      const task = index.get(s);
      if (task === undefined) throw new Error(`session ${s} is not in D1's index`);
      sessions[s] = task;
    }
  }
  const sorted = Object.fromEntries(
    Object.entries(sessions).sort(([a], [b]) => a.localeCompare(b)),
  );
  const files: WorkspaceFiles = {
    "workload.json": json(workload),
    "sessions.json": json(sorted),
  };
  for (const c of result.candidates) files[`replays/${c.name}.json`] = json(c.replay);
  return files;
}

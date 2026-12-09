// Batch review of an ingest (card TW24), as every surface acts on and shows
// it: the MCP tool memory_approve_batch, `engram review approve|reject
// --batch` and the inspector's batch panel. Pure: it splits a plan's
// requests into the parts POST /approvals/batch takes, joins what each part
// did into one answer, and words a plan's entries; it decides nothing (AGENTS.md
// rule 1). The review of card TW24 (finding F1): a plan of more than
// BATCH_SLICE requests could be planned but not acted on, since one act
// takes at most core's BATCH_MAX; each surface now sends it in parts, one
// POST per part, under the one plan the person read.
import type { ApprovalsBatchResponse } from "@engram/sdk";

type Plan = ApprovalsBatchResponse["plan"];
type Done = NonNullable<ApprovalsBatchResponse["done"]>;
type Entry = Plan["will"][number];

/** One request of a plan, as an act names it. */
export interface PlannedBatchRequest {
  item_id: string;
  version: number;
  target: string;
}

/** The most requests one act takes: core's BATCH_MAX (a server test holds the two equal). */
export const BATCH_SLICE = 500;

/** The provenance kinds a batch may be filtered by: core's ProvenanceKind (a server test holds the two equal). */
export const BATCH_KINDS = [
  "user",
  "document",
  "tool",
  "model",
  "import",
  "compaction",
  "external",
] as const;

/** How many of a long `will` list a plan's words name before they count the rest. */
export const BATCH_WILL_SHOWN = 20;

/** `xs` in parts of at most `size`, in order. */
export function batchSlices<T>(xs: readonly T[], size: number = BATCH_SLICE): T[][] {
  if (!(Number.isInteger(size) && size > 0)) throw new RangeError(`batchSlices: size ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** The requests an act decides: acceptance the plan's will list, rejection every request it planned. */
export const batchTargets = (plan: Plan, act: "accept" | "reject"): PlannedBatchRequest[] =>
  (act === "reject" ? [...plan.will, ...plan.cannot] : plan.will).map(
    ({ item_id, version, target }) => ({ item_id, version, target }),
  );

/**
 * Acts on `planned` in parts of BATCH_SLICE, one `send` per part, in order,
 * and joins what they did: the entries in order, the counts summed, a stop
 * ending the act there (the parts not sent are entries `not_attempted`), and
 * `not_planned` the requests some part found pending that no part named (a
 * part's own not_planned holds the other parts' requests too). The plan
 * returned is the first part's, as it stood before anything was decided.
 */
export async function actInSlices(
  planned: readonly PlannedBatchRequest[],
  send: (part: PlannedBatchRequest[]) => Promise<{ plan: Plan; done: Done }>,
): Promise<{ plan: Plan; done: Done }> {
  const parts = batchSlices(planned);
  if (parts.length === 0) throw new RangeError("actInSlices: nothing planned");
  const answers: { plan: Plan; done: Done }[] = [];
  for (const part of parts) {
    const got = await send(part);
    answers.push(got);
    if (got.done.stopped !== null) break;
  }
  const first = answers[0] as { plan: Plan; done: Done };
  const sentIds = new Set(answers.flatMap((a) => a.done.entries.map((e) => e.item_id)));
  const unsent = planned.filter((p) => !sentIds.has(p.item_id));
  const blank = { event_id: null, policy_id: null, reason: null };
  const entries = [
    ...answers.flatMap((a) => a.done.entries),
    ...unsent.map((p) => ({ ...p, outcome: "not_attempted" as const, ...blank })),
  ];
  const named = new Set(planned.map((p) => p.item_id));
  const notPlanned = new Map<string, Entry>();
  for (const a of answers)
    for (const e of a.done.not_planned) if (!named.has(e.item_id)) notPlanned.set(e.item_id, e);
  const of = (o: Done["entries"][number]["outcome"]) =>
    entries.filter((e) => e.outcome === o).length;
  // Each part's own count by rule, summed: the plane's tally, not one made here.
  const byRule: Record<string, number> = {};
  for (const a of answers)
    for (const [rule, n] of Object.entries(a.done.counts.refused_by_rule))
      byRule[rule] = (byRule[rule] ?? 0) + n;
  return {
    plan: first.plan,
    done: {
      ...first.done,
      entries,
      not_planned: [...notPlanned.values()],
      counts: {
        accepted: of("accepted"),
        rejected: of("rejected"),
        refused: of("refused"),
        failed: of("failed"),
        not_attempted: of("not_attempted"),
        not_planned: notPlanned.size,
        refused_by_rule: Object.fromEntries(
          Object.entries(byRule).sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
      },
      stopped: answers.find((a) => a.done.stopped !== null)?.done.stopped ?? null,
      notice: answers.find((a) => a.done.notice !== null)?.done.notice ?? null,
    },
  };
}

/** A filter in words: `batch b1, source codex, kind import`. */
export const batchFilterWords = (f: Plan["filter"]) =>
  [
    ...(f.batch === undefined ? [] : [`batch ${f.batch}`]),
    ...(f.source === undefined ? [] : [`source ${f.source}`]),
    ...(f.facet === undefined ? [] : [`facet ${f.facet}`]),
    ...(f.kind === undefined ? [] : [`kind ${f.kind}`]),
  ].join(", ");

/** An entry's content as one line of text, at most `max` characters (an ellipsis marks a cut). */
export function batchContentText(content: Entry["content"], max = 160): string {
  const flat = (typeof content === "string" ? content : JSON.stringify(content)).replace(
    /\s+/g,
    " ",
  );
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

/** The ids of a plan's requests that could never carry a grant once accepted (finding F6). */
export const neverGrantable = (plan: Plan): string[] =>
  [...plan.will, ...plan.cannot].filter((e) => !e.grantable).map((e) => e.item_id);

// The findings view's logic (card E8.7): pure functions from what POST
// /findings returned to what the view shows, and from a resolve form to the
// action it names. No policy is decided here (AGENTS.md rule 1): which
// findings are open, and what the viewer may see of each, is core's
// projection (plane/findings.ts); whether a resolve lands is the write gate's
// decision, which the view shows with its event's rule and reason. These
// functions group, order, label and read a form.
import type { Actor, FindingAction, OpenFinding, ResolveFindingResponse } from "@engram/sdk";
import { contentText } from "./view.ts";

/** The findings page's location hash. */
export const FINDINGS_HASH = "#/findings";

const SEVERITY_RANK: Record<string, number> = { error: 0, warn: 1, info: 2 };
const severityRank = (s: OpenFinding["severity"]) => (s === null ? 3 : (SEVERITY_RANK[s] ?? 3));

/** The findings of one lint in one scope. */
export interface FindingGroup {
  /** `<lint_id> <scope>`. */
  key: string;
  lintId: string;
  scope: string;
  /** The most serious severity among its findings. */
  severity: OpenFinding["severity"];
  findings: OpenFinding[];
}

/**
 * The order findings were found in: by seq, or, from a server under
 * --noninterference that answers none (card GV31), by time and then id.
 */
export function foundOrder(
  a: Pick<OpenFinding, "seq" | "ts" | "id">,
  b: Pick<OpenFinding, "seq" | "ts" | "id">,
): number {
  if (typeof a.seq === "number" && typeof b.seq === "number") return a.seq - b.seq;
  return a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The open findings grouped by lint and linted scope: the most serious group
 * first, then by lint id and scope; each group's findings in the order they
 * were found.
 */
export function findingGroups(findings: readonly OpenFinding[]): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();
  for (const f of [...findings].sort(foundOrder)) {
    const scope = f.scope ?? "no scope";
    const key = `${f.lint_id} ${scope}`;
    const group = groups.get(key) ?? {
      key,
      lintId: f.lint_id,
      scope,
      severity: f.severity,
      findings: [],
    };
    if (severityRank(f.severity) < severityRank(group.severity)) group.severity = f.severity;
    group.findings.push(f);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.lintId.localeCompare(b.lintId) ||
      a.scope.localeCompare(b.scope),
  );
}

export type ActionKind = FindingAction["kind"];

/** The three resolve actions, in the order the view offers them, each with what it does. */
export const RESOLVE_ACTIONS: readonly { kind: ActionKind; label: string; note: string }[] = [
  {
    kind: "retire",
    label: "Retire",
    note: "writes the item's next version retired; reads stop returning it",
  },
  {
    kind: "edit-scope",
    label: "Move to scope",
    note: "writes the item's next version in another scope; only its owner may move it",
  },
  {
    kind: "add-provenance",
    label: "Add provenance",
    note: "writes the item's next version with this provenance ref; its kind stays the less trusted of the item's and yours",
  },
];

/**
 * The action that usually answers a lint, which the view names beside the
 * choices (review finding E8.7-2: nothing is preselected; the viewer picks).
 * Any action may be taken on any finding, and the plane decides each.
 */
export function suggestedAction(lintId: string): ActionKind {
  if (lintId === "scope-class-mismatch") return "edit-scope";
  if (lintId === "missing-provenance" || lintId === "orphan" || lintId === "source-changed")
    return "add-provenance";
  return "retire";
}

/** The scopes the move form offers: the viewer's member scopes but the one the item is in. */
export function scopeChoices(viewer: Pick<Actor, "memberships">, finding: OpenFinding): string[] {
  const here = finding.item?.scope ?? finding.scope;
  return viewer.memberships.filter((s) => s !== here);
}

/** What the resolve form holds for one finding. */
export interface ResolveDraft {
  /** Null until the viewer picks an action. */
  kind: ActionKind | null;
  scope: string;
  ref: string;
  model: string;
  sessionEntryId: string;
}

export const emptyResolveDraft = (kind: ActionKind | null = null): ResolveDraft => ({
  kind,
  scope: "",
  ref: "",
  model: "",
  sessionEntryId: "",
});

/**
 * The action a draft names, or why it names none. Only the form is read: an
 * action is picked, a move names a scope, provenance names a ref. A scope's
 * form is the schema's to check (the server answers 400 for a malformed one),
 * so no copy of its pattern lives here (review finding E8.7-9). Whether the
 * write lands is the plane's decision, recorded as an event either way.
 */
export function actionFrom(draft: ResolveDraft): FindingAction | string {
  if (draft.kind === null) return "choose an action: retire, move to scope or add provenance";
  if (draft.kind === "retire") return { kind: "retire" };
  if (draft.kind === "edit-scope") {
    const scope = draft.scope.trim();
    if (scope === "") return "name the scope to move the item to, such as person:dana";
    return { kind: "edit-scope", scope };
  }
  const ref = draft.ref.trim();
  if (ref === "") return "name where the content came from: an item id, a document or a URL";
  const model = draft.model.trim();
  const session = draft.sessionEntryId.trim();
  return {
    kind: "add-provenance",
    ref,
    ...(model === "" ? {} : { model }),
    ...(session === "" ? {} : { session_entry_id: session }),
  };
}

/** What the view says about the plane's decision on a resolve. */
export interface ResolveOutcome {
  findingId: string;
  action: ActionKind;
  decision: ResolveFindingResponse["event"]["decision"];
  op: string;
  itemId: string | null;
  policyId: string;
  reason: string;
  eventId: string;
}

export const resolveOutcome = (r: ResolveFindingResponse): ResolveOutcome => ({
  findingId: r.finding_id,
  action: r.action,
  decision: r.event.decision,
  op: r.event.op,
  itemId: r.event.item_id,
  policyId: r.event.policy_id,
  reason: r.event.reason,
  eventId: r.event.id,
});

/** A finding's item as the view names it: its content when the viewer may read it, else its id alone. */
export function findingSubject(f: OpenFinding): { text: string; readable: boolean } {
  return f.item === null
    ? { text: f.item_id, readable: false }
    : { text: contentText(f.item), readable: true };
}

/**
 * What the view asks before a retire (review finding E8.7-10): the item by
 * its id, its owner when the viewer may read it, and what the retire does.
 */
export function retireQuestion(f: OpenFinding): string {
  const owner = f.item === null ? "its owner is not shown to you" : `owned by ${f.item.owner}`;
  return `Retire item ${f.item_id} (${owner})? This writes its next version retired; reads stop returning it.`;
}
